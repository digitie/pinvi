import { expect, type Locator, type Page } from '@playwright/test';

/** 좁은 화면에서 `box`의 입력 칸과 단추가 안쪽 여백까지 지켜 오른쪽으로 넘치지 않는지 잰다. */
export async function expectControlsInside(page: Page, box: Locator) {
  const before = page.viewportSize()!;
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(
        () =>
          box.evaluate((el) => {
            const edge =
              el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight);
            const controls = [...el.querySelectorAll('input, select, textarea, button')].filter(
              (control) => control.getClientRects().length > 0,
            );
            if (controls.length === 0) return ['칸이 없음'];
            // 아이콘이 있는 검색 칸은 테두리를 감싼 상자가 그린다.
            return controls
              .flatMap((control) => [control, control.closest('span.border') ?? control])
              .filter((control) => control.getBoundingClientRect().right > edge + 0.5)
              .map((control) => `${control.tagName} ${control.getAttribute('data-testid') ?? ''}`);
          }),
        { message: `${width}px에서 넘친 칸` },
      )
      .toEqual([]);
  }
  await page.setViewportSize(before);
}
