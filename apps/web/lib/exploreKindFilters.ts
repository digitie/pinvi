import { KIND_MARKER, type MarkerColorKey } from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import { MapPin, Megaphone, PartyPopper, type LucideIcon } from 'lucide-react';

/**
 * 탐색 지도 분류 칩이 고를 수 있는 feature kind(소유자 요청 2026-11-29). 서버 기본 조회 kind
 * (`place·event·notice·price`) 중 사용자가 이름으로 알아보는 셋이다 — `price`(유가)는 주유소 레이어가 따로
 * 그린다(ADR-076). 배열 순서가 칩 순서이자 in-bounds `kinds` 쿼리 순서다(같은 조합 = 같은 캐시 키).
 *
 * 칩 아이콘 색(소유자 결정 2026-11-30 B안)은 지도 마커와 같은 팔레트 키다 — kind 칩은 마커 kind 기본색
 * (`KIND_MARKER`)을 그대로 쓴다(칩 ↔ 마커 일관성).
 */
export const EXPLORE_KIND_FILTERS = [
  { kind: 'place', label: '장소', icon: MapPin, color: KIND_MARKER.place!.color },
  { kind: 'event', label: '축제·행사', icon: PartyPopper, color: KIND_MARKER.event!.color },
  { kind: 'notice', label: '공지', icon: Megaphone, color: KIND_MARKER.notice!.color },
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

/** 고른 kind 집합 → 칩 순서로 고정한 쿼리 값. 비면 빈 배열(= 서버 기본 kind 전체). */
export function orderedExploreKinds(selected: ReadonlySet<ExploreKindFilter>): ExploreKindFilter[] {
  return EXPLORE_KIND_FILTERS.map((f) => f.kind).filter((kind) => selected.has(kind));
}
