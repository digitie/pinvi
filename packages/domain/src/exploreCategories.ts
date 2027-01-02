import { forestGroupsAtZoom, type ForestGroup } from './forestGroups';

/** 서버는 줌 12부터 개별 장소를 주고 웹은 12까지 인접 마커를 다시 묶는다. */
export const INDIVIDUAL_MARKER_ZOOM = 13;

/**
 * 역·공항·여객선터미널을 지도에 보이기 시작하는 확대. 이보다 낮으면 조회하지 않고(묶음 개수에서도 뺀다), 이상이면 서버가
 * 하나씩 준다. 기준을 바꿀 때는 이 값만 고친다.
 */
export const STATION_MIN_ZOOM = 13;
export const AIRPORT_MIN_ZOOM = 9;
export const FERRY_MIN_ZOOM = 9;

const STATION_CODES = ['06030300', '06030200'] as const;

/** 탐색 지도에 표시하는 순서가 두 플랫폼의 category_groups 요청 순서다. */
export const EXPLORE_CATEGORIES = [
  { label: '관광지', codes: ['01000000'] },
  { label: '음식점', codes: ['02010000'] },
  { label: '카페', codes: ['02020000'] },
  { label: '숙박', codes: ['03000000'] },
  // 버스·택시를 포함하는 상위 정류장 코드는 쓰지 않는다.
  { label: '역', codes: STATION_CODES, minZoom: STATION_MIN_ZOOM },
  { label: '공항', codes: ['06050000'], minZoom: AIRPORT_MIN_ZOOM },
  // 섬마다 항구가 있어 붙어 보인다 — 화면에서 가까운 것끼리 숫자로 묶는다.
  { label: '여객선', codes: ['06060000'], minZoom: FERRY_MIN_ZOOM, groupsOnMap: true },
  { label: '휴게소', codes: ['06040100'] },
  // 장소 전체를 켜도 들지 않는다(서버 `feature_selection.py`가 뺀다). 직접 골라야 보인다.
  { label: '화장실', codes: ['05060000'], onlyWhenChosen: true },
] as const;

type ExploreCategory = (typeof EXPLORE_CATEGORIES)[number];
type ExploreCategoryCode = ExploreCategory['codes'][number];

/** 장소 전체에 드는 분류인가. 화장실처럼 직접 골라야 보이는 분류는 들지 않는다. */
export function isPartOfPlaces(group: ExploreCategory): boolean {
  return !('onlyWhenChosen' in group);
}

/** 웹은 대표 코드, 모바일은 라벨로 선택을 보관한다. 장소 전체를 켜도 선택은 유지한다. */
export function exploreCategoryCodes(
  includesPlaces: boolean,
  selected: (group: ExploreCategory) => boolean,
): ExploreCategoryCode[] {
  return EXPLORE_CATEGORIES.filter(
    (group) => !(includesPlaces && isPartOfPlaces(group)) && selected(group),
  ).flatMap(({ codes }) => [...codes]);
}

const ZOOM_GATED = EXPLORE_CATEGORIES.flatMap((category) =>
  'minZoom' in category ? [category] : [],
);

/** 분류 코드가 그 묶음(8자리 코드의 하위 전체)에 드는가. */
function inCategoryGroup(category: string | null | undefined, group: string): boolean {
  return category != null && category.startsWith(group.replace(/(?:00)+$/, ''));
}

/** 직접 골라야 보이는 장소(공중화장실)인가. */
export function isChosenOnlyCategory(category: string | null | undefined): boolean {
  return EXPLORE_CATEGORIES.some(
    (group) =>
      !isPartOfPlaces(group) && group.codes.some((code) => inCategoryGroup(category, code)),
  );
}

/** 어느 확대부터 하나씩 받는 장소(역·공항·여객선터미널)인가. */
export function isZoomGatedCategory(category: string | null | undefined): boolean {
  return ZOOM_GATED.some(({ codes }) => codes.some((code) => inCategoryGroup(category, code)));
}

/** 화면에서도 묶지 않고 하나씩 그리는 장소(역·공항)인가. */
export function isUnclusteredCategory(category: string | null | undefined): boolean {
  return ZOOM_GATED.some(
    (group) =>
      !('groupsOnMap' in group) && group.codes.some((code) => inCategoryGroup(category, code)),
  );
}

/** 기차역·지하철역인가. */
export function isStationCategory(category: string | null | undefined): boolean {
  return STATION_CODES.some((code) => inCategoryGroup(category, code));
}

const REST_AREA_CODE = '06040100';

/** 고속도로 휴게소인가. */
export function isRestAreaCategory(category: string | null | undefined): boolean {
  return inCategoryGroup(category, REST_AREA_CODE);
}

/** 화면 안의 실제 휴게소를 먼저 고른다. 분류를 알 수 없는 묶음은 확대 근거가 아니다. */
export function visibleRestAreaTarget(
  points: readonly {
    lngLat: readonly [number, number];
    category?: string | null;
    restArea?: boolean;
  }[],
  {
    sw: [west, south],
    ne: [east, north],
  }: { sw: readonly [number, number]; ne: readonly [number, number] },
): [number, number] | null {
  const visible = points.filter(
    ({ lngLat: [lon, lat] }) => west <= lon && lon <= east && south <= lat && lat <= north,
  );
  const places = visible.filter(({ category }) => isRestAreaCategory(category));
  const candidates = places.length ? places : visible.filter((point) => point.restArea);
  const x = (west + east) / 2;
  const y = (south + north) / 2;
  let target: [number, number] | null = null;
  let best = Infinity;
  for (const {
    lngLat: [lon, lat],
  } of candidates) {
    const distance = (lon - x) ** 2 + (lat - y) ** 2;
    if (distance < best) {
      best = distance;
      target = [lon, lat];
    }
  }
  return target;
}

export interface ExploreZoomSelection {
  categoryGroups: string[];
  /** 숲·산 묶음. 고르지 않았거나 모두 숨으면 없다. */
  forestGroups?: ForestGroup[];
  /** 지금 확대에서 숨기는 분류 — 장소 전체를 조회할 때 결과와 묶음 개수에서 뺀다. */
  excludeCategoryGroups: string[];
  /** 서버가 묶음으로 세지 않고 하나씩 줄 분류. */
  unclusteredCategoryGroups: string[];
  /** 서버 묶음에 휴게소만 들어 있는가. 묶음 응답에는 종류가 없어 요청으로 판단한다. */
  restAreaClusters: boolean;
}

/** 고른 kind·분류를 지금 확대의 조회 조건으로 바꾼다. 고른 분류가 모두 숨는 확대이면 조회할 것이 없어 `null`이다. */
export function exploreSelectionAtZoom(
  selection: {
    kinds: readonly string[];
    categoryGroups: readonly string[];
    forestGroups?: readonly string[];
  },
  zoom: number,
): ExploreZoomSelection | null {
  const { kinds } = selection;
  const hidden: readonly string[] = ZOOM_GATED.filter(({ minZoom }) => zoom < minZoom).flatMap(
    ({ codes }) => [...codes],
  );
  const categoryGroups = selection.categoryGroups.filter((code) => !hidden.includes(code));
  const forestGroups = forestGroupsAtZoom(selection.forestGroups ?? [], zoom);
  const chosen = selection.categoryGroups.length + (selection.forestGroups?.length ?? 0) > 0;
  const shown = kinds.length + categoryGroups.length + forestGroups.length > 0;
  // 모두 비면 서버는 전체로 읽는다 — 숨긴 것만 골랐다면 보내지 않는다.
  if (chosen && !shown) return null;
  const includesPlaces = kinds.includes('place') || !shown;
  const unclusteredCategoryGroups = ZOOM_GATED.filter(({ minZoom }) => zoom >= minZoom)
    .flatMap(({ codes }): string[] => [...codes])
    .filter((code) => includesPlaces || categoryGroups.includes(code));
  const clustered = categoryGroups.filter((code) => !unclusteredCategoryGroups.includes(code));
  return {
    categoryGroups,
    ...(forestGroups.length ? { forestGroups } : {}),
    excludeCategoryGroups: includesPlaces ? [...hidden] : [],
    unclusteredCategoryGroups,
    restAreaClusters:
      kinds.length === 0 &&
      !forestGroups.length &&
      clustered.length > 0 &&
      clustered.every(isRestAreaCategory),
  };
}

/** 켠 분류가 지금 확대에서 보이지 않을 때의 안내. 보이는 분류면 `null`이다. */
export function exploreZoomInText(categoryGroup: string, zoom: number): string | null {
  const hidden = ZOOM_GATED.find(
    ({ codes, minZoom }) => zoom < minZoom && codes.some((code) => code === categoryGroup),
  );
  // '역', '공항', '여객선' 모두 받침이 있어 조사는 늘 '이'다.
  return hidden ? `지도를 확대하면 ${hidden.label}이 보입니다` : null;
}
