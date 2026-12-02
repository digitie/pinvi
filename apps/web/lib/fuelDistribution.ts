import { formatWon } from '@pinvi/domain';
import type { FuelSigunguDistribution } from '@pinvi/schemas';

/** 시군구 가격 분포 대화상자(`components/map/FuelDistributionDialog.tsx`)의 문구·계산. */

export function binText(start: number, end: number, last: boolean, maximum: number): string {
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

/** 통계 세대 시각(KST) — "12월 2일 오전 10:10 기준 통계". */
export function statisticsStamp(iso: string | null | undefined): string | null {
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

