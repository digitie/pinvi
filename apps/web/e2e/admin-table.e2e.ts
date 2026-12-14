import { type Page, expect, test } from './fixtures';

// AdminTable(@tanstack/react-table + react-virtual) 동작 세부 검증.
// 관리자 사용자 표와 공용 API 호출 표의 정렬·로딩·페이지 이동을 확인한다.
// 주의: 응답은 ApiClient에서 Zod로 파싱되므로 user_id/request_id는 반드시 유효한 UUID여야 한다.

const adminUser = {
  user_id: '77777777-7777-4777-8777-777777777777',
  email: 'admin@example.com',
  nickname: '관리자',
  avatar_url: null,
  status: 'active',
  roles: ['user', 'admin'],
  email_verified_at: '2026-06-01T09:00:00+09:00',
  has_password: true,
  oauth_identities: [],
};

// 정렬 결정성을 위해 닉네임/가입일이 서로 다른 3행(목 순서: charlie, alice, bob).
const UID = {
  charlie: '11111111-1111-4111-8111-111111111111',
  alice: '22222222-2222-4222-8222-222222222222',
  bob: '33333333-3333-4333-8333-333333333333',
};

function userRow(id: string, nickname: string, createdAt: string) {
  return {
    user_id: id,
    email_masked: `${nickname}@example.com`,
    nickname,
    status: 'active',
    roles: ['user'],
    email_verified_at: '2026-06-01T09:00:00+09:00',
    created_at: createdAt,
  };
}

const THREE_USERS = [
  userRow(UID.charlie, 'charlie', '2026-03-01T00:00:00+09:00'),
  userRow(UID.alice, 'alice', '2026-01-01T00:00:00+09:00'),
  userRow(UID.bob, 'bob', '2026-02-01T00:00:00+09:00'),
];

const usersRowId = (uid: string) => `admin-users-row-${uid}`;

async function mockUsers(
  page: Page,
  items: ReturnType<typeof userRow>[],
  opts: { delayMs?: number } = {},
) {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/users',
    async (route) => {
      if (opts.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, opts.delayMs));
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: { items, total: items.length, page: 1, limit: 50 },
        }),
      });
    },
  );
}

function rowOrder(page: Page) {
  return page
    .locator('tbody tr[data-testid^="admin-users-row-"]')
    .evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-testid')));
}

// request_id는 UUID여야 파싱을 통과한다(스키마 z.string().uuid()).
const apiUuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;

async function mockApiCalls(page: Page, count: number) {
  const rows = Array.from({ length: count }, (_, i) => ({
    call_id: `c_${String(i).padStart(32, '0')}`,
    target: 'kma',
    url: `/weather/${i}`,
    operation: `/weather/${i}`,
    status: 200,
    method: 'GET',
    duration_ms: 10 + i,
    request_id: apiUuid(i),
    started_at: '2026-06-01T00:00:00+09:00',
    ended_at: '2026-06-01T00:00:01+09:00',
  }));
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/calls/outbound/list',
    async (route) => {
      const next = new URL(route.request().url()).searchParams.has('cursor');
      await route.fulfill({
        json: {
          data: next ? rows.slice(50) : rows.slice(0, 50),
          meta: {
            request_id: 'fixture', duration_ms: 1,
            page: { page_size: 50, next_cursor: rows.length > 50 && !next ? 'page-2' : null },
          },
        },
      });
    },
  );
}

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/auth/me',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: adminUser }),
      });
    },
  );
});

test('table/columnheader role과 정렬 가능 헤더(버튼)를 렌더한다', async ({ page }) => {
  await mockUsers(page, THREE_USERS);
  await page.goto('/admin/users');

  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /이메일/ })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /닉네임/ })).toBeVisible();
  // 정렬 가능 컬럼은 헤더 버튼이 있고, roles 컬럼은 정렬 불가 → 버튼 없음
  await expect(page.getByTestId('admin-table-sort-nickname')).toBeVisible();
  await expect(page.getByTestId('admin-table-sort-roles')).toHaveCount(0);
});

test('헤더 클릭으로 asc→desc 정렬하고 aria-sort를 갱신한다', async ({ page }) => {
  await mockUsers(page, THREE_USERS);
  await page.goto('/admin/users');
  await expect(page.getByTestId(usersRowId(UID.alice))).toBeVisible();

  expect(await rowOrder(page)).toEqual([
    usersRowId(UID.charlie),
    usersRowId(UID.alice),
    usersRowId(UID.bob),
  ]);

  const nicknameHeader = page.getByRole('columnheader', { name: /닉네임/ });
  await page.getByTestId('admin-table-sort-nickname').click();
  expect(await rowOrder(page)).toEqual([
    usersRowId(UID.alice),
    usersRowId(UID.bob),
    usersRowId(UID.charlie),
  ]);
  await expect(nicknameHeader).toHaveAttribute('aria-sort', 'ascending');

  await page.getByTestId('admin-table-sort-nickname').click();
  expect(await rowOrder(page)).toEqual([
    usersRowId(UID.charlie),
    usersRowId(UID.bob),
    usersRowId(UID.alice),
  ]);
  await expect(nicknameHeader).toHaveAttribute('aria-sort', 'descending');
});

test('빈 목록은 안내 문구를 표시한다', async ({ page }) => {
  await mockUsers(page, []);
  await page.goto('/admin/users');
  await expect(page.getByText('항목이 없습니다.')).toBeVisible();
});

test('로딩 중에는 안내 문구를 보였다가 데이터로 대체된다', async ({ page }) => {
  await mockUsers(page, THREE_USERS, { delayMs: 1200 });
  await page.goto('/admin/users');
  await expect(page.getByText('불러오는 중…')).toBeVisible();
  await expect(page.getByTestId(usersRowId(UID.alice))).toBeVisible();
});

test('공용 API 호출 표가 페이지 cursor로 다음 쪽을 읽는다', async ({ page }) => {
  await mockApiCalls(page, 60);
  await page.goto('/admin/api-calls');
  const explorer = page.getByRole('region', { name: 'API 호출', exact: true });
  await expect(explorer).toHaveCSS('container-name', 'ops-calls');
  const table = page.getByRole('table', { name: '아웃바운드 호출' });
  await expect(table.getByText('GET /weather/0', { exact: true })).toBeVisible();
  await expect(table.getByText('GET /weather/50', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await expect(table.getByText('GET /weather/50', { exact: true })).toBeVisible();
  await expect(table.getByText('GET /weather/0', { exact: true })).toHaveCount(0);
});
