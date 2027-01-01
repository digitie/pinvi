// 해와 달의 방향 계산. 외부 요청 없이 좌표와 시각만으로 구한다.
// 해는 NOAA/Meeus 식으로 서버(`astral`)의 일출·일몰과 같은 값을 내고, 달은 Meeus 47장의 주요 항을 쓴다.
// 방위는 진북 0°에서 시계 방향, 고도는 대기 굴절을 넣지 않은 값이다. 산과 건물은 따지지 않는다.

export type SkyBody = 'sun' | 'moon';

export interface SkyPosition {
  /** 진북 0°, 시계 방향 [0, 360) */
  azimuth: number;
  /** 지평선 0°, 관측 지점에서 본 중심의 고도 */
  altitude: number;
}

export interface SkyPoint extends SkyPosition {
  at: Date;
}

/** 해의 밝기 구간. 극지방처럼 그 고도를 지나지 않는 날은 빠진다. */
export interface SunLight {
  /** 완전한 어둠이 끝난다(고도 -18°) */
  astroDawn?: Date;
  /** 새벽빛이 시작된다(고도 -6°) */
  dawn?: Date;
  /** 아침 황금 시간이 끝난다(고도 6°) */
  goldenEnd?: Date;
  /** 저녁 황금 시간이 시작된다(고도 6°) */
  goldenStart?: Date;
  /** 저녁빛이 끝난다(고도 -6°) */
  dusk?: Date;
  /** 완전한 어둠이 시작된다(고도 -18°) */
  astroDusk?: Date;
}

export interface SkyDay {
  /** 그 한국 날짜 안에 뜨고 지는 시각. 그날 일어나지 않으면 없다(달은 그런 날이 한 달에 한 번쯤 있다). */
  rise?: SkyPoint;
  set?: SkyPoint;
  /** 가장 높이 오는 때(남중) */
  transit?: SkyPoint;
  /** 그날 뜬 달이 다음 날 질 때의 월몰. 그날 안에 지면 없다. */
  nextDaySet?: SkyPoint;
  /** 0시부터 24시까지 10분 간격에 뜨고 지는 순간을 더한 점. 지평선 아래도 들어 있다. */
  path: SkyPoint[];
  /** 해일 때만 있다 */
  light?: SunLight;
}

export type MoonPhaseName =
  '삭' | '초승달' | '상현달' | '차오르는 달' | '보름달' | '기우는 달' | '하현달' | '그믐달';

export interface MoonPhase {
  /** 밝은 면의 비율 0..1 */
  fraction: number;
  /** 지난 삭부터 지난 날수 */
  age: number;
  /** 해와 달의 황경 차이 [0, 360). 0 삭, 90 상현, 180 보름, 270 하현 */
  angle: number;
  name: MoonPhaseName;
  /** 지구 중심에서 달 중심까지(km) */
  distanceKm: number;
  nextFull: Date;
  nextNew: Date;
}

const RAD = Math.PI / 180;
const MINUTE = 60_000;
const DAY = 86_400_000;
const EARTH_RADIUS_KM = 6378.14;
const MOON_RADIUS_KM = 1737.4;
const AU_KM = 149_597_870.7;
/** 지구 자전이 느려져 생긴 시각 차이(2020년대 약 69초) */
const DELTA_T = 69_000;
/** 해 윗부분이 지평선에 닿는 고도. 서버 astral의 반지름·굴절 보정과 같게 맞췄다. */
const SUN_HORIZON = -0.78911;
const HORIZON_REFRACTION = 34 / 60;

const sin = (degrees: number) => Math.sin(degrees * RAD);
const cos = (degrees: number) => Math.cos(degrees * RAD);
const tan = (degrees: number) => Math.tan(degrees * RAD);
const wrap360 = (degrees: number) => ((degrees % 360) + 360) % 360;
const wrap180 = (degrees: number) => wrap360(degrees + 180) - 180;
const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));
const centuries = (ms: number) => (ms / DAY + 2440587.5 - 2451545) / 36525;

function sunBase(ms: number) {
  const t = centuries(ms);
  const meanLongitude = wrap360(280.46646 + t * (36000.76983 + 0.0003032 * t));
  const anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const center =
    sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    sin(2 * anomaly) * (0.019993 - 0.000101 * t) +
    sin(3 * anomaly) * 0.000289;
  const node = 125.04 - 1934.136 * t;
  const longitude = meanLongitude + center - 0.00569 - 0.00478 * sin(node);
  const obliquity =
    23 +
    (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 +
    0.00256 * cos(node);
  const y = tan(obliquity / 2) ** 2;
  return {
    longitude: wrap360(longitude),
    node,
    obliquity,
    distanceKm:
      (AU_KM * (1.000001018 * (1 - eccentricity ** 2))) /
      (1 + eccentricity * cos(anomaly + center)),
    declination: Math.asin(sin(obliquity) * sin(longitude)) / RAD,
    /** 균시차(분) */
    equation:
      (4 / RAD) *
      (y * sin(2 * meanLongitude) -
        2 * eccentricity * sin(anomaly) +
        4 * eccentricity * y * sin(anomaly) * cos(2 * meanLongitude) -
        0.5 * y * y * sin(4 * meanLongitude) -
        1.25 * eccentricity ** 2 * sin(2 * anomaly)),
  };
}

function horizontal(hourAngle: number, declination: number, lat: number): SkyPosition {
  return {
    altitude:
      Math.asin(
        clampUnit(sin(lat) * sin(declination) + cos(lat) * cos(declination) * cos(hourAngle)),
      ) / RAD,
    azimuth: wrap360(
      Math.atan2(sin(hourAngle), cos(hourAngle) * sin(lat) - tan(declination) * cos(lat)) / RAD +
        180,
    ),
  };
}

function sunPosition(ms: number, lat: number, lon: number): SkyPosition {
  const base = sunBase(ms);
  const utcMinutes = (((ms / MINUTE) % 1440) + 1440) % 1440;
  return horizontal((utcMinutes + base.equation + 4 * lon) / 4 - 180, base.declination, lat);
}

// Meeus 표 47.A·47.B의 주요 항: [D, M, M', F, 황경(백만분의 1도), 거리(m)]
const MOON_LONGITUDE = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322],
  [2, -2, 0, 0, 2236, -9884],
] as const;
// [D, M, M', F, 황위(백만분의 1도)]
const MOON_LATITUDE = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
] as const;

/** 지구 중심에서 본 달의 황경·황위·거리 */
function moonBase(ms: number) {
  const t = centuries(ms + DELTA_T);
  const meanLongitude = 218.3164477 + t * (481267.88123421 - 0.0015786 * t);
  const d = 297.8501921 + t * (445267.1114034 - 0.0018819 * t);
  const m = 357.5291092 + t * 35999.0502909;
  const moonAnomaly = 134.9633964 + t * (477198.8675055 + 0.0087414 * t);
  const f = 93.272095 + t * (483202.0175233 - 0.0036539 * t);
  const e = 1 - t * (0.002516 + 0.0000074 * t);
  const weight = (sunTerm: number) => e ** Math.abs(sunTerm);
  let longitude = 0;
  let distance = 0;
  for (const [cd, cm, cn, cf, cl, cr] of MOON_LONGITUDE) {
    const angle = cd * d + cm * m + cn * moonAnomaly + cf * f;
    longitude += cl * weight(cm) * sin(angle);
    distance += cr * weight(cm) * cos(angle);
  }
  let latitude = 0;
  for (const [cd, cm, cn, cf, cb] of MOON_LATITUDE) {
    latitude += cb * weight(cm) * sin(cd * d + cm * m + cn * moonAnomaly + cf * f);
  }
  return {
    longitude: wrap360(meanLongitude + longitude / 1e6 - 0.00478 * sin(125.04 - 1934.136 * t)),
    latitude: latitude / 1e6,
    distanceKm: 385000.56 + distance / 1000,
  };
}

function moonLocal(ms: number, lat: number, lon: number) {
  const { longitude, latitude, distanceKm } = moonBase(ms);
  const { obliquity } = sunBase(ms);
  const rightAscension =
    Math.atan2(sin(longitude) * cos(obliquity) - tan(latitude) * sin(obliquity), cos(longitude)) /
    RAD;
  const declination =
    Math.asin(
      clampUnit(sin(latitude) * cos(obliquity) + cos(latitude) * sin(obliquity) * sin(longitude)),
    ) / RAD;
  const sidereal = 280.46061837 + 360.98564736629 * (ms / DAY + 2440587.5 - 2451545) + lon;
  const hourAngle = wrap180(sidereal - rightAscension);
  const center = horizontal(hourAngle, declination, lat);
  // 달은 가까워서 땅 위에서 보면 지구 중심에서 볼 때보다 최대 1° 낮다.
  const altitude =
    Math.atan2(sin(center.altitude) - EARTH_RADIUS_KM / distanceKm, cos(center.altitude)) / RAD;
  return {
    position: { azimuth: center.azimuth, altitude },
    hourAngle,
    horizon: -HORIZON_REFRACTION - Math.asin(MOON_RADIUS_KM / distanceKm) / RAD,
  };
}

/** 그 시각에 해나 달이 있는 쪽 */
export function skyAt(body: SkyBody, at: Date, lat: number, lon: number): SkyPosition {
  return body === 'sun'
    ? sunPosition(at.getTime(), lat, lon)
    : moonLocal(at.getTime(), lat, lon).position;
}

/** 한국 날짜 'YYYY-MM-DD'의 0시 */
export function koreanMidnight(date: string): Date {
  return new Date(`${date}T00:00:00+09:00`);
}

/** [from, to]에서 값이 0을 지나는 때. 부호가 바뀌지 않으면 없다. */
function crossing(from: number, to: number, value: (ms: number) => number): number | undefined {
  const start = value(from);
  const end = value(to);
  if (start < 0 === end < 0) return undefined;
  let a = from;
  let b = to;
  for (let i = 0; i < 30; i += 1) {
    const middle = (a + b) / 2;
    if (value(middle) < 0 === start < 0) a = middle;
    else b = middle;
  }
  return (a + b) / 2;
}

const STEP = 10 * MINUTE;

function sunDay(start: number, lat: number, lon: number): Omit<SkyDay, 'path'> {
  const noonAt = (ms: number) => start + (720 - 4 * (lon - 135) - sunBase(ms).equation) * MINUTE;
  const noon = noonAt(noonAt(start + DAY / 2));
  const at = (ms: number): SkyPoint => ({ at: new Date(ms), ...sunPosition(ms, lat, lon) });
  const above = (degrees: number) => (ms: number) => sunPosition(ms, lat, lon).altitude - degrees;
  const morning = (degrees: number) => crossing(noon - DAY / 2, noon, above(degrees));
  const evening = (degrees: number) => crossing(noon, noon + DAY / 2, above(degrees));
  const when = (ms: number | undefined) => (ms === undefined ? undefined : new Date(ms));
  const rise = morning(SUN_HORIZON);
  const set = evening(SUN_HORIZON);
  return {
    ...(rise === undefined ? {} : { rise: at(rise) }),
    ...(set === undefined ? {} : { set: at(set) }),
    transit: at(noon),
    light: {
      astroDawn: when(morning(-18)),
      dawn: when(morning(-6)),
      goldenEnd: when(morning(6)),
      goldenStart: when(evening(6)),
      dusk: when(evening(-6)),
      astroDusk: when(evening(-18)),
    },
  };
}

function moonDay(start: number, lat: number, lon: number): Omit<SkyDay, 'path'> {
  const at = (ms: number): SkyPoint => ({
    at: new Date(ms),
    ...moonLocal(ms, lat, lon).position,
  });
  const above = (ms: number) => {
    const moon = moonLocal(ms, lat, lon);
    return moon.position.altitude - moon.horizon;
  };
  const day: Omit<SkyDay, 'path'> = {};
  for (let ms = start; ms < start + DAY; ms += STEP) {
    const edge = crossing(ms, ms + STEP, above);
    if (edge !== undefined && edge < start + DAY) {
      if (above(ms) < 0) day.rise ??= at(edge);
      else day.set ??= at(edge);
    }
    const before = moonLocal(ms, lat, lon).hourAngle;
    const after = moonLocal(ms + STEP, lat, lon).hourAngle;
    if (before < 0 && after >= 0) {
      day.transit ??= at(ms + (STEP * -before) / (after - before));
    }
  }
  if (day.rise && !(day.set && day.set.at > day.rise.at)) {
    for (let ms = start + DAY; ms < start + 2 * DAY && !day.nextDaySet; ms += STEP) {
      const edge = above(ms) >= 0 ? crossing(ms, ms + STEP, above) : undefined;
      if (edge !== undefined) day.nextDaySet = at(edge);
    }
  }
  return day;
}

/** 한국 날짜 하루의 해나 달 */
export function skyDay(body: SkyBody, date: string, lat: number, lon: number): SkyDay {
  const start = koreanMidnight(date).getTime();
  const day = body === 'sun' ? sunDay(start, lat, lon) : moonDay(start, lat, lon);
  const path: SkyPoint[] = [];
  for (let ms = start; ms <= start + DAY; ms += STEP) {
    const at = new Date(ms);
    path.push({ at, ...skyAt(body, at, lat, lon) });
  }
  for (const edge of [day.rise, day.set]) if (edge) path.push(edge);
  path.sort((a, b) => a.at.getTime() - b.at.getTime());
  return { ...day, path };
}

/** 하루의 길에서 지평선 위만 이어진 조각으로 나눈다. 달은 하루에 두 조각일 수 있다. */
export function visibleArcs(day: SkyDay): SkyPoint[][] {
  const startsUp =
    day.rise && day.set
      ? day.set.at < day.rise.at
      : day.set !== undefined || (!day.rise && (day.path[0]?.altitude ?? -1) >= 0);
  const arcs: SkyPoint[][] = [];
  let arc: SkyPoint[] | undefined = startsUp ? [] : undefined;
  for (const point of day.path) {
    if (point === day.rise) arc = [];
    arc?.push(point);
    if (point === day.set && arc) {
      arcs.push(arc);
      arc = undefined;
    }
  }
  if (arc) arcs.push(arc);
  return arcs.filter((points) => points.length > 1);
}

/** 해와 달의 황경 차이 */
const elongation = (ms: number) => wrap360(moonBase(ms).longitude - sunBase(ms).longitude);
const SYNODIC_MONTH = 29.530588853;

/** `ms`에 가까운, 황경 차이가 `target`인 때 */
function phaseNear(ms: number, target: number): number {
  let at = ms;
  for (let i = 0; i < 8; i += 1) {
    at -= (wrap180(elongation(at) - target) / 360) * SYNODIC_MONTH * DAY;
  }
  return at;
}

function phaseAfter(ms: number, target: number): number {
  const ahead = wrap360(target - elongation(ms));
  const at = phaseNear(ms + (ahead / 360) * SYNODIC_MONTH * DAY, target);
  return at > ms ? at : phaseNear(at + SYNODIC_MONTH * DAY, target);
}

function phaseName(angle: number): MoonPhaseName {
  const near = (target: number) => Math.abs(wrap180(angle - target)) < 6.5;
  if (near(0)) return '삭';
  if (near(90)) return '상현달';
  if (near(180)) return '보름달';
  if (near(270)) return '하현달';
  if (angle < 90) return '초승달';
  if (angle < 180) return '차오르는 달';
  return angle < 270 ? '기우는 달' : '그믐달';
}

/** 그 시각의 달 모양과 다음 보름·삭 */
export function moonPhase(at: Date): MoonPhase {
  const ms = at.getTime();
  const moon = moonBase(ms);
  const sun = sunBase(ms);
  const angle = elongation(ms);
  const separation = Math.acos(clampUnit(cos(moon.latitude) * cos(angle)));
  const phaseAngle = Math.atan2(
    sun.distanceKm * Math.sin(separation),
    moon.distanceKm - sun.distanceKm * Math.cos(separation),
  );
  let lastNew = phaseNear(ms - (angle / 360) * SYNODIC_MONTH * DAY, 0);
  if (lastNew > ms) lastNew = phaseNear(lastNew - SYNODIC_MONTH * DAY, 0);
  return {
    fraction: (1 + Math.cos(phaseAngle)) / 2,
    age: (ms - lastNew) / DAY,
    angle,
    name: phaseName(angle),
    distanceKm: moon.distanceKm,
    nextFull: new Date(phaseAfter(ms, 180)),
    nextNew: new Date(phaseAfter(ms, 0)),
  };
}

/** 보는 쪽에서 목표 방위까지 도는 각도. 오른쪽이 +, 왼쪽이 - (-180..180) */
export function turnTo(heading: number, azimuth: number): number {
  return wrap180(azimuth - heading);
}

const DIRECTIONS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'] as const;

/** 방위를 '남동쪽'처럼 여덟 쪽으로 읽는다 */
export function directionLabel(azimuth: number): string {
  return `${DIRECTIONS[Math.round(wrap360(azimuth) / 45) % 8]}쪽`;
}

/** '해까지 오른쪽으로 32°'. 5° 안이면 정면으로 본다. */
export function turnLabel(body: SkyBody, heading: number, azimuth: number): string {
  const turn = Math.round(turnTo(heading, azimuth));
  if (Math.abs(turn) <= 5) return body === 'sun' ? '해가 정면입니다' : '달이 정면입니다';
  const name = body === 'sun' ? '해' : '달';
  return `${name}까지 ${turn > 0 ? '오른쪽' : '왼쪽'}으로 ${Math.abs(turn)}°`;
}

/**
 * 나침반이 가리키는 자북과 진북의 차이(편각). 동쪽이 +라서 `진북 기준 = 자북 기준 + 편각`이다.
 * 나침반 센서가 자북 기준 값만 줄 때 쓴다. 한국 둘레에서만 맞는 WMM2025 근사식이다.
 */
export function magneticDeclination(lat: number, lon: number, at: Date): number {
  const years = (at.getTime() - Date.UTC(2027, 0, 1)) / DAY / 365.25;
  const y = Math.max(32, Math.min(40, lat)) - 36;
  const x = Math.max(123, Math.min(133, lon)) - 128;
  return (
    -8.65687 -
    0.2892 * y -
    0.06578 * x -
    0.0032 * x * y -
    0.00047 * y * y +
    0.01031 * x * x -
    0.03996 * years
  );
}
