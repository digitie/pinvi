import { spacing } from '@pinvi/design-tokens';
import {
  createContext,
  useCallback,
  useContext,
  type ComponentRef,
  useLayoutEffect,
  useState,
  type RefObject,
  useRef,
  type ReactNode,
} from 'react';
import {
  Platform,
  Pressable,
  View,
  type PressableProps,
  ScrollView,
  type ScrollViewInstance,
} from 'react-native';

const dragState = createContext<RefObject<boolean> | null>(null);

type ReadCenter = () => number | null;
type TrackSelection = (read?: ReadCenter) => () => void;
const selectionContext = createContext<TrackSelection | null>(null);

export function ChipButton({
  'aria-selected': ariaSelected,
  onPress,
  onLayout,
  className,
  ...props
}: PressableProps) {
  const selected = ariaSelected ?? props.accessibilityState?.selected;
  const track = useContext(selectionContext);
  const button = useRef<ComponentRef<typeof Pressable>>(null);
  const center = useRef<number | null>(null);

  // 선택만 바뀌면 onLayout은 다시 오지 않는다. 제거한 칩의 위치도 함께 지운다.
  useLayoutEffect(() => {
    if (!selected || !track) return;
    return track(() => {
      // 웹은 앞 칩만 커지면 이 칩의 onLayout이 오지 않는다. 콘텐츠 기준으로 다시 읽는다.
      if (Platform.OS === 'web' && button.current) {
        const parent = button.current.parentElement;
        const rect = button.current.getBoundingClientRect();
        if (parent && rect.width > 0)
          return rect.left - parent.getBoundingClientRect().left + rect.width / 2;
      }
      return center.current;
    });
  }, [selected, track]);

  const dragged = useContext(dragState);
  return (
    <Pressable
      {...props}
      ref={button}
      style={(state) => [
        { minHeight: spacing[12], minWidth: spacing[12] },
        typeof props.style === 'function' ? props.style(state) : props.style,
      ]}
      android_ripple={props.android_ripple ?? { foreground: true }}
      className={`active:opacity-75 ${className ?? ''}`}
      aria-pressed={Platform.OS === 'web' ? selected : undefined}
      accessibilityState={{
        ...props.accessibilityState,
        disabled: props.disabled ?? props.accessibilityState?.disabled,
        selected,
      }}
      onLayout={(event) => {
        const { x, width } = event.nativeEvent.layout;
        center.current = width > 0 ? x + width / 2 : null;
        track?.();
        onLayout?.(event);
      }}
      onPress={(e) => {
        if (dragged?.current) {
          dragged.current = false;
          return;
        }
        if (!props.disabled) onPress?.(e);
      }}
    />
  );
}

function SelectionCue({ side }: { side: 'left' | 'right' }) {
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityRole={Platform.OS === 'web' ? 'image' : 'text'}
      accessibilityLabel={
        side === 'left' ? '왼쪽에 선택한 항목이 있습니다' : '오른쪽에 선택한 항목이 있습니다'
      }
      testID={`chip-cue-${side}`}
      className={`absolute top-0 size-3 rounded-full border-2 border-canvas bg-ink ${side === 'left' ? 'left-0' : 'right-0'}`}
    />
  );
}

/** 터치는 기본 가로 스크롤, 웹 마우스는 움직인 거리만큼 스크롤한다. */
export function ChipStrip({
  children,
  connected = false,
}: {
  children: ReactNode;
  /** 이어진 단추처럼 틈을 좁히고, 짧으면 폭을 채운다. */
  connected?: boolean;
}) {
  const ref = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const viewport = useRef(0);
  const contentWidth = useRef(0);
  const readers = useRef(new Set<ReadCenter>());
  const centers = useRef<number[]>([]);
  const [cue, setCue] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    // 칩의 절반을 넘게 가렸을 때만 점을 붙인다. 스크롤 중 같은 방향이면 다시 그리지 않는다.
    const maxOffset = Math.max(0, contentWidth.current - viewport.current);
    const leftEdge = Math.min(maxOffset, Math.max(0, offset.current));
    const rightEdge = leftEdge + viewport.current;
    let left = false;
    let right = false;
    if (viewport.current > 0 && maxOffset > 0) {
      for (const center of centers.current) {
        if (center < leftEdge) left = true;
        if (center > rightEdge) right = true;
      }
    }
    setCue((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);
  const refresh = useCallback(() => {
    centers.current = Array.from(readers.current, (read) => read()).filter((x) => x !== null);
    measure();
  }, [measure]);
  const track = useCallback<TrackSelection>(
    (read) => {
      if (read) readers.current.add(read);
      refresh();
      return () => {
        if (read) readers.current.delete(read);
        refresh();
      };
    },
    [refresh],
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
            keyboardShouldPersistTaps="handled"
            contentContainerClassName={connected ? 'gap-pv-seam grow' : 'gap-2'}
            scrollEventThrottle={16}
            onLayout={(e) => {
              viewport.current = e.nativeEvent.layout.width;
              refresh();
            }}
            onContentSizeChange={(width) => {
              contentWidth.current = width;
              refresh();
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
              dragged.current = false;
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
