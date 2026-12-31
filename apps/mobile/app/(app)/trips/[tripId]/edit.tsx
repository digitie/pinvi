import { TripPeriod } from '../../../../components/TripPeriod';
import { ManualPoi } from '../../../../components/ManualPoi';
import { scheduleDrop, type DropZone } from '../../../../lib/scheduleDrop';
import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Trash2, type LucideIcon } from 'lucide-react-native';
import { usePalette } from '../../../../lib/theme';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  View,
  type HostInstance,
  type ViewStyle,
} from 'react-native';
import { Alert } from '../../../../lib/alert';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isVersionConflictError, queryKeys } from '@pinvi/api-client';
import type {
  TripStatus,
  TripVisibility,
  TripView,
  TripViewPoi,
  TripViewDay,
} from '@pinvi/schemas';
import {
  STATUS_LABEL,
  VISIBILITY_LABEL,
  applyPoiMove,
  isNoopPoiMove,
  buildTripUpdate,
  friendlyErrorText,
  paletteHex,
  poiStepMoveTarget,
  validateTripDateRange,
  type PoiMoveTarget,
  type TripDateRangeError,
  type TripEditForm,
} from '@pinvi/domain';
import { tripReadBlocked, useTripPoiRemoval } from '../../../../lib/useTripPoiRemoval';
import { tripAccess } from '../../../../lib/invites';
import { useAuth } from '../../../../lib/auth';
import { api } from '../../../../lib/api';
import { useDiscardPage } from '../../../../lib/useBack';
import { confirmDestructive, confirmReload } from '../../../../lib/confirm';
import {
  Body,
  Button,
  ChipGroup,
  ErrorBanner,
  ErrorView,
  Field,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../../../components/ui';

const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY_LABEL) as TripVisibility[]).map((v) => ({
  value: v,
  label: VISIBILITY_LABEL[v],
}));
const STATUS_OPTIONS = (Object.keys(STATUS_LABEL) as TripStatus[]).map((s) => ({
  value: s,
  label: STATUS_LABEL[s],
}));

/**
 * 여행 편집 — 메타 수정(`tripApi.update`, If-Match version) + POI 한 칸 이동(`poiApi.move`, 일자 경계를
 * 넘으면 이전·다음 일자로) + POI 삭제. 직접 추가와 상세 편집은 별도 폼에서 저장한다.
 */
// 브라우저에서만 드래그 손잡이가 스크롤 제스처를 선점한다.
const webDragStyle: ViewStyle & { touchAction: 'none' } = { touchAction: 'none' };

/** 기본 정보 폼의 값, 검증, 저장. */
function useTripInfoEdit(
  tripId: string,
  serverTrip: TripView['trip'] | undefined,
  /** 여행을 지우는 중. 끝날 때까지 나가지 않는다. */
  deleting: boolean,
) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // 폼 = 사용자 편집본(있으면) ?? 서버 값에서 파생(렌더 중 파생 — effect로 seed하지 않는다).
  // 처음 고칠 때의 값(`base`)과 version을 함께 붙잡는다. 새 version으로 옛 값을 보내면 동행의 수정을 조용히 덮는다.
  const [edit, setEdit] = useState<{
    form: TripEditForm;
    base: TripEditForm;
    version: number;
  } | null>(null);
  const serverForm = useMemo<TripEditForm | null>(
    () =>
      serverTrip
        ? {
            title: serverTrip.title,
            regionHint: serverTrip.region_hint ?? '',
            startDate: serverTrip.start_date ?? '',
            endDate: serverTrip.end_date ?? '',
            visibility: serverTrip.visibility,
            status: serverTrip.status,
          }
        : null,
    [serverTrip],
  );
  const form = edit?.form ?? serverForm;
  const base = edit?.base ?? serverForm;
  const setForm = (next: TripEditForm) => {
    if (!serverForm || !serverTrip) return;
    const opened = edit ?? { base: serverForm, version: serverTrip.version };
    setEdit({ ...opened, form: next });
  };
  const [formError, setFormError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<TripDateRangeError | null>(null);

  const saveMutation = useMutation({
    mutationFn: ({ version, form }: { version: number; form: TripEditForm }) =>
      api.trips.update(tripId, version, buildTripUpdate(form)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all() });
      leave(() => (router.canGoBack() ? router.back() : router.replace(`/trips/${tripId}`)));
    },
    onError: async (err) => {
      setFormError(friendlyErrorText(err));
      if (!isVersionConflictError(err)) return;
      // 새 값을 다 받은 뒤에 묻는다. 그동안 저장 단추는 기다리는 모양이라 다시 누르지 못한다.
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      confirmReload(() => {
        setEdit(null);
        setFormError(null);
        setDateError(null);
      });
    },
  });

  const dirty =
    !!edit && !saveMutation.isSuccess && JSON.stringify(edit.form) !== JSON.stringify(edit.base);
  const leave = useDiscardPage({ dirty, busy: saveMutation.isPending || deleting });

  const onSave = () => {
    if (!serverTrip || !form || !base) return;
    if (!form.title.trim()) {
      setFormError('제목을 입력해 주세요.');
      return;
    }
    // 날짜 검증(웹 TripDashboard.validateDateRange 대응, issue #215/#205) — 날짜를 실제로 고친
    // 경우에만. 서버는 한쪽 날짜만 있는 trip을 허용하고 PATCH null로는 날짜를 지우지 못하므로
    // (services/trip.py update_trip), 제목/상태만 바꾸는 저장까지 막으면 벗어날 길이 없다.
    const datesChanged =
      form.startDate.trim() !== base.startDate || form.endDate.trim() !== base.endDate;
    const nextDateError = datesChanged ? validateTripDateRange(form.startDate, form.endDate) : null;
    setDateError(nextDateError);
    if (nextDateError) {
      setFormError(null);
      return;
    }
    setFormError(null);
    // 이 화면에서 일자나 장소를 바꿔도 여행의 version이 오른다. 기본 정보가 고치기 시작할 때와 같으면 덮을 것이 없어
    // 새 version을 쓰고, 다르면 그때의 version을 보내 서버가 막게 한다.
    const latest = serverTrip.version;
    const untouched = JSON.stringify(serverForm) === JSON.stringify(base);
    saveMutation.mutate({ version: untouched ? latest : (edit?.version ?? latest), form });
  };

  const dated = !!(serverTrip?.start_date || serverTrip?.end_date);
  return { form, setForm, formError, dated, dateError, setDateError, saveMutation, onSave, leave };
}

export default function TripEditScreen() {
  const { tripId } = useLocalSearchParams<{ tripId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { user } = useAuth();
  const tripQuery = useQuery({
    staleTime: 0,
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: () => api.trips.get(tripId),
    enabled: Boolean(tripId),
  });

  // 일자별 POI 순서 **낙관 override**(issue #215/#204). 표시 순서 = override ?? 서버 순서.
  // mutation 성공 시 서버 재조회가 끝난 뒤 override를 걷어 서버 정본으로 돌아가고,
  // 실패 시 즉시 걷어 rollback한다(웹은 서버 재조회 기반이라 낙관 상태가 없음).
  const [order, setOrder] = useState<Record<number, string[]>>({});
  const clearOrder = (dayIndex: number) =>
    setOrder((prev) => {
      if (!(dayIndex in prev)) return prev;
      const next = { ...prev };
      delete next[dayIndex];
      return next;
    });
  const clearOrders = (dayIndexes: number[]) => dayIndexes.forEach(clearOrder);

  const moveMutation = useMutation({
    mutationFn: ({
      poiId,
      version,
      target,
    }: {
      poiId: string;
      version: number;
      target: PoiMoveTarget;
      dayIndexes: number[];
    }) =>
      api.pois.move(tripId, poiId, version, {
        day_index: target.dayIndex,
        before_poi_id: target.beforePoiId,
      }),
    onSuccess: async (_data, { dayIndexes }) => {
      // 서버 순서를 받은 다음 override를 걷어야 순서가 튀지 않는다.
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      clearOrders(dayIndexes);
    },
    onError: async (err, { dayIndexes }) => {
      clearOrders(dayIndexes); // rollback → 서버 순서
      // 409(다른 사람이 먼저 바꿈)면 최신 순서를 다시 받는다.
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      Alert.alert('이동 실패', friendlyErrorText(err));
    },
  });

  const removal = useTripPoiRemoval(tripId);

  const addDayMutation = useMutation({
    mutationFn: (dayIndex: number) => api.trips.createDay(tripId, { day_index: dayIndex }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) }),
    onError: (err) => Alert.alert('일자 추가 실패', friendlyErrorText(err)),
  });

  const deleteDayMutation = useMutation({
    mutationFn: ({ dayIndex, version }: { dayIndex: number; version: number }) =>
      api.trips.deleteDay(tripId, dayIndex, version),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) }),
    onError: (err) => Alert.alert('일자 삭제 실패', friendlyErrorText(err)),
  });

  const deleteTripMutation = useMutation({
    mutationFn: () => api.trips.delete(tripId, { mode: 'soft_delete' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.all() });
      // 지운 여행의 화면이 기록에 남지 않게 앞에 있던 목록까지 돌아간다.
      info.leave(() => router.dismissTo('/trips'));
    },
    onError: (err) => Alert.alert('여행 삭제 실패', friendlyErrorText(err)),
  });
  const info = useTripInfoEdit(tripId, tripQuery.data?.trip, deleteTripMutation.isPending);

  // 오류를 로딩보다 먼저 판정 — 캐시 없이 GET이 실패하면 form도 null이라 로딩만 도는 것을 막는다.
  if (tripReadBlocked(tripQuery.error) || (tripQuery.isError && !tripQuery.data)) {
    return (
      <Screen hasHeader>
        <ErrorView
          message={friendlyErrorText(tripQuery.error)}
          onRetry={() => tripQuery.refetch()}
        />
      </Screen>
    );
  }
  if (!tripQuery.data || !info.form || (tripQuery.isFetching && !tripQuery.isFetchedAfterMount)) {
    return (
      <Screen hasHeader scroll={false}>
        <Loading />
      </Screen>
    );
  }

  const { owner, editable } = tripAccess(tripQuery.data, user?.user_id);
  if (!editable) {
    return (
      <Screen hasHeader>
        <Muted>여행을 편집할 권한이 없습니다.</Muted>
      </Screen>
    );
  }
  const { days } = tripQuery.data;
  const poiById = new Map<string, TripViewPoi>();
  for (const day of days) {
    for (const poi of day.pois) poiById.set(poi.poi_id, poi);
  }
  const nextDayIndex = days.reduce((max, d) => Math.max(max, d.day_index), 0) + 1;

  const onDeleteDay = (dayIndex: number, version: number) => {
    confirmDestructive({
      title: '일자 삭제',
      message: `Day ${dayIndex}와(과) 그 안의 장소를 삭제할까요?`,
      confirmLabel: '삭제',
      onConfirm: () => deleteDayMutation.mutate({ dayIndex, version }),
    });
  };

  const onDeleteTrip = () => {
    confirmDestructive({
      title: '여행 삭제',
      message: '이 여행을 삭제할까요? 삭제한 여행은 여행 휴지통에서 초안으로 복원할 수 있습니다.',
      confirmLabel: '삭제',
      onConfirm: () => deleteTripMutation.mutate(),
    });
  };

  // 표시 순서: 낙관 override가 있으면 그것, 없으면 서버 순서.
  const idsForDay = (dayIndex: number): string[] => {
    const override = order[dayIndex];
    if (override) return override;
    return days.find((d) => d.day_index === dayIndex)?.pois.map((p) => p.poi_id) ?? [];
  };

  // 표시 순서(낙관 override 포함) — 한 칸 이동의 자리 계산과 낙관 반영이 같은 순서를 본다.
  const dayOrders = days.map((d) => ({ dayIndex: d.day_index, poiIds: idsForDay(d.day_index) }));
  const stepTarget = (poiId: string, direction: 'up' | 'down') =>
    poiStepMoveTarget(dayOrders, poiId, direction);

  // ↑/↓ 한 칸 이동 — 첫 장소의 ↑는 이전 일자 맨 끝, 마지막 장소의 ↓는 다음 일자 맨 앞(웹 키보드 이동과 같다).
  const move = (poiId: string, direction: 'up' | 'down' | PoiMoveTarget) => {
    const target = typeof direction === 'string' ? stepTarget(poiId, direction) : direction;
    const poi = poiById.get(poiId);
    const from = dayOrders.find((d) => d.poiIds.includes(poiId));
    if (
      !target ||
      !poi ||
      !from ||
      isNoopPoiMove(poiId, from, target) ||
      moveMutation.isPending ||
      removal.pending ||
      deleteDayMutation.isPending
    )
      return;
    const next = applyPoiMove(dayOrders, poiId, target);
    const touched = new Set([from.dayIndex, target.dayIndex]);
    setOrder((prev) => {
      const updated = { ...prev };
      for (const day of next) {
        if (touched.has(day.dayIndex)) updated[day.dayIndex] = day.poiIds;
      }
      return updated;
    });
    moveMutation.mutate({ poiId, version: poi.version, target, dayIndexes: [...touched] });
  };

  return (
    <Screen hasHeader>
      <View className="gap-5 py-2">
        <TripBasicsCard
          form={info.form}
          formError={info.formError}
          dated={info.dated}
          dateError={info.dateError}
          setForm={info.setForm}
          setDateError={info.setDateError}
          saveMutation={info.saveMutation}
          onSave={info.onSave}
        />

        <View className="gap-1">
          <Subheading>일정 · 장소</Subheading>
          <Muted>
            ↑/↓로 순서 변경(첫·마지막 장소는 이전·다음 일자로 넘어감), 장소를 눌러 시간·비용·마커
            편집, 삭제로 제거. 변경은 즉시 저장됩니다.
          </Muted>
        </View>

        {user && <ManualPoi key={user.user_id} tripId={tripId} userId={user.user_id} days={days} />}
        <TripDayList
          days={days}
          idsForDay={idsForDay}
          poiById={poiById}
          onDeleteDay={onDeleteDay}
          onDelete={removal.ask}
          move={move}
          canMove={(poiId, direction) => stepTarget(poiId, direction) != null}
          onEditPoi={(poiId) => router.push(`/trips/${tripId}/poi/${poiId}`)}
          pending={{
            day: deleteDayMutation.isPending,
            dayIndex: deleteDayMutation.variables?.dayIndex,
            reorder: moveMutation.isPending,
            delete: removal.pending,
            poiId: removal.pendingId,
          }}
        />

        <Button
          label="+ 일자 추가"
          variant="secondary"
          loading={addDayMutation.isPending}
          onPress={() => addDayMutation.mutate(nextDayIndex)}
        />

        {owner ? (
          <View className="mt-4 gap-2 border-t border-hairline-soft pt-4">
            <Subheading>위험 구역</Subheading>
            <Button
              label="여행 삭제"
              variant="danger"
              loading={deleteTripMutation.isPending}
              onPress={onDeleteTrip}
            />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

function TripDayList({
  days,
  idsForDay,
  poiById,
  onDeleteDay,
  onDelete,
  move,
  canMove,
  onEditPoi,
  pending,
}: {
  days: TripViewDay[];
  idsForDay: (day: number) => string[];
  poiById: Map<string, TripViewPoi>;
  onDeleteDay: (day: number, version: number) => void;
  onDelete: (id: string) => void;
  move: (poiId: string, direction: 'up' | 'down' | PoiMoveTarget) => void;
  canMove: (poiId: string, direction: 'up' | 'down') => boolean;
  onEditPoi: (id: string) => void;
  pending: { day: boolean; dayIndex?: number; reorder: boolean; delete: boolean; poiId?: string };
}) {
  const { ink } = usePalette();
  const nodes = useRef(new Map<string, HostInstance>());
  const zones = useRef<DropZone[]>([]);
  const [target, setTarget] = useState<PoiMoveTarget | null>(null);
  const register = (key: string) => (node: HostInstance | null) => {
    if (node) nodes.current.set(key, node);
    else nodes.current.delete(key);
  };
  const measure = () => {
    const current: DropZone[] = [];
    zones.current = current;
    for (const day of days) {
      const dayIndex = day.day_index;
      const ids = idsForDay(dayIndex);
      const add = (key: string, beforePoiId: string | null, next: string | null) => {
        nodes.current.get(key)?.measureInWindow((_x, top, _w, height) => {
          if (height > 0) current.push({ dayIndex, beforePoiId, next, top, bottom: top + height });
        });
      };
      add('day:' + dayIndex, ids[0] ?? null, ids[0] ?? null);
      ids.forEach((id, i) => add(id, id, ids[i + 1] ?? null));
    }
  };
  return (
    <>
      {days.length === 0 ? (
        <Muted>아직 일정이 없습니다.</Muted>
      ) : (
        days.map((day) => {
          const ids = idsForDay(day.day_index);
          return (
            <View key={day.day_index} className="gap-0.5 rounded-pv-card bg-surface-soft p-3">
              <View
                collapsable={false}
                ref={register('day:' + day.day_index)}
                className={target?.dayIndex === day.day_index ? 'bg-surface-strong' : ''}
              >
                <View className="flex-row items-center gap-2">
                  <Subheading className="flex-1">
                    {day.day_index}일차
                    {day.title ? ` · ${day.title}` : ''}
                    {(day.effective_date ?? day.date) ? ` (${day.effective_date ?? day.date})` : ''}
                  </Subheading>
                  <Button
                    label="일자 삭제"
                    variant="secondary"
                    loading={pending.day && pending.dayIndex === day.day_index}
                    onPress={() => onDeleteDay(day.day_index, day.version)}
                  />
                </View>
                {ids.length === 0 ? <Muted>이 날의 장소가 없습니다.</Muted> : null}
              </View>
              {ids.length > 0 &&
                ids.map((poiId) => {
                  const poi = poiById.get(poiId);
                  if (!poi) return null;
                  return (
                    <View
                      key={poiId}
                      ref={register(poiId)}
                      collapsable={false}
                      className={`gap-1.5 rounded-xl bg-canvas px-3 pb-3 border-t ${target?.beforePoiId === poiId ? 'border-primary' : 'border-hairline-soft'} ${target?.dayIndex === day.day_index && !target.beforePoiId && ids.at(-1) === poiId ? 'border-b border-primary' : ''}`}
                    >
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => onEditPoi(poiId)}
                        className="min-h-12 flex-row items-center gap-2 active:opacity-70"
                      >
                        <View
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: paletteHex(poi.marker_color) }}
                        />
                        <Body className="flex-1 text-ink">{poi.title ?? '제목 없는 장소'}</Body>
                        <Muted>편집 ›</Muted>
                      </Pressable>
                      <View className="flex-row gap-2">
                        <View
                          accessibilityLabel={(poi.title ?? '장소') + ' 드래그 이동'}
                          className="min-h-[48px] min-w-[48px] items-center justify-center rounded-full bg-surface-strong"
                          style={Platform.OS === 'web' ? webDragStyle : undefined}
                          onStartShouldSetResponder={() =>
                            !pending.reorder && !pending.delete && !pending.day
                          }
                          onResponderGrant={measure}
                          onResponderTerminationRequest={() => false}
                          onResponderMove={(e) =>
                            setTarget(scheduleDrop(zones.current, e.nativeEvent.pageY))
                          }
                          onResponderTerminate={() => setTarget(null)}
                          onResponderRelease={(e) => {
                            const drop = scheduleDrop(zones.current, e.nativeEvent.pageY);
                            setTarget(null);
                            if (drop) move(poiId, drop);
                          }}
                        >
                          <GripVertical size={20} color={ink} />
                        </View>
                        <View className="flex-1" />
                        <RowAction
                          icon={ArrowUp}
                          label={(poi.title ?? '장소') + ' 위로 이동'}
                          disabled={!canMove(poiId, 'up') || pending.reorder || pending.delete}
                          onPress={() => move(poiId, 'up')}
                        />
                        <RowAction
                          icon={ArrowDown}
                          label={(poi.title ?? '장소') + ' 아래로 이동'}
                          disabled={!canMove(poiId, 'down') || pending.reorder || pending.delete}
                          onPress={() => move(poiId, 'down')}
                        />
                        <RowAction
                          danger
                          icon={Trash2}
                          label={(poi.title ?? '장소') + ' 삭제'}
                          busy={pending.delete && pending.poiId === poiId}
                          disabled={pending.delete || pending.reorder}
                          onPress={() => onDelete(poiId)}
                        />
                      </View>
                    </View>
                  );
                })}
            </View>
          );
        })
      )}
    </>
  );
}

function TripBasicsCard({
  form,
  formError,
  dateError,
  dated,
  setForm,
  setDateError,
  saveMutation,
  onSave,
}: {
  /** 이미 저장된 여행 기간이 있다. */
  dated: boolean;
  form: TripEditForm;
  formError: string | null;
  dateError: TripDateRangeError | null;
  setForm: (form: TripEditForm) => void;
  setDateError: (error: TripDateRangeError | null) => void;
  saveMutation: { isPending: boolean };
  onSave: () => void;
}) {
  return (
    <View className="gap-3 rounded-pv-card bg-surface-soft p-4">
      <Subheading>기본 정보</Subheading>
      <ErrorBanner message={formError} />
      <Field
        label="제목"
        value={form.title}
        onChangeText={(title) => setForm({ ...form, title })}
        maxLength={200}
      />
      <Field
        label="지역 (선택)"
        value={form.regionHint}
        onChangeText={(regionHint) => setForm({ ...form, regionHint })}
        maxLength={120}
        placeholder="예: 제주"
      />
      <TripPeriod
        start={form.startDate}
        end={form.endDate}
        clearable={!dated}
        onChange={(startDate, endDate) => {
          setForm({ ...form, startDate, endDate });
          setDateError(null);
        }}
      />
      {dateError ? <ErrorBanner message={dateError.message} /> : null}
      <ChipGroup
        label="공개 범위"
        value={form.visibility}
        options={VISIBILITY_OPTIONS}
        onChange={(visibility) => setForm({ ...form, visibility })}
      />
      <ChipGroup
        label="상태"
        value={form.status}
        options={STATUS_OPTIONS}
        onChange={(status) => setForm({ ...form, status })}
      />
      <Button label="저장" onPress={onSave} loading={saveMutation.isPending} />
    </View>
  );
}

function RowAction({
  icon: Icon,
  label,
  danger = false,
  busy = false,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  danger?: boolean;
  busy?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  const color = danger ? palette.danger : palette.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      android_ripple={{ foreground: true }}
      onPress={onPress}
      className={`size-12 items-center justify-center overflow-hidden rounded-full bg-surface-strong active:opacity-75 ${disabled && !busy ? 'opacity-40' : ''}`}
    >
      {busy ? <ActivityIndicator color={color} /> : <Icon size={20} color={color} />}
    </Pressable>
  );
}
