import { kstClock, kstDate } from '@pinvi/domain';
import type { AirportParkingLot, AirportParkingTypicalNow } from '@pinvi/schemas';

export const comparisonLabels = {
  busier: '평소보다 붐빔',
  quieter: '평소보다 여유',
  usual: '평소와 비슷',
};

export const spaces = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

export function occupancy(lot: AirportParkingLot) {
  const ratio =
    lot.occupancy_ratio ??
    (lot.total_spaces > 0 ? (100 * lot.occupied_spaces) / lot.total_spaces : null);
  if (ratio === null || !Number.isFinite(ratio)) return null;
  return Math.min(100, Math.max(0, ratio));
}

export function comparisonDetail(typical: AirportParkingTypicalNow) {
  const {
    occupancy_ratio: current,
    typical_occupancy_ratio: average,
    difference_points: delta,
  } = typical;
  const detail: string[] = [];
  if (current != null && average != null)
    detail.push('지금 ' + Math.round(current) + '% · 평소 ' + Math.round(average) + '%');
  if (delta != null) {
    const rounded = Math.round(delta * 10) / 10;
    detail.push((rounded === 0 ? '±' : rounded > 0 ? '+' : '') + rounded + '%p');
  }
  return detail.join(' · ');
}

export function observationTime(iso: string, now: number) {
  const ms = Date.parse(iso);
  const minutes = Math.max(0, Math.floor(now / 60000) - Math.floor(ms / 60000));
  const date = kstDate(ms);
  const prefix = date === kstDate(now) ? '' : date + ' ';
  const age =
    minutes < 1
      ? '방금'
      : minutes < 60
        ? minutes + '분 전'
        : minutes < 1440
          ? Math.floor(minutes / 60) + '시간 전'
          : Math.floor(minutes / 1440) + '일 전';
  return prefix + kstClock(iso) + ' KST · ' + age;
}

// 한국 시각으로 옮긴 뒤 기기 시간대와 무관하게 월요일을 0으로 센다.
export function parkingClock(now: number) {
  const korea = new Date(now + 9 * 3600000);
  return { weekday: (korea.getUTCDay() + 6) % 7, hour: korea.getUTCHours() };
}
