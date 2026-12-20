import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type RefObject,
  useRef,
  type ReactNode,
} from 'react';
import {
  Pressable,
  View,
  type PressableProps,
  ScrollView,
  type ScrollViewInstance,
} from 'react-native';

const dragState = createContext<RefObject<boolean> | null>(null);

type TrackSelection = (id: string, center: number | null) => void;
const selectionContext = createContext<TrackSelection | null>(null);

export function ChipButton({ onPress, onLayout, ...props }: PressableProps) {
  const selected = props['aria-selected'] ?? props.accessibilityState?.selected;
  const track = useContext(selectionContext);
  const id = useId();
  const center = useRef<number | null>(null);

  // 선택만 바뀌면 onLayout은 다시 오지 않는다. 제거한 칩의 위치도 함께 지운다.
  useLayoutEffect(() => {
    if (!selected || !track) return;
    track(id, center.current);
    return () => track(id, null);
  }, [id, selected, track]);

  const dragged = useContext(dragState);
  return (
    <Pressable
      {...props}
      aria-selected={selected}
      accessibilityState={{ ...props.accessibilityState, selected }}
      onLayout={(event) => {
        const { x, width } = event.nativeEvent.layout;
        center.current = width > 0 ? x + width / 2 : null;
        if (selected) track?.(id, center.current);
        onLayout?.(event);
      }}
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

function SelectionCue({ side }: { side: 'left' | 'right' }) {
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityRole="text"
      accessibilityLabel={
        side === 'left' ? '왼쪽에 선택한 항목이 있습니다' : '오른쪽에 선택한 항목이 있습니다'
      }
      testID={`chip-cue-${side}`}
      className={`absolute top-0 size-3 rounded-full border-2 border-canvas bg-ink ${side === 'left' ? 'left-0' : 'right-0'}`}
    />
  );
}

/** 터치는 기본 가로 스크롤, 웹 마우스는 움직인 거리만큼 스크롤한다. */
export function ChipStrip({ children }: { children: ReactNode }) {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const viewport = useRef(0);
  const contentWidth = useRef(0);
  const centers = useRef(new Map<string, number>());
  const [cue, setCue] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    // 칩의 절반을 넘게 가렸을 때만 점을 붙인다. 스크롤 중 같은 방향이면 다시 그리지 않는다.
    const maxOffset = Math.max(0, contentWidth.current - viewport.current);
    const leftEdge = Math.min(maxOffset, Math.max(0, offset.current));
    const rightEdge = leftEdge + viewport.current;
    let left = false;
    let right = false;
    if (viewport.current > 0 && maxOffset > 0) {
      for (const center of centers.current.values()) {
        if (center < leftEdge) left = true;
        if (center > rightEdge) right = true;
      }
    }
    setCue((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);
  const track = useCallback<TrackSelection>(
    (id, center) => {
      if (center === null) centers.current.delete(id);
      else centers.current.set(id, center);
      measure();
    },
    [measure],
  );

  const start = useRef<{ x: number; offset: number } | null>(null);
  const dragged = useRef(false);
  return (
    <dragState.Provider value={dragged}>
      <selectionContext.Provider value={track}>
        <View className="relative">
          <ScrollView
            ref={ref}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
            scrollEventThrottle={16}
            onLayout={(e) => {
              viewport.current = e.nativeEvent.layout.width;
              measure();
            }}
            onContentSizeChange={(width) => {
              contentWidth.current = width;
              measure();
            }}
            onScroll={(e) => {
              offset.current = e.nativeEvent.contentOffset.x;
              measure();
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
              if (dragged.current)
                ref.current?.scrollTo({ x: origin.offset + dx, animated: false });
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
          {cue.left && <SelectionCue side="left" />}
          {cue.right && <SelectionCue side="right" />}
        </View>
      </selectionContext.Provider>
    </dragState.Provider>
  );
}
