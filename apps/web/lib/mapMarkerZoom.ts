import { clusterFlyZoom } from '@kor-travel/ui/map-markers';
import { INDIVIDUAL_MARKER_ZOOM } from '@pinvi/domain';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { fitBottomRect, insetOffset } from '@/lib/mapFitPadding';

export const MARKER_CLUSTER_MAX_ZOOM = INDIVIDUAL_MARKER_ZOOM - 1;

export function markerClusterZoom(current: number, expansion: number | null): number {
  return Math.max(current, INDIVIDUAL_MARKER_ZOOM, clusterFlyZoom(current, expansion));
}

// 작은 통계 칩도 맞춤 대상이다. 확대할 때는 지도 하단에 붙어 가운데를 덮는 시트만 피한다.
export function markerZoomOffset(container: Element): { offset?: [number, number] } {
  const left = insetOffset(container);
  const bottom = fitBottomRect(container);
  if (!bottom) return left;
  const surface = container.getBoundingClientRect();
  const x = left.offset?.[0] ?? 0;
  const centerX = surface.left + surface.width / 2 + x;
  if (bottom.bottom < surface.bottom || bottom.left > centerX || bottom.right < centerX)
    return left;
  const covered = surface.bottom - bottom.top;
  if (covered <= 0 || covered >= surface.height) return left;
  return { offset: [x, -covered / 2] };
}

/** 칩 조회가 새 범위를 바로 읽도록 보이는 지도 가운데를 고정한 채 한 번에 확대한다. */
export function revealIndividualMarkers(map: MapLibreMap | null, beforeZoom: () => void) {
  if (!map || map.getZoom() >= INDIVIDUAL_MARKER_ZOOM) return;
  beforeZoom();
  const container = map.getContainer();
  const { offset } = markerZoomOffset(container);
  const { width, height } = container.getBoundingClientRect();
  const around = offset
    ? map.unproject([width / 2 + offset[0], height / 2 + offset[1]])
    : undefined;
  map.easeTo({ zoom: INDIVIDUAL_MARKER_ZOOM, duration: 0, around });
}
