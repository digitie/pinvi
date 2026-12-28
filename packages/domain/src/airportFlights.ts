import { kstDate } from './transportClock';
import type { AirportFlight } from '@pinvi/schemas';

export type FlightDirection = 'departure' | 'arrival';

export const FLIGHT_DIRECTION_LABEL: Record<FlightDirection, string> = {
  departure: '출발',
  arrival: '도착',
};

/** 처음 보이는 편 수와 "더 보기" 한 번에 더 보이는 편 수. */
export const FLIGHT_PAGE_SIZE = 10;
/** 이 시간보다 더 지난 편은 "지난 편"으로 접는다(지연 편이 바로 사라지지 않게 변경 시각 기준). */
export const FLIGHT_PAST_GRACE_MS = 30 * 60 * 1000;

/** 변경 시각이 있으면 그것, 없으면 예정 시각(ms). */
export function flightEffectiveMs(flight: AirportFlight): number {
  return Date.parse(flight.estimated_at ?? flight.scheduled_at);
}

/** 변경 시각이 예정과 1분 이상 다른가 — 시각 문자열이 아니라 전체 시각으로 비교한다(자정을 넘는 지연도 잡는다). */
export function flightChanged(flight: AirportFlight): boolean {
  if (!flight.estimated_at) return false;
  const diff = Date.parse(flight.estimated_at) - Date.parse(flight.scheduled_at);
  return Number.isFinite(diff) && Math.abs(diff) >= 60_000;
}

/** ISO 시각의 한국 날짜가 `localDate`(YYYY-MM-DD)에서 며칠 뒤인가(+1 = 다음 날, -1 = 전날). */
export function kstDayOffset(iso: string, localDate: string): number {
  const time = Date.parse(iso);
  const base = Date.parse(`${localDate}T00:00:00Z`);
  if (Number.isNaN(time) || Number.isNaN(base)) return 0;
  const day = Date.parse(`${kstDate(time)}T00:00:00Z`);
  return Math.round((day - base) / 86_400_000);
}

/** 상대 공항 — 출발편은 도착지, 도착편은 출발지. */
export function flightCounterpart(flight: AirportFlight): string {
  return flight.direction === 'arrival' ? flight.origin_airport : flight.destination_airport;
}

export interface FlightBoard {
  /** 지금(유예 포함) 이후의 편 — 예정 시각 순. */
  upcoming: AirportFlight[];
  /** 접어 둔 지난 편 — 예정 시각 순("지난 편 보기"). */
  past: AirportFlight[];
}

/** 한 방향의 오늘 편을 "지난 편"과 "앞으로의 편"으로 나눈다. 서버가 예정 시각 순으로 준다. */
export function flightBoard(
  items: readonly AirportFlight[],
  direction: FlightDirection,
  nowMs: number,
): FlightBoard {
  const own = items.filter((flight) => flight.direction === direction);
  const isUpcoming = (flight: AirportFlight) =>
    flightEffectiveMs(flight) >= nowMs - FLIGHT_PAST_GRACE_MS;
  return { upcoming: own.filter(isUpcoming), past: own.filter((f) => !isUpcoming(f)) };
}
