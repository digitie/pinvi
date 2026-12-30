import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { usePalette } from '../lib/theme';

/** 짧은 대기 표시. 모양이 바뀌며 돌고, 움직임을 줄인 기기에서는 기본 표시를 쓴다. */
export function LoadingIndicator({ label = '불러오는 중' }: { label?: string }) {
  const reduced = useReducedMotion();
  const { accent } = usePalette();
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 2600,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, turn]);
  if (reduced) return <ActivityIndicator accessibilityLabel={label} color={accent} />;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      className="size-12 items-center justify-center"
    >
      <Animated.View
        style={{
          width: 34,
          height: 34,
          backgroundColor: accent,
          borderRadius: turn.interpolate({
            inputRange: [0, 0.25, 0.5, 0.75, 1],
            outputRange: [17, 8, 17, 11, 17],
          }),
          transform: [
            { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '540deg'] }) },
            {
              scale: turn.interpolate({
                inputRange: [0, 0.25, 0.5, 0.75, 1],
                outputRange: [0.9, 1, 0.82, 1, 0.9],
              }),
            },
          ],
        }}
      />
    </View>
  );
}
