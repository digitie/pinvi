import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followSection } from '@/lib/detailSection';

/** 크기 변화를 시험이 직접 알린다. */
let resized: () => void;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** 높이 100인 상자 안의 날씨. `grow`는 위 내용이 늦게 와 날씨를 밀어낸 상태다. */
function setup() {
  const scroller = document.createElement('div');
  scroller.style.overflowY = 'auto';
  const section = document.createElement('section');
  scroller.append(section);
  document.body.append(scroller);
  let height = 100;
  let offset = 40;
  let top = 0;
  Object.defineProperties(scroller, {
    clientHeight: { get: () => 100 },
    scrollHeight: { get: () => height },
    scrollTop: { get: () => top },
  });
  section.getBoundingClientRect = () => ({ top: offset - top }) as DOMRect;
  const scrollTo = vi.fn((to: ScrollToOptions) => move(to.top!));
  scroller.scrollTo = scrollTo as typeof scroller.scrollTo;
  function move(next: number) {
    top = next;
    scroller.dispatchEvent(new Event('scroll'));
  }
  const grow = (by: number) => {
    height += by;
    offset += by;
    resized();
  };
  const moved = { current: false };
  followSection({ current: section }, moved);
  return { scroller, moved, scrollTo, move, grow };
}

describe('날씨 자리 지키기', () => {
  it.each(['wheel', 'keydown', 'touchmove', 'pointerdown'])(
    '스크롤할 것이 없을 때의 %s는 세지 않아 늦게 온 내용에도 날씨가 남는다',
    (type) => {
      const { scroller, moved, scrollTo, grow } = setup();
      scroller.dispatchEvent(new Event(type));
      grow(300);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 340, behavior: 'instant' });
      expect(moved.current).toBe(false);
      grow(50);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 390, behavior: 'instant' });
    },
  );

  it('직접 옮긴 뒤에는 다시 맞추지 않는다', () => {
    const { scroller, moved, scrollTo, move, grow } = setup();
    grow(300);
    scroller.dispatchEvent(new Event('wheel'));
    move(120);
    expect(moved.current).toBe(true);
    scrollTo.mockClear();
    grow(50);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
