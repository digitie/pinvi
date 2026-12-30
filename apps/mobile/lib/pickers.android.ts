import { requireNativeModule } from 'expo';

type PinviRange = {
  pick(start: number | null, end: number | null): Promise<[number, number] | null>;
  pickDay(title: string, day: number | null): Promise<number | null>;
  pickTime(title: string, hour: number, minute: number): Promise<[number, number] | null>;
};
const native = () => requireNativeModule<PinviRange>('PinviRange');

// MaterialDatePicker는 한국 시간대에서도 각 날짜를 UTC 자정으로 전달한다.
function utcDay(value: string) {
  const time = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(time) && isoDay(time) === value ? time : null;
}

function isoDay(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

/** 기간을 고른다. 취소하면 null이다. */
export async function pickRange(start: string, end: string): Promise<[string, string] | null> {
  const days = await native().pick(utcDay(start), utcDay(end));
  return days && [isoDay(days[0]), isoDay(days[1])];
}

/** 하루를 고른다(YYYY-MM-DD). 취소하면 null이다. */
export async function pickDay(title: string, value: string): Promise<string | null> {
  const day = await native().pickDay(title, utcDay(value));
  return day === null ? null : isoDay(day);
}

/** 시각을 고른다(HH:mm). 취소하면 null이다. */
export async function pickTime(title: string, value: string): Promise<string | null> {
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '09:00';
  const time = await native().pickTime(title, Number(valid.slice(0, 2)), Number(valid.slice(3)));
  return time && time.map((part) => String(part).padStart(2, '0')).join(':');
}
