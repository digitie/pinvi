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

/** 로그인 화면이 이때까지 오지 않으면 이 화면에 남은 것으로 본다. */
const STAYED_MS = 30_000;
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
  // 저장하지 않은 입력이 있는 창은 닫히지 않고 자기 기록을 되돌리거나 새로 더하려 한다. 그러면 로그인 화면이 그 기록만 바꾼다.
  // 문서를 떠날 때와 같은 신호를 먼저 보내 공용 부품이 기록을 건드리지 않게 하고, 이미 예약한 이동도 막는다.
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  window.history.go = () => {};
  const until = Date.now() + 1_000;
  const leave = () => {
    if (layersAbove() && Date.now() < until) return void setTimeout(leave, 10);
    window.location.replace(url);
    // 떠날지 묻는 브라우저 창에서 남겠다고 했으면 뒤로 가기를 되살린다. 늦게 오는 로그인 화면보다 먼저 되살리지 않는다.
    setTimeout(() => {
      delete (window.history as Partial<History>).go;
      leaving = false;
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    }, STAYED_MS);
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
