import { createContext, useContext, type RefObject, useRef, type ReactNode } from 'react';
import { Pressable, type PressableProps, ScrollView, type ScrollViewInstance } from 'react-native';

const dragState = createContext<RefObject<boolean> | null>(null);

export function ChipButton({ onPress, ...props }: PressableProps) {
  const dragged = useContext(dragState);
  return (
    <Pressable
      {...props}
      onPress={(e) => {
        if (dragged?.current) {
          dragged.current = false;
          return;
        }
        onPress?.(e);
      }}
    />
  );
}

/** 터치는 기본 가로 스크롤, 웹 마우스는 움직인 거리만큼 스크롤한다. */
export function ChipStrip({ children }: { children: ReactNode }) {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const start = useRef<{ x: number; offset: number } | null>(null);
  const dragged = useRef(false);
  return (
    <dragState.Provider value={dragged}>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
        scrollEventThrottle={16}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.x;
        }}
        onPointerDown={(e) => {
          dragged.current = false;
          start.current =
            e.nativeEvent.pointerType === 'mouse'
              ? { x: e.nativeEvent.pageX, offset: offset.current }
              : null;
        }}
        onPointerMove={(e) => {
          const origin = start.current;
          if (!origin || !e.nativeEvent.buttons) return;
          const dx = origin.x - e.nativeEvent.pageX;
          if (Math.abs(dx) > 6) dragged.current = true;
          if (dragged.current) ref.current?.scrollTo({ x: origin.offset + dx, animated: false });
        }}
        onPointerUp={() => {
          start.current = null;
          if (dragged.current)
            setTimeout(() => {
              dragged.current = false;
            }, 0);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
      >
        {children}
      </ScrollView>
    </dragState.Provider>
  );
}
