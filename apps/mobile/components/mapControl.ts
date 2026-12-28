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

// 지도 타일 위에서는 반투명 배경 대신 모드별 불투명 색을 사용한다.
export const mapTonal = 'bg-pv-map-tonal';
export const mapSelected = 'bg-pv-map-selected';
export const mapWeather = 'rounded-lg bg-pv-map-weather';
export const mapControlClass =
  'items-center justify-center rounded-full shadow-sm active:bg-surface-strong ' + mapTonal;
