import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isVersionConflictError, queryKeys } from '@pinvi/api-client';
import type { PoiUpdate, TripView, TripViewPoi } from '@pinvi/schemas';
import { friendlyErrorText, validateAmountInput } from '@pinvi/domain';
import { tripAccess } from '../../../../../lib/invites';
import { useAuth } from '../../../../../lib/auth';
import { api } from '../../../../../lib/api';
import { confirmReload } from '../../../../../lib/confirm';
import {
  Body,
  Button,
  Card,
  ErrorBanner,
  ErrorView,
  Field,
  Heading,
  Loading,
  Muted,
  Screen,
} from '../../../../../components/ui';

/** trip 뷰에서 POI 1건만 투영 — 없으면 null(뷰는 있는데 POI가 없는 경우와 로딩을 구분). */
function selectPoi(view: TripView, poiId: string): TripViewPoi | null {
  for (const day of view.days) {
    const found = day.pois.find((p) => p.poi_id === poiId);
    if (found) return found;
  }
  return null;
}

interface PoiForm {
  note: string;
  budget: string;
}

/**
 * POI 필드 편집 — 메모/비용. `poiApi.update`(If-Match version). 여행 편집 화면에서 진입.
 * 마커/시간 등 나머지 필드는 후속.
 */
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
      poi: selectPoi(view, poiId),
      editable: tripAccess(view, user?.user_id).editable,
    }),
  });
  const poi = poiQuery.data?.poi ?? null;

  // 입력값 = 사용자 편집본(있으면) ?? 서버 값(렌더 중 파생, effect seed 없음).
  // poi.budget_amount는 decimal string이라 그대로 초기값으로 쓴다.
  // 처음 고칠 때의 값(`base`)과 version을 함께 붙잡는다. 그 뒤 들어온 동행의 수정은 409로 드러난다.
  const [edit, setEdit] = useState<{ form: PoiForm; base: PoiForm; version: number } | null>(null);
  const serverForm: PoiForm = { note: poi?.user_note ?? '', budget: poi?.budget_amount ?? '' };
  const { note, budget } = edit?.form ?? serverForm;
  const change = (part: Partial<PoiForm>) => {
    if (!poi) return;
    const opened = edit ?? { form: serverForm, base: serverForm, version: poi.version };
    setEdit({ ...opened, form: { ...opened.form, ...part } });
  };
  const [error, setError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: ({ version, body }: { version: number; body: PoiUpdate }) =>
      api.pois.update(tripId, poiId, version, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      router.back();
    },
    onError: async (err) => {
      setError(friendlyErrorText(err));
      if (!isVersionConflictError(err)) return;
      // 새 값을 다 받은 뒤에 묻는다. 그동안 저장 단추는 기다리는 모양이라 다시 누르지 못한다.
      await queryClient.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) });
      confirmReload(() => {
        setEdit(null);
        setError(null);
        setBudgetError(null);
      });
    },
  });

  if (poiQuery.isLoading || (poiQuery.isFetching && !poiQuery.isFetchedAfterMount)) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }
  if (poiQuery.isError) {
    return (
      <Screen>
        <ErrorView message={friendlyErrorText(poiQuery.error)} onRetry={() => poiQuery.refetch()} />
      </Screen>
    );
  }
  if (!poiQuery.data?.editable)
    return (
      <Screen>
        <Muted>장소를 편집할 권한이 없습니다.</Muted>
      </Screen>
    );
  if (!poi) {
    return (
      <Screen>
        <Muted>장소를 찾을 수 없습니다.</Muted>
      </Screen>
    );
  }

  const onSave = () => {
    // 예산 검증(issue #215/#206) — 음수/비숫자/지수는 서버 ZodError 대신 사용자 문구로 차단.
    const amount = validateAmountInput(budget);
    if (!amount.ok) {
      setBudgetError(amount.message);
      return;
    }
    setBudgetError(null);
    setError(null);
    // 순서나 날짜만 옮겨도 장소의 version이 오른다. 메모와 예산이 고치기 시작할 때와 같으면 덮을 것이 없어 새 version을 쓴다.
    const untouched =
      !edit || (edit.base.note === serverForm.note && edit.base.budget === serverForm.budget);
    saveMutation.mutate({
      version: untouched ? poi.version : edit.version,
      body: { user_note: note.trim() || null, budget_amount: amount.value },
    });
  };

  return (
    <Screen>
      <View className="gap-5 py-2">
        <View className="gap-1">
          <Heading>장소 편집</Heading>
          <Body>{poi.title ?? '제목 없는 장소'}</Body>
        </View>

        <Card className="gap-3">
          <ErrorBanner message={error} />
          <Field
            label="메모"
            value={note}
            onChangeText={(v) => change({ note: v })}
            multiline
            numberOfLines={4}
            className="min-h-24"
            placeholder="이 장소에 대한 메모"
          />
          <Field
            label={`예산 (${poi.currency})`}
            value={budget}
            onChangeText={(v) => {
              change({ budget: v });
              setBudgetError(null);
            }}
            error={budgetError ?? undefined}
            keyboardType="numeric"
            placeholder="예: 30000"
          />
          <Button label="저장" onPress={onSave} loading={saveMutation.isPending} />
        </Card>
      </View>
    </Screen>
  );
}
