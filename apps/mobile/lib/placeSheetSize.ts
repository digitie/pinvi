/** 장소 상세 창이 처음 열리는 높이(화면 높이의 비율). */
const SUMMARY_RATIO = 0.54;
const SUMMARY_MIN = 300;

/** 장소 상세 창의 처음 높이와 다 펼친 높이. 지도는 가려지지 않는 자리를 여기서 안다. */
export function placeSheetSize(viewport: number, insets: { top: number; bottom: number }) {
  const full = Math.max(1, viewport - Math.max(64, insets.top + 8));
  const summary = Math.min(
    full,
    Math.max(SUMMARY_MIN, Math.round(viewport * SUMMARY_RATIO) + insets.bottom),
  );
  return { full, summary };
}
