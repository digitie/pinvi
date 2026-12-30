import { test, expect } from './fixtures';
import { adminPath, mockAdminSession, routeLocalAdminAuth } from './admin-session';
import type { Locator, Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

type ButtonVariants = (options: { variant: string }) => string;

// 공통 ui 0.2.9: Button outline·ghost의 aria-pressed 눌림 표시(테두리 primary·배경 accent·글자
// accent-foreground·inset 1px 굵기 단서, hover는 kt-brand-hover). PinVi는 accent 쌍과 primary를 자기
// 팔레트로 다시 묶으므로 대비를 관리자 범위의 실제 계산값으로 잰다(Common CHANGELOG 0.2.9 이관 항목).
// - 눌림 글자/눌림 배경 4.5:1 이상(쉬는 상태·hover 모두)
// - 눌림 테두리/페이지 3:1 이상, 굵기 단서 색 = 테두리 색(hover 포함)
// - 켜짐과 꺼짐의 테두리·배경이 다르다
// PinVi에는 dark 테마(.dark class·dark-media.css)가 없어 `dark:` 눌림 경로는 켜지지 않는다.

async function loadButtonVariants(): Promise<ButtonVariants> {
  const pkg = createRequire(__filename).resolve('@kor-travel/ui/package.json');
  const url = pathToFileURL(join(dirname(pkg), 'dist/button-variants.js')).href;
  const nativeImport = new Function('u', 'return import(u)') as (
    u: string,
  ) => Promise<{ buttonVariants: ButtonVariants }>;
  return (await nativeImport(url)).buttonVariants;
}

const user = {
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

async function setup(page: Page) {
  await mockAdminSession(page, user);
  await page.route(
    (url) => adminPath(url) === '/admin/users',
    (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 50 } }),
      }),
  );
  await page.goto('/admin/users');
  await expect(page.locator('[data-slot="admin-shell-title"]')).toHaveText('사용자·권한 - 사용자');
}

type Rgb = [number, number, number];
type Probe = {
  text: Rgb;
  bg: Rgb;
  border: Rgb;
  inset: Rgb | null;
  page: Rgb;
};

/** 요소의 최종 계산 색(전환 종료 뒤)을 캔버스로 sRGB 정수로 읽는다 — oklch 등 어떤 표기든 같은 축이 된다. */
async function probe(target: Locator): Promise<Probe> {
  return target.evaluate(async (el) => {
    await Promise.all(
      el
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    );
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2d context 없음');
    const s = getComputedStyle(el);
    // Tailwind v4는 ring·shadow 층을 쌓아 투명 층 뒤에 inset 층이 온다 — 그 층의 색만 꺼낸다.
    const insetMatch = /((?:rgba?|oklch|color)\([^)]*\)|#[0-9a-f]+)\s+0px 0px 0px 1px inset/i.exec(
      s.boxShadow,
    );
    let pageBg = 'rgb(255, 255, 255)';
    for (let node = el.parentElement; node; node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        pageBg = bg;
        break;
      }
    }
    // 보이는 색: 페이지 배경 위에 합성한다(투명 테두리·배경은 페이지 색이 된다).
    const rgb = (color: string, under = pageBg): [number, number, number] => {
      ctx.globalCompositeOperation = 'copy';
      ctx.fillStyle = '#ffffff';
      ctx.fillStyle = under;
      ctx.fillRect(0, 0, 1, 1);
      ctx.globalCompositeOperation = 'source-over';
      // 해석 실패를 잡는다: 표식 색을 넣은 뒤 대입이 무시되면 표식이 남는다.
      ctx.fillStyle = '#010203';
      ctx.fillStyle = color;
      if (ctx.fillStyle === '#010203') throw new Error(`해석 실패 색: ${color}`);
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
    };
    return {
      text: rgb(s.color),
      bg: rgb(s.backgroundColor),
      border: rgb(s.borderTopColor),
      inset: insetMatch?.[1] ? rgb(insetMatch[1]) : null,
      page: rgb(pageBg, '#ffffff'),
    };
  });
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const output = process.env.PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR;

test('관리자 공통 Button outline·ghost 눌림(aria-pressed)은 글자 4.5:1·테두리 3:1, 굵기 단서는 테두리 색', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await setup(page);
  const buttonVariants = await loadButtonVariants();
  const items = (['outline', 'ghost'] as const).flatMap((variant) =>
    [true, false].map((pressed) => ({
      id: `pressed-${variant}-${pressed ? 'on' : 'off'}`,
      className: buttonVariants({ variant }),
      pressed,
      label: `${variant} ${pressed ? '켜짐' : '꺼짐'}`,
    })),
  );
  await page.getByRole('main').evaluate((main, list) => {
    const box = document.createElement('div');
    box.id = 'button-pressed-fixture';
    box.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;padding:12px;';
    for (const item of list) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = item.id;
      button.className = item.className;
      button.setAttribute('aria-pressed', String(item.pressed));
      button.textContent = item.label;
      box.append(button);
    }
    main.prepend(box);
  }, items);
  if (output)
    await page.locator('#button-pressed-fixture').screenshot({
      path: join(output, 'pinvi-admin-buttons-pressed.png'),
    });

  for (const variant of ['outline', 'ghost'] as const) {
    const on = await probe(page.locator(`#pressed-${variant}-on`));
    const off = await probe(page.locator(`#pressed-${variant}-off`));
    expect(contrast(on.text, on.bg), `${variant} 눌림 글자/배경`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(on.border, on.page), `${variant} 눌림 테두리/페이지`).toBeGreaterThanOrEqual(3);
    expect(on.inset, `${variant} 굵기 단서 = 테두리 색`).toEqual(on.border);
    expect(on.border, `${variant} 켜짐/꺼짐 테두리`).not.toEqual(off.border);
    expect(on.bg, `${variant} 켜짐/꺼짐 배경`).not.toEqual(off.bg);
    expect(off.inset, `${variant} 꺼짐에는 굵기 단서 없음`).toBeNull();

    await page.locator(`#pressed-${variant}-on`).hover();
    const hovered = await probe(page.locator(`#pressed-${variant}-on`));
    expect(
      contrast(hovered.text, hovered.bg),
      `${variant} 눌림 hover 글자/배경`,
    ).toBeGreaterThanOrEqual(4.5);
    expect(hovered.bg, `${variant} hover에도 켜짐 배경 유지`).toEqual(on.bg);
    expect(hovered.inset, `${variant} hover 굵기 단서 = 테두리 색`).toEqual(hovered.border);
    expect(
      contrast(hovered.border, hovered.page),
      `${variant} 눌림 hover 테두리/페이지`,
    ).toBeGreaterThanOrEqual(3);
    await page.mouse.move(0, 0);
  }
});

async function checkText(button: Locator, state: string) {
  const { text, bg } = await probe(button);
  expect(contrast(text, bg), state).toBeGreaterThanOrEqual(4.5);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`관리자 계정 화면과 대화상자의 기본 버튼은 글자 대비 4.5:1을 지킨다 (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await mockAdminSession(page);
    await routeLocalAdminAuth(page, 'settings');
    await page.goto('/admin/settings');

    async function check(button: Locator) {
      await expect(button).toBeVisible();
      await page.mouse.move(0, 0);
      await checkText(button, '기본');
      await button.hover();
      await checkText(button, '마우스 올림');
      await page.mouse.move(0, 0);
      await button.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(button).toBeFocused();
      await expect(button).toHaveCSS('outline-style', 'solid');
      await expect(button).toHaveCSS('outline-width', '2px');
      await expect(button).toHaveCSS('outline-offset', '2px');
      await checkText(button, '키보드 초점');
    }

    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      const add = page.getByRole('button', { name: '계정 추가', exact: true });
      await check(page.getByRole('button', { name: '비밀번호 변경', exact: true }));
      await check(add);
      await page.keyboard.down('Space');
      try {
        // Firefox는 Space로 버튼을 실행해도 누르는 동안 :active가 되지 않는다.
        await checkText(add, 'Space 누름');
      } finally {
        await page.keyboard.up('Space');
      }
      const dialog = page.getByRole('dialog');
      await check(dialog.getByRole('button', { name: '계정 추가', exact: true }));
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(add).toBeFocused();

      await add.hover();
      await page.mouse.down();
      try {
        await checkText(add, '마우스 누름');
        expect(await add.evaluate((el) => el.matches(':active'))).toBe(true);
      } finally {
        await page.mouse.up();
      }
      await dialog.getByRole('button', { name: '취소' }).click();
      await expect(dialog).toBeHidden();
    }
  });

  test(`공개 문서의 같은 기본 버튼은 기존 브랜드색을 유지한다 (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/legal/terms-of-service');
    await expect(page.getByTestId('legal-doc')).toBeVisible();
    await expect(page.locator('[data-pv-surface="admin"]')).toHaveCount(0);
    const variants = await loadButtonVariants();
    await page.evaluate(
      (className) => {
        const button = document.createElement('button');
        button.className = className;
        button.textContent = '공개 기본 버튼';
        document.body.prepend(button);
      },
      variants({ variant: 'default' }),
    );
    const button = page.getByRole('button', { name: '공개 기본 버튼' });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.mouse.move(width - 1, 0);
      expect((await probe(button)).bg).toEqual([255, 56, 92]);
      await button.hover();
      expect((await probe(button)).bg).not.toEqual([200, 9, 58]);
    }
  });
}
