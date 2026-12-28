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
