import { PeriodField } from '../PeriodField';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '../../lib/alert';
import { useRouter } from 'expo-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import {
  buildCopyRequest,
  canCopy,
  initialNoticeCopy,
  validateTripDateRange,
  friendlyErrorText,
  type CopyForm,
} from '@pinvi/domain';
import type { NoticePlan } from '@pinvi/schemas';
import { api } from '../../lib/api';
import { NOTICE_COPY_KEY } from '../../lib/noticeCopyKey';
import { useDraftReport, type DraftRef } from '../../lib/useBack';
import { useAuth } from '../../lib/auth';
import { Body, Button, ChipGroup, ErrorBanner, ErrorView, Field, Loading, Muted } from '../ui';

type Props = {
  plan: NoticePlan;
  /** 복사를 마친 뒤 창을 모두 닫는다. */
  close: () => void;
  /** 적은 것이 있는지, 복사하는 중인지 알린다. 창을 닫기 전에 묻는다. */
  draftRef: DraftRef;
};

export function NoticeCopy(props: Props) {
  const { user } = useAuth();
  return user ? <CopyFormView {...props} key={user.user_id} userId={user.user_id} /> : null;
}

function useCopy(plan: NoticePlan, userId: string) {
  const client = useQueryClient();
  const controller = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  const mutation = useMutation({
    mutationKey: NOTICE_COPY_KEY,
    retry: false,
    mutationFn: ({ form, signal }: { form: CopyForm; signal: AbortSignal }) =>
      api.noticePlans.copy(plan.notice_plan_id, buildCopyRequest(form), { signal }),
    onSettled: (result, _error, { signal }) => {
      controller.current = null;
      if (!result && !signal.aborted) return;
      void client.invalidateQueries({ queryKey: queryKeys.trips.all() });
      void client.invalidateQueries({ queryKey: ['personal-home', userId] });
      void client.invalidateQueries({ queryKey: ['telegram', userId, 'ownedTrips'] });
      if (signal.aborted)
        Alert.alert(
          '여행 목록을 확인하세요',
          '요청을 취소했지만 서버에서 복사가 완료됐을 수 있습니다.',
        );
    },
  });
  function copy(form: CopyForm) {
    if (controller.current || mutation.isSuccess) return;
    controller.current = new AbortController();
    mutation.mutate({ form, signal: controller.current.signal });
  }
  return { mutation, copy };
}

function CopyFormView({ plan, close, draftRef, userId }: Props & { userId: string }) {
  const router = useRouter();
  const [form, setForm] = useState(() => initialNoticeCopy(plan));
  const { mutation, copy } = useCopy(plan, userId);
  const update = (change: Partial<CopyForm>) => {
    if (mutation.isPending) return;
    mutation.reset();
    setForm((prev) => ({ ...prev, ...change }));
  };
  const dateError =
    form.mode === 'new' ? validateTripDateRange(form.startDate, form.endDate) : null;
  const result = mutation.data;
  const [initial] = useState(form);
  const dirty = !result && JSON.stringify(form) !== JSON.stringify(initial);
  useDraftReport(draftRef, dirty, mutation.isPending);
  if (result)
    return (
      <>
        <Body>
          {result.created_trip ? '새 여행을 만들었습니다.' : '기존 여행에 추가했습니다.'} 장소{' '}
          {result.copied_poi_ids.length}곳 복사.
        </Body>
        <Button
          label="여행 보기"
          onPress={() => {
            close();
            router.push('/trips/' + result.trip_id);
          }}
        />
      </>
    );
  return (
    <>
      <ChipGroup
        label="복사 대상"
        value={form.mode}
        options={[
          { value: 'new', label: '새 여행으로' },
          { value: 'existing', label: '기존 여행에 추가' },
        ]}
        onChange={(mode: CopyForm['mode']) => update({ mode })}
      />
      {form.mode === 'new' ? (
        <>
          <Field
            label="여행 제목"
            value={form.title}
            maxLength={200}
            onChangeText={(title) => update({ title })}
          />
          <PeriodField
            label="시작일"
            value={form.startDate}
            onChangeText={(startDate) => update({ startDate })}
          />
          <PeriodField
            label="종료일"
            value={form.endDate}
            onChangeText={(endDate) => update({ endDate })}
          />
          <ErrorBanner message={dateError?.message ?? null} />
        </>
      ) : (
        <OwnedTrips
          userId={userId}
          selected={form.targetTripId}
          choose={(targetTripId) => update({ targetTripId })}
        />
      )}
      {mutation.isError && <ErrorBanner message={friendlyErrorText(mutation.error)} />}
      <Button
        label="복사하기"
        disabled={!canCopy(form) || !!dateError || (form.mode === 'new' && form.title.length > 200)}
        loading={mutation.isPending}
        onPress={() => copy(form)}
      />
    </>
  );
}

function OwnedTrips({
  userId,
  selected,
  choose,
}: {
  userId: string;
  selected: string | null;
  choose: (id: string) => void;
}) {
  // 복사 API는 여행 소유자만 기존 여행에 추가할 수 있다.
  const trips = useInfiniteQuery({
    queryKey: [...queryKeys.trips.list({ bucket: 'all' }), userId, 'owned', ''],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({ scope: 'owned', bucket: 'all', cursor: pageParam, limit: 50 }),
    getNextPageParam: (page, _pages, cursor) =>
      page.has_more && page.cursor !== cursor ? page.cursor : undefined,
    staleTime: 0,
  });
  if (trips.isPending) return <Loading />;
  if (trips.isError)
    return <ErrorView message={friendlyErrorText(trips.error)} onRetry={() => trips.refetch()} />;
  const options = trips.data.pages.flatMap((page) =>
    page.items.map((trip) => ({
      value: trip.trip_id,
      label: [trip.title, trip.start_date].filter(Boolean).join(' · '),
    })),
  );
  return (
    <View className="gap-2">
      {options.length ? (
        <ChipGroup
          label="내가 만든 여행"
          options={options}
          value={selected ?? ''}
          onChange={choose}
        />
      ) : (
        <Muted>추가할 여행이 없습니다. 새 여행으로 만들어 보세요.</Muted>
      )}
      {trips.hasNextPage && (
        <Button
          label="여행 더 보기"
          variant="secondary"
          loading={trips.isFetchingNextPage}
          onPress={() => trips.fetchNextPage()}
        />
      )}
    </View>
  );
}
