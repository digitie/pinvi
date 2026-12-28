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
      {home.upcoming_trips.some((t) => t.trip_id !== next?.trip_id) && (
        <>
          <Subheading>다가오는 여행</Subheading>
          {home.upcoming_trips
            .filter((t) => t.trip_id !== next?.trip_id)
            .map((trip) => (
              <TripLink key={trip.trip_id} trip={trip} />
            ))}
        </>
      )}
      {home.recent_trips.length > 0 && (
        <>
          <Subheading>최근 다녀온 여행</Subheading>
          {home.recent_trips.map((trip) => (
            <TripLink key={trip.trip_id} trip={trip} />
          ))}
        </>
      )}
      {home.recent_places.length > 0 && (
        <>
          <Subheading>최근 다녀온 장소</Subheading>
          {home.recent_places.map((place) => (
            <Pressable
              key={place.poi_id}
              accessibilityRole="button"
              className="min-h-12 justify-center"
              onPress={() => router.push(`/trips/${place.trip_id}`)}
            >
              <Body>{place.name}</Body>
              <Muted>
                {place.visited_on} · {place.trip_title}
              </Muted>
            </Pressable>
          ))}
        </>
      )}
      {home.regions.length > 0 && (
        <>
          <Subheading>다녀온 지역</Subheading>
          <View className="flex-row flex-wrap gap-2">
            {home.regions.map((region) => (
              <Badge
                key={region.code}
                label={
                  region.name + ' · ' + region.trip_count + '회 · ' + region.place_count + '곳'
                }
              />
            ))}
          </View>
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
