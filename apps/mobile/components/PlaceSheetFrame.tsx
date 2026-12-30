import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Modal, PanResponder, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface FrameProps {
  reducedMotion: boolean;
  summaryRatio?: number;
  name: string;
  header: ReactNode;
  children: ReactNode;
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  onClose: () => void;
  /** 휴대폰의 뒤로 가기. 정하지 않으면 닫는다. */
  onBack?: () => void;
}

export function PlaceSheetFrame({
  reducedMotion,
  summaryRatio = 0.54,
  name,
  header,
  children,
  expanded,
  onExpand,
  onClose,
  onBack = onClose,
}: FrameProps) {
  const { height: viewport } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const full = Math.max(1, viewport - Math.max(64, insets.top + 8));
  const summary = Math.min(
    full,
    Math.max(300, Math.round(viewport * summaryRatio) + insets.bottom),
  );
  const target = expanded ? full : summary;
  const [height] = useState(() => new Animated.Value(target));
  const settle = useCallback(() => {
    if (reducedMotion) height.setValue(target);
    else
      Animated.timing(height, { toValue: target, duration: 200, useNativeDriver: false }).start();
  }, [height, reducedMotion, target]);
  useEffect(() => {
    settle();
    return () => height.stopAnimation();
  }, [height, settle]);

  // 본문 스크롤은 그대로 두고 손잡이와 머리글에서 시작한 세로 드래그만 받는다.
  const pan = useMemo(() => {
    let start = target;
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: () =>
        height.stopAnimation((value) => {
          start = value;
        }),
      onPanResponderMove: (_, { dy }) => height.setValue(Math.min(full, Math.max(100, start - dy))),
      onPanResponderTerminate: settle,
      onPanResponderRelease: (_, { dy, vy }) => {
        if (dy > 64 || (dy > 12 && vy > 0.7)) onClose();
        else if (!expanded && (dy < -36 || (dy < -12 && vy < -0.7))) onExpand(true);
        else settle();
      },
    });
  }, [target, height, full, settle, expanded, onClose, onExpand]);

  return (
    <Modal
      visible
      transparent
      animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={onBack}
    >
      <View className="flex-1 items-center justify-end">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="장소 정보 닫기"
          onPress={onClose}
          className="absolute inset-0 bg-scrim-sheet"
        />
        <Animated.View style={{ height, width: '100%', maxWidth: 640 }}>
          <View
            className="flex-1 overflow-hidden rounded-t-pv-panel bg-canvas px-4"
            style={{ paddingBottom: insets.bottom + 12 }}
            accessibilityLabel={name + ' 장소 정보'}
            testID="place-sheet"
          >
            <View {...pan.panHandlers}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={expanded ? '장소 정보 접기' : '장소 정보 펼치기'}
                accessibilityState={{ expanded }}
                onPress={() => onExpand(!expanded)}
                style={{ minHeight: 48 }}
                className="items-center justify-center"
              >
                <View className="h-1 w-8 rounded-full bg-muted" />
              </Pressable>
              {header}
            </View>
            {children}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
