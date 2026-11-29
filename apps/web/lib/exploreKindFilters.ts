import { MapPin, Megaphone, PartyPopper, type LucideIcon } from 'lucide-react';

/**
 * 탐색 지도 분류 칩이 고를 수 있는 feature kind(소유자 요청 2026-11-29). 서버 기본 조회 kind
 * (`place·event·notice·price`) 중 사용자가 이름으로 알아보는 셋이다 — `price`(유가)는 주유소 레이어가 따로
 * 그린다(ADR-076). 배열 순서가 칩 순서이자 in-bounds `kinds` 쿼리 순서다(같은 조합 = 같은 캐시 키).
 */
export const EXPLORE_KIND_FILTERS = [
  { kind: 'place', label: '장소', icon: MapPin },
  { kind: 'event', label: '축제·행사', icon: PartyPopper },
  { kind: 'notice', label: '공지', icon: Megaphone },
] as const satisfies ReadonlyArray<{ kind: string; label: string; icon: LucideIcon }>;

export type ExploreKindFilter = (typeof EXPLORE_KIND_FILTERS)[number]['kind'];

/** 고른 kind 집합 → 칩 순서로 고정한 쿼리 값. 비면 빈 배열(= 서버 기본 kind 전체). */
export function orderedExploreKinds(selected: ReadonlySet<ExploreKindFilter>): ExploreKindFilter[] {
  return EXPLORE_KIND_FILTERS.map((f) => f.kind).filter((kind) => selected.has(kind));
}
