import {
  expectAdminDrawerClosed,
  expectAdminDrawerLeft,
  expectAdminShellHeader,
  expectAdminShellNavigation,
  expectAdminShellWidth,
} from '@kor-travel/ui/ops-browser-test';
import { test, expect } from './fixtures';
import { adminPath, mockAdminSession } from './admin-session';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { join } from 'node:path';

// 공통 관리자 셸(@kor-travel/ui AdminShell). lg(1024) 이상은 좌측 rail, 그 아래는 상단 바의
// 메뉴 버튼으로 여는 좌측 drawer다. drawer가 열린 동안 메뉴가 DOM에 두 벌이고 메뉴 버튼은 Radix
// aria-hidden 뒤에 있어 data-slot과 dialog 범위로 찾는다.
const RAIL = '[data-slot="admin-shell-rail"]';
const HEADER = '[data-slot="admin-shell-header"]';
const TITLE = '[data-slot="admin-shell-title"]';
const DESCRIPTION = '[data-slot="admin-shell-description"]';

const user = {
  user_id: '77777777-7777-4777-8777-777777777777',
  roles: ['admin'],
};

async function mockAdmin(page: Page) {
  await mockAdminSession(page, user);
  for (const path of ['/admin/trips', '/admin/users'])
    await page.route(
      (url) => adminPath(url) === path,
      (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 50 } }),
        }),
    );
}

async function expectTripsMenu(nav: Locator) {
  await expect(nav.getByRole('link')).toHaveCount(35);
  await expect(nav.getByRole('link', { name: '설정', exact: true })).toHaveAttribute(
    'href',
    '/admin/general-settings',
  );
  await expect(nav.getByRole('link', { name: '비밀번호·키', exact: true })).toHaveAttribute(
    'href',
    '/admin/settings',
  );
  await expect(nav.getByRole('link', { name: '자원·실시간 지표', exact: true })).toHaveAttribute(
    'href',
    '/admin/ops/resources',
  );
  await expect(nav.locator('[aria-current="page"]')).toHaveAttribute('href', '/admin/trips');
}

const output = process.env.PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR;

test('공통 Admin 셸: rail 메뉴·PinVi 색상·접힘 저장·로그아웃(데스크톱)', async ({ page }) => {
  await mockAdmin(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/admin/trips');
  const { rail } = await expectAdminShellNavigation(page, 'desktop');
  const nav = rail.getByRole('navigation', { name: '관리자 주요 메뉴' });
  await expectTripsMenu(nav);
  await expect(rail).toHaveCSS('width', '256px');
  await expect(rail).toHaveAttribute('data-kt-service', 'pinvi-admin');
  await expect(rail).toHaveAttribute('data-tone', 'brand');
  await expect(rail).toHaveCSS('background-color', 'rgb(89, 19, 47)');
  await expect(nav.locator('[aria-current="page"]')).toHaveCSS(
    'background-color',
    'rgb(255, 228, 230)',
  );
  await expect(nav.locator('[aria-current="page"]')).toHaveCSS('color', 'rgb(136, 19, 55)');
  await expect(rail.getByTestId('admin-me')).toContainText('admin');
  await expect(rail.getByTestId('admin-me')).toContainText('관리자');
  await nav.getByRole('link', { name: '사용자', exact: true }).focus();
  await expect(nav.getByRole('link', { name: '사용자', exact: true })).toBeFocused();
  const scan = await new AxeBuilder({ page })
    .include(RAIL)
    .include(HEADER)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(scan.violations).toEqual([]);
  const links = nav.getByRole('link');
  await links.nth((await links.count()) - 2).focus();
  await page.keyboard.press('Tab');
  await expect(links.last()).toBeFocused();
  await expect(links.last()).toBeInViewport();
  await page.getByRole('link', { name: '본문으로 건너뛰기' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  if (output)
    await page.screenshot({ path: join(output, 'pinvi-admin-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: '관리 메뉴 접기' }).click();
  await expect(rail).toHaveCSS('width', '64px');
  await expect(rail).toHaveAttribute('data-collapsed', 'true');
  await page.reload();
  await expect(page.locator(RAIL)).toHaveAttribute('data-collapsed', 'true');
  // 접힌 rail에서도 메뉴의 접근성 이름은 라벨이다.
  await expect(nav.getByRole('link', { name: '여행', exact: true })).toBeVisible();
  if (output)
    await page.screenshot({ path: join(output, 'pinvi-admin-collapsed.png'), fullPage: true });
  await page.getByRole('button', { name: '관리 메뉴 펼치기' }).click();
  await expect(rail).toHaveCSS('width', '256px');
  let logoutAttempts = 0;
  await page.route(
    (url) => url.pathname === '/api/auth/logout',
    async (route) => {
      logoutAttempts += 1;
      // 실제 서버는 성공하면 쿠키를 지운다. 남아 있으면 로그인 화면이 관리 화면으로 돌려보낸다.
      if (logoutAttempts > 1) await page.context().clearCookies({ name: 'pinvi_admin_session' });
      await route.fulfill(
        logoutAttempts === 1
          ? {
              status: 500,
              contentType: 'application/json',
              body: JSON.stringify({
                error: { code: 'INTERNAL_ERROR', message: '검증용 내부 오류' },
              }),
            }
          : { status: 204 },
      );
    },
  );
  await rail.getByRole('button', { name: '로그아웃', exact: true }).click();
  await expect(rail.getByRole('alert')).toContainText('로그아웃하지 못했습니다.');
  await expect(page).toHaveURL(/\/admin\/trips/);
  await rail.getByRole('button', { name: '로그아웃', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  await expect(page.getByTestId('admin-login-form')).toBeVisible();
  if (output)
    await page.screenshot({ path: join(output, 'pinvi-admin-login.png'), fullPage: true });
});

test('공통 Admin 셸: 모바일 메뉴는 좌측 drawer로 접힌다', async ({ page }) => {
  await mockAdmin(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/trips');
  await expect(page.locator(TITLE)).toHaveText('여행·콘텐츠 - 여행');
  const { menuButton } = await expectAdminShellNavigation(page, 'mobile');
  await expect(menuButton).toHaveAccessibleName('관리 메뉴 열기');
  expect((await menuButton.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  if (output) await page.screenshot({ path: join(output, 'pinvi-admin-mobile.png') });

  await menuButton.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveAttribute('data-slot', 'admin-shell-drawer');
  // 좌측에서 열리고 최대 280px.
  await expectAdminDrawerLeft(drawer);
  const nav = drawer.getByRole('navigation', { name: '관리자 주요 메뉴' });
  await expectTripsMenu(nav);
  // drawer는 Portal이라 `[data-pv-surface='admin']` 밖이지만 같은 rail 입력값을 받아 rail과 같은 면이 된다.
  await expect(drawer).toHaveAttribute('data-kt-service', 'pinvi-admin');
  await expect(drawer).toHaveAttribute('data-tone', 'brand');
  expect(
    await drawer.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        background: style.backgroundColor,
        textSm: Number.parseFloat(style.getPropertyValue('--text-sm')),
      };
    }),
  ).toEqual({ background: 'rgb(89, 19, 47)', textSm: 0.9375 });
  await expect(nav.locator('[aria-current="page"]')).toHaveCSS(
    'background-color',
    'rgb(255, 228, 230)',
  );
  await expect(nav.getByRole('link', { name: '사용자', exact: true })).toHaveCSS(
    'min-height',
    '44px',
  );
  await expect(drawer.getByRole('button', { name: '로그아웃', exact: true })).toHaveCSS(
    'min-height',
    '44px',
  );
  await expect(drawer.getByTestId('admin-me')).toContainText('admin');
  if (output) await page.screenshot({ path: join(output, 'pinvi-admin-mobile-drawer.png') });

  await page.keyboard.press('Escape');
  await expectAdminDrawerClosed(drawer, 'absent', menuButton);

  // drawer 안 메뉴로 이동하면 drawer가 닫힌 채 새 페이지가 뜬다.
  await menuButton.click();
  await page.getByRole('dialog').getByRole('link', { name: '사용자', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.locator(TITLE)).toHaveText('사용자·권한 - 사용자');
  await expectAdminDrawerClosed(drawer, 'absent');

  for (const width of [320, 375, 414, 768, 1023]) {
    await page.setViewportSize({ width, height: 900 });
    await expectAdminShellNavigation(page, 'mobile');
    await expectAdminShellWidth(page);
  }
  // lg로 넓어지면 열린 drawer가 닫히고 rail이 돌아온다.
  await page.setViewportSize({ width: 390, height: 844 });
  await menuButton.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expectAdminDrawerClosed(drawer, 'absent');
  await expectAdminShellNavigation(page, 'desktop');
});

test('공통 Admin 셸: 맨 위 한 줄은 "영역 - 페이지" 제목과 작은 설명뿐이다(PC·모바일)', async ({
  page,
}) => {
  await mockAdmin(page);
  for (const { width, height } of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width, height });
    for (const route of [
      {
        path: '/admin/users',
        title: '사용자·권한 - 사용자',
        description: '운영 계정 조회와 상태 관리',
      },
      {
        path: '/admin/trips',
        title: '여행·콘텐츠 - 여행',
        description: '여행계획 조회와 운영 상태 관리',
      },
    ]) {
      await page.goto(route.path);
      const header = page.locator(HEADER);
      const title = page.locator(TITLE);
      await expect(title).toHaveText(route.title);
      // h1은 상단 바의 그것 하나뿐이고 <main> 밖이다. 본문에 따로 제목·앱 설명을 두지 않는다.
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(route.title);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(0);
      // 페이지 설명은 상단 바에 작게(12px) 한 줄로 둔다.
      const description = header.locator(DESCRIPTION);
      await expect(description).toHaveText(route.description);
      await expect(description).toHaveCSS('font-size', '12px');
      await expect(description).toHaveCSS('white-space', 'nowrap');
      await expect(page.getByRole('main')).not.toContainText(route.description);
      // 상단 바는 한 줄(약 48px)이다.
      await expectAdminShellHeader(header);
      const titleBox = await title.boundingBox();
      const descriptionBox = await description.boundingBox();
      // 모바일에서도 설명이 말줄임으로 사라지지 않고 보인다.
      expect(descriptionBox?.width ?? 0).toBeGreaterThan(40);
      // 제목과 설명은 같은 줄(밑선 기준)에 있다.
      const titleBottom = (titleBox?.y ?? 0) + (titleBox?.height ?? 0);
      const descriptionBottom = (descriptionBox?.y ?? 0) + (descriptionBox?.height ?? 0);
      expect(Math.abs(titleBottom - descriptionBottom)).toBeLessThanOrEqual(6);
      if (output)
        await page.screenshot({
          path: join(output, `pinvi-admin-title-${width}-${route.path.replace(/\W+/g, '-')}.png`),
        });
    }
  }
});

const generalSettings = '/admin/general-settings';

async function settingsMenu(page: Page, mobile: boolean) {
  if (mobile) await page.getByRole('button', { name: '관리 메뉴 열기' }).click();
  const container = mobile ? page.getByRole('dialog') : page.locator(RAIL);
  return container.getByRole('navigation', { name: '관리자 주요 메뉴' });
}

for (const width of [390, 1440]) {
  test(`일반 설정은 독립 URL에서 표 보기를 저장하고 뒤로 가기와 새로고침에도 유지한다 (${width}px)`, async ({
    page,
  }) => {
    await mockAdmin(page);
    await page.setViewportSize({ width, height: 900 });
    const mobile = width === 390;
    await page.goto('/admin/trips');
    const nav = await settingsMenu(page, mobile);
    await nav.getByRole('link', { name: '설정', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/general-settings$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('시스템 - 설정');
    const region = page.getByRole('region', { name: '일반 설정' });
    const large = region.getByRole('checkbox', { name: '표 기본 글자 크게 보기' });
    const lines = region.getByRole('checkbox', { name: '열 구분선 표시' });
    const table = region.getByRole('table', { name: '표 보기 예시' });
    const cell = table.getByRole('cell', { name: '기본 글자' });
    await expect(large).not.toBeChecked();
    await expect(lines).not.toBeChecked();
    const normalSize = await cell.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    await large.focus();
    await page.keyboard.press('Space');
    await expect(large).toBeFocused();
    await expect(large).toBeChecked();
    await expect
      .poll(() => cell.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)))
      .toBeGreaterThan(normalSize);
    await lines.click();
    await expect(table.getByRole('cell', { name: '표시', exact: true })).toHaveCSS(
      'border-inline-start-width',
      '1px',
    );
    await expectAdminShellWidth(page);
    const scan = await new AxeBuilder({ page })
      .include('#admin-main-content')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(scan.violations).toEqual([]);
    await page.goBack();
    await expect(page.locator(TITLE)).toHaveText('여행·콘텐츠 - 여행');
    await page.goForward();
    await expect(lines).toBeChecked();
    await page.reload();
    await expect(large).toBeChecked();
    await expect(lines).toBeChecked();
    await page.goto(generalSettings);
    await expect(large).toBeChecked();
    const current = await settingsMenu(page, mobile);
    await expect(current.locator('[aria-current="page"]')).toHaveAttribute('href', generalSettings);
    await expect(current.getByRole('link', { name: '비밀번호·키' })).toHaveAttribute(
      'href',
      '/admin/settings',
    );
    await expect(current.getByRole('link', { name: '로그인·관리자 감사' })).toHaveAttribute(
      'href',
      '/admin/audit',
    );
    if (mobile) {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '관리 메뉴 열기' })).toBeFocused();
    }
    await lines.click();
    await large.click();
    await page.reload();
    await expect(large).not.toBeChecked();
    await expect(lines).not.toBeChecked();
  });
}
