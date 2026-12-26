/**
 * Area-local helpers for the TRIP live specs. Everything here is derived from the PinVi web
 * source (apps/web) so selectors match the deployed UI — see README.md "Source references".
 *
 * Cross-area helpers (login, createTrip, deleteTrip, searchAndAddPlace, shot …) come from
 * `../helpers/live` (integrator-supplied). This file only adds trip-detail specifics.
 */
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
  closePanel,
  closePopover,
  dayTab,
  detailPanel,
  e2eTitle,
  isMobile,
  isoDate,
  openDayInfo,
  openDayMenu,
  openPanel,
  openTripInfo,
  openTripMenu,
  poiRows,
  revealCreateForm,
  tripIdFromUrl,
  choosePoiMenu,
} from './live';

export {
  closePopover,
  dayTab,
  detailPanel,
  e2eTitle,
  isMobile,
  isoDate,
  openDayInfo,
  openDayMenu,
  openPanel,
  openTripInfo,
  openTripMenu,
  poiRows,
  revealCreateForm,
  tripIdFromUrl,
};

/** Trip duration cap (TripDetail.tsx / API `MAX_TRIP_DAYS`). */
export const MAX_TRIP_DAYS = 7;
/** Web add-day hint at the cap (TripDetail.tsx `MAX_TRIP_DAYS_MESSAGE`). */
export const MAX_TRIP_DAYS_MESSAGE = '여행은 최대 7일까지 만들 수 있어요.';

/** Mirrors `formatTripDate` in packages/domain/src/tripDateLabels.ts → "2026년 11월 5일". */
export function koDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/** Day-row heading date (TripDayDateLabel `heading`, no year) → "11월 5일". */
export function koDayHeading(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${m}월 ${d}일`;
}

/**
 * Header summary — desktop `N일 · M개 장소`; mobile `12.23 (수) – 12.25 (금) · M곳` (TripDetail.tsx
 * `trip-header-summary`, 2026-12-12: the mobile line shows the date range instead of the day count, so
 * only the place count is checked there).
 */
export function summaryPattern(days: number, pois: number): RegExp {
  return new RegExp(`${days}일 · ${pois}개 장소|(?:\\)|미정) · ${pois}곳`);
}

/* --------------------------------------------------------- detail page */

export async function closePanelIfMobile(page: Page, testInfo: TestInfo): Promise<void> {
  if (!isMobile(testInfo)) return;
  await closePanel(page);
}

/** Selects a day tab by its label ('1일차' or a renamed title) — the shared `selectDay` takes a number. */
export async function selectDay(page: Page, label: string): Promise<void> {
  await openPanel(page);
  await dayTab(page, label).click();
  await expect(dayTab(page, label)).toHaveAttribute('aria-selected', 'true');
}

/**
 * The single add-day row at the end of the day list (`trip-add-day`, text `N일차 추가` + `n/7일`) — the
 * same on both layouts (the desktop `trip-add-layer` / mobile `trip-add-day-drawer` buttons were removed
 * 2026-12-12).
 */
export function addDayButton(page: Page): Locator {
  return page.getByTestId('trip-add-day');
}

/**
 * Add-day blocked: the row carries `aria-disabled="true"` (not `disabled`), so `toBeDisabled()` does not
 * apply. With `reason`, clicks the row and checks the `trip-add-day-hint` (role=status) text.
 */
export async function expectAddDayBlocked(page: Page, reason?: string | RegExp): Promise<void> {
  await openPanel(page);
  const btn = addDayButton(page);
  await expect(btn).toHaveAttribute('aria-disabled', 'true');
  if (reason === undefined) return;
  // Playwright treats aria-disabled as not enabled → a normal click would wait out its timeout
  await btn.click({ force: true });
  await expect(page.getByTestId('trip-add-day-hint')).toContainText(reason);
}

/** Add-day allowed (not `aria-disabled`, not busy-disabled); optionally checks the `N일차 추가` label. */
export async function expectAddDayAllowed(page: Page, label?: string): Promise<void> {
  await openPanel(page);
  const btn = addDayButton(page);
  await expect(btn).toBeEnabled();
  await expect(btn).not.toHaveAttribute('aria-disabled', 'true');
  if (label) await expect(btn).toContainText(label);
}

export async function addDay(page: Page, testInfo: TestInfo, expectLabel: string): Promise<void> {
  await expectAddDayAllowed(page);
  await addDayButton(page).click();
  await expect(dayTab(page, expectLabel)).toBeVisible();
}

/** Opens day `dayIndex`'s ⋯ menu (`N일차 메뉴`) and returns its '일자 삭제' item (`trip-day-delete`). */
export async function dayDeleteButton(page: Page, dayIndex: number): Promise<Locator> {
  return (await openDayMenu(page, dayIndex)).getByTestId('trip-day-delete');
}

/** Opens day `dayIndex`'s ⋯ menu (`N일차 메뉴`) and returns its '일자 편집' item (`trip-day-rename`). */
export async function daySettingsButton(page: Page, dayIndex: number): Promise<Locator> {
  return (await openDayMenu(page, dayIndex)).getByTestId('trip-day-rename');
}

/** Day map-visibility checkbox (aria-label `${dayLabel} 지도 표시`). */
export function dayVisibilityCheckbox(page: Page, dayLabel: string): Locator {
  return page.getByRole('checkbox', { name: `${dayLabel} 지도 표시`, exact: true });
}

/** Visible title of a POI row (first line of the select button). */
export async function poiTitle(row: Locator): Promise<string> {
  // The select button starts with an aria-hidden ordinal badge ("1", "2", …); the name is the
  // `.truncate` span (TripPoiList.tsx `poi.title ?? poi.feature_id ?? '장소'`).
  const text = await row.locator('button[aria-current] span.truncate').first().innerText();
  return text.trim();
}

export async function poiTitles(page: Page): Promise<string[]> {
  const rows = poiRows(page);
  const count = await rows.count();
  const titles: string[] = [];
  for (let i = 0; i < count; i += 1) titles.push(await poiTitle(rows.nth(i)));
  return titles;
}

/** Map-side ground truth: one sr-only `trip-map-marker-style` span per rendered POI marker. */
export function mapMarkers(page: Page): Locator {
  return page.getByTestId('trip-map-marker-style');
}

export function mapStats(page: Page): Locator {
  return page.getByTestId('trip-map-stats');
}

/**
 * HTML5 drag of POI row `from` onto row `to` (TripPoiList.tsx `draggable` li + onDrop). The dragged row
 * ends up at index `to`: moving up drops on the upper half of the target row (before it), moving down
 * on the lower half (after it) — TripPoiList picks the gap from the pointer (`rowInsertIndex`:
 * before the first row whose middle is below the pointer).
 */
export async function dragPoi(page: Page, from: number, to: number): Promise<void> {
  // HTML5 drag events go straight to the source/target rows. `locator.dragTo` presses the mouse on the
  // source and then scrolls the target into view; in the scrollable plan panel (#705) the scroll moves a
  // different row under the pointer before `dragstart`, so a long list dragged row 1 instead of the last
  // one (TRS 2026-11-08: '공화춘↔짜장면박물관' swapped, reorder 200).
  const rows = poiRows(page);
  const source = rows.nth(from);
  const target = rows.nth(to);
  await source.scrollIntoViewIfNeeded();
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await source.dispatchEvent('dragstart', { dataTransfer });
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`dragPoi: target row ${to} has no box`);
  const clientX = box.x + box.width / 2;
  const clientY = from > to ? box.y + 2 : box.y + box.height - 2;
  await target.dispatchEvent('dragover', { dataTransfer, clientX, clientY });
  await target.dispatchEvent('drop', { dataTransfer, clientX, clientY });
  await source.dispatchEvent('dragend', { dataTransfer });
  await dataTransfer.dispose();
}

/** A day row in the plan panel (TripDetail.tsx `trip-day-row` article, expanded or collapsed). */
export function dayRow(page: Page, dayIndex: number): Locator {
  return page.locator(`[data-testid="trip-day-row"][data-day-index="${dayIndex}"]`);
}

/**
 * HTML5 drag of POI row `from` (in the expanded day) onto another day's row — the collapsed day header
 * or an empty day. Dropping on the day row itself (not on one of its place lines) appends to that day.
 */
export async function dragPoiToDay(page: Page, from: number, dayIndex: number): Promise<void> {
  const source = poiRows(page).nth(from);
  const target = dayRow(page, dayIndex).getByRole('tab').first();
  await source.scrollIntoViewIfNeeded();
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await source.dispatchEvent('dragstart', { dataTransfer });
  await target.scrollIntoViewIfNeeded();
  await target.dispatchEvent('dragover', { dataTransfer });
  await expect(dayRow(page, dayIndex)).toHaveAttribute('data-drop-target', 'true');
  await target.dispatchEvent('drop', { dataTransfer });
  await source.dispatchEvent('dragend', { dataTransfer });
  await dataTransfer.dispose();
}

/** Opens the inline PoiEditor for row `index` and sets the 메모 field. */
export async function setPoiNote(page: Page, index: number, note: string): Promise<void> {
  const row = poiRows(page).nth(index);
  await choosePoiMenu(page, row, '장소 편집');
  const editor = page.getByTestId('poi-editor');
  await expect(editor).toBeVisible();
  await editor.locator('#poi-edit-note').fill(note);
  await editor.getByRole('button', { name: '저장', exact: true }).click();
  await expect(editor).toHaveCount(0);
}

export async function deletePoi(page: Page, index: number): Promise<void> {
  const before = await poiRows(page).count();
  await choosePoiMenu(page, poiRows(page).nth(index), '장소 삭제');
  await page.getByTestId('poi-delete-confirm-confirm').click();
  await expect(poiRows(page)).toHaveCount(before - 1);
}

/* ------------------------------------------------------ trip-level actions */

/** '여행 편집' lives in the trip ⋯ menu (desktop header or mobile sheet header). */
export async function openTripEdit(page: Page): Promise<Locator> {
  const menu = await openTripMenu(page);
  await menu.getByTestId('trip-edit').click();
  const dialog = page.getByTestId('trip-edit-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function saveTripEdit(page: Page): Promise<void> {
  await page.getByTestId('trip-edit-save').click();
  await expect(page.getByTestId('trip-edit-dialog')).toHaveCount(0);
}

/** Opens the trip ⋯ menu and returns its `TripActions` content (여행 편집 / 여행 복사 / 여행 삭제). */
export async function tripActions(page: Page): Promise<Locator> {
  return openTripMenu(page);
}

/** ⋯ → '여행 복사' → navigates to the new trip; returns its id. */
export async function copyTripViaUi(page: Page, sourceId: string): Promise<string> {
  const menu = await openTripMenu(page);
  await menu.getByRole('button', { name: '여행 복사', exact: true }).click();
  await expect(page).toHaveURL(/\/trips\/[0-9a-f-]{36}/i);
  await expect.poll(() => tripIdFromUrl(page)).not.toBe(sourceId);
  return tripIdFromUrl(page);
}

/** ⋯ → '여행 삭제' → 확인 창 → back on /trips. */
export async function deleteTripViaUi(page: Page): Promise<void> {
  const menu = await openTripMenu(page);
  await menu.getByRole('button', { name: '여행 삭제', exact: true }).click();
  await page.getByTestId('trip-delete-confirm').click();
  await expect(page).toHaveURL(/\/trips(?:[?#].*)?$/);
}

export async function gotoTrip(page: Page, id: string): Promise<void> {
  await page.goto(`/trips/${id}`);
  await expect(page.getByTestId('trip-detail-shell')).toBeVisible();
}

/* ------------------------------------------------------------ dashboard */

export function tripListCard(page: Page, title: string): Locator {
  return page.getByTestId('trip-list').getByRole('link').filter({ hasText: title });
}

export function bucketButton(page: Page, label: '예정' | '지난 여행'): Locator {
  return page.getByRole('group', { name: '여행 필터' }).getByRole('button', { name: label });
}

/** Search-result picker: prefer a Map feature row (badge '장소') over kakao/naver/address rows. */
export const preferFeature = (rowText: string): boolean =>
  rowText.includes('장소') && !rowText.includes('카카오') && !rowText.includes('네이버');
export const preferKakao = (rowText: string): boolean => rowText.includes('카카오');
export const preferExternal = (rowText: string): boolean =>
  rowText.includes('카카오') || rowText.includes('네이버');
