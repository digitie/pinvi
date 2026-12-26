import { describe, expect, it } from 'vitest';
import {
  getRecommendedMenuNames,
  getUnmatchedMenuNames,
  RestAreaFoodSchema,
  TransportMarkersInBoundsResponseSchema,
  TransportMarkersNearResponseSchema,
} from './transport';

/** API(`apps/api/app/schemas/transport.py`)가 실제로 내보내는 모양 — pydantic은 UTC를 `Z`로 쓴다. */
const payload = {
  bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
  zoom: 12,
  layers: [
    {
      layer: 'airport',
      status: 'ok',
      reason: null,
      freshness: {
        source_collected_at: null,
        loaded_at: '2026-10-23T00:05:00Z',
        age_seconds: 600,
        max_age_seconds: 691200,
        stale: false,
      },
      fuel_price_freshness: null,
      truncated: false,
      items: [
        {
          layer: 'airport',
          feature_id: 'f_x_place_a1',
          category: '06030100',
          marker_icon: 'airport',
          marker_color: 'P-10',
          coord: { lon: 126.79, lat: 37.55 },
          distance_m: null,
          name: '김포국제공항',
          name_english: 'Gimpo International Airport',
          iata_code: 'GMP',
          icao_code: 'RKSS',
          municipality: null,
          address: { road: null, jibun: null },
        },
      ],
    },
    {
      layer: 'fuel_station',
      status: 'unavailable',
      reason: 'NOT_LOADED',
      freshness: null,
      fuel_price_freshness: null,
      truncated: false,
      items: [],
    },
  ],
};

describe('TransportMarkersInBoundsResponseSchema', () => {
  it('API 응답(UTC Z·null 필드)을 받는다', () => {
    const parsed = TransportMarkersInBoundsResponseSchema.parse(payload);
    expect(parsed.layers[0]?.items[0]?.layer).toBe('airport');
    expect(parsed.layers[1]?.reason).toBe('NOT_LOADED');
  });

  it('모르는 레이어는 거부한다', () => {
    const broken = structuredClone(payload);
    broken.layers[0]!.layer = 'parking';
    expect(TransportMarkersInBoundsResponseSchema.safeParse(broken).success).toBe(false);
  });
});

describe('TransportMarkersNearResponseSchema', () => {
  it('요청한 레이어의 반경만 담는다', () => {
    const parsed = TransportMarkersNearResponseSchema.parse({
      radius_m: { fuel_station: 10000 },
      layers: [{ layer: 'fuel_station', status: 'ok', truncated: false, items: [] }],
    });
    expect(parsed.radius_m.fuel_station).toBe(10000);
    expect(parsed.radius_m.highway_incident).toBeUndefined();
  });
});

describe('RestAreaFoodSchema', () => {
  const food = {
    rest_area_name: '망향휴게소',
    std_rest_code: '000123',
    menu_count: 3,
    menus: [{ name: '우동', tags: ['recommended'] }, { name: '국밥' }, { name: '비빔밥' }],
    source_collected_at: '2026-12-01T00:00:00Z',
  };

  it('추천 순서와 도로공사 태그를 독립적으로 보존한다', () => {
    const parsed = RestAreaFoodSchema.parse({
      ...food,
      recommended_menus: ['비빔밥', '국밥'],
      paired_distance_m: 55,
    });
    expect(parsed.recommended_menus).toEqual(['비빔밥', '국밥']);
    expect(parsed.menus?.[0]?.tags).toEqual(['recommended']);
    expect(parsed.paired_distance_m).toBe(55);
  });

  it('같은 방향의 판매 목록에 있는 이름만 한 번씩 남긴다', () => {
    const parsed = RestAreaFoodSchema.parse({
      ...food,
      recommended_menus: ['반대편 메뉴', '우동', '우동'],
    });
    expect(parsed.recommended_menus).toEqual(['우동']);
    expect(
      RestAreaFoodSchema.parse({ ...food, menus: undefined, recommended_menus: ['우동'] })
        .recommended_menus,
    ).toEqual([]);
  });

  it('화면에서 같은 방향의 판매 메뉴만 추천 순서대로 최대 세 개 사용한다', () => {
    const parsed = RestAreaFoodSchema.parse(food);
    const picks = ['반대편 메뉴', '비빔밥', '비빔밥', '국밥', '우동', '냉면'];
    const current = {
      ...parsed,
      menus: [...(parsed.menus ?? []), { name: '냉면', tags: [] }],
      recommended_menus: picks,
    };
    expect(getRecommendedMenuNames(current)).toEqual(['비빔밥', '국밥', '우동']);
    expect(getRecommendedMenuNames({ ...current, menu_count: 0 })).toEqual([]);
    expect(getRecommendedMenuNames({ ...current, menus: undefined })).toEqual([]);
    expect(getRecommendedMenuNames(parsed)).toEqual([]);
    expect(getRecommendedMenuNames(null)).toEqual([]);
    expect(getRecommendedMenuNames(undefined)).toEqual([]);
  });

  it('명시한 빈 배열은 옛 추천을 지우고 0원 안내는 두 목록에서 제외한다', () => {
    const parsed = RestAreaFoodSchema.parse({
      ...food,
      recommended_menus: ['우동'],
      menu_recommendations: [],
    });
    expect(parsed.recommended_menus).toEqual([]);
    const mixed = RestAreaFoodSchema.parse({
      ...food,
      menus: [...food.menus, { name: '안내', price: 0 }],
      menu_recommendations: [
        { name: '안내', matched: true },
        { name: '쌀도넛', matched: false },
        { name: '우동', matched: true },
      ],
    });
    expect(getRecommendedMenuNames(mixed)).toEqual(['우동']);
    expect(getUnmatchedMenuNames(mixed)).toEqual(['쌀도넛']);
    expect(getUnmatchedMenuNames({ ...mixed, menus: [] })).toEqual([]);
  });

  it('0원 안내만 있으면 원본을 남기고 미확인 추천까지 비운다', () => {
    const raw = {
      ...food,
      menu_count: 1,
      menus: [{ name: '매장 안내', price: 0, tags: [] }],
      menu_recommendations: [
        { name: '군밤', matched: false },
        { name: '매장 안내', matched: true },
      ],
      recommended_menus: ['매장 안내'],
    };
    const direct = { ...RestAreaFoodSchema.parse(food), ...raw };
    expect(getUnmatchedMenuNames(direct)).toEqual([]);
    expect(getRecommendedMenuNames(direct)).toEqual([]);
    const parsed = RestAreaFoodSchema.parse(raw);
    expect(parsed.menus).toEqual(raw.menus);
    expect(parsed.menu_recommendations).toEqual([]);
    expect(parsed.recommended_menus).toEqual([]);
  });

  it('NFC로 안내와 판매명을 대조하고 같은 이름의 판매 행 표기를 보존한다', () => {
    const official = '우동'.normalize('NFD');
    const menus = [
      { name: '매장 안내', price: 0, tags: [] },
      { name: '우동', price: 0, tags: [] },
      { name: official, price: null, tags: [] },
    ];
    const direct = {
      ...RestAreaFoodSchema.parse(food),
      menus,
      menu_recommendations: [
        { name: '매장 안내'.normalize('NFD'), matched: false },
        { name: '우동', matched: false },
        { name: '우동', matched: true },
      ],
    };
    expect(getUnmatchedMenuNames(direct)).toEqual([]);
    expect(getRecommendedMenuNames(direct)).toEqual([official]);
    expect(RestAreaFoodSchema.parse(direct).menu_recommendations).toEqual([
      { name: official, matched: true },
    ]);
    const legacy = RestAreaFoodSchema.parse({
      ...food,
      menus,
      recommended_menus: ['우동', official, '매장 안내'.normalize('NFD')],
    });
    expect(legacy.recommended_menus).toEqual([official]);
  });

  it('한글 조합 방식이 다른 중복 추천은 첫 순서에 한 번만 남긴다', () => {
    const parsed = RestAreaFoodSchema.parse({
      ...food,
      menu_recommendations: [
        { name: '군밤', matched: false },
        { name: '군밤'.normalize('NFD'), matched: false },
        { name: '국밥'.normalize('NFD'), matched: true },
      ],
    });
    expect(parsed.menu_recommendations).toEqual([
      { name: '군밤', matched: false },
      { name: '국밥', matched: true },
    ]);
    expect(getUnmatchedMenuNames(parsed)).toEqual(['군밤']);
    expect(parsed.recommended_menus).toEqual(['국밥']);
  });

  it('기존 응답은 빈 추천 목록으로 읽고 세 개를 넘는 응답은 거부한다', () => {
    expect(RestAreaFoodSchema.parse(food).recommended_menus).toEqual([]);
    expect(
      RestAreaFoodSchema.safeParse({
        ...food,
        recommended_menus: ['우동', '국밥', '비빔밥', '냉면'],
      }).success,
    ).toBe(false);
  });
});
