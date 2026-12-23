// ADM-001..006 — 관리자 로그인: 전용 계정, 일반 사용자 차단, 로그인 이동, 세션 분리.
//   apps/web/app/(admin)/admin/login/page.tsx  -> @kor-travel/ui 로그인 화면: data-slot login-username/password/submit/error,
//                                                 wrapper data-testid="admin-login", brand text 'Pinvi Admin'
//   apps/web/app/(admin)/admin/layout.tsx      -> admin-shell, admin-me(아이디 + 권한 이름), admin-nav-*
// 계약: docs/architecture/admin-login.md
// 일반 사용자: PINVI_E2E_USER2_*가 있으면 그것, 없으면 PINVI_E2E_USER_*.
import { expect, test } from '@playwright/test';
import { shot, isMobileProject } from '../../helpers/live';
import {
  ADMIN_LOGIN,
  ADMIN_SHELL,
  adminNavLink,
  captureApiOrigin,
  closeAdminDrawer,
  loginAsOrdinaryUser,
  newAdminActor,
  ordinaryUserCreds,
  requireEnv,
} from '../../helpers/admin';

test.describe('ADM auth', () => {
  test('ADM-001 admin login lands on /admin with sidebar identity', async ({ page }) => {
    test.skip(isMobileProject(), 'desktop only');
    const username = requireEnv('PINVI_E2E_ADMIN_USERNAME');
    const password = requireEnv('PINVI_E2E_ADMIN_PASSWORD');

    await page.goto('/admin/login');
    await expect(page.locator(ADMIN_LOGIN.root)).toBeVisible();
    await expect(page.getByText('Pinvi Admin', { exact: true })).toBeVisible();
    await page.locator(ADMIN_LOGIN.username).fill(username);
    await page.locator(ADMIN_LOGIN.password).fill(password);
    await page.locator(ADMIN_LOGIN.submit).click();

    await expect(page).toHaveURL(/\/admin(?:[?#].*)?$/, { timeout: 30_000 });
    await expect(page.getByTestId('admin-shell')).toBeVisible();
    for (const href of [
      '/admin/feature-requests',
      '/admin/features',
      '/admin/dedup-review',
      '/admin/integrity',
      '/admin/audit',
    ]) {
      await expect(await adminNavLink(page, href)).toBeVisible();
    }
    // Value compared only; never logged. On mobile the rail footer is rendered inside the open drawer.
    const me = isMobileProject()
      ? page.getByRole('dialog').getByTestId('admin-me')
      : page.locator(ADMIN_SHELL.rail).getByTestId('admin-me');
    await expect(me).toContainText(username);
    await expect(me).toContainText('관리자');
    await closeAdminDrawer(page);
    await shot(page, 'ADM-001', 'dashboard');
  });

  test('ADM-002 ordinary-user credentials on /admin/login are refused and leave no session', async ({
    page,
  }) => {
    test.skip(isMobileProject(), 'desktop only');
    const creds = ordinaryUserCreds();
    test.info().annotations.push({ type: 'identity', description: creds.label });
    await page.goto('/admin/login');
    await page.locator(ADMIN_LOGIN.username).fill(creds.email);
    await page.locator(ADMIN_LOGIN.password).fill(creds.password);
    const answered = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' && new URL(res.url()).pathname === '/api/auth/login',
    );
    await page.locator(ADMIN_LOGIN.submit).click();
    // 일반 계정은 관리자 저장소에 없다. 틀린 비밀번호와 같은 답이 온다.
    expect((await answered).status()).toBe(401);
    const err = page.locator(ADMIN_LOGIN.error);
    await expect(err).toContainText('비밀번호');
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(page).toHaveURL(/\/admin\/login(?:[?#].*)?$/);
    expect(await page.context().cookies()).toEqual([]);
    await shot(page, 'ADM-002', 'refused');
  });

  test('ADM-003 ordinary-user session is sent from /admin to the admin login', async ({ page }) => {
    await loginAsOrdinaryUser(page);
    for (const route of ['/admin', '/admin/users', '/admin/feature-requests']) {
      await page.goto(route);
      await expect(page.locator(ADMIN_LOGIN.root)).toBeVisible({ timeout: 30_000 });
      expect(new URL(page.url()).pathname).toBe('/admin/login');
      await expect(
        page.locator('[data-testid^="admin-users-row-"], [data-testid^="admin-fr-row-"]'),
      ).toHaveCount(0);
    }
    await shot(page, 'ADM-003', 'login');
  });

  test('ADM-004 ordinary-user session opens no admin API (web 401, API 404)', async ({ page }) => {
    test.skip(isMobileProject(), 'desktop only');
    // API는 관리 경로가 있다는 것을 알리지 않는다(404 RESOURCE_NOT_FOUND, rbac.py SPEC V8 M-4).
    const apiOrigin = captureApiOrigin(page);
    await loginAsOrdinaryUser(page);
    await page.goto('/trips');
    const origin = await apiOrigin();
    for (const path of [
      '/admin/users?page=1&limit=1',
      '/admin/feature-requests?status=pending&page=1&limit=1',
      '/admin/audit?limit=1',
    ]) {
      const proxied = await page.request.get(`/api/admin-proxy${path}`);
      expect(proxied.status(), `${path} through the web server`).toBe(401);
      const res = await page.request.get(`${origin}${path}`);
      expect(res.status(), `${path} must hide existence`).toBe(404);
      const body = (await res.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe('RESOURCE_NOT_FOUND');
    }
  });

  test('ADM-005 anonymous /admin goes to /admin/login', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto('/admin');
      await expect(page.locator(ADMIN_LOGIN.root)).toBeVisible({ timeout: 30_000 });
      expect(new URL(page.url()).pathname).toBe('/admin/login');
      // LoginForm always renders the error slot as an empty role=alert live region.
      await expect(page.locator(ADMIN_LOGIN.error)).toHaveText('');
    } finally {
      await context.close();
    }
  });

  test('ADM-006 admin session does not open the user API and survives a reload', async ({
    browser,
  }) => {
    test.skip(isMobileProject(), 'desktop only');
    const admin = await newAdminActor(browser);
    try {
      const { page } = admin;
      const session = await page.request.get('/api/auth/session');
      expect(session.status()).toBe(200);
      const body = (await session.json()) as { roles: string[] };
      expect(body.roles).toContain('admin');
      const origin = await admin.apiOrigin();
      const me = await page.request.get(`${origin}/auth/me`);
      expect(me.status(), 'admin session is not a user session').toBe(401);

      await page.goto('/admin/users');
      await page.reload();
      await expect(page).toHaveURL(/\/admin\/users$/);
      await expect(page.locator('[data-testid^="admin-users-row-"]').first()).toBeVisible({
        timeout: 30_000,
      });
      await shot(page, 'ADM-006', 'after-reload');
    } finally {
      await admin.context.close();
    }
  });
});
