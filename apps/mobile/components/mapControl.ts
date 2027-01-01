// React Native dimensions are in dp. Do not mix font-relative units with fixed buttons.
export const mapControl = {
  width: 48,
  height: 48,
};
export const mapIconSize = 24;
export const mapLocationPosition = { bottom: 24, left: 12 };
export const mapStylePosition = {
  ...mapLocationPosition,
  left: mapLocationPosition.left + mapControl.width + 8,
};
/** 보는 방향 단추. 내 위치 단추 바로 위다. */
export const mapHeadingBottom = mapLocationPosition.bottom + mapControl.height + 12;

// 지도 타일 위에서는 반투명 배경 대신 모드별 불투명 색을 사용한다.
export const mapTonal = 'bg-pv-map-tonal';
export const mapSelected = 'bg-pv-map-selected';
export const mapWeather = 'rounded-lg bg-pv-map-weather';
export const mapControlClass =
  'items-center justify-center rounded-full bg-pv-raised active:bg-surface-strong';

// MapLibre 기본 flyTo는 2초다. 터치 이동과 이동 종료 후 조회 대기는 따로 조절한다.
export const MAP_ANIMATION_MS = 200;
export const MAP_SETTLE_MS = 100;
