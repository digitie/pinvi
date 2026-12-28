/**
 * 지도 viewport → `/features/in-bounds` bbox 파라미터 변환.
 *
 * bbox 포맷은 api-client `featureApi.inBounds` 가 기대하는 `"min_lon,min_lat,max_lon,max_lat"`.
 * 백엔드 `BBox` 는 한국 범위(경도 124~132 / 위도 33~43, ADR-018)만 허용하므로, 바다·국경
 * 밖까지 늘어난 viewport 는 한국 범위로 clamp 해서 422 를 피한다.
 */

// maplibre-gl v6부터 default export가 사라지고 named export만 남았다(named import로 전환).
import type { LngLatBounds } from 'maplibre-gl';

import { bboxPrecisionForZoom, toBboxParam } from '@pinvi/domain';
export { KOREA_BOUNDS, bboxPrecisionForZoom, clampZoom, toBboxParam } from '@pinvi/domain';

/** maplibre 지도 경계 → bbox 파라미터. */
export function boundsToBbox(bounds: LngLatBounds, zoom?: number): string {
  const precision = zoom == null ? 5 : bboxPrecisionForZoom(zoom);
  return toBboxParam(
    bounds.getWest(),
    bounds.getSouth(),
    bounds.getEast(),
    bounds.getNorth(),
    precision,
  );
}
