import { KIND_MARKER, type MarkerColorKey } from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import { MapPin, Megaphone, PartyPopper, Tag, type LucideIcon } from 'lucide-react';

/**
 * 탐색 지도 분류 칩이 고를 수 있는 feature kind(소유자 요청 2026-11-29). **서버 기본 조회 kind
 * (`apps/api/app/api/v1/features.py` `_DEFAULT_INBOUNDS_KINDS` = `place·event·notice·price`)와 같은 집합**이다 —
 * 그래서 "아무것도 안 고름"과 "전부 고름"이 같은 결과다(전부 고르면 `orderedExploreKinds`가 빈 값 = 전체로 접는다).
 * `price`는 지금 Map의 휴게소 유가 feature(`krex` `"○○휴게소 유가"`, 좌표는 휴게소 place에서 상속)다 — 주유소
 * 장소·가격은 서버가 transport 레이어 몫으로 뺀다(`transport_place_overlap.py`). 배열 순서가 칩 순서이자 in-bounds
 * `kinds` 쿼리 순서다(같은 조합 = 같은 캐시 키).
 *
 * 칩 아이콘 색(소유자 결정 2026-11-30 B안)은 마커 **kind 기본색**(`KIND_MARKER`)이다. 지도 마커는 Map이 준 색·
 * 카테고리 색이 먼저라(`resolveMarkerStyle`) 장소 마커는 카테고리마다 색이 다르다 — 칩 색은 "그 kind의 대표색"이지
 * 모든 마커 색과 같다는 뜻이 아니다. 휴게소 유가는 `KIND_MARKER.price`(P-02)가 흰 칩 위 2.4:1로 3:1 미달이라 Map이
 * 그 마커에 실제로 주는 색(`krex.REST_AREA_PRICE_MARKER_COLOR` = P-08)을 쓴다.
 */
export const EXPLORE_KIND_FILTERS = [
  { kind: 'place', label: '장소', icon: MapPin, color: KIND_MARKER.place!.color },
  { kind: 'event', label: '축제·행사', icon: PartyPopper, color: KIND_MARKER.event!.color },
  { kind: 'notice', label: '공지', icon: Megaphone, color: KIND_MARKER.notice!.color },
  { kind: 'price', label: '휴게소 유가', icon: Tag, color: 'P-08' },
] as const satisfies ReadonlyArray<{
  kind: string;
  label: string;
  icon: LucideIcon;
  color: string;
}>;

export type ExploreKindFilter = (typeof EXPLORE_KIND_FILTERS)[number]['kind'];

/**
 * 교통 칩 아이콘 색(팔레트 키).
 * - 교통 돌발: Map이 돌발 마커에 주는 색(`krex.TRAFFIC_NOTICE_MARKER_COLOR = P-13`)과 같다.
 * - 주유소: 지도 마커는 범주 색 없는 상표 로고 칩이다. 도메인 범주표의 주유소 색(P-02)은 흰 칩 위 대비가
 *   2.4:1로 비텍스트 대비 기준(3:1)에 못 미쳐, 같은 주황 계열이자 도로 시설(휴게소) 색인 P-15를 쓴다.
 */
export const TRANSPORT_CHIP_COLOR: Partial<Record<TransportLayer, MarkerColorKey>> = {
  fuel_station: 'P-15',
  highway_incident: 'P-13',
};

/**
 * 팔레트 키 → 아이콘 글자색 유틸리티. Tailwind가 클래스 이름을 소스에서 찾으므로 문자열을 그대로 적는다
 * (조립하면 CSS가 생성되지 않는다). 색 값은 `@pinvi/design-tokens`의 `--color-marker-p-NN` 토큰이다.
 */
const MARKER_TEXT_CLASS: Record<string, string> = {
  'P-01': 'text-marker-p-01',
  'P-02': 'text-marker-p-02',
  'P-03': 'text-marker-p-03',
  'P-04': 'text-marker-p-04',
  'P-05': 'text-marker-p-05',
  'P-06': 'text-marker-p-06',
  'P-07': 'text-marker-p-07',
  'P-08': 'text-marker-p-08',
  'P-09': 'text-marker-p-09',
  'P-10': 'text-marker-p-10',
  'P-11': 'text-marker-p-11',
  'P-12': 'text-marker-p-12',
  'P-13': 'text-marker-p-13',
  'P-14': 'text-marker-p-14',
  'P-15': 'text-marker-p-15',
  'P-16': 'text-marker-p-16',
};

/** 팔레트 키의 아이콘 글자색 클래스. 모르는 키면 본문색. */
export function markerTextClass(color: string | null | undefined): string {
  return (color && MARKER_TEXT_CLASS[color]) || 'text-body';
}

/**
 * 고른 kind 집합 → 칩 순서로 고정한 쿼리 값. 비거나 **전부 골랐으면** 빈 배열(= 서버 기본 kind 전체) — 칩 목록이
 * 서버 기본 kind와 같은 집합이라 둘은 같은 결과이고, 같은 캐시 키·같은 쿼리여야 한다.
 */
export function orderedExploreKinds(selected: ReadonlySet<ExploreKindFilter>): ExploreKindFilter[] {
  const kinds = EXPLORE_KIND_FILTERS.map((f) => f.kind).filter((kind) => selected.has(kind));
  return kinds.length === EXPLORE_KIND_FILTERS.length ? [] : kinds;
}

/** 칩 하나를 눌렀을 때의 다음 선택. 전부 고르게 되면 빈 선택(= 전체, '전체' 칩이 눌린다)으로 접는다. */
export function toggleExploreKind(
  selected: ReadonlySet<ExploreKindFilter>,
  kind: ExploreKindFilter,
): ReadonlySet<ExploreKindFilter> {
  const next = new Set(selected);
  if (next.has(kind)) next.delete(kind);
  else next.add(kind);
  return new Set(orderedExploreKinds(next));
}

/** 빈 결과 문구에 쓰는 고른 분류 이름("축제·행사, 공지"). */
export function exploreKindLabels(selected: ReadonlySet<ExploreKindFilter>): string {
  return EXPLORE_KIND_FILTERS.filter((f) => selected.has(f.kind))
    .map((f) => f.label)
    .join(', ');
}
