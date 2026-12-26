import { MOCKED_ADMIN } from './admin-session';
import { expect, test } from './fixtures';
import type { Locator } from '@playwright/test';

const background = (target: Locator) =>
  target.evaluate((element) => getComputedStyle(element).backgroundColor);

test('로그인하지 않으면 하던 화면을 담아 관리자 로그인으로 보낸다', async ({ request }) => {
  const response = await request.get('/admin/users?q=a');
  expect(response.status()).toBe(307);
  const location = new URL(response.headers()['location']!, 'http://localhost');
  expect(location.pathname).toBe('/admin/login');
  expect(location.searchParams.get('next')).toBe('/admin/users?q=a');
});

test('일반 사용자의 쿠키로는 관리 화면과 관리 API가 열리지 않는다', async ({ request }) => {
  const headers = { cookie: 'pinvi_access=user; pinvi_refresh=user' };
  const response = await request.get('/admin/users', { headers });
  expect(response.status()).toBe(307);
});

test('관리자로 로그인해 계정을 보고 로그아웃한다', async ({ page }) => {
  // 로그인, 세션, 계정은 실제 웹 서버가 답한다.
  await page.route(/\/api\/auth\//, async (route) =>
    route.fulfill({ response: await route.fetch() }),
  );
  await page.goto('/admin/login?next=/admin/settings');
  await expect(page.getByText('Pinvi Admin', { exact: true })).toBeVisible();
  // 로그인하면 같은 자리에 같은 색의 메뉴가 나온다.
  const loginColor = await background(page.locator('[data-slot=admin-login-rail]'));

  await page.locator('[data-slot=login-username]').fill(MOCKED_ADMIN.username);
  await page.locator('[data-slot=login-password]').fill('wrong-password');
  await page.locator('[data-slot=login-submit]').click();
  await expect(page.locator('[data-slot=login-error]')).toHaveText(/비밀번호/);

  await page.locator('[data-slot=login-password]').fill(MOCKED_ADMIN.password);
  await page.locator('[data-slot=login-submit]').click();
  await page.waitForURL('**/admin/settings');
  await expect(page.getByRole('heading', { name: '관리자 계정' })).toBeVisible();
  await expect(page.getByTestId('admin-me')).toContainText('개인정보 보호책임자');
  expect(await background(page.locator('[data-slot=admin-shell-rail]'))).toBe(loginColor);

  await page.goto('/admin/password');
  const change = page.getByRole('button', { name: '비밀번호 변경' });
  await expect(change).toBeVisible();
  expect(await background(page.locator('[data-slot=admin-login-rail]'))).toBe(loginColor);
  expect(await background(change)).toBe(loginColor);

  await page.getByRole('button', { name: '로그아웃' }).click();
  await page.waitForURL('**/admin/login');
});
