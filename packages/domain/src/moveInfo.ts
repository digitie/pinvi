import type {
  AirportBus,
  AirportDepartureGate,
  AirportDepartureResponse,
  FerryDeparture,
  FerryFacility,
  FerryNotice,
  FerryRoute,
  FerryRouteStop,
  ParkLot,
  ParkLots,
} from '@pinvi/schemas';
import { kstClock, kstDate } from './transportClock';

/** 공항 출발 수속과 버스, 항구 항로와 시설, 국립공원 주차장의 화면 계산과 문구. 웹과 앱이 함께 쓴다. */

const MINUTE = 60_000;
const STALE_MS = 15 * MINUTE;
const HIDE_MS = 60 * MINUTE;
/** 제공기관의 시계가 조금 빠를 수 있다. 이보다 앞선 시각은 믿지 않는다. */
const AHEAD_MS = 10 * MINUTE;

type Observed = { observed_at: string | null; collected_at: string | null; is_stale: boolean };
export type Seen = { stale: boolean; label: string };

/** "14:05 기준". 15분이 지나면 "34분 전 값"이고, 1시간이 지났거나 기준 시각을 모르면 보이지 않는다(null). */
export function seenAt(value: Observed, nowMs: number): Seen | null {
  const iso = value.observed_at ?? value.collected_at;
  const at = Date.parse(iso ?? '');
  const age = nowMs - at;
  if (iso === null || !(age <= HIDE_MS && age >= -AHEAD_MS)) return null;
  const stale = value.is_stale || age > STALE_MS;
  return {
    stale,
    label: stale ? `${Math.max(1, Math.round(age / MINUTE))}분 전 값` : `${kstClock(iso)} 기준`,
  };
}

/** "체크인~신분확인" → "체크인 → 신분 확인". */
const sectionName = (name: string) =>
  name.replace('신분확인', '신분 확인').replace('보안검색', '보안 검색').replace('~', ' → ');
/** 걸리는 시간의 합에 들어 있지 않은 구간. */
const AFTER_BOARDING = /^탑승~/;

const TERMINALS = { T1: '제1여객터미널', T2: '제2여객터미널' } as const;
type Gate = AirportDepartureGate & { seen: Seen };
const gateMinutes = (gate: Gate) => (gate.wait_over_limit ? Infinity : gate.wait_minutes);

/** 터미널마다 가장 짧은 출국장. 스마트패스 전용과 대기를 모르는 곳은 빼고 고른다. */
function shortestGates(gates: Gate[]) {
  return (['T1', 'T2'] as const).flatMap((terminal) => {
    const [first] = gates
      .filter((gate) => gate.terminal === terminal && !gate.smart_pass_only)
      .filter((gate) => gateMinutes(gate) !== null)
      .sort((a, b) => gateMinutes(a)! - gateMinutes(b)!);
    return first ? [{ ...first, label: TERMINALS[terminal] }] : [];
  });
}

/** 화면에 낼 출발 수속. 보일 값이 하나도 없으면 null이고 칸을 만들지 않는다. */
export function departureView(data: AirportDepartureResponse, nowMs: number) {
  const gates = data.departure_gates.flatMap((gate) => {
    const seen = seenAt(gate, nowMs);
    return seen ? [{ ...gate, seen }] : [];
  });
  if (gates.length > 0) {
    // 가장 오래된 출국장의 시각을 적는다. 더 새로운 것처럼 보이지 않게 한다.
    const time = (gate: Gate) => Date.parse(gate.observed_at ?? gate.collected_at ?? '');
    const oldest = gates.reduce((a, b) => (time(b) < time(a) ? b : a));
    return { kind: 'gates' as const, gates, shortest: shortestGates(gates), seen: oldest.seen };
  }
  const { congestion, process_time: process } = data;
  const level = congestion?.overall_label && seenAt(congestion, nowMs);
  const time = process && process.operating !== false && seenAt(process, nowMs);
  const cells = [
    ...(level ? [{ label: '혼잡도', value: congestion!.overall_label!, seen: level }] : []),
    ...(time && process.total_seconds
      ? [{ label: '체크인부터 탑승까지', value: aboutMinutes(process.total_seconds), seen: time }]
      : []),
  ];
  if (cells.length === 0) return null;
  const sections = (time ? process.sections : []).flatMap(({ name, seconds }) => {
    if (seconds === null || AFTER_BOARDING.test(name)) return [];
    const label = level ? congestion!.sections.find((row) => row.name === name)?.label : null;
    return [
      {
        name: sectionName(name),
        value: [label, aboutMinutes(seconds)].filter(Boolean).join(' · '),
      },
    ];
  });
  return { kind: 'domestic' as const, cells, sections };
}
export type DepartureView = NonNullable<ReturnType<typeof departureView>>;

export const aboutMinutes = (seconds: number) => `약 ${Math.max(1, Math.round(seconds / 60))}분`;
export const gateWait = (gate: AirportDepartureGate) =>
  gate.wait_over_limit
    ? '60분 넘음'
    : gate.wait_minutes === null
      ? '모름'
      : `${gate.wait_minutes}분`;
export const gateName = (gate: AirportDepartureGate) =>
  `${gate.terminal === 'T1' ? '제1' : '제2'} · ${gate.name}`;
export const gateHours = (gate: AirportDepartureGate) =>
  [gate.operating_hours, gate.smart_pass_only && '스마트패스 전용'].filter(Boolean).join(' · ');
/** "3번 출국장 서쪽이 가장 짧아요". */
export function shortestLabel(name: string) {
  const last = name.charCodeAt(name.length - 1) - 0xac00;
  const closed = last >= 0 && last < 11_172 && last % 28 > 0;
  return `${name}${closed ? '이' : '가'} 가장 짧아요`;
}

export const busHours = ({ first_time: first, last_time: last }: AirportBus) =>
  [first && `첫차 ${first}`, last && `막차 ${last}`].filter(Boolean).join(' · ');
const won = (fare: number) => `${fare.toLocaleString('ko-KR')}원`;
/** 펼친 노선의 줄. 자료에 없는 것은 줄을 만들지 않는다. */
export const busFacts = (bus: AirportBus) =>
  (
    [
      ['타는 곳', bus.boarding_location],
      ['간격', bus.interval],
      [
        '요금',
        [
          bus.cash_fare !== null && `현금 ${won(bus.cash_fare)}`,
          bus.card_fare !== null && `카드 ${won(bus.card_fare)}`,
        ]
          .filter(Boolean)
          .join(' · '),
      ],
      ['문의', bus.contact],
    ] as const
  ).filter((row): row is [(typeof row)[0], string] => !!row[1]);
/** 다니는 노선은 찾은 것만, 운행 중지로 안내된 노선은 따로. */
export function busBoard(buses: readonly AirportBus[], q: string) {
  const word = q.trim();
  return {
    running: buses.filter(
      (bus) =>
        !bus.suspended &&
        [bus.name, bus.category, bus.route, bus.boarding_location].some((text) =>
          text?.includes(word),
        ),
    ),
    stopped: buses.filter((bus) => bus.suspended),
  };
}

/** "1월 2일". */
const monthDay = (iso: string) => {
  const [, month, day] = kstDate(Date.parse(iso)).split('-').map(Number);
  return `${month}월 ${day}일`;
};
/** `2024-10-20` → "2024년 10월 20일". */
export const longDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
};
/** "1월 2일 수집 · 출처: 한국공항공사". */
export const collectedFrom = (iso: string | null, provider: string) =>
  [iso && `${monthDay(iso)} 수집`, `출처: ${provider}`].filter(Boolean).join(' · ');

export const carsLabel = (cars: number | null) =>
  cars == null ? null : cars === 0 ? '차량은 싣지 않아요' : `차량 ${cars}대까지 싣는 배`;
/** 시간표 아래의 안내. 그날 배에 차량이나 예약 정보가 하나도 없으면 null이다. */
export function vesselNote(departures: readonly FerryDeparture[]): string | null {
  const cars = departures.some((row) => row.vehicle_capacity != null);
  const booking = departures.some((row) => row.booking_url != null);
  if (!cars && !booking) return null;
  const sources = [cars && '한국해양교통안전공단(차량)', booking && '경상북도(예약처)'];
  return [
    cars && '차량 대수는 배에 실을 수 있는 최대예요. 남은 자리는 선사에 확인해 주세요.',
    `출처: ${sources.filter(Boolean).join(', ')}`,
  ]
    .filter(Boolean)
    .join(' ');
}
export const noticeView = (notice: FerryNotice) => ({
  title: notice.title.replace('여객선 운임 지원', '뱃삯 지원'),
  note: `${notice.provider} 누리집 · ${longDate(notice.checked_on)} 확인`,
});

export const routeName = (route: FerryRoute) =>
  route.licensed_route_name ?? route.services[0]?.name ?? '이름 없는 항로';
/** 한쪽 길에서만 서는 항구에 붙이는 말. 원천이 적지 않았으면 붙이지 않는다. */
export const stopNote = ({ stops_forward: go, stops_reverse: back }: FerryRouteStop) =>
  go && back === false ? '갈 때만' : back && go === false ? '올 때만' : null;
/** 들르는 항구가 있는 항로를, 최근에 다닌 기록이 있는 것과 모르는 것으로 나눈다. */
export function routeBoard(routes: readonly FerryRoute[]) {
  const shown = routes.filter((route) => route.services.some((row) => row.stops.length > 0));
  return {
    known: shown.filter((route) => route.recently_operated),
    unknown: shown.filter((route) => !route.recently_operated),
  };
}
const sailings = (count: number | null) => (count === null ? '모름' : String(count));
/** 달마다의 계획과 운항. `202612` → "2026년 12월". 계획이나 운항을 모르는 달은 뺀다. */
export const monthRows = (route: FerryRoute) =>
  route.monthly
    .filter((row) => row.planned_sailings !== null && row.operated_sailings !== null)
    .map((row) => ({
      month: `${row.month.slice(0, 4)}년 ${Number(row.month.slice(4))}월`,
      planned: sailings(row.planned_sailings),
      operated: sailings(row.operated_sailings),
      weather: sailings(row.weather_cancellations),
    }));
/** 항로마다 같은 시설이 되풀이된다. 적을 것이 같으면 한 번만 보인다. */
export function facilityRows(facilities: readonly FerryFacility[]) {
  const rows = facilities.flatMap((row) => {
    const facts = [
      [
        '대합실',
        [
          row.facility_type,
          row.facility_capacity !== null && `${row.facility_capacity.toLocaleString('ko-KR')}명`,
        ]
          .filter(Boolean)
          .join(' · '),
      ],
      ['매표소', row.ticket_office],
      ['접안 시설', row.berth_type],
    ].filter((fact): fact is [string, string] => !!fact[1]);
    return facts.length > 0 ? [{ key: JSON.stringify(facts), facts }] : [];
  });
  return [...new Map(rows.map((row) => [row.key, row])).values()];
}
export const facilityDate = (facilities: readonly FerryFacility[]) =>
  facilities.find((row) => row.reference_date)?.reference_date ?? null;

export const lotSpaces = ({ capacity, large_spaces: large, small_spaces: small }: ParkLot) =>
  [
    capacity !== null && `모두 ${capacity}면`,
    [large !== null && `대형 ${large}`, small !== null && `소형 ${small}`]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join(' · ');
/** "전남 구례군". 시·도와 시·군·구가 모두 같아야 같은 곳이다. */
const areaOf = (address: string | null | undefined) =>
  address?.trim().split(/\s+/).slice(0, 2).join(' ') || null;
/** 주소가 같은 시·군인 곳을 앞에 둔다. 거리는 모른다(자료에 좌표가 없다). 같은 곳이 없으면 `near`가 false다. */
export function lotOrder(lots: readonly ParkLot[], address: string | null | undefined) {
  const area = areaOf(address);
  const near = lots.filter((lot) => area !== null && areaOf(lot.address) === area);
  return {
    near: near.length > 0 && near.length < lots.length,
    lots: [...near, ...lots.filter((lot) => !near.includes(lot))],
  };
}
export const lotsTitle = ({ park_name: name, items }: ParkLots) =>
  `${name ? `${name.replace(/국립공원$/, '')}국립공원 ` : '국립공원 '}주차장 ${items.length}곳`;
export const lotsSource = ({ reference_date: date }: ParkLots) =>
  [date && `${longDate(date)} 기준`, '출처: 국립공원공단'].filter(Boolean).join(' · ');

export const MOVE_TEXT = {
  lotNote: '주소가 같은 시·군인 곳부터 보여 줘요.',
  staleNote: '흐린 값은 지금과 다를 수 있어요.',
  gateNote:
    '보안 검색과 출국 심사까지 더한 시간이고 일부는 공항이 어림한 값이에요. 가장 짧은 곳은 스마트패스 전용을 빼고 골라요.',
  busNote:
    '시각과 간격은 제공기관이 적은 글이에요. 오래된 안내가 섞여 있으니 타기 전에 운수사에 확인해 주세요.',
  busSuspended: '지금도 쉬는지는 운수사에 확인해 주세요.',
  routeNote: '최근 1년 안에 다닌 기록이 있는 항로예요. 오늘 다니는지는 시간표에서 확인해 주세요.',
  routeUnknownNote: '오늘 다니는지는 시간표에서 확인해 주세요.',
  monthNote: '계획보다 적게 다닌 이유가 모두 날씨는 아니에요.',
} as const;
