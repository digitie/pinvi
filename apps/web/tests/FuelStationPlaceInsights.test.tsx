import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { FeatureDetailCard } from '@pinvi/schemas';

const detail = vi.fn();
const fuelPriceDistribution = vi.fn();
const fuelStationPriceTrend = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    transportApi: () => ({ detail, fuelPriceDistribution, fuelStationPriceTrend }),
  };
});

import { ApiError } from '@pinvi/api-client';
import { FeatureDetailCardSchema, TransportDetailResponseSchema } from '@pinvi/schemas';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';

const ID = 'feature-detail-card-body';
const SECTION = `${ID}-fuel-station`;
const AT = '2026-12-05T09:00:00+09:00';
/** 2026-12-05 10:00 KST. */
const NOW = Date.parse('2026-12-05T01:00:00Z');

/** Map #1639 `transport_ref.kind="fuel_station"` — 주유소 상태 id로 바로 부른다(그 밖의 필드 없음). */
const FUEL_STATION_REF = {
  kind: 'fuel_station',
  natural_key: 'A0017055',
  state_feature_id: 'f_global_p_3c0c2820e96d28d3',
};

/** 검색 결과·PG 장소로 연 주유소 카드 — `feature_id`는 PG UUID라 상태 id와 다르다. */
function card(extra: Record<string, unknown> = {}): FeatureDetailCard {
  return FeatureDetailCardSchema.parse({
    kind: 'place',
    feature_id: '0b9f6c1e-0000-4000-8000-00000000f001',
    name: 'SK 세종대로주유소',
    coord: { lon: 126.97, lat: 37.57 },
    category: '06020000',
    category_label: '주유소',
    address_line: '서울 종로구 세종대로 1',
    fuel_station_insights_available: true,
    transport_ref: FUEL_STATION_REF,
    ...extra,
  });
}

/** `/transport/fuel-stations/{state_feature_id}` 응답 — 교통 레이어 시트와 같은 `TransportDetailResponse`. */
function body(extra: Record<string, unknown> = {}) {
  return TransportDetailResponseSchema.parse({
    item: {
      layer: 'fuel_station',
      feature_id: 'f_global_p_3c0c2820e96d28d3',
      natural_key: 'A0017055',
      category: '06020000',
      marker_icon: 'fuel',
      marker_color: 'P-08',
      coord: { lon: 126.97, lat: 37.57 },
      name: 'SK 세종대로주유소',
      address: { road: '서울 종로구 세종대로 1', jibun: null },
      brand_code: 'SKE',
      brand_name: 'SK에너지',
      phone: '02-000-0000',
      is_self: true,
      source_last_seen_at: AT,
      prices: [
        { product_key: 'gasoline', product_code: 'B027', price: 1700, collected_at: AT },
        { product_key: 'diesel', product_code: 'D047', price: 1550, collected_at: AT },
      ],
    },
    freshness: {
      source_collected_at: AT,
      loaded_at: AT,
      age_seconds: 600,
      max_age_seconds: 172800,
      stale: false,
    },
    fuel_insights_available: false,
    ...extra,
  });
}

beforeEach(() => {
  detail.mockReset();
  fuelPriceDistribution.mockReset();
  fuelStationPriceTrend.mockReset();
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('주유소 장소 상세 칸 — 부를지(서버 플래그)', () => {
  it.each([
    ['서버가 꺼짐을 알림', { fuel_station_insights_available: false }],
    ['옛 서버(플래그 없음)', { fuel_station_insights_available: undefined }],
    ['transport_ref 없음(Map #1639 전)', { transport_ref: null }],
    [
      'transport_ref 없음 + 서버 플래그 true',
      { transport_ref: undefined, fuel_station_insights_available: true },
    ],
    // 다른 kind의 플래그로는 열지 않는다(휴게소 플래그만 true).
    [
      '휴게소 플래그만 true',
      { fuel_station_insights_available: false, rest_area_insights_available: true },
    ],
  ])('%s — 칸도 요청도 없다(기본 카드 그대로)', (_label, extra) => {
    render(<FeatureDetailCardBody card={card(extra)} />);
    expect(screen.getByTestId(`${ID}-address`)).toBeInTheDocument();
    expect(screen.queryByTestId(SECTION)).toBeNull();
    expect(detail).not.toHaveBeenCalled();
  });

  it('모르는 transport_ref 필드 값은 키째 null — 칸도 요청도 없다', () => {
    const parsed = card({ transport_ref: { ...FUEL_STATION_REF, state_feature_id: '../x' } });
    expect(parsed.kind === 'place' && parsed.transport_ref).toBeNull();
    render(<FeatureDetailCardBody card={parsed} />);
    expect(screen.queryByTestId(SECTION)).toBeNull();
    expect(detail).not.toHaveBeenCalled();
  });
});

describe('유가 자료에 오래 없는 주유소', () => {
  it.each([
    [true, 1],
    [false, 0],
    [undefined, 0],
  ])('operation_unconfirmed=%s이면 표시가 %i개다', (operation_unconfirmed, count) => {
    render(
      <FeatureDetailCardBody
        card={card({ operation_unconfirmed, fuel_station_insights_available: false })}
      />,
    );
    expect(screen.queryAllByText('운영 여부 확인 필요')).toHaveLength(count);
    expect(screen.queryAllByText(/^90일 넘게 유가 정보가 없습니다/)).toHaveLength(count);
  });
});

describe('주유소 장소 상세 칸 — 교통 레이어 시트와 같은 유가 본문', () => {
  it('상태 id(PG UUID 아님)로 /fuel-stations/{id}를 한 번 부르고 상표·유종별 가격을 보인다', async () => {
    detail.mockResolvedValue(body());
    render(<FeatureDetailCardBody card={card()} />);
    expect(screen.getByTestId(SECTION)).toHaveAttribute('data-state', 'loading');
    const section = await screen.findByTestId(`${SECTION}-body`);
    expect(detail).toHaveBeenCalledTimes(1);
    expect(detail.mock.calls[0]!.slice(0, 2)).toEqual([
      'fuel_station',
      'f_global_p_3c0c2820e96d28d3',
    ]);
    expect(within(section).getByTestId('fuel-brand')).toHaveTextContent('SK에너지');
    const rows = within(section).getAllByTestId('transport-fuel-price');
    expect(rows.map((row) => row.getAttribute('data-product'))).toEqual(['B027', 'D047']);
    expect(rows[0]).toHaveTextContent('1,700원/L');
    // 시트의 예전 본문(transport 직결 꺼짐) — 가격 비교·추이를 묻지 않는다.
    expect(within(section).getByTestId('transport-price-history-open')).toBeInTheDocument();
    expect(fuelPriceDistribution).not.toHaveBeenCalled();
    expect(fuelStationPriceTrend).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 3, name: '주유소 유가' })).toBeInTheDocument();
  });

  it('상세 응답이 fuel_insights_available=true면 시트처럼 가격 비교·추이를 uni_id로 묻는다', async () => {
    detail.mockResolvedValue(body({ fuel_insights_available: true }));
    // 비교·추이는 이 시험의 대상이 아니다 — 묻는지만 본다(응답은 오지 않는다).
    fuelPriceDistribution.mockReturnValue(new Promise(() => {}));
    fuelStationPriceTrend.mockReturnValue(new Promise(() => {}));
    render(<FeatureDetailCardBody card={card()} />);
    await screen.findByTestId(`${SECTION}-body`);
    await waitFor(() => expect(fuelPriceDistribution).toHaveBeenCalled());
    expect(fuelPriceDistribution.mock.calls[0]![0]).toBe('A0017055');
    expect(screen.queryByTestId('transport-price-history-open')).toBeNull();
  });
});

describe('주유소 장소 상세 칸 — 실패하면 기본 카드로 강등', () => {
  it('404(상태 없음)는 칸 전체가 없다 — 기본 카드는 그대로', async () => {
    detail.mockRejectedValue(new ApiError('TRANSPORT_FEATURE_NOT_FOUND', 'x', 404));
    render(<FeatureDetailCardBody card={card()} />);
    await waitFor(() => expect(screen.queryByTestId(SECTION)).toBeNull());
    expect(screen.getByTestId(`${ID}-address`)).toBeInTheDocument();
  });

  it('503은 다시 시도(Retry-After 동안 잠김)', async () => {
    detail.mockRejectedValue(new ApiError('TRANSPORT_UNAVAILABLE', 'x', 503, undefined, 30));
    render(<FeatureDetailCardBody card={card()} />);
    const error = await screen.findByTestId(`${SECTION}-error`);
    expect(error).toHaveTextContent('주유소 유가를 잠시 불러올 수 없습니다');
    expect(within(error).getByRole('button')).toBeDisabled();
    expect(screen.getByTestId(`${ID}-address`)).toBeInTheDocument();
  });
});
