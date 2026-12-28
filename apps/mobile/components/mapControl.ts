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
export const mapTonal = 'bg-[#ffdae2] dark:bg-[#592338]';
export const mapSelected = 'bg-[#aa1046] dark:bg-[#ffb1c5]';
export const mapWeather = 'rounded-[20px] bg-[#d5f4eb] dark:bg-[#143e39]';
export const mapControlClass =
  'items-center justify-center rounded-full shadow-sm active:bg-surface-strong ' + mapTonal;
