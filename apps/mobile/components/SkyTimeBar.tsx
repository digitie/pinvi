import { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import { useStore } from 'zustand';
import { clampMinute, skyClock, type SkyDay, trackOf } from '@pinvi/domain';
import { type SkyStore } from '../lib/sky';
import { usePalette } from '../lib/theme';

const LENGTH = 1440;
const percent = (minute: number) => `${(minute / LENGTH) * 100}%` as const;

/** 하루의 밝기를 색으로 보이고, 끌거나 눌러 시각을 고르는 막대. */
export function SkyTimeBar({
  store,
  day,
  reading,
  arrival,
  sparse,
}: {
  store: SkyStore;
  day: SkyDay;
  /** 소리로 읽어 줄 지금 값. */
  reading: string;
  /** 도착 예정 분. */
  arrival: number | null;
  /** 글자가 크면 시각 눈금을 줄인다. */
  sparse: boolean;
}) {
  const { ink, canvas } = usePalette();
  const body = useStore(store, (state) => state.body);
  const date = useStore(store, (state) => state.date);
  const minute = useStore(store, (state) => state.minute);
  const track = useMemo(() => trackOf(body, day, date), [body, day, date]);
  const width = useRef(1);
  const [held, setHeld] = useState(false);
  const [pan] = useState(() => {
    let from = 0;
    const move = (x: number) =>
      store.setState({ minute: clampMinute(Math.round((x / width.current) * LENGTH)) });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > Math.abs(dy),
      // 시각을 끄는 동안 아래 창이 함께 밀리지 않게 한다.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        setHeld(true);
        from = nativeEvent.locationX;
        move(from);
      },
      onPanResponderMove: (_, { dx }) => move(from + dx),
      onPanResponderRelease: () => setHeld(false),
      onPanResponderTerminate: () => setHeld(false),
    });
  });
  const step = (by: number) =>
    store.setState((state) => ({ minute: clampMinute(state.minute + by) }));
  return (
    <View className="px-1">
      <View
        {...pan.panHandlers}
        accessible
        focusable
        accessibilityRole="adjustable"
        accessibilityLabel="시각"
        accessibilityValue={{
          min: 0,
          max: LENGTH - 1,
          now: minute,
          text: skyClock(minute) + ', ' + reading,
        }}
        accessibilityActions={[
          { name: 'increment', label: '10분 뒤' },
          { name: 'decrement', label: '10분 앞' },
        ]}
        onAccessibilityAction={({ nativeEvent }) =>
          step(nativeEvent.actionName === 'increment' ? 10 : -10)
        }
        onLayout={({ nativeEvent }) => {
          width.current = Math.max(1, nativeEvent.layout.width);
        }}
        className="h-12 justify-center"
        testID="sky-time"
      >
        <View pointerEvents="none" className="h-4 flex-row overflow-hidden rounded-full">
          {track.map((part) => (
            <View
              key={part.from + part.color}
              style={{ flex: Math.max(0, part.to - part.from), backgroundColor: part.color }}
            />
          ))}
        </View>
        {arrival === null ? null : (
          <View
            pointerEvents="none"
            className="absolute"
            style={{
              left: percent(arrival),
              top: 4,
              marginLeft: -6,
              borderLeftWidth: 6,
              borderRightWidth: 6,
              borderTopWidth: 9,
              borderLeftColor: 'transparent',
              borderRightColor: 'transparent',
              borderTopColor: ink,
            }}
          />
        )}
        <View
          pointerEvents="none"
          className="absolute rounded-full"
          style={{
            left: percent(minute),
            // 손잡이 4(누르는 동안 2)와 양쪽 틈 6. Material 3 슬라이더의 크기다.
            marginLeft: held ? -7 : -8,
            width: held ? 14 : 16,
            height: 44,
            top: 2,
            paddingHorizontal: 6,
            backgroundColor: canvas,
          }}
        >
          <View className="flex-1 rounded-full" style={{ backgroundColor: ink }} />
        </View>
      </View>
      <View
        className="h-6"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      >
        {(sparse ? [0, 12, 24] : [0, 6, 12, 18, 24]).map((hour) => (
          <Text
            key={hour}
            className={`absolute text-xs text-muted ${hour === 0 ? 'text-left' : hour === 24 ? 'text-right' : 'text-center'}`}
            style={{
              left: percent(hour * 60),
              width: 80,
              marginLeft: hour === 0 ? 0 : hour === 24 ? -80 : -40,
            }}
          >
            {hour}시
          </Text>
        ))}
      </View>
    </View>
  );
}
