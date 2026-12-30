import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Platform,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewProps,
} from 'react-native';
import { Alert } from './alert';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@pinvi/api-client';
import {
  friendlyErrorText,
  isNoopPoiMove,
  poiPositionAfterMove,
  poiStepMoveTarget,
  type PoiDayOrder,
  type PoiMoveTarget,
} from '@pinvi/domain';
import type { TripViewPoi } from '@pinvi/schemas';
import { api } from './api';

type Place = Pick<TripViewPoi, 'poi_id' | 'title' | 'version'>;
type Options = {
  tripId: string;
  days: { day_index: number; pois: Place[] }[];
  enabled: boolean;
  scrollRef: RefObject<ScrollViewInstance | null>;
  onDrop: (dayIndex: number) => void;
  onRemove?: (poiId: string, isMoving: () => boolean) => void;
};
type Box = { y: number; height: number };
type Layout = { days: Map<number, Box>; rows: Map<string, Box> };
type Aim = PoiMoveTarget & { line: number };
type Session = {
  source: Place;
  startY: number;
  pageY: number;
  viewport: Box | null;
  frame: number;
  moving: boolean;
};

// 일자는 스크롤 본문 기준, 각 장소는 그 일자 기준이다. 행 높이는 메모·운영시간에 따라 달라진다.
function locate(orders: PoiDayOrder[], layout: Layout, y: number): Aim | null {
  for (const day of orders) {
    const box = layout.days.get(day.dayIndex);
    if (!box) return null;
    if (y > box.y + box.height && day !== orders[orders.length - 1]) continue;
    for (const id of day.poiIds) {
      const row = layout.rows.get(id);
      if (!row) return null;
      const top = box.y + row.y;
      if (y < top + row.height / 2) return { dayIndex: day.dayIndex, beforePoiId: id, line: top };
    }
    return { dayIndex: day.dayIndex, beforePoiId: null, line: box.y + box.height - 4 };
  }
  return null;
}

function scrollStep(y: number, height: number) {
  const edge = Math.min(72, height / 3);
  if (y < edge) return -Math.min(14, 2 + (edge - y) / 6);
  if (y > height - edge) return Math.min(14, 2 + (y - height + edge) / 6);
  return 0;
}

function useMovePlace({ tripId, onDrop, enabled }: Options, orders: PoiDayOrder[]) {
  const client = useQueryClient();
  const lock = useRef(false);
  const mutation = useMutation({
    retry: false,
    mutationFn: ({ source, target }: { source: Place; target: PoiMoveTarget }) =>
      api.pois.move(tripId, source.poi_id, source.version, {
        day_index: target.dayIndex,
        before_poi_id: target.beforePoiId,
      }),
    onSettled: async () => {
      // 다른 편집자와 충돌했을 때도 서버의 최신 순서와 버전을 다시 받는다.
      await client.invalidateQueries({ queryKey: queryKeys.trips.detail(tripId), exact: true });
      lock.current = false;
    },
  });
  function move(source: Place, target: PoiMoveTarget | null) {
    if (!enabled || lock.current || !target) return;
    const from = orders.find((day) => day.poiIds.includes(source.poi_id));
    if (!from || isNoopPoiMove(source.poi_id, from, target)) return;
    lock.current = true;
    mutation.mutate(
      { source, target },
      {
        onSuccess: () => {
          onDrop(target.dayIndex);
          const position = poiPositionAfterMove(orders, source.poi_id, target);
          if (position)
            AccessibilityInfo.announceForAccessibility(
              (source.title || '장소') +
                ' · ' +
                position.dayIndex +
                '일차 ' +
                position.position +
                '번째로 옮겼습니다.',
            );
        },
        onError: (error) => Alert.alert('장소를 옮기지 못했습니다', friendlyErrorText(error)),
      },
    );
  }
  return { move, saving: mutation.isPending, lock };
}

function useDragSession(enabled: boolean, orders: PoiDayOrder[]) {
  const session = useRef<Session | null>(null);
  const [source, setSource] = useState<Place | null>(null);
  const [aim, setAim] = useState<Aim | null>(null);
  const [previewY] = useState(() => new Animated.Value(0));
  const cancel = useCallback(() => {
    if (session.current) cancelAnimationFrame(session.current.frame);
    session.current = null;
    setSource(null);
    setAim(null);
  }, []);
  useEffect(() => {
    if (!enabled) cancel();
    return cancel;
  }, [enabled, orders, cancel]);
  useEffect(() => {
    if (!source || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  }, [source, cancel]);
  return { session, source, setSource, aim, setAim, previewY, cancel };
}

function useDragLayout() {
  const layout = useRef<Layout>({ days: new Map(), rows: new Map() });
  const scroll = useRef({ offset: 0, height: 0 });
  const onDayLayout = (day: number) => (event: LayoutChangeEvent) => {
    layout.current.days.set(day, event.nativeEvent.layout);
  };
  const onRowLayout = (id: string) => (event: LayoutChangeEvent) => {
    layout.current.rows.set(id, event.nativeEvent.layout);
  };
  const scrollProps = {
    scrollEventThrottle: 16,
    removeClippedSubviews: false,
    onContentSizeChange: (_width: number, height: number) => {
      scroll.current.height = height;
    },
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      scroll.current.offset = nativeEvent.contentOffset.y;
    },
  };
  return { layout, scroll, onDayLayout, onRowLayout, scrollProps };
}

function targetAt(session: Session, offset: number, layout: Layout, orders: PoiDayOrder[]) {
  if (!session.moving || !session.viewport) return null;
  const y = session.pageY - session.viewport.y;
  if (y < -28 || y > session.viewport.height + 28) return null;
  return locate(orders, layout, offset + y);
}

export function usePoiDrag(options: Options) {
  const { days, enabled, scrollRef, onRemove } = options;
  const orders = useMemo(
    () => days.map((day) => ({ dayIndex: day.day_index, poiIds: day.pois.map((p) => p.poi_id) })),
    [days],
  );
  const [choice, setChoice] = useState<{ place: Place; returnFocus?: () => void } | null>(null);
  const picked = choice?.place;
  const menuKey = useRef<{ id: string; key: string } | null>(null);
  const { move, saving, lock } = useMovePlace(options, orders);
  const { session, source, setSource, aim, setAim, previewY, cancel } = useDragSession(
    enabled,
    orders,
  );
  const { layout, scroll, onDayLayout, onRowLayout, scrollProps } = useDragLayout();
  // 같은 프레임에서 이동을 시작한 경우와 삭제 확인창이 열린 사이의 이동도 확인한다.
  const isMoving = () => lock.current || !!session.current;

  // 손가락이 멈춰 있어도 가장자리에서는 계속 스크롤하고 놓을 자리를 다시 계산한다.
  function tick(drag: Session) {
    if (session.current !== drag || !drag.viewport) return;
    const y = drag.pageY - drag.viewport.y;
    const { height } = drag.viewport;
    const step = scrollStep(y, height);
    const { offset } = scroll.current;
    const next = Math.max(0, Math.min(scroll.current.height - height, offset + step));
    if (drag.moving && step && next !== offset) {
      scroll.current.offset = next;
      scrollRef.current?.scrollTo({ y: next, animated: false });
    }
    previewY.setValue(scroll.current.offset + Math.max(0, Math.min(height - 44, y - 58)));
    const target = targetAt(drag, scroll.current.offset, layout.current, orders);
    setAim((old) =>
      old?.line === target?.line &&
      old?.dayIndex === target?.dayIndex &&
      old?.beforePoiId === target?.beforePoiId
        ? old
        : target,
    );
    drag.frame = requestAnimationFrame(() => tick(drag));
  }

  function begin(place: Place, event: GestureResponderEvent) {
    if (!enabled || saving || session.current) return;
    const { pageY } = event.nativeEvent;
    const drag: Session = {
      source: place,
      startY: pageY,
      pageY,
      viewport: null,
      frame: 0,
      moving: false,
    };
    session.current = drag;
    setSource(place);
    scrollRef.current?.measure((_x, _y, _width, height, _pageX, top) => {
      if (session.current !== drag) return;
      drag.viewport = { y: top, height };
      tick(drag);
    });
  }
  function track(event: GestureResponderEvent) {
    const drag = session.current;
    if (!drag) return;
    const { pageY, touches } = event.nativeEvent;
    if (touches.length > 1) return cancel();
    drag.pageY = pageY;
    if (Math.abs(pageY - drag.startY) >= 6) drag.moving = true;
  }
  function finish(event: GestureResponderEvent, returnFocus?: () => void) {
    track(event);
    const drag = session.current;
    if (!drag) return;
    const target = targetAt(drag, scroll.current.offset, layout.current, orders);
    cancel();
    if (!drag.moving) setChoice({ place: drag.source, returnFocus });
    else move(drag.source, target);
  }
  function handle(place: Place, returnFocus?: () => void): ViewProps {
    const disabled = !enabled || saving;
    function openMenu() {
      if (disabled || isMoving()) return;
      setChoice((current) =>
        current?.place.poi_id === place.poi_id && current.place.version === place.version
          ? current
          : { place, returnFocus },
      );
    }
    return {
      accessibilityRole: 'button',
      tabIndex: disabled ? -1 : 0,
      focusable: !disabled,
      accessibilityLabel: (place.title || '장소') + ' 일정 메뉴',
      accessibilityHint:
        '눌러 이동하거나 일정에서 지울 수 있습니다. 위아래로 끌어 옮길 수도 있습니다',
      accessibilityState: { disabled },
      'aria-disabled': disabled,
      'aria-expanded': picked?.poi_id === place.poi_id && !!pickedDay,
      // 터치와 마우스는 기존 responder가 탭과 드래그를 구분한다.
      // 키보드·보조기술 클릭만 받으며 드래그 직후 합성 클릭은 무시한다.
      onClick: ({ nativeEvent }) => {
        if ('pointerType' in nativeEvent && nativeEvent.pointerType) return;
        if ('detail' in nativeEvent && nativeEvent.detail) return;
        openMenu();
      },
      onAccessibilityTap: openMenu,
      // 닫기 버튼에서 누른 키를 초점 복귀 뒤 놓아도 메뉴를 다시 열지 않는다.
      onKeyDown: (event) => {
        const { key, repeat } = event.nativeEvent;
        if (key !== 'Enter' && key !== ' ') return;
        event.preventDefault();
        if (!disabled && !repeat && !isMoving()) menuKey.current = { id: place.poi_id, key };
      },
      onBlur: () => {
        menuKey.current = null;
      },
      onKeyUp: (event) => {
        const pressed = menuKey.current;
        if (pressed?.id !== place.poi_id || pressed.key !== event.nativeEvent.key) return;
        menuKey.current = null;
        event.preventDefault();
        openMenu();
      },
      accessibilityActions: [
        { name: 'activate', label: '일정 메뉴 열기' },
        { name: 'decrement', label: '위로 이동' },
        { name: 'increment', label: '아래로 이동' },
      ],
      onAccessibilityAction: ({ nativeEvent: { actionName } }) => {
        if (disabled || isMoving() || pickedDay) return;
        if (actionName === 'activate') openMenu();
        if (actionName === 'increment' || actionName === 'decrement')
          move(
            place,
            poiStepMoveTarget(orders, place.poi_id, actionName === 'increment' ? 'down' : 'up'),
          );
      },
      onStartShouldSetResponder: () => enabled && !saving && !session.current,
      onResponderGrant: (event) => {
        begin(place, event);
        // Android ScrollView가 손잡이 터치를 가로채지 않도록 네이티브 응답을 차단한다.
        return true;
      },
      onResponderMove: track,
      onResponderRelease: (event) => finish(event, returnFocus),
      onResponderTerminationRequest: () => false,
      onResponderTerminate: cancel,
    };
  }
  const pickedDay =
    picked &&
    enabled &&
    !saving &&
    !source &&
    days.find((day) =>
      day.pois.some((poi) => poi.poi_id === picked.poi_id && poi.version === picked.version),
    );
  return {
    saving,
    menu:
      picked && pickedDay
        ? {
            title: picked.title || '장소',
            targets: movementOptions(orders, picked.poi_id, pickedDay.day_index),
            close: () => {
              setChoice(null);
              choice.returnFocus?.();
            },
            remove: onRemove
              ? () => {
                  if (isMoving()) return;
                  setChoice(null);
                  onRemove(picked.poi_id, isMoving);
                }
              : undefined,
            select: (target: PoiMoveTarget) => {
              setChoice(null);
              move(picked, target);
            },
          }
        : null,
    scrollProps: { ...scrollProps, scrollEnabled: !source },
    onDayLayout,
    onRowLayout,
    handle,
    source,
    aim,
    previewY,
  };
}
export type PoiDrag = ReturnType<typeof usePoiDrag>;

function movementOptions(orders: PoiDayOrder[], id: string, day: number) {
  const items: { label: string; target: PoiMoveTarget }[] = [];
  for (const direction of ['up', 'down'] as const) {
    const target = poiStepMoveTarget(orders, id, direction);
    if (target?.dayIndex === day)
      items.push({ label: direction === 'up' ? '위로 이동' : '아래로 이동', target });
  }
  for (const { dayIndex } of orders) {
    if (dayIndex !== day)
      items.push({ label: dayIndex + '일차 끝으로 이동', target: { dayIndex, beforePoiId: null } });
  }
  return items;
}
