import { expect, test, type Page } from '@playwright/test';
import { adminPath } from './admin-session';

const liveEnabled = process.env.PINVI_ADMIN_LIVE_E2E === '1';
const adminEmail = process.env.PINVI_ADMIN_LIVE_USERNAME;
const adminPassword = process.env.PINVI_ADMIN_LIVE_PASSWORD;
const adminStorageState = process.env.PINVI_ADMIN_LIVE_STORAGE_STATE;
const throttleMs = Number(process.env.PINVI_ADMIN_LIVE_THROTTLE_MS ?? '2100');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const rawSecretPatterns = [
  /Authorization\s*[:=]\s*(?:Bearer|Basic)\s+\S+/i,
  /Cookie\s*[:=]\s*\S+/i,
  /Set-Cookie\s*[:=]\s*\S+/i,
  /(api[_-]?key|secret|password|passwd|token)\s*[:=]\s*(?!\[masked\]|%5Bmasked%5D|redacted|<redacted>|\*\*\*)[A-Za-z0-9_./+=-]{8,}/i,
  /AKIA[0-9A-Z]{16}/,
  /BEGIN [A-Z ]*PRIVATE KEY/,
];

let lastActionAt = 0;

async function throttle() {
  if (!Number.isFinite(throttleMs) || throttleMs <= 0) return;
  const elapsed = Date.now() - lastActionAt;
  if (elapsed < throttleMs) {
    await new Promise((resolve) => setTimeout(resolve, throttleMs - elapsed));
  }
  lastActionAt = Date.now();
}

async function loginViaUi(page: Page) {
  if (!adminEmail || !adminPassword) {
    throw new Error('PINVI_ADMIN_LIVE_USERNAME/PINVI_ADMIN_LIVE_PASSWORD가 필요합니다.');
  }
  await page.goto('/admin/login');
  await page.locator('[data-slot="login-username"]').fill(adminEmail);
  await page.locator('[data-slot="login-password"]').fill(adminPassword);
  await throttle();
  await page.locator('[data-slot="login-submit"]').click();
  await expect(page).toHaveURL(/\/admin(?:[?#].*)?$/);
  await expect(page.getByTestId('admin-me')).toBeVisible();
}

async function ensureAdminAuth(page: Page) {
  if (!adminStorageState) {
    await loginViaUi(page);
    return;
  }
  await page.goto('/admin');
  await expect(page.getByTestId('admin-me')).toBeVisible();
}

function pathnameOf(value: string) {
  try {
    return adminPath(new URL(value));
  } catch {
    return '';
  }
}

function installDebugResponseRecorder(
  page: Page,
  captured: { urls: string[]; requestIds: string[] },
) {
  page.on('response', (response) => {
    const pathname = pathnameOf(response.url());
    if (pathname !== '/admin/ops/logs' && pathname !== '/admin/ops/map/calls/inbound') {
      return;
    }
    captured.urls.push(response.url());
    const requestId = response.headers()['x-request-id'];
    if (requestId && UUID_RE.test(requestId)) {
      captured.requestIds.push(requestId);
    }
  });
}

async function waitForDebugUrl(
  captured: { urls: string[] },
  predicate: (url: URL) => boolean,
  timeoutMs = 15_000,
) {
  await expect
    .poll(
      () =>
        captured.urls.some((value) => {
          try {
            return predicate(new URL(value));
          } catch {
            return false;
          }
        }),
      { timeout: timeoutMs },
    )
    .toBe(true);
}

async function waitForCapturedRequestId(captured: { requestIds: string[] }, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const requestId = captured.requestIds.find((value) => UUID_RE.test(value));
    if (requestId) return requestId;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('debug log response에서 X-Request-Id를 찾지 못했습니다.');
}

async function visibleRequestId(page: Page) {
  const bodyText = await page.locator('main').innerText();
  const matches = bodyText.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi);
  return matches?.find((value) => !/^0{8}-0{4}-0{4}-0{4}-0{12}$/i.test(value)) ?? null;
}

async function expectNoRawSecrets(page: Page) {
  const bodyText = await page.locator('main').innerText();
  for (const pattern of rawSecretPatterns) {
    expect(bodyText).not.toMatch(pattern);
  }
}

test.describe('admin debug live UI e2e', () => {
  test.skip(!liveEnabled, 'PINVI_ADMIN_LIVE_E2E=1 일 때만 N150/live 대상에 실행합니다.');
  test.skip(
    !adminStorageState && (!adminEmail || !adminPassword),
    'PINVI_ADMIN_LIVE_USERNAME/PINVI_ADMIN_LIVE_PASSWORD 또는 PINVI_ADMIN_LIVE_STORAGE_STATE가 필요합니다.',
  );
  if (adminStorageState) {
    test.use({ storageState: adminStorageState });
  }
  test.describe.configure({ mode: 'serial' });

  test('공용 로그 필터, Map 자동 갱신, 요청 타임라인과 가림', async ({ page }) => {
    const captured = { urls: [] as string[], requestIds: [] as string[] };
    installDebugResponseRecorder(page, captured);

    await ensureAdminAuth(page);
    await throttle();
    await page.goto('/admin/debug/logs');
    await expect(page.getByRole('heading', { level: 1, name: '로그·요청 타임라인' })).toBeVisible();
    await expect(page.getByLabel('로그 검색', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: '로그 목록' })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    captured.urls.length = 0;
    await page.getByRole('button', { name: '실시간 로그 보기' }).click();
    await waitForDebugUrl(
      captured,
      (url) => adminPath(url) === '/admin/ops/logs' && url.searchParams.get('source') === 'system',
    );
    await page.getByLabel('최소 수준').selectOption('WARNING');
    await page.getByLabel('검색', { exact: true }).fill('request');
    await waitForDebugUrl(
      captured,
      (url) =>
        adminPath(url) === '/admin/ops/logs' &&
        url.searchParams.get('min_level') === 'WARNING' &&
        url.searchParams.get('q') === 'request',
    );

    await page.getByRole('tab', { name: 'Map', exact: true }).click();
    await page.getByLabel('메서드', { exact: true }).fill('GET');
    await page.getByLabel('경로', { exact: true }).fill('/v1');
    await waitForDebugUrl(
      captured,
      (url) =>
        adminPath(url) === '/admin/ops/map/calls/inbound' &&
        url.searchParams.get('method') === 'GET' &&
        url.searchParams.get('route') === '/v1',
    );

    const count = captured.urls.length;
    const polling = page.getByRole('button', { name: '자동 갱신' });
    await polling.click();
    await expect(polling).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => captured.urls.length, { timeout: 15_000 }).toBeGreaterThan(count);
    await polling.click();
    await expect(polling).toHaveAttribute('aria-pressed', 'false');
    await expectNoRawSecrets(page);

    const requestId = (await visibleRequestId(page)) ?? (await waitForCapturedRequestId(captured));
    await page.getByLabel('요청 ID').fill(requestId);
    await throttle();
    await page.getByRole('button', { name: '타임라인 보기' }).click();
    await expect(page).toHaveURL(
      (url) => url.pathname.endsWith('/' + requestId) && url.searchParams.get('app') === 'map',
    );
    await expect(page.getByRole('heading', { name: '요청 타임라인' })).toBeVisible();
    await expect(page.locator('[data-slot=ops-timeline-request-id]')).toContainText(requestId);
    await expectNoRawSecrets(page);
  });
});
