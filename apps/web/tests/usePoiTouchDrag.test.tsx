import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import type { PoiDrag } from '@/lib/usePoiDrag';
import { usePoiTouchDrag } from '@/lib/usePoiTouchDrag';

const drag = { begin: vi.fn(), end: vi.fn(), aim: vi.fn() } as unknown as PoiDrag;

function List() {
  const ref = useRef<HTMLDivElement>(null);
  const lift = usePoiTouchDrag({
    enabled: true,
    containerRef: ref,
    drag,
    dayOrders: [{ dayIndex: 1, poiIds: ['a'] }],
    onMove: vi.fn(),
  });
  return (
    <div ref={ref} data-day-index={1}>
      <div data-poi-row="a">
        <button data-poi-press="">장소</button>
      </div>
      {lift && <p>들림</p>}
    </div>
  );
}
const pointer = (type: string, target: EventTarget, y: number) => {
  const event = new MouseEvent(type, { bubbles: true, clientX: 10, clientY: y });
  Object.assign(event, { pointerId: 1, pointerType: 'touch' });
  target.dispatchEvent(event);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// iOS에서는 6~8px 움직이고 멈추면 시트 밀기와 길게 누르기가 함께 켜질 수 있다.
it.each([
  [false, true],
  [true, false],
])('시트가 밀기로 가져간 손짓이면(%s) 길게 눌러도 들리지 않는다', (taken, lifted) => {
  const { getByRole, queryByText } = render(<List />);
  const row = getByRole('button');
  act(() => {
    pointer('pointerdown', row, 100);
    pointer('pointermove', row, 107);
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    if (taken) move.preventDefault();
    row.dispatchEvent(move);
    vi.advanceTimersByTime(500);
  });
  expect(queryByText('들림') != null).toBe(lifted);
});

function TwoDays({ onMove }: { onMove: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  usePoiTouchDrag({
    enabled: true,
    containerRef: ref,
    drag,
    dayOrders: [
      { dayIndex: 1, poiIds: ['a', 'b'] },
      { dayIndex: 2, poiIds: ['c'] },
    ],
    onMove,
  });
  return (
    <div ref={ref} data-testid="trip-detail-panel-scroll">
      <div data-day-index="1">
        <ol data-testid="trip-poi-list">
          <li data-poi-row="a">
            <span data-poi-drag-handle="">손잡이</span>
          </li>
          <li data-poi-row="b">둘째</li>
        </ol>
      </div>
      <div data-day-index="2">
        <ol data-testid="trip-poi-list">
          <li data-poi-row="c">셋째</li>
        </ol>
      </div>
    </div>
  );
}

it.each([
  [140, { dayIndex: 1, beforePoiId: null }],
  [170, { dayIndex: 2, beforePoiId: null }],
  [212, { dayIndex: 2, beforePoiId: 'c' }],
  [380, null],
])('손잡이를 바로 끌면 마지막 손 위치(%i)로 이동한다', (y, expected) => {
  const onMove = vi.fn();
  const { getByText, getByTestId } = render(<TwoDays onMove={onMove} />);
  const root = getByTestId('trip-detail-panel-scroll');
  function rect(element: Element, top: number, height: number) {
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 360, height));
  }
  rect(root, 0, 320);
  rect(root.children[0]!, 0, 160);
  rect(root.children[1]!, 160, 160);
  rect(root.querySelector('ol')!, 50, 100);
  rect(root.children[1]!.querySelector('ol')!, 200, 50);
  root.querySelectorAll('li').forEach((row, index) => rect(row, [50, 100, 200][index]!, 50));
  act(() => {
    pointer('pointerdown', getByText('손잡이'), 75);
    pointer('pointermove', root, 96);
    pointer('pointerup', root, y);
    vi.advanceTimersByTime(500);
  });
  if (expected) {
    expect(onMove).toHaveBeenCalledExactlyOnceWith({ poiId: 'a', dayIndex: 1 }, expected);
  } else expect(onMove).not.toHaveBeenCalled();
});
