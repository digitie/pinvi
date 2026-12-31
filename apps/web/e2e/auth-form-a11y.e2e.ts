import { expect, test } from './fixtures';

// 로그인 페이지는 마운트 시 oauth providers를 조회하므로 mock해 둔다.
async function mockProviders(page: import('@playwright/test').Page) {
  await page.route(/.*\/auth\/oauth\/providers$/, async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { providers: [{ provider: 'google', enabled: true }] } }),
    });
  });
}

test('잘못된 이메일 제출 시 필드별 오류 + aria-invalid가 표시된다', async ({ page }) => {
  await mockProviders(page);
  await page.goto('/login');

  await page.getByTestId('login-email').fill('not-an-email');
  await page.getByTestId('login-password').fill('whatever');
  await page.getByTestId('login-submit').click();

  // 필드 오류 메시지(role=alert)가 이메일 입력에 연결되어 보인다.
  const emailError = page.locator('#login-email-error');
  await expect(emailError).toBeVisible();
  await expect(emailError).toHaveText(/이메일/);

  // aria-invalid + aria-describedby 연결 확인.
  const emailInput = page.getByTestId('login-email');
  await expect(emailInput).toHaveAttribute('aria-invalid', 'true');
  await expect(emailInput).toHaveAttribute('aria-describedby', /login-email-error/);
});

test('label 클릭으로 입력에 포커스가 간다(label↔input 연결)', async ({ page }) => {
  await mockProviders(page);
  await page.goto('/login');

  await page.getByText('이메일', { exact: true }).click();
  await expect(page.getByTestId('login-email')).toBeFocused();
});

test('비밀번호 8자 미만 회원가입은 비밀번호 오류를 알린다', async ({ page }) => {
  await page.goto('/signup');

  await page.getByTestId('signup-email').fill('user@example.com');
  await page.getByTestId('signup-password').fill('short');
  await page.getByTestId('signup-nickname').fill('테스터');
  // 필수 약관 전체 동의 후 제출 → 비밀번호 길이 검증으로 막힌다.
  await page.getByTestId('signup-consent-required-all').check();
  await page.getByTestId('signup-submit').click();

  const pwError = page.locator('#signup-password-error');
  await expect(pwError).toBeVisible();
  await expect(pwError).toHaveText(/8자/);
  await expect(page.getByTestId('signup-password')).toHaveAttribute('aria-invalid', 'true');
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 1440, height: 900 },
]) {
  test(`로그인: 글자를 200%로 키워도 안쪽이 넘치지 않고 보이는 순서대로 초점이 간다 ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockProviders(page);
    await page.goto('/login');
    const email = page.getByTestId('login-email');
    await expect(page.getByTestId('login-submit')).toBeEnabled();
    const news = page.getByRole('complementary', { name: '여행 소식' });
    const formBox = (await email.boundingBox())!;
    const newsBox = (await news.boundingBox())!;
    const formFirst = await email.evaluate(
      (el, other) => Boolean(el.compareDocumentPosition(other!) & Node.DOCUMENT_POSITION_FOLLOWING),
      await news.elementHandle(),
    );
    expect(formFirst).toBe(viewport.width < 768);
    expect(viewport.width < 768 ? formBox.y < newsBox.y : newsBox.x < formBox.x).toBe(true);

    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    // 문서 폭뿐 아니라 안에서 따로 넘치거나 밖으로 나간 상자도 본다.
    const over = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('body *')]
        .filter((el) => {
          if (!el.checkVisibility() || el.closest('.sr-only, [aria-hidden=true], svg'))
            return false;
          const box = el.getBoundingClientRect();
          const scrolls = ['auto', 'scroll'].includes(getComputedStyle(el).overflowX);
          return (
            box.width > 1 &&
            (box.right > innerWidth + 1 || (scrolls && el.scrollWidth > el.clientWidth + 1))
          );
        })
        .map((el) => el.outerHTML.slice(0, 100)),
    );
    expect(over).toEqual([]);
  });
}

for (const path of ['/login', '/signup']) {
  test(`글자를 200%로 키운 768px 화면에서 입력칸과 단추가 화면 안에 있다 ${path}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await mockProviders(page);
    await page.goto(path);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const cut = await page.locator('#main').evaluate((main) =>
      [...main.querySelectorAll<HTMLElement>('*')]
        .filter((el) => el.checkVisibility() && !el.closest('.sr-only, svg'))
        .filter((el) => {
          const box = el.getBoundingClientRect();
          return box.width > 1 && (box.right > innerWidth - 8 || box.left < 0);
        })
        .map((el) => el.outerHTML.slice(0, 100)),
    );
    expect(cut).toEqual([]);
  });
}
