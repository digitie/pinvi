import { describe, expect, it } from 'vitest';
import {
  mobilePopupSlot,
  overlayRects,
  popupClearanceShift,
  POPUP_OVERLAY_GAP,
  type Rect,
} from '@/lib/popupClearance';

/**
 * 2026-11-17 mobile NEAR-005: '서울역' 검색 선택 popup이 날씨 줄만큼 자라 폭 390 화면의 '주유소' 체크박스를
 * 덮었다. popup은 패널보다 위(z20)라 겹치면 패널을 막는다 — 겹치지 않게 지도를 미는 이동량을 잠근다.
 */
const rect = (left: number, top: number, width: number, height: number): Rect => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

// 390x844 모바일 — 지도는 탭바 위까지(0..788), 왼쪽 위 스택(검색+레이어 패널)은 8..328 × 8..150.
const MOBILE_SURFACE = rect(0, 0, 390, 788);
const MOBILE_STACK = rect(8, 8, 320, 142);
const MY_LOCATION = rect(334, 704, 44, 44);

describe('popupClearanceShift', () => {
  it('좁은 화면 좌우가 잘리면 팝업을 붙인 마커를 가운데로 보낸다', () => {
    const surface = rect(0, 0, 375, 820);
    expect(popupClearanceShift(rect(-34, 294, 272, 254), [], surface)).toEqual({
      dx: -50.5,
      dy: 0,
    });
    expect(popupClearanceShift(rect(123, 294, 272, 254), [], surface)).toEqual({ dx: 64.5, dy: 0 });
    expect(popupClearanceShift(rect(51, 294, 272, 254), [], surface)).toEqual({ dx: 0, dy: 0 });
  });

  it('320px 여행 지도에서 소개와 요금이 붙은 카드의 하단 동작을 잘라내지 않는다', () => {
    const surface = rect(0, 0, 320, 640);
    const popup = rect(24, 331, 272, 362);
    for (const overlays of [[], [rect(0, 0, 320, 189), rect(0, 510, 320, 130)]]) {
      const shift = popupClearanceShift(popup, overlays, surface);
      expect(popup.bottom + shift.dy).toBeLessThanOrEqual(640 - POPUP_OVERLAY_GAP);
      expect(popup.top + shift.dy).toBeGreaterThanOrEqual(0);
    }
  });

  it('겹치지 않으면 옮기지 않는다', () => {
    const popup = rect(70, 300, 250, 180);
    expect(popupClearanceShift(popup, [MOBILE_STACK, MY_LOCATION], MOBILE_SURFACE)).toEqual({
      dx: 0,
      dy: 0,
    });
  });

  it('popup이 왼쪽 위 레이어 패널을 덮으면(390px) 패널 아래로 내린다', () => {
    // 지도 가운데 장소 위로 자란 popup의 위 끝이 패널(아래 끝 150) 안 120에 있다.
    const popup = rect(70, 120, 250, 260);
    const shift = popupClearanceShift(popup, [MOBILE_STACK, MY_LOCATION], MOBILE_SURFACE);
    expect(shift).toEqual({ dx: 0, dy: MOBILE_STACK.bottom + POPUP_OVERLAY_GAP - popup.top });
    const moved = rect(popup.left + shift.dx, popup.top + shift.dy, 250, 260);
    expect(moved.top).toBeGreaterThanOrEqual(MOBILE_STACK.bottom + POPUP_OVERLAY_GAP);
  });

  it('데스크톱에서는 더 짧은 쪽(오른쪽)으로 비킨다', () => {
    const surface = rect(0, 0, 1440, 840);
    const stack = rect(12, 12, 320, 160);
    // 패널 오른쪽 끝(332)을 20px 넘게 덮지만 아래로는 100px 넘게 내려야 한다.
    const popup = rect(320, 60, 260, 200);
    const shift = popupClearanceShift(popup, [stack], surface);
    expect(shift).toEqual({ dx: stack.right + POPUP_OVERLAY_GAP - popup.left, dy: 0 });
  });

  it('비킨 자리가 다른 오버레이(내 위치 버튼)와 겹치면 그 후보는 버린다', () => {
    const surface = rect(0, 0, 390, 788);
    // 아래로 내리면 내 위치 버튼과 겹치는 높이의 popup — 위로 비켜야 한다.
    const popup = rect(140, 560, 220, 150);
    const shift = popupClearanceShift(popup, [MY_LOCATION], surface);
    const moved = rect(popup.left + shift.dx, popup.top + shift.dy, 220, 150);
    expect(moved.bottom + POPUP_OVERLAY_GAP).toBeLessThanOrEqual(MY_LOCATION.top + 0.001);
  });

  it('지도가 너무 작으면 지도 밖으로 밀지 않는다(위 패널만 최대한 비운다)', () => {
    const surface = rect(0, 0, 390, 300);
    const popup = rect(20, 100, 340, 180);
    const shift = popupClearanceShift(popup, [MOBILE_STACK], surface);
    expect(shift.dx).toBe(0);
    expect(shift.dy).toBeGreaterThanOrEqual(0);
    expect(popup.bottom + shift.dy).toBeLessThanOrEqual(surface.bottom);
  });
});

describe('mobilePopupSlot', () => {
  const surface = rect(0, 56, 320, 584);
  const chips = rect(0, 116, 320, 52);
  const location = rect(264, 500, 44, 44);
  const width = 272;

  it('저장 여행에서 상단 칩과 내 위치 사이로 옮기고 같은 마커를 누를 자리를 남긴다', () => {
    for (const y of [215, 332, 435]) {
      const slot = mobilePopupSlot(surface, { x: 72, y }, width, [chips, location]);
      const top = slot.above ? slot.y - slot.height : slot.y;
      expect(top).toBeGreaterThanOrEqual(chips.bottom + POPUP_OVERLAY_GAP);
      expect(top + slot.height).toBeLessThanOrEqual(location.top - POPUP_OVERLAY_GAP);
      expect(Math.abs(slot.y - y)).toBeGreaterThanOrEqual(22);
      expect(slot.height).toBeGreaterThanOrEqual(128);
    }
  });

  it('화면 밖까지 끌어도 지도 안에 남고 중심을 지나면 반대편으로 붙는다', () => {
    for (const x of [-800, 30, 300, 900]) {
      for (const y of [-500, 180, 566, 1000]) {
        const slot = mobilePopupSlot(surface, { x, y }, width, [chips]);
        const top = slot.above ? slot.y - slot.height : slot.y;
        expect(slot.above).toBe(y > 350);
        expect(slot.x).toBeGreaterThanOrEqual(8);
        expect(slot.x + width).toBeLessThanOrEqual(312);
        expect(top).toBeGreaterThanOrEqual(176);
        expect(top + slot.height).toBeLessThanOrEqual(632);
      }
    }
  });

  it('가로 640×320은 가운데 마커 양옆의 빈 공간을 쓴다', () => {
    const short = rect(0, 56, 640, 264);
    for (const overlays of [[], [rect(0, 64, 640, 100), rect(584, 180, 44, 44)]]) {
      const slot = mobilePopupSlot(short, { x: 320, y: 188 }, width, overlays);
      expect(slot.x + width <= 294 || slot.x >= 346).toBe(true);
      expect(slot.height).toBeGreaterThanOrEqual(128);
      expect(slot.y).toBeGreaterThanOrEqual(overlays.length ? 172 : 64);
      expect(slot.y + slot.height).toBeLessThanOrEqual(312);
    }
  });

  it('320×568에서 1px 이동으로 위아래가 뒤집히거나 칩과 위치 버튼을 덮지 않는다', () => {
    const small = rect(0, 56, 320, 512);
    const obstacles = [chips, rect(264, 428, 44, 44)];
    const first = mobilePopupSlot(small, { x: 160, y: 312 }, width, obstacles);
    const next = mobilePopupSlot(small, { x: 160, y: 313 }, width, obstacles, first.above);
    expect(next.above).toBe(first.above);
    expect(Math.abs(first.y - next.y)).toBeLessThanOrEqual(1);
    for (const slot of [first, next]) {
      const top = slot.above ? slot.y - slot.height : slot.y;
      expect(top).toBeGreaterThanOrEqual(176);
      expect(top + slot.height).toBeLessThanOrEqual(420);
    }
  });

  it('가로 화면에서 패널에 가려도 카드와 닫기는 여행 헤더 아래에 둔다', () => {
    const short = rect(0, 56, 640, 264);
    const slot = mobilePopupSlot(short, { x: 611, y: 187 }, width, [short]);
    const top = slot.above ? slot.y - slot.height : slot.y;
    expect(top).toBeGreaterThanOrEqual(64);
    expect(top + slot.height).toBeLessThanOrEqual(312);
    expect(slot.height).toBeGreaterThanOrEqual(128);
  });
});

describe('overlayRects', () => {
  function box(el: HTMLElement, r: Rect) {
    el.getBoundingClientRect = () =>
      ({
        ...r,
        x: r.left,
        y: r.top,
        width: r.right - r.left,
        height: r.bottom - r.top,
        toJSON: () => r,
      }) as DOMRect;
  }

  it('바깥 오버레이만 세고, popup 안·크기 0인 요소는 뺀다', () => {
    const root = document.createElement('div');
    const stack = document.createElement('div');
    stack.setAttribute('data-map-overlay', '');
    const panel = document.createElement('section');
    panel.setAttribute('data-map-overlay', '');
    stack.append(panel);
    const hidden = document.createElement('div');
    hidden.setAttribute('data-map-overlay', '');
    const popup = document.createElement('div');
    const insidePopup = document.createElement('div');
    insidePopup.setAttribute('data-map-overlay', '');
    popup.append(insidePopup);
    root.append(stack, hidden, popup);
    box(stack, MOBILE_STACK);
    box(panel, rect(8, 60, 320, 90));
    box(hidden, rect(0, 0, 0, 0));
    box(insidePopup, rect(100, 100, 50, 50));

    expect(overlayRects(root, popup)).toEqual([MOBILE_STACK]);
  });
});
