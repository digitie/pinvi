/**
 * 지도 범위 `min_lon,min_lat,max_lon,max_lat`를 질의에 넣는다.
 *
 * API는 `min_lon`…`max_lat` 네 값도 받지만 아직 옛 이름 `bbox`로 보낸다. 네 값을 모르는 이전 API로 되돌려도 열려
 * 있던 화면의 지도가 움직이게 하려는 것이다. 다음 릴리스에서 네 값으로 바꾼다(T-VIEWPORT-FOUR-VALUES).
 */
export function setViewport(query: URLSearchParams, bounds: string): void {
  query.set('bbox', bounds);
}
