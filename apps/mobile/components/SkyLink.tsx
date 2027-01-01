import { useEffect, useMemo, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { ChevronRight, Sunrise, Sunset } from 'lucide-react-native';
import { koreanDay, skyClockAt, skyDay } from '@pinvi/domain';
import { skyHref } from '../lib/sky';
import { usePalette } from '../lib/theme';

/** 일출·일몰 시각과 해·달 화면으로 가는 줄. 화면과 같은 계산을 써서 시각이 어긋나지 않는다. */
export function SkyLink({
  lat,
  lon,
  name,
  date,
  arrival,
  tripId,
  reference,
}: {
  lat: number;
  lon: number;
  name: string;
  /** 정하지 않으면 오늘. */
  date?: string | null;
  arrival?: string | null;
  tripId?: string | null;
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
  const shownDate = date ?? koreanDay(new Date());
  const { rise, set } = useMemo(() => skyDay('sun', shownDate, lat, lon), [shownDate, lat, lon]);
  const times = [
    { label: '일출', icon: Sunrise, event: rise },
    { label: '일몰', icon: Sunset, event: set },
  ].flatMap(({ event, ...item }) =>
    event ? [{ ...item, text: item.label + ' ' + skyClockAt(event.at) }] : [],
  );
  const note = reference ? reference + ' 기준' : date ? null : '오늘';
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
