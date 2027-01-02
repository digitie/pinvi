import {
  CATEGORY_MARKER,
  EXPLORE_CATEGORIES,
  exploreCategoryCodes,
  isChosenOnlyCategory,
  isPartOfPlaces,
  KIND_MARKER,
  type MarkerColorKey,
} from '@pinvi/domain';
import type { ForestGroup } from '@pinvi/domain';
import type { TransportLayer } from '@pinvi/schemas';
import {
  BedDouble,
  Coffee,
  Hamburger,
  Landmark,
  MapPin,
  Megaphone,
  PartyPopper,
  Plane,
  Ship,
  Toilet,
  TrainFront,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';

/**
 * 탐색 지도 kind 칩(소유자 요청 2026-11-29). **서버 기본 조회 kind**(`apps/api/app/services/feature_selection.py`
 * `DEFAULT_IN_BOUNDS_KINDS` = `place·event·notice`)와 같은 집합이다 — 그래서 세 칩을 모두 켠 쿼리는 아무것도 고르지
 * 않은 쿼리(= 전체)와 같다(`exploreFilterQuery`가 같은 쿼리로 정규화한다). 칩 상태는 접지 않는다 — 세 칩은 눌린 채 남는다
 * (`docs/architecture/explore-map-category-chips.md` §2.2). 주유소 장소·가격은 서버가 Map `exclude`로 뺀다. 배열 순서가
 * 칩 순서이자 in-bounds `kinds` 쿼리 순서다(같은 조합 = 같은 캐시 키).
 *
 * '휴게소 유가'(`price`) 칩은 뺐다(소유자 결정 2026-12-02) — Map migration 419(Map ADR-114 결정 7, 2026-10-24)가 PG 유가
 * price feature(주유소·휴게소)를 모두 퇴역시켜 그 칩은 늘 빈 지도였다. 휴게소 유가는 '휴게소' 분류 칩 → 장소 상세에서 본다.
 *
 * 칩 아이콘 색(소유자 결정 2026-11-30 B안)은 마커 **kind 기본색**(`KIND_MARKER`)이다. 지도 마커는 Map이 준 색·
 * 카테고리 색이 먼저라(`resolveMarkerStyle`) 장소 마커는 카테고리마다 색이 다르다 — 칩 색은 "그 kind의 대표색"이지
 * 모든 마커 색과 같다는 뜻이 아니다.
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

/**
 * 장소 세부 분류 칩(탐색 지도 2차, 소유자 결정 2026-12-01 — 칩 조합은 OR). **place에만** 건다: '관광지'를 골라도 축제
 * (`01090000`, kind=event)는 따라오지 않는다 — 축제·행사는 kind 칩이 맡는다. 코드는 Map 카탈로그 코드이고 **그 하위 분류
 * 전체**를 뜻한다(Map ADR-134). 코드의 유효성은 Map이 런타임 422로 판정한다.
 *
 * - 칩 하나가 분류 코드 **여러 개**를 실을 수 있다(`categories`, 2026-12-02 역·공항 칩). '역'은 기차역 `06030300`과
 *   지하철역 `06030200` 둘이다 — 부모 `06030000`(교통 > 정류장)은 버스 정류장 `06030100`·택시 승강장 `06030400`까지
 *   끌어와 쓰지 않는다. 쿼리(`category_groups`)에는 칩 순서·`categories` 순서로 코드를 모두 펼쳐 보낸다.
 * - `code`는 칩의 키(상태 G의 원소·`data-testid`)이고 늘 `categories[0].code`(대표 코드)다 — vitest가 고정한다. 코드 하나짜리
 *   칩은 키가 곧 그 코드라 2026-12-01 칩과 상태·test id가 같다.
 * - `prefix`는 popup 판정에만 쓴다(코드에서 끝의 `00` 쌍을 뗀 값 — vitest가 고정한다).
 * - '휴게소'(소유자 결정 2026-12-02)는 고속도로 휴게소 `06040100`이다 — Map이 적재하는 한국도로공사 휴게소 `06040101`이 그
 *   하위다. 부모 `06040000`(휴게소 전체)이 아니라 고속도로로 좁힌다(칩이 약속하는 것 = 유가·먹거리를 보여 주는 휴게소).
 *   휴게소 유가·먹거리는 지도 마커가 아니라 장소 상세에서 본다(`RestAreaPlaceInsights`).
 * - 색: 관광지·음식점·카페·숙박은 지도 마커 카테고리 팔레트(`CATEGORY_MARKER[paletteKey]`)다. 역·공항·휴게소는
 *   `CATEGORY_MARKER`에 항목이 없고 Map이 그 마커에 실제로 주는 색을 쓴다 — Map `transport_reference_places.
 *   _RAIL_MARKER_COLOR`·`krairport.AIRPORT_MARKER_COLOR` = P-10(여객선도 같다), `krex.REST_AREA_MARKER_COLOR` = P-06. 역·공항·여객선은 숙박과 같은
 *   색이라 칩은 아이콘으로 구분한다. 흰 칩·포함 채움(`surface-strong`) 위 대비가 모두 3:1 이상이다(P-06 #00897B 흰 바탕 약 4:1).
 * - 아이콘: 역·공항·휴게소는 Map이 주는 마커 아이콘(maki `rail`·`rail-metro`·`airport`, 휴게소는 전용 키 `rest-area`)을 앱이 그리는 lucide
 *   그림과 같다(`@pinvi/domain` `MARKER_ICON_GLYPHS`: rail·rail-metro → TrainFront, airport → Plane, ferry → Ship, rest-area → Hamburger(Map `fast-food`를 분류로 바꿈 — 패스트푸드 음식점과 가른다) —
 *   마커와 칩이 같은 그림이다).
 * - '화장실'(소유자 결정 2027-01-02)은 직접 골랐을 때만 보인다. '전체'와 '장소'에는 들지 않아, 장소를 켠 채로도 따로 켜고 끈다.
 *   색은 Map이 그 마커에 주는 색(`tourism_places` P-09)이다.
 * - `ariaLabel`(선택): 보이는 라벨보다 자세한 접근 이름. '역'은 "역(기차·지하철)", '휴게소'는 "휴게소(고속도로)"로 무엇이
 *   드는지 알린다 — 보이는 라벨을 앞에 그대로 두어 음성 명령("역 누르기")도 맞는다(WCAG 2.5.3).
 */
const CATEGORY_PRESENTATION = {
  관광지: {
    icon: Landmark,
    paletteKey: '관광명소',
    color: CATEGORY_MARKER['관광명소']!.color,
  },
  음식점: {
    icon: UtensilsCrossed,
    paletteKey: '음식점',
    color: CATEGORY_MARKER['음식점']!.color,
  },
  카페: {
    icon: Coffee,
    paletteKey: '카페',
    color: CATEGORY_MARKER['카페']!.color,
  },
  숙박: {
    icon: BedDouble,
    paletteKey: '숙박',
    color: CATEGORY_MARKER['숙박']!.color,
  },
  역: {
    ariaLabel: '역(기차·지하철)',
    icon: TrainFront,
    paletteKey: null,
    color: 'P-10',
  },
  공항: {
    icon: Plane,
    paletteKey: null,
    color: 'P-10',
  },
  여객선: {
    ariaLabel: '여객선(여객선터미널)',
    icon: Ship,
    paletteKey: null,
    color: 'P-10',
  },
  휴게소: {
    ariaLabel: '휴게소(고속도로)',
    icon: Hamburger,
    paletteKey: null,
    color: 'P-06',
  },
  화장실: {
    icon: Toilet,
    paletteKey: null,
    color: 'P-09',
  },
} as const satisfies Record<
  (typeof EXPLORE_CATEGORIES)[number]['label'],
  {
    ariaLabel?: string;
    icon: LucideIcon;
    paletteKey: string | null;
    color: string;
  }
>;

function category(code: (typeof EXPLORE_CATEGORIES)[number]['codes'][number]) {
  return { code, prefix: code.replace(/(?:00)+$/, '') };
}

export const EXPLORE_CATEGORY_GROUPS = EXPLORE_CATEGORIES.map((group) => ({
  code: group.codes[0],
  categories: [category(group.codes[0]), ...group.codes.slice(1).map(category)] as const,
  label: group.label,
  /** '장소'를 켜면 함께 보이는가. */
  partOfPlaces: isPartOfPlaces(group),
  ...CATEGORY_PRESENTATION[group.label],
}));

/** 분류 칩의 키(대표 코드) — 상태 G의 원소. */
export type ExploreCategoryGroup = (typeof EXPLORE_CATEGORY_GROUPS)[number]['code'];
/** 분류 칩이 쿼리(`category_groups`)에 싣는 분류 코드 하나. */
export type ExploreCategoryCode =
  (typeof EXPLORE_CATEGORY_GROUPS)[number]['categories'][number]['code'];

/** "장소에 포함" 설명 — 장소가 켜져 있을 때 장소에 드는 분류 칩이 `aria-describedby`로 가리킨다. */
export const CATEGORY_GROUP_INCLUDED_DESCRIPTION =
  '장소에 포함 — 장소를 끄면 고른 분류만 볼 수 있습니다';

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
 * 탐색 지도 칩 상태(§2.1) — kind 집합 K와 분류 집합 G 둘뿐이다. 장소가 켜져 있어도 G를 지우거나 옮겨 두지 않는다
 * (실효 분류만 비어 있다 — `exploreFilterQuery`).
 */
export const RECOMMENDATIONS = [
  { id: 'concierge', label: 'Concierge 추천', description: '여행 영상 속 장소와 소개 시점' },
  { id: 'tourism100', label: '한국관광 100선', description: '2013–2026 역대 7회 선정지' },
  { id: 'campaign', label: '국가유산 방문자 여권 1', description: '가야 문명의 길 등 10개 코스' },
  {
    id: 'passport2',
    label: '국가유산 방문자 여권 2',
    description: '근대유산의 길 · 천연동굴의 길 · 한반도 공룡의 길',
  },
  { id: 'lighthouse', label: '등대 스탬프투어', description: '시즌 1–6 등대와 해양 전시관' },
  { id: 'arboretum', label: '수목원·정원 스탬프투어', description: '2026 아름다운 동행 참여 기관' },
  {
    id: 'heritage',
    label: '국가유산 등록 자료',
    description: '유적과 소장 유물 포함 · 관람 가능 여부 확인 필요',
  },
  { id: 'forest', label: '숲 여행', description: '산림청 휴양림과 수목원' },
] as const;
export type Recommendation = (typeof RECOMMENDATIONS)[number]['id'];

export function recommendationIds(values: readonly unknown[]): Recommendation[] {
  const selected = new Set(values);
  return RECOMMENDATIONS.map((r) => r.id).filter((id) => selected.has(id));
}

export interface ExploreFilterState {
  /** '전체' — 다른 선택과 함께 켜지지 않는다. 없고 고른 것도 없으면 장소를 조회하지 않는다. */
  readonly all?: true;
  readonly recommendations?: readonly Recommendation[];
  readonly kinds: ReadonlySet<ExploreKindFilter>;
  readonly groups: ReadonlySet<ExploreCategoryGroup>;
  /** 숲·산에서 고른 묶음. 다른 칩과 OR다. */
  readonly forest?: readonly ForestGroup[];
}

/** 아무것도 고르지 않음. */
export const EMPTY_EXPLORE_FILTER: ExploreFilterState = { kinds: new Set(), groups: new Set() };
/** 처음 상태. */
export const ALL_EXPLORE_FILTER: ExploreFilterState = { ...EMPTY_EXPLORE_FILTER, all: true };

/**
 * in-bounds 쿼리(실효 선택, 칩 순서로 고정). `empty`면 조회하지 않는다. 아니면서 둘 다 비면 서버 기본(= 전체)이다. `categoryGroups`는 칩 키가 아니라 고른 칩들의
 * 분류 코드를 칩 순서·칩 안 순서로 펼친 것이다(API `category_groups` — '역' 하나가 코드 둘).
 */
export interface ExploreFilterQuery {
  readonly empty?: true;
  readonly recommendations?: readonly Recommendation[];
  readonly kinds: readonly ExploreKindFilter[];
  readonly categoryGroups: readonly ExploreCategoryCode[];
  readonly forestGroups?: readonly ForestGroup[];
}

/**
 * 웹이 in-bounds에 보낼 수 있는 선택 값의 최대 개수 — 장소가 꺼진 채 나머지 kind 칩 전부 + 분류 칩 전부(펼친 코드). 서버
 * 상한(`apps/api/app/services/feature_selection.py` `MAX_SELECTORS` = 16, kinds + category_groups 중복 제거 뒤) 안이어야
 * 한다 — vitest가 고정한다.
 */
export const MAX_EXPLORE_QUERY_SELECTORS =
  EXPLORE_KIND_FILTERS.length -
  1 +
  EXPLORE_CATEGORY_GROUPS.reduce((total, g) => total + g.categories.length, 0);

/** 아무것도 고르지 않은 상태('전체'도 아니다) — 장소를 조회하지도 그리지도 않는다. */
export function isExploreFilterEmpty(state: ExploreFilterState): boolean {
  return (
    !state.all &&
    state.kinds.size === 0 &&
    state.groups.size === 0 &&
    !state.forest?.length &&
    !state.recommendations?.length
  );
}

/** 장소가 켜져 있으면 장소에 드는 분류 칩은 "장소에 포함" 상태다(토글할 수 없다, 고른 분류는 눌린 채 남는다). */
export function isCategoryGroupIncluded(
  state: ExploreFilterState,
  group: ExploreCategoryGroup,
): boolean {
  return (
    state.kinds.has('place') &&
    EXPLORE_CATEGORY_GROUPS.some(({ code, partOfPlaces }) => code === group && partOfPlaces)
  );
}

/**
 * 상태 → 실효 쿼리. 고른 것이 없으면 `empty`다. 장소가 켜져 있으면 장소에 드는 분류는 보내지 않는다. kind가 모두 켜져 있고 보낼 분류도 없으면 kind를
 * 생략한다(= 서버 기본) — 쿼리가 '전체'와 같다. 화장실은 장소에 들지 않으므로 함께 고르면 kind와 분류를 모두 보낸다.
 */
export function exploreFilterQuery(state: ExploreFilterState): ExploreFilterQuery {
  if (isExploreFilterEmpty(state)) return { empty: true, kinds: [], categoryGroups: [] };
  const kinds = EXPLORE_KIND_FILTERS.map((f) => f.kind).filter((kind) => state.kinds.has(kind));
  const categoryGroups = exploreCategoryCodes(state.kinds.has('place'), ({ codes }) =>
    state.groups.has(codes[0]),
  );
  return {
    kinds:
      kinds.length === EXPLORE_KIND_FILTERS.length &&
      !categoryGroups.length &&
      !state.forest?.length
        ? []
        : kinds,
    categoryGroups,
    ...(state.forest?.length ? { forestGroups: state.forest } : {}),
    ...(state.recommendations?.length ? { recommendations: state.recommendations } : {}),
  };
}

/** 쿼리 비교·캐시 키 조각. kind와 분류를 구분해 같은 값이 다른 뜻으로 겹치지 않게 한다. */
export function exploreFilterQueryKey(query: ExploreFilterQuery): string {
  if (query.empty) return 'none';
  const sources = query.recommendations?.length ? '|r=' + query.recommendations.join(',') : '';
  const forest = query.forestGroups?.length ? '|f=' + query.forestGroups.join(',') : '';
  return `k=${query.kinds.join(',')}|g=${query.categoryGroups.join(',')}${forest}${sources}`;
}

/** kind 칩 하나를 누름 — '전체'를 풀고 K에서 그 kind만 토글한다. G는 그대로다(장소 칩도 마찬가지). */
export function toggleExploreKind(
  state: ExploreFilterState,
  kind: ExploreKindFilter,
): ExploreFilterState {
  const kinds = new Set(state.kinds);
  if (kinds.has(kind)) kinds.delete(kind);
  else kinds.add(kind);
  return { kinds, groups: state.groups, forest: state.forest };
}

/**
 * 분류 칩 하나를 누름 — '전체'를 풀고 G에서 토글한다. 장소가 켜져 있고 그 분류가 장소에 들면 **같은 상태 객체**를 돌려준다(죽은 탭 —
 * 호출자가 보이는 안내를 낸다).
 */
export function toggleExploreGroup(
  state: ExploreFilterState,
  group: ExploreCategoryGroup,
): ExploreFilterState {
  if (isCategoryGroupIncluded(state, group)) return state;
  const groups = new Set(state.groups);
  if (groups.has(group)) groups.delete(group);
  else groups.add(group);
  return {
    kinds: state.kinds,
    groups,
    forest: state.forest,
    recommendations: state.recommendations,
  };
}

/** 숲·산에서 고른 묶음을 적용함 — '전체'와 추천여행지를 풀고 나머지 칩은 그대로 둔다. */
export function selectForestGroups(
  state: ExploreFilterState,
  forest: readonly ForestGroup[],
): ExploreFilterState {
  return { kinds: state.kinds, groups: state.groups, forest };
}

/** 두 상태가 같은 칩 모양인지. */
export function sameExploreFilter(a: ExploreFilterState, b: ExploreFilterState): boolean {
  const same = <T>(x: ReadonlySet<T>, y: ReadonlySet<T>) =>
    x.size === y.size && [...x].every((v) => y.has(v));
  return (
    a.all === b.all &&
    same(a.kinds, b.kinds) &&
    same(a.groups, b.groups) &&
    (a.forest ?? []).join() === (b.forest ?? []).join() &&
    (a.recommendations ?? []).join() === (b.recommendations ?? []).join()
  );
}

/** 분류 칩 라벨(칩 순서, 가운뎃점으로 잇는다) — 장소 칩 토글 알림에 쓴다. */
export function exploreGroupLabels(
  groups: ReadonlySet<ExploreCategoryGroup>,
  only: (group: (typeof EXPLORE_CATEGORY_GROUPS)[number]) => boolean,
): string {
  return EXPLORE_CATEGORY_GROUPS.filter((g) => groups.has(g.code) && only(g))
    .map((g) => g.label)
    .join('·');
}

/** 분류 코드 → popup 판정 prefix(칩 정의에서 한 번 만든다). */
const CATEGORY_PREFIX_BY_CODE: ReadonlyMap<string, string> = new Map(
  EXPLORE_CATEGORY_GROUPS.flatMap((g) => g.categories.map((c) => [c.code, c.prefix] as const)),
);

/**
 * 열린 popup의 장소가 새 실효 쿼리에도 맞는지(§5.4). 맞음 = kind ∈ K, 또는 kind = place이고 category가 쿼리에 실린
 * 분류 코드 중 하나의 prefix로 시작('역'은 기차역·지하철역 어느 쪽이든). 쿼리가 '전체'(서버 기본)이면 닫는 근거가 아니다 — 늘 맞음.
 * 숲·산으로 찾은 장소는 그 묶음이 아직 골라져 있으면 맞는다.
 * 화장실만은 '전체'와 '장소'에도 들지 않으므로 그 분류를 골랐을 때만 맞는다.
 */
export function explorePointMatchesQuery(
  point: { featureKind?: string | null; category?: string | null; forestGroup?: string | null },
  query: ExploreFilterQuery,
): boolean {
  if (query.empty || query.recommendations?.length) return false;
  if (query.forestGroups?.some((group) => group === point.forestGroup)) return true;
  const kind = point.featureKind ?? null;
  if (kind !== 'place' || !isChosenOnlyCategory(point.category)) {
    if (!query.kinds.length && !query.categoryGroups.length && !query.forestGroups?.length)
      return true;
    if (kind != null && (query.kinds as readonly string[]).includes(kind)) return true;
  }
  if (kind !== 'place' || !point.category) return false;
  const category = point.category;
  return query.categoryGroups.some((code) => {
    const prefix = CATEGORY_PREFIX_BY_CODE.get(code);
    return prefix != null && category.startsWith(prefix);
  });
}
