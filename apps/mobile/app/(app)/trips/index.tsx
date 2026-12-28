import {
  ChevronRight,
  Map as MapIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { TripOverview, useTripPoints } from '../../../components/TripOverview';
import { colors } from '@pinvi/design-tokens';
import { TripListCard } from '../../../components/TripListCard';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { TripResponse } from '@pinvi/schemas';
import { queryKeys } from '@pinvi/api-client';
import { useDebounce } from '@pinvi/hooks';
import { friendlyErrorText, compareTripsBySchedule, isPastTrip } from '@pinvi/domain';
import { usePalette } from '../../../lib/theme';
import { useAuth } from '../../../lib/auth';
import { tripScopes, type TripScope } from '../../../lib/tripScope';
import { api } from '../../../lib/api';
import {
  Button,
  Heading,
  EmptyState,
  ErrorView,
  Loading,
  Muted,
  Screen,
} from '../../../components/ui';

type Tab = 'future' | 'past' | 'draft';
const tabs: { value: Tab; label: string }[] = [
  { value: 'future', label: '예정' },
  { value: 'past', label: '과거' },
];

function useTripPages(scope: TripScope, debounced: string, userId: string | undefined) {
  return useInfiniteQuery({
    queryKey: [...queryKeys.trips.list({ bucket: 'all' }), userId, scope, debounced],
    staleTime: 0,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({
        scope,
        bucket: 'all',
        q: debounced || undefined,
        limit: 50,
        cursor: pageParam,
      }),
    getNextPageParam: (page, _pages, cursor) =>
      page.has_more && page.cursor !== cursor ? page.cursor : undefined,
  });
}

function groupTrips(items: TripResponse[]) {
  const groups: Record<Tab, TripResponse[]> = { future: [], past: [], draft: [] };
  // 페이지 경계에서 같은 여행이 다시 오면 최신 응답만 집계한다.
  for (const trip of new Map(items.map((item) => [item.trip_id, item])).values()) {
    const past = isPastTrip(trip);
    groups[past ? 'past' : 'future'].push(trip);
    if (trip.status === 'draft') groups.draft.push(trip);
  }
  return groups;
}

export default function TripsScreen() {
  const { scope: initial } = useLocalSearchParams<{ scope?: string }>();
  const [scope, setScope] = useState<TripScope>(
    initial === 'owned' || initial === 'joined' ? initial : 'all',
  );
  const [tab, setTab] = useState<Tab>('future');
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query.trim().length >= 2 ? query.trim() : '', 300);

  const { user } = useAuth();
  const palette = usePalette();
  const client = useQueryClient();
  const [toolsOpen, setToolsOpen] = useState(false);
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const q = searchOpen && query.trim().length >= 2 ? debounced : '';
  const trips = useTripPages(scope, q, user?.user_id);
  const groups = groupTrips(trips.data?.pages.flatMap((page) => page.items) ?? []);

  function toggleTools() {
    if (toolsOpen) {
      setMapOpen(false);
      setSearchOpen(false);
      setQuery('');
      if (tab === 'draft') setTab('future');
    }
    setToolsOpen(!toolsOpen);
  }

  function refresh() {
    void trips.refetch();
    for (const trip of groups[tab]) {
      void client.refetchQueries({
        queryKey: queryKeys.trips.detail(trip.trip_id),
        exact: true,
        type: 'active',
      });
    }
  }

  return (
    <Screen hasHeader contentClassName="px-4! pt-6!">
      <View className="gap-2">
        <View testID="trip-summary" className="mb-1 flex-row items-center gap-2">
          <Heading>여행</Heading>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="여행 검색 및 지도 도구"
            accessibilityValue={{
              text: `예정 ${groups.future.length} · 과거 ${groups.past.length} · 초안 ${groups.draft.length}`,
            }}
            accessibilityState={{ expanded: toolsOpen }}
            onPress={toggleTools}
            className="min-h-11 flex-1 flex-row items-center active:opacity-60"
          >
            <Text numberOfLines={1} adjustsFontSizeToFit className="shrink text-sm text-muted">
              {trips.data
                ? `예정 ${groups.future.length} · 과거 ${groups.past.length} · 초안 ${groups.draft.length}`
                : '예정 – · 과거 – · 초안 –'}
            </Text>
            <ChevronRight
              size={14}
              color={palette.ink}
              opacity={0.6}
              style={{ transform: [{ rotate: toolsOpen ? '270deg' : '90deg' }] }}
            />
          </Pressable>
          <View testID="trip-actions" className="flex-row">
            <ToolbarIcon
              icon={Trash2}
              label="여행 휴지통"
              onPress={() => router.push('/trips/trash')}
            />
            <ToolbarIcon
              icon={RefreshCw}
              label="새로고침"
              disabled={trips.isFetching}
              busy={trips.isRefetching}
              onPress={refresh}
            />
            <ToolbarIcon
              primary
              icon={Plus}
              label="새 여행"
              onPress={() => router.push('/trips/new')}
            />
          </View>
        </View>
        {toolsOpen && (
          <TripTools
            searchOpen={searchOpen}
            mapOpen={mapOpen}
            hasTrips={groups[tab].length > 0}
            draftSelected={tab === 'draft'}
            draftCount={groups.draft.length}
            onToggleSearch={() => {
              setQuery('');
              setSearchOpen(!searchOpen);
            }}
            onToggleMap={() => setMapOpen(!mapOpen)}
            onToggleDraft={() => setTab(tab === 'draft' ? 'future' : 'draft')}
          />
        )}
        {searchOpen ? (
          <TextInput
            autoFocus
            accessibilityLabel="여행 검색어"
            returnKeyType="search"
            value={query}
            onChangeText={setQuery}
            placeholder="여행 검색 · 두 글자 이상"
            maxLength={120}
            placeholderTextColor={colors['muted-soft']}
            autoCapitalize="none"
            className="min-h-11 rounded-md border border-hairline bg-canvas px-3 py-2.5 text-base text-ink"
          />
        ) : null}
        <View className="flex-row gap-2">
          <Segments value={scope} options={tripScopes} onChange={setScope} weight={1.85} />
          <Segments value={tab} options={tabs} onChange={setTab} weight={1} />
        </View>

        <TripResults
          mapOpen={mapOpen}
          trips={trips}
          items={groups[tab]}
          tab={tab}
          scope={scope}
          searching={!!q}
        />
      </View>
    </Screen>
  );
}

function TripTools({
  searchOpen,
  mapOpen,
  hasTrips,
  draftSelected,
  draftCount,
  onToggleSearch,
  onToggleMap,
  onToggleDraft,
}: {
  searchOpen: boolean;
  mapOpen: boolean;
  hasTrips: boolean;
  draftSelected: boolean;
  draftCount: number;
  onToggleSearch: () => void;
  onToggleMap: () => void;
  onToggleDraft: () => void;
}) {
  return (
    <View className="flex-row items-center gap-2">
      <ToolbarIcon
        icon={searchOpen ? X : Search}
        label={searchOpen ? '검색 닫기' : '여행 검색'}
        expanded={searchOpen}
        onPress={onToggleSearch}
      />
      <ToolbarIcon
        disabled={!hasTrips && !mapOpen}
        icon={MapIcon}
        label={mapOpen ? '여행 지도 접기' : '지도에서 여행 보기'}
        expanded={mapOpen}
        onPress={onToggleMap}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: draftSelected }}
        onPress={onToggleDraft}
        className="min-h-11 justify-center px-2 active:opacity-60"
      >
        <Text className={draftSelected ? 'font-bold text-primary' : 'text-body'}>
          초안 {draftCount}
        </Text>
      </Pressable>
    </View>
  );
}

function Segments<T extends string>({
  value,
  options,
  onChange,
  weight,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  weight: number;
}) {
  return (
    <View style={{ flex: weight }} className="flex-row rounded-md bg-surface-soft p-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            hitSlop={{ top: 4, bottom: 4 }}
            style={{ flex: option.value === 'owned' ? 2.15 : option.value === 'joined' ? 1.6 : 1 }}
            className={`min-h-9 items-center justify-center rounded-full overflow-hidden active:opacity-60 ${active ? 'bg-canvas shadow-sm' : ''}`}
          >
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              className={`max-w-full text-sm font-semibold ${active ? 'text-ink' : 'text-muted'}`}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ToolbarIcon({
  primary = false,
  icon: Icon,
  label,
  expanded,
  busy,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  primary?: boolean;
  label: string;
  expanded?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded, disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      style={{ width: 44, height: 44 }}
      android_ripple={{ color: '#88888840' }}
      className={`items-center justify-center rounded-full overflow-hidden active:opacity-60 ${disabled ? 'opacity-50' : ''} ${expanded || primary ? 'bg-cta' : ''}`}
    >
      {busy ? (
        <ActivityIndicator color={palette.ink} />
      ) : (
        <Icon
          size={20}
          strokeWidth={2}
          color={expanded || primary ? colors['on-primary'] : palette.ink}
        />
      )}
    </Pressable>
  );
}

type TripFilters = { tab: Tab; scope: TripScope; searching: boolean };

function TripResults({
  mapOpen,
  trips,
  items,
  tab,
  scope,
  searching,
}: TripFilters & {
  mapOpen: boolean;
  trips: ReturnType<typeof useTripPages>;
  items: TripResponse[];
}) {
  const { user } = useAuth();
  if (trips.isPending) return <Loading />;
  if (trips.isError && !trips.isFetchNextPageError) {
    return (
      <ErrorView message={friendlyErrorText(trips.error)} onRetry={() => void trips.refetch()} />
    );
  }
  const sorted = [...items].sort(
    tab === 'past' ? (a, b) => compareTripsBySchedule(b, a) : compareTripsBySchedule,
  );
  return (
    <>
      {trips.hasNextPage && <Muted>불러온 여행 기준</Muted>}
      {!sorted.length ? (
        <EmptyTrips tab={tab} scope={scope} searching={searching} hasMore={trips.hasNextPage} />
      ) : null}
      {sorted.length > 0 && (
        <TripRows key={user?.user_id} items={sorted} scope={scope} mapOpen={mapOpen} />
      )}
      {trips.hasNextPage ? (
        <Button
          label={trips.isFetchNextPageError ? '더보기 다시 시도' : '더보기'}
          variant="secondary"
          loading={trips.isFetchingNextPage}
          disabled={trips.isFetching}
          onPress={() => void trips.fetchNextPage()}
        />
      ) : null}
    </>
  );
}

function TripRows({
  items,
  scope,
  mapOpen,
}: {
  items: TripResponse[];
  scope: TripScope;
  mapOpen: boolean;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const queries = useTripPoints(items);
  return (
    <>
      {mapOpen && user && <TripOverview queries={queries} />}
      {items.map((trip, index) => (
        <TripListCard
          key={trip.trip_id}
          trip={trip}
          pointCount={
            queries[index]?.isFetchedAfterMount && queries[index]?.isSuccess
              ? queries[index]?.data?.length
              : undefined
          }
          joined={
            scope === 'joined' ||
            (scope === 'all' && user?.user_id != null && trip.owner_user_id !== user.user_id)
          }
          onPress={() => router.push(`/trips/${trip.trip_id}`)}
        />
      ))}
    </>
  );
}

function EmptyTrips({ tab, scope, searching, hasMore }: TripFilters & { hasMore: boolean }) {
  const router = useRouter();
  if (hasMore) return <Muted>지금까지 불러온 여행 중 이 조건에 맞는 여행이 없습니다.</Muted>;
  if (searching)
    return (
      <EmptyState title="검색 결과가 없습니다" description="다른 검색어나 필터를 시도해 보세요." />
    );
  if (tab === 'draft') return <EmptyState title="초안 여행이 없습니다" />;
  const past = tab === 'past';
  return (
    <View className="gap-1 rounded-sm border border-hairline p-6">
      {scope === 'joined' ? (
        <Text className="text-sm text-muted">
          {past
            ? '지난 동행 여행이 없습니다.'
            : '예정된 동행 여행이 없습니다. 초대를 수락하면 여기에 표시됩니다.'}
        </Text>
      ) : (
        <>
          <Text className="text-sm font-semibold text-ink">
            {past ? '지난 여행이 없습니다.' : '아직 여행이 없습니다.'}
          </Text>
          <Text className="text-sm text-muted">
            {past
              ? '종료된 여행이 생기면 여기에 모입니다.'
              : '제목만 있으면 시작할 수 있어요. 지도에서 장소를 담고 일자별로 정리해 보세요.'}
          </Text>
          {!past && (
            <Button
              className="mt-3 self-start"
              variant="secondary"
              label="여행 추가하기"
              onPress={() => router.push('/trips/new')}
            />
          )}
        </>
      )}
    </View>
  );
}
