import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Trip detail controls that moved behind ⋯ / ⓘ popovers (2026-12-12). Popover contents are portaled to
 * <body> (Radix), so they are looked up on the page, not inside the trigger's row.
 *  - trip ⋯ `trip-actions-menu` ('여행 메뉴') → `trip-actions`: 여행 편집(`trip-edit`) / 여행 복사 / 여행 삭제
 *    → 삭제 확인(`trip-delete-confirm`) + 취소
 *  - trip ⓘ `trip-info` ('여행 정보') → `trip-info-popover`: `trip-realtime-status`, `trip-realtime-reconnect`
 *  - day ⋯ `trip-day-menu` ('N일차 메뉴') → `trip-day-rename`('일자 편집') / `trip-day-delete`('일자 삭제')
 *  - day ⓘ `trip-day-info` ('<dayLabel> 날씨·일출일몰') → `trip-day-info-popover`
 */
export async function openTripMenu(page: Page): Promise<Locator> {
  const menu = page.getByTestId('trip-actions');
  if (await menu.isVisible()) return menu;
  await page.getByTestId('trip-actions-menu').filter({ visible: true }).first().click();
  await expect(menu).toBeVisible();
  return menu;
}

export async function openTripInfo(page: Page): Promise<Locator> {
  const popover = page.getByTestId('trip-info-popover');
  if (await popover.isVisible()) return popover;
  await page.getByTestId('trip-info').filter({ visible: true }).first().click();
  await expect(popover).toBeVisible();
  return popover;
}

/** The realtime status line inside the trip ⓘ popover (opens it first). */
export async function realtimeStatus(page: Page): Promise<Locator> {
  return (await openTripInfo(page)).getByTestId('trip-realtime-status');
}

export async function openDayMenu(page: Page, dayIndex = 1): Promise<Locator> {
  const content = page.getByRole('dialog', { name: `${dayIndex}일차 메뉴`, exact: true });
  if (await content.isVisible()) return content;
  await page.getByRole('button', { name: `${dayIndex}일차 메뉴`, exact: true }).click();
  await expect(content).toBeVisible();
  return content;
}

/** ⋯ day menu → '일자 편집' (opens the day settings dialog). */
export async function clickDayRename(page: Page, dayIndex = 1): Promise<void> {
  await (await openDayMenu(page, dayIndex)).getByTestId('trip-day-rename').click();
}

/** ⋯ day menu → '일자 삭제'. */
export async function clickDayDelete(page: Page, dayIndex = 1): Promise<void> {
  await (await openDayMenu(page, dayIndex)).getByTestId('trip-day-delete').click();
}

/** Opens the day ⓘ popover by its trigger label (`<dayLabel> 날씨·일출일몰`, dayLabel = title or `N일차`). */
export async function openDayInfo(page: Page, dayLabel = '1일차'): Promise<Locator> {
  const content = page.getByTestId('trip-day-info-popover');
  if (await content.isVisible()) return content;
  await page.getByRole('button', { name: `${dayLabel} 날씨·일출일몰`, exact: true }).click();
  await expect(content).toBeVisible();
  return content;
}

/** 고른 날짜의 장소 목록. 다른 날짜의 장소도 같은 모양의 줄로 함께 보인다(2026-12-24). */
export const selectedDayPlaces = (page: Page): Locator =>
  page.locator(
    '[data-testid="trip-day-row"]:has([role="tab"][aria-selected="true"]) [data-testid="trip-poi-list"]',
  );

/** 장소 줄 ⋯ → 항목 하나. 편집, 삭제, 순서와 날짜 바꾸기, 파일은 모두 이 메뉴에 있다. */
export async function choosePoiMenu(page: Page, item: string | RegExp, row?: Locator) {
  await (row ?? selectedDayPlaces(page).getByRole('listitem').first())
    .getByTestId('trip-poi-menu')
    .click();
  await page.getByRole('button', { name: item, exact: typeof item === 'string' }).click();
}

/** Mobile layout: the sheet starts open + expanded (2026-12-12) — close it through the header toggle. */
export async function closeMobileTripPanel(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: '지도 보기' });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
}

/** Mobile layout: open the sheet only when it is closed (it starts open since 2026-12-12). */
export async function openMobileTripPanel(page: Page): Promise<void> {
  const open = page.getByRole('button', { name: '일정 목록 보기' });
  const close = page.getByRole('button', { name: '지도 보기' });
  await expect(open.or(close)).toBeVisible();
  if (await open.isVisible()) await open.click();
  await expect(page.getByTestId('trip-detail-panel')).toBeVisible();
}

/** 협업·편집 시나리오의 일정 행. 상세 보강을 요청하지 않는 테스트용 장소만 응답한다. */
export async function mockVisitCards(page: Page) {
  await page.route(/\/features\/feat-[^/?]+\/detail-card$/, async (route, request) => {
    if (request.method() !== 'GET' || !['fetch', 'xhr'].includes(request.resourceType()))
      return route.fallback();
    const id = new URL(request.url()).pathname.split('/').at(-2);
    await route.fulfill({
      json: {
        data: { kind: 'place', feature_id: id, name: id, visit_guide: null, introduction: null },
      },
    });
  });
}
