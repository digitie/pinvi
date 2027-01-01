import { useEffect, useMemo, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { ChevronRight, Sunrise, Sunset } from 'lucide-react-native';
import { koreanDay, skyClockAt, skyDay } from '@pinvi/domain';
import { skyHref } from '../lib/sky';
import { usePalette } from '../lib/theme';

function useSunTimes(date: string, lat: number, lon: number) {
  return useMemo(() => {
    const { rise, set } = skyDay('sun', date, lat, lon);
    return [
      { label: '일출', icon: Sunrise, event: rise },
      { label: '일몰', icon: Sunset, event: set },
    ].flatMap(({ event, ...item }) =>
      event ? [{ ...item, text: item.label + ' ' + skyClockAt(event.at) }] : [],
    );
  }, [date, lat, lon]);
}

/** 일정의 장소 줄에 적는 그 장소의 일출·일몰. 장소 상세의 시각과 같은 계산이다. */
export function SunTimes({
  date,
  lat,
  lon,
  selected,
}: {
  date: string;
  lat: number;
  lon: number;
  selected?: boolean;
}) {
  const times = useSunTimes(date, lat, lon);
  if (!times.length) return null;
  return (
    <Text
      testID="sun-times"
      className={`text-xs ${selected ? 'text-pv-on-selected' : 'text-muted'}`}
    >
      {times.map((time) => time.text).join(' · ')}
    </Text>
  );
}

/** 일출·일몰 시각과 해·달 화면으로 가는 줄. 화면과 같은 계산을 써서 시각이 어긋나지 않는다. */
export function SkyLink({
  lat,
  lon,
  name,
  date,
  arrival,
  tripId,
}: {
  lat: number;
  lon: number;
  name: string;
  /** 정하지 않으면 오늘. */
  date?: string | null;
  arrival?: string | null;
  tripId?: string | null;
}) {
  const { ink } = usePalette();
  const router = useRouter();
  // 빠르게 두 번 눌러도 화면을 하나만 연다.
  const opening = useRef(false);
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) opening.current = false;
  }, [focused]);
  const shownDate = date ?? koreanDay(new Date());
  const times = useSunTimes(shownDate, lat, lon);
  const note = date ? null : '오늘';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        ...times.map((time) => time.text),
        ...(note ? [note] : []),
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
        {note ? <Text className="text-xs text-muted">{note}</Text> : null}
      </View>
      <View className="flex-row items-center gap-1">
        <Text className="text-sm font-pinvi-semibold text-pv-accent-text">해·달 방향</Text>
        <ChevronRight color={ink} size={18} />
      </View>
    </Pressable>
  );
}
