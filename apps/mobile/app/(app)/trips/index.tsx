import { SegmentedChoice } from '../../../components/SegmentedChoice';
import {
  SlidersHorizontal,
  ChevronDown,
  Check,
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
import { ActivityIndicator, ScrollView, Pressable, Text, TextInput, View } from 'react-native';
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
  const client = useQueryClient();
  const palette = usePalette();
  const [scopeOpen, setScopeOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const q = searchOpen && query.trim().length >= 2 ? debounced : '';
  const trips = useTripPages(scope, q, user?.user_id);
  const groups = groupTrips(trips.data?.pages.flatMap((page) => page.items) ?? []);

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
    <Screen hasHeader scroll={false} contentClassName="px-0! py-0!">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 104 }}
      >
        <View className="gap-2">
          <View testID="trip-summary" className="mb-1 flex-row items-center gap-2">
            <Heading>여행</Heading>
            <View className="flex-1">
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                className="shrink text-right text-sm text-muted"
              >
                {trips.data
                  ? `예정 ${groups.future.length} · 과거 ${groups.past.length} · 초안 ${groups.draft.length}`
                  : '예정 – · 과거 – · 초안 –'}
              </Text>
            </View>
          </View>
          <SegmentedChoice value={tab} options={tabs} onChange={setTab} />
          <View className="flex-row items-center justify-between">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="여행 범위 선택"
              accessibilityValue={{ text: tripScopes.find((item) => item.value === scope)?.label }}
              accessibilityState={{ expanded: scopeOpen }}
              onPress={() => {
                setScopeOpen(!scopeOpen);
                setToolsOpen(false);
              }}
              className="min-h-[48px] flex-row items-center gap-1 active:opacity-60"
            >
              <Text className="text-base font-bold text-ink">
                {scope === 'all'
                  ? '전체 여행'
                  : tripScopes.find((item) => item.value === scope)?.label}
              </Text>
              <ChevronDown size={16} color={palette.ink} />
            </Pressable>
            <View testID="trip-actions" className="flex-row">
              <ToolbarIcon
                icon={searchOpen ? X : Search}
                label={searchOpen ? '검색 닫기' : '여행 검색'}
                expanded={searchOpen}
                onPress={() => {
                  setScopeOpen(false);
                  setQuery('');
                  setToolsOpen(false);
                  setSearchOpen(!searchOpen);
                }}
              />
              <ToolbarIcon
                icon={SlidersHorizontal}
                label="여행 목록 더보기"
                expanded={toolsOpen}
                onPress={() => {
                  setScopeOpen(false);
                  setToolsOpen(!toolsOpen);
                }}
              />
            </View>
          </View>
          {scopeOpen && (
            <SegmentedChoice
              value={scope}
              options={tripScopes}
              onChange={(value) => {
                setScope(value);
                setScopeOpen(false);
              }}
            />
          )}
          {toolsOpen && (
            <TripTools
              mapOpen={mapOpen}
              hasTrips={groups[tab].length > 0}
              draftSelected={tab === 'draft'}
              draftCount={groups.draft.length}
              onToggleMap={() => setMapOpen(!mapOpen)}
              onToggleDraft={() => setTab(tab === 'draft' ? 'future' : 'draft')}
              onDismiss={() => setToolsOpen(false)}
              refreshing={trips.isFetching}
              onRefresh={refresh}
              onTrash={() => router.push('/trips/trash')}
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
              underlineColorAndroid="transparent"
              placeholderTextColor={colors['muted-soft']}
              autoCapitalize="none"
              className="min-h-[56px] rounded-full bg-surface-soft px-4 py-2.5 text-base text-ink"
            />
          ) : null}

          <TripResults
            mapOpen={mapOpen}
            trips={trips}
            items={groups[tab]}
            tab={tab}
            scope={scope}
            searching={!!q}
          />
        </View>
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="새 여행"
        onPress={() => router.push('/trips/new')}
        android_ripple={{ color: '#ffffff38' }}
        className="absolute bottom-4 right-4 min-h-14 flex-row items-center justify-center gap-2 rounded-full bg-cta px-6 active:opacity-80"
      >
        <Plus color={colors['on-primary']} size={22} />
        <Text className="text-base font-semibold text-on-primary">새 여행</Text>
      </Pressable>
    </Screen>
  );
}

function TripTools({
  mapOpen,
  hasTrips,
  draftSelected,
  draftCount,
  onToggleMap,
  onToggleDraft,
  onDismiss,
  refreshing,
  onRefresh,
  onTrash,
}: {
  mapOpen: boolean;
  hasTrips: boolean;
  draftSelected: boolean;
  draftCount: number;
  onToggleMap: () => void;
  onToggleDraft: () => void;
  onDismiss: () => void;
  refreshing: boolean;
  onRefresh: () => void;
  onTrash: () => void;
}) {
  const palette = usePalette();
  const actions = [
    {
      label: mapOpen ? '여행 지도 접기' : '지도에서 여행 보기',
      icon: MapIcon,
      disabled: !hasTrips && !mapOpen,
      run: onToggleMap,
    },
    {
      label: draftSelected ? '초안 필터 해제' : '초안만 보기 (' + draftCount + ')',
      icon: Check,
      run: onToggleDraft,
    },
    { label: '새로고침', icon: RefreshCw, disabled: refreshing, run: onRefresh },
    { label: '여행 휴지통', icon: Trash2, run: onTrash },
  ];
  return (
    <View className="self-end rounded-xl border border-hairline bg-surface-soft p-1">
      {actions.map(({ label, icon: Icon, disabled, run }) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={disabled}
          onPress={() => {
            onDismiss();
            run();
          }}
          className={`min-h-[48px] flex-row items-center gap-3 px-4 active:opacity-60 ${disabled ? 'opacity-50' : ''}`}
        >
          <Icon size={19} color={palette.ink} />
          <Text className="text-base text-ink">{label}</Text>
        </Pressable>
      ))}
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
      style={{ width: 48, height: 48 }}
      android_ripple={{ color: '#88888840' }}
      className={`items-center justify-center rounded-full overflow-hidden active:opacity-60 ${disabled ? 'opacity-50' : ''} ${expanded ? 'bg-cta' : ''}`}
    >
      {busy ? (
        <ActivityIndicator color={palette.ink} />
      ) : (
        <Icon size={20} strokeWidth={2} color={expanded ? colors['on-primary'] : palette.ink} />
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
          featured={index === 0}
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
    <View className="gap-1 rounded-pv-panel bg-surface-soft p-6">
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
