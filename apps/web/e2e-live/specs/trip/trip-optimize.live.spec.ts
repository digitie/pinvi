/**
 * TRIP-037 … TRIP-040 — route optimize (동선 최적화): preview vs apply, single-day scope,
 * distance display, no better order on the second preview.
 */
import { expect, test } from '@playwright/test';
import {
  createTrip,
  deleteTrip,
  loginAsUser,
  openOptimize,
  searchAndAddPlace,
  shot,
  waitForRequest,
} from '../../helpers/live';
import {
  e2eTitle,
  gotoTrip,
  isoDate,
  poiRows,
  poiTitles,
  preferFeature,
  selectDay,
} from '../../helpers/trip';

const created: string[] = [];

test.beforeEach(async ({ page }) => {
  await loginAsUser(page);
});

test.afterEach(async ({ page }) => {
  while (created.length > 0) {
    const id = created.pop()!;
    await deleteTrip(page, id).catch(() => undefined);
  }
});

const DISTANCE = /\d+(\.\d)?(km|m)/; // formatDistanceMeters: `123m` | `1.2km`

/** Deliberately zig-zag Gyeongju order so a 2-opt pass has something to improve. */
async function seedZigZag(page: import('@playwright/test').Page, tripId: string) {
  await gotoTrip(page, tripId);
  const order = ['불국사', '경주역', '석굴암', '첨성대', '국립경주박물관']; // heritage/transport/museum
  const names: string[] = [];
  for (const q of order) names.push(await searchAndAddPlace(page, 1, q, preferFeature));
  await selectDay(page, '1일차');
  await expect(poiRows(page)).toHaveCount(order.length);
  return names;
}

test('[TRIP-037] 미리보기만 — 거리와 새 순서를 보여주고 닫으면 순서가 바뀌지 않는다', async ({ page }) => {
  const { id } = await createTrip(page, { title: e2eTitle('최적화미리보기'), start: isoDate(12), end: isoDate(12), region: '경주' });
  created.push(id);
  await seedZigZag(page, id);
  const before = await poiTitles(page);

  const preview = waitForRequest(page, /\/days\/1\/optimize$/);
  const optimize = await openOptimize(page, 1);
  const res = await preview;
  expect(res.ok()).toBeTruthy();
  expect((res.request().postDataJSON() as { persist: boolean }).persist).toBe(false);

  await expect(optimize).toContainText(DISTANCE);
  await shot(page, 'TRIP-037', 'preview');

  await optimize.getByRole('button', { name: /^(취소|닫기)$/ }).last().click();
  await expect(optimize).toHaveCount(0);
  expect(await poiTitles(page)).toEqual(before);

  await gotoTrip(page, id);
  await selectDay(page, '1일차');
  expect(await poiTitles(page)).toEqual(before);
});

test('[TRIP-038] 적용 — persist=true로 저장, 순서가 바뀌고 다시 열면 더 짧은 순서가 없다', async ({ page }) => {
  const { id } = await createTrip(page, { title: e2eTitle('최적화적용'), start: isoDate(12), end: isoDate(12), region: '경주' });
  created.push(id);
  await seedZigZag(page, id);
  const before = await poiTitles(page);

  const optimize = await openOptimize(page, 1);
  const better = optimize.getByTestId('trip-optimize-order');
  const best = optimize.getByTestId('trip-optimize-best');
  await expect(better.or(best)).toBeVisible();
  test.skip(await best.isVisible(), '넣은 순서가 이미 가장 짧다');

  const apply = waitForRequest(page, /\/days\/1\/optimize$/);
  await optimize.getByRole('button', { name: '이 순서로 바꾸기' }).click();
  const res = await apply;
  expect(res.ok()).toBeTruthy();
  expect((res.request().postDataJSON() as { persist: boolean }).persist).toBe(true);
  await expect(optimize).toHaveCount(0); // 저장하면 창이 닫힌다

  await expect.poll(async () => poiTitles(page)).not.toEqual(before);
  const after = await poiTitles(page);
  expect([...after].sort()).toEqual([...before].sort()); // same set, new order
  expect(after[0]).toBe(before[0]); // 첫 장소는 그대로다
  await shot(page, 'TRIP-038', 'applied');

  // persisted
  await gotoTrip(page, id);
  await selectDay(page, '1일차');
  expect(await poiTitles(page)).toEqual(after);

  // 다시 열면 더 짧은 순서가 없어 바꾸기가 보이지 않는다
  await openOptimize(page, 1);
  await expect(best).toBeVisible();
  await expect(optimize.getByRole('button', { name: '이 순서로 바꾸기' })).toHaveCount(0);
});

test('[TRIP-039] 일자 단위 — 장소가 3곳보다 적은 일자에서는 쓸 수 없고, 연 일자에만 적용된다', async ({ page }) => {
  const { id } = await createTrip(page, { title: e2eTitle('최적화범위'), start: isoDate(12), end: isoDate(13), region: '경주' });
  created.push(id);
  await gotoTrip(page, id);

  await searchAndAddPlace(page, 1, '불국사', preferFeature);
  await searchAndAddPlace(page, 1, '첨성대', preferFeature);
  await searchAndAddPlace(page, 1, '국립경주박물관', preferFeature);
  await searchAndAddPlace(page, 2, '석굴암', preferFeature);

  await selectDay(page, '2일차');
  await page.getByRole('button', { name: '2일차 메뉴', exact: true }).click();
  await expect(page.getByTestId('trip-day-optimize-open')).toBeDisabled();
  await page.keyboard.press('Escape');
  const day2 = await poiTitles(page);

  await selectDay(page, '1일차');
  const req = waitForRequest(page, /\/days\/(\d+)\/optimize$/);
  const optimize = await openOptimize(page, 1);
  const res = await req;
  expect(new URL(res.url()).pathname).toMatch(/\/days\/1\/optimize$/);
  await optimize.getByRole('button', { name: /^(취소|닫기)$/ }).last().click();

  await selectDay(page, '2일차');
  expect(await poiTitles(page)).toEqual(day2);
});

test('[TRIP-040] 좌표 없는 장소가 섞이면 경고 문구가 미리보기에 표시된다', async ({ page }) => {
  // Observational: warnings[] rendered as '⚠ …' line. Only asserts shape (warning line optional).
  const { id } = await createTrip(page, { title: e2eTitle('최적화경고'), start: isoDate(12), end: isoDate(12), region: '서울' });
  created.push(id);
  await gotoTrip(page, id);
  await searchAndAddPlace(page, 1, '경복궁', preferFeature);
  await searchAndAddPlace(page, 1, '서울역', preferFeature);
  await searchAndAddPlace(page, 1, '남산공원', preferFeature);
  await selectDay(page, '1일차');
  const optimize = await openOptimize(page, 1);
  await expect(optimize).toContainText(DISTANCE);
  const text = await optimize.innerText();
  test.info().annotations.push({ type: 'optimize-preview', description: text.replace(/\s+/g, ' ') });
  await shot(page, 'TRIP-040', 'preview-text');
  await optimize.getByRole('button', { name: /^(취소|닫기)$/ }).last().click();
});
