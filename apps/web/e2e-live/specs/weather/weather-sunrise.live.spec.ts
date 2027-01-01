/**
 * WX — sunrise/sunset per place in trip detail.
 * Cases: WX-010 (empty day → place added, desktop+mobile), WX-011 (seed trip vs NOAA ±5 min), WX-012 (API day reference).
 * Facts:
 *  - apps/web/components/sky/SunTimes.tsx — each place row shows its own times (`trip-poi-sun`), computed in the
 *    browser from the coordinate and the day's date, so nothing waits for an ETL and an empty day shows none.
 *  - apps/api/app/services/trip_day_rise_set.py — API day rise_set: coords = centroid of the day's POIs,
 *    reference = created_at-earliest POI name. Rendered only in the shared view (WX-014).
 */
import { expect, test } from '@playwright/test';
import { createTrip, findTripByTitle, loginAsUser, searchAndAddPlace, shot } from '../../helpers/live';
import { NOAA_SELF_CHECK, clockDiffMin, hhmmToMin, noaaSunTimesKst } from '../../helpers/sun';
import {
  D,
  SEED_SUN_TRIP_TITLE,
  annotate,
  dayOf,
  loadTripView,
  onMobile,
  openDay,
  parseRiseSet,
  poiCoord,
  poiName,
  poiRow,
  reloadTripView,
  rowSun,
  useTripCleanup,
  wxTitle,
  type WxDay,
  type WxPoi,
  type WxTripView,
} from '../../helpers/weather';

const SUN_TOLERANCE_MIN = 5;

async function expectNoaaMatch(day: WxDay, poi: WxPoi, uiText: string): Promise<void> {
  const c = poiCoord(poi);
  expect(c, `${day.day_index}일차 ${poiName(poi)} 좌표`).not.toBeNull();
  const date = day.effective_date ?? day.date;
  expect(date).toBeTruthy();
  const noaa = noaaSunTimesKst(c!.lat, c!.lon, date!);
  expect(noaa).not.toBeNull();
  const ui = parseRiseSet(uiText);
  expect(ui.sunrise, 'UI 일출').toBeTruthy();
  expect(ui.sunset, 'UI 일몰').toBeTruthy();
  const dRise = clockDiffMin(hhmmToMin(ui.sunrise!)!, noaa!.sunriseMin);
  const dSet = clockDiffMin(hhmmToMin(ui.sunset!)!, noaa!.sunsetMin);
  annotate(`${day.day_index}일차 ${date} ${poiName(poi)} UI ${ui.sunrise}/${ui.sunset} NOAA ${noaa!.sunrise}/${noaa!.sunset} Δ ${dRise}/${dSet}min`);
  expect(dRise, '일출 NOAA ±5분').toBeLessThanOrEqual(SUN_TOLERANCE_MIN);
  expect(dSet, '일몰 NOAA ±5분').toBeLessThanOrEqual(SUN_TOLERANCE_MIN);
}

/**
 * Seed trip id by exact title, through the API (the dashboard list renders asynchronously and
 * `isVisible({ timeout })` does not wait, which made the first prod run skip WX-011/012).
 */
async function openSeedTrip(page: import('@playwright/test').Page): Promise<string | null> {
  return findTripByTitle(page, SEED_SUN_TRIP_TITLE);
}

test.describe('weather · sunrise/sunset', () => {
  test.setTimeout(180_000);
  const trips = useTripCleanup();

  test('NOAA helper self-check (2026-11-02 e2e 관측값)', async () => {
    const s = noaaSunTimesKst(NOAA_SELF_CHECK.lat, NOAA_SELF_CHECK.lon, NOAA_SELF_CHECK.date)!;
    expect(clockDiffMin(s.sunriseMin, hhmmToMin(NOAA_SELF_CHECK.sunrise)!)).toBeLessThanOrEqual(NOAA_SELF_CHECK.toleranceMin);
    expect(clockDiffMin(s.sunsetMin, hhmmToMin(NOAA_SELF_CHECK.sunset)!)).toBeLessThanOrEqual(NOAA_SELF_CHECK.toleranceMin);
  });

  test.describe('WX-010 (desktop + mobile)', () => {
    test('WX-010 빈 일자에는 일출·일몰 없음 → 장소를 추가하면 그 줄에 바로 표시', async ({ page }) => {
      await loginAsUser(page);
      const { id } = await createTrip(page, { title: wxTitle('WX-010'), start: D(1), end: D(2) });
      trips.track(id);
      await loadTripView(page, id);
      await expect(rowSun(await openDay(page, 1))).toHaveCount(0);

      const name = await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
      await expect(rowSun(poiRow(await openDay(page, 1), name)), '새로고침 없이').toBeVisible();
      const view = await reloadTripView(page, id);
      const day1 = dayOf(view, 1);
      const sun = rowSun(poiRow(await openDay(page, 1), name));
      await expect(sun).toBeVisible();
      await expectNoaaMatch(day1, day1.pois[0]!, await sun.innerText());
      await shot(page, 'WX-010', 'after-add');

      await expect(rowSun(await openDay(page, 2)), '장소가 없는 2일차').toHaveCount(0);
    });
  });

  test.describe('seed trip (read-only)', () => {
    test.skip(onMobile, '데스크톱 전용');
    let view: WxTripView | null = null;
    let seedId: string | null = null;

    test.beforeEach(async ({ page }) => {
      await loginAsUser(page);
      seedId = await openSeedTrip(page);
      test.skip(seedId == null, `시드 여행 '${SEED_SUN_TRIP_TITLE}' 이 없다 — README §Preconditions 대로 미리 만들 것`);
      view = await loadTripView(page, seedId!);
    });

    test('WX-011 일출·일몰이 NOAA 와 ±5분 (영월·제주·설악산·서울·울릉도)', async ({ page }) => {
      const days = view!.days.filter((d) => d.pois.some((p) => poiCoord(p) != null));
      annotate(`days=${view!.days.length} with-coord=${days.length}`);
      expect(days.length, '시드 여행에 좌표 있는 장소가 없다(시드 낡음)').toBeGreaterThan(0);
      for (const day of days) {
        expect.soft(day.rise_set?.status, `${day.day_index}일차 API rise_set`).toBe('success');
        const article = await openDay(page, day.day_index);
        for (const poi of day.pois.filter((p) => poiCoord(p) != null)) {
          const sun = rowSun(poiRow(article, poiName(poi)));
          await expect(sun).toBeVisible();
          await expectNoaaMatch(day, poi, await sun.innerText());
        }
        await shot(page, 'WX-011', `day${day.day_index}`);
      }
    });

    test('WX-012 API 일자 일출·일몰의 기준은 가장 먼저 추가된 장소', async () => {
      const day = view!.days.find((d) => d.rise_set?.status === 'success' && d.pois.length > 0);
      test.skip(day == null, 'success 일자 없음(WX-011 참고)');
      const first = [...day!.pois].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]!;
      expect(day!.rise_set_reference, 'rise_set_reference == 첫 POI 이름').toBe(poiName(first));
    });
  });
});
