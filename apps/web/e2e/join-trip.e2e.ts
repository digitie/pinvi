import { expect, test, type Page } from './fixtures';

const tripId = '11111111-1111-4111-8111-111111111111';
const entry = '/join/' + tripId;
const invite = 'example-join-invitation';
const viewer = {
  user_id: '88888888-8888-4888-8888-888888888888',
  email: 'guest@example.com',
  nickname: '동행자',
  avatar_url: null,
  status: 'active',
  roles: ['user'],
  email_verified_at: '2026-06-01T09:00:00+09:00',
  has_password: true,
  oauth_identities: [],
};
const preview = {
  trip_id: tripId,
  title: '부산 동행',
  start_date: null,
  end_date: null,
  role: 'viewer',
  mode: 'group',
  status: 'available',
  email_bound: false,
  expires_at: '2099-12-31T00:00:00Z',
};

async function invitation(page: Page) {
  let signedIn = false;
  let posts = 0;
  const unauthorized = { error: { code: 'TOKEN_INVALID', message: '로그인이 필요합니다.' } };
  await page.route('**/auth/me', (route) =>
    signedIn
      ? route.fulfill({ json: { data: viewer } })
      : route.fulfill({ status: 401, json: unauthorized }),
  );
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: unauthorized }),
  );
  await page.route('**/trips/' + tripId + '/join-preview', (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: invite });
    return route.fulfill({ json: { data: preview } });
  });
  await page.route('**/trips/' + tripId + '/join', (route) => {
    expect(signedIn).toBe(true);
    expect(route.request().postDataJSON()).toEqual({
      token: invite,
      expected_user_id: viewer.user_id,
    });
    posts++;
    return route.fulfill({ json: { data: { ...preview, status: 'pending' } } });
  });
  return {
    login: () => {
      signedIn = true;
    },
    submits: () => posts,
  };
}

test('동행 초대는 로그인 복귀 뒤 본인이 확정해야 한 번 신청한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const flow = await invitation(page);
  await page.goto(entry + '/' + invite);
  const login = page.getByRole('link', { name: '로그인', exact: true });
  await expect(login).toHaveAttribute('href', '/login?next=' + encodeURIComponent(entry));
  await expect(page.getByRole('link', { name: '회원가입', exact: true })).toHaveAttribute(
    'href',
    '/signup?next=' + encodeURIComponent(entry),
  );
  expect(flow.submits()).toBe(0);
  flow.login();
  await page.goto(entry);
  await expect(page.getByText(viewer.email)).toBeVisible();
  await page.getByRole('button', { name: '참여 요청', exact: true }).click();
  expect(flow.submits()).toBe(0);
  await page.getByRole('button', { name: '요청 확정', exact: true }).click();
  await expect(page.getByText('승인 대기', { exact: true })).toBeVisible();
  expect(flow.submits()).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
