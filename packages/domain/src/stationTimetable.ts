import type {
  FeatureDetailCard,
  RailDestinationGroup,
  RailStationLineRef,
  RailStationTimetableResponse,
} from '@pinvi/schemas';
import { kstClock, kstDate } from './transportClock';

/** 지하철역 시간표 칸(ADR-086)의 화면 계산. */

/** 한 역에서 시간표를 그리는 노선 상한 — 큰 환승역도 이 안이다(요청 폭주 방지). */
export const MAX_TIMETABLE_LINES = 8;
const DAY_MINUTES = 24 * 60;
/** 서버가 다음 열차를 고른 때와 응답을 받은 때의 차이(서버 캐시 60초와 전송 시간)를 넉넉히 덮는다. */
const ANSWER_AGE_MINUTES = 5;

/** 시간표를 부를 노선 — 서버가 `timetable_supported`로 일반철도·KTX를 이미 걸렀다. */
export function timetableLines(lines: readonly RailStationLineRef[]): RailStationLineRef[] {
  return lines.filter((line) => line.timetable_supported).slice(0, MAX_TIMETABLE_LINES);
}

/** 노선 제목 — "서울교통공사 2호선". 운영기관이 노선 이름에 이미 들어 있으면 한 번만. */
export function lineTitle(line: RailStationLineRef): string {
  const operator = line.operator_name?.trim() ?? '';
  const name = line.line_name?.trim() ?? '';
  if (!name) return operator || '노선';
  if (!operator || name.includes(operator)) return name;
  return `${operator} ${name}`;
}

/** 노선 고르기 단추 — "4호선". 이름이 같은 노선이 또 있을 때만 운영기관을 붙인다. */
export function lineOption(line: RailStationLineRef, lines: readonly RailStationLineRef[]): string {
  const name = line.line_name?.trim();
  const same = lines.filter((other) => other.line_name?.trim() === name);
  return name && same.length === 1 ? name : lineTitle(line);
}

/** 행선지 묶음 제목 — "신사행", 도착 전용이면 "이 역 종착(도착)". 이름은 열차의 종착역이다. */
export function groupTitle(group: RailDestinationGroup): string {
  if (group.arrival_only) return '이 역 종착(도착)';
  const name = group.destination_name;
  if (!name) return '행선지 미상';
  return /(행|순환)$/.test(name) ? name : `${name}행`;
}

/** "24:31"도 받는다. 읽을 수 없으면 null. */
function clockMinutes(time: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 1970년부터 센 KST 분. */
const kstMinutes = (ms: number) => Math.floor(ms / 60_000) + 9 * 60;

/** `from`부터 다음에 그 시각이 될 때까지의 분(하루 안). */
const minutesAhead = (clock: number, from: number) =>
  (clock - (from % DAY_MINUTES) + 2 * DAY_MINUTES) % DAY_MINUTES;

/**
 * 응답을 받은 뒤 떠난 열차인가. 다시 부르기가 실패하면 앞 응답이 남아 지난 열차가 "다음 열차"로 보인다. 자정을 넘는
 * 막차를 지난 것으로 보지 않게, 시각끼리 비교하지 않고 응답을 받은 때부터 잰다.
 */
export function hasDeparted(time: string, fetchedAt: number, nowMs: number): boolean {
  const clock = clockMinutes(time);
  if (clock === null) return false;
  const answered = kstMinutes(fetchedAt) - ANSWER_AGE_MINUTES;
  return minutesAhead(clock, answered) < kstMinutes(nowMs) - answered;
}

/**
 * 예정 시각까지 남은 분. 운행일 시각은 자정 뒤가 "24:31"이거나 "00:31"일 수 있어 하루 안의 거리로 센다. 이미 지난
 * 시각이나 읽을 수 없는 값은 null이다.
 */
export function minutesUntil(time: string, nowMs: number): number | null {
  const clock = clockMinutes(time);
  if (clock === null) return null;
  const left = minutesAhead(clock, kstMinutes(nowMs));
  return left < DAY_MINUTES / 2 ? left : null;
}

/** "4분 뒤", 한 시간이 넘으면 "1시간 5분 뒤". */
export function waitLabel(minutes: number | null): string | null {
  if (minutes === null) return null;
  if (minutes === 0) return '지금';
  if (minutes < 60) return `${minutes}분 뒤`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}시간${rest ? ` ${rest}분` : ''} 뒤`;
}

/** 언제 받은 자료인가(한국 시간). 오늘이면 "오늘 12:38 수집", 아니면 "12월 20일 수집". 모르면 null. */
export function collectedLabel(iso: string | null | undefined, nowMs: number): string | null {
  const time = iso ? Date.parse(iso) : NaN;
  if (!iso || Number.isNaN(time)) return null;
  const day = kstDate(time);
  if (day === kstDate(nowMs)) return `오늘 ${kstClock(iso)} 수집`;
  const [, month, date] = day.split('-').map(Number);
  return `${month}월 ${date}일 수집`;
}

/** 시간표가 없는 상태의 안내 문구. 시간표가 있으면 null. */
export function timetableNotice(data: RailStationTimetableResponse): string | null {
  if (data.status === 'not_collected') return '아직 이 노선의 시간표를 수집하지 않았습니다.';
  if (data.status === 'unlinked') return '이 노선은 공식 시간표와 연결되지 않았습니다.';
  if (data.status === 'day_unresolved' || data.basis === 'calendar_unavailable')
    return '오늘 운행 요일(평일·토요일·휴일)을 확인하지 못했습니다.';
  if (data.basis === 'overnight_unresolved') return '심야 시간에는 시간표를 보여 주지 않습니다.';
  if (data.groups.length === 0) {
    return data.collection_status === 'no_data'
      ? '제공기관이 이 노선의 시간표를 주지 않습니다.'
      : '오늘 시간표가 없습니다.';
  }
  return null;
}

/**
 * 시간표를 보일 수 있는 역 — 머리글의 노선 표시와 방향 카드(`StationTimetables`)가 함께 쓴다. 일반철도·KTX 노선은 역
 * 하나의 시간표 원천이 없어 서버가 `timetable_supported=false`로 주고, 여기서 빠진다.
 */
export function stationLines(card: FeatureDetailCard | null | undefined) {
  if (card?.kind !== 'place' || card.station_timetable_available !== true) return null;
  const ref = card.transport_ref;
  if (ref?.kind !== 'rail_station') return null;
  const lines = timetableLines(ref.lines);
  return lines.length > 0 ? { initialLineKey: ref.anchor_identity_key, lines } : null;
}
