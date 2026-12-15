'use client';

import {
  ClusterLayer,
  Marker,
  type ClusterPoint,
  type ClusterPointFeature,
} from '@/components/map/vworldPrimitives';
import {
  MAP_MARKERS,
  clusterBubbleFontSize,
  clusterBubbleText,
  clusterCountLabel,
} from '@kor-travel/ui/map-markers';
import { CLUSTER_COLOR, sumServerClusterLeaves } from '@/lib/exploreMapPoints';
import { MARKER_Z_CLIENT_CLUSTER, serverClusterZIndex } from '@/lib/markerStacking';

/** 묶음 거품 확대 요청 — 자리와 (화면에서 합친 거품이면) 합침이 풀리는 줌. 호출부가 `notifyUserMove` 뒤 `clusterFlyZoom`으로 옮긴다. */
export type ClusterZoomHandler = (lngLat: [number, number], expansionZoom: number | null) => void;

/** 서버·클라이언트 묶음 거품이 같이 쓰는 원(지름 44px, 개수 글자는 원 안). */
function ClusterCircle({
  lngLat,
  count,
  unit,
  zIndex,
  className,
  isCluster,
  onClick,
}: {
  lngLat: [number, number];
  count: number;
  unit?: '곳' | '건';
  zIndex: number;
  className?: string;
  isCluster?: boolean;
  onClick: () => void;
}) {
  const text = clusterBubbleText(count, unit);
  return (
    <Marker
      lngLat={lngLat}
      zIndex={zIndex}
      ariaLabel={`${clusterCountLabel(count, unit)} 묶음 — 눌러 확대`}
      className={className}
      isCluster={isCluster}
      onClick={onClick}
    >
      <div
        data-feature-count={count}
        style={{
          width: MAP_MARKERS.clusterSize,
          height: MAP_MARKERS.clusterSize,
          borderRadius: '50%',
          // 흰 글자와 대비 ≈ 10.5:1(WCAG AA 4.5:1 이상).
          backgroundColor: CLUSTER_COLOR,
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: clusterBubbleFontSize(text),
          fontWeight: 700,
          letterSpacing: '-0.02em',
          whiteSpace: 'nowrap',
          boxShadow: '0 0 0 3px rgba(255,255,255,0.85), 0 2px 4px rgba(0,0,0,0.35)',
          cursor: 'pointer',
        }}
      >
        {text}
      </div>
    </Marker>
  );
}

/**
 * Map 서버 묶음(시도·시군구·읍면동 단위 개수) 거품 — 탐색 지도와 여행 지도가 같이 쓴다.
 *
 * 좌표 **가운데**에 놓는 지름 `MAP_MARKERS.clusterSize`(44px — 휴대폰 터치 목표) 원이고 개수("N곳", 큰 수는
 * `clusterBubbleText`로 줄임)는 원 안에 **늘 보인다**(휴대폰엔 hover가 없다, #857). 예전 핀+아래 라벨은 세로로 ~84px을 차지해
 * 세로 이웃이 겹쳤다(#859 P3) — 가운데 원은 모든 방향으로 지름 하나라 겹침을 크게 줄인다(완전히 없애지는 못한다 — 합칠 때
 * 가중 중심으로 옮겨진 거품이 이웃에 반경보다 가까워질 수 있다, `MAP_MARKERS.clusterSize` 설명).
 * 정확한 개수는 화면 읽기 이름("N곳 묶음 — 눌러 확대")과 `data-feature-count`에 있다. 쌓임은 개수 순(`serverClusterZIndex`,
 * 0~99) — 모든 보통 마커(`MARKER_Z_BASE`) 아래라 일정 핀·날씨·교통·장소 마커·내 위치를 덮지 않는다.
 * `pinvi-server-cluster-bubble` 클래스로 클라이언트 묶음 거품과 구별한다(live 검사).
 */
export function ServerClusterBubble({
  lngLat,
  count,
  onClick,
}: {
  lngLat: [number, number];
  count: number;
  onClick: () => void;
}) {
  return (
    <ClusterCircle
      lngLat={lngLat}
      count={count}
      zIndex={serverClusterZIndex(count)}
      className="pinvi-server-cluster-bubble"
      onClick={onClick}
    />
  );
}

/**
 * 클라이언트 묶음 거품(장소·날씨·일정 핀 `ClusterLayer`의 `renderCluster`) — 서버 묶음 거품과 같은 원·화면 읽기 이름.
 *
 * - **모양**: 라이브러리 기본 거품(100곳 이하 30px #51bbd6 + 흰 글자 ≈ 2.2:1, 이름 "N개 위치 묶음 펼치기")을 쓰지 않는다 —
 *   44px 터치 목표, `CLUSTER_COLOR`(흰 글자 ≈ 10.5:1), "N곳 묶음 — 눌러 확대"(#860 UX 리뷰).
 * - **확대**: 라이브러리 기본 거품은 스스로 `flyTo`해 호출부가 따라가기를 끌 틈이 없었다(따라가는 중이면 다음 위치 갱신이 시점을
 *   되돌렸다). 이 거품은 `onZoomInto(자리, 풀림 줌)`으로 넘겨 서버 묶음 거품과 같은 길(`notifyUserMove` + `clusterFlyZoom`)을 탄다.
 *   `isCluster`(`data-is-cluster`)는 그대로라 `useLocationFollow`의 캡처 안전망도 본다.
 * - **쌓임**: `MARKER_Z_CLIENT_CLUSTER`(보통 층) — 모은 마커와 같은 층, 서버 묶음 거품(0~99) 위.
 */
export function ClientClusterBubble({
  cluster,
  count,
  unit,
  index,
  onZoomInto,
}: {
  cluster: ClusterPointFeature;
  count: number;
  unit?: '곳' | '건';
  index: { getClusterExpansionZoom: (clusterId: number) => number };
  onZoomInto: ClusterZoomHandler;
}) {
  const id = cluster.properties.cluster_id;
  if (id == null) return null;
  const lngLat = cluster.geometry.coordinates;
  return (
    <ClusterCircle
      lngLat={lngLat}
      count={count}
      unit={unit}
      zIndex={MARKER_Z_CLIENT_CLUSTER}
      isCluster
      onClick={() => onZoomInto(lngLat, index.getClusterExpansionZoom(id))}
    />
  );
}

/** 서버 묶음 하나 — 지도 point. `count`는 Map이 센 장소 수(`feature_count`). */
export type ServerClusterBubblePoint = ClusterPoint & {
  id: string;
  lngLat: [number, number];
  count: number;
};

/**
 * 서버 묶음 거품 층 — 탐색 지도와 여행 지도의 **유일한** 서버 묶음 그리기.
 *
 * 줄인 수도권처럼 묶음이 빽빽하면(z8 서울 25개 구가 150×120px 안, z12 동 묶음이 맞닿음) 거품이 겹쳐 읽을 수 없고 휴대폰에
 * DOM 마커가 수백 개 생긴다. 그래서 장소 마커와 **따로** 이 묶음들끼리만 `ClusterLayer`로 화면 충돌을 합치고(화면 밖은 그리지
 * 않는다), 합친 거품에는 묶음 수가 아니라 **장소 수 합**(`sumServerClusterLeaves`)을 단다. 합쳐지지 않은 묶음은 그대로 그 거품이다.
 * 장소 마커와 섞어 묶지 않는다 — 섞으면 라이브러리 기본 거품이 장소 수와 묶음 수를 더한 엉뚱한 숫자를 단다(#857 후속).
 *
 * 누르면 `onZoomInto(자리, 풀림 줌)` — 호출부가 따라가기를 끄고(`notifyUserMove`) `clusterFlyZoom(지금 줌, 풀림 줌)`으로 옮긴다.
 * 합쳐지지 않은 거품의 풀림 줌은 `null`(+2만).
 *
 * `clusters`는 참조가 안정해야 한다(`useMemo`) — 새 배열이면 묶음 색인을 매번 다시 만든다.
 */
export function ServerClusterBubbleLayer({
  clusters,
  onZoomInto,
}: {
  clusters: ServerClusterBubblePoint[];
  onZoomInto: ClusterZoomHandler;
}) {
  return (
    <ClusterLayer
      points={clusters}
      radius={MAP_MARKERS.clusterRadius}
      maxZoom={MAP_MARKERS.clusterMaxZoom}
      renderMarker={(point) => {
        const cluster = point as ServerClusterBubblePoint;
        return (
          <ServerClusterBubble
            key={cluster.id}
            lngLat={cluster.lngLat}
            count={cluster.count}
            onClick={() => onZoomInto(cluster.lngLat, null)}
          />
        );
      }}
      renderCluster={(merged, _pointCount, index) => {
        const id = merged.properties.cluster_id;
        if (id == null) return null;
        const lngLat = merged.geometry.coordinates;
        return (
          <ServerClusterBubble
            lngLat={lngLat}
            count={sumServerClusterLeaves(index.getLeaves(id, Infinity))}
            onClick={() => onZoomInto(lngLat, index.getClusterExpansionZoom(id))}
          />
        );
      }}
    />
  );
}
