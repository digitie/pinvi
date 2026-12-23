import type { RailStationDetailResponse, RailStationStop } from '@pinvi/schemas';

export interface NeighborRow {
  key: string;
  /** 노선 자료가 둘 이상일 때만 붙인다. */
  routeName: string | null;
  /** 확인된 이웃. 노선이 갈라지면 둘 이상이다. */
  previous: RailStationStop[];
  next: RailStationStop[];
}

/**
 * 앞뒤 역 띠에 그릴 줄. 양쪽 모두 모르는 노선은 뺀다. 모르는 까닭(목록 끝·지선 등)은 구분하지 않는다 — 목록 끝은 순환선의
 * 이음매일 수도 있어 "종점"이라고 쓸 수 없다.
 */
export function neighborRows(detail: RailStationDetailResponse): NeighborRow[] {
  const rows = detail.routes
    .map((route) => ({
      key: route.route_code,
      routeName: route.route_name?.trim() || null,
      previous: route.previous.stops,
      next: route.next.stops,
    }))
    .filter((row) => row.previous.length > 0 || row.next.length > 0);
  return rows.length > 1 ? rows : rows.map((row) => ({ ...row, routeName: null }));
}

/** 띠에 보일 짧은 이름 — `교대(법원.검찰청)`은 `교대`. 괄호를 빼면 남는 것이 없으면 그대로 둔다. */
export function shortStationName(name: string): string {
  return name.replace(/\s*\(.*$/, '').trim() || name;
}
