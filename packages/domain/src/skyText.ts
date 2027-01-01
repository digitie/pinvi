import {
  directionLabel,
  koreanMidnight,
  skyAt,
  skyDay,
  turnLabel,
  turnTo,
  type MoonPhase,
  type SkyBody,
  type SkyDay,
  type SkyPoint,
} from './sky';

// 해·달 화면의 문구와 구간. 웹과 앱이 같은 말과 같은 분을 보이게 여기 둔다.

/** 지도 위 해·달 선과 시간 막대의 색. 밝은 지도와 위성 지도에서 모두 흰 테두리와 함께 쓴다. */
export const SKY_COLORS = {
  sun: { path: '#f08a00', rise: '#d97a00', set: '#b0307f', dot: '#ffd23f' },
  moon: { path: '#5b6fb5', rise: '#2f6fb0', set: '#7a4bb0', dot: '#e6ebfa' },
  night: '#33415f',
  twilight: '#8fa9d3',
  golden: '#f2a33a',
  day: '#ffe48f',
  moonUp: '#b9c6ea',
  heading: '#1e88e5',
};
export const SKY_BODY_NAME = { sun: '해', moon: '달' } as const;
export const SKY_EVENT_NAME = {
  sun: { rise: '일출', set: '일몰' },
  moon: { rise: '월출', set: '월몰' },
} as const;
const KST = 9 * 3_600_000;
const DAY = 86_400_000;
const LAST_MINUTE = 1439;

export const koreanDay = (at: Date) => new Date(at.getTime() + KST).toISOString().slice(0, 10);
export const addSkyDays = (date: string, days: number) =>
  koreanDay(new Date(koreanMidnight(date).getTime() + days * DAY));
/**
 * 그날 0시부터 지난 분. 서버가 일출·일몰을 분으로 반올림하므로 똑같이 한다. 자정 직전 30초는 다음 날 0시로 넘기지 않고
 * 23:59로 둔다.
 */
export const minuteOf = (date: string, at: Date) => {
  const passed = at.getTime() - koreanMidnight(date).getTime();
  const minute = Math.round(passed / 60_000);
  return passed < DAY ? Math.min(minute, LAST_MINUTE) : minute;
};
/** 날짜를 고를 수 있는 범위 */
export const SKY_FIRST_DATE = '2000-01-01';
export const SKY_LAST_DATE = '2099-12-31';
/** 고를 수 있는 날짜인가. 연도를 다 쓰기 전의 '0002-08-14' 같은 값은 아니다. */
export const isSkyDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= SKY_FIRST_DATE && date <= SKY_LAST_DATE;
/** 지금의 한국 날짜와 분. 아직 오지 않은 분으로 올리지 않는다. */
export const skyNow = (now = new Date()) => {
  const at = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const date = koreanDay(at);
  return { date, minute: minuteOf(date, at) };
};
export const clampMinute = (minute: number) => Math.max(0, Math.min(LAST_MINUTE, minute));
export const skyClock = (minute: number) =>
  [Math.floor(minute / 60) % 24, minute % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
export const skyClockAt = (at: Date) => skyClock(minuteOf(koreanDay(at), at));
export const momentOf = (date: string, minute: number) =>
  new Date(koreanMidnight(date).getTime() + minute * 60_000);

/** '1월 16일 (토)'. 올해가 아니면 해도 적는다. */
export function skyDateLabel(date: string, today = koreanDay(new Date())) {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const week = '일월화수목금토'[new Date(date + 'T00:00:00Z').getUTCDay()];
  return `${year === Number(today.slice(0, 4)) ? '' : year + '년 '}${month}월 ${day}일 (${week})`;
}
export function skyDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? hours + '시간' : '', rest || !hours ? rest + '분' : ''].filter(Boolean).join(' ');
}

export type SkyPart = {
  key: string;
  label: string;
  note?: string;
  color: string;
  from: number;
  /** 없으면 한순간이다. */
  to?: number;
};

/** 해의 하루를 밝기로 나눈다. 시작하는 분 순서다. */
export function sunParts(day: SkyDay, date: string): SkyPart[] {
  const { rise, set, transit, light } = day;
  const minute = (at: Date | undefined, fallback: number) =>
    at ? clampMinute(minuteOf(date, at)) : fallback;
  if (!rise || !set) return [];
  const up = minute(rise.at, 0);
  const down = minute(set.at, LAST_MINUTE);
  const dawn = minute(light?.dawn, 0);
  const dusk = minute(light?.dusk, LAST_MINUTE);
  const morning = minute(light?.goldenEnd, up);
  const evening = minute(light?.goldenStart, down);
  const part = (
    key: string,
    label: string,
    color: string,
    from: number,
    to?: number,
    note?: string,
  ) => ({ key, label, color, from, to, note });
  return [
    part('dawn', '새벽빛', SKY_COLORS.twilight, dawn, up, '해 뜨기 전 하늘이 밝아집니다'),
    part(
      'rise',
      '일출, 아침 황금 시간',
      SKY_COLORS.golden,
      up,
      morning,
      '해 고도 6°까지의 부드러운 빛',
    ),
    part('day', '낮', SKY_COLORS.day, morning, evening),
    ...(transit
      ? [
          part(
            'noon',
            '남중',
            SKY_COLORS.day,
            minute(transit.at, 720),
            undefined,
            '해가 정남쪽에서 가장 높습니다',
          ),
        ]
      : []),
    part('golden', '저녁 황금 시간', SKY_COLORS.golden, evening, down, '해 고도 6°부터 일몰까지'),
    part(
      'dusk',
      '일몰 뒤 저녁빛',
      SKY_COLORS.twilight,
      down,
      dusk,
      '해가 진 뒤에도 하늘이 밝습니다',
    ),
    part(
      'night',
      '밤',
      SKY_COLORS.night,
      dusk,
      undefined,
      light?.astroDusk && koreanDay(light.astroDusk) === date
        ? '별 보기 좋은 완전한 어둠은 ' + skyClockAt(light.astroDusk) + '부터'
        : undefined,
    ),
  ];
}

/** 시간 막대의 색 칸. 0시부터 24시까지 빈틈없이 잇는다. */
export function trackOf(body: SkyBody, day: SkyDay, date: string) {
  const starts: { from: number; color: string }[] =
    body === 'sun'
      ? [
          { from: 0, color: SKY_COLORS.night },
          ...sunParts(day, date)
            .filter((part) => part.key !== 'noon')
            .map(({ from, color }) => ({ from, color })),
        ]
      : [
          { from: 0, color: day.path[0]!.altitude >= 0 ? SKY_COLORS.moonUp : SKY_COLORS.night },
          ...[
            ...(day.rise ? [{ from: minuteOf(date, day.rise.at), color: SKY_COLORS.moonUp }] : []),
            ...(day.set ? [{ from: minuteOf(date, day.set.at), color: SKY_COLORS.night }] : []),
          ].sort((a, b) => a.from - b.from),
        ];
  return starts.map((item, i) => ({ ...item, to: starts[i + 1]?.from ?? 1440 }));
}

export type SkyReading = {
  /** '아침 황금 시간', '달이 떠 있음' */
  phase: string;
  text: string;
  up: boolean;
  azimuth: number;
  altitude: number;
};

/** 뜨는 분과 지는 분에는 떠 있는 것으로 본다. 그날 뜨지도 지지도 않으면 알 수 없다. */
function isUp(minute: number, rise: number | undefined, set: number | undefined) {
  if (rise === undefined) return set === undefined ? undefined : minute <= set;
  if (set === undefined) return minute >= rise;
  return rise < set ? minute >= rise && minute <= set : minute <= set || minute >= rise;
}

/** 고른 시각에 해나 달이 어디 있는지 읽는다. */
export function readSky(
  body: SkyBody,
  day: SkyDay,
  date: string,
  minute: number,
  lat: number,
  lon: number,
): SkyReading {
  const name = SKY_BODY_NAME[body];
  const particle = body === 'sun' ? '가' : '이';
  const { azimuth, altitude } = skyAt(body, momentOf(date, minute), lat, lon);
  const rise = day.rise && minuteOf(date, day.rise.at);
  const set = day.set && minuteOf(date, day.set.at);
  const up = isUp(minute, rise, set) ?? altitude > 0;
  const text = up
    ? `${name}${body === 'sun' ? '는' : '은'} ${directionLabel(azimuth)}, 방위 ${Math.round(azimuth) % 360}°, 고도 ${Math.max(0, Math.round(altitude))}°`
    : rise !== undefined && minute < rise
      ? `${name} 뜨기 ${skyDuration(rise - minute)} 전`
      : set !== undefined && minute > set
        ? `${name}${particle} 진 지 ${skyDuration(minute - set)} 뒤`
        : `${name}${particle} 지평선 아래에 있습니다`;
  return { phase: phaseAt(body, day, date, minute, up), text, up, azimuth, altitude };
}

function phaseAt(body: SkyBody, day: SkyDay, date: string, minute: number, up: boolean) {
  if (body === 'moon') return up ? '달이 떠 있음' : '달이 없음';
  if (up && minute === (day.rise && minuteOf(date, day.rise.at))) return '아침 황금 시간';
  if (up && minute === (day.set && minuteOf(date, day.set.at))) return '저녁 황금 시간';
  const part = sunParts(day, date)
    .filter(({ key, from }) => key !== 'noon' && from <= minute)
    .at(-1);
  const names: Record<string, string> = { rise: '아침 황금 시간', dusk: '저녁빛' };
  return part ? (names[part.key] ?? part.label) : up ? '낮' : '밤';
}

/** '해까지 오른쪽으로 32°'. 떠 있지 않으면 곧 뜨는 쪽이나 진 쪽까지를 알린다. */
export function turnAt(
  body: SkyBody,
  day: SkyDay,
  date: string,
  minute: number,
  now: SkyReading,
  heading: number,
) {
  if (now.up) return turnLabel(body, heading, now.azimuth);
  const before = day.rise && minute < minuteOf(date, day.rise.at);
  const edge = before ? day.rise : day.set;
  if (!edge) return null;
  const name = SKY_BODY_NAME[body] + (before ? ' 뜨는 쪽' : ' 진 쪽');
  const turn = Math.round(turnTo(heading, edge.azimuth));
  if (Math.abs(turn) <= 5) return name + '을 보고 있습니다';
  return `${name}까지 ${turn > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.abs(turn)}°`;
}

/** 도착 예정이 있으면 그 시각, 오늘이면 지금, 아니면 해 뜨는 때를 먼저 보인다. */
export function firstMoment(
  date: string | null,
  arrival: string | null,
  lat: number,
  lon: number,
  now = new Date(),
) {
  const at = arrival ? new Date(arrival) : null;
  if (at && Number.isFinite(at.getTime()) && (!date || koreanDay(at) === date)) {
    const day = koreanDay(at);
    return { date: day, minute: minuteOf(day, at), arrival: at };
  }
  const today = skyNow(now);
  const day = date ?? today.date;
  if (day === today.date) return { ...today, arrival: null };
  const sun: SkyPoint | undefined = skyDay('sun', day, lat, lon).rise;
  return { date: day, minute: sun ? minuteOf(day, sun.at) : 720, arrival: null };
}

/** '일출 18분 전에 도착' */
export function arrivalText(rise: Date, arrival: Date) {
  const before = Math.round(rise.getTime() / 60_000) - Math.round(arrival.getTime() / 60_000);
  if (before === 0) return '일출에 맞춰 도착';
  return `일출 ${skyDuration(Math.abs(before))} ${before > 0 ? '전' : '뒤'}에 도착`;
}

/** 화면 아래에 늘 적는다. */
export const SKY_GROUND_NOTE =
  '평평한 땅을 기준으로 계산합니다. 산이나 건물에 가리면 실제로는 더 늦게 보이고 더 일찍 사라집니다.';
export const SKY_YEAR_NOTE =
  '노란 띠는 한 해 동안 해가 지나는 자리입니다. 가운데에 가까울수록 해가 높습니다.';
/** 보는 방향을 내 위치가 아니라 장소에 그렸을 때 */
export const SKY_AT_PLACE_NOTE = '이 장소에 섰을 때 기준입니다.';
/** 나침반 값이 오지 않거나(silent) 정확하지 않을 때(low) */
export const HEADING_NOTE = {
  silent: '방향을 아직 읽지 못했습니다. 휴대폰을 조금 돌려도 그대로면 방향 센서가 없는 기기입니다.',
  low: '방향이 정확하지 않습니다. 휴대폰을 8자로 움직여 주세요.',
} as const;

/** 지도에 선과 함께 적는 뜨고 지는 때. 달이 그날 지지 않으면 다음 날 지는 쪽을 그린다. */
export function skyEnds(body: SkyBody, day: SkyDay) {
  const names = SKY_EVENT_NAME[body];
  const colors = SKY_COLORS[body];
  const end = (key: 'rise' | 'set', point: SkyPoint | undefined, when = '') =>
    point
      ? [{ ...point, color: colors[key], label: `${names[key]} ${when}${skyClockAt(point.at)}` }]
      : [];
  return [
    ...end('rise', day.rise),
    ...(day.set ? end('set', day.set) : end('set', day.nextDaySet, '다음 날 ')),
  ];
}

/** 눌러서 바로 가는 시각들. 그날 없는 일은 때가 없다. */
export function skyMoments(body: SkyBody, day: SkyDay): { label: string; at?: Date }[] {
  const names = SKY_EVENT_NAME[body];
  return [
    { label: names.rise, at: day.rise?.at },
    { label: '남중', at: day.transit?.at },
    ...(body === 'sun' ? [{ label: '황금 시간', at: day.light?.goldenStart }] : []),
    { label: names.set, at: day.set?.at },
  ];
}

/** '05:10~05:38', '19:47 이후', '12:29' */
export const skyPartTime = ({ key, from, to }: SkyPart) =>
  skyClock(from) + (to !== undefined ? '~' + skyClock(to) : key === 'night' ? ' 이후' : '');

/** 달이 그날 뜨거나 지지 않는 까닭을 알린다. 둘 다 있으면 빈 글이다. */
export const moonDayNote = (day: SkyDay) =>
  [
    day.rise ? '' : '이날은 달이 뜨지 않습니다.',
    day.set ? '' : '이날은 달이 지지 않습니다.',
    day.nextDaySet ? `이날 뜬 달은 다음 날 ${skyClockAt(day.nextDaySet.at)}에 집니다.` : '',
  ]
    .filter(Boolean)
    .join(' ');

/** 달의 모양 옆에 적는 것 */
export function moonFacts(phase: MoonPhase) {
  const when = (at: Date) => skyDateLabel(koreanDay(at)) + ' ' + skyClockAt(at);
  return [
    { label: '밝은 면', value: Math.round(phase.fraction * 100) + '%' },
    { label: '월령', value: phase.age.toFixed(1) + '일' },
    { label: '거리', value: Math.round(phase.distanceKm).toLocaleString('ko-KR') + 'km' },
    { label: '다음 보름', value: when(phase.nextFull) },
    { label: '다음 삭', value: when(phase.nextNew) },
  ];
}
