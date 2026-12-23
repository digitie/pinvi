import type { FeatureSummary } from '@pinvi/schemas';
import type { TrailStation } from '@/lib/useStationTrail';

/**
 * 지도 표식 목록에 없는 옆 역(역 칩이 꺼졌거나 아직 받지 않은 곳)을 그릴 장소. 이름과 색·그림은 Map이 역에 주는 것과 같다.
 * 좌표를 모르면 null.
 */
export function stationFeature({ featureId, name, lngLat }: TrailStation): FeatureSummary | null {
  if (!lngLat) return null;
  return {
    feature_id: featureId,
    kind: 'place',
    name: name.endsWith('역') ? name : `${name}역`,
    coord: { lon: lngLat[0], lat: lngLat[1] },
    category: '06030200',
    marker_color: 'P-10',
    marker_icon: 'rail',
  };
}
