import type { ClusterPoint } from '@/components/map/vworldPrimitives';
import type { FeaturesInBoundsResponse, PlaceSearchResult } from '@pinvi/schemas';
import { resolveMarkerStyle } from '@pinvi/domain';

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
};

export const CLUSTER_COLOR = '#37404a';
const CLUSTER_MARKER_COLOR = 'cluster';
/** 서버 묶음 거품을 누르면 지금 줌에서 이만큼 확대한다(탐색 지도·여행 지도 공통). */
export const CLUSTER_ZOOM_STEP = 3;
/** 묶음 확대의 상한 줌. */
export const CLUSTER_MAX_FLY_ZOOM = 17;

/**
 * 묶음 거품을 눌렀을 때 갈 줌 — 지금 줌 + 3. 화면에서 합친 거품이면 그 합침이 풀리는 줌(`expansionZoom`,
 * supercluster `getClusterExpansionZoom`)보다 낮지 않게 — 눌렀는데 같은 합친 거품이 그대로 남지 않는다. 상한 17.
 */
export function clusterFlyZoom(currentZoom: number, expansionZoom?: number | null): number {
  const target = Math.max(
    currentZoom + CLUSTER_ZOOM_STEP,
    expansionZoom ?? Number.NEGATIVE_INFINITY,
  );
  return Math.min(target, CLUSTER_MAX_FLY_ZOOM);
}

/** 묶음 거품의 정확한 개수 이름("N곳") — 화면 읽기 이름·범례에 쓴다. */
export function clusterCountLabel(count: number): string {
  return `${count}곳`;
}

/**
 * 거품 원 안에 늘 보이는 개수 — 44px 원에 들어가게 줄인다(글자 5자 이하). 1만 미만은 그대로("9999곳"), 1만~10만은 만
 * 단위 소수 한 자리 내림("1.2만곳"·"3만곳"), 10만 이상은 만 단위 정수 내림("23만곳"). 정확한 개수는 화면 읽기 이름
 * (`clusterCountLabel`)에 있다.
 */
export function clusterBubbleText(count: number): string {
  if (count < 10_000) return `${count}곳`;
  if (count >= 100_000) return `${Math.floor(count / 10_000)}만곳`;
  const man = Math.floor(count / 1_000) / 10;
  return `${Number.isInteger(man) ? man.toFixed(0) : man.toFixed(1)}만곳`;
}

/**
 * 거품 글자 크기(px) — 굵은 글자 폭 어림(숫자·점 0.6em, 한글 1em)이 42px(44px 원 안 좌우 1px 여유) 안에 들도록, 13px 상한.
 * "79곳"·"23만곳" 13px, "9999곳" 12px, "1.2만곳"·"999만곳" 11px(가장 작다).
 */
export function clusterBubbleFontSize(text: string): number {
  const em = [...text].reduce((w, ch) => w + (/[0-9.]/.test(ch) ? 0.6 : 1), 0);
  return Math.min(13, Math.floor(42 / em));
}

/** 지도에 보이는 장소 수 — 개별 장소 + 서버 묶음 개수 합(확대 뒤 알림 "확대됨 — N곳 표시"에 쓴다). */
export function shownPlaceCount(points: readonly { kind: string; count?: number }[]): number {
  return points.reduce((sum, p) => sum + (p.kind === 'cluster' ? (p.count ?? 0) : 1), 0);
}

/**
 * 서버 묶음 거품 지름(px) — 좌표 **가운데**에 놓는 원 하나(개수 라벨은 원 안). 휴대폰 터치 목표 44px 이상(WCAG 2.5.5,
 * Apple HIG)을 그대로 지킨다.
 *
 * 예전 거품은 핀(지름 40, 높이 60, 끝이 좌표)에 라벨(높이 ~20)을 아래에 달아 좌표 기준 세로로 ~84px, 가로로 40px을 차지했다.
 * 합치기는 원형 반경(아래)이라 세로로 45~84px 떨어진 이웃이 합쳐지지 않으면서 겹쳤다(#859 P3). 반경을 60으로 키우면 세로 겹침은
 * 60~84px에 남고 가로로 떨어진 거품까지 쓸데없이 합쳐진다. 핀을 32px로 줄이면 높이 48+20=68px로 여전히 겹치고 터치 목표가
 * 44px 아래다. 가운데 원은 차지하는 자리가 모든 방향으로 지름 하나뿐이라, 반경 ≥ 지름이면 같은 자리에서 시작한 이웃은 방향과
 * 무관하게 겹치지 않는다 — 겹침을 **크게 줄인다**. 완전히 없애지는 못한다: supercluster는 욕심쟁이로 합친 거품을 가중 중심으로
 * 옮긴다(A@0·B@40이 합쳐져 20, C@50은 남으면 둘의 중심 거리 30px — 겹친다).
 */
export const SERVER_CLUSTER_BUBBLE_SIZE = 44;

/** 화면에서 이 거리(px) 안의 서버 묶음 거품은 한 거품으로 합친다 — 거품 지름(`SERVER_CLUSTER_BUBBLE_SIZE`)과 같다. */
export const SERVER_CLUSTER_MERGE_RADIUS = SERVER_CLUSTER_BUBBLE_SIZE;
/**
 * 이 줌까지만 합친다. Map은 z≤11에서만 묶음을 준다 — 그 위에서는 합칠 일이 없고, 합친 거품을 누르면 적어도 묶음이
 * 풀리는 줌(`getClusterExpansionZoom`)까지 간다.
 */
export const SERVER_CLUSTER_MERGE_MAX_ZOOM = 11;

/** 서버 묶음 거품 층(`ServerClusterBubbleLayer`)에서 합친 거품의 개수 — 묶음 수가 아니라 그 안 서버 묶음들의 장소 수 합이다. */
export function sumServerClusterLeaves(leaves: readonly { properties?: unknown }[]): number {
  return leaves.reduce((sum, leaf) => {
    const count = (leaf.properties as { count?: unknown } | undefined)?.count;
    return sum + (typeof count === 'number' && Number.isFinite(count) ? count : 0);
  }, 0);
}

/** in-bounds 응답 → 지도 point. point geometry(평면 lon/lat)가 없는 feature는 마커에서 뺀다. */
export function toExplorePoints(data: FeaturesInBoundsResponse): ExploreMapPoint[] {
  const features: ExploreMapPoint[] = data.items.flatMap((f) => {
    if (!f.coord) return [];
    const style = resolveMarkerStyle({
      upstreamColor: f.marker_color,
      upstreamIcon: f.marker_icon,
      upstreamCategory: f.category,
      upstreamKind: f.kind,
    });
    return [
      {
        id: f.feature_id,
        lngLat: [f.coord.lon, f.coord.lat] as [number, number],
        kind: 'feature' as const,
        color: style.hex,
        markerColor: style.color,
        markerSource: style.source,
        icon: style.icon,
        title: f.name,
        lon: f.coord.lon,
        lat: f.coord.lat,
        category: style.category,
        featureKind: f.kind,
        source: 'layer' as const,
        featureId: f.feature_id,
      },
    ];
  });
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
  }));
  return [...features, ...clusters];
}

/**
 * 탐색 지도 point → 장소 point(`features`, 장소 `ClusterLayer`)와 서버 묶음(`clusters`, `ServerClusterBubbleLayer`).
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
