/**
 * Shared helpers for the live e2e catalog (`apps/web/e2e-live`).
 *
 * Every spec under `specs/<area>/` talks to the deployed PinVi web app through a real browser —
 * nothing here (or anywhere in `e2e-live/`) calls `page.route`. The base URL and all credentials
 * come from env only (`docs/runbooks/live-e2e-catalog.md` lists the names); values are never
 * printed, attached or written into error messages.
 *
 * Selectors are read from `apps/web` on origin/main 620b6046:
 *  - app/(auth)/login/page.tsx            login-email / login-password / login-submit (disabled until hydrated)
 *  - app/(admin)/admin/login/page.tsx     data-testid=admin-login + [data-slot=login-username|login-password|login-submit]
 *  - components/trips/TripDashboard.tsx   trip-create-* / '새 여행 만들기' / '초안 여행을 저장했습니다.' / trip-list
 *  - components/trips/TripDetail.tsx      trip-detail-panel / '일정 목록 보기' / #trip-panel-plan / day tabs (role=tab, `${n}일차`)
 *  - components/map/MapSearchBox.tsx      map-search / '장소·주소 검색' / map-search-result-{source} + badge labels
 *  - components/trips/TripPoiList.tsx     trip-poi-list (ol > li)
 *  - components/trips/TripMapView.tsx     trip-map-detail-open ('상세보기')
 *  - components/trips/TripShareLinks.tsx  '링크 만들기' / new-share-url / 권한 / 만료일(선택)
 *  - packages/api-client/src/endpoints/trips.ts  DELETE /trips/{id} {mode:'soft_delete'}, GET /trips?bucket=all&cursor=
 */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Cookie,
  type Locator,
  type Page,
  type Request,
  type Response,
  type TestInfo,
} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

export const e2ePrefix = '[e2e]';
/** Persistent read-only seed trip (WX-011/012); never swept because it does not start with `[e2e]`. */
export const seedSunTripTitle = process.env.PINVI_E2E_SEED_SUN_TRIP ?? '[e2e-seed] weather-sun';
// ensureSeedTrip may delete and recreate an incomplete seed by exact title — never let an env typo
// point that at a real trip.
if (!seedSunTripTitle.startsWith('[e2e-seed] ')) {
  throw new Error('PINVI_E2E_SEED_SUN_TRIP must start with "[e2e-seed] "');
}

/**
 * Prod web origin. Must be explicit (#618: the live suite never falls back to localhost).
 * Empty only while `playwright test --list` runs without env; `globalSetup` fails fast before any test.
 */
export const baseURL: string = (process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/$/, '');

/** Fail fast with a clear message when a required env var is missing. Never prints the value. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `환경변수 ${name} 가 필요합니다 (n150 root-only env 파일, 값은 출력하지 않는다).`,
    );
  }
  return value;
}

/* ------------------------------------------------------------------ viewport / project */

export const MOBILE_MAX_WIDTH = 1023; // lib/useMobileWebLayout.ts `(max-width: 1023px)`

/** Mobile web layout is a pure viewport decision — true under the 390x844 `mobile` project. */
export function isMobile(testInfo: TestInfo): boolean {
  const vp = testInfo.project.use.viewport;
  return !!vp && vp.width <= MOBILE_MAX_WIDTH;
}

/** Same as `isMobile`, for code that has no `testInfo` in scope (uses `test.info()`). */
export function isMobileProject(): boolean {
  return isMobile(test.info());
}

/* ------------------------------------------------------------------ API origin */

let knownApiBase: string | null = process.env.PINVI_E2E_API_URL?.replace(/\/$/, '') ?? null;

const API_PATH_RE = /^(.*?)\/(auth|trips|users|features|search|transport|admin|storage)(?:[/?]|$)/;

/**
 * Remembers the API base (origin + path prefix) from the page's own fetch/xhr traffic.
 * The web bundle bakes `NEXT_PUBLIC_PINVI_API_URL` in at build time and the repo does not pin the
 * prod value, so the first API request the app makes is the source of truth. `PINVI_E2E_API_URL`
 * overrides. Idempotent per page.
 */
export function trackApiBase(page: Page): void {
  const marker = page as Page & { __e2eApiTracked?: boolean };
  if (marker.__e2eApiTracked) return;
  marker.__e2eApiTracked = true;
  page.on('request', (request) => {
    if (knownApiBase) return;
    const type = request.resourceType();
    if (type !== 'fetch' && type !== 'xhr') return;
    let url: URL;
    try {
      url = new URL(request.url());
    } catch {
      return;
    }
    if (
      baseURL &&
      url.origin === new URL(baseURL).origin &&
      !/\/(auth|trips)\b/.test(url.pathname)
    ) {
      return;
    }
    // 관리 화면은 웹 서버를 거친다. 그 주소는 API 주소가 아니다.
    if (/^\/api\/(auth|admin-proxy)\//.test(url.pathname)) return;
    const match = API_PATH_RE.exec(url.pathname);
    if (!match) return;
    knownApiBase = `${url.origin}${match[1] ?? ''}`;
  });
}

/**
 * API base as seen by the browser (`https://api.host` or `https://web.host/api`).
 * Resolved from `PINVI_E2E_API_URL`, else from traffic already observed on any tracked page, else by
 * loading `/login` (which always calls `GET /auth/oauth/providers`).
 */
export async function apiBaseURL(page: Page): Promise<string> {
  if (knownApiBase) return knownApiBase;
  trackApiBase(page);
  const pending = page
    .waitForRequest((req) => /\/auth\/(oauth\/providers|me)(\?|$)/.test(req.url()), {
      timeout: 30_000,
    })
    .catch(() => null);
  await page.goto('/login');
  const req = await pending;
  if (!knownApiBase && req) {
    const url = new URL(req.url());
    knownApiBase = `${url.origin}${url.pathname.replace(/\/auth\/.*$/, '')}`;
  }
  if (!knownApiBase) {
    throw new Error(
      'API base 를 페이지 트래픽에서 찾지 못했습니다 — PINVI_E2E_API_URL 로 지정하세요.',
    );
  }
  return knownApiBase;
}

/* ------------------------------------------------------------------ login */

/*
 * Session reuse. Prod limits the auth endpoints to 5 requests/min (`pinvi_rate_limit_auth_per_minute`),
 * so logging in through the form before every test 429s after a handful of cases. The suite runs with
 * `workers: 1`, so one worker process holds an in-memory cookie jar per identity: the first login goes
 * through the UI, later `loginAs*` calls seed the new context with those cookies and confirm the app
 * accepts them (the app itself refreshes an expired access cookie). If the session was revoked (logout,
 * refused admin login, rotated refresh token) the check fails and we fall back to the form.
 * Cookies live only in this process's memory — never on disk, never in a report.
 */
const sessionCache = new Map<string, Cookie[]>();

/** Drops cached sessions (all, or one identity) — call after a test logs a session out. */
export function forgetSessions(email?: string): void {
  if (email) sessionCache.delete(email);
  else sessionCache.clear();
}

async function rememberSession(page: Page, key: string): Promise<void> {
  sessionCache.set(key, await page.context().cookies());
  // Refresh tokens rotate: whenever this context refreshes its session, re-snapshot the cookies so
  // the next test never offers an already-rotated refresh token (that 401s and logs the test out).
  const ctx = page.context() as BrowserContext & { __e2eSessionKey?: string };
  if (ctx.__e2eSessionKey === key) return;
  ctx.__e2eSessionKey = key;
  ctx.on('requestfinished', (req) => {
    if (!/\/auth\/refresh(\?|$)/.test(req.url())) return;
    void req
      .response()
      .then(async (res) => {
        if (res && res.ok() && ctx.__e2eSessionKey === key)
          sessionCache.set(key, await ctx.cookies());
      })
      .catch(() => undefined);
  });
}

/*
 * The access cookie lives `pinvi_access_token_minutes` (10 min on prod, `max_age`), so a cached jar
 * goes stale mid-run. The app refreshes on the first 401 and replays, but a case that asserts the
 * status of the first response it sees (WX-016 weather, SRCH-055 search) or calls the API through
 * `page.request` while that refresh is in flight (NTF-012) then reads 401 — on the 2026-11-18 prod
 * run every expiry landed on such a case, 10 min apart. So a reused jar whose access cookie has less
 * than this margin left is seeded without it: the landing page's first call 401s, the app refreshes
 * there, and the case starts with a full access lifetime.
 */
const ACCESS_COOKIE = 'pinvi_access';
const ACCESS_REFRESH_MARGIN_S = 5 * 60;

function accessCookieFresh(cookies: Cookie[]): boolean {
  const access = cookies.find((c) => c.name === ACCESS_COOKIE);
  // `expires === -1` is a session cookie (no max_age) — nothing to anticipate.
  if (!access) return false;
  return access.expires < 0 || access.expires - Date.now() / 1000 > ACCESS_REFRESH_MARGIN_S;
}

async function reuseSession(
  page: Page,
  key: string,
  landing: string,
  ready: Locator,
): Promise<boolean> {
  const cached = sessionCache.get(key);
  if (!cached) return false;
  const fresh = accessCookieFresh(cached);
  await page.context().addCookies(fresh ? cached : cached.filter((c) => c.name !== ACCESS_COOKIE));
  // Without an access cookie the landing page must refresh; wait for it so the snapshot below holds
  // the rotated refresh token and the case does not race the app's in-flight refresh.
  const refreshed = fresh
    ? null
    : page
        .waitForResponse(
          (res) => /\/auth\/refresh(\?|$)/.test(res.url()) && res.request().method() === 'POST',
          {
            timeout: 20_000,
          },
        )
        .catch(() => null);
  await page.goto(landing);
  try {
    await expect(ready).toBeVisible({ timeout: 20_000 });
    if (refreshed) {
      const res = await refreshed;
      if (!res || !res.ok()) throw new Error('session refresh failed');
    }
  } catch {
    sessionCache.delete(key);
    return false;
  }
  if (/\/login(?:[/?#]|$)/.test(new URL(page.url()).pathname)) {
    sessionCache.delete(key);
    return false;
  }
  await rememberSession(page, key);
  return true;
}

/*
 * Rate limits (apps/api/app/core/config.py): auth 5/min, authenticated 60/min, both per 60 s window.
 * A 429 is waited out (Retry-After, default 61 s, cap 70 s) and the step retried — never hidden: each
 * wait is recorded as a `rate-limit` annotation on the test.
 */
async function backOff(res: { headers(): Record<string, string> }, what: string): Promise<void> {
  const retryAfter = Number(res.headers()['retry-after'] ?? '');
  const waitMs = Math.min(
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 + 1000 : 61_000,
    70_000,
  );
  try {
    test
      .info()
      .annotations.push({ type: 'rate-limit', description: `${what} 429 — retry in ${waitMs} ms` });
  } catch {
    // outside a test (global setup/teardown)
  }
  await new Promise((resolve) => setTimeout(resolve, waitMs));
}

/** Runs an API call made with `context.request`, retrying up to 3 times on 429. */
export async function withRateLimitRetry<
  T extends { status(): number; headers(): Record<string, string> },
>(what: string, call: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    const res = await call();
    if (res.status() !== 429 || attempt >= 3) return res;
    await backOff(res, what);
  }
}

/**
 * A mutation whose first answer is 401 is refreshed and replayed by the app's API client (#612
 * single-flight refresh). Returns the replayed response when one follows within 15 s, else the 401.
 */
async function settleAfterRefresh(
  page: Page,
  first: Response,
  matches: (r: Response) => boolean,
): Promise<Response> {
  if (first.status() !== 401) return first;
  const replay = await page
    .waitForResponse((r) => r !== first && matches(r), { timeout: 15_000 })
    .catch(() => null);
  return replay ?? first;
}

/**
 * Clicks `submit` and resolves with the `POST /auth/login` response; on 429 waits for `Retry-After`
 * (default 61 s) and submits again — up to 3 attempts. The form keeps its values across a 429.
 */
export async function submitLogin(page: Page, submit: Locator): Promise<Response | null> {
  for (let attempt = 1; ; attempt += 1) {
    const loginRes = page
      .waitForResponse(
        (r) => r.request().method() === 'POST' && /\/auth\/login(\?|$)/.test(r.url()),
        {
          timeout: 30_000,
        },
      )
      .catch(() => null);
    await expect(submit).toBeEnabled({ timeout: 20_000 });
    await submit.click();
    const res = await loginRes;
    if (!res || res.status() !== 429 || attempt >= 3) return res;
    await backOff(res, 'POST /auth/login');
  }
}

/**
 * Next 소프트 내비게이션(`router.push`)이 실제로 끝났는지 본다. 부른 시점부터 라우터(RSC) 요청을 세고, 돌려준
 * 함수는 진행 중인 요청이 없는 상태가 0.5초 이어질 때까지 기다린다(끝나지 않으면 오류로 알린다).
 *
 * URL은 라우터가 전환을 커밋하는 순간 바뀌지만 그 화면의 RSC 요청은 그 뒤에도 진행 중일 수 있다. 그 사이에
 * `page.goto`를 부르면 Firefox는 떠나는 문서의 fetch를 곧바로 실패시키고, Next는 RSC fetch 실패를 브라우저
 * 내비게이션으로 대체하므로(`fetch-server-response`: "Falling back to browser navigation") 그 이동이 우리
 * goto를 `NS_BINDING_ABORTED`로 끊고 화면은 원래 URL에 남는다(2026-11-17 Firefox CORE-016: 로그인 → /home
 * 직후의 `/trips` 이동). Chromium은 새 문서가 커밋될 때까지 fetch를 끊지 않아 드러나지 않는다.
 */
export function watchRouterRequests(page: Page): (timeoutMs?: number) => Promise<void> {
  const pending = new Set<Request>();
  const onRequest = (req: Request) => {
    if (req.headers()['rsc'] === '1' || new URL(req.url()).searchParams.has('_rsc'))
      pending.add(req);
  };
  const onDone = (req: Request) => {
    pending.delete(req);
  };
  page.on('request', onRequest);
  page.on('requestfinished', onDone);
  page.on('requestfailed', onDone);
  return async (timeoutMs = 20_000) => {
    const quietMs = 500;
    const deadline = Date.now() + timeoutMs;
    let quietSince = Date.now();
    try {
      for (;;) {
        if (pending.size > 0) quietSince = Date.now();
        else if (Date.now() - quietSince >= quietMs) return;
        if (Date.now() > deadline) {
          const paths = [...pending].map((req) => new URL(req.url()).pathname).join(', ');
          throw new Error(`라우터(RSC) 요청이 ${timeoutMs} ms 안에 끝나지 않았다: ${paths}`);
        }
        await page.waitForTimeout(50);
      }
    } finally {
      page.off('request', onRequest);
      page.off('requestfinished', onDone);
      page.off('requestfailed', onDone);
    }
  };
}

/**
 * `page.goto` that survives one Firefox `NS_BINDING_ABORTED`. A soft navigation still in flight from the previous
 * page (e.g. the post-login /home RSC fetch) can abort our goto in Firefox even after `watchRouterRequests`
 * reported quiet (2026-11-17 cat12 CORE-016 @firefox: `page.goto('/map')`). Retrying once is enough: the stray
 * navigation has committed by then. Any other error, or a second abort, is rethrown.
 *
 * `NS_ERROR_FAILURE` is the same race seen from the other side (2026-11-18 CORE-016 @firefox, c21d9c5e): Firefox
 * fails the leaving page's in-flight fetches as soon as our goto starts, the segment error boundary classifies
 * "NetworkError when attempting to fetch resource" as recoverable and calls `location.reload()`
 * (`components/feedback/RouteError.tsx`), and that reload cancels our goto. The leaving page's snapshot showed
 * the boundary's "런타임 상태가 서버와 맞지 않아" panel. Each tolerated abort is recorded as a `goto-abort`
 * annotation, never hidden.
 */
export async function gotoTolerant(page: Page, url: string): Promise<void> {
  try {
    await page.goto(url);
  } catch (err) {
    const text = String(err);
    const code = ['NS_BINDING_ABORTED', 'NS_ERROR_FAILURE'].find((c) => text.includes(c));
    if (!code) throw err;
    try {
      test
        .info()
        .annotations.push({ type: 'goto-abort', description: `${url}: ${code} — retried once` });
    } catch {
      // outside a test
    }
    await page.waitForLoadState('load').catch(() => undefined);
    await page.goto(url);
  }
}

export interface LoginOptions {
  /** Skip the session cache and log in through the form (auth/session cases that rotate tokens). */
  fresh?: boolean;
}

async function loginWithUserForm(
  page: Page,
  email: string,
  password: string,
  opts: LoginOptions = {},
): Promise<void> {
  trackApiBase(page);
  if (opts.fresh) sessionCache.delete(email);
  else if (
    await reuseSession(
      page,
      email,
      '/trips',
      page.getByRole('heading', { name: '여행', exact: true }),
    )
  )
    return;
  await page.goto('/login');
  const submit = page.getByTestId('login-submit');
  // origin/main: the submit button is rendered disabled in server HTML and enabled after hydration.
  await expect(submit).toBeEnabled({ timeout: 20_000 });
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  const routerSettled = watchRouterRequests(page);
  const res = await submitLogin(page, submit);
  if (res && !knownApiBase) {
    const url = new URL(res.url());
    knownApiBase = `${url.origin}${url.pathname.replace(/\/auth\/login$/, '')}`;
  }
  if (res && res.status() >= 400) {
    throw new Error(
      `로그인 실패: POST /auth/login → HTTP ${res.status()} (계정/비밀번호/이메일 인증 상태 확인)`,
    );
  }
  // 로그인 기본 목적지는 개인 홈(/home, #748 후속). 배포 전 prod는 /trips라 둘 다 받는다.
  await expect(page).toHaveURL(/\/(?:home|trips)(?:[?#].*)?$/, { timeout: 30_000 });
  // URL이 바뀐 것은 전환 커밋일 뿐이다 — 로그인 뒤 소프트 내비게이션이 끝난 다음에 다른 곳으로 간다.
  await routerSettled();
  await rememberSession(page, email);
  // 이후 케이스는 로그인 직후 여행 목록에 있다고 가정한다(세션 재사용 경로와 같은 출발점).
  if (!/\/trips(?:[?#].*)?$/.test(page.url())) {
    await page.goto('/trips');
    await expect(page.getByRole('heading', { name: '여행', exact: true })).toBeVisible({
      timeout: 20_000,
    });
  }
}

/** Generic user login (second identity, ad-hoc contexts). Credentials are passed in, never logged. */
export async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await loginWithUserForm(page, email, password);
}

/** `test@test.com` — PINVI_E2E_USER_EMAIL / PINVI_E2E_USER_PASSWORD. */
export async function loginAsUser(page: Page, opts: LoginOptions = {}): Promise<void> {
  await loginWithUserForm(
    page,
    requireEnv('PINVI_E2E_USER_EMAIL'),
    requireEnv('PINVI_E2E_USER_PASSWORD'),
    opts,
  );
}

/** `test2@test.com` — PINVI_E2E_USER2_EMAIL / PINVI_E2E_USER2_PASSWORD (DECISIONS D2). */
export async function loginAsUser2(page: Page): Promise<void> {
  await loginWithUserForm(
    page,
    requireEnv('PINVI_E2E_USER2_EMAIL'),
    requireEnv('PINVI_E2E_USER2_PASSWORD'),
  );
}

/** Second identity creds, only for specs that must type the email into a form (never logged). */
export function user2Email(): string {
  return requireEnv('PINVI_E2E_USER2_EMAIL');
}

/**
 * Admin console login — `/admin/login` renders `LoginForm` from `@kor-travel/ui`
 * (`[data-slot=login-username|login-password|login-submit]` inside `data-testid=admin-login`).
 * PINVI_E2E_ADMIN_USERNAME / PINVI_E2E_ADMIN_PASSWORD; the account must carry role `admin`.
 * 관리자 세션은 일반 로그인과 따로다. 쿠키 하나(`pinvi_admin_session`)만 다시 쓴다.
 */
const ADMIN_COOKIE = 'pinvi_admin_session';

export async function loginAsAdmin(page: Page): Promise<void> {
  const username = requireEnv('PINVI_E2E_ADMIN_USERNAME');
  const password = requireEnv('PINVI_E2E_ADMIN_PASSWORD');
  trackApiBase(page);
  const key = `admin:${username}`;
  const cached = sessionCache.get(key);
  if (cached) {
    await page.context().addCookies(cached);
    await page.goto('/admin');
    const shell = page.getByTestId('admin-shell');
    await expect(shell.or(page.getByTestId('admin-login'))).toBeVisible({ timeout: 20_000 });
    if (await shell.isVisible()) return;
    sessionCache.delete(key);
  }
  await page.goto('/admin/login');
  const root = page.getByTestId('admin-login');
  await expect(root).toBeVisible({ timeout: 20_000 });
  const submit = root.locator('[data-slot=login-submit]');
  await expect(submit).toBeEnabled({ timeout: 20_000 });
  await root.locator('[data-slot=login-username]').fill(username);
  await root.locator('[data-slot=login-password]').fill(password);
  const res = await submitLogin(page, submit);
  if (res && res.status() >= 400) {
    throw new Error(`관리자 로그인 실패: POST /api/auth/login → HTTP ${res.status()}`);
  }
  await page.waitForURL((url) => /\/admin(?!\/login)/.test(url.pathname), { timeout: 30_000 });
  await expect(root.locator('[data-slot=login-error]')).toHaveCount(0);
  const cookies = await page.context().cookies();
  sessionCache.set(
    key,
    cookies.filter((cookie) => cookie.name === ADMIN_COOKIE),
  );
}

/** Logged-in second-user context (companion / isolation cases). Caller closes the context. */
export async function user2Context(
  browser: Browser,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await loginAsUser2(page);
  return { context, page };
}

/* ------------------------------------------------------------------ trips */

export interface CreateTripOptions {
  title: string;
  /** `YYYY-MM-DD`; empty/omitted together with `end` creates an undated trip (0 days). */
  start?: string;
  end?: string;
  region?: string;
}

/** Mobile dashboard hides the create form behind '새 여행 만들기' (TripDashboard.tsx). */
export async function revealCreateForm(page: Page): Promise<void> {
  const form = page.locator('#trip-dashboard-create');
  if (await form.isVisible()) return;
  await page.getByRole('button', { name: '새 여행 만들기' }).click();
  await expect(form).toBeVisible();
}

/**
 * Creates a trip through the dashboard form and returns its id (from the POST /trips response, with
 * the list card href as fallback). The title must start with `[e2e]` unless it is the seed trip.
 */
export async function createTrip(page: Page, opts: CreateTripOptions): Promise<{ id: string }> {
  if (!opts.title.startsWith(e2ePrefix) && opts.title !== seedSunTripTitle) {
    throw new Error(`createTrip: 제목은 '${e2ePrefix}' 로 시작해야 합니다`);
  }
  if ((opts.start ?? '') === '' && (opts.end ?? '') !== '') {
    throw new Error('createTrip: start/end 는 둘 다 주거나 둘 다 비워야 합니다');
  }
  trackApiBase(page);
  if (!/\/trips(?:[?#].*)?$/.test(page.url())) await page.goto('/trips');
  await expect(page.getByRole('heading', { name: '여행', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await revealCreateForm(page);
  await page.getByTestId('trip-create-title').fill(opts.title);
  await page.getByTestId('trip-create-region').fill(opts.region ?? '');
  await page.getByTestId('trip-create-start').fill(opts.start ?? '');
  await page.getByTestId('trip-create-end').fill(opts.end ?? '');
  let res: Response;
  for (let attempt = 1; ; attempt += 1) {
    const isTripPost = (r: Response) =>
      r.request().method() === 'POST' && /\/trips$/.test(new URL(r.url()).pathname);
    const created = page.waitForResponse(isTripPost, { timeout: 30_000 });
    await page.getByTestId('trip-create-submit').click();
    res = await settleAfterRefresh(page, await created, isTripPost);
    // 429: the form keeps its values on a failed save (TripDashboard clears them only on success).
    if (res.status() !== 429 || attempt >= 3) break;
    await backOff(res, 'POST /trips');
  }
  if (res.status() >= 400) throw new Error(`POST /trips → HTTP ${res.status()}`);
  await expect(page.getByText('초안 여행을 저장했습니다.')).toBeVisible({ timeout: 20_000 });
  let id: string | null = null;
  try {
    const body = (await res.json()) as { data?: { trip_id?: string }; trip_id?: string };
    id = body.data?.trip_id ?? body.trip_id ?? null;
  } catch {
    id = null;
  }
  if (!id) {
    const link = page
      .getByTestId('trip-list')
      .getByRole('link')
      .filter({ hasText: opts.title })
      .first();
    await expect(link).toBeVisible();
    const href = (await link.getAttribute('href')) ?? '';
    id = /\/trips\/([0-9a-f-]{36})/i.exec(href)?.[1] ?? null;
  }
  if (!id) throw new Error('생성된 여행의 trip_id 를 찾지 못했습니다');
  return { id };
}

/** `DELETE /trips/{id}` (`soft_delete`) with the browser's cookies; 404 (already gone) is swallowed. */
export async function deleteTrip(page: Page, id: string): Promise<void> {
  const api = await apiBaseURL(page);
  const res = await withRateLimitRetry(`DELETE /trips/${id}`, () =>
    page.context().request.delete(`${api}/trips/${id}`, { data: { mode: 'soft_delete' } }),
  );
  if (!res.ok() && res.status() !== 404) {
    throw new Error(`DELETE /trips/${id} → HTTP ${res.status()}`);
  }
}

interface TripListItem {
  trip_id: string;
  title: string;
}

/** Lists every active trip of the logged-in user through the API (cursor pagination). */
export async function listAllTrips(page: Page): Promise<TripListItem[]> {
  const api = await apiBaseURL(page);
  const items: TripListItem[] = [];
  let cursor: string | null = null;
  for (let round = 0; round < 50; round += 1) {
    const qs = new URLSearchParams({ bucket: 'all', limit: '50' });
    if (cursor) qs.set('cursor', cursor);
    const res = await withRateLimitRetry('GET /trips', () =>
      page.context().request.get(`${api}/trips?${qs.toString()}`),
    );
    if (!res.ok()) throw new Error(`GET /trips → HTTP ${res.status()}`);
    const body = (await res.json()) as {
      data?: TripListItem[];
      meta?: { cursor?: string | null; next_cursor?: string | null; has_more?: boolean };
    };
    items.push(...(body.data ?? []));
    const next = body.meta?.next_cursor ?? body.meta?.cursor ?? null;
    if (!next || body.meta?.has_more === false) break;
    cursor = next;
  }
  return items;
}

/** Safety sweep: soft-deletes every trip of the current user whose title starts with `[e2e]`. */
export async function deleteAllE2eTrips(page: Page): Promise<number> {
  const trips = await listAllTrips(page);
  let n = 0;
  for (const trip of trips) {
    if (!trip.title.startsWith(e2ePrefix)) continue; // '[e2e-seed] …' does not match '[e2e]'
    await deleteTrip(page, trip.trip_id);
    n += 1;
  }
  return n;
}

/** Trip id by exact title (seed trip lookup); null when the user has no such trip. */
export async function findTripByTitle(page: Page, title: string): Promise<string | null> {
  const trips = await listAllTrips(page);
  return trips.find((t) => t.title === title)?.trip_id ?? null;
}

/** Per-day POI counts of a trip from `GET /trips/{id}` (the trip view the detail page loads). */
export async function tripDayPoiCounts(page: Page, id: string): Promise<number[]> {
  const api = await apiBaseURL(page);
  const res = await withRateLimitRetry(`GET /trips/${id}`, () =>
    page.context().request.get(`${api}/trips/${id}`),
  );
  if (!res.ok()) throw new Error(`GET /trips/${id} → HTTP ${res.status()}`);
  const body = (await res.json()) as { data?: { days?: Array<{ pois?: unknown[] }> } };
  return (body.data?.days ?? []).map((d) => (d.pois ?? []).length);
}

export function tripIdFromUrl(page: Page): string {
  const match = page.url().match(/\/trips\/([0-9a-f-]{36})/i);
  if (!match) throw new Error(`trip id not found in url ${page.url()}`);
  return match[1]!;
}

/* ------------------------------------------------------------------ trip detail */

export function detailPanel(page: Page): Locator {
  return page.getByTestId('trip-detail-panel');
}

/**
 * Makes the trip-detail side panel visible (prod DOM, probed 2026-11-03):
 *  - the page renders nothing until the trip view loads, so wait for `trip-detail-shell` first —
 *    an instant `isVisible()` right after `goto` is always false;
 *  - desktop (≥1024): `aside#trip-detail-panel` floats over the map and is open by default; the edge
 *    handle `trip-panel-handle` is named '패널 접기' / '패널 열기' and the state is kept in localStorage;
 *  - mobile: the panel starts open and expanded (list first, 2026-12-12); after a close the header
 *    toggle is '일정 목록 보기' (열려 있으면 '지도 보기', 2026-12-24).
 * Both toggles carry `aria-controls="trip-detail-panel"` + `aria-expanded`, which is what we key on.
 * Idempotent — returns at once when the panel is already visible.
 */
export async function openPanel(page: Page): Promise<void> {
  if (!/\/trips\/[0-9a-f-]{36}/i.test(page.url())) {
    throw new Error(
      `openPanel: 여행 상세 페이지가 아니다 (${new URL(page.url()).pathname}) — createTrip 뒤에는 page.goto('/trips/<id>') 가 필요하다`,
    );
  }
  await expect(page.getByTestId('trip-detail-shell')).toBeVisible({ timeout: 45_000 });
  const panel = detailPanel(page);
  if (await panel.isVisible()) return;
  const toggle = page
    .locator('button[aria-controls="trip-detail-panel"][aria-expanded="false"]:visible')
    .first();
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(panel).toBeVisible();
}

/**
 * Closes the trip-detail panel on the mobile layout through the header toggle
 * (`aria-controls="trip-detail-panel"`, aria-expanded=true). The sheet header also has an X and can be swiped down (2026-12-24).
 */
export async function closePanel(page: Page): Promise<void> {
  const panel = detailPanel(page);
  if (!(await panel.isVisible())) return;
  const toggle = page
    .locator('button[aria-controls="trip-detail-panel"][aria-expanded="true"]:visible')
    .first();
  if ((await toggle.count()) === 0) return;
  await toggle.click();
  await expect(panel).toBeHidden();
}

/**
 * Mobile trip detail starts with the sheet open AND expanded over the map (list first, 2026-12-12).
 * Map-centric mobile checks call this right after `goto('/trips/<id>')` to close the sheet the way a
 * user would (header toggle). No-op on the desktop layout (≥1024px), where the '패널 접기' toggle would
 * otherwise collapse the side panel.
 */
export async function revealTripMap(page: Page): Promise<void> {
  const vp = page.viewportSize();
  if (!vp || vp.width >= 1024) return;
  await expect(page.getByTestId('trip-detail-shell')).toBeVisible({ timeout: 45_000 });
  // wait for hydration: the mobile header toggle only exists once the mobile layout is chosen
  await expect(
    page.locator('button[aria-controls="trip-detail-panel"][aria-expanded]:visible').first(),
  ).toBeVisible();
  await closePanel(page);
}

/**
 * Opens the trip "⋯" menu (`trip-actions-menu`, aria-label '여행 메뉴' — TripActions `menuOnEdit`) and
 * returns its content (`trip-actions`: 여행 편집 / 여행 복사 / 여행 삭제 → 삭제 확인 + 취소). The menu
 * sits in the desktop header or the mobile sheet header; its popover is portaled to <body>.
 */
export async function openTripMenu(page: Page): Promise<Locator> {
  await openPanel(page);
  const menu = page.getByTestId('trip-actions');
  if (await menu.isVisible()) return menu;
  await page.getByTestId('trip-actions-menu').filter({ visible: true }).first().click();
  await expect(menu).toBeVisible();
  return menu;
}

/**
 * Opens the trip ⓘ popover (`trip-info`, aria-label '여행 정보') and returns its content
 * (`trip-info-popover`: `trip-realtime-status` "실시간 {label} · 접속 N명", `trip-realtime-reconnect`,
 * 기간/일수/지역/상태/업데이트). Portaled to <body>.
 */
export async function openTripInfo(page: Page): Promise<Locator> {
  await openPanel(page);
  const popover = page.getByTestId('trip-info-popover');
  if (await popover.isVisible()) return popover;
  await page.getByTestId('trip-info').filter({ visible: true }).first().click();
  await expect(popover).toBeVisible();
  return popover;
}

/** The realtime status line inside the trip ⓘ popover (opens the popover first). */
export async function realtimeStatus(page: Page): Promise<Locator> {
  return (await openTripInfo(page)).getByTestId('trip-realtime-status');
}

/**
 * Opens day `dayIndex`'s "⋯" menu (`trip-day-menu`, aria-label `N일차 메뉴`) — it holds the
 * `trip-day-rename` ('일자 편집') and `trip-day-delete` ('일자 삭제') menuitems. Returns the menu
 * content (portaled to <body>).
 */
export async function openDayMenu(page: Page, dayIndex: number): Promise<Locator> {
  await openPanel(page);
  const trigger = page.getByRole('button', { name: `${dayIndex}일차 메뉴`, exact: true });
  const content = page.getByRole('dialog', { name: `${dayIndex}일차 메뉴`, exact: true });
  if (await content.isVisible()) return content;
  await trigger.click();
  await expect(content).toBeVisible();
  return content;
}

/**
 * Opens day `dayIndex`'s ⓘ popover (`trip-day-info`, aria-label `N일차 날씨·일출일몰`) and returns its
 * content (`trip-day-info-popover`: the day TripWeatherSummary labelled `<dayLabel> 날씨` plus
 * `trip-day-rise-set` / `trip-day-rise-set-pending`). Portaled to <body>, so it is NOT inside the day
 * row article.
 */
export async function openDayInfo(page: Page, dayIndex: number): Promise<Locator> {
  await openPanel(page);
  const trigger = page.getByRole('button', { name: `${dayIndex}일차 날씨·일출일몰`, exact: true });
  const content = page.getByRole('dialog', { name: `${dayIndex}일차 날씨·일출일몰`, exact: true });
  if (await content.isVisible()) return content;
  await trigger.click();
  await expect(content).toBeVisible();
  return content;
}

/** Closes whichever ⋯/ⓘ popover is open (Radix dismisses on Escape). */
export async function closePopover(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
}

export type TripTab = '일정' | '파일' | '공유' | '동행' | '댓글';

/**
 * Opens a trip-detail work tab ('일정 N' / '동행 N' carry a count badge, hence the prefix regex).
 * Opens the mobile drawer first when the tab is hidden.
 */
export async function openTripTab(page: Page, label: TripTab): Promise<void> {
  await openPanel(page);
  // the work tabs render twice (desktop header + mobile drawer); only one copy is visible
  const tab = page
    .getByRole('tab', { name: new RegExp(`^${label}`) })
    .filter({ visible: true })
    .first();
  await tab.click();
  await expect(page.getByRole('tabpanel', { name: label })).toBeVisible();
}

/**
 * Day tab by its label ('1일차' or a renamed title). The accessible name is '12월 25일 (금) 1일차'
 * since 2026-12-12, so match the label at the end ('1일차' never matches '11일차').
 */
export function dayTab(page: Page, label: string): Locator {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page.getByRole('tab', { name: new RegExp(`(?:^|\\s)${escaped}$`) });
}

export async function selectDay(page: Page, dayIndex: number): Promise<void> {
  await openPanel(page);
  const planTab = page.getByRole('tab', { name: /^일정/ }).first();
  if ((await planTab.count()) > 0 && (await planTab.getAttribute('aria-selected')) !== 'true') {
    await planTab.click();
  }
  const tab = dayTab(page, `${dayIndex}일차`);
  await expect(tab).toBeVisible();
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** Rows of the selected day's POI list. Other days show the same rows since 2026-12-24, so scope to the selected day. */
export function poiRows(page: Page): Locator {
  return page
    .locator('[data-testid="trip-day-row"]:has([role="tab"][aria-selected="true"]) [data-testid="trip-poi-list"]')
    .locator('> li');
}

/** 장소 줄 ⋯ → 항목 하나(편집, 삭제, 파일, 위로, 아래로, 다른 날짜로). */
export async function choosePoiMenu(page: Page, row: Locator, item: string | RegExp): Promise<void> {
  await row.getByTestId('trip-poi-menu').click();
  await page.getByRole('button', { name: item, exact: typeof item === 'string' }).click();
}

/** 날짜 ⋯ → 동선 최적화. 비교 창을 돌려준다. */
export async function openOptimize(page: Page, dayIndex: number): Promise<Locator> {
  await page.getByRole('button', { name: `${dayIndex}일차 메뉴`, exact: true }).click();
  await page.getByTestId('trip-day-optimize-open').click();
  const dialog = page.getByRole('dialog', { name: /동선 최적화/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

const EXTERNAL_BADGES = ['카카오', '네이버 검색'];
/** Default search pick: any row that is not a Kakao/Naver result (those auto-fire a feature request). */
export const pickNotExternal = (rowText: string): boolean =>
  !EXTERNAL_BADGES.some((b) => rowText.includes(b));
/** Map feature rows only (badge '장소'). */
export const pickFeature = (rowText: string): boolean =>
  rowText.includes('장소') && pickNotExternal(rowText);

/**
 * Adds a place to day `dayIndex` (1-based: 1 = '1일차') through the plan-panel search box
 * (`#trip-panel-plan [data-testid=map-search]`, the copy that is visible on both layouts).
 * `pick` receives each `<li>`'s innerText — name, source badge ('장소' / '카카오' / '네이버 검색' /
 * '주소' / '내 여행') and the secondary line — and the first matching row is clicked; without `pick`
 * the first non-Kakao/Naver row wins. Resolves once the POI row count grew by one and returns the
 * picked row's name (first line).
 */
export async function searchAndAddPlace(
  page: Page,
  dayIndex: number,
  query: string,
  pick: (rowText: string) => boolean = pickNotExternal,
): Promise<string> {
  if (!Number.isInteger(dayIndex) || dayIndex < 1) {
    throw new Error(`searchAndAddPlace: dayIndex 는 1-based 입니다 (받은 값 ${dayIndex})`);
  }
  await selectDay(page, dayIndex);
  const before = await poiRows(page).count();
  const box = page.locator('#trip-panel-plan').getByTestId('map-search').first();
  const input = box.getByRole('textbox', { name: '장소·주소 검색' });
  await expect(input).toBeVisible();
  await input.fill('');
  // 통합 검색은 upstream(Map·geo·Kakao·Naver)이 실패해도 200으로 답하고 그 소스를 `degraded_sources`에 적는다.
  // 화면은 장소·주소가 비었을 때만 다르게 안내한다. 어느 소스가 비었는지는 오류에 적는다.
  const degraded = page
    .waitForResponse(
      (r) => {
        const url = new URL(r.url());
        return (
          r.request().method() === 'GET' &&
          url.pathname.endsWith('/search') &&
          url.searchParams.get('q') === query
        );
      },
      { timeout: 45_000 },
    )
    .then(
      async (r) =>
        ((await r.json()) as { data?: { degraded_sources?: string[] } }).data?.degraded_sources ??
        [],
    )
    .catch(() => null);
  await input.fill(query);
  const rows = box.locator('ul > li');
  let state = 'pending';
  try {
    await expect
      .poll(
        async () => {
          const alert = box.locator('p[role="alert"]');
          if ((await rows.count()) > 0) state = 'rows';
          else
            state =
              (await alert.count()) > 0
                ? ((await alert.first().textContent()) ?? 'alert')
                : 'pending';
          return state;
        },
        { timeout: 45_000 },
      )
      .toBe('rows');
  } catch {
    const sources = state === 'pending' ? null : await degraded;
    const why = sources?.length
      ? ` — 비운 소스: ${sources.join(', ')}(upstream 실패·시간 초과)`
      : '';
    throw new Error(`검색 '${query}' 결과 대기: ${state}${why}`);
  }
  const count = await rows.count();
  let target: Locator | null = null;
  let targetText = '';
  for (let i = 0; i < count; i += 1) {
    const row = rows.nth(i);
    const text = await row.innerText();
    if (pick(text)) {
      target = row;
      targetText = text;
      break;
    }
  }
  if (!target) {
    throw new Error(`검색 '${query}': pick 조건에 맞는 결과 행이 없습니다 (행 ${count}개)`);
  }
  const name =
    (await target.locator('button span.truncate').first().innerText()).trim() ||
    targetText.split('\n')[0]!.trim();
  const isPoiPost = (r: Response) =>
    r.request().method() === 'POST' && /\/trips\/[^/]+\/pois$/.test(new URL(r.url()).pathname);
  const posted = page.waitForResponse(isPoiPost, { timeout: 30_000 });
  await target.locator('button').first().click();
  const res = await settleAfterRefresh(page, await posted, isPoiPost);
  if (res.status() >= 400) throw new Error(`POST /pois → HTTP ${res.status()} (${name})`);
  await expect(poiRows(page)).toHaveCount(before + 1, { timeout: 30_000 });
  return name;
}

/** Selects the POI row by name and opens the feature detail modal from the map popup ('상세보기'). */
export async function openPoiDetail(page: Page, name: string): Promise<void> {
  await openPanel(page);
  const row = poiRows(page).filter({ hasText: name }).first();
  await expect(row).toBeVisible();
  await row.locator('button[aria-current]').first().click();
  const open = page.getByTestId('trip-map-detail-open');
  await expect(open).toBeVisible({ timeout: 15_000 });
  await open.click();
  await expect(page.getByTestId('feature-detail-modal')).toBeVisible({ timeout: 15_000 });
}

/* ------------------------------------------------------------------ share links */

export type ShareVisibility = 'view_only' | 'comment' | 'edit';

export interface CreatedShareLink {
  url: string;
  tripId: string;
  token: string;
}

export const sharedPath = (tripId: string, token: string) => `/shared/${tripId}/${token}`;

/**
 * Creates a share link on the open trip page (opens the '공유' tab when needed) and reads the
 * one-time banner. The returned token is a secret — specs must `redact()` it from messages and the
 * share-opening specs run with trace off (playwright.live-catalog.config.ts).
 */
export async function createShareLink(
  page: Page,
  opts: { visibility?: ShareVisibility; expires?: string } = {},
): Promise<CreatedShareLink> {
  const section = page.getByRole('region', { name: '공유 링크' });
  if (!(await section.isVisible())) await openTripTab(page, '공유');
  await section.getByLabel('권한').selectOption(opts.visibility ?? 'view_only');
  if (opts.expires) await section.getByLabel('만료일(선택)').fill(opts.expires);
  const isCreate = (r: Response) =>
    r.request().method() === 'POST' && /\/share-tokens(\?|$)/.test(new URL(r.url()).pathname);
  for (let attempt = 1; ; attempt += 1) {
    const created = page.waitForResponse(isCreate, { timeout: 30_000 });
    await section.getByRole('button', { name: '링크 만들기' }).click();
    const res = await settleAfterRefresh(page, await created, isCreate);
    if (res.status() === 429 && attempt < 3) {
      await backOff(res, 'POST share-tokens');
      continue;
    }
    if (!res.ok()) throw new Error(`공유 링크 생성 실패: POST share-tokens → HTTP ${res.status()}`);
    break;
  }
  const banner = page.getByTestId('new-share-url');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('링크가 생성됐습니다. 이 주소는 지금만 표시됩니다.');
  const url = (await banner.locator('code').textContent())?.trim() ?? '';
  const match = /\/shared\/([0-9a-f-]{36})\/([^/?#]+)$/i.exec(url);
  if (!match) throw new Error('공유 URL 형식을 인식하지 못했습니다.');
  return { url, tripId: match[1]!, token: match[2]! };
}

export interface RecordedRequest {
  url: string;
  referer: string | undefined;
}

export interface FreshSharedPage {
  context: BrowserContext;
  page: Page;
  requests: RecordedRequest[];
  apiStatus: number;
}

/** Opens the share page in a logged-out context; returns the share API status and request log. */
export async function openSharedInFreshContext(
  browser: Browser,
  tripId: string,
  token: string,
  opts: { viewport?: { width: number; height: number } } = {},
): Promise<FreshSharedPage> {
  const context = await browser.newContext({
    baseURL,
    ...(opts.viewport ? { viewport: opts.viewport } : {}),
  });
  const page = await context.newPage();
  const requests: RecordedRequest[] = [];
  page.on('request', (request) => {
    requests.push({ url: request.url(), referer: request.headers()['referer'] });
  });
  const apiResponse = page.waitForResponse((response) =>
    new RegExp(`/trips/${tripId}/shared/[^/?#]+`).test(response.url()),
  );
  await page.goto(sharedPath(tripId, token));
  const response = await apiResponse;
  return { context, page, requests, apiStatus: response.status() };
}

/**
 * App alerts only. Next.js mounts `<p id="__next-route-announcer__" role="alert">` on every page,
 * so a bare `getByRole('alert')` never has count 0 (first prod run, 2026-11-03).
 */
export function appAlerts(scope: Page | Locator): Locator {
  return scope.locator('[role="alert"]:not(#__next-route-announcer__)');
}

/**
 * Individually rendered feature markers on the explore/trip map. Cluster markers are the same
 * `.maplibregl-marker[role=button]` but labelled "N개 위치 묶음 펼치기" (vworld-map-web), and clicking one
 * zooms instead of opening a popup.
 */
export function featureMarkerButtons(page: Page): Locator {
  return page.locator(
    '.maplibregl-marker[data-interaction-id^="feature:"][role="button"]:not([data-is-cluster="true"]):not([aria-label*="묶음"])',
  );
}

/**
 * Keyboard pans (MapLibre: 100 px per arrow press) walked as a widening spiral around the start —
 * right, down, left×2, up×2, right×3 … — so every block near the default centre is tried once.
 */
const FEATURE_PAN_SPIRAL = [
  'ArrowRight',
  'ArrowDown',
  'ArrowLeft',
  'ArrowLeft',
  'ArrowUp',
  'ArrowUp',
  'ArrowRight',
  'ArrowRight',
  'ArrowRight',
] as const;

/**
 * Explore map: zooms in (keyboard `=` on the canvas, ≤ `maxSteps`) until at least `min` individual
 * feature markers are rendered — the default Seoul viewport is often all clusters. If zooming alone
 * does not get there, pans the map (≤ `FEATURE_PAN_SPIRAL.length` moves of 300 px) until `min`
 * individual pins are clickable.
 *
 * Why the pan: since the 2026-11-11 MOIS 인허가 load, a single building address carries dozens of
 * features at one coordinate (서울역 31, 광화문 SFC 27). Such a stack stays an "N개 위치 묶음" bubble at
 * every zoom, and the narrow mobile viewport around 시청 can hold nothing else (CORE-013/019/023 mobile).
 */
export async function ensureFeatureMarkers(page: Page, min = 1, maxSteps = 5): Promise<Locator> {
  // Server clusters of one are labelled with the place name (not "N개 위치 묶음") but are still
  // clusters — clicking one zooms. The explore legend is the ground truth: data-kind="feature".
  const legend = page.locator('[data-testid="feature-map-marker-style"][data-kind="feature"]');
  const canvas = page.locator('.maplibregl-canvas').first();
  for (let step = 0; step <= maxSteps; step += 1) {
    try {
      await expect.poll(() => legend.count(), { timeout: 8_000 }).toBeGreaterThanOrEqual(min);
      break;
    } catch {
      if (step === maxSteps) break;
      await canvas.focus();
      await page.keyboard.press('=');
      await page.waitForTimeout(600);
    }
  }
  for (const key of FEATURE_PAN_SPIRAL) {
    if ((await clickableFeatureMarkers(page, min)).length >= min) break;
    await canvas.focus();
    for (let i = 0; i < 3; i += 1) await page.keyboard.press(key);
    // in-bounds re-query after moveend; a settled marker set is what clickableFeatureMarkers reads.
    await waitForFeatureMarkersSettled(page, 1_000, 10_000).catch(() => undefined);
  }
  return featureMarkerButtons(page);
}

async function featureLegendTitles(page: Page): Promise<Set<string>> {
  const legend = page.locator('[data-testid="feature-map-marker-style"][data-kind="feature"]');
  return new Set((await legend.allTextContents()).map((t) => t.trim()).filter(Boolean));
}

/**
 * 탐색 지도의 feature 마커가 자리 잡을 때까지 기다린다 — '장소를 불러오는 중…'이 없고, 렌더된 feature 마커 ID
 * 집합이 `quietMs` 동안 그대로다. 키보드 확대·선택 이동 직후 in-bounds 재조회가 끝나기 전에 고른 핀은 새 응답에서
 * 묶음에 들어가거나 빠져 DOM에서 떨어진다(#686 CORE-025 mobile: 'element was detached from the DOM').
 */
export async function waitForFeatureMarkersSettled(
  page: Page,
  quietMs = 1_500,
  maxMs = 20_000,
): Promise<void> {
  const loading = page.getByTestId('feature-map-loading');
  const snapshot = () =>
    featureMarkerButtons(page).evaluateAll((els) =>
      els
        .map((el) => el.getAttribute('data-interaction-id') ?? '')
        .sort()
        .join('|'),
    );
  const started = Date.now();
  let last = await snapshot();
  let stableSince = Date.now();
  while (Date.now() - started < maxMs) {
    await page.waitForTimeout(250);
    const now = await snapshot();
    if (now !== last || (await loading.count()) > 0) {
      last = now;
      stableSince = Date.now();
      continue;
    }
    if (Date.now() - stableSince >= quietMs) return;
  }
  // 조용히 넘어가지 않는다 — 계속 재조회하는 제품 결함이면 뒤의 detach·skip보다 이 기록이 먼저 보인다.
  test.info().annotations.push({
    type: 'warning',
    description: `feature markers did not settle within ${maxMs}ms (keeps reloading or loading indicator stuck)`,
  });
}

/**
 * Feature markers that a user can actually click right now: rendered inside the map canvas and the
 * topmost element at their centre (markers outside the viewport stay in the DOM, and the search card /
 * transport panel overlay part of the canvas). Clicking anything else lands on the map, and the
 * popup's `closeOnClick` closes it again (first prod run: CORE-013/025 never saw a popup).
 */
export async function clickableFeatureMarkers(page: Page, max = 5): Promise<Locator[]> {
  const all = featureMarkerButtons(page);
  const titles = [...(await featureLegendTitles(page))];
  // 같은 이름의 숨은 핀을 다시 고르지 않도록 실제 element의 도메인 ID를 유지한다.
  const indexes = await all.evaluateAll(
    (els, { limit, featureTitles }) => {
      const canvas = document.querySelector('.maplibregl-canvas')?.getBoundingClientRect();
      const allowed = new Set(featureTitles);
      const out: number[] = [];
      els.forEach((el, i) => {
        if (out.length >= limit || !canvas) return;
        // only real features (legend data-kind="feature"), never clusters-of-one
        if (allowed.size > 0 && !allowed.has((el.getAttribute('aria-label') ?? '').trim())) return;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (
          r.width === 0 ||
          cx < canvas.left ||
          cx > canvas.right ||
          cy < canvas.top ||
          cy > canvas.bottom
        )
          return;
        const top = document.elementFromPoint(cx, cy);
        if (top && (top === el || el.contains(top))) out.push(i);
      });
      return out.map((i) => els[i]!.getAttribute('data-interaction-id') ?? '');
    },
    { limit: max, featureTitles: titles },
  );
  return [...new Set(indexes)]
    .filter(Boolean)
    .map((id) => all.and(page.locator('[data-interaction-id=' + JSON.stringify(id) + ']')));
}

/**
 * Explore map pin tap (desktop and, since the ADR-056 amendment of 2026-11-30, mobile too): the compact
 * preview popup appears first; '상세보기' in it opens the full detail sheet/modal.
 */
export async function openFeatureDetailFromPopup(page: Page): Promise<void> {
  const open = page.getByTestId('feature-map-detail-open');
  await expect(open).toBeVisible({ timeout: 15_000 });
  await open.click();
  await expect(page.getByTestId('feature-detail-modal')).toBeVisible({ timeout: 15_000 });
}

/**
 * Explore map: a selection popup that is still open covers neighbouring pins — dismiss it via its
 * '닫기' button (no-op when no popup is open; on mobile closing the sheet already ends the selection).
 */
export async function dismissFeaturePopup(page: Page): Promise<void> {
  const popup = page.locator('.maplibregl-popup');
  if ((await popup.count()) === 0) return;
  await popup.getByRole('button', { name: '닫기' }).first().click();
  await expect(popup).toHaveCount(0);
}

/** Masks a secret in text destined for logs/messages. */
export function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join('<token>') : text;
}

/* ------------------------------------------------------------------ waits */

const TILE_RE = /vworld\.kr\/req\/wmts|xdworld\.vworld\.kr|\/req\/wmts\//i;

/**
 * Resolves once no VWorld tile request has started for 3 s (max 45 s). Counts only tile traffic so
 * transport/weather polling never keeps the map "busy".
 */
export async function waitForMapIdle(page: Page): Promise<void> {
  const quietMs = 3_000;
  const maxMs = 45_000;
  let lastTileAt = Date.now();
  const onRequest = (req: { url(): string }) => {
    if (TILE_RE.test(req.url())) lastTileAt = Date.now();
  };
  page.on('request', onRequest);
  try {
    const started = Date.now();
    for (;;) {
      const now = Date.now();
      if (now - lastTileAt >= quietMs) return;
      if (now - started >= maxMs) return;
      await page.waitForTimeout(250);
    }
  } finally {
    page.off('request', onRequest);
  }
}

function isApiResponse(res: Response): boolean {
  const type = res.request().resourceType();
  return type === 'fetch' || type === 'xhr';
}

/**
 * Next fetch/XHR response whose URL path (+ query) matches `pathPattern`. Start it before the navigation or
 * click that triggers the request; `res.request().postDataJSON()` is available on the result.
 */
export function waitForRequest(
  page: Page,
  pathPattern: RegExp,
  timeout = 45_000,
): Promise<Response> {
  return page.waitForResponse(
    (res) => {
      // API calls only: the page navigation to `/trips/{id}` has the same path as `GET /trips/{id}`.
      if (!isApiResponse(res)) return false;
      try {
        const url = new URL(res.url());
        return pathPattern.test(url.pathname + url.search);
      } catch {
        return false;
      }
    },
    { timeout },
  );
}

/** GET-only variant of `waitForRequest` (ignores preflight and mutations on the same path). */
export function waitForGet(page: Page, pathPattern: RegExp, timeout = 30_000): Promise<Response> {
  return page.waitForResponse(
    (res) => {
      if (res.request().method() !== 'GET' || !isApiResponse(res)) return false;
      const url = new URL(res.url());
      return pathPattern.test(url.pathname + url.search);
    },
    { timeout },
  );
}

/* ------------------------------------------------------------------ screenshots */

/** `shots/<id>-<step>.png` under the run output dir (never the checkout) + `test.info().attach`. */
export const shotDir: string =
  process.env.PINVI_E2E_SHOT_DIR ??
  path.join(
    process.env.PINVI_E2E_OUTPUT_DIR ?? path.resolve(process.cwd(), 'test-results'),
    'shots',
  );

const SHARE_URL_BANNER = '[data-testid="new-share-url"] code';
/** Telegram chat ids: the settings form input, the settings target list and the trip target list. */
const TELEGRAM_CHAT_IDS = [
  '[data-testid="telegram-chat-id"]',
  '[aria-label="연결된 Telegram 대상"]',
  '[data-testid="trip-telegram-list"]',
  '[data-testid="trip-telegram-select"]',
  '[data-testid="telegram-notification-preferences"] select',
  '[aria-label="보낼 일정 미리보기"]',
].join(', ');

export async function shot(
  page: Page,
  id: string,
  step: string,
  opts: { mask?: Locator[] } = {},
): Promise<void> {
  const safe = `${id}-${step}`.replace(/[^A-Za-z0-9._-]+/g, '_');
  const file = path.join(shotDir, `${safe}.png`);
  await fs.mkdir(shotDir, { recursive: true });
  // The one-time share URL banner (share token) and Telegram chat ids are always masked; callers add
  // page-specific masks (e.g. recipient addresses on admin pages).
  await page.screenshot({
    path: file,
    fullPage: false,
    mask: [page.locator(SHARE_URL_BANNER), page.locator(TELEGRAM_CHAT_IDS), ...(opts.mask ?? [])],
  });
  try {
    await test.info().attach(`${safe}.png`, { path: file, contentType: 'image/png' });
  } catch {
    // outside a test (globalSetup / hooks without a test): file on disk is enough
  }
}

/* ------------------------------------------------------------------ misc */

/** Short unique suffix so repeated runs never collide on `[e2e]` titles. */
export function runTag(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** `[e2e] <label> <tag>` */
export function e2eTitle(label: string): string {
  return `${e2ePrefix} ${label} ${runTag()}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** `YYYY-MM-DD` for today + offsetDays in the runner's local calendar (same as the UI's `today`). */
export function isoDate(offsetDays: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
