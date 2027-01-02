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
import { FUEL_PRODUCT_CODE_BY_KEY } from './fuelStation';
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

/** 값이 비어 있는 까닭. 답을 받지 못한 것과 값이 없다고 답한 것을 나눈다. */
const missingText = (car: CarVehicle, item: CarVehicle['unread'][number]) =>
  car.unread.includes(item) ? '읽지 못했습니다' : '확인 안 됨';

export const carBatteryText = (car: CarVehicle) =>
  car.battery ? `${car.battery.percent}%` : missingText(car, 'battery');

export const carChargingText = (car: CarVehicle) =>
  car.charging ? CHARGING_LABELS[car.charging.state] : missingText(car, 'charging');

/** 주행 가능 거리가 비어 있을 때의 제목과 설명. */
export function carNoRangeText(car: Pick<CarVehicle, 'unread' | 'not_registered'>): {
  title: string;
  text: string;
} {
  if (car.not_registered)
    return {
      title: '콘솔에 등록하지 않은 차입니다',
      text: '현대자동차 개발자 콘솔에 이 차를 등록한 뒤 다시 읽어 주세요.',
    };
  return car.unread.includes('range')
    ? {
        title: '주행 가능 거리를 읽지 못했습니다',
        text: '현대자동차가 답하지 않았습니다. 잠시 뒤 다시 읽어 주세요.',
      }
    : {
        title: '주행 가능 거리 없음',
        text: '현대자동차가 값을 보내지 않았습니다. 오래 운행하지 않은 차는 값이 없을 수 있습니다. 차를 한 번 운행한 뒤 다시 읽어 주세요.',
      };
}

/**
 * 마지막 읽기에서 모든 값의 답을 받았는가. "다시 읽었습니다"는 이때만 알린다. 콘솔에 등록하지 않은 차는 따로 안내하므로 나머지 차만 본다.
 */
export function carReadInFull({ state, problem, reading, cars }: MyCar) {
  const known = cars.filter((car) => !car.not_registered);
  return (
    state === 'active' &&
    !problem &&
    !reading &&
    (known.length > 0 || cars.length === 0) &&
    known.every((car) => !car.unread.length && !car.warnings.incomplete)
  );
}

/** 연결하지 않은 상태. 끊은 뒤 화면에 넣는다. */
export const CAR_NOT_CONNECTED: MyCar = {
  state: 'not_connected',
  problem: null,
  read_at: null,
  reading: false,
  cars: [],
};
/** 다른 요청이 읽는 중일 때 새 값을 다시 물을 간격. */
export const CAR_READING_POLL_MS = 3_000;

/** 연결을 끊은 뒤의 안내. */
export const carDisconnectText = (revoked: boolean) =>
  revoked
    ? '연결을 끊고 차 정보를 지웠습니다.'
    : '차 정보는 모두 지웠습니다. 현대자동차 쪽 연결은 끊지 못해 남아 있을 수 있습니다.';

/** 연결을 마친 뒤의 안내. */
export const carConnectedText = (previousRevoked: boolean) =>
  previousRevoked
    ? '차를 연결했습니다.'
    : '차를 연결했습니다. 앞에 쓰던 연결은 끊지 못해 현대자동차에 남아 있을 수 있습니다.';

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

type Places = Pick<TripViewDay, 'pois'>;
type Dated = Pick<TripViewDay, 'effective_date' | 'date'>;
const dateOf = (day: Dated) => day.effective_date ?? day.date;

/** 장소를 차례로 이은 직선거리의 합(km). 좌표가 있는 장소가 두 곳이 안 되면 null. */
export function dayStraightKm({ pois }: Places): number | null {
  const coords = pois.flatMap((poi) => extractCoord(poi.feature) ?? []);
  if (coords.length < 2) return null;
  return coords.slice(1).reduce((sum, coord, i) => sum + straightLineKm(coords[i]!, coord), 0);
}

/** 차 카드를 보일 날인가 — 그 날짜의 당일과 전날(한국 날짜). */
export function isCarCardDay(day: Dated, nowMs: number): boolean {
  const date = dateOf(day);
  return date != null && (date === kstDate(nowMs) || date === kstDate(nowMs + DAY_MS));
}

/** 충전소 주소가 쓰는 시·도 이름과, 장소 주소에 남아 있는 줄인 이름과 옛 이름. */
const SIDO_ALIASES: Readonly<Record<string, readonly string[]>> = {
  서울특별시: ['서울', '서울시'],
  부산광역시: ['부산', '부산시'],
  대구광역시: ['대구', '대구시'],
  인천광역시: ['인천', '인천시'],
  대전광역시: ['대전', '대전시'],
  울산광역시: ['울산', '울산시'],
  세종특별자치시: ['세종', '세종시'],
  경기도: ['경기'],
  강원특별자치도: ['강원', '강원도'],
  충청북도: ['충북'],
  충청남도: ['충남'],
  전북특별자치도: ['전북', '전라북도'],
  전남광주통합특별시: ['전남광주', '전남', '전라남도', '광주', '광주광역시'],
  경상북도: ['경북'],
  경상남도: ['경남'],
  제주특별자치도: ['제주', '제주도'],
};
const SIDO = new Map(
  Object.entries(SIDO_ALIASES).flatMap(([name, others]) =>
    [name, ...others].map((alias) => [alias, name] as const),
  ),
);

/**
 * 충전소를 찾을 지역 — 그날 마지막 장소의 "시·도 시·군·구". 구 이름은 여러 시에 있어 시·도를 함께 넘긴다.
 * 마지막 장소의 주소를 모르면 빈 글자다. 앞 장소의 지역으로 넘겨짚지 않는다.
 */
export function dayRegion({ pois }: Places): string {
  const feature: unknown = pois.at(-1)?.feature;
  if (!feature || typeof feature !== 'object') return '';
  const label = geoCandidateAddressLabel({ ...feature, name: null }) ?? '';
  const [first = '', second = ''] = label.split(/\s+/);
  const sido = SIDO.get(first);
  if (!sido) return '';
  if (sido === '세종특별자치시' || !/^[가-힣]+[시군구]$/.test(second)) return sido;
  return `${second === '군위군' ? '대구광역시' : sido} ${second}`;
}

/** 그날 마지막 장소 둘레의 주유소를 고른 기름 종류로 보이는 Fuel 주소. 운영 주소가 아니거나 위치를 모르면 null. */
export function carFuelUrl(
  origin: string,
  { pois }: Places,
  fuelType: CarFuelType | null,
): string | null {
  const coord = extractCoord(pois.at(-1)?.feature);
  if (!coord || !origin.startsWith('https://pinvi.')) return null;
  const query = new URLSearchParams({
    latitude: String(coord.lat),
    longitude: String(coord.lon),
    ...(fuelType && { product: FUEL_PRODUCT_CODE_BY_KEY[fuelType] }),
  });
  return `${origin.replace('https://pinvi.', 'https://fuel.').replace(/\/$/, '')}/?${query}`;
}

export interface CarDayCard {
  /** short는 직선거리 합이 주행 가능 거리보다 길다는 뜻이다. */
  tone: 'plain' | 'short' | 'unknown';
  title: string;
  lines: string[];
  /** 주의 카드의 단추. 수소차처럼 찾아 줄 곳이 없으면 null. */
  action: { target: 'ev' | 'fuel'; label: string } | null;
}

/** 카드에 보일 차. */
export const primaryCar = (myCar: MyCar | null | undefined): CarVehicle | undefined =>
  myCar?.state === 'active' ? myCar.cars.find((item) => item.is_primary) : undefined;

/** 차로 이을 장소. 내일 일정은 오늘 일정을 달린 뒤이므로 오늘의 장소부터 잇는다. */
function carRoute(
  day: Places & Dated,
  days: readonly (Places & Dated)[],
  nowMs: number,
): Places & { label: string } {
  const today = kstDate(nowMs);
  const before =
    dateOf(day) === today
      ? []
      : days.filter((other) => dateOf(other) === today).flatMap((other) => other.pois);
  return before.length
    ? { pois: [...before, ...day.pois], label: '오늘과 내일 장소 사이' }
    : { pois: day.pois, label: '이날 장소 사이' };
}

function distanceText(km: number, { pois, label }: ReturnType<typeof carRoute>): string {
  const lost = pois.filter((poi) => !extractCoord(poi.feature)).length;
  return (
    `${label} 직선거리 ${km < 1 ? '1km 미만' : carKm(Math.round(km))}` +
    (lost ? `, 위치를 모르는 ${lost}곳은 뺐습니다` : '')
  );
}

/** 대표 차와 그날 장소로 만든 카드. `days`는 그 여행의 모든 날이다. 보일 것이 없으면 null. */
export function carDayCard(
  myCar: MyCar | null | undefined,
  day: Places & Dated,
  days: readonly (Places & Dated)[],
  nowMs: number,
): CarDayCard | null {
  const car = primaryCar(myCar);
  if (!car || !isCarCardDay(day, nowMs)) return null;
  const route = carRoute(day, days, nowMs);
  const km = dayStraightKm(route);
  const distance = km == null ? null : distanceText(km, route);
  if (!car.range) {
    return {
      tone: 'unknown',
      title: carNoRangeText(car).title,
      lines: [distance ? `${car.name}, ${distance}` : car.name],
      action: null,
    };
  }
  const time = carReadingTime(car.range.at, nowMs) + (myCar?.reading ? ', 새 값을 읽는 중' : '');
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

/** 차 카드 위나 자리에 적는 문구. 보일 값이 없으면 "마지막으로 읽은 값"이라고 하지 않는다. */
export function carListText({
  problem,
  read_at: readAt,
  reading,
  cars,
}: Omit<MyCar, 'state'>): { text: string; warning: boolean } | null {
  const shown = cars.filter((car) => car.range || car.odometer || car.battery || car.charging);
  const last = !shown.length
    ? ''
    : shown.length === cars.length
      ? ' 마지막으로 읽은 값입니다.'
      : ' 기준 시각이 있는 차의 값만 마지막으로 읽은 것입니다.';
  const again = last || ' 잠시 뒤 다시 읽어 주세요.';
  if (reading) return { text: `새 값을 읽는 중입니다.${last}`, warning: false };
  if (problem === 'consent')
    return { text: '현대자동차에서 차 정보 제공에 동의한 뒤 다시 읽어 주세요.', warning: true };
  if (problem === 'refused')
    return {
      text: `현대자동차가 로그인 확인을 거절했습니다.${last} 계속되면 연결을 끊고 다시 연결해 주세요.`,
      warning: true,
    };
  if (problem === 'unavailable')
    return {
      text: cars.length
        ? `새 값을 읽지 못했습니다.${again}`
        : '현대자동차에서 차 정보를 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.',
      warning: true,
    };
  const unread = cars.filter((car) => car.unread.length || car.warnings.incomplete);
  const unregistered = unread.filter((car) => car.not_registered);
  if (unregistered.length)
    return {
      text:
        `현대자동차 개발자 콘솔에 등록하지 않은 차는 값을 읽을 수 없습니다.` +
        (unregistered.length < unread.length ? ' 다른 차에도 읽지 못한 값이 있습니다.' : ''),
      warning: true,
    };
  if (unread.length)
    return { text: '읽지 못한 값이 있습니다. 잠시 뒤 다시 읽어 주세요.', warning: true };
  if (cars.length) return null;
  return readAt == null
    ? { text: '차 정보를 아직 읽지 못했습니다. 잠시 뒤 다시 읽어 주세요.', warning: true }
    : { text: '블루링크에 등록한 차가 없습니다.', warning: false };
}
