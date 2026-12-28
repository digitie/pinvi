import { CalendarPlus, MapPinned } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useCallback, useMemo, useLayoutEffect, useRef, useState } from 'react';
import { FlatList, Modal, ScrollView, View } from 'react-native';
import {
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import { appendRank, friendlyErrorText, isPlannedFeature, plannedFeatureIds } from '@pinvi/domain';
import {
  CoordSchema,
  type FeatureSummary,
  type TripResponse,
  type TripViewDay,
} from '@pinvi/schemas';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { tripAccess } from '../lib/invites';
import { Button, ChipGroup, ErrorBanner, ErrorView, Loading, Muted, Subheading } from './ui';

type Addable = Pick<
  FeatureSummary,
  'feature_id' | 'name' | 'coord' | 'same_feature_ids' | 'category' | 'route'
> & {
  kind: string;
  marker_color: string | null;
  marker_icon: string | null;
  preferredDate?: string | null;
};
type Place = { item: Addable; userId: string };

export default function AddMapPlace({ item, tripId }: { item: FeatureSummary; tripId?: string }) {
  return item.kind === 'place' ? <AddToItinerary item={item} tripId={tripId} /> : null;
}

export function AddToItinerary({ item, tripId }: { item: Addable; tripId?: string }) {
  const { user } = useAuth();
  if (!user || !item.feature_id || !CoordSchema.safeParse(item.coord).success) return null;
  return <PlaceAction key={user.user_id} userId={user.user_id} item={item} initialTrip={tripId} />;
}

function PlaceAction({ item, userId, initialTrip }: Place & { initialTrip?: string }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [tripId, setTripId] = useState(initialTrip);
  const saving = useIsMutating({ mutationKey: ['add-map-place', userId, item.feature_id] }) > 0;
  const close = () => {
    if (!saving) setOpen(false);
  };
  return (
    <>
      <Button
        icon={CalendarPlus}
        label="일정에 추가"
        onPress={() => {
          setTripId(initialTrip);
          setOpen(true);
        }}
      />
      {open && (
        <Modal transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={close}>
          <View className="flex-1 justify-end bg-scrim-sheet">
            <View
              style={{
                paddingBottom: insets.bottom + 16,
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
              }}
              className="max-h-[85%] gap-3 bg-canvas px-5 pt-4"
            >
              <View className="flex-row items-center gap-2">
                <Subheading className="flex-1">{item.name}</Subheading>
                <Button label="닫기" disabled={saving} variant="ghost" onPress={close} />
              </View>
              {tripId ? (
                <DayPicker
                  item={item}
                  userId={userId}
                  tripId={tripId}
                  changeTrip={() => setTripId(undefined)}
                  close={close}
                />
              ) : (
                <TripPicker userId={userId} choose={setTripId} />
              )}
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

export function TripPicker({ userId, choose }: { userId: string; choose: (id: string) => void }) {
  const trips = useInfiniteQuery({
    queryKey: [...queryKeys.trips.list({ bucket: 'all' }), userId, 'all', ''],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.trips.listPage({ scope: 'all', bucket: 'all', limit: 50, cursor: pageParam }),
    getNextPageParam: (page, _pages, cursor) =>
      page.has_more && page.cursor !== cursor ? page.cursor : undefined,
    staleTime: 0,
  });
  const items = useMemo(() => trips.data?.pages.flatMap((page) => page.items) ?? [], [trips.data]);
  const renderTrip = useCallback(
    ({ item }: { item: TripResponse }) => <TripOption trip={item} choose={choose} />,
    [choose],
  );
  if (trips.isPending) return <Loading />;
  if (trips.isError)
    return <ErrorView message={friendlyErrorText(trips.error)} onRetry={() => trips.refetch()} />;
  return (
    <FlatList
      data={items}
      keyExtractor={(trip) => trip.trip_id}
      contentContainerStyle={{ gap: 8 }}
      ListHeaderComponent={<Muted>추가할 여행을 선택하세요.</Muted>}
      ListEmptyComponent={<Muted>선택할 여행이 없습니다.</Muted>}
      renderItem={renderTrip}
      ListFooterComponent={
        trips.hasNextPage ? (
          <Button
            label="여행 더 보기"
            loading={trips.isFetchingNextPage}
            onPress={() => trips.fetchNextPage()}
          />
        ) : undefined
      }
    />
  );
}

function TripOption({ trip, choose }: { trip: TripResponse; choose: (id: string) => void }) {
  return (
    <Button
      variant="secondary"
      icon={MapPinned}
      className="justify-start"
      label={[trip.title, trip.start_date].filter(Boolean).join(' · ')}
      onPress={() => choose(trip.trip_id)}
    />
  );
}

type Destination = Place & { tripId: string; changeTrip: () => void; close: () => void };

function DayPicker(props: Destination) {
  const { tripId, userId } = props;
  const detail = useQuery({
    queryKey: ['map-place-trip', userId, tripId],
    queryFn: () => api.trips.get(tripId),
    gcTime: 0,
    staleTime: 0,
  });
  if (detail.isPending) return <Loading />;
  if (detail.isError)
    return <ErrorView message={friendlyErrorText(detail.error)} onRetry={() => detail.refetch()} />;
  const view = detail.data;
  return (
    <>
      <Subheading>{view.trip.title}</Subheading>
      {tripAccess(view, userId).editable ? (
        <SavePlace {...props} days={view.days} />
      ) : (
        <>
          <Muted>이 여행을 편집할 권한이 없습니다.</Muted>
          <Button label="다른 여행 선택" variant="secondary" onPress={props.changeTrip} />
        </>
      )}
    </>
  );
}

function alreadyAdded(day: TripViewDay, item: Addable) {
  return isPlannedFeature(plannedFeatureIds([day]), item);
}

function SavePlace({
  item,
  userId,
  tripId,
  days,
  changeTrip,
  close,
}: Destination & { days: TripViewDay[] }) {
  const [index, setIndex] = useState(() =>
    item.preferredDate
      ? days.find((day) => (day.effective_date ?? day.date) === item.preferredDate)?.day_index
      : undefined,
  );
  const selected = days.find((day) => day.day_index === index);
  const client = useQueryClient();
  const pending = useRef(false);
  useLayoutEffect(
    () => () => {
      pending.current = false;
    },
    [],
  );
  const mutationKey = ['add-map-place', userId, item.feature_id];
  const save = useMutation({
    mutationKey,
    retry: false,
    mutationFn: async (dayIndex: number) => {
      // 동행이 바꾼 일정과 권한을 반영하고 최신 순서 뒤에 붙인다.
      const view = await api.trips.get(tripId);
      if (!pending.current || !tripAccess(view, userId).editable)
        throw new Error('이 여행을 편집할 권한이 없습니다.');
      const day = view.days.find((d) => d.day_index === dayIndex);
      if (!day || alreadyAdded(day, item))
        throw new Error('일정이 변경되었습니다. 일차를 다시 확인하세요.');
      return api.pois.create(tripId, {
        day_index: dayIndex,
        sort_order: appendRank(day.pois.at(-1)?.sort_order ?? null),
        feature_id: item.feature_id,
        source: 'feature',
        external_ref: null,
        currency: 'KRW',
        feature_snapshot: {
          coord: CoordSchema.parse(item.coord),
          name: item.name,
          title: item.name,
          marker_color: item.marker_color,
          marker_icon: item.marker_icon,
          category: item.category ?? null,
          kind: item.kind,
          ...(item.route ? { route: item.route } : {}),
        },
      });
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId) }),
        client.invalidateQueries({ queryKey: queryKeys.trips.list({}) }),
        client.invalidateQueries({ queryKey: ['personal-home', userId] }),
        client.invalidateQueries({ queryKey: ['map-place-trip', userId, tripId] }),
        client.invalidateQueries({ queryKey: ['telegram', userId, 'preview', tripId] }),
      ]),
    onError: () => {
      pending.current = false;
    },
  });
  if (save.isSuccess)
    return (
      <>
        <Muted>{save.variables}일차에 추가했습니다.</Muted>
        <Button label="완료" onPress={close} />
      </>
    );
  const duplicate = selected && alreadyAdded(selected, item);
  return (
    <>
      <Button
        label="다른 여행 선택"
        variant="secondary"
        disabled={save.isPending}
        onPress={changeTrip}
      />
      <ScrollView>
        {days.length ? (
          <ChipGroup
            label="일차 선택"
            value={String(index)}
            options={days.map((day) => ({
              value: String(day.day_index),
              label: [day.day_index + '일차', day.effective_date ?? day.date]
                .filter(Boolean)
                .join(' · '),
            }))}
            onChange={(value) => {
              if (!pending.current) setIndex(Number(value));
            }}
          />
        ) : (
          <Muted>추가할 일차가 없습니다.</Muted>
        )}
      </ScrollView>
      {duplicate && <Muted>이 일차에 이미 추가된 장소입니다.</Muted>}
      {save.isError && <ErrorBanner message={friendlyErrorText(save.error)} />}
      <Button
        label="선택한 일차에 추가"
        loading={save.isPending}
        disabled={!selected || duplicate}
        onPress={() => {
          if (!selected || duplicate || pending.current || client.isMutating({ mutationKey }))
            return;
          pending.current = true;
          save.mutate(selected.day_index);
        }}
      />
    </>
  );
}
