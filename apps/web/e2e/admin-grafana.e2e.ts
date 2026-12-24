import { expect, test } from './fixtures';
import { mockAdminSession } from './admin-session';

test('Admin Grafana embed shell이 admin guard 뒤에서 iframe을 렌더링한다', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await mockAdminSession(page, { roles: ['admin'] });
  await page.route(/.*\/admin\/grafana\/health$/, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { status: 'ok', message: 'Grafana health 확인' } }),
    });
  });
  await page.route('http://pinvi-grafana.e2e.invalid:12205/**', async (route) => {
    await route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Grafana</title>',
    });
  });

  // 시스템 상태의 표는 이 시험의 대상이 아니다.
  await page.route(/\/admin\/ops\/(dependencies|resources)(\?|$)/, (route) =>
    route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: '점검 중' } } }),
  );
  await page.goto('/admin/system');
  await page.getByRole('link', { name: 'Grafana 열기' }).click();
  await expect(page).toHaveURL(/\/admin\/grafana$/);

  await expect(page.getByRole('heading', { name: 'Grafana' })).toBeVisible();
  await expect(page.getByTestId('admin-grafana-health-status')).toContainText('정상');
  await expect(page.getByTestId('admin-grafana-frame')).toBeVisible();
  await expect(page.getByTestId('admin-grafana-origin')).toContainText(
    'http://pinvi-grafana.e2e.invalid:12205',
  );
  await expect(page.getByTestId('admin-grafana-dashboard-list')).toContainText('DB pool');
  await expect(page.getByTestId('admin-nav--admin-system')).toHaveAttribute('aria-current', 'page');

  const frameSrc = await page.getByTestId('admin-grafana-frame').getAttribute('src');
  expect(frameSrc).toContain('/d/pinvi/overview');
  expect(frameSrc).not.toMatch(/secret|token|password|api[_-]?key/i);

  await page.getByTestId('admin-grafana-dashboard-websocket').click();
  await expect(page.getByTestId('admin-grafana-dashboard-path')).toContainText(
    '/d/pinvi-websocket/websocket',
  );
  expect(requests.some((url) => url.includes('/features/'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('Admin Grafana embed health가 실패하면 degraded 상태를 표시한다', async ({ page }) => {
  await page.route('http://pinvi-grafana.e2e.invalid:12205/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Offline Grafana</title>',
    }),
  );

  await mockAdminSession(page, { roles: ['admin'] });
  await page.route(/.*\/admin\/grafana\/health$/, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { status: 'degraded', message: 'Grafana health 확인 필요' } }),
    });
  });

  await page.goto('/admin/grafana');

  await expect(page.getByTestId('admin-grafana-frame')).toBeVisible();
  await expect(page.getByTestId('admin-grafana-health-status')).toContainText('강등');
  await expect(page.getByTestId('admin-grafana-health-message')).toContainText(
    'Grafana health 확인 필요',
  );
});

test('상태를 볼 권한이 없는 cpo 계정에는 강등 대신 권한 안내를 표시한다', async ({ page }) => {
  await page.route('http://pinvi-grafana.e2e.invalid:12205/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Grafana</title>' }),
  );
  await mockAdminSession(page, { roles: ['cpo'] });
  await page.route(/.*\/admin\/grafana\/health$/, async (route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found.' } }),
    });
  });

  // 시스템 상태는 권한 없는 조회를 부르지 않아 화면이 되풀이되지 않고, Grafana를 열 수 있다.
  await page.goto('/admin/system');
  await expect(page.getByText('의존 API와 컨테이너 상태를 볼 권한이 없습니다.')).toBeVisible();
  await page.getByRole('link', { name: 'Grafana 열기' }).click();
  await expect(page).toHaveURL(/\/admin\/grafana$/);

  await expect(page.getByTestId('admin-grafana-health-status')).toHaveText('볼 권한이 없습니다');
  await expect(page.getByTestId('admin-nav--admin-system')).toHaveAttribute('aria-current', 'page');
});
