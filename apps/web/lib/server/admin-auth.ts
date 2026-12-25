/**
 * 관리자 로그인 설정 — `docs/architecture/admin-login.md`. 서버에서만 쓴다.
 *
 * 순서와 규칙은 공용 코드(`@kor-travel/ui`의 `admin-auth`, `admin-accounts`)가 정한다. 여기에는 PinVi의 값만 둔다.
 * 일반 사용자의 쿠키는 읽지 않는다.
 */
import { createAdminAccounts, createAdminAccountsHandler } from '@kor-travel/ui/admin-accounts';
import {
  createAdminLoginHandler,
  createAdminLogoutHandler,
  createAdminPageGate,
  createAdminPasswordHandler,
  type AdminAuthOptions,
} from '@kor-travel/ui/admin-auth';
import { createAuthAuditRecorder, createHttpAuthAuditSink } from '@kor-travel/ui/admin-auth-audit';
import { bffProblem, createBffHandler } from '@kor-travel/ui/admin-bff';
import { createAdminLoginLimit } from '@kor-travel/ui/admin-login-limit';
import {
  parseOriginList,
  parseTrustedProxyHops,
  trustedClientIp,
} from '@kor-travel/ui/admin-request';
import { createAdminSession, createMemoryRevocationStore } from '@kor-travel/ui/admin-session';
import { createLoginPathSanitizer } from '@kor-travel/ui/navigation';

const AUDIENCE = 'pinvi-admin';
const LOGIN_PATH = '/admin/login';
const PASSWORD_PATH = '/admin/password';
/** 서버의 권한. 화면의 이름과 설명은 `lib/admin-identity`의 `ADMIN_ROLE_OPTIONS`에 있다. */
const ROLES = ['admin', 'operator', 'cpo'] as const;

const env = (name: string) => process.env[name]?.trim() ?? '';
const apiUrl = () => env('PINVI_API_INTERNAL_URL') || 'http://127.0.0.1:12801';
const proxySecret = () => ({ 'x-pinvi-admin-proxy-secret': env('PINVI_ADMIN_PROXY_SECRET') });
const publicOrigins = () => parseOriginList(env('PINVI_ADMIN_UI_PUBLIC_ORIGINS'));
const trustedProxyHops = () => env('PINVI_ADMIN_UI_TRUSTED_PROXY_HOPS');

/**
 * `synced`는 API가 마지막 계정 목록을 받았는가다. 새로 뜬 서버는 모르므로 거짓이다. Next는 이 파일을 여러 번 읽을 수 있어
 * 프로세스에 하나만 둔다.
 */
const sync = ((
  globalThis as { pinviAdminSync?: { synced: boolean; queue: Promise<unknown> } }
).pinviAdminSync ??= { synced: false, queue: Promise.resolve() });

/**
 * 계정 목록 전체를 API에 보낸다. 하나씩 보내고, 보낼 때 저장소를 다시 읽는다. 겹친 변경이 옛 목록으로 끝나지 않는다.
 */
function syncAccounts(signal: AbortSignal): Promise<void> {
  const run = sync.queue.then(async () => {
    signal.throwIfAborted();
    sync.synced = false;
    const listedAt = new Date().toISOString();
    const response = await fetch(new URL('/admin/internal/accounts', apiUrl()), {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...proxySecret() },
      body: JSON.stringify({ listed_at: listedAt, accounts: accounts.accounts() }),
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error(`계정 목록을 보내지 못했습니다(HTTP ${response.status}).`);
    sync.synced = true;
  });
  sync.queue = run.catch(() => undefined);
  return run;
}

export const accounts = createAdminAccounts({
  path: env('PINVI_ADMIN_UI_PASSWORD_DB') || undefined,
  username: env('PINVI_ADMIN_UI_USERNAME') || 'admin',
  bootstrapHash: env('PINVI_ADMIN_UI_PASSWORD_HASH') || undefined,
  roles: ROLES,
  onChange: (_accounts, signal) => syncAccounts(signal),
});

const session = createAdminSession({
  audience: AUDIENCE,
  cookieName: 'pinvi_admin_session',
  secret: () => env('PINVI_ADMIN_UI_SESSION_SECRET'),
  revocations: createMemoryRevocationStore({ key: AUDIENCE }),
  // 공개 주소가 https면 앞단 뒤의 요청 주소와 관계없이 Secure를 붙인다.
  https: { forceSecure: publicOrigins().some((origin) => origin.startsWith('https:')) },
  ...accounts.session,
});

const auth: AdminAuthOptions = {
  session,
  username: accounts.login.username,
  origin: () => ({ publicOrigins: publicOrigins() }),
  trustedProxyHops,
  record: createAuthAuditRecorder({
    send: createHttpAuthAuditSink({
      url: () => new URL('/admin/internal/auth-events', apiUrl()),
      headers: proxySecret,
    }),
    onFailure: (event, cause) =>
      console.warn(`[admin-auth] 로그인 기록 실패 ${event.eventType}/${event.outcome}: ${cause}`),
  }),
};
const limit = createAdminLoginLimit({ key: AUDIENCE, perAccount: true });

const localPath = createLoginPathSanitizer({ fallback: '/admin' });

/** 로그인 뒤에는 관리 화면으로만 보낸다. */
export function sanitizeNext(next: string | null): string {
  const path = localPath(next);
  const page = path.split(/[?#]/, 1)[0]!;
  if (page !== '/admin' && !page.startsWith('/admin/')) return '/admin';
  return page === LOGIN_PATH || page === PASSWORD_PATH ? '/admin' : path;
}

export const handleLogin = createAdminLoginHandler({
  ...auth,
  ...accounts.login,
  sanitizeNext,
  limit,
  passwordPath: PASSWORD_PATH,
});
export const handleLogout = createAdminLogoutHandler({ ...auth, loginPath: LOGIN_PATH });
export const handlePassword = createAdminPasswordHandler({ ...auth, ...accounts.password });
export const handleAccounts = createAdminAccountsHandler({ ...auth, session, accounts, limit });
export const adminPageGate = createAdminPageGate({
  ...auth,
  sanitizeNext,
  loginPath: LOGIN_PATH,
  passwordPath: PASSWORD_PATH,
});

/** 관리 화면이 로그인한 계정을 읽는다. */
export async function handleSession(request: Request): Promise<Response> {
  const headers = { 'cache-control': 'no-store' };
  try {
    const verified = await session.verifyRequest(request);
    if (verified.status === 'invalid') return new Response(null, { status: 401, headers });
    if (verified.status === 'password_change') return new Response(null, { status: 403, headers });
    if (verified.status !== 'valid') return new Response(null, { status: 503, headers });
    const account = accounts.current(verified.subject);
    if (!account) return new Response(null, { status: 401, headers });
    if (!account.id) return new Response(null, { status: 503, headers });
    return Response.json(
      { user_id: account.id, username: account.username, roles: account.roles },
      { headers },
    );
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

/** 업로드와 내려받기 주소는 API가 공개 주소로 만든다. */
function publicApi(): Record<string, string> {
  const url = URL.parse(process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801');
  if (!url) return {};
  return { 'x-forwarded-proto': url.protocol.slice(0, -1), 'x-forwarded-host': url.host };
}

/** `/api/admin-proxy/admin/*` → API `/admin/*`. 세션과 계정을 확인하고 내부 비밀을 붙인다. */
export const handleAdminProxy = createBffHandler({
  internalBase: apiUrl,
  allowPrefixes: ['/admin/'],
  targetRejectedStatus: 404,
  async authorize(request) {
    const verified = await session.verifyRequest(request);
    if (verified.status === 'password_change') {
      return bffProblem(403, 'PASSWORD_CHANGE_REQUIRED', '임시 비밀번호를 먼저 바꿔 주세요.');
    }
    if (verified.status !== 'valid' && verified.status !== 'invalid') {
      return bffProblem(503, 'AUTH_UNAVAILABLE', '로그인 상태를 확인할 수 없습니다.');
    }
    const account = verified.status === 'valid' ? accounts.current(verified.subject) : null;
    if (!account) return bffProblem(401, 'AUTH_REQUIRED', '로그인이 필요합니다.');
    // 저장소에 계정 표가 없으면 ID가 비어 온다. 누가 했는지 남길 수 없으므로 막는다.
    if (!account.id) {
      return bffProblem(503, 'AUTH_UNAVAILABLE', '관리자 계정을 확인할 수 없습니다.');
    }
    // 계정을 바꾼 뒤 API에 알리지 못했으면 먼저 알린다. 실패하면 503이다.
    if (!sync.synced) await syncAccounts(AbortSignal.timeout(5_000));
    return {
      headers: {
        ...proxySecret(),
        ...publicApi(),
        'x-pinvi-actor': account.id,
        // 새 이름을 모르는 API로 되돌려도 움직이게 같은 값을 함께 보낸다.
        'x-pinvi-admin-id': account.id,
        'x-pinvi-admin-client-ip': trustedClientIp(request, {
          trustedProxyHops: parseTrustedProxyHops(trustedProxyHops()),
        }),
        // 운영 화면의 WebSocket ticket은 접속할 출처를 함께 확인한다.
        origin: request.headers.get('origin'),
      },
    };
  },
});
