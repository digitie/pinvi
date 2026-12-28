import {
  Map as MapIcon,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { TripOverview } from '../../../components/TripOverview';
import { colors } from '@pinvi/design-tokens';
import { TripListCard } from '../../../components/TripListCard';
import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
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
  ChipGroup,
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
  { value: 'draft', label: '초안' },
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const q = searchOpen && query.trim().length >= 2 ? debounced : '';
  const trips = useTripPages(scope, q, user?.user_id);
  const groups = groupTrips(trips.data?.pages.flatMap((page) => page.items) ?? []);

  return (
    <Screen hasHeader>
      <View className="gap-3">
        <TripSummary tab={tab} onChange={setTab} groups={trips.data ? groups : undefined} />
        <TripActions
          trips={trips}
          hasTrips={groups[tab].length > 0}
          mapOpen={mapOpen}
          onToggleMap={() => setMapOpen((open) => !open)}
          searchOpen={searchOpen}
          onToggleSearch={() => {
            setQuery('');
            setSearchOpen(!searchOpen);
          }}
        />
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
        <ChipGroup value={scope} options={tripScopes} onChange={setScope} />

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

function TripSummary({
  tab,
  onChange,
  groups,
}: {
  tab: Tab;
  onChange: (value: Tab) => void;
  groups?: Record<Tab, TripResponse[]>;
}) {
  return (
    <View testID="trip-summary" className="flex-row flex-nowrap items-center gap-2">
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        className="max-w-[25%] text-2xl font-bold font-pinvi-bold text-ink"
      >
        여행
      </Text>
      <View className="min-w-0 flex-1 flex-row rounded-md bg-surface-soft">
        {tabs.map(({ value, label }) => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === value }}
            onPress={() => onChange(value)}
            className={`min-h-11 min-w-0 flex-1 items-center justify-center rounded-md ${tab === value ? 'bg-cta' : 'active:opacity-60'}`}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              className={`max-w-full text-sm font-semibold tabular-nums ${tab === value ? 'text-white' : 'text-body'}`}
            >
              {label} {groups ? groups[value].length : '–'}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ToolbarIcon({
  icon: Icon,
  label,
  expanded,
  busy,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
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
      className={`items-center justify-center rounded-md border active:opacity-60 ${disabled ? 'opacity-50' : ''} ${expanded ? 'border-cta bg-cta' : 'border-hairline bg-canvas'}`}
    >
      {busy ? (
        <ActivityIndicator color={palette.ink} />
      ) : (
        <Icon size={20} strokeWidth={2} color={expanded ? colors['on-primary'] : palette.ink} />
      )}
    </Pressable>
  );
}

function TripActions({
  trips,
  searchOpen,
  mapOpen,
  onToggleSearch,
  onToggleMap,
  hasTrips,
}: {
  trips: ReturnType<typeof useTripPages>;
  hasTrips: boolean;
  searchOpen: boolean;
  mapOpen: boolean;
  onToggleSearch: () => void;
  onToggleMap: () => void;
}) {
  const router = useRouter();
  return (
    <View testID="trip-actions" className="flex-row items-center gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="새 여행"
        style={{ height: 44 }}
        className="min-w-0 flex-1 flex-row items-center justify-center gap-1 rounded-md bg-cta px-1 active:bg-cta-hover"
        onPress={() => router.push('/trips/new')}
      >
        <Plus size={18} color={colors['on-primary']} strokeWidth={2.25} />
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className="shrink font-pinvi-semibold text-sm font-semibold text-on-primary"
        >
          새 여행
        </Text>
      </Pressable>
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
      <ToolbarIcon
        icon={RefreshCw}
        label="새로고침"
        disabled={trips.isFetching}
        busy={trips.isRefetching}
        onPress={() => void trips.refetch()}
      />
      <ToolbarIcon icon={Trash2} label="여행 휴지통" onPress={() => router.push('/trips/trash')} />
    </View>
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
  const router = useRouter();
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
      {mapOpen && sorted.length > 0 && user && (
        <TripOverview trips={sorted} userId={user.user_id} />
      )}
      {sorted.map((trip) => (
        <TripListCard
          key={trip.trip_id}
          trip={trip}
          joined={
            scope === 'joined' ||
            (scope === 'all' && user?.user_id != null && trip.owner_user_id !== user.user_id)
          }
          onPress={() => router.push(`/trips/${trip.trip_id}`)}
        />
      ))}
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

function EmptyTrips({ tab, scope, searching, hasMore }: TripFilters & { hasMore: boolean }) {
  if (hasMore) return <EmptyState title="불러온 목록에 해당 여행이 없습니다" />;
  if (searching)
    return (
      <EmptyState title="검색 결과가 없습니다" description="다른 검색어나 필터를 시도해 보세요." />
    );
  const tabLabel = tabs.find((option) => option.value === tab)?.label;
  return (
    <EmptyState
      title={`${tabLabel} 여행이 없습니다`}
      description={scope === 'joined' ? '초대를 수락한 여행이 여기에 표시됩니다.' : undefined}
    />
  );
}
