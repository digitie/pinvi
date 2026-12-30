import { useState } from 'react';
import { Animated, Pressable, View, type PressableProps } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * 누르는 동안 모서리가 줄었다가 돌아오는 단추 바탕(Material 3 Expressive).
 * 움직임을 줄인 기기에서는 모서리를 그대로 두고 물결 효과만 보인다.
 */
export function MorphPressable({
  radius,
  pressedRadius,
  outline,
  containerClassName,
  onPressIn,
  onPressOut,
  ...props
}: PressableProps & {
  radius: number;
  pressedRadius: number;
  /** 테두리 색. 정하지 않으면 테두리가 없다. */
  outline?: string;
  containerClassName?: string;
}) {
  const reduced = useReducedMotion();
  const [corner] = useState(() => new Animated.Value(radius));
  const settle = (toValue: number) => {
    if (reduced) return;
    // fast spatial: damping ratio 0.9, stiffness 1400
    Animated.spring(corner, {
      toValue,
      stiffness: 1400,
      damping: 67,
      mass: 1,
      useNativeDriver: false,
    }).start();
  };
  return (
    <View className={containerClassName}>
      <Animated.View
        style={{
          borderRadius: corner,
          overflow: 'hidden',
          borderWidth: outline ? 1 : 0,
          borderColor: outline,
        }}
      >
        <Pressable
          android_ripple={{ foreground: true }}
          {...props}
          onPressIn={(event) => {
            settle(pressedRadius);
            onPressIn?.(event);
          }}
          onPressOut={(event) => {
            settle(radius);
            onPressOut?.(event);
          }}
        />
      </Animated.View>
    </View>
  );
}
