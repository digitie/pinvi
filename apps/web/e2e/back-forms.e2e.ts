import { expect, test, type Locator, type Page } from './fixtures';
import { json, mockRoutes, tripId, TRIP_VIEW } from './placeFixtures';
import { choosePoiMenu, openTripMenu } from './tripUi';

/*
 * 뒤로 가기 원칙(2027-01-01) — 창이 아닌 화면의 입력, 메뉴 안 단계, 끝난 화면.
 * 지도 위치와 지도 팝업은 `back-map.e2e.ts`가 본다.
 */

const user = {
  user_id: '22222222-2222-4222-8222-222222222222',
  email: 'sample@example.com',
  nickname: '시험 사용자',
  avatar_url: null,
  status: 'active',
  roles: ['user'],
  email_verified_at: '2026-06-01T09:00:00+09:00',
  has_password: true,
  oauth_identities: [],
};
const WIDTHS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
];
const shots = process.env.PINVI_E2E_SHOTS;

const ask = (page: Page) => page.getByTestId('discard-confirm');
const above = (page: Page) =>
  page.evaluate(() => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0);
/** 닫힌 창의 방문 기록이 치워지고 열린 단계가 `open`개 남은 뒤의 뒤로 가기. */
async function back(page: Page, open: number) {
  await expect.poll(() => above(page)).toBe(open);
  await page.goBack();
}

async function signIn(page: Page) {
  await page.route('**/auth/me', (route) => route.fulfill({ json: { data: user } }));
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: user.user_id }));
}

/** 앞 화면을 둔 채 `path`를 연다. */
async function enter(page: Page, path: string) {
  await page.goto('/legal/terms');
  await page.goto(path);
}

/** 쓴 내용이 있으면 한 번 묻고, 계속 쓰면 남고, 버리면 앞 화면으로 나간다. */
async function keepsDraft(page: Page, field: Locator, value: string, name: string) {
  // 화면이 준비되기 전에 쓴 것은 입력으로 치지 않으므로 다시 쓴다. 받아들인 입력은 비우지 않는다. 비우면 그 방문 기록이
  // 치워지는 중이라, 바로 이어진 뒤로 가기가 두 번 간 것이 된다.
  await expect(async () => {
    if ((await field.inputValue()) === value) await field.fill('');
    await field.fill(value);
    await expect.poll(() => above(page), { timeout: 1_000 }).toBe(1);
  }).toPass();
  await back(page, 1);
  await expect(ask(page)).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/confirm-${name}.png` });
  await ask(page).getByRole('button', { name: '계속 쓰기' }).click();
  await expect(ask(page)).toHaveCount(0);
  await expect(field).toHaveValue(value);
  await back(page, 1);
  await ask(page).getByRole('button', { name: '버리기' }).click();
  await expect(page).toHaveURL(/\/legal\/terms$/);
}

for (const { name, ...viewport } of WIDTHS) {
  test.describe(`쓰던 입력 ${name}`, () => {
    test.use({ viewport });

    test('가입 입력은 버린다고 한 뒤에만 나간다', async ({ page }) => {
      await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
      await enter(page, '/signup');
      await keepsDraft(page, page.getByTestId('signup-nickname'), '쓰던 이름', `signup-${name}`);
    });

    test('개인정보 요청 입력은 버린다고 한 뒤에만 나간다', async ({ page }) => {
      await signIn(page);
      await json(page, /.*\/dsr(-requests)?(\?.*)?$/, () => []);
      await enter(page, '/settings/dsr');
      await keepsDraft(page, page.getByLabel('요약'), '쓰던 요약', `dsr-${name}`);
    });

    test('텔레그램 대상 입력은 버린다고 한 뒤에만 나간다', async ({ page }) => {
      await signIn(page);
      await json(page, /.*\/travel-notification-preferences$/, () => ({
        telegram: { departure_days: [] },
        push: {
          departure_days: [],
          daily: false,
          weekly: false,
          weather: false,
          trip_created: false,
          trip_invitation: false,
          trip_join: false,
          send_time: '08:00',
          weekday: 0,
        },
      }));
      await enter(page, '/settings/telegram');
      await keepsDraft(
        page,
        page.locator('main form').getByRole('textbox').first(),
        '-100123',
        `telegram-${name}`,
      );
    });

    test('새 여행 입력칸은 뒤로 가기로 접고 쓴 내용은 먼저 묻는다', async ({ page }) => {
      await signIn(page);
      await json(page, /.*\/trips(\?.*)?$/, () => []);
      await enter(page, '/trips');
      const title = page.getByTestId('trip-create-title');
      const open = page.getByRole('button', { name: '새 여행 만들기' }).first();
      await open.click();
      await expect(title).toBeVisible();
      await back(page, 1);
      await expect(title).toBeHidden();
      await expect(page).toHaveURL(/\/trips$/);

      await open.click();
      await title.fill('쓰던 여행');
      await back(page, 1);
      await expect(ask(page)).toBeVisible();
      if (shots) await page.screenshot({ path: `${shots}/confirm-new-trip-${name}.png` });
      // 확인 창은 뒤로 간 직후에 열려 새 기록을 더하지 않는다.
      await back(page, 1);
      await expect(ask(page)).toHaveCount(0);
      await expect(title).toHaveValue('쓰던 여행');
      await back(page, 1);
      await ask(page).getByRole('button', { name: '버리기' }).click();
      await expect(title).toBeHidden();
      await expect(page).toHaveURL(/\/trips$/);
      await back(page, 0);
      await expect(page).toHaveURL(/\/legal\/terms$/);
    });
  });
}

test.describe('여행 상세', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test.beforeEach(async ({ page }) => {
    await mockRoutes(page);
    await json(page, /.*\/trips(\?.*)?$/, () => []);
  });

  test('쓰던 댓글은 탭을 바꾸거나 뒤로 갈 때 먼저 묻는다', async ({ page }) => {
    await enter(page, `/trips/${tripId}`);
    await page.getByRole('tab', { name: '댓글' }).click();
    const comment = page.getByLabel('댓글 입력');
    await comment.fill('쓰던 댓글');
    await page.getByRole('tab', { name: '일정', exact: true }).click();
    await expect(ask(page)).toBeVisible();
    await ask(page).getByRole('button', { name: '계속 쓰기' }).click();
    await keepsDraft(page, comment, '쓰던 댓글 2', 'comment-1440');
  });

  test('여행 메뉴는 뒤로 가기로 닫히고, 다음 단계에서는 앞 단계로 돌아간다', async ({ page }) => {
    await enter(page, `/trips/${tripId}`);
    const menu = await openTripMenu(page);
    await back(page, 1);
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));

    for (const leave of [
      () => back(page, 2),
      () => page.keyboard.press('Escape'),
      () => page.mouse.click(1200, 700),
    ]) {
      await page.getByTestId('trip-poi-menu').first().click();
      await page.getByRole('button', { name: '다른 날짜로' }).click();
      await expect(page.getByRole('dialog').getByText('2일차')).toBeVisible();
      await leave();
      await expect(page.getByRole('button', { name: '장소 편집' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '장소 편집' })).toHaveCount(0);
    }
  });

  test('장소 편집은 Escape로도 닫히고 쓴 내용은 먼저 묻는다', async ({ page }) => {
    await enter(page, `/trips/${tripId}`);
    // 메뉴가 사라지는 움직임을 늘려, 그동안 누른 Escape도 새로 열린 편집이 받는지 본다.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.1 });
    await choosePoiMenu(page, '장소 편집');
    const editor = page.getByTestId('poi-editor');
    await editor.getByLabel('메모').focus();
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);
    await choosePoiMenu(page, '장소 편집');
    await editor.getByLabel('메모').fill('쓰던 메모');
    await page.keyboard.press('Escape');
    await expect(ask(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ask(page)).toHaveCount(0);
    await expect(editor.getByLabel('메모')).toHaveValue('쓰던 메모');
  });

  test('지운 여행으로 되돌아가지 않는다', async ({ page }) => {
    await page.route(new RegExp(`/trips/${tripId}(\\?.*)?$`), (route, request) =>
      request.method() === 'DELETE' ? route.fulfill({ status: 204 }) : route.fallback(),
    );
    await enter(page, `/trips/${tripId}`);
    await (await openTripMenu(page)).getByRole('button', { name: '여행 삭제' }).click();
    await page.getByTestId('trip-delete-confirm').click();
    await expect(page).toHaveURL(/\/trips$/);
    await back(page, 0);
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });
});

test('목록의 고른 구분은 다른 화면에 갔다 와도 남고 뒤로 가기를 늘리지 않는다', async ({
  page,
}) => {
  await mockRoutes(page);
  const past = { ...TRIP_VIEW.trip, start_date: '2000-01-01', end_date: '2000-01-02' };
  await json(page, /.*\/trips(\?.*)?$/, () => [past]);
  await enter(page, '/trips');
  await page.getByRole('button', { name: /^과거 \d+$/ }).click();
  await page.getByRole('button', { name: '내가 만든 여행' }).click();
  await page.getByTestId('trip-list').getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
  await back(page, 0);
  await expect(page.getByRole('button', { name: /^과거 \d+$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: '내가 만든 여행' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);
});

test('로그인한 뒤 뒤로 가도 로그인 화면이 다시 나오지 않는다', async ({ page }) => {
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  let signedIn = false;
  const no = { error: { code: 'TOKEN_INVALID', message: '로그인이 필요합니다.' } };
  await page.route(/\/auth\/(me|refresh)$/, (route) =>
    signedIn ? route.fulfill({ json: { data: user } }) : route.fulfill({ status: 401, json: no }),
  );
  await page.route('**/auth/login', (route) => {
    signedIn = true;
    return route.fulfill({ json: { data: user } });
  });
  await json(page, /.*\/trips(\?.*)?$/, () => []);
  await enter(page, '/login?next=%2Ftrips');
  await page.getByTestId('login-email').fill('sample@example.com');
  await page.getByTestId('login-password').fill('example-pass-1');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/trips$/);
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);
});

test('로그인이 풀려 옮겨 온 로그인 화면에서 뒤로 가면 앞 화면으로 나간다', async ({ page }) => {
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  await page.route(/\/(auth\/(me|refresh)|trips)(\?.*)?$/, (route, request) =>
    ['fetch', 'xhr'].includes(request.resourceType())
      ? route.fulfill({
          status: 401,
          json: { error: { code: 'TOKEN_INVALID', message: '로그인이 필요합니다.' } },
        })
      : route.fallback(),
  );
  await enter(page, '/trips');
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.goBack();
  await expect(page).toHaveURL(/\/legal\/terms$/);
});

for (const slow of [0, 2_500, 5_000]) {
  test(`창을 연 채 로그인이 풀려도 만료된 화면이 기록에 남지 않는다${slow ? ` (로그인 화면이 ${slow}ms 늦게 옴)` : ''}`, async ({
    page,
  }) => {
    await signIn(page);
    await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
    await json(page, /.*\/trips(\?.*)?$/, () => []);
    await enter(page, '/trips');
    await page.getByRole('button', { name: '새 여행 만들기' }).first().click();
    await page.getByTestId('trip-create-title').fill('쓰던 여행');
    await expect.poll(() => above(page)).toBe(1);
    await page.route(/\/(auth\/(me|refresh)|trips)(\?.*)?$/, (route, request) =>
      ['fetch', 'xhr'].includes(request.resourceType())
        ? route.fulfill({
            status: 401,
            json: { error: { code: 'TOKEN_INVALID', message: '로그인이 필요합니다.' } },
          })
        : route.fallback(),
    );
    await page.route(/\/login\?next=/, async (route, request) => {
      if (request.isNavigationRequest()) await new Promise((done) => setTimeout(done, slow));
      await route.fallback();
    });
    await page.getByTestId('trip-create-submit').click();
    await expect(page).toHaveURL(/\/login\?next=/, { timeout: 15_000 });
    await expect(page.getByTestId('login-email')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });
}

test('새로 만든 초대·공유 링크는 복사하지 않았을 때만 먼저 묻는다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockRoutes(page);
  await signIn(page);
  await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
    ...TRIP_VIEW,
    trip: { ...TRIP_VIEW.trip, owner_user_id: user.user_id },
  }));
  const common = { expires_at: '2099-01-01T00:00:00Z', revoked_at: null };
  const invite = {
    ...common,
    invite_id: '55555555-5555-4555-8555-555555555555',
    role: 'viewer',
    mode: 'single',
    max_uses: 1,
    used_count: 0,
    email: null,
    email_bound: false,
  };
  await page.route(/\/join-invites$/, (route, request) =>
    route.fulfill({
      json: {
        data:
          request.method() === 'POST'
            ? { ...invite, url: `https://example.com/join/${tripId}/sample` }
            : { invites: [], requests: [] },
      },
    }),
  );
  await json(page, /\/share-tokens$/, () => ({
    ...common,
    share_id: '66666666-6666-4666-8666-666666666666',
    trip_id: tripId,
    visibility: 'view_only',
    token: 'sample-share',
    url: `https://example.com/shared/${tripId}/sample-share`,
    last_used_at: null,
    created_at: '2026-06-10T00:00:00Z',
  }));
  await enter(page, `/trips/${tripId}`);
  const plan = page.getByRole('tab', { name: '일정', exact: true });
  for (const { mode, make, shown, copy } of [
    {
      mode: '일정 공유',
      make: '링크 만들기',
      shown: page.getByTestId('new-share-url'),
      copy: '링크 복사',
    },
    {
      mode: '동행 초대',
      make: '초대 링크 만들기',
      shown: page.getByLabel('새 동행 초대 주소'),
      copy: '초대 링크 복사',
    },
  ]) {
    await page.getByRole('tab', { name: '공유' }).click();
    await page.getByRole('button', { name: mode }).click();
    await page.getByRole('button', { name: make, exact: true }).click();
    await expect(shown).toBeVisible();
    for (const leave of [() => back(page, 1), () => plan.click()]) {
      await leave();
      await expect(ask(page)).toContainText('링크를 복사하지 않고 닫을까요?');
      await ask(page).getByRole('button', { name: '계속 보기' }).click();
      await expect(ask(page)).toHaveCount(0);
      await expect(shown).toBeVisible();
    }
    await page.getByRole('button', { name: copy, exact: true }).click();
    await expect.poll(() => above(page)).toBe(0);
    await plan.click();
    await expect(ask(page)).toHaveCount(0);
    await expect(shown).toHaveCount(0);
  }
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);
});

test('초대 확인 단계는 뒤로 가기와 Escape로 앞 단계로 돌아간다', async ({ page }) => {
  await signIn(page);
  await json(page, new RegExp(`/trips/${tripId}/join-preview$`), () => ({
    trip_id: tripId,
    title: '부산 동행',
    start_date: null,
    end_date: null,
    role: 'viewer',
    mode: 'group',
    status: 'available',
    email_bound: false,
    expires_at: '2099-12-31T00:00:00Z',
  }));
  await enter(page, `/join/${tripId}/example-join-invitation`);
  const ready = page.getByRole('button', { name: '참여 요청', exact: true });
  const sure = page.getByRole('button', { name: '요청 확정', exact: true });
  for (const leave of [() => back(page, 1), () => page.keyboard.press('Escape')]) {
    await ready.click();
    await expect(sure).toBeVisible();
    await leave();
    await expect(sure).toHaveCount(0);
    await expect(ready).toBeVisible();
  }
});

test('공유 화면에서 고친 여행 정보는 버린다고 한 뒤에만 나간다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockRoutes(page);
  await page.route('**/auth/me', (route) => route.fulfill({ json: { data: user } }));
  await json(page, /.*\/trips\/[0-9a-f-]{36}\/shared\/[^/]+$/, () => ({
    visibility: 'edit',
    trip: { ...TRIP_VIEW.trip, owner_user_id: '77777777-7777-4777-8777-777777777777' },
    days: TRIP_VIEW.days,
    broken_feature_count: 0,
  }));
  await json(page, /.*\/shared\/[^/]+\/comments(\?.*)?$/, () => []);
  await enter(page, `/shared/${tripId}/share-token-abc`);
  const form = page.getByRole('form', { name: '공유 여행 정보 편집' });
  await keepsDraft(page, form.getByRole('textbox').first(), '고친 제목', 'shared-390');
});

test('신고와 비밀번호 입력도 버린다고 한 뒤에만 나간다', async ({ page }) => {
  await signIn(page);
  await json(page, /.*\/users\/me\/content-reports(\?.*)?$/, () => []);
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  await page.route(/\/auth\/me\/password\/reset-request$/, (route) =>
    route.fulfill({ json: { data: { accepted: true } } }),
  );
  await enter(page, '/settings/moderation');
  await keepsDraft(page, page.getByLabel('신고 내용'), '쓰던 신고', 'moderation');
  await page.goto('/profile');
  await page.locator('#password').getByRole('button', { name: /메일/ }).click();
  await keepsDraft(page, page.getByLabel('새 비밀번호', { exact: true }), 'example-pass', 'pass');
});

test('가입을 마친 뒤 뒤로 가도 가입 화면이 다시 나오지 않는다', async ({ page }) => {
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  await json(page, /.*\/auth\/register$/, () => ({
    user: {
      user_id: user.user_id,
      email: user.email,
      status: 'pending_verification',
      email_verified_at: null,
    },
    verification_email_dispatched: true,
  }));
  await enter(page, '/signup');
  await page.getByTestId('signup-email').fill(user.email);
  await page.getByTestId('signup-password').fill('example-pass-1');
  await page.getByTestId('signup-nickname').fill('시험');
  await page.getByTestId('signup-consent-required-all').check();
  await page.getByTestId('signup-submit').click();
  await expect(page).toHaveURL(/\/signup\/verify-pending/);
  await expect(ask(page)).toHaveCount(0);
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);
});

test('"내 정보"로 돌아간 뒤 뒤로 가도 나온 설정 화면이 다시 열리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await json(page, /.*\/users\/me\/content-reports(\?.*)?$/, () => []);
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  await json(page, /.*\/dsr(-requests)?(\?.*)?$/, () => []);
  await enter(page, '/settings');
  await page.locator('main a[href="/settings/dsr"]').first().click();
  await expect(page).toHaveURL(/\/settings\/dsr$/);
  await page.getByRole('link', { name: '내 정보' }).first().click();
  await expect(page).toHaveURL(/\/settings$/);
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);
});

test('휴지통과 장소별 날씨의 되돌아가기 링크는 나온 화면을 남기지 않는다', async ({ page }) => {
  await mockRoutes(page);
  await json(page, /.*\/trips(\?.*)?$/, () => []);
  await json(page, /.*\/trips\/[0-9a-f-]{36}\/days\/1\/weather\/brief$/, () => ({
    date: '2026-07-01',
    places: [],
  }));
  await enter(page, '/trips');
  await page.goto('/trips/trash');
  await page.getByRole('link', { name: '내 여행으로' }).click();
  await expect(page).toHaveURL(/\/trips$/);
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);

  const weather = `/trips/${tripId}/weather/1?date=2026-07-01`;
  for (const [from, link, to] of [
    ['/trips', '여행 목록', /\/trips$/],
    [`/trips/${tripId}`, '여행 일정 보기', new RegExp(`/trips/${tripId}$`)],
  ] as const) {
    await enter(page, from);
    await page.goto(weather);
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page).toHaveURL(to);
    await back(page, 0);
    await expect(page).toHaveURL(/\/legal\/terms$/);
  }
});

test('PC에서도 프로필 풍선은 뒤로 가기로 그것만 닫힌다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockRoutes(page);
  await json(page, /.*\/trips(\?.*)?$/, () => []);
  await enter(page, '/trips');
  await page.getByRole('button', { name: '프로필 메뉴' }).click();
  const menu = page.getByRole('dialog', { name: '프로필 메뉴' });
  await expect(menu).toBeVisible();
  await back(page, 1);
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/\/trips$/);
});

test('PC에서도 장소의 첨부는 뒤로 가기로 그것만 접힌다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockRoutes(page);
  await enter(page, `/trips/${tripId}`);
  await choosePoiMenu(page, /^파일/);
  const panel = page.getByTestId('trip-attachment-panel').first();
  await expect(panel).toBeVisible();
  await back(page, 1);
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
});

test('검색 결과로 장소를 넣는 창은 쓴 메모를 먼저 묻는다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockRoutes(page);
  await json(page, /.*:\d+\/search\?.*$/, () => ({
    results: [
      {
        source: 'address',
        name: '강원 춘천시 예시로 1',
        coord: { lon: 127.73, lat: 37.88 },
        address: '강원 춘천시 예시로 1',
      },
    ],
    degraded_sources: [],
  }));
  await enter(page, `/trips/${tripId}`);
  await page
    .getByRole('textbox', { name: /장소 검색/ })
    .first()
    .fill('예시로');
  await page.getByTestId('map-search-result-address').first().click();
  const dialog = page.getByTestId('search-place-dialog');
  await expect(dialog).toBeVisible();
  await back(page, 1);
  await expect(dialog).toHaveCount(0);
  await page
    .getByRole('textbox', { name: /장소 검색/ })
    .first()
    .fill('예시로');
  await page.getByTestId('map-search-result-address').first().click();
  await dialog.getByLabel('메모').fill('쓰던 메모');
  await back(page, 1);
  await expect(ask(page)).toBeVisible();
  await ask(page).getByRole('button', { name: '계속 쓰기' }).click();
  await expect(dialog.getByLabel('메모')).toHaveValue('쓰던 메모');
});

test('지금만 보이는 토큰은 복사하지 않았을 때만 먼저 묻는다', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await signIn(page);
  await page.route(/.*\/users\/me\/mcp-tokens$/, (route, request) =>
    route.fulfill({
      json: {
        data:
          request.method() === 'POST'
            ? {
                token_id: '33333333-3333-4333-8333-333333333333',
                name: '시험',
                token: 'sample-token-value',
                masked_token: 'sample…',
                scopes: ['mcp:read'],
                expires_at: '2099-01-01T00:00:00Z',
                created_at: '2026-06-10T00:00:00Z',
                last_used_at: null,
                revoked_at: null,
              }
            : [],
        meta: {},
      },
    }),
  );
  await enter(page, '/settings/mcp-tokens');
  const token = page.getByTestId('settings-mcp-issued');
  const issue = page.locator('main form').getByRole('button').last();
  await issue.click();
  await expect(token).toBeVisible();
  await back(page, 1);
  await expect(ask(page)).toContainText('토큰을 복사하지 않고 닫을까요?');
  if (shots) {
    for (const { name, ...viewport } of WIDTHS) {
      await page.setViewportSize(viewport);
      await page.screenshot({ path: `${shots}/confirm-token-${name}.png` });
    }
  }
  await ask(page).getByRole('button', { name: '계속 보기' }).click();
  await expect(token).toBeVisible();
  await page.getByRole('button', { name: '토큰 복사' }).click();
  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(ask(page)).toHaveCount(0);
  await expect(token).toHaveCount(0);
  await back(page, 0);
  await expect(page).toHaveURL(/\/legal\/terms$/);
});
