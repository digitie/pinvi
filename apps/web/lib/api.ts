import { ApiClient } from '@pinvi/api-client';
import { layersAbove } from '@/lib/goBackTo';
import { safeLoginReturnTo } from '@/lib/loginReturnTo';

/**
 * 클라이언트용 API 인스턴스. cookie 기반 인증이므로 token getter 불필요.
 */
/** 세션을 되살릴 수 없을 때(갱신 실패 뒤에도 401) 로그인 화면으로 보낸다. */
export function redirectToLogin(): void {
  if (typeof window !== 'undefined') {
    // 복귀 경로에서 공유·저장소 토큰과 비밀 query를 지운다(#671) — `/login?next=`는 로그·Referer로 퍼진다.
    const next = safeLoginReturnTo(
      window.location.pathname + window.location.search + window.location.hash,
    );
    // 갱신 실패401 뒤에는 인증된 JS 상태·캐시도 폐기하도록 같은 origin의 문서를 다시 로드한다.
    // 로그인이 필요한 화면을 기록에 남기지 않는다. 남기면 뒤로 가도 다시 로그인으로 온다.
    replaceScreen(new URL('/login?next=' + encodeURIComponent(next), window.location.origin).href);
  }
}

let leaving = false;
/**
 * 화면의 기록을 `url`로 바꾼다. 열린 창이 있으면 지금 자리는 창의 것이므로 화면의 자리로 돌아가서 바꾼다. 그러지 않으면 만료된
 * 화면이 기록에 하나 남는다.
 */
function replaceScreen(url: string) {
  const above = layersAbove();
  if (!above) return window.location.replace(url);
  if (leaving) return;
  leaving = true;
  window.history.go(-above);
  // 저장하지 않은 입력이 있는 창은 닫히지 않고 자기 자리로 되돌리려 한다. 그 이동이 떠나는 것을 끊지 못하게 한다.
  window.history.go = () => {};
  const until = Date.now() + 1_000;
  const leave = () => {
    if (layersAbove() && Date.now() < until) return void setTimeout(leave, 10);
    window.location.replace(url);
    setTimeout(() => {
      delete (window.history as Partial<History>).go;
      leaving = false;
    }, 3_000);
  };
  setTimeout(leave, 10);
}

/** PinVi API origin(+경로). `ApiClient`를 거치지 않는 보고(`lib/admin-roles-issue-report`)도 같은 값을 쓴다. */
export const API_BASE_URL = process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801';

export const apiClient = new ApiClient({
  baseUrl: API_BASE_URL,
  onUnauthorized: redirectToLogin,
});

/** 공개 공유 화면은 로그인 실패에도 초안을 유지하고 새 탭 로그인을 안내한다. */
export const sharedApiClient = new ApiClient({
  baseUrl: API_BASE_URL,
});
