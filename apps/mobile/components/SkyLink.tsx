import { useEffect, useMemo, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { ChevronRight, Sunrise, Sunset } from 'lucide-react-native';
import { formatKstTime, koreanDay, skyClockAt, skyDay } from '@pinvi/domain';
import { skyHref } from '../lib/sky';
import { usePalette } from '../lib/theme';

/** 일출·일몰 시각과 해·달 화면으로 가는 줄. 서버 시각이 없으면 같은 식으로 기기에서 계산한다. */
export function SkyLink({
  lat,
  lon,
  name,
  date,
  arrival,
  tripId,
  sunrise,
  sunset,
  reference,
}: {
  lat: number;
  lon: number;
  name: string;
  /** 정하지 않으면 오늘. */
  date?: string | null;
  arrival?: string | null;
  tripId?: string | null;
  sunrise?: string | null;
  sunset?: string | null;
  /** '정동진 기준'처럼 어디 시각인지 적는다. */
  reference?: string | null;
}) {
  const { ink } = usePalette();
  const router = useRouter();
  // 빠르게 두 번 눌러도 화면을 하나만 연다.
  const opening = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) opening.current = false;
  }, [focused]);
  const given = !!(sunrise || sunset);
  const computed = useMemo(
    () => (given ? null : skyDay('sun', date ?? koreanDay(new Date()), lat, lon)),
    [given, date, lat, lon],
  );
  const times = [
    { label: '일출', icon: Sunrise, at: sunrise, own: computed?.rise },
    { label: '일몰', icon: Sunset, at: sunset, own: computed?.set },
  ].flatMap(({ at, own, ...item }) => {
    const time = own ? skyClockAt(own.at) : formatKstTime(at);
    return time ? [{ ...item, text: item.label + ' ' + time }] : [];
  });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        ...times.map((time) => time.text),
        ...(reference ? [reference + ' 기준'] : []),
        '해와 달 방향 보기',
      ].join(', ')}
      android_ripple={{ foreground: true }}
      onPress={() => {
        if (opening.current) return;
        opening.current = true;
        router.push(skyHref({ lat, lon, name, date, arrival, tripId }));
      }}
      className="min-h-12 flex-row items-center gap-2 overflow-hidden rounded-pv-option bg-surface-strong px-4 py-2 active:opacity-75"
      testID="sky-link"
    >
      <View className="flex-1 flex-row flex-wrap items-center gap-x-4 gap-y-1">
        {times.map(({ label, icon: Icon, text }) => (
          <View key={label} className="flex-row items-center gap-1.5">
            <Icon color={ink} size={18} />
            <Text className="text-sm font-pinvi-semibold text-ink">{text}</Text>
          </View>
        ))}
        {reference ? <Text className="text-xs text-muted">{reference} 기준</Text> : null}
      </View>
      <View className="flex-row items-center gap-1">
        <Text className="text-sm font-pinvi-semibold text-pv-accent-text">해·달 방향</Text>
        <ChevronRight color={ink} size={18} />
      </View>
    </Pressable>
  );
}
