import { expect, type Page } from './fixtures';

/** 안내를 보는 화면 크기. 공용 배치가 바뀌는 480px, 640px과 PinVi의 1024px 양쪽을 담는다. */
export const NOTICE_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 390, height: 667 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

/** 바탕지도 타일만 끊는다. 화면을 열기 전에 부른다. */
export async function cutBasemap(page: Page) {
  await page.route(
    (url) => url.hostname === 'api.vworld.kr',
    (route) => route.fulfill({ status: 503, body: '' }),
  );
}

/** 안내를 덮은 것. 네 모서리와 가운데를 실제로 누를 수 있어야 한다. 둥근 모서리는 비켜 잰다. */
export function coveredBy(page: Page) {
  return page.locator('[data-slot="basemap-notice"]').evaluate((el) => {
    const parts = [el, el.querySelector('strong')!, ...el.querySelectorAll('button')];
    return parts.flatMap((part) => {
      const box = part.getBoundingClientRect();
      return [
        [0.5, 0.5],
        [0.04, 0.15],
        [0.96, 0.15],
        [0.04, 0.85],
        [0.96, 0.85],
      ].flatMap(([x, y]) => {
        const top = document.elementFromPoint(box.x + box.width * x!, box.y + box.height * y!);
        return el.contains(top) ? [] : [`${part.tagName}: ${top?.outerHTML.slice(0, 80)}`];
      });
    });
  });
}

/** 안내가 덮은 글자와 단추. 지도와 함께 움직이는 마커와 팝업, 가려진 채 두는 낭독용 글자는 뺀다. */
function hiddenBehind(page: Page, scope: string) {
  return page.locator('[data-slot="basemap-notice"]').evaluate((notice, selector) => {
    const box = notice.getBoundingClientRect();
    const root = notice.closest(selector);
    if (!root) return [`범위 밖: ${selector}`];
    const hits: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeType === Node.TEXT_NODE;
      const el = text ? node.parentElement! : (node as Element);
      if (text ? !node.textContent?.trim() : !el.matches('button, a, input, select')) continue;
      if (notice.contains(el) || el.closest('.maplibregl-marker, .maplibregl-popup, .sr-only'))
        continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of text ? range.getClientRects() : [el.getBoundingClientRect()]) {
        const wide = Math.min(rect.right, box.right) - Math.max(rect.left, box.left);
        const high = Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top);
        if (rect.width > 1 && rect.height > 1 && wide > 1 && high > 1) {
          hits.push((text ? node.textContent!.trim() : el.outerHTML).slice(0, 80));
          break;
        }
      }
    }
    return hits;
  }, scope);
}

/**
 * 안내가 가려지지 않고 `scope` 안의 다른 글자와 단추도 덮지 않는다. 화면을 내리지 않아도 안내가 다 보여야 한다.
 * 안내를 지도 아래에 두는 관리자 장소 창만 `scroll`로 안내까지 내린 뒤 잰다.
 */
export async function expectNoticeClear(
  page: Page,
  scope: string,
  state: string,
  { scroll = false } = {},
) {
  const notice = page.locator('[data-slot="basemap-notice"]');
  await expect(notice).toBeVisible({ timeout: 30_000 });
  if (scroll) await notice.scrollIntoViewIfNeeded();
  await expect(notice, `${state}: 첫 화면에 다 보인다`).toBeInViewport({ ratio: 0.99 });
  await expect.poll(() => coveredBy(page), { message: `${state}: 안내를 덮은 것` }).toEqual([]);
  await expect
    .poll(() => hiddenBehind(page, scope), { message: `${state}: 안내가 덮은 것` })
    .toEqual([]);
  if (process.env.CAP) {
    const { width, height } = page.viewportSize()!;
    await page.screenshot({ path: `${process.env.CAP}/${state}-${width}x${height}.png` });
  }
}
