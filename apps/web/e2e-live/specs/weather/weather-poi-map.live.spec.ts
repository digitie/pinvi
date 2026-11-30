/**
 * WX — explore map POI popup weather (WX-016).
 * Facts (PinVi main 620b6046, apps/web/components/map/FeatureMapView.tsx):
 *  - selecting a feature loads GET /features/{id}/weather separately (useAbortableLoad, #622);
 *  - popup weather line (FeaturePopupCard, 2026-11-30) is compact ("6° 13°/5°"); its role=img name/title spell
 *    `현재 기온 {n}°C, 상태, 최고·최저` from domain currentWeather (observed/nowcast, else next forecast slot);
 *  - data-testid feature-map-detail-open ('상세보기').
 *  - MapSearchBox.tsx: input aria-label '장소·주소 검색', result rows data-testid map-search-result-{source}.
 * WX-017 (weather marker layer) is BLOCKED: pinvi_kor_travel_weather_map_markers_enabled is off in prod (coordinator 2026-11-03).
 */
import { expect, test } from '@playwright/test';
import { loginAsUser, shot, waitForRequest } from '../../helpers/live';
import { TEMP_KEY_RE, TEMP_RANGE, TEMP_UNIT_RE, annotate, numericValues, onMobile, type WxMetric } from '../../helpers/weather';

test.describe('weather · explore map POI', () => {
  test.setTimeout(180_000);
  test.skip(onMobile, '데스크톱 기준(모바일 팝업은 CORE-013)');

  test('WX-016 서울역 팝업 "현재 기온 N°C"', async ({ page }) => {
    await loginAsUser(page);
    await page.goto('/map');
    const search = page.getByTestId('map-search').getByRole('textbox', { name: '장소·주소 검색' });
    await search.fill('서울역');
    await search.press('Enter');
    const row = page.getByTestId('map-search-result-feature').filter({ hasText: '서울역' }).first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    const weatherRes = waitForRequest(page, /\/features\/[^/?]+\/weather(\?|$)/);
    await row.click();
    const res = await weatherRes;
    expect(res.status(), 'GET /features/{id}/weather').toBe(200);
    const body = (await res.json()) as { data?: { metrics: WxMetric[]; is_stale: boolean } } & { metrics?: WxMetric[] };
    const card = (body.data ?? body) as { metrics: WxMetric[]; is_stale: boolean; latest_at?: string | null };
    annotate(`metrics=${card.metrics.length} is_stale=${card.is_stale} latest_at=${card.latest_at ?? 'null'}`);

    const popup = page.locator('.maplibregl-popup').first();
    await expect(popup).toBeVisible();
    await expect(popup).toContainText('서울역');
    await expect(popup.getByTestId('feature-map-detail-open')).toBeVisible();

    const temps = numericValues(card.metrics, TEMP_KEY_RE, TEMP_UNIT_RE);
    if (temps.length === 0) {
      annotate('카드에 기온 metric 없음 — 팝업 기온 줄 생략은 정상(값을 지어내지 않음)');
      await expect(popup.getByRole('img', { name: /현재 기온/ })).toHaveCount(0);
    } else {
      const weather = popup.getByRole('img', { name: /현재 기온 -?\d+°C/ });
      await expect(weather).toBeVisible();
      const shown = Number(/현재 기온 (-?\d+)°C/.exec((await weather.getAttribute('aria-label')) ?? '')?.[1]);
      expect(shown).toBeGreaterThanOrEqual(TEMP_RANGE.min);
      expect(shown).toBeLessThanOrEqual(TEMP_RANGE.max);
      // The popup rounds the current temp (domain currentWeather) — it must be one of the card's temps (±1).
      expect(temps.some((t) => Math.abs(Math.round(t) - shown) <= 1), '팝업 기온은 카드 값에서 나온다').toBeTruthy();
    }
    await shot(page, 'WX-016', 'seoul-station-popup');
  });
});
