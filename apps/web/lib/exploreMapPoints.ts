import { sumClusterCounts } from '@kor-travel/ui/map-presentation';
import { clusterCountLabel } from '@kor-travel/ui/map-markers';
import type { ClusterPoint } from '@/components/map/vworldPrimitives';
import type { FeatureSummary, FeaturesInBoundsResponse, PlaceSearchResult } from '@pinvi/schemas';
import { isUnclusteredCategory, resolveMarkerStyle } from '@pinvi/domain';

/**
 * 탐색 지도(`/map`) 마커 point. 장소 마커는 여행 지도와 같은 원형 마커(`CirclePlaceMarker`)로 그린다.
 *
 * 탐색 지도의 장소에는 사용자가 고른 색·아이콘이 없다 — 원 색과 원 안 아이콘은 여행 지도의 feature 마커와
 * 같은 규칙(`resolveMarkerStyle`: Map이 준 marker_color/marker_icon → 카테고리(`CATEGORY_MARKER`) →
 * kind(`KIND_MARKER`) → 회색 기본)으로 정한다.
 */
export type ExploreMapPoint = ClusterPoint & {
  kind: 'feature' | 'cluster';
  /** 원 채움색(hex). */
  color: string;
  /** 팔레트 키(P-01…) 또는 묶음 표식. */
  markerColor: string;
  markerSource: string;
  /** maki 아이콘 이름. */
  icon: string;
  title: string;
  lon: number;
  lat: number;
  category?: string | null;
  /** feature kind(place·event·notice·price·route…) — 분류 칩으로 걸러진 선택 popup을 닫는 데 쓴다. */
  featureKind?: string | null;
  /**
   * 선택의 출처 — 지도 마커(`layer`)인지 검색 결과(`search`)인지. 칩을 바꿨을 때 **layer 출처 선택만** 새 실효 선택에
   * 맞는지 검사해 닫는다. 검색으로 고른 장소는 칩이 지도 레이어 필터일 뿐이라 닫지 않는다
   * (`docs/architecture/explore-map-category-chips.md` §2.4).
   */
  source?: 'layer' | 'search';
  featureId?: string;
  count?: number;
  /** 휴게소만 모인 서버 묶음. */
  restArea?: boolean;
};

export const CLUSTER_COLOR = '#37404a';
const CLUSTER_MARKER_COLOR = 'cluster';

/** 추천 결과 장소 수 — 개별 장소 + 서버 묶음 개수 합. 확대 안내는 화면의 표식을 따로 센다. */
export function shownPlaceCount(points: readonly { kind: string; count?: number }[]): number {
  return sumClusterCounts(points, (p) => (p.kind === 'cluster' ? p.count : 1)) ?? 0;
}

/** 서버 묶음 거품 층(`ServerClusterBubbleLayer`)에서 합친 거품의 개수 — 묶음 수가 아니라 그 안 서버 묶음들의 장소 수 합이다. */
export function sumServerClusterLeaves(leaves: readonly { properties?: unknown }[]): number {
  // 기존 마커 계약대로 수량이 없는 잎은 제외한다. 합계를 표현할 수 없으면 수량을 표시하지 않는다.
  const counts = leaves.flatMap((leaf) => {
    const count = (leaf.properties as { count?: unknown } | undefined)?.count;
    return typeof count === 'number' && Number.isFinite(count) ? [count] : [];
  });
  return sumClusterCounts(counts, (count) => count) ?? 0;
}

/** 장소 → 지도 point. 좌표가 없으면 null. */
export function explorePointFromFeature(f: FeatureSummary): ExploreMapPoint | null {
  if (!f.coord) return null;
  const style = resolveMarkerStyle({
    upstreamColor: f.marker_color,
    upstreamIcon: f.marker_icon,
    upstreamCategory: f.category,
    upstreamKind: f.kind,
  });
  return {
    id: f.feature_id,
    lngLat: [f.coord.lon, f.coord.lat],
    kind: 'feature',
    color: style.hex,
    markerColor: style.color,
    markerSource: style.source,
    icon: style.icon,
    title: f.name,
    lon: f.coord.lon,
    lat: f.coord.lat,
    category: style.category,
    featureKind: f.kind,
    source: 'layer',
    featureId: f.feature_id,
  };
}

/**
 * in-bounds 응답 → 지도 point. point geometry(평면 lon/lat)가 없는 feature는 마커에서 뺀다. 묶음 응답에는 종류가 없어
 * 휴게소만 조회했는지(`restAreaClusters`)는 요청한 쪽이 알려 준다.
 */
export function toExplorePoints(
  data: FeaturesInBoundsResponse,
  restAreaClusters = false,
): ExploreMapPoint[] {
  const features = data.items.flatMap((feature) => explorePointFromFeature(feature) ?? []);
  const clusters: ExploreMapPoint[] = data.clusters.map((c) => ({
    id: c.cluster_key,
    lngLat: [c.coord.lon, c.coord.lat],
    kind: 'cluster',
    color: CLUSTER_COLOR,
    markerColor: CLUSTER_MARKER_COLOR,
    markerSource: 'cluster',
    icon: 'circle',
    title: clusterCountLabel(c.feature_count),
    lon: c.coord.lon,
    lat: c.coord.lat,
    count: c.feature_count,
    ...(restAreaClusters ? { restArea: true } : {}),
  }));
  return [...features, ...clusters];
}

/**
 * 탐색 지도 point → 장소 point(`features`)와 서버 묶음(`clusters`, `ServerClusterBubbleLayer`).
 *
 * 둘을 한 `ClusterLayer`에 섞지 않는다. 섞으면 라이브러리 기본 거품이 장소와 서버 묶음을 "점 개수"로 세어 장소 수가 아닌
 * 숫자를 달고, 누르면 라이브러리가 직접 확대해 공용 확대(`clusterFlyZoom`·따라가기 해제)를 건너뛴다(#857 후속). 서버 묶음끼리의
 * 화면 충돌 합치기는 `ServerClusterBubbleLayer`가 장소 수 합으로 한다.
 */
export function splitServerClusters(points: readonly ExploreMapPoint[]): {
  features: ExploreMapPoint[];
  clusters: ExploreMapPoint[];
} {
  const features: ExploreMapPoint[] = [];
  const clusters: ExploreMapPoint[] = [];
  for (const point of points) (point.kind === 'cluster' ? clusters : features).push(point);
  return { features, clusters };
}

/** 장소 point → 묶어도 되는 것(`ClusterLayer`)과 하나씩 그릴 역·공항. 두 지도가 같이 쓴다. */
export function splitUnclustered<T extends { category?: string | null }>(
  points: readonly T[],
): { clustered: T[]; single: T[] } {
  const clustered: T[] = [];
  const single: T[] = [];
  for (const point of points)
    (isUnclusteredCategory(point.category) ? single : clustered).push(point);
  return { clustered, single };
}

/** 검색 결과(feature)로 고른 장소 → 선택 point. feature가 아니거나 좌표가 없으면 null. */
export function explorePointFromSearch(result: PlaceSearchResult): ExploreMapPoint | null {
  const coord = result.coord;
  if (!coord || result.feature_id == null) return null;
  const style = resolveMarkerStyle({
    upstreamColor: result.marker_color,
    upstreamIcon: result.marker_icon,
    upstreamCategory: result.category,
  });
  return {
    id: result.feature_id,
    lngLat: [coord.lon, coord.lat],
    kind: 'feature',
    color: style.hex,
    markerColor: style.color,
    markerSource: style.source,
    icon: style.icon,
    title: result.name,
    lon: coord.lon,
    lat: coord.lat,
    category: style.category,
    featureKind: result.kind ?? null,
    source: 'search',
    featureId: result.feature_id,
  };
}
