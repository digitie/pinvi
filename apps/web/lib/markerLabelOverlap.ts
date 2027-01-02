import { MAP_MARKERS } from '@kor-travel/ui/map-markers';
import { EXPLORE_MARKER_SIZE } from '@/lib/markerStacking';

/** MapLibre 줌 0의 세계 너비(px). */
const WORLD_SIZE = 512;
/** 이름표 폭 상한과 원과의 간격 — `CirclePlaceMarker`의 `max-w-[10.5rem]`·`gap: 4`. */
const LABEL_MAX_WIDTH = 168;
const LABEL_GAP = 4;

type Box = { left: number; right: number; top: number; bottom: number };

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** 12px 굵은 글자의 어림 폭 — 한글은 12px, 그 밖의 글자는 7px로 본다. */
function labelWidth(text: string): number {
  let width = 0;
  for (const char of text) width += char.charCodeAt(0) > 0x2e7f ? 12 : 7;
  return Math.min(LABEL_MAX_WIDTH, width);
}

/**
 * 하나씩 받는 마커(역·공항·여객선터미널) 가운데 이름을 숨길 것의 id. 이름이 다른 마커의 원이나 먼저 놓은 이름과 겹치면 숨긴다 —
 * 원(아이콘)은 늘 남는다. `bubbles`는 함께 그린 서버 묶음이고, 이름이 그 원과 겹쳐도 숨긴다.
 */
export function overlappingLabelIds(
  points: readonly { id?: string | number; lngLat: readonly number[]; title: string }[],
  zoom: number,
  bubbles: readonly { lngLat: readonly number[] }[] = [],
): ReadonlySet<string | number> {
  const scale = WORLD_SIZE * 2 ** zoom;
  const circle = ([lng = 0, lat = 0]: readonly number[], size: number): Box => {
    const radius = size / 2;
    const sin = Math.sin((lat * Math.PI) / 180);
    const x = (lng / 360 + 0.5) * scale;
    const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
    return { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius };
  };
  const circles = bubbles.map(({ lngLat }) => circle(lngLat, MAP_MARKERS.clusterSize));
  const items = points.map((point) => {
    const dot = circle(point.lngLat, EXPLORE_MARKER_SIZE);
    const left = dot.right + LABEL_GAP;
    const label: Box = { ...dot, left, right: left + labelWidth(point.title) };
    return { id: point.id, dot, label };
  });
  const hidden = new Set<string | number>();
  const placed: Box[] = [];
  for (const item of items) {
    const blocked =
      items.some((other) => other !== item && overlaps(item.label, other.dot)) ||
      circles.some((bubble) => overlaps(item.label, bubble)) ||
      placed.some((label) => overlaps(item.label, label));
    if (!blocked) placed.push(item.label);
    else if (item.id != null) hidden.add(item.id);
  }
  return hidden;
}
