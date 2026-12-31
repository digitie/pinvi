import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isVersionConflictError, queryKeys } from '@pinvi/api-client';
import type { PoiUpdate, TripView } from '@pinvi/schemas';
import {
  buildPoiDetailPatch,
  friendlyErrorText,
  poiDetailForm,
  validatePoiDetails,
  type PoiDetailForm,
} from '@pinvi/domain';
import { tripAccess } from '../../../../../lib/invites';
import { useAuth } from '../../../../../lib/auth';
import { api } from '../../../../../lib/api';
import { confirmReload } from '../../../../../lib/confirm';
import { useDiscardPage } from '../../../../../lib/useBack';
import {
  Button,
  ErrorBanner,
  ErrorView,
  Heading,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../../../../components/ui';

import { DayStrip } from '../../../../../components/DayStrip';
import { PoiDetailFields } from '../../../../../components/PoiDetailFields';

type PoiForm = PoiDetailForm & { dayIndex: number };

function selectPoi(view: TripView, poiId: string) {
  for (const day of view.days) {
    const poi = day.pois.find((p) => p.poi_id === poiId);
    if (poi)
      return {
        ordinal: day.pois.indexOf(poi) + 1,
        poi,
        form: { ...poiDetailForm(poi), dayIndex: day.day_index },
      };
  }
  return null;
}

export default function PoiEditScreen() {
  const { tripId, poiId } = useLocalSearchParams<{ tripId: string; poiId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  // 단건 POI GET이 없어 trip 뷰 캐시를 쓰되, `select`로 이 POI와 편집 권한만 구독한다(issue #215/#206 —
  // 다른 POI/일자 변경으로는 리렌더하지 않고, 진입 시 권한은 다시 확인한다).
  const { user } = useAuth();
  const poiQuery = useQuery({
    staleTime: 0,
    queryKey: queryKeys.trips.detail(tripId),
    queryFn: () => api.trips.get(tripId),
    enabled: Boolean(tripId),
    select: (view) => ({
      selected: selectPoi(view, poiId),
      days: view.days.map((day) => ({
        index: day.day_index,
        date: day.effective_date ?? day.date,
        title: day.title,
      })),
      editable: tripAccess(view, user?.user_id).editable,
    }),
  });
  const poi = poiQuery.data?.selected?.poi;
  const serverForm = poiQuery.data?.selected?.form;

  // 입력값 = 사용자 편집본(있으면) ?? 서버 값(렌더 중 파생, effect seed 없음).
  // 처음 고칠 때의 값(`base`)과 version을 함께 붙잡는다. 그 뒤 들어온 동행의 수정은 409로 드러난다.
  const [edit, setEdit] = useState<{ form: PoiForm; base: PoiForm; version: number } | null>(null);
  const form = edit?.form ?? serverForm;
  const [error, setError] = useState<string | null>(null);
  const change = (part: Partial<PoiForm>) => {
    if (!poi || !serverForm || saveMutation.isPending) return;
    setError(null);
    setEdit((previous) => {
      const opened = previous ?? { form: serverForm, base: serverForm, version: poi.version };
      return { ...opened, form: { ...opened.form, ...part } };
    });
  };

  const saveMutation = useMutation({
    mutationFn: ({ version, body }: { version: number; body: PoiUpdate }) =>
      api.pois.update(tripId, poiId, version, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      leave(() => (router.canGoBack() ? router.back() : router.replace(`/trips/${tripId}`)));
    },
    onError: async (err) => {
      setError(friendlyErrorText(err));
      if (!isVersionConflictError(err)) return;
      // 새 값을 다 받은 뒤에 묻는다. 그동안 저장 단추는 기다리는 모양이라 다시 누르지 못한다.
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      confirmReload(() => {
        setEdit(null);
        setError(null);
      });
    },
  });

  const dirty =
    !!edit && !saveMutation.isSuccess && JSON.stringify(edit.form) !== JSON.stringify(edit.base);
  const leave = useDiscardPage({ dirty, busy: saveMutation.isPending });

  if (poiQuery.isLoading || (poiQuery.isFetching && !poiQuery.isFetchedAfterMount)) {
    return (
      <Screen hasHeader scroll={false}>
        <Loading />
      </Screen>
    );
  }
  if (poiQuery.isError) {
    return (
      <Screen hasHeader>
        <ErrorView message={friendlyErrorText(poiQuery.error)} onRetry={() => poiQuery.refetch()} />
      </Screen>
    );
  }
  if (!poiQuery.data?.editable)
    return (
      <Screen hasHeader>
        <Muted>장소를 편집할 권한이 없습니다.</Muted>
      </Screen>
    );
  if (!poi || !serverForm || !form) {
    return (
      <Screen hasHeader>
        <Muted>장소를 찾을 수 없습니다.</Muted>
      </Screen>
    );
  }

  const visitDay = poiQuery.data.days.find((day) => day.index === form.dayIndex);
  const onSave = () => {
    const message = validatePoiDetails(form);
    if (message) return setError(message);
    const base = edit?.base ?? serverForm;
    const unchanged = (Object.keys(base) as (keyof PoiForm)[]).every(
      (key) => base[key] === serverForm[key],
    );
    const body = buildPoiDetailPatch(form);
    // 바꾸지 않은 색·아이콘은 자동 스타일을 유지하고 시간은 초 단위 정보를 보존한다.
    if (form.color === base.color) delete body.custom_marker_color;
    if (form.icon === base.icon) delete body.custom_marker_icon;
    if (form.arrival === base.arrival) delete body.planned_arrival_at;
    if (form.departure === base.departure) delete body.planned_departure_at;
    if (form.dayIndex !== base.dayIndex) body.day_index = form.dayIndex;
    saveMutation.mutate({ version: unchanged || !edit ? poi.version : edit.version, body });
  };

  return (
    <Screen
      hasHeader
      footer={
        <>
          <ErrorBanner message={error} />
          <Button large label="저장" onPress={onSave} loading={saveMutation.isPending} />
        </>
      }
    >
      <View className="gap-6 py-2">
        <View className="gap-1 rounded-pv-control bg-surface-soft p-4">
          <Muted>장소 이름</Muted>
          <Heading>{poi.title ?? '제목 없는 장소'}</Heading>
          <Muted>
            {serverForm.dayIndex}일차 · {poiQuery.data.selected?.ordinal}번째 장소
          </Muted>
        </View>
        {poiQuery.data.days.length > 1 && (
          <View className="gap-2">
            <Subheading>방문일</Subheading>
            <DayStrip
              days={poiQuery.data.days}
              selected={form.dayIndex}
              onSelect={(day) => day !== null && change({ dayIndex: day })}
            />
            <Muted>{[form.dayIndex + '일차', visitDay?.title].filter(Boolean).join(' · ')}</Muted>
          </View>
        )}
        <PoiDetailFields
          date={visitDay?.date}
          form={form}
          currency={poi.currency}
          change={change}
        />
      </View>
    </Screen>
  );
}
