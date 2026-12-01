import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type {
  FuelStationPriceDistributionResponse,
  FuelStationPriceTrendResponse,
  TransportDetailResponse,
} from '@pinvi/schemas';

const detail = vi.fn();
const fuelPriceHistory = vi.fn();
const fuelPriceDistribution = vi.fn();
const fuelStationPriceTrend = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    transportApi: () => ({ detail, fuelPriceHistory, fuelPriceDistribution, fuelStationPriceTrend }),
  };
});

import { ApiError } from '@pinvi/api-client';
import { TransportDetailDialog } from '@/components/map/TransportDetailDialog';

const FRESHNESS = {
  source_collected_at: '2026-12-02T09:00:00+09:00',
  loaded_at: '2026-12-02T09:05:00+09:00',
  age_seconds: 600,
  max_age_seconds: 172800,
  stale: false,
};

const AT = '2026-12-02T09:00:00+09:00';
const FUEL: TransportDetailResponse = {
  item: {
    layer: 'fuel_station',
    feature_id: 'f_fuel',
    natural_key: 'A0000104',
    category: '06020000',
    marker_icon: 'fuel',
    marker_color: 'P-08',
    coord: { lon: 127.0, lat: 37.5 },
    name: '주유소104',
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
  freshness: FRESHNESS,
};

function comparison(scope: string, label: string, extra: Record<string, unknown> = {}) {
  return {
    scope,
    label,
    station_count: 5,
    minimum_price: 1600,
    average_price: 1690,
    maximum_price: 1800,
    price: 1700,
    difference: 10,
    percentile: 60,
    grade: 'C+',
    grade_label: '조금 비싸요',
    sufficient: true,
    ...extra,
  };
}

const DISTRIBUTION: FuelStationPriceDistributionResponse = {
  station_id: 'A0000104',
  station: {
    name: '주유소104',
    brand_code: 'SKE',
    brand_name: 'SK에너지',
    is_electronic: true,
    is_kpetro: null,
  },
  stale: false,
  distribution: {
    product_code: 'B027',
    generated_at: '2026-12-02T01:10:00Z',
    update_pending: false,
    minimum_sample: 3,
    sido_name: '서울',
    sigungu_name: '종로구',
    grade_rule: [],
    sigungu: {
      scope: 'sigungu',
      label: '종로구',
      station_count: 5,
      minimum_price: 1600,
      average_price: 1690,
      maximum_price: 1800,
      sufficient: true,
      bin_width: 20,
      histogram: [
        { start: 1600, end: 1620, count: 1 },
        { start: 1680, end: 1700, count: 2 },
        { start: 1700, end: 1720, count: 1 },
        { start: 1780, end: 1800, count: 1 },
      ],
      quantiles: [],
    },
    sido: null,
    nationwide: null,
    station: {
      price: 1700,
      sells_product: true,
      products: ['B027', 'D047'],
      comparisons: [
        comparison('sigungu', '종로구'),
        comparison('sido', '서울', {
          grade: 'B+',
          grade_label: '조금 싸요',
          difference: -64.29,
          average_price: 1764.29,
        }),
        comparison('nationwide', '전국', {
          station_count: 10,
          grade: 'B',
          grade_label: '평범해요',
          difference: -11,
          average_price: 1711,
        }),
      ],
      product_grades: [
        { ...comparison('sigungu', '종로구'), product_code: 'B027' },
        {
          ...comparison('sigungu', '종로구', { grade: 'B+', grade_label: '조금 싸요' }),
          product_code: 'D047',
        },
      ],
    },
  },
};

const TREND: FuelStationPriceTrendResponse = {
  station_id: 'A0000104',
  stale: false,
  truncated: false,
  items: [
    { product_code: 'B027', observed_at: '2026-12-01T00:00:00Z', price: 1700 },
    { product_code: 'D047', observed_at: '2026-12-01T00:00:00Z', price: 1550 },
    { product_code: 'B027', observed_at: '2026-11-30T00:00:00Z', price: null },
    { product_code: 'B027', observed_at: '2026-11-20T00:00:00Z', price: 1650 },
  ],
};

function open() {
  render(
    <TransportDetailDialog
      target={{ layer: 'fuel_station', featureId: 'f_fuel', title: '주유소' }}
      onClose={vi.fn()}
    />,
  );
}

beforeEach(() => {
  detail.mockReset().mockResolvedValue(FUEL);
  fuelPriceHistory.mockReset();
  fuelPriceDistribution.mockReset().mockResolvedValue(DISTRIBUTION);
  fuelStationPriceTrend.mockReset().mockResolvedValue(TREND);
});

describe('주유소 상세 가격 비교(ADR-086)', () => {
  it('전산보고 배지·유종별 등급 배지·링 넷·분포 버튼·30일 그래프를 보이고 예전 목록은 없다', async () => {
    open();
    const rings = await screen.findByTestId('fuel-grade-rings');
    expect(fuelPriceDistribution).toHaveBeenCalledWith('A0000104', {}, expect.anything());
    expect(fuelStationPriceTrend).toHaveBeenCalledWith('A0000104', expect.anything());

    // 품질인증은 null(미확인)이라 그리지 않는다 — "아님"이라고 단정하지 않는다.
    const certs = screen.getAllByTestId('fuel-cert-badge');
    expect(certs.map((c) => c.getAttribute('data-cert'))).toEqual(['electronic']);
    expect(certs[0]).toHaveTextContent('전산보고');

    const badges = screen.getAllByTestId('fuel-product-grade');
    expect(badges.map((b) => b.getAttribute('data-product'))).toEqual(['B027', 'D047']);
    expect(badges[0]).toHaveTextContent('C+ 조금 비싸요');
    expect(badges[1]).toHaveTextContent('B+ 조금 싸요');
    expect(badges[1]).toHaveAttribute('data-tone', 'fair');

    expect(within(rings).getByTestId('fuel-grade-ring-price')).toHaveTextContent(
      '이 주유소 휘발유 1,700원',
    );
    const scoped = within(rings).getAllByTestId('fuel-grade-ring');
    expect(scoped.map((r) => r.getAttribute('data-scope'))).toEqual([
      'sigungu',
      'sido',
      'nationwide',
    ]);
    // 링 모양은 aria-hidden — 같은 내용을 문장으로 둔다.
    expect(scoped[2]).toHaveTextContent(
      '전국 10곳 중 B 평범해요. 평균 1,711원 대비 -11원, 낮은 가격부터 60%.',
    );
    expect(scoped[1]).toHaveTextContent('평균 -64원');
    expect(screen.getByTestId('fuel-distribution-open')).toHaveTextContent('종로구 가격 분포');

    const chart = await screen.findByTestId('fuel-trend-chart');
    expect(chart).toHaveAttribute('role', 'img');
    // 가격 null인 관측은 빼고 고른 유종(휘발유)만.
    expect(chart.getAttribute('aria-label')).toContain('휘발유 최근 30일 2건 관측');
    expect(screen.getByTestId('fuel-trend-summary')).toHaveTextContent('최저 1,650원');
    expect(within(screen.getByTestId('fuel-trend-table')).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByTestId('transport-price-history-open')).toBeNull();
    expect(fuelPriceHistory).not.toHaveBeenCalled();
  });

  it('가격 분포 대화상자는 이 주유소 구간을 표시하고 같은 내용의 요약·표를 준다', async () => {
    open();
    fireEvent.click(await screen.findByTestId('fuel-distribution-open'));
    const dialog = await screen.findByTestId('fuel-distribution-dialog');
    expect(within(dialog).getByTestId('fuel-distribution-dialog-title')).toHaveTextContent(
      '종로구 휘발유 가격 분포',
    );
    expect(dialog).toHaveTextContent('최저 1,600원 · 평균 1,690원 · 최고 1,800원');
    expect(within(dialog).getByTestId('fuel-distribution-summary')).toHaveTextContent(
      '종로구 5곳의 휘발유 가격은 최저 1,600원, 평균 1,690원, 최고 1,800원입니다. 가장 많은 구간은 1,680원 ~ 1,700원로 2곳입니다. 이 주유소는 1,700원입니다.',
    );
    const histogram = within(dialog).getByTestId('fuel-distribution-histogram');
    expect(histogram.querySelectorAll('rect[data-station="true"]')).toHaveLength(1);
    const rows = within(within(dialog).getByTestId('fuel-distribution-table')).getAllByRole('row');
    expect(rows[3]).toHaveTextContent('1,700원 ~ 1,720원 미만· 이 주유소1곳');
    expect(rows[4]).toHaveTextContent('1,780원 ~ 1,800원 이하');
  });

  it('표본이 모자라면 분포 그래프 대신 안내', async () => {
    const insufficient = structuredClone(DISTRIBUTION);
    insufficient.distribution.sigungu = {
      ...insufficient.distribution.sigungu!,
      station_count: 2,
      sufficient: false,
    };
    fuelPriceDistribution.mockResolvedValue(insufficient);
    open();
    fireEvent.click(await screen.findByTestId('fuel-distribution-open'));
    expect(await screen.findByTestId('fuel-distribution-insufficient')).toHaveTextContent(
      '주유소가 2곳뿐이라 분포 그래프를 그리지 않습니다(최소 3곳).',
    );
    expect(screen.queryByTestId('fuel-distribution-histogram')).toBeNull();
  });

  it('비교 유종을 바꾸면 그 유종으로 다시 묻고 그래프도 그 유종을 그린다', async () => {
    open();
    await screen.findByTestId('fuel-grade-rings');
    fireEvent.change(screen.getByTestId('fuel-comparison-product'), { target: { value: 'D047' } });
    await waitFor(() =>
      expect(fuelPriceDistribution).toHaveBeenLastCalledWith(
        'A0000104',
        { productCode: 'D047' },
        expect.anything(),
      ),
    );
    expect(screen.getByTestId('fuel-trend-chart').getAttribute('aria-label')).toContain(
      '경유 최근 30일 1건 관측',
    );
    // 다시 묻는 동안에도 유종 배지는 남는다.
    expect(screen.getAllByTestId('fuel-product-grade')).toHaveLength(2);
    expect(fuelStationPriceTrend).toHaveBeenCalledTimes(1);
  });

  it('기능이 꺼져 있으면(404 TRANSPORT_EXPORT_DISABLED) 예전 시트 그대로다', async () => {
    const off = new ApiError('TRANSPORT_EXPORT_DISABLED', '꺼짐', 404);
    fuelPriceDistribution.mockRejectedValue(off);
    fuelStationPriceTrend.mockRejectedValue(off);
    open();
    expect(await screen.findByTestId('transport-price-history-open')).toHaveTextContent(
      '가격 추이 보기',
    );
    expect(screen.getByTestId('transport-fuel-prices')).toBeInTheDocument();
    expect(screen.queryByTestId('fuel-grade-rings')).toBeNull();
    expect(screen.queryByTestId('fuel-trend-section')).toBeNull();
    expect(screen.queryByTestId('fuel-cert-badges')).toBeNull();
    expect(screen.queryByTestId('fuel-product-grade')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('uni_id가 없는 옛 응답은 묻지 않고 예전 시트다', async () => {
    const item = { ...FUEL.item, natural_key: null } as TransportDetailResponse['item'];
    detail.mockResolvedValue({ ...FUEL, item });
    open();
    expect(await screen.findByTestId('transport-price-history-open')).toBeInTheDocument();
    expect(fuelPriceDistribution).not.toHaveBeenCalled();
    expect(fuelStationPriceTrend).not.toHaveBeenCalled();
  });

  it('비교를 제공하지 않는 주유소는 조용한 안내, 30일 그래프는 그대로', async () => {
    fuelPriceDistribution.mockRejectedValue(
      new ApiError('FUEL_STATION_COMPARISON_UNAVAILABLE', 'x', 404, {
        reason: 'station_not_priced',
      }),
    );
    open();
    const note = await screen.findByTestId('fuel-comparison-unavailable');
    expect(note).toHaveTextContent('이 주유소는 지역 가격 비교를 제공하지 않습니다.');
    expect(note).toHaveAttribute('data-reason', 'station_not_priced');
    expect(await screen.findByTestId('fuel-trend-chart')).toBeInTheDocument();
    expect(screen.queryByTestId('transport-price-history-open')).toBeNull();
  });

  it('일시 장애는 Retry-After 동안 다시 시도를 잠그고, 다시 시도하면 다시 묻는다', async () => {
    fuelPriceDistribution.mockRejectedValueOnce(
      new ApiError('TRANSPORT_EXPORT_UNAVAILABLE', 'x', 503, { reason: 'query_timeout' }, 5),
    );
    fuelStationPriceTrend.mockRejectedValueOnce(
      new ApiError('TRANSPORT_EXPORT_UNAVAILABLE', 'x', 503, { reason: 'no_history' }),
    );
    open();
    const alert = await screen.findByTestId('fuel-comparison-error');
    expect(alert).toHaveTextContent('주변 대비 가격을 잠시 불러올 수 없습니다.');
    expect(within(alert).getByRole('button')).toBeDisabled();
    expect(within(alert).getByRole('button')).toHaveTextContent('다시 시도 (5초 후)');

    const trendAlert = await screen.findByTestId('fuel-trend-error');
    const retry = within(trendAlert).getByRole('button', { name: '다시 시도' });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    expect(await screen.findByTestId('fuel-trend-chart')).toBeInTheDocument();
    expect(fuelStationPriceTrend).toHaveBeenCalledTimes(2);
  });

  it('이 주유소가 고른 유종을 팔지 않으면 링 대신 안내', async () => {
    const unsold = structuredClone(DISTRIBUTION);
    unsold.distribution.station = {
      ...unsold.distribution.station!,
      price: null,
      sells_product: false,
      comparisons: [],
    };
    fuelPriceDistribution.mockResolvedValue(unsold);
    open();
    expect(await screen.findByTestId('fuel-comparison-not-priced')).toHaveTextContent(
      '이번 통계에 이 주유소의 휘발유 가격이 없어 비교하지 않습니다.',
    );
    expect(screen.queryByTestId('fuel-distribution-open')).toBeNull();
  });
});
