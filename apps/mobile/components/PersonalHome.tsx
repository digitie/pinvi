import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { nextTripBadge, SIDO_TOTAL } from '@pinvi/domain';
import type { HomeTripCard, UserHome } from '@pinvi/schemas';
import { api } from '../lib/api';
import { Badge, Body, Button, Muted, Subheading } from './ui';

function TripLink({ trip }: { trip: HomeTripCard }) {
  const router = useRouter();
  const badge = nextTripBadge(trip);
  return (
    <Pressable
      accessibilityRole="button"
      className="gap-1 rounded-md bg-surface-soft p-4 active:opacity-80"
      onPress={() => router.push(`/trips/${trip.trip_id}`)}
    >
      <View className="flex-row flex-wrap items-center gap-2">
        {badge && <Badge label={badge} />}
        {trip.joined && <Badge label="동행" />}
        <Subheading>{trip.title}</Subheading>
      </View>
      <Muted>
        {[trip.region_name || trip.region_hint, trip.start_date, `장소 ${trip.place_count}곳`]
          .filter(Boolean)
          .join(' · ')}
      </Muted>
    </Pressable>
  );
}

export function HomeSummary({ home }: { home: UserHome }) {
  const router = useRouter();
  const { stats, next_trip: next } = home;
  const rows = [
    ['여행', stats.completed_trip_count + '번'],
    ['여행한 날', stats.travel_day_count + '일'],
    ['장소', stats.visited_place_count + '곳'],
    ['지역', stats.region_count + '/' + SIDO_TOTAL],
  ];
  return (
    <View className="gap-3">
      {next ? (
        <TripLink trip={next} />
      ) : (
        <Button label="새 여행 만들기" onPress={() => router.push('/trips/new')} />
      )}
      <View className="flex-row flex-wrap justify-between gap-2">
        {rows.map(([label, value]) => (
          <View key={label} className="items-center">
            <Subheading>{value}</Subheading>
            <Muted>{label}</Muted>
          </View>
        ))}
      </View>
      {home.recent_trips.length > 0 && (
        <>
          <Subheading>최근 다녀온 여행</Subheading>
          {home.recent_trips.slice(0, 2).map((trip) => (
            <TripLink key={trip.trip_id} trip={trip} />
          ))}
        </>
      )}
    </View>
  );
}

export function PersonalHome({ userId }: { userId: string }) {
  const focused = useIsFocused();
  const query = useQuery({
    queryKey: ['personal-home', userId],
    queryFn: () => api.user.getHome(),
    enabled: focused,
    staleTime: 0,
    retry: 1,
  });
  if (query.data) return <HomeSummary home={query.data} />;
  if (query.isError)
    return (
      <Button
        variant="secondary"
        label="여행 요약 다시 불러오기"
        onPress={() => void query.refetch()}
      />
    );
  return <Body>여행 정보를 불러오는 중…</Body>;
}
