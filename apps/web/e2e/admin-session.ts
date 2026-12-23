import { test, type Page } from './fixtures';

/** `mocked-server.mjs`가 만든 시험용 관리자. 이 서버 밖에서는 쓰이지 않는다. */
export const MOCKED_ADMIN = { username: 'admin', password: 'mocked-suite-only' };
const PROXY = '/api/admin-proxy';

/** 관리 프록시로 보낸 요청이면 API 경로를, 아니면 빈 글자를 돌려준다. */
export function adminPath(url: URL): string {
  return url.pathname.startsWith(PROXY + '/') ? url.pathname.slice(PROXY.length) : '';
}

let cookie: Promise<string> | undefined;

async function login(origin: string): Promise<string> {
  const response = await fetch(origin + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(MOCKED_ADMIN),
  });
  const value = /^pinvi_admin_session=([^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1];
  if (!response.ok || !value) throw new Error(`시험용 관리자 로그인 실패(HTTP ${response.status})`);
  return value;
}

/**
 * 관리 화면을 연다. 진입 검사는 웹 서버가 하므로 실제로 로그인한 쿠키를 넣고, 화면이 읽는 계정과 권한만 바꾼다.
 * `user`는 일반 계정의 기본 권한이라 관리자 계정에는 없다.
 */
export async function mockAdminSession(
  page: Page,
  { user_id = '44444444-4444-4444-8444-444444444444', roles = ['admin'] as string[] } = {},
) {
  const { origin } = new URL(test.info().project.use.baseURL!);
  cookie ??= login(origin);
  await page
    .context()
    .addCookies([
      {
        name: 'pinvi_admin_session',
        value: await cookie,
        url: origin,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
  await page.route(
    (url) => url.origin === origin && url.pathname === '/api/auth/session',
    (route) =>
      route.fulfill({
        json: { user_id, username: 'admin', roles: roles.filter((role) => role !== 'user') },
      }),
  );
}
