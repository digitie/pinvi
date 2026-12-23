import { expect, test, type Page } from '@playwright/test';
import { writeFile, mkdir, access } from 'node:fs/promises';
import path from 'node:path';

test.skip(
  process.env.PINVI_COMMON_ISOLATED_LIVE_E2E !== '1',
  'N150 isolated real API/GraphQL fixture only',
);
const evidence = process.env.PINVI_COMMON_LIVE_EVIDENCE_DIR ?? '/evidence';
const password = process.env.PINVI_COMMON_LIVE_PASSWORD ?? '';
const PROXY = '/api/admin-proxy/admin/ops';
const SUMMARY = `${PROXY}/pinvi/etl-summary`;
/** 격리 환경은 `admin`·`operator`·`cpo` 관리자 계정과 일반 사용자 `user@example.com`을 미리 만든다. */
async function login(page: Page, role = 'admin') {
  await page.goto('/admin/login');
  await page.locator('[data-slot=login-username]').fill(role);
  await page.locator('[data-slot=login-password]').fill(password);
  await page.locator('[data-slot=login-submit]').click();
}
async function control(name: string) {
  await writeFile(path.join(evidence, name), '1');
  await expect
    .poll(
      async () => {
        try {
          await access(path.join(evidence, `done-${name}`));
          return true;
        } catch {
          return false;
        }
      },
      { timeout: 60000 },
    )
    .toBe(true);
}

test('real login validation, ordinary-user refusal and ETL roles', async ({ page, request }) => {
  await page.goto('/admin/login');
  // 일반 계정의 이메일과 비밀번호로는 관리자 로그인이 되지 않는다.
  await login(page, 'user@example.com');
  await expect(page.locator('[data-slot=login-error]')).toContainText('비밀번호');
  expect((await page.request.get(SUMMARY)).status()).toBe(401);
  // 일반 로그인을 해도 관리 API는 웹 서버와 API 양쪽에서 열리지 않는다.
  const user = await request.post('http://127.0.0.1:12801/auth/login', {
    data: { email: 'user@example.com', password },
  });
  expect(user.status()).toBe(200);
  expect((await request.get(SUMMARY)).status()).toBe(401);
  const direct = await request.get('http://127.0.0.1:12801/admin/ops/pinvi/etl-summary');
  expect(direct.status()).toBe(404);
  await login(page, 'cpo');
  await expect(page).toHaveURL(/\/admin$/);
  expect((await page.request.get(SUMMARY)).status()).toBe(404);
  await page.context().clearCookies();
  await login(page, 'operator');
  await expect(page).toHaveURL(/\/admin$/);
  expect((await page.request.get(SUMMARY)).status()).toBe(200);
});

test('old active run, scope, tick and semantic outage recovery through real UI', async ({
  page,
}, info) => {
  await login(page);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByTestId('admin-nav--admin-etl').click();
  await expect(page).toHaveURL(/\/admin\/etl$/);
  const panel = page.locator('[data-slot=dagster-catalog]');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('pinvi.etl.definitions');
  // PinVi Dagster 상태·범위는 공용 카탈로그·실행 목록 reader가 낸다(옛 etl-summary `pinvi` probe 대체).
  const catalog = (await (await page.request.get(`${PROXY}/dagster/catalog`)).json()).data;
  expect(catalog.locations).toHaveLength(1);
  expect(catalog.locations[0].jobs).toHaveLength(8); // 8 named jobs(암묵 asset job 제외).
  expect(catalog.locations[0].dagster_version).toBeTruthy();
  const runs = (await (await page.request.get(`${PROXY}/dagster/runs?page_size=200`)).json()).data
    .items as { run_id: string }[];
  expect(runs.some((run) => run.run_id === '042d0b0a-fe62-5a20-8f8d-ee6593395508')).toBe(true);
  expect(runs.some((run) => run.run_id === 'a9339146-a057-557c-8eda-ab7390b1f2a2')).toBe(false);
  await expect(panel.getByText('pinvi_outbox_watch_job', { exact: true })).toBeVisible();
  await expect(page.locator('[data-slot=schedule-board]')).toBeVisible();
  await mkdir(evidence, { recursive: true });
  await page.screenshot({
    path: path.join(evidence, `${info.project.name}-desktop.png`),
    fullPage: true,
  });
  await control(`${info.project.name}-down`);
  await page.getByTestId('admin-etl-refresh').click();
  await page.getByRole('button', { name: 'Dagster 갱신' }).click();
  await expect(panel.getByText('pinvi_outbox_watch_job', { exact: true })).toBeVisible();
  await expect(page.locator('[data-slot=dagster-last-good]')).toBeVisible();
  await control(`${info.project.name}-up`);
  await page.getByTestId('admin-etl-refresh').click();
  await page.getByRole('button', { name: 'Dagster 갱신' }).click();
  await expect(page.locator('[data-slot=dagster-last-good]')).toHaveCount(0);
  await expect(panel.getByText('pinvi_outbox_watch_job', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await page.screenshot({
    path: path.join(evidence, `${info.project.name}-mobile.png`),
    fullPage: true,
  });
});
