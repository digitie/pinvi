'use client';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import './fuel-detail.css';
import { InfoPopoverButton } from '@/components/trips/TripInfoPopovers';

import { stationShareLink } from '@/lib/fuelStationUrl';
import { OperationUnconfirmedNotice } from '@/components/map/OperationUnconfirmedBadge';
import { PhoneLink } from '@/components/map/DetailLinks';
import { FuelStationActions, FuelContact } from '@/components/map/FuelStationActions';
import { MapDetailPanel } from '@/components/map/DetailPanel';
import { useDetailSteps } from '@/lib/useDetailSteps';
import { FuelDistributionDialog } from '@/components/map/FuelDistributionDialog';
import { FuelPriceTrendChart } from '@/components/map/FuelPriceTrendChart';
import {
  FuelCertificationBadges,
  FuelGradeRings,
  InsightRetry,
} from '@/components/map/FuelStationGrades';
import { FuelBrandLine, FuelDataSource, FuelPriceList } from '@/components/map/FuelStationInfo';
import { RestAreaFoodSection } from '@/components/map/RestAreaFoodSection';
import { isAbortError } from '@/lib/abort';
import {
  FUEL_SOURCE,
  REST_AREA_FUEL_SOURCE,
  TRANSPORT_SOURCE_LINE,
} from '@/lib/sourceAttributionLabels';
import { apiClient } from '@/lib/api';
import { useFuelStationInsights, type InsightState } from '@/lib/useFuelStationInsights';
import type { TransportDetailTarget } from '@/lib/useTransportLayers';
import { ApiError, transportApi } from '@pinvi/api-client';
import {
  FUEL_PRODUCT_CODE_BY_KEY,
  FUEL_PRODUCT_ORDER,
  fuelBrand,
  fuelDateTime,
  fuelProductLabel,
  fuelStationPriceRows,
  formatFuelPrice,
  isFuelPriceSold,
  restAreaFuelPriceRows,
  transportFreshnessAgeSeconds,
  transportFreshnessLabel,
  transportItemTitle,
  transportLayerLabel,
  type FuelPriceRow,
} from '@pinvi/domain';
import type {
  FuelPriceHistoryResponse,
  FuelProductCode,
  FuelStationItem,
  FuelStationPriceDistributionResponse,
  FuelStationPriceTrendResponse,
  TransportDetailResponse,
  TransportFreshness,
  TransportItem,
} from '@pinvi/schemas';
import { ChartColumn } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { publicFixedErrorText } from '@/lib/errorText';

const HISTORY_DAYS = 30;
const HISTORY_ROWS_PER_PRODUCT = 7;
// 일시적인 원천 장애 — 다시 열면 나을 수 있다. 나머지 이유는 "아직 제공되지 않음"이다.
const TRANSIENT_HISTORY_REASONS: ReadonlySet<string> = new Set([
  'upstream_timeout',
  'upstream_unavailable',
]);

type Loaded = { data: TransportDetailResponse; receivedAt: number };

function kstText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-1 text-sm">
      <dt className="w-20 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-ink">{children}</dd>
    </div>
  );
}

function yesNo(value: boolean | null | undefined): string | null {
  if (value == null) return null;
  return value ? '있음' : '없음';
}

function Freshness({
  freshness,
  receivedAt,
  label,
}: {
  freshness: TransportFreshness;
  receivedAt: number;
  label?: string;
}) {
  // 대화상자는 열린 동안만 산다 — 받은 시각 기준 나이로 충분하다(Map age_seconds + 0).
  const text = transportFreshnessLabel(
    transportFreshnessAgeSeconds(freshness, receivedAt, receivedAt),
  );
  return (
    <p className="text-xs text-muted" data-testid="transport-detail-freshness">
      {label ? `${label} ` : ''}
      {text}
      {freshness.stale && <span className="ml-1 font-semibold text-error-text">오래된 정보</span>}
    </p>
  );
}

function FuelHistory({ featureId }: { featureId: string }) {
  const [history, setHistory] = useState<FuelPriceHistoryResponse | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    transportApi(apiClient)
      .fuelPriceHistory(featureId, { days: HISTORY_DAYS }, { signal: controller.signal })
      .then(setHistory)
      .catch((err: unknown) => {
        if (!isAbortError(err))
          setFailed(publicFixedErrorText(err, '가격 추이를 불러오지 못했습니다.'));
      });
    return () => controller.abort();
  }, [featureId]);

  if (failed) {
    return (
      <p className="text-sm text-muted">
        <ErrorText>{failed}</ErrorText>
      </p>
    );
  }
  if (!history) {
    return <p className="text-sm text-muted">가격 추이 불러오는 중…</p>;
  }
  if (history.status === 'unavailable' || history.items.length === 0) {
    return (
      <p
        className="text-sm text-muted"
        data-testid="transport-price-history-unavailable"
        data-reason={history.reason ?? ''}
      >
        {history.reason && TRANSIENT_HISTORY_REASONS.has(history.reason)
          ? '가격 추이를 잠시 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.'
          : '가격 추이는 아직 제공되지 않습니다.'}
      </p>
    );
  }
  // 판매하지 않던 날(가격 null·0)은 점으로 그리지 않는다 — 현재가와 같은 규칙.
  const sold = history.items.filter((point): point is typeof point & { price: number } =>
    isFuelPriceSold(point.price),
  );
  if (sold.length === 0) {
    return (
      // 추이는 왔지만 판매한 날이 없다 — "미제공"과 다르다(오류 아님).
      <p className="text-sm text-muted" data-testid="transport-price-history-empty">
        최근 {HISTORY_DAYS}일 동안 표시할 판매 가격이 없습니다.
      </p>
    );
  }
  const byProduct = new Map<string, typeof sold>();
  // 응답 순서에 기대지 않는다 — 최근 것부터 자른다.
  const sorted = [...sold].sort((a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at));
  for (const point of sorted) {
    const list = byProduct.get(point.product_key) ?? [];
    list.push(point);
    byProduct.set(point.product_key, list);
  }
  const products = [...byProduct.entries()].sort(([a], [b]) => {
    const ca = FUEL_PRODUCT_CODE_BY_KEY[a] ?? a;
    const cb = FUEL_PRODUCT_CODE_BY_KEY[b] ?? b;
    return ca === cb ? 0 : ca < cb ? -1 : 1;
  });
  return (
    <div className="space-y-2" data-testid="transport-price-history">
      {products.map(([key, points]) => (
        <div key={key}>
          <p className="text-sm font-semibold text-ink">
            {fuelProductLabel(key, points[0]?.product_name)}
          </p>
          <ul className="text-sm">
            {points.slice(0, HISTORY_ROWS_PER_PRODUCT).map((point) => (
              <li key={point.observed_at} className="flex justify-between gap-3 text-body">
                <span className="text-muted">{kstText(point.observed_at)}</span>
                <span className="tabular-nums">{formatFuelPrice(point.price)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {history.truncated && <p className="text-xs text-muted">최근 기록만 보입니다.</p>}
    </div>
  );
}

/** 예전 주유소 본문 — 가격 비교 기능이 꺼졌거나(설정 없음) uni_id가 없을 때. Map 경유 "가격 추이 보기"를 쓴다. */
function LegacyFuelStationBody({
  item,
  rows,
  directions,
}: {
  item: FuelStationItem;
  rows: FuelPriceRow[];
  directions?: boolean;
}) {
  const [showHistory, setShowHistory] = useState(false);
  return (
    <>
      <FuelBrandLine brand={fuelBrand(item.brand_code, item.brand_name)} />
      <FuelStationActions item={item} directions={directions} />
      <FuelPriceList rows={rows} />
      <FuelContact item={item} url={null} />
      <div>
        {showHistory ? (
          <FuelHistory featureId={item.feature_id} />
        ) : (
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            data-testid="transport-price-history-open"
            className="focus-ring min-h-11 w-full rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
          >
            가격 추이 보기
          </button>
        )}
      </div>
      <FuelDataSource source={FUEL_SOURCE} baseUpdatedAt={item.source_last_seen_at} rows={rows} />
    </>
  );
}

function productLabelOf(code: string): string {
  return fuelProductLabel(code, null, code);
}

/** 링 세 개 + "<시군구> 가격 분포" 버튼 — transport `FuelStationPricePosition`과 같은 상태 문구. */
function FuelComparisonRings({
  data,
  busy,
  currentPrice,
}: {
  currentPrice?: number;
  data: FuelStationPriceDistributionResponse;
  busy: boolean;
}) {
  const { distribution: dist, stale } = data;
  const station = dist.station;
  // 실제로 계산한 유종(요청을 빼면 서버가 고른 기본 유종)으로 이름을 붙인다.
  const productLabel = productLabelOf(dist.product_code);
  if (!station || station.price == null || station.comparisons.length === 0) {
    return (
      <p className="text-sm text-muted" data-testid="fuel-comparison-not-priced">
        이번 통계에 이 주유소의 {productLabel} 가격이 없어 비교하지 않습니다.
      </p>
    );
  }
  return (
    <div
      className="fuel-station-position"
      data-testid="fuel-comparison"
      aria-busy={busy || undefined}
    >
      {(busy || station.price !== currentPrice) && (
        <p className="text-xs text-muted text-center" data-testid="fuel-comparison-basis">
          {productLabel} 등급 기준 {formatFuelPrice(station.price)} ·{' '}
          {fuelDateTime(dist.generated_at) ?? '통계 시각 미확인'}
        </p>
      )}
      <FuelGradeRings
        comparisons={station.comparisons}
        productLabel={productLabel}
        sidoName={dist.sido_name}
      />
      {stale && (
        <p className="text-xs text-warning-text">가격 통계가 하루 넘게 갱신되지 않았습니다.</p>
      )}
    </div>
  );
}

function FuelComparison({
  currentPrice,
  distribution,
  previous,
  productCode,
  onRetry,
  headingRef,
}: {
  distribution: InsightState<FuelStationPriceDistributionResponse> | undefined;
  currentPrice: number | undefined;
  /** 유종을 바꿔 다시 묻는 동안 보일 마지막 응답(다른 유종). */
  previous: FuelStationPriceDistributionResponse | null;
  productCode: string;
  onRetry: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  if (!distribution) {
    if (previous) {
      // 새 유종의 응답이 올 때까지 이전 링을 그대로 두고 바쁨만 알린다(빈 칸으로 깜빡이지 않게).
      return (
        <>
          <p className="sr-only" role="status">
            {productLabelOf(productCode)} 비교 불러오는 중…
          </p>
          <FuelComparisonRings data={previous} busy />
        </>
      );
    }
    return (
      <p className="text-sm text-muted" role="status" data-testid="fuel-comparison-loading">
        주변 대비 가격 확인 중…
      </p>
    );
  }
  if (distribution.state === 'unavailable' || distribution.state === 'disabled') {
    return (
      <p
        className="text-sm text-muted"
        data-testid="fuel-comparison-unavailable"
        data-reason={distribution.state === 'unavailable' ? (distribution.reason ?? '') : ''}
      >
        이 주유소는 지역 가격 비교를 제공하지 않습니다.
      </p>
    );
  }
  if (distribution.state === 'error') {
    return (
      <InsightRetry
        message="주변 대비 가격을 잠시 불러올 수 없습니다."
        retryAfter={distribution.retryAfter}
        onRetry={onRetry}
        testId="fuel-comparison-error"
        focusAfterRetry={headingRef}
      />
    );
  }
  return <FuelComparisonRings data={distribution.data} busy={false} currentPrice={currentPrice} />;
}

/** "최근 30일 유가" — 예전 "가격 추이 보기" 7행 목록을 대신한다. */
function DistributionButton({ data }: { data: FuelStationPriceDistributionResponse }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const dist = data.distribution;
  const productLabel = productLabelOf(dist.product_code);
  if (dist.station?.price == null || !dist.station.comparisons.length) return null;
  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        data-testid="fuel-distribution-open"
        className="fuel-grade-open focus-ring"
      >
        <ChartColumn size={16} aria-hidden="true" />
        {dist.sigungu_name ?? '지역'} 가격 분포
      </button>
      <FuelDistributionDialog
        open={open}
        onClose={() => setOpen(false)}
        distribution={dist}
        productLabel={productLabel}
        returnFocusRef={opener}
      />
    </>
  );
}

function FuelTrend({
  distribution,
  trend,
  productCode,
  onRetry,
  windowEndMs,
}: {
  distribution: InsightState<FuelStationPriceDistributionResponse> | undefined;
  trend: InsightState<FuelStationPriceTrendResponse> | undefined;
  productCode: string;
  onRetry: () => void;
  windowEndMs: number;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  let body: ReactNode;
  if (!trend) {
    body = (
      <p className="text-sm text-muted" role="status">
        가격 이력 불러오는 중…
      </p>
    );
  } else if (trend.state === 'ok') {
    body = (
      <FuelPriceTrendChart
        items={trend.data.items}
        productCode={productCode}
        truncated={trend.data.truncated}
        stale={trend.data.stale}
        windowEndMs={windowEndMs}
      />
    );
  } else if (trend.state === 'error') {
    body = (
      <InsightRetry
        message="가격 이력을 잠시 불러올 수 없습니다."
        retryAfter={trend.retryAfter}
        onRetry={onRetry}
        testId="fuel-trend-error"
        focusAfterRetry={heading}
      />
    );
  } else {
    body = (
      <p className="text-sm text-muted" data-testid="fuel-trend-unavailable">
        이 주유소의 가격 이력이 없습니다.
      </p>
    );
  }
  return (
    <section
      aria-labelledby={headingId}
      aria-busy={!trend || undefined}
      className="fuel-history"
      data-testid="fuel-trend-section"
    >
      <div className="fuel-history-heading">
        <div className="flex items-center">
          <h3
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className="text-sm font-semibold text-ink outline-hidden"
          >
            최근 30일 유가
          </h3>
          <InfoPopoverButton label="주유소 가격 추이 안내">
            최근 720시간의 관측값입니다. 한국 시각 기준으로 관측이 없는 날은 선을 잇지 않습니다.
            현재가와 마지막 관측 가격의 시각은 다를 수 있습니다.
          </InfoPopoverButton>
        </div>
        {distribution?.state === 'ok' && <DistributionButton data={distribution.data} />}
      </div>
      {body}
    </section>
  );
}

/**
 * 주유소 본문 — kor-travel-transport 공개 유가 화면의 장소 상세와 같은 내용(ADR-086): 상표·전산보고/품질인증 →
 * 유종별 가격 + 시군구 등급 배지 → 고른 유종의 시군구·시도·전국 등급 + 시군구 가격 분포 → 편의시설 →
 * 최근 30일 유가 그래프 → 데이터 출처.
 *
 * 서버가 상세 응답에 `fuel_insights_available`(설정 + `natural_key`)을 실어 보낸다 — false면 첫 화면부터 예전 본문이고
 * 가격 비교 요청을 보내지 않는다. 설정이 바뀐 직후처럼 true인데 404 `TRANSPORT_EXPORT_DISABLED`가 오면 그때도 예전 본문.
 *
 * 장소 상세 카드의 주유소 칸(`FuelStationPlaceInsights`, Map #1639)도 이 본문을 그대로 쓴다 — 검색·PG 장소 카드로 연
 * 주유소와 교통 레이어 마커 시트가 같은 내용을 보인다.
 */
export function FuelStationBody({
  item,
  nowMs,
  insightsAvailable,
  directions,
}: {
  item: FuelStationItem;
  nowMs: number;
  insightsAvailable: boolean;
  /** 이 본문을 담은 상세가 길찾기를 이미 두었으면 false. */
  directions?: boolean;
}) {
  const rows = fuelStationPriceRows(item.prices, nowMs);
  const stationId = insightsAvailable ? item.natural_key?.trim() || null : null;
  if (stationId === null)
    return <LegacyFuelStationBody item={item} rows={rows} directions={directions} />;
  return (
    <FuelStationInsightsBody
      key={stationId}
      item={item}
      rows={rows}
      stationId={stationId}
      nowMs={nowMs}
      directions={directions}
    />
  );
}

function FuelStationInsightsBody({
  item,
  rows,
  stationId,
  nowMs,
  directions,
}: {
  directions?: boolean;
  item: FuelStationItem;
  rows: FuelPriceRow[];
  stationId: string;
  nowMs: number;
}) {
  const choices = FUEL_PRODUCT_ORDER.filter((code) => rows.some((row) => row.key === code));
  const [product, setProduct] = useState<FuelProductCode | null>(null);
  const { distribution, trend, retryDistribution, retryTrend } = useFuelStationInsights(
    stationId,
    product,
  );
  // 유종을 바꿔 다시 묻는 동안에도 배지·인증·링은 마지막 응답(모든 유종의 등급을 싣는다)으로 유지한다.
  const [lastOk, setLastOk] = useState<FuelStationPriceDistributionResponse | null>(null);
  if (distribution?.state === 'ok' && distribution.data !== lastOk) setLastOk(distribution.data);
  const selectId = useId();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  const src = stationShareLink(item, lastOk);
  if (distribution?.state === 'disabled' && trend?.state === 'disabled') {
    return <LegacyFuelStationBody item={item} rows={rows} directions={directions} />;
  }
  const grades = new Map(
    (lastOk?.distribution.station?.product_grades ?? [])
      .filter((g) => rows.some((r) => r.key === g.product_code && r.price === g.price))
      .map((grade) => [grade.product_code, grade]),
  );
  const shownProduct =
    product ?? lastOk?.distribution.product_code ?? choices[0] ?? FUEL_PRODUCT_ORDER[0]!;
  const row = rows.find((r) => r.key === shownProduct);
  const grade = grades.get(shownProduct)?.grade;
  return (
    <>
      <div className="fuel-summary">
        <div className="min-w-0 flex items-center gap-2">
          <FuelBrandLine brand={fuelBrand(item.brand_code, item.brand_name)} />
          {row && (
            <p className="text-lg font-bold text-primary" data-testid="fuel-selected-price">
              {row.label} {formatFuelPrice(row.price)}
              {grade ? ' (' + grade + ')' : ''}
            </p>
          )}
        </div>
        {choices.length > 1 && (
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor={selectId} className="sr-only">
              비교 유종
            </label>
            <select
              id={selectId}
              value={shownProduct}
              onChange={(event) => setProduct(event.target.value as FuelProductCode)}
              data-testid="fuel-comparison-product"
              className="focus-ring min-h-11 rounded-sm border border-muted bg-canvas px-2 text-base text-ink"
            >
              {choices.map((code) => (
                <option key={code} value={code}>
                  {productLabelOf(code)}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <FuelStationActions item={item} directions={directions} />
      {lastOk && (
        <FuelCertificationBadges
          isElectronic={lastOk.station.is_electronic}
          isKpetro={lastOk.station.is_kpetro}
        />
      )}
      <FuelPriceList rows={rows} grades={grades} />
      <section aria-labelledby={headingId} className="py-2">
        <h3 id={headingId} ref={heading} tabIndex={-1} className="sr-only">
          주변 대비 가격
        </h3>
        <FuelComparison
          currentPrice={row?.price}
          distribution={distribution}
          previous={lastOk}
          productCode={shownProduct}
          onRetry={retryDistribution}
          headingRef={heading}
        />
      </section>
      <FuelTrend
        distribution={distribution}
        trend={trend}
        productCode={shownProduct}
        onRetry={retryTrend}
        windowEndMs={nowMs}
      />
      <FuelContact item={item} url={src} />
      <FuelDataSource source={FUEL_SOURCE} baseUpdatedAt={item.source_last_seen_at} rows={rows} />
    </>
  );
}

function ItemBody(...args: Parameters<typeof useItemBodyModel>) {
  const viewModel = useItemBodyModel(...args);
  if (viewModel.renderBranch === 'render0') return <ItemBodyView0 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render1') return <ItemBodyView1 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render2') return <ItemBodyView2 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render3') return <ItemBodyView3 viewModel={viewModel} />;
  return null;
}

function useItemBodyModel({
  item,
  nowMs,
  fuelInsightsAvailable = false,
}: {
  item: TransportItem;
  nowMs: number;
  fuelInsightsAvailable?: boolean;
}) {
  switch (item.layer) {
    case 'fuel_station':
      return { renderBranch: 'render0' as const, item, nowMs, fuelInsightsAvailable };
    case 'rest_area': {
      // 휴게소 레이어는 지도에서 빠져(#749) 이 분기는 닿지 않는다. fuel_prices가 목록이 되어(Map ADR-136) 컴파일만
      // 맞춘다 — 주유소별 표시는 #849(휴게소 칩)가 맡는다.
      const prices = item.fuel_prices[0] ?? null;
      return { renderBranch: 'render1' as const, item, prices, nowMs };
    }
    case 'highway_incident':
      return { renderBranch: 'render2' as const, item };
    case 'airport':
      return { renderBranch: 'render3' as const, item };
  }
}

type ItemBodyView0Model = Extract<ReturnType<typeof useItemBodyModel>, { renderBranch: 'render0' }>;
function ItemBodyView0({ viewModel }: { viewModel: ItemBodyView0Model }) {
  const { item, nowMs, fuelInsightsAvailable } = viewModel;
  return <FuelStationBody item={item} nowMs={nowMs} insightsAvailable={fuelInsightsAvailable} />;
}

type ItemBodyView1Model = Extract<ReturnType<typeof useItemBodyModel>, { renderBranch: 'render1' }>;
function ItemBodyView1({ viewModel }: { viewModel: ItemBodyView1Model }) {
  const { item, prices, nowMs } = viewModel;
  const rows = restAreaFuelPriceRows(prices, nowMs);
  return (
    <>
      {prices && (
        <>
          <FuelBrandLine brand={fuelBrand(null, prices.oil_company)} />
          <FuelPriceList rows={rows} />
        </>
      )}
      <dl>
        {item.route_name && (
          <Row label="노선">
            {item.route_name}
            {item.direction ? ` (${item.direction} 방향)` : ''}
          </Row>
        )}
        {yesNo(item.has_gas_station) && <Row label="주유소">{yesNo(item.has_gas_station)}</Row>}
        {yesNo(item.has_lpg_station) && <Row label="LPG 충전">{yesNo(item.has_lpg_station)}</Row>}
        {yesNo(item.has_ev_charger) && <Row label="전기차 충전">{yesNo(item.has_ev_charger)}</Row>}
      </dl>
      {prices && <FuelDataSource source={REST_AREA_FUEL_SOURCE} baseUpdatedAt={null} rows={rows} />}
    </>
  );
}

/** transport `highwayRouteLabel` — "0010 · 경부선". 노선 번호만 있으면 "0010번 고속도로". */
function highwayRouteLabel(
  routeNo: string | null | undefined,
  routeName: string | null | undefined,
) {
  const name = routeName?.trim();
  const no = routeNo?.trim();
  if (name) return no ? `${no} · ${name}` : name;
  return no ? `${no}번 고속도로` : null;
}

type ItemBodyView2Model = Extract<ReturnType<typeof useItemBodyModel>, { renderBranch: 'render2' }>;
function ItemBodyView2({ viewModel }: { viewModel: ItemBodyView2Model }) {
  const { item } = viewModel;
  // transport 도로 돌발 상세와 같은 순서: 노선 배지 → "유형 · 처리 상태" → 내용 → (위치·방향·정체·발생) → 출처.
  const route = highwayRouteLabel(item.route_no, item.route_name);
  const status = [item.incident_type, item.process_status].filter(Boolean).join(' · ');
  const occurred = fuelDateTime(item.occurred_at);
  return (
    <>
      {route && (
        <p className="flex flex-wrap gap-2" data-testid="transport-incident-route">
          <span className="rounded-full bg-surface-strong px-2 py-0.5 text-xs font-semibold text-body">
            {route}
          </span>
        </p>
      )}
      {status && (
        <p className="text-sm font-semibold text-ink" data-testid="transport-incident-status">
          {status}
        </p>
      )}
      {item.message && (
        <p
          className="text-sm text-body [overflow-wrap:anywhere]"
          data-testid="transport-incident-message"
        >
          {item.message}
        </p>
      )}
      <dl>
        {item.point_name && <Row label="위치">{item.point_name}</Row>}
        {item.direction && <Row label="방향">{item.direction} 방향</Row>}
        {item.congestion_length != null && <Row label="정체">{item.congestion_length} km</Row>}
        {occurred && <Row label="발생">{occurred}</Row>}
      </dl>
    </>
  );
}

type ItemBodyView3Model = Extract<ReturnType<typeof useItemBodyModel>, { renderBranch: 'render3' }>;
function ItemBodyView3({ viewModel }: { viewModel: ItemBodyView3Model }) {
  const { item } = viewModel;
  return (
    <dl>
      <Row label="영문명">{item.name_english}</Row>
      <Row label="코드">
        {item.iata_code}
        {item.icao_code ? ` / ${item.icao_code}` : ''}
      </Row>
      {item.municipality && <Row label="지역">{item.municipality}</Row>}
    </dl>
  );
}

function addressOf(item: TransportItem): string | null {
  if (item.layer === 'highway_incident') return null;
  return item.address.road ?? item.address.jibun ?? null;
}

function phoneOf(item: TransportItem): string | null {
  if (item.layer === 'fuel_station' || item.layer === 'rest_area') return item.phone ?? null;
  return null;
}

export interface TransportDetailDialogProps {
  target: TransportDetailTarget | null;
  /** 닫기에 글자를 적는다(`DetailPanelHeader`). */
  labeledClose?: boolean;
  onClose: () => void;
}

/** transport 항목 상세(ADR-076 D6). feature 상세와 같은 틀(`MapDetailPanel`)을 쓴다. */
export function TransportDetailDialog(...args: Parameters<typeof useTransportDetailDialogModel>) {
  const viewModel = useTransportDetailDialogModel(...args);
  if (viewModel.renderBranch === 'render0') return <TransportDetailDialogView0 />;
  if (viewModel.renderBranch === 'render1')
    return <TransportDetailDialogView1 viewModel={viewModel} />;
  return null;
}

function useTransportDetailDialogModel({
  target,
  labeledClose,
  onClose,
}: TransportDetailDialogProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = target ? `${target.layer}:${target.featureId}` : null;
  const [prevKey, setPrevKey] = useState(key);
  if (key !== prevKey) {
    setPrevKey(key);
    setLoaded(null);
    setError(null);
  }

  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    transportApi(apiClient)
      .detail(target.layer, target.featureId, { signal: controller.signal })
      .then((data) => setLoaded({ data, receivedAt: Date.now() }))
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(
          err instanceof ApiError && err.status === 404
            ? '이 항목은 더 이상 제공되지 않습니다.'
            : publicFixedErrorText(err, '교통 정보를 일시적으로 불러올 수 없습니다.'),
        );
      });
    return () => controller.abort();
  }, [target]);

  if (!target) return { renderBranch: 'render0' as const };
  const item = loaded?.data.item ?? null;
  const address = item ? addressOf(item) : null;
  const phone = item ? phoneOf(item) : null;
  return {
    renderBranch: 'render1' as const,
    address,
    error,
    item,
    labeledClose,
    loaded,
    onClose,
    phone,
    target,
  };
}
function TransportDetailDialogView0() {
  return null;
}

type TransportDetailDialogView1Model = Extract<
  ReturnType<typeof useTransportDetailDialogModel>,
  { renderBranch: 'render1' }
>;
function TransportSource({ loaded }: { loaded: Loaded }) {
  return (
    <div className="space-y-0.5">
      <Freshness freshness={loaded.data.freshness} receivedAt={loaded.receivedAt} />
      {loaded.data.fuel_price_freshness && (
        <Freshness
          freshness={loaded.data.fuel_price_freshness}
          receivedAt={loaded.receivedAt}
          label="유가"
        />
      )}
      <p>{TRANSPORT_SOURCE_LINE}</p>
    </div>
  );
}
function Contact({ address, phone }: Pick<TransportDetailDialogView1Model, 'address' | 'phone'>) {
  if (!address && !phone) return null;
  return (
    <dl>
      {address && <Row label="주소">{address}</Row>}
      {phone && (
        <Row label="전화">
          <PhoneLink phone={phone} className="underline">
            {phone}
          </PhoneLink>
        </Row>
      )}
    </dl>
  );
}
function TransportDetailDialogView1({ viewModel }: { viewModel: TransportDetailDialogView1Model }) {
  const { address, error, item, labeledClose, loaded, onClose, phone, target } = viewModel;
  const source = loaded && <TransportSource loaded={loaded} />;
  const station = item?.layer === 'fuel_station';
  const steps = useDetailSteps(`${target.layer}:${target.featureId}`);
  return (
    <MapDetailPanel
      steps={steps}
      title={item ? transportItemTitle(item) : target.title}
      subtitle={station ? null : transportLayerLabel(target.layer)}
      loading={!loaded && !error}
      error={error ?? undefined}
      onClose={onClose}
      labeledClose={labeledClose}
      testId="transport-detail"
      footer={station ? null : source}
    >
      {item && (
        <div className="space-y-3" data-layer={item.layer}>
          {loaded?.data.operation_unconfirmed && (
            <OperationUnconfirmedNotice testId="transport-detail-unconfirmed" phone={phone} />
          )}
          <ItemBody
            item={item}
            nowMs={loaded?.receivedAt ?? 0}
            fuelInsightsAvailable={loaded?.data.fuel_insights_available === true}
          />
          {station && <div className="text-xs text-muted">{source}</div>}
          <RestAreaFoodSection food={loaded?.data.food} paired={station} />
          {!station && <Contact address={address} phone={phone} />}
        </div>
      )}
    </MapDetailPanel>
  );
}
