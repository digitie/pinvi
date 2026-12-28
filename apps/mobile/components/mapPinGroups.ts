import type { PlatformMarkerItem as Pin } from './VWorldMap.types';
import { mapControl } from './mapControl';

// MapLibre의 줌 0 세계 폭은 512dp이다. 이동할 때 묶음 경계가 흔들리지 않게
// 화면 원점이 아니라 메르카토르 세계 좌표에서 거리를 잰다.
export const DETAIL_ZOOM = 15;
const radius = mapControl.width;

function project([lon, lat]: Pin['coordinate'], zoom: number) {
  const scale = (512 * 2 ** zoom) / (2 * Math.PI);
  const radians = Math.PI / 180;
  return {
    x: scale * lon * radians,
    y: scale * Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * radians)),
  };
}

type Bucket = {
  x: number;
  y: number;
  members: Pin[];
};

export function groupMapPins(pins: Pin[], zoom: number) {
  const groups = new Map<string, Pin[]>();
  if (zoom >= DETAIL_ZOOM || pins.length < 2) return { markers: pins, groups };
  const cells = new Map<string, Bucket[]>();
  const anchors = new Map<Pin, Bucket>();
  const visible: Pin[] = [];
  for (const pin of pins) {
    // 서버 묶음은 별도 조회 키와 확대 동작이 있다. 위치와 선택 상태도 보존한다.
    if (
      pin.selected ||
      pin.highlighted ||
      pin.id === 'me' ||
      pin.id === 'search-result' ||
      pin.id.startsWith('cluster:')
    ) {
      visible.push(pin);
      continue;
    }
    const { x, y } = project(pin.coordinate, zoom);
    const col = Math.floor(x / radius);
    const row = Math.floor(y / radius);
    // 이웃 칸도 검사하되 첫 핀을 기준으로 삼아 멀리 떨어진 핀까지 연쇄로 묶지 않는다.
    let nearest: Bucket | undefined;
    let distance = radius ** 2;
    for (let i = col - 1; i <= col + 1; i++) {
      for (let j = row - 1; j <= row + 1; j++) {
        for (const candidate of cells.get(i + ':' + j) ?? []) {
          const d = (x - candidate.x) ** 2 + (y - candidate.y) ** 2;
          if (d < distance) {
            nearest = candidate;
            distance = d;
          }
        }
      }
    }
    if (nearest) {
      nearest.members.push(pin);
      continue;
    }
    const bucket = { x, y, members: [pin] };
    const key = col + ':' + row;
    const cell = cells.get(key) ?? [];
    cell.push(bucket);
    cells.set(key, cell);
    anchors.set(pin, bucket);
    visible.push(pin);
  }
  const markers = visible.map((pin): Pin => {
    const members = anchors.get(pin)?.members;
    if (!members || members.length === 1) return pin;
    const id = 'pin-group:' + pin.id;
    groups.set(id, members);
    return {
      id,
      coordinate: pin.coordinate,
      groupCount: members.length,
      ariaLabel: members.length + '곳 확대',
      zIndex: 0,
    };
  });
  return { markers, groups };
}

// 확대 후에도 핀 중심이 다른 핀의 터치 영역 안에 있으면 사용자가 직접 고른다.
export function overlappingPins(pins: Pin[], target: Pin, zoom: number) {
  const center = project(target.coordinate, zoom);
  return pins.filter((pin) => {
    if (pin.id === 'me' || pin.id === 'search-result') return false;
    const p = project(pin.coordinate, zoom);
    return Math.hypot(p.x - center.x, p.y - center.y) < radius / 2;
  });
}
