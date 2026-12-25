import { publicRequestId, withRequestId } from '@kor-travel/ui/request-id';
import { ApiError } from '@pinvi/api-client';

/** 관리 화면의 오류 문구. 서버가 보낸 문장에 요청 번호를 붙인다. 서버 응답이 아니면 `fallback`만 쓴다. */
export function adminErrorText(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  return withRequestId(error.message, error.requestId);
}

/** 이용자 화면의 오류 문구. 요청 번호는 서버 오류(5xx)일 때만 붙인다. 입력이 틀린 오류에는 할 일만 보인다. */
export function publicErrorText(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  return withRequestId(error.message, publicRequestId(error.status, error.requestId));
}
