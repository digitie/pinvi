import { expect, test } from './fixtures';
import { mockAdminSession } from './admin-session';

// 로그인 정보에는 권한이 있는데 API가 거부하면 안내에서 멈춘다. 되풀이하면 요청 수가 계속 는다.
for (const [status, code] of [
  [403, 'FORBIDDEN'],
  [404, 'RESOURCE_NOT_FOUND'],
] as const) {
  test(`API가 ${status}로 거부하면 요청을 되풀이하지 않고 안내에서 멈춘다`, async ({ page }) => {
    let session = 0;
    let reads = 0;
    let denied = true;
    await mockAdminSession(page, { roles: ['admin'] });
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/auth/session') session += 1;
    });
    await page.route(/\/admin\/ops\/(dependencies|resources)(\?|$)/, (route) => {
      reads += 1;
      return denied
        ? route.fulfill({ status, json: { error: { code, message: '거부' } } })
        : route.fulfill({
            status: 503,
            json: { error: { code: 'UNAVAILABLE', message: '점검 중' } },
          });
    });

    await page.goto('/admin/system');
    await expect(page.getByText('세션 또는 권한을 확인할 수 없습니다.')).toBeVisible();
    await page.waitForTimeout(2000);
    // 의존 API와 자원 조회 한 번씩, 로그인은 처음과 거부 뒤(두 거부가 따로 오면 두 번)만 확인한다.
    expect(reads).toBe(2);
    expect(session).toBeLessThanOrEqual(3);
    // 메뉴는 남아 다른 화면으로 갈 수 있다.
    await expect(page.getByTestId('admin-nav--admin-users')).toBeVisible();

    denied = false;
    await page.getByRole('button', { name: '세션 다시 확인' }).click();
    await expect(page.getByText('점검 중').first()).toBeVisible();
    expect(reads).toBe(4);
  });
}
