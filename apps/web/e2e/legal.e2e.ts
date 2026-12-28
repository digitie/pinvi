import { mockTripUser } from './tripUser';
import { expect, test } from './fixtures';

/**
 * 법무 표면(Long Document) — T-316. 이 표면에는 e2e가 0건이었다.
 * measure 65ch·본문 16px·중립 초안 배너·공개 chrome(문서 간 이동)을 회귀로 고정한다.
 */

test('법무 문서가 Long Document 규격으로 렌더되고 공개 chrome을 쓴다', async ({ page }) => {
  await page.goto('/legal/terms-of-service');

  const doc = page.getByTestId('legal-doc');
  await expect(doc).toBeVisible();

  // measure: 65ch 프로브와 비교(문서에 박힌 값). 여유 2px.
  const { docWidth, probe, bodyFontSize } = await page.evaluate(() => {
    const article = document.querySelector('[data-testid="legal-doc"]') as HTMLElement;
    const paragraph = article.querySelector('section p') as HTMLElement;
    const probeEl = document.createElement('div');
    probeEl.style.width = '65ch';
    probeEl.style.position = 'absolute';
    probeEl.style.visibility = 'hidden';
    article.appendChild(probeEl);
    const probeWidth = probeEl.getBoundingClientRect().width;
    probeEl.remove();
    return {
      docWidth: article.getBoundingClientRect().width,
      probe: probeWidth,
      bodyFontSize: getComputedStyle(paragraph).fontSize,
    };
  });
  expect(docWidth).toBeLessThanOrEqual(probe + 2);
  // 본문은 보조 텍스트가 아니라 주 콘텐츠다.
  expect(bodyFontSize).toBe('16px');

  // 초안 배너는 error 팔레트를 쓰지 않는다(진짜 오류 신호를 죽이지 않게).
  const banner = page.getByTestId('legal-draft-banner');
  await expect(banner).toBeVisible();
  const bannerBg = await banner.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bannerBg).not.toBe('rgb(253, 236, 234)');

  // 공개 chrome — 워드마크 + colophon의 법무 링크로 문서 간 이동이 된다.
  await expect(page.getByRole('link', { name: 'Pinvi 홈' })).toBeVisible();
  await page.getByRole('link', { name: '개인정보 처리방침' }).click();
  await expect(page).toHaveURL(/\/legal\/privacy-policy$/);
  await expect(page.getByTestId('legal-doc')).toBeVisible();

  // 4번째 문서도 colophon에서 도달할 수 있다(수기 목록이라 빠져 있었다).
  await expect(page.getByRole('link', { name: '개인위치정보 수집·이용' })).toBeVisible();
});

test('데이터 출처·라이선스 고지는 colophon에서 닿고, 제목 단계를 건너뛰지 않으며, 외부 링크는 새 창 noopener noreferrer다', async ({
  page,
}) => {
  await page.goto('/legal/terms-of-service');
  await page.getByRole('link', { name: '데이터 출처·라이선스' }).click();
  await expect(page).toHaveURL(/\/legal\/data-sources$/);

  const doc = page.getByTestId('legal-doc');
  await expect(
    doc.getByRole('heading', { level: 1, name: 'Pinvi 데이터 출처·라이선스 고지' }),
  ).toBeVisible();
  await expect(
    doc.getByRole('heading', { level: 2, name: '3. 지금 보여 주는 출처' }),
  ).toBeVisible();
  await expect(doc.getByRole('heading', { level: 3, name: '한국관광공사 TourAPI' })).toBeVisible();
  await expect(doc.getByRole('heading', { level: 3, name: '위키백과' })).toBeVisible();

  // 제목은 h1에서 시작해 한 단계씩만 내려간다(h2 없이 h3가 나오지 않는다).
  const levels = await doc
    .locator('h1, h2, h3, h4, h5, h6')
    .evaluateAll((els) => els.map((el) => Number(el.tagName.slice(1))));
  expect(levels[0]).toBe(1);
  for (let i = 1; i < levels.length; i += 1) {
    expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
  }

  // 외부 링크: 새 창 + noopener noreferrer, 링크 글자는 목적지 이름이고 새 창 안내가 붙는다.
  const external = await doc.locator('a[href^="http"]').evaluateAll((els) =>
    els.map((el) => ({
      href: el.getAttribute('href'),
      rel: el.getAttribute('rel'),
      target: el.getAttribute('target'),
      text: (el.textContent ?? '').trim(),
    })),
  );
  expect(external.length).toBeGreaterThan(20);
  for (const link of external) {
    expect(link.href, link.text).toMatch(/^https:\/\//);
    expect(link.rel, link.text).toBe('noopener noreferrer');
    expect(link.target, link.text).toBe('_blank');
    expect(link.text).toMatch(/\S.*\(새 창\)$/);
    expect(link.text).not.toMatch(/^(여기|링크|바로가기)/);
  }
  await expect(
    doc.getByRole('link', { name: /^CC BY-SA 4\.0 라이선스\s?\(새 창\)$/ }),
  ).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko');
});

for (const width of [320, 390]) {
  test(`데이터 출처·라이선스 고지는 ${width}px 모바일 너비에서 가로로 넘치지 않고 링크가 44px 표적이다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/legal/data-sources');
    const doc = page.getByTestId('legal-doc');
    await expect(
      doc.getByRole('heading', { level: 1, name: 'Pinvi 데이터 출처·라이선스 고지' }),
    ).toBeVisible();

    // 페이지 전체가 가로로 스크롤되지 않는다(긴 출처 이름·라이선스 문구·링크 줄이 줄바꿈된다).
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);

    // 외부 링크는 화면 폭 안에 있고 터치 표적 44px(min-h-11) 이상이다.
    const boxes = await doc.locator('a[href^="http"]').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent ?? '').trim(),
          left: r.left,
          right: r.right,
          height: r.height,
        };
      }),
    );
    expect(boxes.length).toBeGreaterThan(20);
    for (const box of boxes) {
      expect(box.left, box.text).toBeGreaterThanOrEqual(0);
      expect(box.right, box.text).toBeLessThanOrEqual(width);
      expect(box.height, box.text).toBeGreaterThanOrEqual(44);
    }

    // 바닥글(colophon)에서 이 문서로 다시 닿는 링크가 화면 안에 보인다.
    const footerLink = page.getByRole('contentinfo').getByRole('link', {
      name: '데이터 출처·라이선스',
    });
    await footerLink.scrollIntoViewIfNeeded();
    await expect(footerLink).toBeInViewport();
    await expect(footerLink).toHaveAttribute('href', '/legal/data-sources');
  });
}

for (const width of [1280, 390]) {
  test(`로그인한 앱의 설정 화면(${width}px)에서 약관·정책 링크로 데이터 출처 고지에 닿는다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route(
      (url) => url.port === '12801' && url.pathname === '/users/me/mcp-tokens',
      async (route, request) => {
        if (request.method() !== 'GET') return route.fallback();
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: [] }),
        });
      },
    );

    await mockTripUser(page);
    await page.goto('/settings/mcp-tokens');
    await expect(page.getByRole('heading', { name: 'MCP 토큰' })).toBeVisible();

    // 앱 셸에는 공개 바닥글이 없다 — 설정의 '약관·정책' 목록이 앱 안의 길이다.
    const nav = page.getByRole('navigation', { name: '약관·정책' });
    await nav.scrollIntoViewIfNeeded();
    await expect(nav).toBeInViewport();
    await expect(nav.getByRole('link')).toHaveCount(5);
    const link = nav.getByRole('link', { name: '데이터 출처·라이선스' });
    await expect(link).toHaveAttribute('href', '/legal/data-sources');
    expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);

    await link.click();
    await expect(page).toHaveURL(/\/legal\/data-sources$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pinvi 데이터 출처·라이선스 고지' }),
    ).toBeVisible();
  });
}

test('이용약관에 제3자 콘텐츠 조항(제6조)이 있다', async ({ page }) => {
  await page.goto('/legal/terms-of-service');
  const doc = page.getByTestId('legal-doc');
  await expect(doc.getByText('버전 draft-0.2', { exact: false })).toBeVisible();
  await expect(doc.getByRole('heading', { level: 2, name: '제6조 (제3자 콘텐츠)' })).toBeVisible();
  await expect(doc.getByText(/위키백과 발췌는 누구나 편집할 수 있는 문서/)).toBeVisible();
});
