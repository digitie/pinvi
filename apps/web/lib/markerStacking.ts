import { MAP_MARKERS } from '@kor-travel/ui/map-markers';

/** 여행 지도 장소 마커(`TripMapView` TRIP_MAP_MARKER_SIZE/ICON_SIZE)와 같은 원·아이콘 크기. */
export const EXPLORE_MARKER_SIZE = MAP_MARKERS.placeSize;
export const EXPLORE_ICON_SIZE = MAP_MARKERS.placeIconSize;
/** live e2e가 탐색 지도 장소 마커를 찾는 class(여행 지도의 `trip-map-marker`에 대응). */
export const EXPLORE_MARKER_CLASS = 'explore-map-marker';

/** 교통 돌발 마커 원 지름 — transport·Map 공용 마커 배지(36px 원 + maki 글리프)와 같다. */
export const TRANSPORT_BADGE_SIZE = MAP_MARKERS.transportSize;
export const TRANSPORT_BADGE_ICON_SIZE = MAP_MARKERS.transportIconSize;

/**
 * 지도 마커 z-index — #710, 층 정리 #859.
 *
 * vworld-map-web `Marker`는 클릭한 마커를 전역 z-index(1001+)로 올리고, 그 값은 `zIndex` prop이 바뀔
 * 때만 풀린다. 그래서 선택 여부로 prop을 바꾼다 — 선택이 풀리면 승격도 풀려 같은 자리의 교통 마커를 계속
 * 덮지 않는다.
 *
 * 층(아래 → 위):
 * - 0~`SERVER_CLUSTER_Z_MAX`(99): 서버 묶음 거품(`serverClusterZIndex`, 개수가 클수록 위). 거품끼리만 순서를 갖고 **모든 보통
 *   마커 아래**다 — 여행 일정 핀·날씨·교통·장소 마커·내 위치를 덮지 않는다(#859 UX 재리뷰).
 * - `MARKER_Z_BASE`(100): 보통 마커(`markerZIndex(false)`), 내 위치, 그리고 장소·날씨·일정 핀의 클라이언트 묶음 거품
 *   (`MARKER_Z_CLIENT_CLUSTER`, `ClientClusterBubble` — 그 층의 마커를 모은 것이라 같은 층이다). 같은 층끼리는 DOM 순서로 쌓인다.
 * - `MARKER_Z_SELECTED`(200): 고른 마커.
 * - 1001+: 라이브러리의 클릭 승격.
 *
 * 값을 주지 않은 마커(auto)는 0 층이라 보통 마커 아래다 — 지도에 그리는 마커는 모두 값을 준다(라이브러리 기본 묶음 거품은 쓰지
 * 않는다, #860). 마커는 canvas container(독립 쌓임
 * 맥락, #700) 안이라 popup 위로 올라가지 않는다. 이미 선택된 마커를 다시 누르면 prop이 그대로라 선택이 풀릴 때까지 승격이
 * 남는다(허용).
 */
export const MARKER_Z_BASE = 100;
/** 선택 — 보통 마커 위, 라이브러리의 클릭 승격(1001+) 아래. */
export const MARKER_Z_SELECTED = 200;

export function markerZIndex(selected: boolean): number {
  return selected ? MARKER_Z_SELECTED : MARKER_Z_BASE;
}

/** 클라이언트 묶음 거품(장소·날씨·일정 핀 `ClusterLayer`) — 보통 층. 서버 묶음 거품(0~99) 위, 선택 아래. */
export const MARKER_Z_CLIENT_CLUSTER = MARKER_Z_BASE;

/** 서버 묶음 거품 z-index 상한 — 보통 마커(`MARKER_Z_BASE`)보다 아래. */
export const SERVER_CLUSTER_Z_MAX = MARKER_Z_BASE - 1;

/**
 * 서버 묶음 거품 z-index(0~`SERVER_CLUSTER_Z_MAX`) — 개수가 클수록 위(겹치면 큰 묶음이 보인다, DOM 순서가 아니다). 개수의
 * 로그에 비례해 1곳 = 0, 2배마다 +4. `MARKER_Z_BASE`와 무관하게 늘 보통 마커 아래 층이다.
 */
export function serverClusterZIndex(count: number): number {
  if (!Number.isFinite(count) || count <= 1) return 0;
  return Math.min(SERVER_CLUSTER_Z_MAX, Math.round(Math.log2(count) * 4));
}
