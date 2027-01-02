/**
 * 내 차 화면과 여행 일정의 차 카드가 함께 쓰는 문구와 규칙(`docs/integrations/my-car.md`).
 *
 * - 값은 차가 시동을 끌 때 보낸 것이다. 실시간이 아니므로 늘 기준 시각을 함께 적는다.
 * - 오지 않은 값을 없음이나 정상으로 적지 않는다.
 * - 거리는 직선거리다. 갈 수 있다고도, 못 간다고도 적지 않는다.
 */

import type {
  CarFuelType,
  CarKind,
  CarVehicle,
  CarWarnings,
  MyCar,
  TripViewDay,
} from '@pinvi/schemas';
import { geoCandidateAddressLabel } from './manualPoi';
import { kstClock, kstDate } from './transportClock';
import { extractCoord } from './tripMapPoints';

const DAY_MS = 86_400_000;

export const CAR_FUEL_LABELS: Readonly<Record<CarFuelType, string>> = {
  gasoline: '휘발유',
  premium_gasoline: '고급유',
  diesel: '경유',
  lpg: 'LPG',
};

const CHARGING_LABELS = {
  unplugged: '충전기 연결 안 됨',
  plugged: '충전기 연결됨',
  charging: '충전 중',
} as const;

const WARNING_LABELS: Readonly<Record<Exclude<keyof CarWarnings, 'incomplete'>, string>> = {
  low_fuel: '연료 부족',
  tire_pressure: '타이어 공기압',
  lamp: '등화 장치',
  smart_key_battery: '스마트키 배터리',
  washer_fluid: '워셔액 부족',
  brake_oil: '브레이크 오일',
  engine_oil: '엔진 오일',
};

/** 기름을 넣는 차인가. 기름 종류를 고르고 주유소를 찾는다. */
export const carUsesFuel = (kind: CarKind) =>
  kind === 'gas' || kind === 'hybrid' || kind === 'phev';

/** 배터리 잔량을 보여 줄 차인가. */
export const carHasBattery = (kind: CarKind) => kind === 'ev' || kind === 'phev';

/** "오늘 08:12 기준", "어제 19:40 기준", "12월 30일 19:40 기준". */
export function carReadingTime(at: string | null, nowMs: number): string {
  const ms = at == null ? Number.NaN : Date.parse(at);
  if (Number.isNaN(ms)) return '기준 시각 확인 안 됨';
  const day = kstDate(ms);
  const [year, month, date] = day.split('-').map(Number);
  const label =
    day === kstDate(nowMs)
      ? '오늘'
      : day === kstDate(nowMs - DAY_MS)
        ? '어제'
        : `${kstDate(nowMs).startsWith(`${year}-`) ? '' : `${year}년 `}${month}월 ${date}일`;
  return `${label} ${kstClock(new Date(ms).toISOString())} 기준`;
}

export const carKm = (km: number) => `${km.toLocaleString('ko-KR')}km`;

export function carChargingText(car: CarVehicle): string {
  return car.charging ? CHARGING_LABELS[car.charging.state] : '확인 안 됨';
}

/** 켜진 경고등의 이름과 모르는 것이 있는지. 모두 꺼졌다고 온 때만 "없음"이다. */
export function carWarningText(warnings: CarWarnings): {
  text: string;
  tone: 'on' | 'off' | 'unknown';
} {
  const keys = Object.keys(WARNING_LABELS) as (keyof typeof WARNING_LABELS)[];
  const on = keys.filter((key) => warnings[key] === true).map((key) => WARNING_LABELS[key]);
  const unknown = warnings.incomplete || keys.some((key) => warnings[key] === null);
  if (on.length)
    return { text: [...on, ...(unknown ? ['일부 확인 안 됨'] : [])].join(', '), tone: 'on' };
  return unknown ? { text: '확인 안 됨', tone: 'unknown' } : { text: '없음', tone: 'off' };
}

/** 배터리 막대를 주의 색으로 칠할 만큼 적은가. */
export const CAR_BATTERY_LOW = 20;

/** 두 좌표 사이 직선거리(km, 지구를 공으로 본다). */
export function straightLineKm(
  a: { lon: number; lat: number },
  b: { lon: number; lat: number },
): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 그날 장소를 차례로 이은 직선거리의 합(km). 좌표가 있는 장소가 두 곳이 안 되면 null. */
export function dayStraightKm(day: Pick<TripViewDay, 'pois'>): number | null {
  const coords = day.pois.flatMap((poi) => extractCoord(poi.feature) ?? []);
  if (coords.length < 2) return null;
  return coords.slice(1).reduce((sum, coord, i) => sum + straightLineKm(coords[i]!, coord), 0);
}

/** 차 카드를 보일 날인가 — 그 날짜의 당일과 전날(한국 날짜). */
export function isCarCardDay(
  day: Pick<TripViewDay, 'effective_date' | 'date'>,
  nowMs: number,
): boolean {
  const date = day.effective_date ?? day.date;
  return date != null && (date === kstDate(nowMs) || date === kstDate(nowMs + DAY_MS));
}

/** 충전소를 찾을 지역 — 그날 마지막 장소의 시·군·구. 주소를 모르면 빈 글자다. */
export function dayRegion(day: Pick<TripViewDay, 'pois'>): string {
  for (const { feature } of [...day.pois].reverse()) {
    if (!feature || typeof feature !== 'object') continue;
    const label = geoCandidateAddressLabel({ ...(feature as object), name: null }) ?? '';
    const region = label.split(/\s+/).find((part, i) => i > 0 && /^[가-힣]+[시군구]$/.test(part));
    if (region) return region;
  }
  return '';
}

export interface CarDayCard {
  /** short는 직선거리 합이 주행 가능 거리보다 길다는 뜻이다. */
  tone: 'plain' | 'short' | 'unknown';
  title: string;
  lines: string[];
  /** 주의 카드의 단추. 수소차처럼 찾아 줄 곳이 없으면 null. */
  action: { target: 'ev' | 'fuel'; label: string } | null;
}

/** 대표 차와 그날 장소로 만든 카드. 보일 것이 없으면 null. */
export function carDayCard(
  myCar: MyCar | null | undefined,
  day: Pick<TripViewDay, 'pois' | 'effective_date' | 'date'>,
  nowMs: number,
): CarDayCard | null {
  const car = myCar?.state === 'active' ? myCar.cars.find((item) => item.is_primary) : undefined;
  if (!car || !isCarCardDay(day, nowMs)) return null;
  const km = dayStraightKm(day);
  const distance =
    km == null ? null : `이날 장소 사이 직선거리 ${km < 1 ? '1km 미만' : carKm(Math.round(km))}`;
  if (!car.range) {
    return {
      tone: 'unknown',
      title: '주행 가능 거리 없음',
      lines: [distance ? `${car.name}, ${distance}` : car.name],
      action: null,
    };
  }
  const time = carReadingTime(car.range.at, nowMs);
  if (km != null && km > car.range.km) {
    const action = car.kind === 'ev' ? 'ev' : carUsesFuel(car.kind) ? 'fuel' : null;
    return {
      tone: 'short',
      title:
        action === 'ev'
          ? '도중에 충전해야 할 수 있습니다'
          : action === 'fuel'
            ? '도중에 주유해야 할 수 있습니다'
            : '주행 가능 거리가 모자랄 수 있습니다',
      lines: [`${car.name} 주행 가능 ${carKm(car.range.km)}, ${time}`, distance!],
      action: action && { target: action, label: action === 'ev' ? '충전소 보기' : '주유소 보기' },
    };
  }
  return {
    tone: 'plain',
    title: `주행 가능 ${carKm(car.range.km)}`,
    lines: [distance ? `${car.name}, ${distance}` : car.name, time],
    action: null,
  };
}

/** 현대자동차에서 돌아온 까닭별 문구. */
export function carConnectErrorText(code: string): string {
  return code === 'denied'
    ? '연결을 취소했습니다.'
    : '연결 시간이 지났습니다. 처음부터 다시 연결해 주세요.';
}

/** 차 카드 위나 자리에 적는 문구. 차 목록을 받은 적이 없으면 차가 없다고 하지 않는다. */
export function carListText({
  problem,
  read_at: readAt,
  cars,
}: Pick<MyCar, 'problem' | 'read_at' | 'cars'>): { text: string; warning: boolean } | null {
  const text = problemText(problem, readAt != null);
  if (text) return { text, warning: true };
  if (cars.length) return null;
  return readAt == null
    ? { text: '차 정보를 아직 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.', warning: true }
    : { text: '블루링크에 등록한 차가 없습니다.', warning: false };
}

function problemText(problem: MyCar['problem'], read: boolean): string | null {
  if (problem === 'consent') return '현대자동차에서 차 정보 제공에 동의한 뒤 다시 읽어 주세요.';
  if (problem === 'unavailable')
    return read
      ? '새 값을 읽지 못했습니다. 마지막으로 읽은 값입니다.'
      : '현대자동차에서 차 정보를 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.';
  return null;
}
