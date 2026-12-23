/** forest처럼 한 출처만 답하지 않은 지도 응답(`degraded_sources`). 받은 장소는 그대로 보인다. */
export const PARTIAL_FEATURES_MESSAGE = '일부 장소를 불러오지 못했습니다.';

/** 응답에서 빠진 출처가 있으면 알릴 문구. 개수를 줄인 것(`truncated`)은 실패가 아니라 알리지 않는다. */
export function partialFeaturesMessage(data: { degraded_sources?: string[] }): string | null {
  return data.degraded_sources?.length ? PARTIAL_FEATURES_MESSAGE : null;
}

/** 지도 장소 조회의 오류 줄. 탐색 지도와 여행 지도가 함께 쓴다. */
export function MapFeaturesError({
  message,
  onRetry,
  className,
  testId,
}: {
  message: string;
  onRetry: () => void;
  className: string;
  testId: string;
}) {
  return (
    <p
      role="alert"
      className={`${className} flex flex-wrap items-center gap-2 bg-error-bg text-error-text`}
      data-map-overlay=""
      data-testid={testId}
    >
      <span className="min-w-0">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring shrink-0 rounded-sm border border-error-text px-2 py-0.5 font-semibold"
      >
        {message === PARTIAL_FEATURES_MESSAGE ? '다시 시도' : '다시 불러오기'}
      </button>
    </p>
  );
}
