import type {
  AirportFlight,
  AirportParkingLot,
  AirportParkingTypicalNow,
  AirportParkingWeekdayRow,
  ParkingComparison,
} from '@pinvi/schemas';

/**
 * 공항 상세(운항·주차, ADR-086)의 화면 계산 — 컴포넌트 파일 밖에 두어 React Doctor(only-export-components)와
 * 시험이 같은 함수를 쓴다.
 */

export type FlightDirection = 'departure' | 'arrival';

export const FLIGHT_DIRECTION_LABEL: Record<FlightDirection, string> = {
  departure: '출발',
  arrival: '도착',
};

/** 처음 보이는 편 수와 "더 보기" 한 번에 더 보이는 편 수. */
export const FLIGHT_PAGE_SIZE = 10;
/** 이 시간보다 더 지난 편은 "지난 편"으로 접는다(지연 편이 바로 사라지지 않게 변경 시각 기준). */
export const FLIGHT_PAST_GRACE_MS = 30 * 60 * 1000;

const KST_CLOCK = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** ISO 시각 → 한국 시각 `HH:MM`. */
export function kstClock(iso: string): string {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? '' : KST_CLOCK.format(time);
}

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

const KST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** ms → 한국 날짜 `YYYY-MM-DD`. */
export function kstDate(ms: number): string {
  return KST_DATE.format(ms);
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

/** 점유율(%) — transport 값이 없으면 점유/전체로 계산, 0~100으로 자른다. 전체가 0이면 null. */
export function lotOccupancyPercent(lot: AirportParkingLot): number | null {
  const ratio =
    lot.occupancy_ratio ??
    (lot.total_spaces > 0 ? (100 * lot.occupied_spaces) / lot.total_spaces : null);
  if (ratio === null || !Number.isFinite(ratio)) return null;
  return Math.min(100, Math.max(0, ratio));
}

/** 점유율 막대 단계 — 색만으로 뜻을 전하지 않는다(문장이 같은 내용을 준다). */
export function occupancyTone(percent: number | null): 'high' | 'mid' | 'low' | 'none' {
  if (percent === null) return 'none';
  if (percent >= 90) return 'high';
  if (percent >= 75) return 'mid';
  return 'low';
}

export const COMPARISON_LABEL: Record<Exclude<ParkingComparison, 'insufficient'>, string> = {
  busier: '평소보다 붐빔',
  usual: '평소와 비슷',
  quieter: '평소보다 여유',
};

/** `+12.5%p` · `-3%p` · `±0%p`. */
export function pointsText(points: number): string {
  const rounded = Math.round(points * 10) / 10;
  if (rounded === 0) return '±0%p';
  const body = Number.isInteger(rounded) ? String(Math.abs(rounded)) : Math.abs(rounded).toFixed(1);
  return `${rounded > 0 ? '+' : '-'}${body}%p`;
}

/** "지금 평소보다 붐빔" 문장 재료. 비교할 주차장이 없으면(`insufficient`) null — 배지를 숨긴다. */
export function typicalNowSummary(typical: AirportParkingTypicalNow): {
  comparison: Exclude<ParkingComparison, 'insufficient'>;
  label: string;
  detail: string | null;
} | null {
  if (typical.comparison === 'insufficient') return null;
  const label = typical.label ?? COMPARISON_LABEL[typical.comparison];
  const parts: string[] = [];
  if (typical.occupancy_ratio != null && typical.typical_occupancy_ratio != null) {
    parts.push(
      `지금 ${Math.round(typical.occupancy_ratio)}% · 평소 ${Math.round(typical.typical_occupancy_ratio)}%`,
    );
  }
  if (typical.difference_points != null) parts.push(pointsText(typical.difference_points));
  return { comparison: typical.comparison, label, detail: parts.length ? parts.join(' · ') : null };
}

const KST_WEEKDAY_HOUR = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** 한국 시각의 요일(0=월 … 6=일, transport와 같은 순서)과 시. */
export function kstWeekdayHour(nowMs: number): { weekday: number; hour: number } {
  const parts = KST_WEEKDAY_HOUR.formatToParts(nowMs);
  const name = parts.find((part) => part.type === 'weekday')?.value ?? 'Mon';
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(name);
  return { weekday: Math.max(0, weekday), hour: hour % 24 };
}

export interface PatternCell {
  hour: number;
  /** 주차장 관측 하나당 평균 여유 면. 관측 없는 시는 null. */
  value: number | null;
  /** 0(가장 여유) ~ 4(가장 붐빔). 관측 없는 시는 null. */
  level: number | null;
}

/**
 * 요일×시 패턴의 한 요일 행 → 24칸 단계. 단계는 그 공항의 모든 요일·시 값(최소~최대) 안에서 상대 위치다 —
 * 여유 면이 적을수록 붐빈다(단계가 높다). 값이 모두 같으면 모두 0단계다.
 */
export function patternCells(
  row: AirportParkingWeekdayRow,
  allRows: readonly AirportParkingWeekdayRow[],
): PatternCell[] {
  const values = allRows
    .flatMap((r) => r.average_available_spaces)
    .filter((v): v is number => v != null);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const span = max - min;
  return row.average_available_spaces.map((value, hour) => {
    if (value == null) return { hour, value: null, level: null };
    const busy = span > 0 ? (max - value) / span : 0;
    return { hour, value, level: Math.min(4, Math.floor(busy * 5)) };
  });
}
