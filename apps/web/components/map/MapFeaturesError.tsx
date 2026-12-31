import { ErrorText } from '@kor-travel/ui/request-id-note';
import { PARTIAL_FEATURES_MESSAGE } from '@/lib/partialFeatures';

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
      <span className="min-w-0">
        <ErrorText>{message}</ErrorText>
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring shrink-0 inline-flex min-h-[48px] items-center rounded-full border border-error-text px-4 font-semibold"
      >
        {message === PARTIAL_FEATURES_MESSAGE ? '다시 시도' : '다시 불러오기'}
      </button>
    </p>
  );
}
