import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  Alert,
  Platform,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import { usePoiDrag } from '../lib/usePoiDrag';

const move = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ api: { pois: { move } } }));

const a = { poi_id: 'a', version: 7, title: '첫 장소' };
const b = { poi_id: 'b', version: 3, title: '두 번째' };
const c = { poi_id: 'c', version: 5, title: '세 번째' };
const days = [
  { day_index: 1, pois: [a, b] },
  { day_index: 2, pois: [c] },
  { day_index: 3, pois: [] },
];

function layout(y: number, height: number) {
  return { nativeEvent: { layout: { y, height } } } as LayoutChangeEvent;
}
function finger(pageY: number) {
  return { nativeEvent: { pageY, touches: [] } } as unknown as GestureResponderEvent;
}
function setup(enabled = true) {
  const client = new QueryClient();
  const refresh = vi.spyOn(client, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const onDrop = vi.fn();
  const scrollTo = vi.fn();
  const scrollRef = {
    current: {
      scrollTo,
      measure: (cb: (...args: number[]) => void) => cb(0, 0, 390, 400, 0, 100),
    } as unknown as ScrollViewInstance,
  };
  const { result, rerender } = renderHook(
    (allowed: boolean) => usePoiDrag({ days, tripId: 't', enabled: allowed, scrollRef, onDrop }),
    { initialProps: enabled, wrapper },
  );
  const drag = result.current;
  drag.scrollProps.onContentSizeChange(390, 620);
  drag.onDayLayout(1)(layout(10, 190));
  drag.onDayLayout(2)(layout(210, 160));
  drag.onDayLayout(3)(layout(380, 240));
  drag.onRowLayout('a')(layout(40, 50));
  drag.onRowLayout('b')(layout(90, 90));
  drag.onRowLayout('c')(layout(60, 80));
  const grip = drag.handle(a);
  function start() {
    act(() => grip.onResponderGrant?.(finger(170)));
  }
  function drop(pageY: number) {
    act(() => grip.onResponderRelease?.(finger(pageY)));
  }
  return { start, drop, grip, onDrop, refresh, scrollTo, result, rerender };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  move.mockReset();
});

it.each([
  [255, 1, null],
  [350, 2, 'c'],
  [432, 2, null],
  [495, 3, null],
] as const)('위치 %i에서 %i일차의 기준 장소 앞 또는 맨 끝에 놓는다', async (y, day, before) => {
  const { start, drop, onDrop, refresh, result } = setup();
  start();
  expect(result.current.scrollProps.scrollEnabled).toBe(false);
  drop(y);
  expect(result.current.scrollProps.scrollEnabled).toBe(true);
  await waitFor(() => expect(onDrop).toHaveBeenCalledWith(day));
  expect(move).toHaveBeenCalledExactlyOnceWith('t', 'a', 7, {
    day_index: day,
    before_poi_id: before,
  });
  expect(refresh).toHaveBeenCalledWith({ queryKey: ['trips', 'detail', 't'], exact: true });
});

it('탭·제자리·화면 밖·터치 취소는 저장하지 않는다', () => {
  const { start, drop, grip, onDrop } = setup();
  for (const y of [170, 200, 550]) {
    start();
    drop(y);
  }
  start();
  act(() => grip.onResponderTerminate?.(finger(310)));
  drop(310);
  expect(move).not.toHaveBeenCalled();
  expect(onDrop).not.toHaveBeenCalled();
});

it('경계에 멈춘 동안 아래와 위로 스크롤하며 손을 떼면 멈춘다', () => {
  vi.useFakeTimers();
  const { start, grip, scrollTo, result } = setup();
  start();
  act(() => {
    grip.onResponderMove?.(finger(490));
    vi.advanceTimersByTime(160);
  });
  expect(result.current.aim?.dayIndex).toBe(3);
  expect(scrollTo.mock.calls.length).toBeGreaterThan(2);
  const bottom = scrollTo.mock.lastCall?.[0].y;
  act(() => {
    grip.onResponderMove?.(finger(108));
    vi.advanceTimersByTime(96);
  });
  expect(scrollTo.mock.lastCall?.[0].y).toBeLessThan(bottom);
  act(() => grip.onResponderTerminate?.(finger(108)));
  scrollTo.mockClear();
  act(() => vi.advanceTimersByTime(100));
  expect(scrollTo).not.toHaveBeenCalled();
  expect(result.current.aim).toBeNull();
});

it('보기 전용과 끌던 중 권한이 사라지는 경우에는 이동할 수 없다', () => {
  const { result, rerender, start, drop } = setup();
  start();
  rerender(false);
  drop(350);
  const grip = result.current.handle(a);
  expect(grip.onStartShouldSetResponder?.(finger(170))).toBe(false);
  act(() => grip.onResponderGrant?.(finger(170)));
  expect(result.current.source).toBeNull();
  expect(move).not.toHaveBeenCalled();
});

it('저장 실패 시 최신 순서를 다시 받고 날짜 선택은 그대로 둔다', async () => {
  const alert = vi.spyOn(Alert, 'alert').mockImplementation(() => {});
  move.mockRejectedValueOnce(new Error('conflict'));
  const { start, drop, onDrop, refresh } = setup();
  start();
  drop(350);
  await waitFor(() => expect(alert).toHaveBeenCalledOnce());
  expect(refresh).toHaveBeenCalledOnce();
  expect(onDrop).not.toHaveBeenCalled();
});

it('손잡이를 누르면 현재 날짜의 가능한 순서와 빈 날짜도 선택할 수 있다', async () => {
  const { start, drop, result, onDrop } = setup();
  start();
  drop(170);
  const menu = result.current.menu!;
  expect(menu.targets.map((x) => x.label)).toEqual([
    '아래로 이동',
    '2일차 끝으로 이동',
    '3일차 끝으로 이동',
  ]);
  expect(move).not.toHaveBeenCalled();
  act(() => menu.select(menu.targets[2]!.target));
  expect(result.current.menu).toBeNull();
  await waitFor(() => expect(onDrop).toHaveBeenCalledWith(3));
  expect(move).toHaveBeenCalledExactlyOnceWith('t', 'a', 7, { day_index: 3, before_poi_id: null });
});
it('열린 위치 선택은 취소하거나 편집 권한이 사라지면 저장하지 않는다', () => {
  const { start, drop, result, rerender } = setup();
  start();
  drop(170);
  act(() => result.current.menu!.close());
  expect(result.current.menu).toBeNull();
  start();
  drop(170);
  rerender(false);
  expect(result.current.menu).toBeNull();
  expect(move).not.toHaveBeenCalled();
});

function action(actionName: string) {
  return { nativeEvent: { actionName } } as AccessibilityActionEvent;
}

it('Android 손잡이에서 키보드 클릭과 접근성 활성화가 겹쳐도 메뉴는 한 번만 닫힌다', () => {
  vi.spyOn(Platform, 'OS', 'get').mockReturnValue('android');
  const { result } = setup();
  const restore = vi.fn();
  const grip = result.current.handle(a, restore);
  expect(grip.focusable).toBe(true);
  expect(grip.accessibilityRole).toBe('button');
  // Android ViewGroupClickEvent는 터치 좌표나 pointerType이 없는 이벤트다.
  act(() => grip.onClick?.({ nativeEvent: {} } as GestureResponderEvent));
  expect(result.current.menu?.title).toBe(a.title);
  act(() => grip.onAccessibilityAction?.(action('activate')));
  act(() => result.current.menu?.close());
  expect(restore).toHaveBeenCalledOnce();
  expect(result.current.menu).toBeNull();
  act(() => grip.onAccessibilityAction?.(action('activate')));
  expect(result.current.menu?.title).toBe(a.title);
  expect(move).not.toHaveBeenCalled();
});

it('Android 끌기 도중 접근성 활성화·증감이 끼어도 드롭만 한 번 저장한다', async () => {
  vi.spyOn(Platform, 'OS', 'get').mockReturnValue('android');
  const { grip, result, drop } = setup();
  act(() => expect(grip.onResponderGrant?.(finger(170))).toBe(true));
  act(() => {
    grip.onResponderMove?.(finger(350));
    grip.onAccessibilityAction?.(action('activate'));
    grip.onAccessibilityAction?.(action('increment'));
  });
  expect(result.current.menu).toBeNull();
  expect(result.current.scrollProps.scrollEnabled).toBe(false);
  drop(350);
  await waitFor(() =>
    expect(move).toHaveBeenCalledExactlyOnceWith('t', 'a', 7, {
      day_index: 2,
      before_poi_id: 'c',
    }),
  );
  expect(result.current.menu).toBeNull();
  expect(result.current.scrollProps.scrollEnabled).toBe(true);
});

it.each([
  ['increment', a, null],
  ['decrement', b, 'a'],
] as const)('접근성 %s 명령은 메뉴를 열지 않고 한 칸 옮긴다', async (name, place, before) => {
  const { result } = setup();
  act(() => result.current.handle(place).onAccessibilityAction?.(action(name)));
  await waitFor(() =>
    expect(move).toHaveBeenCalledExactlyOnceWith('t', place.poi_id, place.version, {
      day_index: 1,
      before_poi_id: before,
    }),
  );
  expect(result.current.menu).toBeNull();
});
