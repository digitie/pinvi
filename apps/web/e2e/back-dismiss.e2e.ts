import { expect, test } from './fixtures';

const userId = '22222222-2222-4222-8222-222222222222';

/*
 * 뒤로 가기 처리는 루트 레이아웃의 `BackDismissRoot`가 연결한다. 창마다의 순서는 지도 e2e가 보고,
 * 여기서는 창이 없는 화면까지 연결되어 있는지와 새로 연 화면의 첫 창을 본다.
 */
for (const path of ['/login', '/signup', '/shared/abc', '/map', '/trips', '/admin/login']) {
  test(`열린 창의 기록이 남은 채 새로 고친 ${path}에서 뒤로 가기가 헛돌지 않는다`, async ({
    page,
  }) => {
    await page.route(/.*\/auth\/(refresh|me)$/, (route) =>
      route.fulfill({ json: { data: { user_id: userId } } }),
    );
    await page.route(/.*\/(trips|auth\/oauth\/providers)(\?.*)?$/, (route, request) =>
      ['fetch', 'xhr'].includes(request.resourceType())
        ? route.fulfill({ json: { data: [] } })
        : route.fallback(),
    );
    await page.goto('/legal/terms');
    await page.goto(path);
    const url = page.url();
    // 창을 연 채 새로 고친 상태를 만든다. 앱이 감싼 함수를 거치지 않게 원래 함수를 쓴다.
    await page.evaluate(() => {
      const id = Date.now();
      const { pushState, replaceState } = History.prototype;
      replaceState.call(history, { ...history.state, ktBack: { id, above: 0 } }, '');
      pushState.call(history, { ...history.state, ktBack: { id, above: 1 } }, '');
    });
    await page.reload();
    const above = () =>
      page.evaluate(
        () => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0,
      );
    await expect.poll(above).toBe(0);
    expect(page.url()).toBe(url);
    await page.goBack();
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });
}

test('새로 연 화면에 처음부터 열린 창도 뒤로 가기로 그 창만 닫는다', async ({ page }) => {
  await page.route(/.*\/auth\/(refresh|me)$/, (route) =>
    route.fulfill({ json: { data: { user_id: userId } } }),
  );
  await page.goto('/map?suggest=126.978,37.5665');
  const dialog = page.getByTestId('feature-request-dialog');
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/map/);
});
