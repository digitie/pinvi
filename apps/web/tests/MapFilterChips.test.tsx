import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TransportLayer } from '@pinvi/schemas';
import { describe, expect, it, vi } from 'vitest';
import {
  MapChipStatusLine,
  MapFilterChips,
  type MapFilterChipsProps,
} from '@/components/map/MapFilterChips';
import { MapLayerStatusCard } from '@/components/map/MapLayerStatusCard';
import {
  CATEGORY_GROUP_INCLUDED_DESCRIPTION,
  ALL_EXPLORE_FILTER,
  EMPTY_EXPLORE_FILTER,
  EXPLORE_CATEGORY_GROUPS,
  EXPLORE_KIND_FILTERS,
  TRANSPORT_CHIP_COLOR,
  exploreFilterQuery,
  exploreFilterQueryKey,
  explorePointMatchesQuery,
  MAX_EXPLORE_QUERY_SELECTORS,
  toggleExploreGroup,
  toggleExploreKind,
  type ExploreCategoryGroup,
  type ExploreFilterState,
  type ExploreKindFilter,
} from '@/lib/exploreKindFilters';
import { bundledMarkerIcon } from '@/lib/markerIconGlyphs';
import { measureScrollCue } from '@/lib/useScrollCue';
import { CATEGORY_MARKER, KIND_MARKER, paletteHex } from '@pinvi/domain';
import { colors } from '@pinvi/design-tokens';
import type { TransportLayersState } from '@/lib/useTransportLayers';

function transport(over: Partial<TransportLayersState> = {}): TransportLayersState {
  return {
    visible: true,
    status: { enabled: true, layers: [] },
    enabled: new Set<TransportLayer>(['fuel_station']),
    hasMap: true,
    nearMode: false,
    radiusM: null,
    zoom: 12,
    results: [],
    receivedAt: 1_000,
    nowMs: 1_000,
    points: [],
    selectedId: null,
    toggle: vi.fn(),
    show: vi.fn(),
    retry: vi.fn(),
    onViewportChange: vi.fn(),
    detail: null,
    openDetail: vi.fn(),
    closeDetail: vi.fn(),
    ...over,
  };
}

function filters(
  kinds: ExploreKindFilter[] = [],
  groups: ExploreCategoryGroup[] = [],
): ExploreFilterState {
  return { kinds: new Set(kinds), groups: new Set(groups) };
}

function renderChips(over: Partial<MapFilterChipsProps> = {}) {
  const props: MapFilterChipsProps = {
    filters: ALL_EXPLORE_FILTER,
    onToggleKind: vi.fn(),
    onToggleGroup: vi.fn(),
    onSelectAll: vi.fn(),
    onSelectNone: vi.fn(),
    transport: transport(),
    ...over,
  };
  return { props, ...render(<MapFilterChips {...props} />) };
}

/** 탐색 지도 검색창 아래 분류 칩 줄(2026-11-29 kind, 2026-12-01 장소 세부 분류 — OR). */
describe('MapFilterChips', () => {
  it('[전체][장소] ⎸ [관광지][음식점][카페][숙박][역][공항][여객선][휴게소][화장실] ⎸ [축제·행사][공지] + 교통 2개 = 15개', () => {
    renderChips({ filters: filters(['event']) });
    const kinds = screen.getByRole('group', { name: '장소 분류' });
    expect(
      within(kinds)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      '전체',
      '장소',
      '관광지',
      '음식점',
      '카페',
      '숙박',
      '역',
      '공항',
      '여객선',
      '휴게소',
      '화장실',
      '축제·행사',
      '공지',
    ]);
    // 분류 9개는 장소 칩 바로 뒤의 중첩 group이다. '휴게소 유가' kind 칩은 없다(2026-12-02 — Map PG 유가 feature 퇴역).
    expect(screen.queryByTestId('map-kind-chip-price')).toBeNull();
    const nested = within(kinds).getByRole('group', { name: '장소 세부 분류' });
    expect(
      within(nested)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['관광지', '음식점', '카페', '숙박', '역', '공항', '여객선', '휴게소', '화장실']);
    expect(screen.getByTestId('map-filter-chips').querySelectorAll('button')).toHaveLength(15);
    // 고른 것이 있으면 '전체'는 눌리지 않는다.
    expect(within(kinds).getByRole('button', { name: '전체' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(within(kinds).getByRole('button', { name: '축제·행사' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const layers = screen.getByRole('group', { name: '지도 레이어 표시' });
    expect(within(layers).getByRole('button', { name: '주유소' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(layers).getByRole('button', { name: '교통 돌발' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('칩을 누르면(마우스·키보드) kind·분류 필터와 기존 교통 레이어 토글을 그대로 부른다', async () => {
    const user = userEvent.setup();
    const state = transport();
    const { props } = renderChips({ transport: state });

    await user.click(screen.getByRole('button', { name: '음식점' }));
    expect(props.onToggleGroup).toHaveBeenLastCalledWith('02010000');
    // 코드 둘짜리 칩도 칩 키(대표 코드) 하나로 부른다 — 펼치기는 쿼리(exploreFilterQuery)가 한다.
    await user.click(screen.getByRole('button', { name: '역(기차·지하철)' }));
    expect(props.onToggleGroup).toHaveBeenLastCalledWith('06030300');
    await user.click(screen.getByRole('button', { name: '공지' }));
    expect(props.onToggleKind).toHaveBeenLastCalledWith('notice');
    await user.click(screen.getByRole('button', { name: '휴게소(고속도로)' }));
    expect(props.onToggleGroup).toHaveBeenLastCalledWith('06040100');
    await user.click(screen.getByRole('button', { name: '공지' }));
    // 공지 → 주유소 → 교통 돌발.

    // Tab으로 차례로 닿고 Space/Enter로 토글된다(가로 스크롤 줄의 키보드 접근). 누른 칩(공지)에서 출발한다.
    expect(screen.getByRole('button', { name: '공지' })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: '교통 돌발' })).toHaveFocus();
    await user.keyboard(' ');
    expect(state.toggle).toHaveBeenLastCalledWith('highway_incident');
    await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}');
    expect(state.toggle).toHaveBeenLastCalledWith('fuel_station');
  });

  it("'역' 칩은 보이는 라벨 '역'에 접근 이름 '역(기차·지하철)'을 단다 — 다른 칩은 라벨이 곧 이름이다", () => {
    renderChips();
    const station = screen.getByTestId('map-group-chip-06030300');
    expect(station).toHaveTextContent(/^역$/);
    expect(station).toHaveAccessibleName('역(기차·지하철)');
    expect(screen.getByTestId('map-group-chip-06050000')).toHaveAccessibleName('공항');
    // '휴게소'도 같은 규칙 — 보이는 라벨 '휴게소', 접근 이름 '휴게소(고속도로)'.
    const restArea = screen.getByTestId('map-group-chip-06040100');
    expect(restArea).toHaveTextContent(/^휴게소$/);
    expect(restArea).toHaveAccessibleName('휴게소(고속도로)');
    expect(screen.getByTestId('map-group-chip-03000000')).not.toHaveAttribute('aria-label');
  });

  it('교통 레이어 기능이 꺼져 있으면 교통 칩 없이 분류 칩만 그린다', () => {
    renderChips({ transport: transport({ visible: false }) });
    expect(screen.getByRole('group', { name: '장소 분류' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '지도 레이어 표시' })).toBeNull();
    expect(screen.queryByTestId('transport-layer-toggle-fuel_station')).toBeNull();
  });
});

/** 칩 버튼 안에 보이는 알약. */
const pill = (chip: HTMLElement) => within(chip).getByTestId('map-chip-pill');

describe('"장소에 포함" 상태(장소가 켜져 있을 때 장소에 드는 분류 칩)', () => {
  it('모두 aria-disabled·설명·포함 표시를 달고, 고른 분류는 aria-pressed="true"와 눌린 모양을 유지한다', () => {
    renderChips({ filters: filters(['place'], ['02010000', '03000000']) });
    for (const group of EXPLORE_CATEGORY_GROUPS.filter((g) => g.partOfPlaces)) {
      const chip = screen.getByTestId(`map-group-chip-${group.code}`);
      expect(chip, group.label).toHaveAttribute('aria-disabled', 'true');
      expect(chip, group.label).toHaveAccessibleDescription(CATEGORY_GROUP_INCLUDED_DESCRIPTION);
      expect(within(chip).getByTestId('map-chip-included')).toBeInTheDocument();
    }
    // 보존된 분류: 눌림·ink 채움·흰 아이콘 — 화면 밖 눌린 칩 단서(`[aria-pressed="true"]`)가 계속 동작한다.
    const kept = screen.getByTestId('map-group-chip-02010000');
    expect(kept).toHaveAttribute('aria-pressed', 'true');
    expect(pill(kept)).toHaveClass('bg-ink');
    expect(within(kept).getByTestId('map-chip-icon')).toHaveClass('text-canvas');
    // 고르지 않은 분류: 안 눌림 + 포함 채움(surface-strong).
    const other = screen.getByTestId('map-group-chip-01000000');
    expect(other).toHaveAttribute('aria-pressed', 'false');
    expect(pill(other)).toHaveClass('bg-surface-strong');
    expect(screen.getByTestId('map-kind-chip-place')).toHaveAttribute('aria-pressed', 'true');
  });

  it('화장실 칩은 장소를 켜도 보통 토글이다 — 장소에 들지 않는다', () => {
    renderChips({ filters: filters(['place']) });
    const chip = screen.getByRole('button', { name: '화장실' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(chip).not.toHaveAttribute('aria-disabled');
    expect(chip).not.toHaveAttribute('aria-describedby');
    expect(within(chip).queryByTestId('map-chip-included')).toBeNull();
  });

  it('장소가 꺼져 있으면 분류 칩은 보통 토글이다(aria-disabled·포함 표시 없음)', () => {
    renderChips({ filters: filters(['event'], ['02010000']) });
    const chip = screen.getByTestId('map-group-chip-02010000');
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip).not.toHaveAttribute('aria-disabled');
    expect(chip).not.toHaveAttribute('aria-describedby');
    expect(within(chip).queryByTestId('map-chip-included')).toBeNull();
  });

  it('포함 상태에서도 칩은 눌린다 — 부모가 죽은 탭 안내를 낸다(disabled가 아니다)', async () => {
    const user = userEvent.setup();
    const { props } = renderChips({ filters: filters(['place']) });
    const chip = screen.getByTestId('map-group-chip-02010000');
    expect(chip).toBeEnabled();
    await user.click(chip);
    expect(props.onToggleGroup).toHaveBeenCalledWith('02010000');
  });
});

/** WCAG 상대 휘도 대비. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

// 소유자 결정 2026-11-30 B안 — 칩 아이콘은 지도 마커와 같은 팔레트 색이다.
describe('칩 아이콘 분류별 색', () => {
  it('kind 칩은 마커 kind 기본색, 분류 칩은 마커 카테고리 색, 교통 돌발은 Map 돌발 마커 색과 같다', () => {
    renderChips();
    const colorOf = (testId: string) =>
      within(screen.getByTestId(testId)).getByTestId('map-chip-icon').dataset.markerColor;
    expect(colorOf('map-kind-chip-place')).toBe(KIND_MARKER.place!.color);
    expect(colorOf('map-kind-chip-event')).toBe(KIND_MARKER.event!.color);
    expect(colorOf('map-kind-chip-notice')).toBe(KIND_MARKER.notice!.color);
    expect(colorOf('map-group-chip-01000000')).toBe(CATEGORY_MARKER['관광명소']!.color);
    expect(colorOf('map-group-chip-02010000')).toBe(CATEGORY_MARKER['음식점']!.color);
    expect(colorOf('map-group-chip-02020000')).toBe(CATEGORY_MARKER['카페']!.color);
    expect(colorOf('map-group-chip-03000000')).toBe(CATEGORY_MARKER['숙박']!.color);
    // 역·공항은 Map이 그 마커에 주는 색(transport_reference_places._RAIL_MARKER_COLOR·krairport.AIRPORT_MARKER_COLOR).
    expect(colorOf('map-group-chip-06030300')).toBe('P-10');
    expect(colorOf('map-group-chip-06050000')).toBe('P-10');
    // 분류 칩 아이콘의 글자색 토큰 클래스(Tailwind가 실제 CSS를 만드는 이름) — 관광지 P-11·음식점 P-01·카페 P-12·숙박·역·공항 P-10.
    for (const [code, cls] of [
      ['01000000', 'text-marker-p-11'],
      ['02010000', 'text-marker-p-01'],
      ['02020000', 'text-marker-p-12'],
      ['03000000', 'text-marker-p-10'],
      ['06030300', 'text-marker-p-10'],
      ['06050000', 'text-marker-p-10'],
    ] as const) {
      expect(
        within(screen.getByTestId(`map-group-chip-${code}`)).getByTestId('map-chip-icon'),
        code,
      ).toHaveClass(cls);
    }
    expect(colorOf('transport-layer-toggle-highway_incident')).toBe('P-13');
    expect(
      within(screen.getByTestId('map-kind-chip-event')).getByTestId('map-chip-icon'),
    ).toHaveClass('text-marker-p-11');
  });

  it('분류 칩 팔레트 키는 CATEGORY_MARKER에서 온다(관광지 P-11·음식점 P-01·카페 P-12·숙박 P-10) — 역·공항·휴게소는 Map 마커 색', () => {
    expect(EXPLORE_CATEGORY_GROUPS.map((g) => [g.label, g.paletteKey, g.color])).toEqual([
      ['관광지', '관광명소', 'P-11'],
      ['음식점', '음식점', 'P-01'],
      ['카페', '카페', 'P-12'],
      ['숙박', '숙박', 'P-10'],
      ['역', null, 'P-10'],
      ['공항', null, 'P-10'],
      ['여객선', null, 'P-10'],
      // Map `krex.REST_AREA_MARKER_COLOR`.
      ['휴게소', null, 'P-06'],
      // Map `tourism_places` 공중화장실.
      ['화장실', null, 'P-09'],
    ]);
    for (const group of EXPLORE_CATEGORY_GROUPS) {
      if (group.paletteKey == null) continue;
      expect(group.color).toBe(CATEGORY_MARKER[group.paletteKey]!.color);
    }
  });

  it('역·공항·여객선 칩 아이콘은 Map이 주는 마커 아이콘(maki rail·airport·ferry)을 앱이 그리는 그림과 같다', () => {
    const iconOf = (label: string) => EXPLORE_CATEGORY_GROUPS.find((g) => g.label === label)!.icon;
    expect(iconOf('역')).toBe(bundledMarkerIcon('rail'));
    // 지하철역 마커(maki rail-metro)도 같은 묶인 그림이다 — maki SVG를 받지 않는다.
    expect(iconOf('역')).toBe(bundledMarkerIcon('rail-metro'));
    expect(iconOf('공항')).toBe(bundledMarkerIcon('airport'));
    expect(iconOf('여객선')).toBe(bundledMarkerIcon('ferry'));
    expect(iconOf('화장실')).toBe(bundledMarkerIcon('toilet'));
    // 고속도로 휴게소 마커(Map maki fast-food → PinVi 전용 키 rest-area)와 '휴게소' 칩은 같은 묶인 그림이다.
    expect(iconOf('휴게소')).toBe(bundledMarkerIcon('rest-area'));
    // 패스트푸드 음식점의 maki fast-food는 묶지 않는다(maki SVG 그대로).
    expect(bundledMarkerIcon('fast-food')).toBeNull();
    expect(iconOf('휴게소')).not.toBeNull();
  });

  it('모든 칩 아이콘 색은 흰 바탕(안 눌림 칩·눌린 칩의 흰 원) 위 비텍스트 대비 3:1 이상이다', () => {
    const chipColors = [
      ...EXPLORE_KIND_FILTERS.map((f) => f.color),
      ...EXPLORE_CATEGORY_GROUPS.map((g) => g.color),
      ...Object.values(TRANSPORT_CHIP_COLOR),
    ];
    for (const color of chipColors) {
      expect(contrast(paletteHex(color), colors.canvas), color).toBeGreaterThanOrEqual(3);
    }
  });

  it('분류 칩 아이콘은 포함 채움(surface-strong) 위에서도 3:1 이상이다', () => {
    for (const group of EXPLORE_CATEGORY_GROUPS) {
      expect(
        contrast(paletteHex(group.color), colors['surface-strong']),
        group.label,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it('눌린 칩은 색이 아니라 채움·aria-pressed로 구분하고, 아이콘은 글자와 같은 흰색이 된다', () => {
    renderChips({ filters: filters(['place']) });
    const pressed = screen.getByTestId('map-kind-chip-place');
    expect(pressed).toHaveAttribute('aria-pressed', 'true');
    expect(pill(pressed)).toHaveClass('bg-ink');
    expect(within(pressed).getByTestId('map-chip-icon')).toHaveClass('text-canvas');
    const idle = screen.getByTestId('map-kind-chip-event');
    expect(pill(idle)).toHaveClass('bg-canvas');
    expect(within(idle).getByTestId('map-chip-icon')).not.toHaveClass('text-canvas');
    // 보이는 알약은 36px이고, 누르는 자리는 48px이다.
    expect(idle).toHaveClass('min-h-12');
    expect(pill(idle)).toHaveClass('min-h-9');
  });
});

describe('EXPLORE_CATEGORY_GROUPS', () => {
  it('prefix = 코드에서 끝의 `00` 쌍을 뗀 값(popup 판정용), 칩 키 = 대표 코드(categories[0])', () => {
    for (const group of EXPLORE_CATEGORY_GROUPS) {
      expect(group.code, group.label).toBe(group.categories[0].code);
      for (const category of group.categories) {
        expect(category.prefix, group.label).toBe(category.code.replace(/(00)+$/, ''));
        expect(category.code).toMatch(/^\d{8}$/);
      }
    }
    expect(EXPLORE_CATEGORY_GROUPS.map((g) => g.categories.map((c) => c.code))).toEqual([
      ['01000000'],
      ['02010000'],
      ['02020000'],
      ['03000000'],
      // 역 = 기차역 + 지하철역. 부모 06030000은 버스 정류장(06030100)·택시 승강장(06030400)까지 끌어와 쓰지 않는다.
      ['06030300', '06030200'],
      ['06050000'],
      ['06060000'],
      // 휴게소 = 고속도로 휴게소(하위 06040101 한국도로공사 포함). 부모 06040000이 아니다.
      ['06040100'],
      ['05060000'],
    ]);
    // 한 코드가 두 칩에 들지 않는다.
    const codes = EXPLORE_CATEGORY_GROUPS.flatMap((g) => g.categories.map((c) => c.code));
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('보낼 수 있는 선택 값은 서버 상한(16) 안이다 — 장소를 끈 kind 2개 + 펼친 분류 코드 10개', () => {
    expect(MAX_EXPLORE_QUERY_SELECTORS).toBe(12);
    expect(MAX_EXPLORE_QUERY_SELECTORS).toBeLessThanOrEqual(16);
    const everything = filters(
      ['event', 'notice'],
      EXPLORE_CATEGORY_GROUPS.map((g) => g.code),
    );
    const query = exploreFilterQuery(everything);
    expect(query.kinds.length + query.categoryGroups.length).toBe(MAX_EXPLORE_QUERY_SELECTORS);
  });
});

describe('상태 → 실효 쿼리(exploreFilterQuery)', () => {
  it('칩 순서로 고정한다(같은 조합 = 같은 캐시 키·쿼리)', () => {
    expect(exploreFilterQuery(filters(['notice', 'place']))).toEqual({
      kinds: ['place', 'notice'],
      categoryGroups: [],
    });
    expect(exploreFilterQuery(filters([], ['03000000', '02010000']))).toEqual({
      kinds: [],
      categoryGroups: ['02010000', '03000000'],
    });
    expect(exploreFilterQuery(ALL_EXPLORE_FILTER)).toEqual({ kinds: [], categoryGroups: [] });
    // 아무것도 고르지 않음은 '전체'와 다른 쿼리다.
    expect(exploreFilterQuery(EMPTY_EXPLORE_FILTER).empty).toBe(true);
    expect(exploreFilterQueryKey(exploreFilterQuery(EMPTY_EXPLORE_FILTER))).toBe('none');
  });

  it('코드 여럿인 칩(역)은 칩 순서 자리에서 코드를 모두 펼쳐 보낸다', () => {
    expect(exploreFilterQuery(filters([], ['06050000', '06030300', '03000000']))).toEqual({
      kinds: [],
      categoryGroups: ['03000000', '06030300', '06030200', '06050000'],
    });
    expect(exploreFilterQuery(filters(['place'], ['06030300']))).toEqual({
      kinds: ['place'],
      categoryGroups: [],
    });
  });

  it('장소가 켜져 있으면 분류를 보내지 않는다(장소가 모든 분류를 포함한다)', () => {
    expect(exploreFilterQuery(filters(['place'], ['02010000']))).toEqual({
      kinds: ['place'],
      categoryGroups: [],
    });
  });

  it('화장실은 장소를 켜도 보낸다 — kind가 모두 켜져 있으면 kind도 함께 보낸다', () => {
    const restroom = ['05060000'] as const;
    expect(exploreFilterQuery(filters(['place'], ['02010000', ...restroom]))).toEqual({
      kinds: ['place'],
      categoryGroups: restroom,
    });
    // kind를 생략하면 서버는 화장실만 고른 것으로 읽는다.
    expect(exploreFilterQuery(filters(['place', 'event', 'notice'], [...restroom]))).toEqual({
      kinds: ['place', 'event', 'notice'],
      categoryGroups: restroom,
    });
  });

  it('kind 3개가 모두 켜지면 쿼리는 기본(= 전체)과 같다 — 칩 상태는 접지 않는다', () => {
    // apps/api/app/services/feature_selection.py `DEFAULT_IN_BOUNDS_KINDS`(2026-12-02 price를 뺐다).
    expect(EXPLORE_KIND_FILTERS.map((f) => f.kind)).toEqual(['place', 'event', 'notice']);
    let state: ExploreFilterState = EMPTY_EXPLORE_FILTER;
    for (const kind of ['place', 'event', 'notice'] as const) {
      state = toggleExploreKind(state, kind);
    }
    // 1차의 "전부 고르면 '전체'로 접는다" 규칙은 없앴다 — 세 칩은 눌린 채 남는다.
    expect([...state.kinds]).toEqual(['place', 'event', 'notice']);
    expect(exploreFilterQueryKey(exploreFilterQuery(state))).toBe(
      exploreFilterQueryKey(exploreFilterQuery(ALL_EXPLORE_FILTER)),
    );
  });

  it('쿼리 키는 kind와 분류를 구분한다', () => {
    expect(exploreFilterQueryKey({ kinds: ['place'], categoryGroups: [] })).toBe('k=place|g=');
    expect(exploreFilterQueryKey({ kinds: [], categoryGroups: ['02010000'] })).toBe(
      'k=|g=02010000',
    );
  });
});

describe('칩 상태 전이(§2.2)', () => {
  it("'전체'에서 칩을 누르면 그 칩만 고르고, 마지막 칩을 끄면 아무것도 고르지 않은 상태다", () => {
    expect(toggleExploreKind(ALL_EXPLORE_FILTER, 'event')).toEqual(filters(['event']));
    const food = toggleExploreGroup(ALL_EXPLORE_FILTER, '02010000');
    expect(food).toEqual(filters([], ['02010000']));
    expect(toggleExploreGroup(food, '02010000')).toEqual(EMPTY_EXPLORE_FILTER);
  });

  it('장소 칩·다른 kind 칩은 K만 토글하고 G는 그대로다', () => {
    const start = filters([], ['02010000']);
    expect(toggleExploreKind(start, 'place')).toEqual(filters(['place'], ['02010000']));
    expect(toggleExploreKind(start, 'event')).toEqual(filters(['event'], ['02010000']));
  });

  it('분류 칩: 장소가 꺼져 있으면 G를 토글하고, 켜져 있으면 같은 상태 객체(죽은 탭)다', () => {
    expect(toggleExploreGroup(filters(['event']), '02020000')).toEqual(
      filters(['event'], ['02020000']),
    );
    expect(toggleExploreGroup(filters([], ['02020000']), '02020000')).toEqual(filters());
    const placeOn = filters(['place'], ['02010000']);
    expect(toggleExploreGroup(placeOn, '02010000')).toBe(placeOn);
    expect(toggleExploreGroup(placeOn, '03000000')).toBe(placeOn);
    expect(toggleExploreGroup(placeOn, '05060000')).toEqual(
      filters(['place'], ['02010000', '05060000']),
    );
  });
});

describe('popup 출처 규칙(explorePointMatchesQuery)', () => {
  it('숲·산으로 찾은 장소는 그 묶음이 골라져 있을 때 맞는다', () => {
    const peak = { featureKind: 'place', category: '01020100', forestGroup: 'trail' };
    const query = {
      ...exploreFilterQuery(filters([], ['02010000'])),
      forestGroups: ['trail' as const],
    };
    expect(explorePointMatchesQuery(peak, query)).toBe(true);
    expect(explorePointMatchesQuery(peak, { ...query, forestGroups: ['park'] })).toBe(false);
    expect(explorePointMatchesQuery({ ...peak, forestGroup: null }, query)).toBe(false);
  });

  const place = (category: string) => ({ featureKind: 'place', category });
  it('kind ∈ K 이거나, 장소이고 category가 실효 분류 prefix로 시작하면 맞다', () => {
    const query = exploreFilterQuery(filters(['event'], ['02010000']));
    expect(explorePointMatchesQuery({ featureKind: 'event', category: '01090000' }, query)).toBe(
      true,
    );
    expect(explorePointMatchesQuery(place('02010100'), query)).toBe(true);
    expect(explorePointMatchesQuery(place('02020000'), query)).toBe(false);
    // 식음 Tier1(02000000)은 음식점 칩에 들지 않는다.
    expect(explorePointMatchesQuery(place('02000000'), query)).toBe(false);
    expect(explorePointMatchesQuery({ featureKind: 'notice', category: '99000000' }, query)).toBe(
      false,
    );
  });

  it("'관광지'는 장소에만 걸린다 — 축제(01090000, kind=event)는 맞지 않는다", () => {
    const query = exploreFilterQuery(filters([], ['01000000']));
    expect(explorePointMatchesQuery(place('01090000'), query)).toBe(true);
    expect(explorePointMatchesQuery({ featureKind: 'event', category: '01090000' }, query)).toBe(
      false,
    );
  });

  it("'역'은 기차역·지하철역(하위 포함)에 맞고 버스 정류장·택시 승강장·공항에는 맞지 않는다", () => {
    const query = exploreFilterQuery(filters([], ['06030300']));
    expect(explorePointMatchesQuery(place('06030300'), query)).toBe(true);
    expect(explorePointMatchesQuery(place('06030200'), query)).toBe(true);
    expect(explorePointMatchesQuery(place('06030100'), query)).toBe(false);
    expect(explorePointMatchesQuery(place('06030400'), query)).toBe(false);
    expect(explorePointMatchesQuery(place('06050000'), query)).toBe(false);
    const airport = exploreFilterQuery(filters([], ['06050000']));
    expect(explorePointMatchesQuery(place('06050000'), airport)).toBe(true);
    expect(explorePointMatchesQuery(place('06030300'), airport)).toBe(false);
  });

  it('화장실은 장소를 켰어도 그 분류를 골랐을 때만 맞는다', () => {
    const toilet = place('05060000');
    expect(explorePointMatchesQuery(toilet, exploreFilterQuery(filters(['place'])))).toBe(false);
    expect(
      explorePointMatchesQuery(toilet, exploreFilterQuery(filters(['place'], ['05060000']))),
    ).toBe(true);
    // '전체'로 바꾸거나, 종류를 모두 켠 채 화장실만 끈 때.
    expect(explorePointMatchesQuery(toilet, exploreFilterQuery(ALL_EXPLORE_FILTER))).toBe(false);
    const kinds = exploreFilterQuery(filters(['place', 'event', 'notice']));
    expect(explorePointMatchesQuery(toilet, kinds)).toBe(false);
    expect(explorePointMatchesQuery(place('02010100'), kinds)).toBe(true);
  });

  it("'전체'(기본 쿼리)는 닫는 근거가 아니다", () => {
    const query = exploreFilterQuery(ALL_EXPLORE_FILTER);
    expect(explorePointMatchesQuery({ featureKind: 'route', category: null }, query)).toBe(true);
    // 아무것도 고르지 않으면 지도에서 고른 장소도 닫는다.
    const none = exploreFilterQuery(EMPTY_EXPLORE_FILTER);
    expect(explorePointMatchesQuery(place('02010100'), none)).toBe(false);
  });
});

describe("'전체' 칩", () => {
  it('전체일 때만 눌려 있고, 누르면 다른 선택을 풀고, 다시 누르면 비운다', async () => {
    const user = userEvent.setup();
    const onSelectAll = vi.fn();
    const onSelectNone = vi.fn();
    const base = {
      onToggleKind: vi.fn(),
      onToggleGroup: vi.fn(),
      onSelectAll,
      onSelectNone,
      transport: null,
    };
    const { rerender } = render(<MapFilterChips filters={ALL_EXPLORE_FILTER} {...base} />);
    const all = screen.getByTestId('map-kind-chip-all');
    expect(all).toHaveAccessibleName('전체');
    expect(all).toHaveAttribute('aria-pressed', 'true');
    rerender(<MapFilterChips filters={filters(['notice'])} {...base} />);
    expect(all).toHaveAttribute('aria-pressed', 'false');
    // 분류만 골라도 '전체'가 아니다.
    rerender(<MapFilterChips filters={filters([], ['02020000'])} {...base} />);
    expect(all).toHaveAttribute('aria-pressed', 'false');
    await user.click(all);
    expect(onSelectAll).toHaveBeenCalledTimes(1);
    expect(onSelectNone).not.toHaveBeenCalled();
    const layers = transport();
    rerender(<MapFilterChips filters={EMPTY_EXPLORE_FILTER} {...base} transport={layers} />);
    expect(all).toHaveAttribute('aria-pressed', 'false');
    await user.click(all);
    expect(layers.toggle).toHaveBeenCalledWith('fuel_station');
    expect(onSelectAll).toHaveBeenCalledTimes(2);
    rerender(<MapFilterChips filters={ALL_EXPLORE_FILTER} {...base} />);
    await user.click(all);
    expect(onSelectNone).toHaveBeenCalledTimes(1);
  });

  it("'전체'에서 교통 칩이나 졸음쉼터를 켜면 장소 선택을 비운다", async () => {
    const user = userEvent.setup();
    const { props, rerender } = renderChips({ transport: transport({ enabled: new Set() }) });
    await user.click(screen.getByTestId('transport-layer-toggle-highway_incident'));
    expect(props.onSelectNone).toHaveBeenCalledTimes(1);
    expect(props.transport!.toggle).toHaveBeenCalledWith('highway_incident');
    // 다른 칩을 고른 상태면 그 선택은 그대로 둔다.
    rerender(<MapFilterChips {...props} filters={filters(['event'])} />);
    await user.click(screen.getByTestId('transport-layer-toggle-highway_incident'));
    expect(props.onSelectNone).toHaveBeenCalledTimes(1);

    const shelters = { active: false, toggle: vi.fn() } as unknown as NonNullable<
      MapFilterChipsProps['shelters']
    >;
    rerender(<MapFilterChips {...props} shelters={shelters} />);
    await user.click(screen.getByTestId('shelter-layer'));
    expect(props.onSelectNone).toHaveBeenCalledTimes(2);
    expect(shelters.toggle).toHaveBeenCalledTimes(1);
  });
});

describe('measureScrollCue', () => {
  function box(left: number, width: number) {
    return { left, right: left + width, width, top: 0, bottom: 44, height: 44, x: left, y: 0 };
  }
  it('잘린 끝과 화면 밖의 눌린 칩을 알려 준다', () => {
    const scroller = document.createElement('div');
    Object.defineProperties(scroller, {
      scrollLeft: { value: 40 },
      clientWidth: { value: 300 },
      scrollWidth: { value: 600 },
    });
    scroller.getBoundingClientRect = () => box(0, 300) as DOMRect;
    const offRight = document.createElement('button');
    offRight.setAttribute('aria-pressed', 'true');
    offRight.getBoundingClientRect = () => box(320, 80) as DOMRect;
    const visible = document.createElement('button');
    visible.setAttribute('aria-pressed', 'true');
    visible.getBoundingClientRect = () => box(100, 80) as DOMRect;
    scroller.append(visible, offRight);
    expect(measureScrollCue(scroller)).toEqual({
      start: true,
      end: true,
      pressedStart: false,
      pressedEnd: true,
    });
    visible.getBoundingClientRect = () => box(-41, 80) as DOMRect;
    expect(measureScrollCue(scroller)).toMatchObject({ pressedStart: true, pressedEnd: true });
    visible.getBoundingClientRect = () => box(-40, 80) as DOMRect;
    offRight.remove();
    expect(measureScrollCue(scroller)).toMatchObject({ pressedStart: false, pressedEnd: false });
  });
});

/** 여행 지도도 체크박스 패널 대신 같은 칩 줄·상태 카드를 쓴다(2026-12-01). */
describe('여행 지도 칩 줄 — 장소 레이어가 없는 지도', () => {
  it('categories=false면 교통 칩만 그린다(거를 마커가 없는 분류 칩은 두지 않는다)', () => {
    renderChips({ categories: false });
    expect(screen.queryByRole('group', { name: '장소 분류' })).toBeNull();
    expect(screen.queryByTestId('map-kind-chip-all')).toBeNull();
    const layers = screen.getByRole('group', { name: '지도 레이어 표시' });
    expect(
      within(layers)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['주유소', '교통 돌발']);
  });
});

describe('MapLayerStatusCard', () => {
  it('켠 레이어가 없거나 기능이 꺼져 있으면 그리지 않는다', () => {
    const off = render(
      <MapLayerStatusCard
        transport={transport({ visible: false })}
        onOpenTransportDetail={vi.fn()}
      />,
    );
    expect(off.container).toBeEmptyDOMElement();
    off.unmount();
    const none = render(
      <MapLayerStatusCard
        transport={transport({ enabled: new Set<TransportLayer>() })}
        onOpenTransportDetail={vi.fn()}
      />,
    );
    expect(none.container).toBeEmptyDOMElement();
  });

  it('켠 레이어 상태를 보이고, 체크박스는 없다 — 맞춤 패널 표시는 여행 지도(fitPanel)만 단다', () => {
    const { rerender } = render(
      <MapLayerStatusCard transport={transport()} onOpenTransportDetail={vi.fn()} />,
    );
    const card = screen.getByTestId('map-layer-status');
    expect(card).toHaveAttribute('data-map-overlay', '');
    expect(card).not.toHaveAttribute('data-map-fit-panel');
    expect(screen.getByTestId('transport-layer-state-fuel_station')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    rerender(
      <MapLayerStatusCard transport={transport()} onOpenTransportDetail={vi.fn()} fitPanel />,
    );
    expect(screen.getByTestId('map-layer-status')).toHaveAttribute('data-map-fit-panel', '');
  });
});

describe('MapChipStatusLine', () => {
  it('죽은 탭 안내는 보이는 오버레이, 장소 토글 알림은 낭독기 전용이다', () => {
    const { rerender } = render(
      <MapChipStatusLine status={{ text: '안내', seq: 1, visible: true }} />,
    );
    const shown = screen.getByTestId('map-chip-status-text');
    expect(shown).toHaveAttribute('data-map-overlay', '');
    expect(shown).not.toHaveClass('sr-only');
    rerender(<MapChipStatusLine status={{ text: '알림', seq: 2, visible: false }} />);
    const spoken = screen.getByTestId('map-chip-status-text');
    expect(spoken).toHaveClass('sr-only');
    expect(spoken).not.toHaveAttribute('data-map-overlay');
    expect(screen.getByRole('status')).toHaveTextContent('알림');
  });
});

describe('칩 줄 넘기기', () => {
  it.each([
    [true, 'auto'],
    [false, 'smooth'],
  ])('동작 줄이기 %s이면 %s로 옮긴다', async (reduce, behavior) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: reduce && query.includes('reduced-motion'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly run: () => void) {}
        observe() {
          this.run();
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const scrollBy = vi.fn();
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollBy');
    Object.defineProperty(Element.prototype, 'scrollBy', { configurable: true, value: scrollBy });
    const widths = [
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900),
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300),
    ];
    try {
      render(
        <MapFilterChips
          filters={filters()}
          onToggleKind={vi.fn()}
          onToggleGroup={vi.fn()}
          onSelectAll={vi.fn()}
          onSelectNone={vi.fn()}
          transport={transport()}
          arrows
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: '다음 분류 보기' }));
      expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ behavior }));
    } finally {
      widths.forEach((spy) => spy.mockRestore());
      if (own) Object.defineProperty(Element.prototype, 'scrollBy', own);
      else delete (Element.prototype as { scrollBy?: unknown }).scrollBy;
      vi.unstubAllGlobals();
    }
  });
});
