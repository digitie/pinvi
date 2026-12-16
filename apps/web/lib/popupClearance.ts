'use client';

import { useEffect } from 'react';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';

/**
 * 지도 선택 popup이 지도 위 오버레이(검색·레이어 패널·내 위치 버튼)를 덮지 않게 지도를 살짝 민다 —
 * 구글 지도 InfoWindow의 autoPan과 같은 동작.
 *
 * popup은 앱 패널(z10)보다 위(z20, `.pinvi-map-popup`)라 닫기·상세보기가 패널에 막히지 않는다. 대신 popup이
 * 패널 자리까지 자라면 패널을 덮는다 — 2026-11-17 mobile NEAR-005: '서울역' 검색 선택 popup이 날씨 줄만큼
 * 자라 폭 390 화면의 '주유소' 체크박스를 덮었다(`maplibregl-popup-content … intercepts pointer events`).
 * 쌓임 순서를 뒤집으면 반대로 패널이 popup을 막으므로, 둘이 겹치지 않게 지도를 옮긴다.
 */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PanShift {
  /** popup(지도 내용)을 오른쪽으로 옮길 px. 음수면 왼쪽. */
  dx: number;
  /** popup(지도 내용)을 아래로 옮길 px. 음수면 위. */
  dy: number;
}

/** 오버레이와 popup 사이에 남길 간격(px). */
export const POPUP_OVERLAY_GAP = 8;
/** 이보다 작은 이동은 하지 않는다(반올림 흔들림으로 pan이 되풀이되지 않게). */
const MIN_SHIFT_PX = 2;

const NO_SHIFT: PanShift = { dx: 0, dy: 0 };

function overlaps(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.left < b.right + gap &&
    a.right + gap > b.left &&
    a.top < b.bottom + gap &&
    a.bottom + gap > b.top
  );
}

function shifted(rect: Rect, { dx, dy }: PanShift): Rect {
  return {
    left: rect.left + dx,
    right: rect.right + dx,
    top: rect.top + dy,
    bottom: rect.bottom + dy,
  };
}

function inside(rect: Rect, surface: Rect): boolean {
  return (
    rect.left >= surface.left - 0.5 &&
    rect.right <= surface.right + 0.5 &&
    rect.top >= surface.top - 0.5 &&
    rect.bottom <= surface.bottom + 0.5
  );
}

/**
 * popup을 오버레이와 겹치지 않게 하는 가장 작은 이동. 겹치지 않으면 0.
 *
 * 겹친 오버레이마다 아래·위·오른쪽·왼쪽으로 비켜 서는 네 후보를 만들고, 옮긴 popup이 지도 안에 남고 어떤
 * 오버레이와도 겹치지 않는 후보 중 이동 거리가 가장 짧은 것을 고른다. 그런 후보가 없으면(지도가 너무 작다)
 * 첫 오버레이 아래로 비켜 서되 지도 밖으로는 밀지 않는다 — 최소한 위쪽 검색·레이어 패널은 비운다.
 */
export function popupClearanceShift(
  popup: Rect,
  overlays: readonly Rect[],
  surface: Rect,
  gap = POPUP_OVERLAY_GAP,
): PanShift {
  // 좁은 지도에서 MapLibre가 마커의 왼쪽 또는 오른쪽에 팝업을 붙이면 반대쪽이 잘릴 수 있다.
  // 잘린 폭만큼 밀면 옆 앵커가 유지되거나 반대로 뒤집힌다. 마커를 가운데로 보내고 다음
  // moveend에서 바뀐 앵커 기준으로 상단 오버레이와의 간격을 다시 확인한다.
  const width = popup.right - popup.left;
  const surfaceWidth = surface.right - surface.left;
  if (width <= surfaceWidth && surfaceWidth < width * 2) {
    const center = (surface.left + surface.right) / 2;
    if (popup.left < surface.left - 0.5) return { dx: center - popup.right, dy: 0 };
    if (popup.right > surface.right + 0.5) return { dx: center - popup.left, dy: 0 };
  }
  const hits = overlays.filter((overlay) => overlaps(popup, overlay, gap));
  // 화면의 절반보다 키가 큰 팝업은 아래쪽 앵커로 바뀐 뒤에도 지도 밖에 남을 수 있다.
  // 오버레이를 피하는 후보를 우선하고 남는 공간이 작으면 최소한 카드 전체를 지도 안으로 옮긴다.
  const clip =
    popup.bottom - popup.top <= surface.bottom - surface.top - 2 * gap
      ? Math.min(0, surface.bottom - gap - popup.bottom) +
        Math.max(0, surface.top + gap - popup.top)
      : 0;
  if (hits.length === 0) return clip ? { dx: 0, dy: clip } : NO_SHIFT;

  const candidates: PanShift[] = hits.flatMap((overlay) => [
    { dx: 0, dy: overlay.bottom + gap - popup.top },
    { dx: 0, dy: overlay.top - gap - popup.bottom },
    { dx: overlay.right + gap - popup.left, dy: 0 },
    { dx: overlay.left - gap - popup.right, dy: 0 },
  ]);
  const valid = candidates
    .filter((shift) => {
      const moved = shifted(popup, shift);
      return inside(moved, surface) && !overlays.some((overlay) => overlaps(moved, overlay, gap));
    })
    .sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
  const best = valid[0];
  if (best) return best;
  if (clip) return { dx: 0, dy: clip };

  const first = hits[0]!;
  const room = Math.max(0, surface.bottom - popup.bottom);
  return { dx: 0, dy: Math.max(0, Math.min(first.bottom + gap - popup.top, room)) };
}

function toRect(rect: DOMRect): Rect {
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
}

/**
 * 지도 컨테이너 위에 보이는 오버레이(`[data-map-overlay]`) 상자. popup 자신과 popup 안의 요소, 크기 0인
 * 요소는 뺀다. 오버레이 안의 오버레이(레이어 패널 ⊂ 왼쪽 위 스택)는 바깥 것만 센다.
 */
export function overlayRects(root: ParentNode, popup: Element): Rect[] {
  const all = Array.from(root.querySelectorAll('[data-map-overlay]')).filter(
    (el) => !popup.contains(el) && !el.contains(popup),
  );
  return all
    .filter((el) => !all.some((other) => other !== el && other.contains(el)))
    .flatMap((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? [toRect(rect)] : [];
    });
}

/** popup 하나에 허용하는 자동 이동 횟수 — 오버레이가 pan에 따라 커지는 이상한 경우에도 되풀이하지 않는다. */
const MAX_AUTO_PANS = 3;

// 원형 마커의 누를 자리와 닫기·상세보기 두 줄을 남긴다.
const MARKER_GAP = 26;
const MIN_PREVIEW_HEIGHT = 128;

type Anchor = { x: number; y: number };

/** 마커의 위·아래에서 카드가 들어갈 빈 구간을 찾는다. 화면 밖 마커도 같은 경계로 제한한다. */
export function mobilePopupSlot(surface: Rect, anchor: Anchor, width: number, overlays: Rect[]) {
  const gap = POPUP_OVERLAY_GAP;
  const left = surface.left + gap;
  const right = Math.max(left, surface.right - width - gap);
  const top = surface.top + gap;
  const bottom = surface.bottom - gap;
  const center = Math.max(left, Math.min(right, anchor.x - width / 2));
  const columns = new Set([center, left, right]);
  for (const box of overlays) {
    columns.add(box.left - gap - width);
    columns.add(box.right + gap);
  }
  const slots = [];
  for (const x of columns) {
    if (x < left || x > right) continue;
    const blocked = overlays
      .filter((box) => box.left < x + width + gap && box.right + gap > x)
      .sort((a, b) => a.top - b.top);
    let start = top;
    for (const box of [...blocked, { top: bottom + gap, bottom }]) {
      const end = Math.min(bottom, box.top - gap);
      const above = Math.min(anchor.y - MARKER_GAP, end);
      const below = Math.max(anchor.y + MARKER_GAP, start);
      if (above > start) slots.push({ x, y: above, above: true, height: above - start });
      if (below < end) slots.push({ x, y: below, above: false, height: end - below });
      start = Math.max(start, box.bottom + gap);
    }
  }
  // 충분한 공간이 있으면 마커에서 멀리 떨어진 구간보다 가까운 쪽을 우선한다.
  const usable = slots.filter((slot) => slot.height >= MIN_PREVIEW_HEIGHT);
  if (usable.length) {
    const score = (s: (typeof usable)[number]) =>
      Math.abs(s.y - anchor.y) + Math.abs(s.x - center) - Math.min(432, s.height);
    return usable.sort((a, b) => score(a) - score(b))[0]!;
  }
  // 가로 화면이나 펼친 패널로 빈 곳이 부족해도 닫기와 상세보기를 지도 안에 둔다.
  const above = anchor.y > (top + bottom) / 2;
  const room = above ? anchor.y - MARKER_GAP - top : bottom - anchor.y - MARKER_GAP;
  const height = Math.min(bottom - top, Math.max(MIN_PREVIEW_HEIGHT, room));
  return { x: center, y: above ? top + height : bottom - height, above, height };
}

/** MapLibre의 좌표와 카메라는 그대로 두고 모바일 미리보기의 화면 위치만 갱신한다. */
function positionMobilePopup(
  map: MapLibreMap,
  popup: HTMLElement,
  root: HTMLElement,
  lngLat: [number, number],
) {
  const container = map.getContainer();
  // 여행 작업 패널은 지도 바깥 형제이며 popup보다 위에 그려진다.
  const header = container
    .closest('[data-map-popup-boundary]')
    ?.querySelector('[data-map-popup-header]');
  let frame = 0;
  const place = () => {
    frame = 0;
    const rect = container.getBoundingClientRect();
    const surface = {
      left: Math.max(0, rect.left),
      top: Math.max(0, rect.top, header?.getBoundingClientRect().bottom ?? 0),
      right: Math.min(window.innerWidth, rect.right),
      bottom: Math.min(window.innerHeight, rect.bottom),
    };
    const point = map.project(lngLat);
    const anchor = { x: point.x + rect.left, y: point.y + rect.top };
    const width = Math.min(272, surface.right - surface.left - 48);
    if (width <= 0 || surface.bottom <= surface.top + 2 * POPUP_OVERLAY_GAP) return;
    const slot = mobilePopupSlot(surface, anchor, width, overlayRects(root, popup));
    const offset = slot.above ? 'translateY(-100%)' : '';
    popup.style.setProperty(
      '--preview-position',
      `translate(${slot.x - rect.left}px, ${slot.y - rect.top}px) ${offset}`,
    );
    popup.style.setProperty('--preview-width', width + 'px');
    popup.style.setProperty('--preview-height', slot.height + 'px');
    popup.classList.add('pinvi-mobile-preview');
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(place);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  if (header) observer.observe(header);
  root.querySelectorAll('[data-map-overlay]').forEach((element) => observer.observe(element));
  map.on('move', schedule);
  map.on('moveend', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);
  place();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    map.off('move', schedule);
    map.off('moveend', schedule);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('scroll', schedule, true);
    popup.classList.remove('pinvi-mobile-preview');
    for (const name of ['position', 'width', 'height'])
      popup.style.removeProperty('--preview-' + name);
  };
}

/**
 * 모바일 장소 미리보기는 카메라를 건드리지 않고 카드만 옮긴다. 나머지 popup은 아래처럼 지도를 옮긴다.
 *
 * - popup이 열린 직후, 크기가 바뀔 때(날씨·상세가 늦게 붙는다), 프로그램 카메라 이동(검색 flyTo)이 끝났을 때
 *   확인한다. 카메라가 움직이는 중에는 옮기지 않는다(flyTo를 끊지 않게) — 끝난 뒤 moveend에서 다시 본다.
 * - 사용자가 지도를 직접 끌거나 확대하면 그 popup에 대해서는 다시 옮기지 않는다(손을 가로채지 않는다).
 *
 * @param getMap 지도 인스턴스(없으면 아무것도 하지 않는다).
 * @param content popup 안 내용 요소(callback ref로 받은 것). `.maplibregl-popup` 조상을 잰다.
 * @param overlayRoot 오버레이를 찾을 범위(지도 화면 래퍼). 없으면 지도 컨테이너의 부모.
 */
export function usePopupClearOfOverlays(
  getMap: () => MapLibreMap | null,
  content: HTMLElement | null,
  overlayRoot?: HTMLElement | null,
  mobileAnchor?: readonly [number, number],
): void {
  const lon = mobileAnchor?.[0];
  const lat = mobileAnchor?.[1];
  useEffect(() => {
    const map = getMap();
    if (!map || !content) return;
    if (lon != null && lat != null) {
      const popup = content.closest<HTMLElement>('.pinvi-compact-popup');
      const container = map.getContainer();
      if (popup)
        return positionMobilePopup(
          map,
          popup,
          overlayRoot ?? container.parentElement ?? container,
          [lon, lat],
        );
      return;
    }
    let pans = 0;
    let userMoved = false;
    let frame = 0;

    const check = () => {
      frame = 0;
      if (userMoved || pans >= MAX_AUTO_PANS || map.isMoving()) return;
      const popupEl = content.closest('.maplibregl-popup') ?? content;
      const container = map.getContainer();
      const root = overlayRoot ?? container.parentElement ?? container;
      const shift = popupClearanceShift(
        toRect(popupEl.getBoundingClientRect()),
        overlayRects(root, popupEl),
        toRect(container.getBoundingClientRect()),
      );
      if (Math.abs(shift.dx) < MIN_SHIFT_PX && Math.abs(shift.dy) < MIN_SHIFT_PX) return;
      pans += 1;
      // panBy는 "보는 창"을 옮긴다 — 내용을 아래로 dy만큼 내리려면 창을 위로(-dy) 옮긴다.
      map.panBy([-shift.dx, -shift.dy], { duration: 200 });
    };
    const schedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(check);
    };
    const onUserMove = (event?: { originalEvent?: unknown }) => {
      if (event?.originalEvent != null) userMoved = true;
    };
    const onMoveEnd = (event?: { originalEvent?: unknown }) => {
      if (event?.originalEvent != null) {
        userMoved = true;
        return;
      }
      schedule();
    };

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(content);
    map.on('dragstart', onUserMove);
    map.on('zoomstart', onUserMove);
    map.on('moveend', onMoveEnd);
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer?.disconnect();
      map.off('dragstart', onUserMove);
      map.off('zoomstart', onUserMove);
      map.off('moveend', onMoveEnd);
    };
  }, [getMap, content, overlayRoot, lon, lat]);
}
