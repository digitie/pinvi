import type { HomeTripCard } from '@pinvi/schemas';

/** 시도 16개 — '다녀온 지역 N/16'의 분모. 전남과 광주는 전남광주통합특별시 하나다. API의 `SIDO_NAMES`와 같아야 한다. */
export const SIDO_TOTAL = 16;

/** 다음 여행의 배지 — 진행 중 / 오늘 출발 / D-n. */
export function nextTripBadge(trip: Pick<HomeTripCard, 'phase' | 'days_until'>): string | null {
  if (trip.phase === 'ongoing') return '여행 중';
  if (trip.phase !== 'upcoming' || trip.days_until == null) return null;
  return trip.days_until === 0 ? '오늘 출발' : `D-${trip.days_until}`;
}
