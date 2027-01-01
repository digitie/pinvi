import type { MapLibreMap } from '@/components/map/vworldPrimitives';

export type MapPosition = { center: [number, number]; zoom: number };

/** 앱이 지도를 옮기는 방법. MapLibre의 카메라 옵션 가운데 도착할 자리를 정하는 것이다. */
type Move = {
  center?: readonly [number, number];
  zoom?: number;
  offset?: readonly [number, number];
  /** 화면에서 제자리에 둘 곳(단추로 확대·축소). */
  around?: { lng: number; lat: number };
};

/** MapLibre의 타일 한 장(px). */
const TILE = 512;

/** 왼쪽 패널과 아래 시트를 비켜 옮긴 뒤의 지도 가운데. */
export function shiftedCenter(
  [lng, lat]: readonly [number, number],
  zoom: number,
  offset: readonly [number, number],
  bearing: number,
): [number, number] {
  const world = TILE * 2 ** zoom;
  const turn = (bearing * Math.PI) / 180;
  const [x, y] = offset;
  const east = x * Math.cos(turn) - y * Math.sin(turn);
  const south = x * Math.sin(turn) + y * Math.cos(turn);
  const mercator =
    Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) + (south * 2 * Math.PI) / world;
  return [lng - (east * 360) / world, (Math.atan(Math.exp(mercator)) * 360) / Math.PI - 90];
}

/** 앱이 옮기는 중인 지도가 도착할 자리. 도착하거나 손으로 잡으면 지워진다. */
const goals = new WeakMap<MapLibreMap, MapPosition>();

function current(map: MapLibreMap): MapPosition {
  const { lng, lat } = map.getCenter();
  return { center: [lng, lat], zoom: map.getZoom() };
}

/** 이렇게 옮기면 도착할 자리. 패널을 비킨 거리까지 셈한다. */
export function destinationOf(map: MapLibreMap, move: Move): MapPosition {
  const from = current(map);
  const zoom = move.zoom ?? from.zoom;
  const bearing = () => map.getBearing?.() ?? 0;
  if (move.around) {
    const { around } = move;
    const at = map.project([around.lng, around.lat]);
    const middle = map.project(from.center);
    return {
      center: shiftedCenter(
        [around.lng, around.lat],
        zoom,
        [at.x - middle.x, at.y - middle.y],
        bearing(),
      ),
      zoom,
    };
  }
  const center = move.center ?? from.center;
  return {
    center: move.offset
      ? shiftedCenter(center, zoom, move.offset, bearing())
      : [center[0], center[1]],
    zoom,
  };
}

/** 보는 자리. 앱이 옮기는 중이면 지나가는 자리 대신 도착할 자리다. */
export function viewOf(map: MapLibreMap): MapPosition {
  return (map.isMoving() && goals.get(map)) || current(map);
}

/** 방금 시작한 이동이 도착할 자리를 적는다. 바로 옮겼으면 적을 것이 없다. */
export function rememberGoal(map: MapLibreMap, goal: () => MapPosition) {
  if (!map.isMoving?.()) return;
  const to = goal();
  goals.set(map, to);
  // 끝까지 갔거나, 손이나 다른 이동이 끊었다.
  map.once('moveend', () => {
    if (goals.get(map) === to) goals.delete(map);
  });
}

/** 지도를 움직이며 옮긴다. 바로 `flyTo`·`easeTo`를 부르면 그 사이에 연 장소가 지나가던 자리를 기억한다. */
export function moveMap(
  map: MapLibreMap,
  kind: 'flyTo' | 'easeTo',
  options: Move & { duration?: number },
  data?: { originalEvent: Event },
) {
  const to = options as Parameters<MapLibreMap['easeTo']>[0];
  if (data) map[kind](to, data);
  else map[kind](to);
  rememberGoal(map, () => destinationOf(map, options));
}

/** 지도를 `offset`픽셀만큼 민다. */
export function panMap(map: MapLibreMap, [x, y]: [number, number], duration: number) {
  map.panBy([x, y], { duration });
  rememberGoal(map, () => destinationOf(map, { offset: [-x, -y] }));
}
