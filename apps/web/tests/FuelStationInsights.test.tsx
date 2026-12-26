import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type {
  FuelStationPriceDistributionResponse,
  FuelStationPriceTrendResponse,
  TransportDetailResponse,
} from '@pinvi/schemas';

// 실제 렌더러는 브라우저에서 확인한다. 여기서는 공용 차트에 넘기는 옵션과 툴팁을 검사한다.
vi.mock('@kor-travel/ui/echarts-line-chart', async (original) => {
  const originalChart = await original<typeof import('@kor-travel/ui/echarts-line-chart')>();
  return {
    ...originalChart,
    EChartsLineChart: ({
      chartOptions,
    }: {
      chartOptions: {
        xAxis: { min: number; max: number };
        series: { id: string; data: [number, number][] }[];
        tooltip: { formatter: (arg: unknown) => string };
      };
    }) => (
      <div data-testid="price-plot" data-span={chartOptions.xAxis.max - chartOptions.xAxis.min}>
        {chartOptions.series.map(({ id, data }) => (
          <span key={id} data-product={id}>
            {chartOptions.tooltip.formatter({ seriesId: id, value: data[0] })}
          </span>
        ))}
      </div>
    ),
  };
});
const detail = vi.fn();
const fuelPriceHistory = vi.fn();
const fuelPriceDistribution = vi.fn();
const fuelStationPriceTrend = vi.fn();
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@pinvi/api-client')>();
  return {
    ...actual,
    transportApi: () => ({
      detail,
      fuelPriceHistory,
      fuelPriceDistribution,
      fuelStationPriceTrend,
    }),
  };
});

import { ApiError } from '@pinvi/api-client';
import FuelPriceChart from '@/components/map/FuelPriceChart';
import { FuelPriceTrendChart } from '@/components/map/FuelPriceTrendChart';
import { TransportDetailDialog } from '@/components/map/TransportDetailDialog';
import { fuelLineValues, trendPoints } from '@/lib/fuelPriceTrend';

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
  fuel_insights_available: true,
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
          ...comparison('sigungu', '종로구', {
            price: 1550,
            grade: 'B+',
            grade_label: '조금 싸요',
          }),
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
  it('전산보고 배지·유종별 등급 배지·링 셋·분포 버튼·30일 그래프를 보이고 예전 목록은 없다', async () => {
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
    // 보이는 글자는 aria-hidden, 화면 읽기는 문장 하나만 — 같은 내용을 두 번 읽지 않는다.
    const label = within(badges[0]!).getByTestId('fuel-product-grade-label');
    expect(label).toHaveTextContent(/^C\+ 조금 비싸요$/);
    expect(label).toHaveAttribute('aria-hidden', 'true');
    expect(badges[0]!.querySelectorAll(':not([aria-hidden="true"])')).toHaveLength(1);
    expect(badges[0]!.querySelector('.sr-only')).toHaveTextContent(
      '휘발유 종로구 5곳 중 C+ 조금 비싸요, 평균 1,690원 대비 +10원',
    );
    expect(badges[1]).toHaveTextContent('B+ 조금 싸요');
    expect(badges[1]).toHaveAttribute('data-tone', 'fair');

    expect(screen.getByTestId('fuel-selected-price')).toHaveTextContent('휘발유 1,700원/L (C+)');
    expect(within(rings).getAllByRole('listitem')).toHaveLength(3);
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
    // 가격이 없는 관측은 빼고 모든 유종을 그린다.
    expect(chart.getAttribute('aria-label')).toContain('휘발유 최근 30일 2건 관측');
    expect(screen.getByTestId('fuel-trend-summary')).toHaveTextContent('최저 1,650원');
    expect(within(screen.getByTestId('fuel-trend-table')).getAllByRole('row')).toHaveLength(4);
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
    await waitFor(() =>
      expect(screen.getByTestId('fuel-comparison')).not.toHaveAttribute('aria-busy'),
    );
    expect(fuelStationPriceTrend).toHaveBeenCalledTimes(1);
  });

  it('기능이 꺼진 배포(fuel_insights_available=false)는 첫 화면부터 예전 시트이고 묻지 않는다', async () => {
    detail.mockResolvedValue({ ...FUEL, fuel_insights_available: false });
    open();
    const prices = await screen.findByTestId('transport-fuel-prices');
    // 상세가 그려진 바로 그 화면 — 새 시트의 불러오는 중 문구·구역이 한 번도 나오지 않는다.
    expect(screen.getByTestId('transport-price-history-open')).toBeInTheDocument();
    expect(screen.queryByText('주변 대비 가격 확인 중…')).toBeNull();
    expect(screen.queryByTestId('fuel-trend-section')).toBeNull();
    expect(within(prices).queryByTestId('fuel-product-grade')).toBeNull();
    expect(fuelPriceDistribution).not.toHaveBeenCalled();
    expect(fuelStationPriceTrend).not.toHaveBeenCalled();
  });

  it('플래그가 켜졌는데 404 TRANSPORT_EXPORT_DISABLED면(설정이 바뀐 직후) 예전 시트로 돌아간다', async () => {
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
    // 버튼이 사라지므로 초점은 구역 제목으로.
    expect(screen.getByRole('heading', { name: '최근 30일 유가' })).toHaveFocus();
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

describe('주유소 상세 가격 비교 — 리뷰 반영', () => {
  it('유종을 바꾸는 동안 이전 링을 aria-busy로 남긴다', async () => {
    let resolve: (value: FuelStationPriceDistributionResponse) => void = () => {};
    open();
    await screen.findByTestId('fuel-grade-rings');
    fuelPriceDistribution.mockImplementationOnce(
      () => new Promise<FuelStationPriceDistributionResponse>((r) => (resolve = r)),
    );
    fireEvent.change(screen.getByTestId('fuel-comparison-product'), { target: { value: 'D047' } });
    const busy = await screen.findByTestId('fuel-comparison');
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('fuel-grade-rings')).toBeInTheDocument();
    expect(screen.queryByTestId('fuel-comparison-loading')).toBeNull();
    expect(screen.getByTestId('fuel-comparison-basis')).toHaveTextContent(
      '휘발유 등급 기준 1,700원/L',
    );
    const newer = structuredClone(DISTRIBUTION);
    newer.distribution.product_code = 'D047';
    newer.distribution.station!.product_grades[1]!.price = 1700;
    resolve(newer);
    await waitFor(() =>
      expect(screen.getByTestId('fuel-comparison')).not.toHaveAttribute('aria-busy'),
    );
    expect(screen.getByTestId('fuel-grade-rings')).toHaveAttribute('aria-label', '경유 가격 비교');
    expect(screen.getByTestId('fuel-selected-price')).toHaveTextContent(/^경유 1,550원\/L$/);
    expect(screen.getAllByTestId('fuel-product-grade')).toHaveLength(1);
    expect(screen.getByTestId('fuel-comparison-basis')).toHaveTextContent(
      /경유 등급 기준 1,700원\/L.*10:10/,
    );
  });

  it('평균과 같으면 "평균 평균과 같음"으로 겹쳐 쓰지 않는다', async () => {
    const same = structuredClone(DISTRIBUTION);
    same.distribution.station!.comparisons[0] = comparison('sigungu', '종로구', {
      difference: 0.3,
    });
    fuelPriceDistribution.mockResolvedValue(same);
    open();
    const ring = (await screen.findAllByTestId('fuel-grade-ring'))[0]!;
    expect(ring).toHaveTextContent('평균과 같음');
    expect(ring.textContent).not.toContain('평균 평균');
    expect(ring).toHaveTextContent('평균 1,690원과 같음');
  });

  it('싼 등급·품질인증 배지는 AA를 넘는 채운 초록(bg-success-text + text-on-primary)', async () => {
    const cheap = structuredClone(DISTRIBUTION);
    cheap.station.is_kpetro = true;
    cheap.distribution.station!.product_grades[0] = {
      ...cheap.distribution.station!.product_grades[0]!,
      grade: 'A',
      grade_label: '싸요',
    };
    fuelPriceDistribution.mockResolvedValue(cheap);
    open();
    const badge = (await screen.findAllByTestId('fuel-product-grade'))[0]!;
    expect(badge).toHaveAttribute('data-tone', 'cheap');
    expect(badge).toHaveClass('fuel-product-grade');
    const kpetro = screen
      .getAllByTestId('fuel-cert-badge')
      .find((b) => b.getAttribute('data-cert') === 'kpetro')!;
    expect(kpetro.className).toContain('bg-success-text');
    expect(kpetro.className).not.toContain('bg-success-bg');
  });

  it('긴 시군구 이름은 잘리지 않게 두 줄까지 감싸고 title로 전체를 준다', async () => {
    const long = structuredClone(DISTRIBUTION);
    long.distribution.station!.comparisons[0] = comparison('sigungu', '창원시 마산합포구');
    fuelPriceDistribution.mockResolvedValue(long);
    open();
    const scope = (await screen.findAllByTestId('fuel-grade-ring-scope'))[0]!;
    expect(scope).toHaveTextContent('창원시 마산합포구');
    expect(scope).toHaveAttribute('title', '창원시 마산합포구');
    expect(scope.className).toContain('line-clamp-2');
    expect(scope.className).not.toContain('truncate');
  });

  it('분포 대화상자는 통계 시각·반영 대기와 미판매 안내를 보인다', async () => {
    const pending = structuredClone(DISTRIBUTION);
    pending.distribution.update_pending = true;
    pending.distribution.station!.sells_product = false;
    fuelPriceDistribution.mockResolvedValue(pending);
    open();
    fireEvent.click(await screen.findByTestId('fuel-distribution-open'));
    const dialog = await screen.findByTestId('fuel-distribution-dialog');
    expect(within(dialog).getByTestId('fuel-distribution-stamp')).toHaveTextContent(
      /12월 2일 .*기준 통계 · 최신 수집 반영 대기/,
    );
    expect(within(dialog).getByTestId('fuel-distribution-not-sold')).toHaveTextContent(
      '이 주유소는 휘발유를 팔지 않거나 이번 통계에 가격이 없습니다.',
    );
    const bars = within(dialog).getByTestId('fuel-distribution-histogram').querySelectorAll('rect');
    expect(
      [...bars].every((bar) => /fill-(muted|primary)/.test(bar.getAttribute('class') ?? '')),
    ).toBe(true);
  });

  it.each([
    ['2026-12-02T00:00:00Z', 0],
    ['2026-12-20T00:05:00Z', 300000],
  ] as const)('30일 창과 캐시 경계의 첫 관측을 포함한다 (%s)', async (end, extra) => {
    render(
      <FuelPriceTrendChart
        items={TREND.items}
        productCode="B027"
        truncated={false}
        stale={false}
        windowEndMs={Date.parse(end)}
      />,
    );
    const chart = await screen.findByTestId('price-plot');
    expect(chart).toHaveAttribute('data-span', String(30 * 86400000 + extra));
    expect(chart).toHaveTextContent('KST</strong> · 원/L');
    expect(chart).toHaveTextContent('1,550');
    expect(chart).toHaveTextContent('휘발유');
    const keyboard = screen.getByRole('button', { name: /날짜 선택/ });
    fireEvent.keyDown(keyboard, { key: 'End' });
    expect(within(screen.getByTestId('fuel-trend')).getByRole('status')).toHaveTextContent('KST');
    fireEvent.click(screen.getByRole('button', { name: /날짜 선택 해제/ }));
    expect(within(screen.getByTestId('fuel-trend')).queryByRole('status')).toBeNull();
  });
});

describe('유가 차트 키보드 시점 이동', () => {
  const day = 86_400_000;
  const chart = (days: number[]) => (
    <FuelPriceChart
      label="시험 유가"
      window={{ from_at: 0, to_at: 3 * day }}
      series={
        days.length
          ? [
              { product: 'B027', points: days.map((at) => ({ at: at * day, price: 1600 + at })) },
              { product: 'D047', points: [{ at: 0, price: 1500 }] },
            ]
          : []
      }
    />
  );

  it('겹친 시각은 한 번만 방문하고 양 끝에서 멈추며 선택 해제 후에도 초점을 유지한다', () => {
    render(chart([2, 0, 1]));
    const button = screen.getByRole('button', { name: '시험 유가 날짜 선택' });
    button.focus();
    const press = (key: string) => fireEvent.keyDown(button, { key });
    press('ArrowLeft');
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-02');
    press('Home');
    press('ArrowLeft');
    expect(screen.getByRole('status')).toHaveTextContent('1,600원/L');
    expect(screen.getByRole('status')).toHaveTextContent('1,500원/L');
    press('ArrowRight');
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-02');
    press('End');
    press('ArrowRight');
    press('Escape');
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-03');
    expect(button).toHaveAccessibleName('시험 유가 날짜 선택 해제');
    fireEvent.click(button);
    expect(button).toHaveFocus();
    expect(screen.queryByRole('status')).toBeNull();
    press('ArrowRight');
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-03');
  });

  it('고른 시점이 목록에서 빠지면 다른 날짜로 옮기지 않고 선택을 푼다', () => {
    const { rerender } = render(chart([0, 1, 2]));
    const button = screen.getByRole('button', { name: '시험 유가 날짜 선택' });
    fireEvent.keyDown(button, { key: 'End' });
    rerender(chart([0, 1]));
    expect(screen.queryByRole('status')).toBeNull();
    expect(button).toHaveAccessibleName('시험 유가 날짜 선택');
    fireEvent.keyDown(button, { key: 'End' });
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-02');
    fireEvent.keyDown(button, { key: 'ArrowLeft' });
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-01');
    rerender(chart([]));
    fireEvent.keyDown(button, { key: 'End' });
    expect(screen.queryByRole('status')).toBeNull();
    rerender(chart([0]));
    fireEvent.keyDown(button, { key: 'ArrowRight' });
    expect(screen.getByRole('status')).toHaveTextContent('1970-01-01');
  });
});

describe('30일 그래프 선 끊기(transport fuelLineValues 규칙)', () => {
  it('관측 없는 한국 날짜(11-30)가 끼면 선을 끊는다 — 48시간 미만이어도', () => {
    const points = trendPoints(
      [
        { product_code: 'B027', observed_at: '2026-11-29T09:00:00+09:00', price: 1700 },
        { product_code: 'B027', observed_at: '2026-12-01T08:00:00+09:00', price: 1690 },
      ],
      'B027',
    );
    expect(points[1]!.at - points[0]!.at).toBeLessThan(48 * 3_600_000);
    expect(fuelLineValues(points).map(([, price]) => price)).toEqual([1700, null, 1690]);
  });

  it('이웃한 한국 날짜는 이어 그린다 — 시간 차가 커도', () => {
    const points = trendPoints(
      [
        { product_code: 'B027', observed_at: '2026-11-29T00:10:00+09:00', price: 1700 },
        { product_code: 'B027', observed_at: '2026-11-30T23:50:00+09:00', price: 1690 },
      ],
      'B027',
    );
    expect(fuelLineValues(points).map(([, price]) => price)).toEqual([1700, 1690]);
  });
});

it('공개 키가 있어도 가격 등급과 모든 유종의 추이를 바로 보이고 Fuel은 링크로 연다', async () => {
  const original = window.location;
  vi.stubGlobal('location', { ...original, origin: 'https://pinvi.example.com' });
  try {
    fuelPriceDistribution.mockResolvedValue({ ...DISTRIBUTION, public_station_key: '104' });
    open();
    const link = await screen.findByRole('link', { name: 'Fuel에서 열기' });
    expect(link).toHaveAttribute(
      'href',
      'https://fuel.example.com/?latitude=37.5&longitude=127&product=B027&station=104',
    );
    expect(document.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '길찾기' }));
    expect(screen.getByRole('link', { name: '카카오맵' })).toHaveAttribute(
      'href',
      expect.stringContaining('37.5,127'),
    );
    expect(screen.getByRole('button', { name: '주소 복사' })).toBeVisible();
    expect(
      (await screen.findByTestId('price-plot')).querySelectorAll('[data-product]'),
    ).toHaveLength(2);
    expect(screen.getByTestId('fuel-grade-rings')).toBeVisible();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('30일 이력만 꺼져도 유효한 Fuel 링크와 가격 등급은 유지한다', async () => {
  const original = window.location;
  vi.stubGlobal('location', { ...original, origin: 'https://pinvi.example.com' });
  try {
    fuelPriceDistribution.mockResolvedValue({ ...DISTRIBUTION, public_station_key: '104' });
    fuelStationPriceTrend.mockRejectedValue(new ApiError('TRANSPORT_EXPORT_DISABLED', '꺼짐', 404));
    open();
    expect(await screen.findByTestId('fuel-trend-unavailable')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Fuel에서 열기' })).toHaveAttribute(
      'href',
      expect.stringContaining('station=104'),
    );
    expect(screen.getByTestId('fuel-grade-rings')).toBeVisible();
  } finally {
    vi.unstubAllGlobals();
  }
});
