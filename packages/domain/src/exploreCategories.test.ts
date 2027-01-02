import { describe, expect, it } from 'vitest';
import {
  AIRPORT_MIN_ZOOM,
  EXPLORE_CATEGORIES,
  FERRY_MIN_ZOOM,
  STATION_MIN_ZOOM,
  exploreCategoryCodes,
  exploreSelectionAtZoom,
  exploreZoomInText,
  isChosenOnlyCategory,
  isPartOfPlaces,
  isRestAreaCategory,
  visibleRestAreaTarget,
  isStationCategory,
  isUnclusteredCategory,
  isZoomGatedCategory,
} from './exploreCategories';

it('탐색 분류는 선택 순서와 무관하게 역 두 종류와 고속도로 휴게소를 포함한다', () => {
  expect(exploreCategoryCodes(false, () => true)).toEqual([
    '01000000',
    '02010000',
    '02020000',
    '03000000',
    '06030300',
    '06030200',
    '06050000',
    '06060000',
    '06040100',
    '05060000',
  ]);
  const labels = new Set(['휴게소', '역']);
  const selected = ({ label }: { label: string }) => labels.has(label);
  expect(exploreCategoryCodes(true, selected)).toEqual([]);
  expect(exploreCategoryCodes(false, selected)).toEqual(['06030300', '06030200', '06040100']);
});

it('화장실은 장소 전체에 들지 않아 직접 골라야 조회한다', () => {
  expect(exploreCategoryCodes(true, () => true)).toEqual(['05060000']);
  expect(exploreCategoryCodes(true, ({ label }) => label === '관광지')).toEqual([]);
  expect(EXPLORE_CATEGORIES.filter((group) => !isPartOfPlaces(group)).map((g) => g.label)).toEqual([
    '화장실',
  ]);
  expect(['05060000', '05060100', '05070000', '01000000', null].map(isChosenOnlyCategory)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
});

it('기차역과 지하철역만 역이다', () => {
  expect(['06030300', '06030200', '06030201'].map(isStationCategory)).toEqual([true, true, true]);
  expect(['06030100', '06050000', null, undefined].map(isStationCategory)).not.toContain(true);
});

const STATIONS = ['06030300', '06030200'];
const AIRPORT = '06050000';
const FERRY = '06060000';
const REST_AREA = '06040100';
const ALL = { kinds: [], categoryGroups: [] };

describe('exploreSelectionAtZoom', () => {
  it('전체·장소 조회는 기준보다 낮은 확대에서 역·공항·여객선터미널을 뺀다', () => {
    for (const selection of [ALL, { kinds: ['place'], categoryGroups: [] }]) {
      expect(exploreSelectionAtZoom(selection, AIRPORT_MIN_ZOOM - 1)).toMatchObject({
        excludeCategoryGroups: [...STATIONS, AIRPORT, FERRY],
        unclusteredCategoryGroups: [],
      });
      expect(exploreSelectionAtZoom(selection, AIRPORT_MIN_ZOOM)).toMatchObject({
        excludeCategoryGroups: STATIONS,
        unclusteredCategoryGroups: [AIRPORT, FERRY],
      });
      expect(exploreSelectionAtZoom(selection, STATION_MIN_ZOOM)).toMatchObject({
        excludeCategoryGroups: [],
        unclusteredCategoryGroups: [...STATIONS, AIRPORT, FERRY],
      });
    }
  });

  it('역만 골랐는데 낮은 확대이면 조회하지 않는다 — 빈 선택은 서버에서 전체가 된다', () => {
    const stations = { kinds: [], categoryGroups: STATIONS };
    expect(exploreSelectionAtZoom(stations, STATION_MIN_ZOOM - 1)).toBeNull();
    expect(exploreSelectionAtZoom(stations, STATION_MIN_ZOOM)).toMatchObject({
      categoryGroups: STATIONS,
      excludeCategoryGroups: [],
    });
  });

  it('다른 선택과 함께 골랐으면 역만 빼고 조회한다', () => {
    expect(exploreSelectionAtZoom({ kinds: ['event'], categoryGroups: STATIONS }, 8)).toMatchObject(
      { categoryGroups: [], excludeCategoryGroups: [] },
    );
    expect(
      exploreSelectionAtZoom({ kinds: [], categoryGroups: ['02010000', ...STATIONS] }, 8),
    ).toMatchObject({ categoryGroups: ['02010000'], excludeCategoryGroups: [] });
  });

  it('휴게소만 묶이는 조회를 가려낸다', () => {
    const at = (kinds: string[], categoryGroups: string[]) =>
      exploreSelectionAtZoom({ kinds, categoryGroups }, 9)?.restAreaClusters;
    expect(at([], [REST_AREA])).toBe(true);
    // 역은 숨고 공항과 여객선터미널은 하나씩 오므로 묶음에는 휴게소뿐이다.
    expect(at([], [...STATIONS, AIRPORT, FERRY, REST_AREA])).toBe(true);
    expect(at([], ['02010000', REST_AREA])).toBe(false);
    expect(at(['event'], [REST_AREA])).toBe(false);
    expect(at([], [AIRPORT])).toBe(false);
    expect(at([], [])).toBe(false);
  });
});

it('켠 칩이 보이지 않는 확대에서만 그 분류를 안내한다', () => {
  expect(exploreZoomInText('06030300', 12)).toBe('지도를 확대하면 역이 보입니다');
  expect(exploreZoomInText('06030300', 13)).toBeNull();
  expect(exploreZoomInText(AIRPORT, 8)).toBe('지도를 확대하면 공항이 보입니다');
  expect(exploreZoomInText(AIRPORT, 9)).toBeNull();
  expect(exploreZoomInText(FERRY, FERRY_MIN_ZOOM - 1)).toBe('지도를 확대하면 여객선이 보입니다');
  expect(exploreZoomInText(FERRY, FERRY_MIN_ZOOM)).toBeNull();
  expect(exploreZoomInText('06040100', 5)).toBeNull();
});

it('분류 코드로 역·공항과 휴게소를 가려낸다', () => {
  expect(['06030300', '06030201', '06050100'].map(isUnclusteredCategory)).toEqual([
    true,
    true,
    true,
  ]);
  // 여객선터미널은 하나씩 받지만 화면에서는 가까운 것끼리 묶는다.
  expect(isUnclusteredCategory(FERRY)).toBe(false);
  expect([FERRY, AIRPORT, '06040100'].map(isZoomGatedCategory)).toEqual([true, true, false]);
  // 버스 정류장은 역이 아니다.
  expect(['06030100', '06040101', null].map(isUnclusteredCategory)).toEqual([false, false, false]);
  expect(['06040101', '06040200', undefined].map(isRestAreaCategory)).toEqual([true, false, false]);
});

it('휴게소 확대는 범위 안의 가까운 실제 좌표, 확인된 휴게소 묶음 순으로 고른다', () => {
  const bounds = { sw: [126, 36], ne: [128, 38] } as const;
  const points = [
    { lngLat: [127, 37] },
    { lngLat: [127, 37], category: '06020000' },
    { lngLat: [129, 37], category: '06040101' },
  ] as const;
  const cluster = { lngLat: [127, 37], restArea: true } as const;
  expect(visibleRestAreaTarget(points, bounds)).toBeNull();
  expect(visibleRestAreaTarget([...points, cluster], bounds)).toEqual([127, 37]);
  expect(
    visibleRestAreaTarget(
      [
        cluster,
        { lngLat: [126.1, 37.5], category: '06040101' },
        { lngLat: [127.1, 37], category: '06040101' },
      ],
      bounds,
    ),
  ).toEqual([127.1, 37]);
});
