/** 탐색 지도에 표시하는 순서가 두 플랫폼의 category_groups 요청 순서다. */
export const EXPLORE_CATEGORIES = [
  { label: '관광지', codes: ['01000000'] },
  { label: '음식점', codes: ['02010000'] },
  { label: '카페', codes: ['02020000'] },
  { label: '숙박', codes: ['03000000'] },
  // 버스·택시를 포함하는 상위 정류장 코드는 쓰지 않는다.
  { label: '역', codes: ['06030300', '06030200'] },
  { label: '공항', codes: ['06050000'] },
  { label: '휴게소', codes: ['06040100'] },
] as const;

type ExploreCategory = (typeof EXPLORE_CATEGORIES)[number];

/** 웹은 대표 코드, 모바일은 라벨로 선택을 보관한다. 장소 전체를 켜도 선택은 유지한다. */
export function exploreCategoryCodes(
  includesPlaces: boolean,
  selected: (group: ExploreCategory) => boolean,
): ExploreCategory['codes'][number][] {
  if (includesPlaces) return [];
  return EXPLORE_CATEGORIES.filter(selected).flatMap(({ codes }) => [...codes]);
}
