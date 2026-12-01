'use client';

import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { formatWon } from '@pinvi/domain';
import type { FuelPriceDistribution, FuelSigunguDistribution } from '@pinvi/schemas';
import type { RefObject } from 'react';

/**
 * 시군구 가격 분포 대화상자 — transport `FuelDistributionDialog`(주유소 핀이 있는 분포)와 같은 내용을 PinVi
 * 토큰으로: 최저·평균·최고, 가격 구간 막대(이 주유소 구간 강조), 요약 문장, 같은 내용의 표.
 */

const CHART_W = 320;
const CHART_H = 120;
const PAD_BOTTOM = 20;

function binText(start: number, end: number, last: boolean, maximum: number): string {
  return last
    ? `${formatWon(start)} ~ ${formatWon(maximum)} 이하`
    : `${formatWon(start)} ~ ${formatWon(end)} 미만`;
}

/** 이 주유소 가격이 든 구간 번호(없으면 -1). 마지막 구간은 최고가를 포함한다. */
export function stationBinIndex(local: FuelSigunguDistribution, price: number | null | undefined) {
  if (price == null) return -1;
  const last = local.histogram.length - 1;
  return local.histogram.findIndex(
    (bin, index) => price >= bin.start && (price < bin.end || (index === last && price <= bin.end)),
  );
}

/** 화면 읽기용 요약 한 문장(그래프의 텍스트 대안). */
export function distributionSummary(
  local: FuelSigunguDistribution,
  productLabel: string,
  stationPrice: number | null | undefined,
): string {
  const peak = local.histogram.reduce<(typeof local.histogram)[number] | undefined>(
    (best, bin) => (!best || bin.count > best.count ? bin : best),
    undefined,
  );
  let text = `${local.label} ${local.station_count}곳의 ${productLabel} 가격은 최저 ${formatWon(local.minimum_price)}, 평균 ${formatWon(local.average_price)}, 최고 ${formatWon(local.maximum_price)}입니다.`;
  if (peak) {
    text += ` 가장 많은 구간은 ${formatWon(peak.start)} ~ ${formatWon(peak.end)}로 ${peak.count}곳입니다.`;
  }
  if (stationPrice != null) text += ` 이 주유소는 ${formatWon(stationPrice)}입니다.`;
  return text;
}

function Histogram({
  local,
  highlight,
  label,
}: {
  local: FuelSigunguDistribution;
  highlight: number;
  label: string;
}) {
  const bins = local.histogram;
  const maxCount = Math.max(1, ...bins.map((bin) => bin.count));
  const plotH = CHART_H - PAD_BOTTOM;
  const slot = CHART_W / Math.max(1, bins.length);
  const gap = Math.min(4, slot * 0.2);
  return (
    <svg
      viewBox={`0 0 ${CHART_W} ${CHART_H}`}
      className="h-auto w-full"
      role="img"
      aria-label={label}
      data-testid="fuel-distribution-histogram"
    >
      <line x1={0} x2={CHART_W} y1={plotH} y2={plotH} className="stroke-hairline" strokeWidth={1} />
      {bins.map((bin, index) => {
        const h = (bin.count / maxCount) * (plotH - 8);
        const mine = index === highlight;
        return (
          <rect
            key={bin.start}
            x={index * slot + gap / 2}
            y={plotH - h}
            width={Math.max(1, slot - gap)}
            height={h}
            rx={2}
            // 막대는 비텍스트 대비 3:1 이상(muted 5.3:1, primary 3.5:1).
            className={mine ? 'fill-primary' : 'fill-muted'}
            data-station={mine || undefined}
          />
        );
      })}
      <text x={0} y={CHART_H - 4} className="fill-muted text-xs">
        {formatWon(local.minimum_price)}
      </text>
      <text x={CHART_W} y={CHART_H - 4} textAnchor="end" className="fill-muted text-xs">
        {formatWon(local.maximum_price)}
      </text>
    </svg>
  );
}

/** 통계 세대 시각(KST) — "12월 2일 오전 10:10 기준 통계". */
function statisticsStamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return `${at.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })} 기준 통계`;
}

export function FuelDistributionDialog({
  open,
  onClose,
  distribution,
  productLabel,
  returnFocusRef,
}: {
  open: boolean;
  onClose: () => void;
  distribution: FuelPriceDistribution;
  productLabel: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const local = distribution.sigungu ?? null;
  const place = distribution.sigungu_name ?? local?.label ?? '주변';
  const stationPrice = distribution.station?.price ?? null;
  const highlight = local ? stationBinIndex(local, stationPrice) : -1;
  const stamp = statisticsStamp(distribution.generated_at);
  const meta = (
    <>
      {(stamp || distribution.update_pending) && (
        <p className="text-xs text-muted" data-testid="fuel-distribution-stamp">
          {stamp}
          {stamp && distribution.update_pending ? ' · ' : ''}
          {distribution.update_pending ? '최신 수집 반영 대기' : ''}
        </p>
      )}
      {distribution.station && !distribution.station.sells_product && (
        <p className="text-sm text-muted" role="status" data-testid="fuel-distribution-not-sold">
          이 주유소는 {productLabel}를 팔지 않거나 이번 통계에 가격이 없습니다.
        </p>
      )}
    </>
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`${place} ${productLabel} 가격 분포`}
      description={
        local
          ? `최저 ${formatWon(local.minimum_price)} · 평균 ${formatWon(local.average_price)} · 최고 ${formatWon(local.maximum_price)}`
          : undefined
      }
      size="md"
      testId="fuel-distribution-dialog"
      returnFocusRef={returnFocusRef}
      footer={
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          닫기
        </Button>
      }
    >
      <div className="space-y-3">
      {meta}
      {!local ? (
        <p className="text-sm text-muted" role="status">
          이 시군구에는 이번 통계에 {productLabel} 가격이 없습니다.
        </p>
      ) : !local.sufficient ? (
        <p className="text-sm text-muted" role="status" data-testid="fuel-distribution-insufficient">
          주유소가 {local.station_count}곳뿐이라 분포 그래프를 그리지 않습니다(최소{' '}
          {distribution.minimum_sample}곳). 위 최저·평균·최고만 참고하세요.
        </p>
      ) : (
        <div className="space-y-3">
          <Histogram
            local={local}
            highlight={highlight}
            label={`${local.label} ${productLabel} 가격 분포 그래프. 아래 요약과 표에 같은 내용이 있습니다.`}
          />
          {stationPrice != null && highlight >= 0 && (
            <p className="flex items-center gap-2 text-xs text-body">
              <span className="inline-block size-3 rounded-sm bg-primary" aria-hidden="true" />이
              주유소가 있는 구간 ({formatWon(stationPrice)})
            </p>
          )}
          <p className="text-sm text-body" data-testid="fuel-distribution-summary">
            {distributionSummary(local, productLabel, stationPrice)}
          </p>
          <details className="text-sm" data-testid="fuel-distribution-table">
            <summary className="focus-ring inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold text-ink">
              가격 구간 표
            </summary>
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {local.label} {productLabel} 가격 구간별 주유소 수
              </caption>
              <thead>
                <tr className="border-b border-hairline text-muted">
                  <th scope="col" className="py-1 font-normal">
                    가격 구간
                  </th>
                  <th scope="col" className="py-1 text-right font-normal">
                    주유소
                  </th>
                </tr>
              </thead>
              <tbody>
                {local.histogram.map((bin, index) => (
                  <tr key={bin.start} className="border-b border-hairline last:border-b-0">
                    <td className="py-1 text-body">
                      {binText(
                        bin.start,
                        bin.end,
                        index === local.histogram.length - 1,
                        local.maximum_price,
                      )}
                      {index === highlight && (
                        <span className="ml-1 font-semibold text-ink">· 이 주유소</span>
                      )}
                    </td>
                    <td className="py-1 text-right tabular-nums text-body">{bin.count}곳</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
      </div>
    </Dialog>
  );
}
