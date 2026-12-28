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
