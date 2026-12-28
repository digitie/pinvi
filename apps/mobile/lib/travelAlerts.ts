import { PushNotificationDataSchema } from '@pinvi/schemas';
export const kinds: Record<string, string> = {
  departure_brief: '출발 전 날씨',
  departure: '출발 전 날씨',
  daily_brief: '일간 일정',
  daily: '일간 일정',
  weekly_digest: '주간 요약',
  weekly: '주간 요약',
  weather_alert: '기상특보',
  weather: '기상특보',
  trip_created: '여행 생성',
  trip_invitation: '동행 초대',
  trip_join_approved: '참여 승인',
  trip_join_declined: '참여 거절',
  manual: '일정 공유',
  manual_trip: '전체 일정',
  manual_day: '하루 일정',
  test: '연결 테스트',
  push_test: '연결 테스트',
};
export function validDate(date: unknown): date is string {
  return (
    typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date
  );
}
export function validTrip(id: unknown): id is string {
  return typeof id === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id);
}
export function parseTap(data: Record<string, unknown>) {
  const result = PushNotificationDataSchema.safeParse(data);
  if (!result.success) return null;
  const tap = result.data;
  if (
    !Object.hasOwn(kinds, tap.kind) ||
    !/^[-\w]{1,128}$/.test(tap.event_id) ||
    (tap.day_index && (!tap.trip_id || tap.day_index.length > 5)) ||
    (tap.date && !tap.day_index)
  )
    return null;
  return tap;
}

export function visitPeriods(times: string[]) {
  const hours = times.flatMap((time) =>
    Array.from(time.matchAll(/\b([01]?\d|2[0-3]):[0-5]\d/g), (m) => Number(m[1])),
  );
  return { morning: hours.some((h) => h < 12), afternoon: hours.some((h) => h >= 12) };
}

export function weatherLink(path: unknown, date: unknown) {
  const match =
    typeof path === 'string' ? /^\/trips\/([^/]+)\/weather\/([1-9]\d{0,4})$/.exec(path) : null;
  if (!match || !validTrip(match[1]) || !validDate(date)) return null;
  return `/trips/${match[1]}/weather/${match[2]}?date=${date}` as const;
}
