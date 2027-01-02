/**
 * 지도 분류 단추 "숲·산"에서 고르는 묶음. 이름과 나눈 방식은 kor-travel-forest 공개 웹과 같다.
 *
 * 어느 자료가 드는지는 서버(`app/services/forest_groups.py`)가 정한다. `minZoom`보다 넓은 화면에서는 수가 너무 많아 묻지 않는다.
 */
export const FOREST_GROUPS = [
  { id: 'trail', label: '산길', description: '산길 · 무장애나눔길 · 봉우리', minZoom: 10 },
  {
    id: 'forest',
    label: '숲·정원',
    description: '휴양림 · 수목원 · 치유의숲 · 정원 · 유아숲 · 명품숲',
    minZoom: 8,
  },
  {
    id: 'park',
    label: '국립공원',
    description: '국립공원 · 안내소 · 대피소 · 야영장',
    minZoom: 5,
  },
  {
    id: 'view',
    label: '볼거리',
    description: '지질명소 · 경관자원 · 조망점 · 생태관광지',
    minZoom: 10,
  },
  {
    id: 'facility',
    label: '편의시설',
    description: '숲길 시설 (화장실은 화장실 단추에서)',
    minZoom: 13,
  },
] as const;
export type ForestGroup = (typeof FOREST_GROUPS)[number]['id'];

/** 처음 골라 두는 묶음. 편의시설은 수가 많아 뺀다. */
export const DEFAULT_FOREST_GROUPS: readonly ForestGroup[] = ['trail', 'forest', 'park', 'view'];

/** 아는 묶음만 정한 순서로. */
export function forestGroupIds(values: Iterable<unknown>): ForestGroup[] {
  const selected = new Set(values);
  return FOREST_GROUPS.map(({ id }) => id).filter((id) => selected.has(id));
}

/** 지금 확대에서 묻는 묶음. */
export function forestGroupsAtZoom(groups: readonly string[], zoom: number): ForestGroup[] {
  return FOREST_GROUPS.filter(({ id, minZoom }) => groups.includes(id) && zoom >= minZoom).map(
    ({ id }) => id,
  );
}

/** 지도 단추의 이름. 고른 것이 모두 숨었거나 많아서 일부만 보이면 그렇다고 적는다. */
export function forestChipLabel(
  groups: readonly string[],
  zoom: number | null,
  truncated: boolean,
): string {
  if (zoom != null && forestZoomInText(groups, zoom)) return '숲·산 · 확대';
  return groups.length && truncated ? '숲·산 · 일부' : '숲·산';
}

/** 고른 묶음이 지금 확대에서 모두 숨을 때의 안내. 하나라도 보이면 `null`이다. */
export function forestZoomInText(groups: readonly string[], zoom: number): string | null {
  return groups.length && !forestGroupsAtZoom(groups, zoom).length
    ? '지도를 확대하면 고른 숲·산 장소가 보입니다'
    : null;
}
