'use client';

import { ClusterLayer, MakiMarker, type ClusterPoint } from '@/components/map/vworldPrimitives';
import {
  CLUSTER_COLOR,
  clusterCountLabel,
  SERVER_CLUSTER_MERGE_MAX_ZOOM,
  SERVER_CLUSTER_MERGE_RADIUS,
  sumServerClusterLeaves,
} from '@/lib/exploreMapPoints';
import { markerZIndex, serverClusterZIndex } from '@/lib/markerStacking';

/**
 * Map 서버 묶음(시도·시군구·읍면동 단위 개수) 거품 — 탐색 지도와 여행 지도가 같이 쓴다.
 *
 * 개수("N곳")는 `label`로 핀 아래에 **늘 보인다**. 예전 `title`은 마우스를 올릴 때만 뜨는 툴팁이라 휴대폰에서는 같은 모양의
 * 어두운 핀만 보였다(#857 리뷰) — 라벨과 겹치므로 `title`은 두지 않는다. 누르면 호출부가 확대한다(`clusterFlyZoom`).
 * 쌓임은 개수 순이다 — 겹치면 큰 묶음이 위(`serverClusterZIndex`, DOM 순서가 아니다). 거품 층(0~99)은 모든 보통 마커
 * (`MARKER_Z_BASE`) 아래라 일정 핀·날씨·교통·장소 마커·내 위치를 덮지 않는다.
 */
export function ServerClusterBubble({
  lngLat,
  count,
  onClick,
  ariaLabel,
  selected = false,
}: {
  lngLat: [number, number];
  count: number;
  onClick: () => void;
  /** 화면 읽기 이름. 기본 "N곳 묶음 — 눌러 확대". */
  ariaLabel?: string;
  selected?: boolean;
}) {
  const label = clusterCountLabel(count);
  return (
    <MakiMarker
      lngLat={lngLat}
      icon="circle"
      color={CLUSTER_COLOR}
      label={label}
      selected={selected}
      zIndex={selected ? markerZIndex(true) : serverClusterZIndex(count)}
      ariaLabel={ariaLabel ?? `${label} 묶음 — 눌러 확대`}
      onClick={onClick}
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
  onZoomInto: (lngLat: [number, number], expansionZoom: number | null) => void;
}) {
  return (
    <ClusterLayer
      points={clusters}
      radius={SERVER_CLUSTER_MERGE_RADIUS}
      maxZoom={SERVER_CLUSTER_MERGE_MAX_ZOOM}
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
