import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { CalendarDays, ChevronRight, MapPin, Plus } from 'lucide-react-native';
import { formatTripDate, formatTripDateRange, nextTripBadge, SIDO_TOTAL } from '@pinvi/domain';
import type { HomeTripCard, UserHome } from '@pinvi/schemas';
import { api } from '../lib/api';
import { usePalette } from '../lib/theme';
import { Badge, Body, Button, Subheading } from './ui';

function tripDates({ start_date: start, end_date: end }: HomeTripCard) {
  if (!start) return '날짜 미정';
  if (!end || start === end) return formatTripDate(start);
  return formatTripDateRange(start, end);
}

function TripLink({ trip, featured = false }: { trip: HomeTripCard; featured?: boolean }) {
  const router = useRouter();
  const palette = usePalette();
  const badge = nextTripBadge(trip);
  const dates = tripDates(trip);
  return (
    <Pressable
      accessibilityRole="button"
      className={
        featured
          ? 'gap-2 rounded-sm border border-hairline p-5 active:opacity-60'
          : 'min-h-14 flex-row items-center gap-3 py-2 active:opacity-60'
      }
      onPress={() => router.push(`/trips/${trip.trip_id}`)}
    >
      {featured && (
        <View className="flex-row items-center gap-2">
          <CalendarDays size={16} color={palette.ink} opacity={0.65} />
          <Text className="flex-1 text-sm font-semibold text-muted">
            {trip.phase === 'ongoing' ? '지금 여행 중' : '다음 여행'}
          </Text>
          {badge && (
            <Text className="rounded-full bg-primary px-2.5 py-0.5 text-sm font-semibold text-on-primary">
              {badge}
            </Text>
          )}
        </View>
      )}
      <View className={featured ? 'gap-1' : 'flex-1'}>
        <View className="flex-row items-center gap-2">
          <Text
            numberOfLines={1}
            className={
              featured
                ? 'shrink text-xl font-bold text-ink'
                : 'shrink text-base font-semibold text-ink'
            }
          >
            {trip.title}
          </Text>
          {trip.joined && <Badge label="동행" />}
        </View>
        <Text className="text-sm leading-5 text-muted">
          {[dates, trip.region_name ?? trip.region_hint, `장소 ${trip.place_count}곳`]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      {!featured && trip.phase === 'upcoming' && badge && (
        <Text className="text-sm font-semibold text-ink">{badge}</Text>
      )}
      {!featured && <ChevronRight size={16} color={palette.ink} opacity={0.65} />}
    </Pressable>
  );
}

export function HomeSummary({ home }: { home: UserHome }) {
  const router = useRouter();
  const palette = usePalette();
  const { stats, next_trip: next } = home;
  const rows = [
    ['다녀온 여행', stats.completed_trip_count, '번'],
    ['여행한 날', stats.travel_day_count, '일'],
    ['다녀온 장소', stats.visited_place_count, '곳'],
    ['다녀온 지역', stats.region_count, '/' + SIDO_TOTAL],
  ] as const;
  return (
    <View className="gap-8">
      {next?.start_date ? (
        <TripLink featured trip={next} />
      ) : (
        <View className="rounded-sm border border-hairline p-5">
          <Text className="text-sm font-semibold leading-5 text-ink">
            {stats.trip_count ? '예정된 여행이 없습니다.' : '아직 여행이 없습니다.'}
          </Text>
          <Text className="mt-1 text-sm leading-5 text-muted">
            지도에서 장소를 고르고 일자에 담아 다음 여행을 계획해 보세요.
          </Text>
          <Button
            icon={Plus}
            label="새 여행 만들기"
            className="mt-4 self-start"
            onPress={() => router.push('/trips/new')}
          />
        </View>
      )}
      <View className="gap-2">
        <View className="flex-row flex-wrap gap-y-5 border-y border-hairline py-5">
          {rows.map(([label, value, unit], index) => (
            <View key={label} className="w-1/2 gap-1" style={{ paddingLeft: (index % 2) * 8 }}>
              <Text className="text-sm leading-5 text-muted">{label}</Text>
              <View className="flex-row items-baseline gap-0.5">
                <Text className="text-3xl font-bold leading-8 text-ink">{value}</Text>
                <Text className="text-sm font-semibold text-muted">{unit}</Text>
              </View>
            </View>
          ))}
        </View>
        <Text className="text-sm leading-5 text-muted">{`전체 여행 ${stats.trip_count}개 · 예정 ${stats.upcoming_trip_count + stats.ongoing_trip_count}개 · 날짜 미정 ${stats.undated_trip_count}개`}</Text>
      </View>
      {home.regions.length > 0 && (
        <View className="gap-3">
          <Subheading>다녀온 지역</Subheading>
          <View className="flex-row flex-wrap gap-2">
            {home.regions.map((region) => (
              <View
                key={region.code}
                className="min-h-9 flex-row items-center gap-2 rounded-full border border-hairline px-3"
              >
                <Text className="text-sm font-semibold text-ink">{region.name}</Text>
                <Text className="text-sm text-muted">
                  {region.place_count ? region.place_count + '곳' : '여행 ' + region.trip_count}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
      {home.upcoming_trips.length > 0 && (
        <View className="gap-2">
          <Subheading>계획 중인 여행</Subheading>
          <View>
            {home.upcoming_trips.map((trip) => (
              <TripLink key={trip.trip_id} trip={trip} />
            ))}
          </View>
        </View>
      )}
      {stats.trip_count > 0 && (
        <View className="gap-2">
          <Subheading>최근 다녀온 여행</Subheading>
          {home.recent_trips.length ? (
            <View>
              {home.recent_trips.map((trip) => (
                <TripLink key={trip.trip_id} trip={trip} />
              ))}
            </View>
          ) : (
            <Text className="text-sm text-muted">여행 날짜가 지나면 다녀온 여행으로 모입니다.</Text>
          )}
        </View>
      )}
      {home.recent_places.length > 0 && (
        <View>
          <Subheading className="mb-2">최근 다녀온 장소</Subheading>
          {home.recent_places.map((place) => (
            <Pressable
              key={place.poi_id}
              accessibilityRole="button"
              className="min-h-14 flex-row items-center gap-3 py-2 active:opacity-60"
              onPress={() => router.push(`/trips/${place.trip_id}`)}
            >
              <MapPin size={16} color={palette.ink} opacity={0.65} />
              <View className="flex-1">
                <Text numberOfLines={1} className="text-base font-semibold text-ink">
                  {place.name}
                </Text>
                <Text numberOfLines={1} className="text-sm text-muted">
                  {[formatTripDate(place.visited_on), place.region_name, place.trip_title]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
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
