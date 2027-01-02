import type { HeritageZoneLines } from '@pinvi/domain';
import type { MapLibreMap } from '@/components/map/vworldPrimitives';
import { type MapPosition, moveMap, shiftedCenter, viewOf } from '@/lib/mapDestination';
import { coveredTop, fitLeftInset } from '@/lib/mapFitPadding';
import type { Rect } from '@/lib/popupClearance';

/** 구역과 가리는 것 사이. 구역의 이름이 선 바깥 위아래에 놓일 자리다. */
const GAP = 28;
/** 구역을 놓을 폭과 높이가 이보다 좁으면 지도를 옮기지 않는다. 눕힌 휴대전화가 그렇다. */
const MIN_ROOM = 80;
const MAX_ZOOM = 18;
/** 가장 크게 보일 때의 절반보다 작으면 옮긴다. */
const SMALL = 1;
/** 상세의 요약 높이(공용 `DetailSheet`의 기본값 45dvh). 전체 높이로 올려 둔 동안에 쓴다. */
const SHEET_SHARE = 0.45;
/** 셈의 반올림으로 다시 옮기지 않게 봐주는 거리(px). */
const SLACK = 2;
/** 줌 0의 세계 폭(px). */
const WORLD = 512;

type Size = { width: number; height: number };

/** 회전한 화면의 축으로 본 구역의 상자(줌 0의 px). 아래가 양수다. */
function zoneBox(lines: HeritageZoneLines, turn: number): Rect {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const line of [lines.designated, lines.buffer]) {
    for (const point of line?.geometry.coordinates.flat() ?? []) {
      const [x, y] = onScreen(point, turn);
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  }
  return box;
}

function onScreen([lon, lat]: readonly [number, number], turn: number): [number, number] {
  const east = (lon * WORLD) / 360;
  const south = (-Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * WORLD) / (2 * Math.PI);
  return [
    east * Math.cos(turn) + south * Math.sin(turn),
    south * Math.cos(turn) - east * Math.sin(turn),
  ];
}

/** 구역이 `area`에 모두 들어오는 자리. 지금 자리에서 이미 모두, 충분히 크게 보이면 `null`이다. */
export function zoneView(
  lines: HeritageZoneLines,
  area: Rect,
  size: Size,
  from: MapPosition,
  bearing = 0,
): MapPosition | null {
  const turn = (bearing * Math.PI) / 180;
  const box = zoneBox(lines, turn);
  const room = { x: area.right - area.left, y: area.bottom - area.top };
  if (!(box.right >= box.left) || room.x < MIN_ROOM || room.y < MIN_ROOM) return null;
  const zoom = Math.min(
    MAX_ZOOM,
    Math.log2(Math.min(room.x / (box.right - box.left), room.y / (box.bottom - box.top))),
  );

  const [x, y] = onScreen(from.center, turn);
  const scale = 2 ** from.zoom;
  const seen =
    (box.left - x) * scale + size.width / 2 >= area.left - SLACK &&
    (box.right - x) * scale + size.width / 2 <= area.right + SLACK &&
    (box.top - y) * scale + size.height / 2 >= area.top - SLACK &&
    (box.bottom - y) * scale + size.height / 2 <= area.bottom + SLACK;
  if (seen && zoom - from.zoom <= SMALL) return null;

  // 상자의 가운데가 `area`의 가운데에 오는 지도의 가운데.
  const offset = [
    (area.left + area.right - size.width) / 2,
    (area.top + area.bottom - size.height) / 2,
  ] as const;
  const middle = [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
  const fromHere = [(x - middle[0]) * 2 ** zoom, (y - middle[1]) * 2 ** zoom] as const;
  return {
    center: shiftedCenter(
      from.center,
      zoom,
      [fromHere[0] + offset[0], fromHere[1] + offset[1]],
      bearing,
    ),
    zoom,
  };
}

/** 검색 줄, 상세, 축척, 지도 단추에 가리지 않는 지도 자리(지도 안의 px). */
function clearArea(container: HTMLElement): Rect {
  const surface = container.getBoundingClientRect();
  const boundary = container.closest('[data-map-fit-boundary]');
  const rects = (selector: string) =>
    Array.from(boundary?.querySelectorAll(selector) ?? [], (el) =>
      el.getBoundingClientRect(),
    ).filter(({ width, height }) => width > 0 && height > 0);

  const left = fitLeftInset(container);
  let right = surface.width;
  let bottom = surface.height;
  for (const { top } of rects('[data-map-fit-bottom], .maplibregl-ctrl-scale'))
    bottom = Math.min(bottom, top - surface.top);
  if (boundary?.querySelector('[data-docked="false"][data-expanded="true"]'))
    bottom = Math.min(bottom, window.innerHeight * (1 - SHEET_SHARE) - surface.top);

  // 지도 단추는 오른쪽에 세로로 선다. 낮은 화면에서는 아래에 옆으로 놓인다.
  const buttons = rects('[data-lifted] button');
  if (buttons.length) {
    const edge = Math.min(...buttons.map((rect) => rect.left));
    const head = Math.min(...buttons.map((rect) => rect.top));
    const wide = Math.max(...buttons.map((rect) => rect.right)) - edge;
    if (wide > Math.max(...buttons.map((rect) => rect.bottom)) - head)
      bottom = Math.min(bottom, head - surface.top);
    else right = Math.min(right, edge - surface.left);
  }

  const top = coveredTop(container, surface, (left + right) / 2, (right - left) / 2);
  return { left: left + GAP, top: top + GAP, right: right - GAP, bottom: bottom - GAP };
}

/** 구역이 가리지 않는 자리에 모두 들어오게 지도를 옮긴다. `beforeMove`는 옮길 때만, 옮기기 직전에 부른다. */
export function fitZones(map: MapLibreMap, lines: HeritageZoneLines, beforeMove: () => void) {
  const container = map.getContainer();
  const { width, height } = container.getBoundingClientRect();
  if (!width || !height) return;
  const to = zoneView(
    lines,
    clearArea(container),
    { width, height },
    viewOf(map),
    map.getBearing(),
  );
  if (!to) return;
  beforeMove();
  moveMap(map, 'easeTo', to);
}
