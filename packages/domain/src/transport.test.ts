import { describe, expect, it } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import type { HighwayIncidentItem, TransportLayer, TransportLayerResult } from '@pinvi/schemas';
import {
  dedupeTransportNearPoints,
  parseTransportMarkerId,
  requestableTransportLayers,
  sortIncidentsByRecency,
  transportFailureReason,
  transportFreshnessAgeSeconds,
  transportFreshnessLabel,
  transportMarkerId,
  transportLayerStatusText,
  transportZoomInText,
  transportNearPointsKey,
  transportRadiusLabel,
  TRANSPORT_LAYER_META,
  TRANSPORT_STATUS_LOADING_TEXT,
  withUnavailableTransportLayers,
  type TransportLayerStatusInput,
} from './transport';

describe('requestableTransportLayers', () => {
  const all = new Set<TransportLayer>(['fuel_station', 'rest_area', 'highway_incident', 'airport']);

  it('줌이 낮으면 최소 줌 이상인 레이어만 요청한다', () => {
    expect(requestableTransportLayers(all, 6)).toEqual([]);
    expect(requestableTransportLayers(all, 8)).toEqual(['highway_incident']);
    expect(requestableTransportLayers(all, 11)).toEqual(['fuel_station', 'highway_incident']);
  });

  it('휴게소·공항은 지도에서 뺐다 — 켜져 있어도 요청하지 않는다', () => {
    expect(TRANSPORT_LAYER_META.map((meta) => meta.layer)).toEqual([
      'fuel_station',
      'highway_incident',
    ]);
    expect(requestableTransportLayers(new Set(['rest_area', 'airport']), 15)).toEqual([]);
  });

  it('반경 문구', () => {
    expect(transportRadiusLabel(10_000)).toBe('여행 장소 10km 이내');
    expect(transportRadiusLabel(2_500)).toBe('여행 장소 2.5km 이내');
  });

  it('켜지 않은 레이어는 요청하지 않는다', () => {
    expect(requestableTransportLayers(new Set(['fuel_station']), 15)).toEqual(['fuel_station']);
    expect(requestableTransportLayers(new Set(), 15)).toEqual([]);
  });
});

describe('transport freshness', () => {
  it('Map age_seconds에 받은 뒤 흐른 시간을 더하고 음수는 0이다', () => {
    expect(transportFreshnessAgeSeconds({ age_seconds: 600 }, 1_000, 61_000)).toBe(660);
    // 기기 시계가 뒤로 가도 Map 나이 아래로 내려가지 않는다.
    expect(transportFreshnessAgeSeconds({ age_seconds: 600 }, 61_000, 1_000)).toBe(600);
    expect(transportFreshnessAgeSeconds({ age_seconds: -5 }, 0, 0)).toBe(0);
  });

  it('문구', () => {
    expect(transportFreshnessLabel(0)).toBe('방금 갱신');
    expect(transportFreshnessLabel(59)).toBe('방금 갱신');
    expect(transportFreshnessLabel(60)).toBe('1분 전 갱신');
    expect(transportFreshnessLabel(3599)).toBe('59분 전 갱신');
    expect(transportFreshnessLabel(3600)).toBe('1시간 전 갱신');
    expect(transportFreshnessLabel(86_400 * 2 + 5)).toBe('2일 전 갱신');
  });
});

describe('transport marker id', () => {
  it('왕복한다', () => {
    const id = transportMarkerId('rest_area', 'f_x_place_1');
    expect(id).toBe('transport:rest_area:f_x_place_1');
    expect(parseTransportMarkerId(id)).toEqual({ layer: 'rest_area', featureId: 'f_x_place_1' });
  });

  it('feature 마커·모르는 레이어는 null이다', () => {
    expect(parseTransportMarkerId('me')).toBeNull();
    expect(parseTransportMarkerId('0b6a0c2e-uuid')).toBeNull();
    expect(parseTransportMarkerId('transport:parking:f1')).toBeNull();
    expect(parseTransportMarkerId('transport:airport:')).toBeNull();
  });
});

describe('sortIncidentsByRecency', () => {
  const incident = (id: string, occurred_at: string | null): HighwayIncidentItem => ({
    layer: 'highway_incident',
    feature_id: id,
    category: '99000000',
    marker_icon: 'roadblock',
    marker_color: 'P-13',
    coord: null,
    title: id,
    occurred_at,
  });

  it('최근 순, 시각 없는 항목은 뒤', () => {
    const sorted = sortIncidentsByRecency([
      incident('a', null),
      incident('b', '2026-10-23T08:00:00+09:00'),
      incident('c', '2026-10-23T09:00:00+09:00'),
      incident('d', null),
    ]);
    expect(sorted.map((i) => i.feature_id)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('반경 조회 기준점', () => {
  it('키는 5자리 반올림 값이라 미세한 차이·배열 identity와 무관하다', () => {
    const a = [{ lon: 127.0000001, lat: 37.5 }];
    const b = [{ lon: 127.0000004, lat: 37.5000002 }];
    expect(transportNearPointsKey(a)).toBe('127.00000,37.50000');
    expect(transportNearPointsKey(a)).toBe(transportNearPointsKey(b));
    expect(transportNearPointsKey([])).toBe('');
  });

  it('같은 자리(5자리)는 처음 것만 남기고 순서를 지킨다', () => {
    expect(
      dedupeTransportNearPoints([
        { lon: 127.1, lat: 37.1 },
        { lon: 126.9, lat: 37.2 },
        { lon: 127.100001, lat: 37.100001 },
      ]),
    ).toEqual([
      { lon: 127.1, lat: 37.1 },
      { lon: 126.9, lat: 37.2 },
    ]);
  });
});

describe('withUnavailableTransportLayers', () => {
  const ok: TransportLayerResult = {
    layer: 'fuel_station',
    status: 'ok',
    truncated: false,
    items: [],
  };

  it('응답에 빠진 요청 레이어를 불러올 수 없음으로 채운다', () => {
    const results = withUnavailableTransportLayers([ok], ['fuel_station', 'highway_incident']);
    expect(results.map((r) => [r.layer, r.status])).toEqual([
      ['fuel_station', 'ok'],
      ['highway_incident', 'unavailable'],
    ]);
  });

  it('요청 실패(빈 결과)는 요청한 레이어 모두 불러올 수 없음', () => {
    expect(withUnavailableTransportLayers([], ['highway_incident'])).toEqual([
      {
        layer: 'highway_incident',
        status: 'unavailable',
        reason: 'UPSTREAM_UNAVAILABLE',
        truncated: false,
        items: [],
      },
    ]);
  });
});

describe('transportLayerStatusText', () => {
  const base: TransportLayerStatusInput = {
    meta: { layer: 'fuel_station', minZoom: 11 },
    layerStatus: { available: true },
    result: undefined,
    nearMode: true,
    zoom: 7,
    loading: true,
    radiusM: { fuel_station: 10_000 },
    receivedAt: 1_000_000,
    nowMs: 1_000_000 + 120_000,
  };
  const result: TransportLayerResult = {
    layer: 'fuel_station',
    status: 'ok',
    truncated: false,
    items: [],
    freshness: {
      source_collected_at: null,
      loaded_at: '2026-11-17T00:00:00Z',
      age_seconds: 60,
      max_age_seconds: 3600,
      stale: false,
    },
  };

  it('반경 모드는 줌 안내 없이 불러오는 중 → 개수·반경·신선도', () => {
    expect(transportLayerStatusText(base)).toBe(TRANSPORT_STATUS_LOADING_TEXT);
    expect(transportLayerStatusText({ ...base, result })).toBe(
      '0곳 · 여행 장소 10km 이내 · 3분 전 갱신',
    );
    expect(transportLayerStatusText({ ...base, result: { ...result, truncated: true } })).toContain(
      '가까운 곳만 표시',
    );
  });

  it('화면 범위 모드는 최소 줌 아래에서 상태 문구를 두지 않고 반경 문구도 없다', () => {
    expect(transportLayerStatusText({ ...base, nearMode: false })).toBeNull();
    // 안내는 칩을 켤 때만 잠깐 띄운다.
    expect(transportZoomInText('fuel_station', 10)).toBe('지도를 확대하면 주유소가 보입니다');
    expect(transportZoomInText('highway_incident', 6)).toBe(
      '지도를 확대하면 교통 돌발이 보입니다',
    );
    expect(transportZoomInText('fuel_station', 11)).toBeNull();
    expect(transportLayerStatusText({ ...base, nearMode: false, zoom: 12, result })).toBe(
      '0곳 · 3분 전 갱신',
    );
  });

  const down = { available: false, reason: 'UPSTREAM_UNAVAILABLE' } as const;

  it('처음 읽은 상태가 불가여도 조회 결과가 먼저다', () => {
    expect(transportLayerStatusText({ ...base, layerStatus: down, result })).toBe(
      '0곳 · 여행 장소 10km 이내 · 3분 전 갱신',
    );
    // 조회 중이거나 축소해서 조회하지 않을 때도 지난 상태를 오류로 보이지 않는다.
    expect(transportLayerStatusText({ ...base, layerStatus: down })).toBe(
      TRANSPORT_STATUS_LOADING_TEXT,
    );
    expect(
      transportLayerStatusText({ ...base, nearMode: false, layerStatus: down }),
    ).toBeNull();
  });

  it('오래된 결과는 오류가 아니라 개수와 함께 알린다', () => {
    expect(
      transportLayerStatusText({
        ...base,
        layerStatus: down,
        result: { ...result, freshness: { ...result.freshness!, stale: true } },
      }),
    ).toBe('0곳 · 여행 장소 10km 이내 · 3분 전 갱신 · 오래된 정보');
  });

  it('조회가 나가지 않는 화면에서만 처음 읽은 상태의 이유를 쓴다', () => {
    expect(transportLayerStatusText({ ...base, loading: false, layerStatus: down })).toBe(
      '서버가 응답하지 않아요.',
    );
    expect(transportLayerStatusText({ ...base, loading: false })).toBeNull();
  });

  it.each([
    ['NOT_LOADED', '정보를 준비하고 있어요. 잠시 후 다시 시도해 주세요.'],
    ['UPSTREAM_UNAVAILABLE', '서버가 응답하지 않아요.'],
    ['STORE_UNAVAILABLE', '저장된 정보를 읽지 못했어요.'],
    ['CONNECTION_LOST', '인터넷 연결을 확인해 주세요.'],
    ['RATE_LIMITED', '요청이 많아요. 잠시 후 다시 시도해 주세요.'],
    [null, '정보를 불러오지 못했어요.'],
  ] as const)('실패 이유 %s를 구체적으로 알린다', (reason, text) => {
    expect(
      transportLayerStatusText({ ...base, result: { ...result, status: 'unavailable', reason } }),
    ).toBe(text);
  });
});

describe('transportFailureReason', () => {
  it('연결 끊김·요청 초과·서버 무응답을 나눈다', () => {
    expect(transportFailureReason(new TypeError('Failed to fetch'))).toBe('CONNECTION_LOST');
    expect(transportFailureReason(new ApiError('RATE_LIMITED', '많아요', 429))).toBe(
      'RATE_LIMITED',
    );
    expect(transportFailureReason(new ApiError('REQUEST_TIMEOUT', '시간 초과', 0))).toBe(
      'UPSTREAM_UNAVAILABLE',
    );
    expect(transportFailureReason(new ApiError('X', '서버', 503))).toBe('UPSTREAM_UNAVAILABLE');
    expect(withUnavailableTransportLayers([], ['fuel_station'], 'CONNECTION_LOST')).toEqual([
      expect.objectContaining({ layer: 'fuel_station', reason: 'CONNECTION_LOST' }),
    ]);
  });
});
