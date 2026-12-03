'use client';

import { MakiMarker } from '@/components/map/vworldPrimitives';
import { CLUSTER_COLOR, clusterCountLabel } from '@/lib/exploreMapPoints';
import { markerZIndex } from '@/lib/markerStacking';

/**
 * Map 서버 묶음(시도·시군구·읍면동 단위 개수) 거품 — 탐색 지도와 여행 지도가 같이 쓴다.
 *
 * 개수("N곳")는 `label`로 핀 아래에 **늘 보인다**. 예전 `title`은 마우스를 올릴 때만 뜨는 툴팁이라 휴대폰에서는 같은 모양의
 * 어두운 핀만 보였다(#857 리뷰) — 라벨과 겹치므로 `title`은 두지 않는다. 누르면 호출부가 확대한다(`clusterFlyZoom`).
 *
 * 두 지도 모두 이 거품을 `ClusterLayer` **밖에서** 묶음마다 하나씩 그린다 — 서버 묶음을 클라이언트에서 다시 묶으면 개수가
 * 묶음 수로 바뀌고 확대가 라이브러리 몫이 된다(`splitServerClusters`).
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
      zIndex={markerZIndex(selected)}
      ariaLabel={ariaLabel ?? `${label} 묶음 — 눌러 확대`}
      onClick={onClick}
    />
  );
}
