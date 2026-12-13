import { tripWeekday } from '@/lib/tripDateLabels';

const MONTH_DAY = new Intl.DateTimeFormat('ko-KR', {
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

/** 일자 머리글의 월·일(연도 없음) — `12월 25일`. 날짜가 없거나 잘못되면 null. */
export function tripDayMonthDay(value: string | null | undefined): string | null {
  if (!value || !tripWeekday(value)) return null;
  return MONTH_DAY.format(new Date(value));
}

/** 일자 머리글 날짜 + 요일 — `12월 25일 (금)`. 일자 탭의 접근 가능한 이름에도 쓴다. */
export function tripDayHeadingText(value: string | null | undefined): string | null {
  const monthDay = tripDayMonthDay(value);
  const weekday = tripWeekday(value ?? null);
  if (!monthDay || !weekday) return null;
  return `${monthDay} (${weekday.label})`;
}
