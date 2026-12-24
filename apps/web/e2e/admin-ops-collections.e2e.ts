import { expect, test, type Page } from './fixtures';
import { adminPath, mockAdminSession } from './admin-session';
import fixture from './ops-collections-fixture.json' with { type: 'json' };

const NOW = new Date('2026-12-23T14:20:00+09:00');
const KASI = 'kasi_special_days_job_schedule';
const meta = { request_id: 'fixture', duration_ms: 1, generated_at: NOW.toISOString() };
const bodies: Record<string, unknown> = {
  '/admin/ops/capabilities': { capabilities: ['collections'], actions: [], topics: [] },
  '/admin/ops/collections': fixture.list,
  '/admin/ops/collections/timeline': fixture.timeline,
  '/admin/ops/collections/live': fixture.live,
  [`/admin/ops/collections/${KASI}`]: fixture.detail,
};

async function open(page: Page, path = '') {
  const methods: string[] = [];
  await page.clock.setFixedTime(NOW);
  await mockAdminSession(page, { roles: ['operator'] });
  await page.route(
    (url) => adminPath(url) in bodies || /\/admin\/ops\/collections\//.test(adminPath(url)),
    (route) => {
      methods.push(route.request().method());
      const url = adminPath(new URL(route.request().url()));
      const known = decodeURIComponent(url);
      return route.fulfill({ json: { data: bodies[known] ?? fixture.detail, meta } });
    },
  );
  await page.goto('/admin/ops/collections' + path);
  return methods;
}

for (const width of [1440, 1100, 390]) {
  test(`수집 일정은 이유와 함께 보기만 한다(${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const methods = await open(page);
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: '공휴일과 절기' }).first()).toBeVisible();
    await expect(main.getByText('수집 6개')).toBeVisible();
    await expect(main.getByText('운영 작업').filter({ visible: true }).first()).toBeVisible();
    // 많이 겹치는 회차가 얼마나 자주 생기는지 보인다.
    await expect(main.getByText('사흘에 한 번쯤').filter({ visible: true })).toBeVisible();
    await expect(main.getByText('많이 겹치는 수집 1개')).toBeVisible();
    await expect(page.getByRole('button', { name: /바꾸기/ })).toHaveCount(0);
    // 1280px보다 좁으면 표 대신 카드로 보인다.
    await expect(
      main.getByRole('table').filter({ hasText: '공휴일과 절기' }).filter({ visible: true }),
    ).toHaveCount(width >= 1280 ? 1 : 0);
    // 화면이 가로로 넘치지 않는다.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
    expect(new Set(methods)).toEqual(new Set(['GET']));
  });
}

test('수집 상세와 부하를 연다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const main = page.getByRole('main');
  await main.getByRole('link', { name: '공휴일과 절기' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/admin/ops/collections/${KASI}$`));
  await expect(main.getByText('한국천문연구원 특일 정보')).toBeVisible();
  await expect(page.getByRole('button', { name: /바꾸기/ })).toHaveCount(0);
  await main.getByRole('link', { name: '수집 목록으로' }).click();
  await main.getByRole('link', { name: '부하', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/ops\/collections\/load$/);
  await expect(main.getByText('발송 대기열 점검').first()).toBeVisible();
});
