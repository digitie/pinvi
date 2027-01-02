/**
 * 지도 맞춤(fitBounds) 여백 — 지도 위 장소 검색 줄과 교통 정보 패널에 핀이 가리지 않게.
 *
 * 2026-11-02 prod e2e: 여행 지도가 사방 64px만 띄워, 가장 북쪽 장소(영월 고씨굴) 핀이 왼쪽 위 장소
 * 검색창 밑에 숨었다(데스크톱·모바일). 위쪽 여백을 검색 줄 아래로 내린다. fitBounds 여백은 핀의
 * 앵커(아래 꼭짓점)를 둘 자리이고 핀 머리는 그 위로 `markerHeight`만큼 솟으므로, 핀 높이도 더한다.
 * 오버레이가 지도보다 크면 fitBounds가 "Map cannot fit"으로 아무 일도 하지 않으므로 지도 높이의
 * 60%로 묶는다.
 *
 * 교통 정보 패널은 왼쪽 열(w-64)이다 — 데스크톱에선 지도 폭의 ~25%, 모바일에선 ~66%를 덮는다. 처음부터
 * 위쪽 여백에 넣으면 패널 밑에 핀이 없을 때도 지도 전체 폭에서 그만큼을 버리므로, 맞춘 뒤 실제로
 * 패널 밑에 핀이 있을 때만 패널 아래까지 한 번 더 맞춘다(`pinBoxIntersects`).
 */

import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { moveMap } from '@/lib/mapDestination';

export const MAP_FIT_PADDING = 64;
/** 피할 영역(검색 입력 줄·패널) 아래와 핀 머리 사이 간격 — 입력 줄을 감싼 카드의 안쪽 여백·테두리(≈9px)를 넘는다. */
export const OVERLAY_GAP = 24;
const MAX_TOP_SHARE = 0.6;
/** 맞춤 여백을 뺀 뒤 핀을 펼칠 최소 세로 폭(px). */
export const MIN_FIT_SPAN = 120;
/** 낮은 지도에서 아래 여백을 줄일 하한(px). */
export const MIN_EDGE_PADDING = 8;
/** 어떤 경우에도 fitBounds에 남기는 세로 폭(px) — 0 이하면 maplibre가 맞춤을 거부한다. */
const MIN_HARD_SPAN = 16;

export interface VerticalRect {
  top: number;
  bottom: number;
  height: number;
}

export interface BoxRect extends VerticalRect {
  left: number;
  right: number;
}

/**
 * 맞춤 여백이 늘 피할 영역. 스택 안 `[data-map-fit-anchor]`(장소 검색 입력 줄·그 아래 분류 칩 줄)를 모두 덮는 세로
 * 범위를 쓰고, 없으면 스택의 첫 자식(항상 보이는 검색 카드)을 쓴다. 크기가 0인 앵커(그려지지 않은 줄)는 뺀다. 잠깐
 * 펼쳐지는 검색 결과 목록·오류는 넣지 않는다 — 펼쳐진 순간에 다시 맞추면 위쪽 60%를 버리게 된다.
 */
export function fitOverlayRect(stack: Element | null): VerticalRect | null {
  if (!stack) return null;
  const anchors = Array.from(stack.querySelectorAll('[data-map-fit-anchor]'));
  if (anchors.length === 0) {
    const first = stack.firstElementChild;
    return first ? first.getBoundingClientRect() : null;
  }
  const rects = anchors.map((anchor) => anchor.getBoundingClientRect());
  const shown = rects.filter((rect) => rect.height > 0);
  if (shown.length === 0) return rects[0] ?? null;
  const top = Math.min(...shown.map((rect) => rect.top));
  const bottom = Math.max(...shown.map((rect) => rect.bottom));
  return { top, bottom, height: bottom - top };
}

/**
 * 스택 안 경로/영역 컨트롤·교통 정보 패널(`[data-map-fit-panel]`)의 상시 부분. 잠깐 펼쳐지는 사건 목록
 * (`[data-map-fit-transient]`)은 아래 끝에서 뺀다.
 */
export function fitPanelRect(stack: Element | null): BoxRect | null {
  if (!stack) return null;
  const stackRect = stack.getBoundingClientRect();
  const rects = Array.from(stack.querySelectorAll('[data-map-fit-panel]')).flatMap((panel) => {
    const rect = panel.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return [];
    const transient = panel.querySelector('[data-map-fit-transient]');
    let bottom = transient
      ? Math.min(rect.bottom, transient.getBoundingClientRect().top)
      : rect.bottom;
    if (stackRect.height > 0) bottom = Math.min(bottom, stackRect.bottom);
    return bottom > rect.top ? [{ left: rect.left, right: rect.right, top: rect.top, bottom }] : [];
  });
  if (rects.length === 0) return null;
  const top = Math.min(...rects.map((rect) => rect.top));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    right: Math.max(...rects.map((rect) => rect.right)),
    top,
    bottom,
    height: bottom - top,
  };
}

/** 앵커(아래 꼭짓점)가 `(anchorX, anchorY)`인 핀 상자가 `rect`와 겹치는가. */
export function pinBoxIntersects(
  anchorX: number,
  anchorY: number,
  pinWidth: number,
  pinHeight: number,
  rect: BoxRect,
): boolean {
  const left = anchorX - pinWidth / 2;
  const right = anchorX + pinWidth / 2;
  const top = anchorY - pinHeight;
  return left < rect.right && right > rect.left && top < rect.bottom && anchorY > rect.top;
}

export interface FitPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * @param markerHeight 핀이 앵커 위로 솟는 높이(px). 핀 머리까지 오버레이 아래에 오게 한다.
 */
export function fitPaddingForOverlay(
  surface: VerticalRect | null,
  overlay: VerticalRect | null,
  markerHeight = 0,
  bottomOverlay: VerticalRect | null = null,
): FitPadding {
  const padding = {
    top: MAP_FIT_PADDING,
    right: MAP_FIT_PADDING,
    bottom: MAP_FIT_PADDING,
    left: MAP_FIT_PADDING,
  };
  if (!surface || surface.height <= 0) return padding;
  let topClearance = 0;
  if (overlay && overlay.height > 0) {
    const clearance = Math.round(
      overlay.bottom - surface.top + Math.max(0, markerHeight) + OVERLAY_GAP,
    );
    // 60% 상한은 의도된 절충이다 — 낮은 지도에서는 핀 머리가 검색 줄에 조금 걸릴 수 있지만 맞춤 폭을 남긴다.
    topClearance = Math.min(clearance, Math.round(surface.height * MAX_TOP_SHARE));
    padding.top = Math.max(MAP_FIT_PADDING, topClearance);
  }
  if (bottomOverlay && bottomOverlay.height > 0) {
    // 핀 꼬리를 칩 위에 두고, 상하 여백이 지도 높이를 소진하지 않게 제한한다.
    const clearance = Math.round(surface.bottom - bottomOverlay.top + OVERLAY_GAP);
    const cap = Math.max(MAP_FIT_PADDING, surface.height - padding.top - 1);
    padding.bottom = Math.max(MAP_FIT_PADDING, Math.min(clearance, cap));
  }
  // 낮은 지도(낮은 창·높은 상단 패널): 여백이 맞춤 폭을 거의 다 먹으면 (1) 아래 여백부터 줄이고
  // (2) 위 여백은 clearance(핀 머리+간격 포함)를 넘는 기본 여백 몫만 줄인다 — 그 아래로는 맞춤 폭을 줄인다.
  // (3) 그래도 fitBounds에 남길 폭이 없을 때만 위 여백을 핀 높이까지 깎는다(#704 후속).
  const span = () => surface.height - padding.top - padding.bottom;
  if (span() < MIN_FIT_SPAN) {
    padding.bottom = Math.max(
      Math.min(padding.bottom, MIN_EDGE_PADDING),
      padding.bottom - (MIN_FIT_SPAN - span()),
    );
  }
  if (span() < MIN_FIT_SPAN) {
    const floor = Math.min(
      padding.top,
      Math.max(Math.max(0, markerHeight) + OVERLAY_GAP, topClearance),
    );
    padding.top = Math.max(floor, padding.top - (MIN_FIT_SPAN - span()));
  }
  if (span() < MIN_HARD_SPAN) {
    padding.top = Math.max(
      Math.min(padding.top, Math.max(0, markerHeight)),
      surface.height - padding.bottom - MIN_HARD_SPAN,
    );
    if (span() < MIN_HARD_SPAN) {
      padding.bottom = Math.max(0, surface.height - padding.top - MIN_HARD_SPAN);
    }
    if (span() < MIN_HARD_SPAN) {
      // 핀 높이보다도 낮은 지도 — 맞춤 폭을 남기는 것이 우선이다.
      padding.top = Math.max(0, Math.min(padding.top, surface.height - MIN_HARD_SPAN));
    }
  }
  return padding;
}

/** 일자 목록이나 상세 패널이 없을 때는 내 위치 버튼 위에 마커가 놓이게 한다. */
export function fitBottomRect(container: Element): BoxRect | null {
  const boundary = container.closest('[data-map-fit-boundary]');
  if (!boundary) return null;
  for (const selector of [
    '[data-map-fit-bottom]',
    '[data-map-location-control]',
    '.maplibregl-ctrl-scale',
  ]) {
    const rect = boundary.querySelector(selector)?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) return rect;
  }
  return null;
}

/**
 * 지도 왼쪽에 떠 있는 패널(데스크톱 여행 패널·장소 상세)이 가린 폭(px). 호출부가 가려지지 않은 영역에
 * `[data-map-fit-area]` 상자를 두면 그 왼쪽 끝까지를 잰다. 상자가 없으면(모바일·탐색 지도) 0이다.
 *
 * 패널 요소를 직접 재지 않는다 — 접고 펴는 움직임 도중에 재면 중간 위치가 나온다.
 */
export function fitLeftInset(container: Element): number {
  const area = container.closest('[data-map-fit-boundary]')?.querySelector('[data-map-fit-area]');
  if (!area) return 0;
  return Math.max(0, area.getBoundingClientRect().left - container.getBoundingClientRect().left);
}

/** 가려진 폭을 왼쪽 여백에 더한다. 남은 폭이 좁으면 양옆 여백을 줄여 맞춤 폭을 절반 이상 남긴다. */
export function withLeftInset(padding: FitPadding, width: number, inset: number): FitPadding {
  if (inset <= 0) return padding;
  const side = Math.min(MAP_FIT_PADDING, Math.max(0, (width - inset) / 4));
  return { ...padding, left: inset + side, right: side };
}

/** 가장자리 마커의 원(반지름 17px)이 잘리지 않을 거리. */
const MARKER_EDGE = 24;

type LngLatBox = [[number, number], [number, number]];

/** `fitBoundsClear`가 쓰는 지도 기능. */
export interface FitBoundsMap {
  fitBounds(bounds: LngLatBox, options: object): unknown;
  easeTo(options: object): unknown;
  cameraForBounds(
    bounds: LngLatBox,
    options: { padding: number },
  ): { center?: unknown } | undefined;
  getZoom(): number;
  getMinZoom(): number;
  project(lngLat: [number, number]): { x: number; y: number };
}

/**
 * 여백을 두고 바로 맞춘다. 전국에 걸친 여행은 최소 확대에 걸리는데, MapLibre는 그때도 여백을 걸리기 전 배율로
 * 계산해 왼쪽 여백이 큰 만큼 마커를 오른쪽 밖으로 민다. 그 경우에는 최소 확대에서 가운데를 다시 잡는다.
 * 세로로 다 들어가면 검색 줄을 피하는 것보다 지도 안에 남기는 것을 먼저 지킨다.
 */
export function fitBoundsClear(
  map: FitBoundsMap,
  bounds: LngLatBox,
  padding: FitPadding,
  height: number,
) {
  map.fitBounds(bounds, { padding, maxZoom: 15, animate: false });
  if (map.getZoom() > map.getMinZoom()) return;
  const center = map.cameraForBounds(bounds, { padding: 0 })?.center;
  if (!center) return;
  const [southWest, northEast] = bounds;
  const span = Math.abs(map.project(southWest).y - map.project(northEast).y);
  const room = Math.max(0, (height - span) / 2 - MARKER_EDGE);
  const down = (padding.top - padding.bottom) / 2;
  map.easeTo({
    center,
    zoom: map.getMinZoom(),
    offset: [(padding.left - padding.right) / 2, Math.max(-room, Math.min(room, down))],
    animate: false,
  });
}

/** 지도 위쪽을 가린 줄(여행 머리글, 검색칸, 칩)의 아래 끝(px, 지도 위 기준). `x`에서 좌우로 `reach`까지에 걸친 것만 센다. */
export function coveredTop(
  container: Element,
  surface: DOMRect,
  x: number,
  reach = MARKER_EDGE,
): number {
  const boundary = container.closest('[data-map-fit-boundary]');
  // 오른쪽 아래 지도 단추 묶음(`data-lifted`)은 위쪽 줄이 아니다.
  const rows = boundary?.querySelectorAll(
    '[data-map-overlay]:not([data-lifted], [data-lifted] *), [data-map-popup-header]',
  );
  let top = 0;
  for (const row of rows ?? []) {
    const rect = row.getBoundingClientRect();
    const at = x + surface.left;
    if (rect.height <= 0 || rect.left > at + reach || rect.right < at - reach) continue;
    if (rect.top - surface.top < surface.height / 2) top = Math.max(top, rect.bottom - surface.top);
  }
  return top;
}

/**
 * 위쪽 줄과 아래 상세 사이가 좁을 때(눕힌 휴대전화, 큰 글자) 그 사이의 가운데로 옮길 세로 `offset`. 맞춤 여백은 이런
 * 높이에서 한쪽부터 줄어 고른 곳을 줄 밑으로 보낸다. 넉넉하거나 남은 자리가 거의 없으면 null이다.
 */
export function tightMiddleOffset(container: HTMLElement, bottom: BoxRect | null): number | null {
  if (!bottom) return null;
  const surface = container.getBoundingClientRect();
  const top = coveredTop(container, surface, surface.width / 2);
  const covered = Math.max(0, surface.bottom - bottom.top);
  const room = surface.height - top - covered;
  if (room < 2 * MARKER_EDGE || room >= MIN_FIT_SPAN + 2 * MARKER_EDGE) return null;
  return (top - covered) / 2;
}

/** 고른 곳이 위쪽 줄, 왼쪽 상세나 아래 상세에 가렸으면 보이는 지도의 가운데로 옮긴다. 이미 보이면 그대로 둔다. */
export function revealFromDetail(
  map: Pick<FitBoundsMap, 'easeTo' | 'project'> & { getContainer(): HTMLElement },
  lngLat: [number, number],
) {
  const container = map.getContainer();
  const surface = container.getBoundingClientRect();
  const left = fitLeftInset(container);
  const bottom = fitBottomRect(container);
  // 데스크톱의 아래 표시는 작은 칩이라 지도를 가리지 않는다.
  const covered = left > 0 || !bottom ? 0 : Math.max(0, surface.bottom - bottom.top);
  const point = map.project(lngLat);
  const top = coveredTop(container, surface, point.x);
  if (
    point.x >= left + MARKER_EDGE &&
    point.y >= top + MARKER_EDGE &&
    point.y <= surface.height - covered - MARKER_EDGE
  )
    return;
  const room = coveredTop(container, surface, (left + surface.width) / 2);
  // 위와 아래가 다 가려 남은 자리가 거의 없으면(눕힌 작은 화면) 위쪽 줄을 피하는 것은 그만둔다.
  const above = surface.height - covered - room >= 2 * MARKER_EDGE ? room : 0;
  moveMap(map as MapLibreMap, 'easeTo', {
    center: lngLat,
    offset: [left / 2, (above - covered) / 2],
  });
}

/** 왼쪽 패널과 상세를 뺀 지도의 가운데. 단추로 확대·축소할 때 기준으로 삼아 고른 곳이 화면 밖으로 밀리지 않게 한다. */
export function uncoveredCenter(map: {
  getContainer(): HTMLElement;
  unproject(point: [number, number]): { lng: number; lat: number };
}): { around?: { lng: number; lat: number } } {
  const container = map.getContainer();
  const inset = fitLeftInset(container);
  if (inset <= 0) return {};
  return {
    around: map.unproject([(inset + container.clientWidth) / 2, container.clientHeight / 2]),
  };
}

/** 키보드 초점이 간 표식이 왼쪽 상세나 아래 상세에 가렸으면 드러날 만큼만 지도를 민다. 마우스와 터치는 그대로 둔다. */
export function revealFocusedMarker(
  map: {
    getContainer(): HTMLElement;
    panBy(offset: [number, number], options: object, data: object): unknown;
  } | null,
  event: { target: EventTarget; nativeEvent: Event },
) {
  const { target } = event;
  if (!map || !(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
  const marker = target.closest('.maplibregl-marker');
  if (!marker) return;
  const { dx, dy } = markerShift(map.getContainer(), marker);
  // 사용자가 옮긴 것으로 알려 자동 맞춤과 따라가기가 되돌리지 않게 한다.
  if (dx || dy) map.panBy([dx, dy], { duration: 0 }, { originalEvent: event.nativeEvent });
}

/** 표식을 드러내려면 지도를 얼마나 밀어야 하는지. 가리지 않았으면 0이다. */
export function markerShift(container: HTMLElement, marker: Element): { dx: number; dy: number } {
  const surface = container.getBoundingClientRect();
  const rect = marker.getBoundingClientRect();
  const left = fitLeftInset(container);
  const bottom = left > 0 ? null : fitBottomRect(container);
  const limit = bottom ? bottom.top : surface.bottom;
  const dx = left > 0 ? Math.min(0, rect.left - (surface.left + left + MARKER_EDGE)) : 0;
  const dy = Math.max(0, rect.bottom + MARKER_EDGE - limit);
  return { dx, dy };
}

/** 가려지지 않은 영역의 가운데로 옮길 카메라 `offset`. 가려진 곳이 없으면 넣지 않는다. */
export function insetOffset(container: Element): { offset?: [number, number] } {
  const inset = fitLeftInset(container);
  return inset > 0 ? { offset: [inset / 2, 0] } : {};
}
