import { kstClock, kstDate } from './transportClock';
import { collectedLabel } from './stationTimetable';
import type { FeatureDetailCard, FerryDeparture, FerryTimetableResponse } from '@pinvi/schemas';

/** 여객선 항구 시간표 칸(ADR-086)의 화면 계산. 시각과 날짜는 모두 한국 시간이다. */

/** 고를 수 있는 날 수(오늘 포함). 서버도 이 범위만 받는다. */
const TIMETABLE_DAYS = 7;
const DAY_MS = 86_400_000;
const WEEKDAYS = '일월화수목금토';

/** 목적지 하나의 오늘 배. */
export interface FerryIsland {
  name: string;
  /** 아직 떠나지 않은 배(이른 순). 비어 있으면 오늘 남은 배가 없다. */
  left: { time: string; at: number }[];
  /** 떠날 시각이 남은 배 가운데 예보가 결항이라고 한 배(이른 순). `left`에는 넣지 않는다. */
  cancelled: { time: string; at: number; reason: string | null }[];
  /** 다음 배의 요금. 모르면 null. */
  fare: number | null;
}

/** 예보가 결항이라고 한 배만 결항이다. 모르는 배(`unknown`)는 결항으로도 정상 운항으로도 적지 않는다. */
export const isCancelled = ({ forecast_status: status }: FerryDeparture): boolean =>
  status === 'not_operating';

/** 목적지별 오늘 배 — 다음 배가 이른 순이고, 결항만 남은 곳, 남은 배가 없는 곳 차례다. */
export function ferryIslands(departures: readonly FerryDeparture[], nowMs: number): FerryIsland[] {
  const islands = new Map<string, FerryIsland>();
  for (const departure of departures) {
    const at = Date.parse(departure.departure_time);
    for (const { port_name: name, fare_krw: fare } of departure.destinations) {
      const island = islands.get(name) ?? { name, left: [], cancelled: [], fare: null };
      islands.set(name, island);
      if (at <= nowMs) continue;
      const time = kstClock(departure.departure_time);
      if (isCancelled(departure)) {
        island.cancelled.push({ time, at, reason: departure.forecast_reason });
        continue;
      }
      if (island.left.length === 0) island.fare = fare;
      island.left.push({ time, at });
    }
  }
  const rank = ({ left, cancelled }: FerryIsland) => (left[0] ? 0 : cancelled[0] ? 1 : 2);
  const next = ({ left, cancelled }: FerryIsland) => (left[0] ?? cancelled[0])?.at ?? 0;
  return [...islands.values()].sort((a, b) => rank(a) - rank(b) || next(a) - next(b));
}

/** "46,000원". 자료에 요금이 없으면 "요금 정보 없음"(0원이 아니다). */
export function fareLabel(fare: number | null): string {
  return fare === null ? '요금 정보 없음' : `${fare.toLocaleString('ko-KR')}원`;
}

/** "14:30 · 17:00", 세 편이 넘으면 "… 외 2편". */
function timesLabel(boats: readonly { time: string }[]): string {
  const shown = boats.slice(0, 3).map(({ time }) => time);
  const rest = boats.length - shown.length;
  return `${shown.join(' · ')}${rest > 0 ? ` 외 ${rest}편` : ''}`;
}

/** 다음 배 뒤의 배 — "이후 14:30 · 17:00". 없으면 "오늘 마지막 배". */
export function laterLabel(later: readonly { time: string }[]): string {
  return later.length === 0 ? '오늘 마지막 배' : `이후 ${timesLabel(later)}`;
}

/** 결항한 배의 시각과 사유 — "12:00 · 13:00 (풍랑주의보)". 사유가 없으면 시각만. */
export function cancelledLabel(cancelled: FerryIsland['cancelled']): string {
  const reasons = [...new Set(cancelled.flatMap(({ reason }) => (reason ? [reason] : [])))];
  return `${timesLabel(cancelled)}${reasons.length > 0 ? ` (${reasons.join(', ')})` : ''}`;
}

/** 결항이 있는 날에만 — "결항은 오늘 07:07에 받은 예보". 받은 시각을 모르면 "결항은 운항예보 기준". */
export function forecastLabel(
  { departures, forecast_collected_at: at }: FerryTimetableResponse,
  nowMs: number,
): string | null {
  if (!departures.some(isCancelled)) return null;
  const label = collectedLabel(at, nowMs);
  return label ? `결항은 ${label.replace(' 수집', '')}에 받은 예보` : '결항은 운항예보 기준';
}

/** 전체 시간표에서 고를 날 — "오늘 23일(수)", "내일 24일(목)", "25일(금)". */
export function ferryDays(nowMs: number): { date: string; label: string }[] {
  return Array.from({ length: TIMETABLE_DAYS }, (_, index) => {
    const date = kstDate(nowMs + index * DAY_MS);
    const day = new Date(`${date}T00:00:00Z`);
    const prefix = ['오늘 ', '내일 '][index] ?? '';
    return { date, label: `${prefix}${day.getUTCDate()}일(${WEEKDAYS[day.getUTCDay()]})` };
  });
}

/** 언제 받은 시간표인가. 오래됐으면 "3일 전에 받은 시간표(12월 20일)", 아니면 "오늘 06:10 수집". */
export function ferryCollectedLabel(
  { collected_at: collectedAt, stale }: FerryTimetableResponse,
  nowMs: number,
): string | null {
  const label = collectedLabel(collectedAt, nowMs);
  if (!label || !stale || !collectedAt) return label;
  const day = kstDate(Date.parse(collectedAt));
  const ago = Math.round((Date.parse(kstDate(nowMs)) - Date.parse(day)) / DAY_MS);
  return ago > 0 ? `${ago}일 전에 받은 시간표(${label.replace(' 수집', '')})` : label;
}

/** 오늘 탈 배가 없을 때의 말. 남은 배가 있으면 null. */
export function ferryEmptyLabel(
  first: FerryIsland | undefined,
  anyCancelled: boolean,
  allCancelled: boolean,
): string | null {
  if (!first) return '오늘은 등록된 배편이 없어요.';
  if (first.left.length > 0) return null;
  if (allCancelled) return '오늘 배가 모두 결항이에요.';
  if (first.cancelled.length > 0) return '오늘 남은 배가 모두 결항이에요.';
  return anyCancelled ? '오늘 남은 배가 없어요.' : '오늘 배가 모두 떠났어요.';
}

export function ferryCancelNotice(anyCancelled: boolean, allCancelled: boolean): string {
  if (allCancelled) return '다시 운항하는지는 선사에 확인해 주세요.';
  return anyCancelled
    ? '결항 표시가 없는 배도 출발 전에 선사에 확인해 주세요.'
    : '결항은 출발 전에 선사에 확인해 주세요.';
}

/** 배 시간표를 물을 수 있는 여객선 항구의 키. 아니면 null. */
export function ferryPortKey(card: FeatureDetailCard | null | undefined) {
  if (card?.kind !== 'place' || card.ferry_timetable_available !== true) return null;
  return card.transport_ref?.kind === 'ferry_port' ? card.transport_ref.port_key : null;
}
