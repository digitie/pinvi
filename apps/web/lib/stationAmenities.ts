import type { RailStationAmenity, RailStationAmenityItem } from '@pinvi/schemas';

/** 먼저 보이는 시설. 나머지는 접어 둔다. */
const COMMON = ['elevator', 'toilet', 'nursing_room', 'customer_center', 'wheelchair_charger'];
const NUMBER = /^\d+$/;

const joined = (parts: readonly (string | null | undefined | false)[], separator = ' · ') =>
  parts.filter(Boolean).join(separator);

/** `지하` + `1` → `지하 1층`. 숫자가 아닌 층은 원문 그대로다. */
function floorLabel(ground?: string | null, floor?: string | null): string {
  return joined([ground, floor && (NUMBER.test(floor) ? `${floor}층` : floor)], ' ');
}

function gateLabel(gate?: string | null): string | null {
  if (gate === '내부') return '개찰구 안';
  if (gate === '외부') return '개찰구 밖';
  return gate || null;
}

/** 운행하지 않는다는 뜻의 원문. 처음 보는 값은 뜻을 짐작하지 않고 표시하지 않는다. */
const STOPPED = ['미운행', '비운행', '미운행/철거', '휴지중(철거예정)'];
const isStopped = ({ operation_status: status }: RailStationAmenityItem) =>
  status != null && STOPPED.includes(status);

/** 원본 파일을 만든 때의 상태라 지금 멈췄다고 쓰지 않는다. */
export const STOPPED_LABEL = '자료 기준 미운행';

export interface AmenityPlace {
  title: string;
  detail: string;
  stopped: boolean;
}

/** 수량의 단위. 환승주차장은 주차면, 자전거 보관소는 보관할 수 있는 대수다. */
const QUANTITY_UNIT: Partial<Record<string, string>> = {
  transfer_parking: '면',
  bicycle_rack: '대',
};

/** 시설 하나를 위치 한 줄과 설명 한 줄로 바꾼다. 원문에 없는 것은 쓰지 않는다. */
export function amenityPlace(item: RailStationAmenityItem, code: string): AmenityPlace {
  const exit = item.exit_number === '-' ? null : item.exit_number;
  const [title = '위치 자료 없음', ...rest] = [
    item.facility_name,
    joined([
      gateLabel(item.gate),
      joined(
        [floorLabel(item.ground, item.floor), floorLabel(item.end_ground, item.end_floor)],
        ' ↔ ',
      ),
    ]),
    joined([item.location, item.end_location], ' ↔ '),
    exit && NUMBER.test(exit) ? `${exit}번 출구` : exit,
  ].filter((part): part is string => Boolean(part));
  const detail = joined([
    ...rest,
    item.direction,
    item.kind,
    item.capacity && (NUMBER.test(item.capacity) ? `${item.capacity}인승` : item.capacity),
    item.quantity &&
      (NUMBER.test(item.quantity)
        ? `${item.quantity}${QUANTITY_UNIT[code] ?? '개'}`
        : item.quantity),
    item.operating_hours,
    item.fee && `요금 ${item.fee}`,
    item.phone_number,
  ]);
  return { title, detail, stopped: isStopped(item) };
}

/** 시설마다의 위치. 같은 설명이 여럿이면 몇 번째인지를 key에 붙인다. */
export function amenityPlaces({ code, items }: RailStationAmenity) {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const place = amenityPlace(item, code);
    const text = `${place.title}|${place.detail}`;
    const nth = (seen.get(text) ?? 0) + 1;
    seen.set(text, nth);
    return { ...place, key: `${text}|${nth}` };
  });
}

/** 접힌 줄의 한마디. 운행하지 않는 곳이 있으면 펼치지 않아도 알 수 있게 덧붙인다. */
export function amenitySummary({ items }: RailStationAmenity): string {
  const stopped = items.filter(isStopped).length;
  return joined([
    placesSummary(items),
    stopped > 0 && (items.length > 1 ? `${stopped}곳은 ${STOPPED_LABEL}` : STOPPED_LABEL),
  ]);
}

/** 화장실은 개찰구 안팎, 한 곳뿐이면 층, 그 밖은 곳 수. */
function placesSummary(items: readonly RailStationAmenityItem[]): string {
  if (items.length === 0) return '자료 없음';
  const inside = items.filter((item) => item.gate === '내부').length;
  const outside = items.filter((item) => item.gate === '외부').length;
  if (inside + outside === items.length)
    return `개찰구 ${joined([inside > 0 && `안 ${inside}곳`, outside > 0 && `밖 ${outside}곳`], ', ')}`;
  const [only] = items;
  const floor =
    items.length === 1 && only && !only.end_floor && floorLabel(only.ground, only.floor);
  return floor || `${items.length}곳`;
}

/** 화면에 보일 시설. 이 역의 자료가 하나도 없으면 null이다. */
export function shownAmenities(amenities: readonly RailStationAmenity[]) {
  const listed = amenities.filter((amenity) => amenity.items.length > 0);
  if (listed.length === 0) return null;
  const common = COMMON.flatMap((code) => amenities.find((amenity) => amenity.code === code) ?? []);
  return {
    common,
    rest: amenities.filter((amenity) => !COMMON.includes(amenity.code)),
    /** 시설마다 기준일이 달라 가장 이른 날을 쓴다. */
    referenceDate: listed.flatMap((amenity) => amenity.reference_date ?? []).sort()[0] ?? null,
  };
}

/** `2025-12-31` → `2025년 12월 31일`. */
export function referenceDateLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}
