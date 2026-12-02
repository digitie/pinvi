import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import type { FeatureDetailCard } from '@pinvi/schemas';

const restAreaForPlace = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return { ...actual, transportApi: () => ({ restAreaForPlace }) };
});

import { ApiError } from '@pinvi/api-client';
import { FeatureDetailCardSchema, RestAreaPlaceDetailResponseSchema } from '@pinvi/schemas';
import { FeatureDetailCardBody } from '@/components/map/FeatureDetailCardBody';

const ID = 'feature-detail-card-body';
const SECTION = `${ID}-rest-area`;
/** 2026-12-02 10:00 KST. */
const NOW = Date.parse('2026-12-02T01:00:00Z');

function card(extra: Record<string, unknown> = {}): FeatureDetailCard {
  return FeatureDetailCardSchema.parse({
    kind: 'place',
    feature_id: '0b9f6c1e-0000-4000-8000-00000000a001',
    name: '기흥휴게소',
    coord: { lon: 127.1, lat: 37.2 },
    category: '06040101',
    category_label: '고속도로 휴게소',
    address_line: '경기 용인시 기흥구',
    rest_area_insights_available: true,
    ...extra,
  });
}

const freshness = (stale = false) => ({
  source_collected_at: '2026-12-02T00:30:00Z',
  loaded_at: '2026-12-02T00:40:00Z',
  age_seconds: 1200,
  max_age_seconds: 172800,
  stale,
});

const station = (extra: Record<string, unknown>) => ({
  label: null,
  service_area_name: null,
  direction: null,
  oil_company: 'GS칼텍스',
  gasoline_price: 1689,
  diesel_price: 1579,
  lpg_price: null,
  observed_at: '2026-12-02T00:00:00Z',
  ...extra,
});

function body(extra: Record<string, unknown> = {}) {
  return RestAreaPlaceDetailResponseSchema.parse({
    rest_area_feature_id: 'f_global_p_0123456789abcdef',
    name: '기흥휴게소',
    route_name: '경부선',
    direction: null,
    has_gas_station: true,
    has_lpg_station: false,
    has_ev_charger: true,
    fuel_stations: [
      station({ label: '부산 방향' }),
      station({ label: '서울 방향', oil_company: 'S-OIL', diesel_price: null, lpg_price: 1049 }),
    ],
    freshness: freshness(),
    fuel_price_freshness: freshness(),
    food: {
      rest_area_name: '기흥휴게소',
      std_rest_code: '000123',
      menu_count: 41,
      price_min: 3500,
      price_median: 9000,
      price_max: 15000,
      featured: [{ name: '기흥 우동', price: 7500, tags: ['best'], season: 'all_year' }],
      seasonal: [],
      source_collected_at: '2026-12-01T09:00:00Z',
    },
    ...extra,
  });
}

beforeEach(() => {
  restAreaForPlace.mockReset();
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('휴게소 장소 상세 칸 — 부를지(서버 플래그)', () => {
  it.each([
    ['서버가 꺼짐을 알림', { rest_area_insights_available: false }],
    ['옛 서버(플래그 없음)', { rest_area_insights_available: undefined }],
    ['좌표 없음', { coord: null }],
  ])('%s — 칸도 요청도 없다(기본 카드 그대로)', (_label, extra) => {
    render(<FeatureDetailCardBody card={card(extra)} />);
    expect(screen.getByTestId(`${ID}-address`)).toBeInTheDocument();
    expect(screen.queryByTestId(SECTION)).toBeNull();
    expect(restAreaForPlace).not.toHaveBeenCalled();
  });
});

describe('휴게소 장소 상세 칸 — 방향별 유가·편의시설·먹거리', () => {
  it('장소 이름·좌표로 한 번 부르고, 방향마다 판매 중인 유종만 원/L로 보인다', async () => {
    restAreaForPlace.mockResolvedValue(body());
    render(<FeatureDetailCardBody card={card()} />);
    expect(screen.getByTestId(SECTION)).toHaveAttribute('data-state', 'loading');
    const stations = await screen.findAllByTestId(`${SECTION}-fuel-station`);
    expect(restAreaForPlace).toHaveBeenCalledTimes(1);
    expect(restAreaForPlace.mock.calls[0]![0]).toEqual({
      name: '기흥휴게소',
      lon: 127.1,
      lat: 37.2,
    });

    expect(
      stations.map((s) => within(s).getByTestId(`${SECTION}-fuel-station-title`).textContent),
    ).toEqual(['부산 방향', '서울 방향']);
    const busan = within(stations[0]!).getAllByTestId('transport-fuel-price');
    expect(busan.map((row) => row.getAttribute('data-product'))).toEqual(['B027', 'D047']);
    expect(busan[0]).toHaveTextContent('1,689원/L');
    // 경유 null인 서울 방향은 휘발유·LPG만(판매 안 함 행을 만들지 않는다).
    const seoul = within(stations[1]!).getAllByTestId('transport-fuel-price');
    expect(seoul.map((row) => row.getAttribute('data-product'))).toEqual(['B027', 'K015']);
    expect(seoul[1]).toHaveTextContent('1,049원/L');
    expect(stations[1]).toHaveTextContent('S-OIL');
    // 관측 시각(KST) — 1시간 전이라 "오래됨"은 없다.
    expect(within(stations[0]!).getByTestId(`${SECTION}-fuel-station-observed`)).toHaveTextContent(
      /기준$/,
    );
    expect(screen.queryByTestId('transport-fuel-price-old')).toBeNull();
    expect(screen.queryByTestId(`${SECTION}-fuel-stale`)).toBeNull();

    const amenities = screen.getByTestId(`${SECTION}-amenities`);
    expect(amenities).toHaveTextContent('경부선');
    expect(amenities.querySelector('[data-amenity="lpg"]')).toHaveTextContent('없음');
    expect(amenities.querySelector('[data-amenity="ev"]')).toHaveTextContent('있음');

    const food = screen.getByTestId(`${SECTION}-food`);
    expect(within(food).getByTestId('rest-area-food-featured')).toHaveTextContent('기흥 우동');
    expect(within(food).getByTestId('rest-area-food-price-range')).toHaveTextContent('메뉴 41개');
  });

  it('데이터셋이 stale이면 늦은 갱신 안내, 7일 넘은 관측은 그 유종에 "오래됨"', async () => {
    restAreaForPlace.mockResolvedValue(
      body({
        fuel_stations: [station({ observed_at: '2026-11-20T00:00:00Z' })],
        fuel_price_freshness: freshness(true),
      }),
    );
    render(<FeatureDetailCardBody card={card()} />);
    expect(await screen.findByTestId(`${SECTION}-fuel-stale`)).toHaveTextContent('늦게 갱신');
    expect(screen.getAllByTestId('transport-fuel-price-old')).toHaveLength(2);
    // 라벨이 없는 한 곳은 "주유소".
    expect(screen.getByTestId(`${SECTION}-fuel-station-title`)).toHaveTextContent(/^주유소$/);
  });

  it('라벨 없는 주유소가 여럿이면 "주유소 1"·"주유소 2"', async () => {
    restAreaForPlace.mockResolvedValue(body({ fuel_stations: [station({}), station({})] }));
    render(<FeatureDetailCardBody card={card()} />);
    const titles = await screen.findAllByTestId(`${SECTION}-fuel-station-title`);
    expect(titles.map((t) => t.textContent)).toEqual(['주유소 1', '주유소 2']);
  });

  it.each([
    [true, '이어진 주유소 유가가 아직 없습니다'],
    [false, '이 휴게소에는 주유소가 없습니다'],
  ])('유가가 빈 목록이면 안내 한 줄(has_gas_station=%s)', async (hasGas, text) => {
    restAreaForPlace.mockResolvedValue(
      body({ fuel_stations: [], has_gas_station: hasGas, fuel_price_freshness: freshness(true) }),
    );
    render(<FeatureDetailCardBody card={card()} />);
    expect(await screen.findByTestId(`${SECTION}-fuel-empty`)).toHaveTextContent(text);
    // 빈 목록에는 늦은 갱신 안내·출처를 달지 않는다.
    expect(screen.queryByTestId(`${SECTION}-fuel-stale`)).toBeNull();
    expect(screen.queryByTestId('fuel-data-source')).toBeNull();
  });
});

describe('휴게소 장소 상세 칸 — 실패하면 기본 카드로 강등', () => {
  it('404(이어진 휴게소 없음)는 칸 전체가 없다 — 기본 카드는 그대로', async () => {
    restAreaForPlace.mockRejectedValue(new ApiError('TRANSPORT_FEATURE_NOT_FOUND', 'x', 404));
    render(<FeatureDetailCardBody card={card()} />);
    await waitFor(() => expect(screen.queryByTestId(SECTION)).toBeNull());
    expect(screen.getByTestId(`${ID}-address`)).toBeInTheDocument();
  });

  it('503은 다시 시도(Retry-After 동안 잠김)', async () => {
    restAreaForPlace.mockRejectedValue(
      new ApiError('TRANSPORT_UNAVAILABLE', 'x', 503, undefined, 30),
    );
    render(<FeatureDetailCardBody card={card()} />);
    const error = await screen.findByTestId(`${SECTION}-error`);
    expect(error).toHaveTextContent('휴게소 정보를 잠시 불러올 수 없습니다');
    expect(within(error).getByRole('button')).toBeDisabled();
    expect(screen.getByTestId(`${ID}-address`)).toBeInTheDocument();
  });
});
