import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { TripResponse } from '@pinvi/schemas';
import { queryKeys } from '@pinvi/api-client';
import { useDebounce } from '@pinvi/hooks';
import { friendlyErrorText } from '@pinvi/domain';
import { useAuth } from '../../../lib/auth';
import { tripScopes, type TripScope } from '../../../lib/tripScope';
import { api } from '../../../lib/api';
import {
  Badge,
  Body,
  Button,
  ChipGroup,
  EmptyState,
  ErrorView,
  Loading,
  Muted,
  Screen,
  Subheading,
} from '../../../components/ui';

const STATUS_LABELS: Record<string, string> = {
  draft: '초안',
  planned: '계획됨',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

function dateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '날짜 미정';
  if (start && end) return start === end ? start : `${start} ~ ${end}`;
  return start ?? end ?? '';
}

type Tab = 'future' | 'past' | 'draft';
const tabs: { value: Tab; label: string }[] = [
  { value: 'future', label: '예정' },
  { value: 'past', label: '과거' },
  { value: 'draft', label: '초안' },
];

function useTripPages(scope: TripScope, debounced: string, tab: Tab) {
  const { user } = useAuth();
  return useInfiniteQuery({
    queryKey: [...queryKeys.trips.list({ bucket: 'all' }), user?.user_id, scope, debounced, tab],
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({
        scope,
        bucket: tab === 'draft' ? 'all' : tab,
        status: tab === 'draft' ? 'draft' : undefined,
        q: debounced || undefined,
        limit: 50,
        cursor: pageParam,
      }),
    getNextPageParam: (page) => (page.has_more ? page.cursor : undefined),
  });
}

/** 내 여행 목록 — 웹 `(app)/trips` 대응. 검색 + 카드 목록 + 상세 이동. */
export default function TripsScreen() {
  const router = useRouter();
  const { scope: initial } = useLocalSearchParams<{ scope?: string }>();
  const [scope, setScope] = useState<TripScope>(
    initial === 'owned' || initial === 'joined' ? initial : 'all',
  );
  const [tab, setTab] = useState<Tab>('future');
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query.trim().length >= 2 ? query.trim() : '', 300);

  return (
    <Screen>
      <View className="gap-4 py-2">
        <View className="flex-row items-center justify-between">
          <Subheading>여행</Subheading>
          <ChipGroup value={tab} options={tabs} onChange={setTab} />
        </View>
        <Button label="+ 새 여행" onPress={() => router.push('/trips/new')} />
        <ChipGroup value={scope} options={tripScopes} onChange={setScope} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="여행 검색 · 두 글자 이상"
          maxLength={120}
          placeholderTextColor="#929292"
          autoCapitalize="none"
          className="min-h-11 rounded-md border border-hairline bg-canvas px-3 py-2.5 text-base text-ink"
        />

        <TripResults tab={tab} scope={scope} debounced={debounced} />
      </View>
    </Screen>
  );
}

function TripResults({ scope, debounced, tab }: { tab: Tab; scope: TripScope; debounced: string }) {
  const tripsQuery = useTripPages(scope, debounced, tab);
  if (tripsQuery.isPending) return <Loading />;
  if (tripsQuery.isError && !tripsQuery.isFetchNextPageError) {
    return (
      <ErrorView
        message={friendlyErrorText(tripsQuery.error)}
        onRetry={() => tripsQuery.refetch()}
      />
    );
  }
  const items = tripsQuery.data.pages.flatMap((page) => page.items);
  if (!items.length) return <EmptyTrips scope={scope} searching={!!debounced} />;
  return (
    <View className="gap-3">
      <TripRows items={items} />
      {tripsQuery.hasNextPage ? (
        <Button
          label={tripsQuery.isFetchNextPageError ? '더보기 다시 시도' : '더보기'}
          variant="secondary"
          loading={tripsQuery.isFetchingNextPage}
          disabled={tripsQuery.isFetching}
          onPress={() => void tripsQuery.fetchNextPage()}
        />
      ) : null}
    </View>
  );
}

function EmptyTrips({ scope, searching }: { scope: TripScope; searching: boolean }) {
  return (
    <EmptyState
      title={searching ? '검색 결과가 없습니다' : '아직 여행이 없습니다'}
      description={
        searching
          ? '다른 검색어를 시도해 보세요.'
          : scope === 'joined'
            ? '초대를 수락한 여행이 여기에 표시됩니다.'
            : '추천 여행에서 일정을 복사해 시작해 보세요.'
      }
    />
  );
}

function TripRows({ items }: { items: TripResponse[] }) {
  const router = useRouter();
  const { user } = useAuth();
  return (
    <>
      {items.map((trip) => (
        <Pressable
          key={trip.trip_id}
          accessibilityRole="button"
          onPress={() => router.push(`/trips/${trip.trip_id}`)}
          className="gap-1.5 rounded-md border border-hairline-soft bg-canvas p-4 active:opacity-80"
        >
          <Subheading>{trip.title}</Subheading>
          <Muted>{dateRange(trip.start_date, trip.end_date)}</Muted>
          {trip.region_hint ? <Body>{trip.region_hint}</Body> : null}
          {trip.owner_user_id !== user?.user_id ? <Badge label="동행" /> : null}
          <Badge label={STATUS_LABELS[trip.status] ?? trip.status} />
        </Pressable>
      ))}
    </>
  );
}
