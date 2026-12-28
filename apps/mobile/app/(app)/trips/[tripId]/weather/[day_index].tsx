import { View } from 'react-native';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { TripWeatherPeriod } from '@pinvi/schemas';
import { api } from '../../../../../lib/api';
import { useAuth } from '../../../../../lib/auth';
import { validDate, validTrip, visitPeriods } from '../../../../../lib/travelAlerts';
import {
  Screen,
  Card,
  Subheading,
  Body,
  Muted,
  ErrorView,
  Loading,
  Button,
} from '../../../../../components/ui';
import { WeatherIcon } from '../../../../../components/WeatherIcon';

const icons = {
  sun: 'clear',
  partly_cloudy: 'partly',
  cloud: 'cloudy',
  rain: 'rain',
  snow: 'snow',
  fog: 'fog',
  sleet: 'sleet',
  unknown: 'unknown',
} as const;
function Period({
  title,
  value,
  selected,
}: {
  title: string;
  value: TripWeatherPeriod | null;
  selected?: boolean;
}) {
  return (
    <View
      className={
        'flex-1 gap-1 rounded-md border p-3 ' + (selected ? 'border-primary' : 'border-hairline')
      }
    >
      <Muted>
        {title}
        {selected ? ' · 방문 예정' : ''}
      </Muted>
      {value ? (
        <>
          <WeatherIcon condition={icons[value.icon]} size={26} />
          <Body>{value.label}</Body>
          {value.temperature_c != null && <Body>{value.temperature_c}°C</Body>}
          {value.precipitation_probability != null && (
            <Muted>강수확률 {value.precipitation_probability}%</Muted>
          )}
        </>
      ) : (
        <Muted>미제공</Muted>
      )}
    </View>
  );
}
export default function WeatherBrief() {
  const { tripId, day_index, date } = useLocalSearchParams<{
    tripId: string;
    day_index: string;
    date: string;
  }>();
  const { user } = useAuth();
  const router = useRouter();
  const focused = useIsFocused();
  const valid =
    validTrip(tripId) &&
    typeof day_index === 'string' &&
    /^[1-9]\d{0,4}$/.test(day_index) &&
    validDate(date);
  const query = useQuery({
    queryKey: ['weather-brief', user?.user_id, tripId, day_index, date],
    enabled: !!user && valid && focused,
    queryFn: () => api.trips.getDayWeatherBrief(tripId, Number(day_index)),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const brief = query.data;
  return (
    <Screen hasHeader>
      <View className="gap-4 py-3">
        {!valid || query.isError ? (
          <ErrorView
            message="일정 또는 접근 권한을 확인할 수 없어요."
            onRetry={valid ? () => void query.refetch() : undefined}
          />
        ) : !brief || query.isFetching ? (
          <Loading />
        ) : brief.date !== date ? (
          <Body>여행 날짜가 변경됐어요. 최신 일정을 확인해 주세요.</Body>
        ) : (
          <>
            <Subheading>
              {date} · {day_index}일차
            </Subheading>
            {!brief.places.length && <Muted>방문할 장소가 아직 없어요.</Muted>}
            {brief.places.map((place, i) => {
              const visit = visitPeriods(place.times);
              return (
                <Card key={i + place.name} className="gap-2">
                  <Subheading>
                    {i + 1}. {place.name}
                  </Subheading>
                  <Muted>{place.times.join(' · ') || '방문 시간 미정'}</Muted>
                  <View className="flex-row gap-2">
                    {place.daily && !place.morning && !place.afternoon ? (
                      <Period title="하루" value={place.daily} />
                    ) : (
                      <>
                        <Period title="오전" value={place.morning} selected={visit.morning} />
                        <Period title="오후" value={place.afternoon} selected={visit.afternoon} />
                      </>
                    )}
                  </View>
                </Card>
              );
            })}
          </>
        )}
        <Button
          label={valid && !query.isError ? '여행 일정 보기' : '여행 목록 보기'}
          variant="secondary"
          onPress={() => router.replace(valid && !query.isError ? `/trips/${tripId}` : '/trips')}
        />
      </View>
    </Screen>
  );
}
