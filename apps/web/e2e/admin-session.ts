import type { FullConfig } from '@playwright/test';
import { test, type Page } from './fixtures';

/** `mocked-server.mjs`가 만든 시험용 관리자. 이 서버 밖에서는 쓰이지 않는다. */
export const MOCKED_ADMIN = { username: 'admin', password: 'mocked-suite-only' };
const PROXY = '/api/admin-proxy';

/** 관리 프록시로 보낸 요청이면 API 경로를, 아니면 빈 글자를 돌려준다. */
export function adminPath(url: URL): string {
  return url.pathname.startsWith(PROXY + '/') ? url.pathname.slice(PROXY.length) : '';
}

const COOKIE_ENV = 'PINVI_MOCKED_ADMIN_COOKIE';

/**
 * 시험 전체에서 한 번만 로그인하고 worker가 그 쿠키를 물려받는다(`playwright.config.ts`의 `globalSetup`).
 * worker마다 로그인하면 로그인 횟수 제한에 걸린다.
 */
export default async function loginOnce({ projects }: FullConfig) {
  const { baseURL, userAgent } = projects[0]!.use;
  const { origin } = new URL(baseURL!);
  const response = await fetch(origin + '/api/auth/login', {
    method: 'POST',
    // 세션은 로그인한 브라우저에 묶인다. 화면을 여는 브라우저와 같은 이름으로 로그인한다.
    headers: { 'content-type': 'application/json', origin, 'user-agent': userAgent! },
    body: JSON.stringify(MOCKED_ADMIN),
  });
  const value = /^pinvi_admin_session=([^;]+)/.exec(response.headers.get('set-cookie') ?? '')?.[1];
  if (!response.ok || !value) throw new Error(`시험용 관리자 로그인 실패(HTTP ${response.status})`);
  process.env[COOKIE_ENV] = value;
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
  await page.context().addCookies([
    {
      name: 'pinvi_admin_session',
      value: process.env[COOKIE_ENV]!,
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

/** 설정 시험의 session은 mockAdminSession이 답한다. 로그인 흐름에서만 실제 세션을 읽고 바꾼다. */
export async function routeLocalAdminAuth(page: Page, flow: 'settings' | 'login') {
  const { origin } = new URL(test.info().project.use.baseURL!);
  const allowed = new Set(['GET /api/auth/accounts', 'GET /api/auth/password']);
  if (flow === 'login') {
    allowed.add('GET /api/auth/session');
    allowed.add('POST /api/auth/login');
    allowed.add('POST /api/auth/logout');
  }
  await page.route(
    (url) => url.origin === origin && url.pathname.startsWith('/api/auth/'),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (!allowed.has(`${request.method()} ${url.pathname}`)) return route.fallback();
      const response = await route.fetch({ maxRedirects: 0 });
      // 리디렉션은 브라우저에 넘기지 않고 공통 네트워크 차단 규칙으로 돌린다.
      if (response.status() >= 300 && response.status() < 400) return route.fallback();
      await route.fulfill({ response });
    },
  );
}
