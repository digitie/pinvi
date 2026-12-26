/** forest처럼 한 출처만 답하지 않은 지도 응답(`degraded_sources`). 받은 장소는 그대로 보인다. */
export const PARTIAL_FEATURES_MESSAGE = '일부 장소를 불러오지 못했습니다.';

/** 응답에서 빠진 출처가 있으면 알릴 문구. 개수를 줄인 것(`truncated`)은 실패가 아니라 알리지 않는다. */
export function partialFeaturesMessage(data: { degraded_sources?: string[] }): string | null {
  return data.degraded_sources?.length ? PARTIAL_FEATURES_MESSAGE : null;
}
