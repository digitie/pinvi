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
