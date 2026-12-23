import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/*
 * 비로그인 첫 화면. mocked suite에는 PINVI_API_INTERNAL_URL이 없고 공개 API 주소에도 닿지 않는다 — 값을 넣지 않은
 * 배포와 같다. 그때도 바로 열려 추천여행지를 보이는지 본다. 축제가 있는 화면은 단위 시험(landingView·LandingHero)이 본다.
 */
async function anonymous(page: Page) {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/auth/me',
    (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
  );
}

/** 브라우저 설정에서 글자를 200%로 키운 것과 같다(미디어쿼리의 rem도 함께 커진다). */
async function doubleFontSize(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
}

/** 화면 오른쪽 밖으로 나간 요소. html이 overflow-x: clip이라 scrollWidth로는 안 보인다. 지도는 일부러 잘린다. */
const outside = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('header *, main *, footer *')]
      .filter((el) => !el.closest('[role="group"], svg, .sr-only') && el.offsetWidth > 1)
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
      .map((el) => `${el.tagName} ${el.innerText.slice(0, 20)}`),
  );

test('축제 자료를 받지 못해도 첫 화면은 바로 열려 추천여행지를 보인다', async ({ page }) => {
  await anonymous(page);
  const startedAt = Date.now();
  await page.goto('/', { waitUntil: 'commit' });
  expect(Date.now() - startedAt).toBeLessThan(3_000);
  await expect(page.getByRole('link', { name: '추천여행지 보기' })).toBeVisible();
  await expect(page.getByTestId('landing-panel')).toContainText('경복궁');
  await expect(page.getByTestId('landing-list').getByRole('listitem')).toHaveCount(11);
  await expect(page.getByText('한국관광공사')).toHaveCount(0);
});

for (const width of [390, 1024, 1440]) {
  test(`${width}px에서 지도 점을 모두 누를 수 있다`, async ({ page }) => {
    await anonymous(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const spots = page.getByRole('group', { name: '장소 위치' }).getByRole('button');
    await expect(spots).toHaveCount(11);
    for (const spot of await spots.all()) {
      await spot.click();
      await expect(spot).toHaveAttribute('aria-pressed', 'true');
      const [name = ''] = ((await spot.getAttribute('aria-label')) ?? '').split(',');
      await expect(page.getByTestId('landing-panel').getByRole('heading')).toHaveText(name);
    }
  });
}

for (const width of [320, 390, 1440]) {
  test(`글자 200%, ${width}px에서 첫 화면이 옆으로 넘치지 않는다`, async ({ page }) => {
    await anonymous(page);
    await page.setViewportSize({ width, height: 900 });
    await doubleFontSize(page);
    await page.goto('/');
    await expect(page.getByTestId('landing-panel')).toBeVisible();
    expect(await outside(page)).toEqual([]);
  });
}

for (const width of [320, 390]) {
  test(`글자 200%, ${width}px에서 프로필이 옆으로 넘치지 않는다`, async ({ page }) => {
    const identity = {
      provider_email: 'long-address-for-check@example-travel.com',
      provider_email_verified: true,
      display_name: '여행자',
      linked_at: '2026-12-01T00:00:00Z',
      last_login_at: null,
    };
    await page.route(
      (url) => url.port === '12801' && url.pathname === '/auth/me',
      (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              user_id: '22222222-2222-4222-8222-222222222222',
              email: identity.provider_email,
              nickname: '여행자',
              avatar_url: null,
              status: 'active',
              roles: ['user'],
              email_verified_at: '2026-12-01T00:00:00Z',
              has_password: true,
              oauth_identities: [{ ...identity, provider: 'google' }],
            },
          }),
        }),
    );
    await page.route(
      (url) => url.port === '12801' && url.pathname === '/auth/oauth/providers',
      (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { providers: [{ provider: 'naver', enabled: true }] } }),
        }),
    );
    await page.setViewportSize({ width, height: 900 });
    await doubleFontSize(page);
    await page.goto('/profile');
    await expect(page.getByTestId('google-oauth-unlink')).toBeVisible();
    expect(await outside(page)).toEqual([]);
  });
}
