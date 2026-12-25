/** 지도 범위 `min_lon,min_lat,max_lon,max_lat`를 API 규약의 네 질의 값으로 넣는다. */
export function setViewport(query: URLSearchParams, bounds: string): void {
  const edges = bounds.split(',');
  ['min_lon', 'min_lat', 'max_lon', 'max_lat'].forEach((name, index) => {
    query.set(name, edges[index]?.trim() ?? '');
  });
}
