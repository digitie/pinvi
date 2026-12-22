'use client';

import { CirclePlaceMarker } from '@/components/map/CirclePlaceMarker';
import { MakiIcon } from '@/components/map/MakiIcon';
import type { ExploreMapPoint } from '@/lib/exploreMapPoints';
import {
  EXPLORE_ICON_SIZE,
  EXPLORE_MARKER_CLASS,
  EXPLORE_MARKER_SIZE,
  markerZIndex,
} from '@/lib/markerStacking';

/**
 * 탐색 지도 장소 마커 — 여행 지도 장소 마커와 **같은 컴포넌트**(`CirclePlaceMarker`)로 같은 모양을 그린다:
 * 흰 테두리 원 + 원 안 흰 아이콘 + 오른쪽에 상자 없는 이름(소유자 요청 2026-11-17 "탐색지도의 마커도 여행과
 * 동일하게"). 원 색·아이콘은 카테고리에서 온다(`toExplorePoints`).
 *
 * - 날씨 아이콘: 탐색 지도는 장소별 날씨를 받지 않는다 — 마커마다 날씨를 부르지 않으므로 그리지 않는다
 *   (날씨는 별도 weather marker 층이 보인다).
 * - 이름은 라벨로 늘 보이므로 hover 상자(title)는 두지 않는다(여행 지도와 같다).
 * - 마커 루트의 `role=button`·`aria-label`(이름)·`data-interaction-id="feature:<id>"`는 그대로다 — live e2e
 *   helper(`featureMarkerButtons`)가 이것으로 찾는다.
 */
export function ExploreFeatureMarker({
  point,
  selected,
  onSelect,
  label,
  hideLabel = false,
}: {
  point: ExploreMapPoint;
  selected: boolean;
  label?: string;
  /** 이름표만 숨긴다(겹칠 때). 접근 이름은 남는다. */
  hideLabel?: boolean;
  onSelect: (point: ExploreMapPoint) => void;
}) {
  return (
    <CirclePlaceMarker
      lngLat={point.lngLat}
      icon={<MakiIcon icon={point.icon} size={EXPLORE_ICON_SIZE} />}
      color={point.color}
      size={EXPLORE_MARKER_SIZE}
      label={hideLabel ? undefined : (label ?? point.title)}
      className={EXPLORE_MARKER_CLASS}
      selected={selected}
      zIndex={markerZIndex(selected)}
      ariaLabel={label ?? point.title}
      interactionId={'feature:' + point.featureId}
      onClick={() => onSelect(point)}
    />
  );
}
