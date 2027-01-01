import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { isSkyDate } from '@pinvi/domain';
import { CoordSchema } from '@pinvi/schemas';
import { SkyScreen } from '../../components/SkyScreen';
import { Button, Muted, Screen } from '../../components/ui';
import { validDate } from '../../lib/travelAlerts';

const one = (value: string | string[] | undefined) =>
  typeof value === 'string' && value ? value : null;

/** 해·달 방향. 장소 상세와 일정의 일출·일몰 줄에서 연다. */
export default function SkyPage() {
  const params = useLocalSearchParams<Record<string, string>>();
  const router = useRouter();
  const coord = CoordSchema.safeParse({
    lon: Number(params.lon ?? NaN),
    lat: Number(params.lat ?? NaN),
  });
  if (!coord.success)
    return (
      <Screen>
        <View className="gap-4">
          <Muted>장소의 위치를 알 수 없어 해와 달의 방향을 보일 수 없습니다.</Muted>
          <Button
            label="뒤로"
            variant="secondary"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/map'))}
          />
        </View>
      </Screen>
    );
  const { lat, lon } = coord.data;
  const date = one(params.date);
  return (
    <SkyScreen
      key={[lat, lon, date, params.arrival].join()}
      lat={lat}
      lon={lon}
      name={one(params.name) ?? '고른 위치'}
      date={date && validDate(date) && isSkyDate(date) ? date : null}
      arrival={one(params.arrival)}
      tripId={one(params.trip)}
    />
  );
}
