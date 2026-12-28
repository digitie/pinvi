/**
 * CORE — map interaction on the explore map (/map) and the trip map (/trips/{id}).
 * Selectors verified against PinVi origin/main b1cef056:
 *   apps/web/components/map/FeatureMapView.tsx, components/trips/TripMapView.tsx, lib/mapFitPadding.ts,
 *   components/map/TransportLayerControls.tsx, vendor vworld-map-web Marker.js / VWorldMapView.web.js,
 *   vworld-map-core vworldStyle.js (attribution text).
 */
import { expect, test, type Page, type Response } from '@playwright/test';
import {
  createTrip,
  deleteTrip,
  e2ePrefix,
  clickableFeatureMarkers,
  ensureFeatureMarkers,
  gotoTolerant,
  loginAsUser,
  openFeatureDetailFromPopup,
  revealTripMap,
  searchAndAddPlace,
  shot,
} from '../../helpers/live';
import {
  annotate,
  intersects,
  isMobileViewport,
  PLACES,
  recordConsole,
  tripPins,
  waitForMapCanvas,
  type Box,
} from '../../helpers/core';

const ATTRIBUTION = '공간정보 오픈플랫폼 브이월드';

const isInBoundsGet = (r: Response) =>
  r.url().includes('/features/in-bounds') && r.request().method() === 'GET';

/**
 * The first explore-map in-bounds must succeed — except for one transient Map-unavailable 503, which is
 * retried exactly once through the app's own "다시 불러오기" button and recorded as a `map-unavailable`
 * annotation. 2026-11-18 CORE-016 @firefox (edb32c94): under n150 disk-I/O pressure (PSI io some avg300≈36%)
 * the cold Map query for the default Seoul viewport took 5.6–7.0 s (Map `slow_request db_ms≈5.9 s`), PinVi's
 * 5 s Map read timeout fired (`kor_travel_map.unavailable … ReadTimeout`, not resent by design since #702) and
 * the page showed `feature-map-error`. The same bbox answered 200 ~150 times earlier that day. A second 503
 * fails the case at once; no 200 within 45 s fails it as before.
 */
async function openExploreMap(page: Page) {
  const statuses: number[] = [];
  const onResponse = (r: Response) => {
    if (isInBoundsGet(r)) statuses.push(r.status());
  };
  page.on('response', onResponse);
  try {
    await gotoTolerant(page, '/map');
    await waitForMapCanvas(page);
    const deadline = Date.now() + 45_000;
    let retried = false;
    while (!statuses.includes(200)) {
      const unavailable = statuses.filter((s) => s === 503).length;
      if (unavailable >= 2) throw new Error(`/features/in-bounds 503 again after one retry: ${statuses.join(',')}`);
      if (unavailable === 1 && !retried) {
        retried = true;
        annotate(test.info(), 'map-unavailable', 'first /features/in-bounds 503 — retried once via 다시 불러오기');
        await page.getByTestId('feature-map-error').getByRole('button', { name: '다시 불러오기' }).click();
      }
      if (Date.now() > deadline) {
        throw new Error(`no 200 /features/in-bounds within 45 s (statuses: ${statuses.join(',') || 'none'})`);
      }
      await page.waitForTimeout(250);
    }
  } finally {
    page.off('response', onResponse);
  }
  // Default Seoul viewport can be all clusters — zoom in until an individual feature pin renders.
  await ensureFeatureMarkers(page, 1);
}

/** Explore-map markers appear only after in-bounds; clusters may replace single pins at low zoom. */
async function anyMarkerOrCluster(page: Page) {
  return page.locator('.maplibregl-marker[role="button"]');
}

async function seedTwoPinTrip(page: Page, tag: string) {
  const { id } = await createTrip(page, {
    title: `${e2ePrefix} ${tag} ${Date.now()}`,
    start: '2026-11-05',
    end: '2026-11-08',
    region: '경북·강원',
  });
  await page.goto(`/trips/${id}`);
  await searchAndAddPlace(page, 1, PLACES.north);
  await searchAndAddPlace(page, 1, PLACES.south);
  return id;
}

test.describe('CORE map — explore map (/map)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('CORE-010 탐색 지도 첫 렌더 마커(#613) — 상호작용 없이 핀이 그려진다', async ({ page }, testInfo) => {
    await openExploreMap(page);
    const markers = await anyMarkerOrCluster(page);
    await expect(markers.first()).toBeVisible({ timeout: 15_000 });
    const domCount = await markers.count();
    const legendCount = await page.getByTestId('feature-map-marker-style').count();
    expect(domCount).toBeGreaterThan(0);
    expect(legendCount).toBeGreaterThan(0);
    await expect(page.getByTestId('feature-map-empty')).toHaveCount(0);
    await expect(page.getByTestId('feature-map-error')).toHaveCount(0);
    annotate(testInfo, 'metric', `markers dom=${domCount} legend=${legendCount}`);
    await shot(page, 'CORE-010', 'first-render');
  });

  test('CORE-013 마커 선택/해제 — 팝업(데스크톱) 또는 상세 시트(모바일)', async ({ page }) => {
    await openExploreMap(page);
    const [pin] = await clickableFeatureMarkers(page, 1);
    expect(pin, 'a feature pin inside the visible map area').toBeTruthy();
    const title = (await pin!.getAttribute('aria-label')) ?? '';
    await pin!.click();
    if (isMobileViewport(page)) {
      // ADR-056 amended 2026-11-30: mobile tap shows the compact popup first; '상세보기' opens the sheet
      await expect(page.getByTestId('feature-map-popup')).toBeVisible({ timeout: 30_000 });
      await shot(page, 'CORE-013', 'mobile-popup');
      await openFeatureDetailFromPopup(page);
      const modal = page.getByTestId('feature-detail-modal');
      // 상세는 지도를 막지 않는 아래 시트이고 요약 높이로 열린다.
      await expect(modal).toHaveAttribute('data-docked', 'false');
      await expect(modal).toHaveAttribute('data-expanded', 'false');
      await shot(page, 'CORE-013', 'mobile-sheet');
      await page.getByTestId('feature-detail-modal-close').click();
      await expect(modal).toHaveCount(0);
    } else {
      const popup = page.locator('.maplibregl-popup');
      // the popup waits for detail + weather together (#622, CORE-024) — allow the slow path
      await expect(popup).toBeVisible({ timeout: 30_000 });
      await expect(popup).toContainText(title.slice(0, 4));
      await expect(page.locator('[data-testid="feature-map-marker-style"][data-marker-selected="true"]')).toHaveCount(1);
      await expect(pin!).toHaveAttribute('data-selected', 'true');
      await shot(page, 'CORE-013', 'popup');
      await popup.getByRole('button', { name: '닫기' }).click();
      await expect(popup).toHaveCount(0);
      await expect(page.locator('[data-testid="feature-map-marker-style"][data-marker-selected="true"]')).toHaveCount(0);
    }
  });

  test('CORE-014 줌 컨트롤 — 축척 막대가 한 단계(×2) 움직였다 돌아온다', async ({ page }, testInfo) => {
    test.skip(isMobileViewport(page), '모바일 여행 지도는 navigation control을 숨긴다; 탐색 지도도 터치 줌 중심');
    await openExploreMap(page);
    const zoomInBtn = page.locator('.maplibregl-ctrl-zoom-in');
    await expect(zoomInBtn).toBeVisible();
    // `map-center-state[data-zoom]` is the *requested* camera (React state) and does not follow control
    // zooms, so the ground truth is the MapLibre scale bar: metres per pixel halve on +1 and double on -1.
    const scale = page.locator('.maplibregl-ctrl-scale');
    await expect(scale).toBeVisible();
    const metresPerPixel = () =>
      scale.evaluate((el) => {
        const m = /([\d.]+)\s*(km|m)/.exec(el.textContent ?? '');
        const width = el.getBoundingClientRect().width;
        if (!m || !width) return 0;
        return (Number(m[1]) * (m[2] === 'km' ? 1000 : 1)) / width;
      });
    await page.waitForTimeout(1_000);
    const before = await metresPerPixel();
    expect(before, 'scale bar readable').toBeGreaterThan(0);
    await zoomInBtn.click();
    await expect.poll(async () => before / (await metresPerPixel()), { timeout: 10_000 }).toBeGreaterThan(1.6);
    await page.waitForTimeout(800);
    const zIn = await metresPerPixel();
    expect(before / zIn).toBeLessThan(2.4);
    await page.locator('.maplibregl-ctrl-zoom-out').click();
    await expect.poll(async () => (await metresPerPixel()) / zIn, { timeout: 10_000 }).toBeGreaterThan(1.6);
    await page.waitForTimeout(800);
    const zOut = await metresPerPixel();
    expect(zOut / zIn).toBeLessThan(2.4);
    annotate(testInfo, 'metric', `m/px before=${before.toFixed(2)} in=${zIn.toFixed(2)} out=${zOut.toFixed(2)}`);
    await expect(page.getByTestId('feature-map-error')).toHaveCount(0);
    await shot(page, 'CORE-014', 'zoomed');
  });

  test('CORE-015 내 위치 버튼 — 권한/동의 없이도 오류 없이 안내 또는 동의 다이얼로그', async ({ page }) => {
    await openExploreMap(page);
    const btn = page.getByTestId('map-my-location');
    await expect(btn).toBeVisible();
    await btn.click();
    // consent not granted → LocationConsentDialog; granted but permission denied → notice text.
    const dialog = page.getByRole('dialog');
    const notice = page.getByText(/위치 권한이 거부|위치를 가져오지 못했|이 브라우저는 위치를 지원하지/);
    await expect(dialog.or(notice).first()).toBeVisible({ timeout: 15_000 });
    await shot(page, 'CORE-015', 'after-click');
    if (await dialog.isVisible()) {
      // never mutate the account's consents from e2e — cancel.
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
    await expect(btn).toBeEnabled({ timeout: 15_000 });
  });

  // @firefox: 2026-11-16 PC(Firefox·Safari) 바탕지도 누락 — vworld-map-web handler가 `vworld://`를 https로
  // 바꾸지 못해 타일 요청이 0건이었다. Chromium은 비표준 전환을 허용해 desktop·mobile 프로젝트로는 안 잡힌다.
  test('CORE-016 타일 로드 — VWorld 타일 200, 디코드/worker 오류 없음 @firefox', async ({ page }, testInfo) => {
    const rec = recordConsole(page);
    let tileOk = 0;
    let tileBad = 0;
    page.on('response', (r) => {
      if (!/api\.vworld\.kr\/req\/wmts/.test(r.url())) return;
      if (r.status() === 200) tileOk += 1;
      else tileBad += 1;
    });
    const tileErrors: string[] = [];
    await page.exposeFunction('__coreTileError', (u: string) => tileErrors.push(u));
    await page.addInitScript(() => {
      window.addEventListener('vworld-tile-error', (e) =>
        (window as unknown as { __coreTileError: (u: string) => void }).__coreTileError(String((e as CustomEvent).detail?.url)),
      );
    });
    await openExploreMap(page);
    await expect.poll(() => tileOk, { timeout: 30_000 }).toBeGreaterThan(0);
    rec.stop();
    const decode = [...rec.errors, ...rec.pageErrors].filter((m) => /decode|Worker failed|Failed to load|WebGL/i.test(m));
    expect(decode, 'tile decode / worker errors').toEqual([]);
    expect(tileBad, 'non-200 tile responses (키 만료 시 전부 4xx — 운영 이슈)').toBe(0);
    expect(tileErrors, 'vworld-tile-error events').toEqual([]);
    // 스킴을 못 바꾼 타일 fetch는 Firefox에서 "CORS request not http"(vworld://…)로 남는다.
    const rawScheme = [...rec.errors, ...rec.pageErrors].filter((m) => /vworld:\/\//.test(m));
    expect(rawScheme, 'vworld:// 그대로 fetch한 타일 없음').toEqual([]);
    annotate(testInfo, 'metric', `tiles ok=${tileOk} bad=${tileBad}`);
    await shot(page, 'CORE-016', 'tiles');
  });

  test('CORE-017 maplibre worker — 정적 서빙 + module worker 실기동(#613)', async ({ page, request }) => {
    const res = await request.get('/maplibre/maplibre-gl-worker.mjs');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type'] ?? '').toMatch(/javascript/);
    expect((await res.text()).length).toBeGreaterThan(1000);
    const rec = recordConsole(page);
    await openExploreMap(page);
    const outcome = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const w = new Worker('/maplibre/maplibre-gl-worker.mjs', { type: 'module' });
          const t = setTimeout(() => { w.terminate(); resolve('loaded'); }, 2000);
          w.addEventListener('error', (e) => { clearTimeout(t); w.terminate(); resolve(`error: ${(e as ErrorEvent).message}`); });
        }),
    );
    rec.stop();
    expect(outcome).toBe('loaded');
    expect(rec.errors.filter((m) => /Worker failed/i.test(m))).toEqual([]);
  });

  test('CORE-018 VWorld attribution 노출', async ({ page }) => {
    await openExploreMap(page);
    const attrib = page.locator('.maplibregl-ctrl-attrib');
    await expect(attrib).toHaveCount(1);
    // compact mode keeps the text in `.maplibregl-ctrl-attrib-inner`; expand if collapsed so it is visible.
    const toggle = page.locator('.maplibregl-ctrl-attrib-button');
    if ((await toggle.count()) > 0 && !(await attrib.evaluate((el) => el.classList.contains('maplibregl-compact-show')))) {
      await toggle.click({ force: true });
    }
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText(ATTRIBUTION);
    await shot(page, 'CORE-018', 'attribution');
  });
});

test.describe('CORE map — trip map first render & fit (#613/#619)', () => {
  let tripId: string | null = null;

  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test.afterEach(async ({ page }) => {
    if (tripId) {
      await deleteTrip(page, tripId).catch(() => undefined);
      tripId = null;
    }
  });

  test('CORE-011 여행 지도 첫 렌더 핀(#613) — 새로고침 직후 두 핀이 바로 보인다', async ({ page }, testInfo) => {
    tripId = await seedTwoPinTrip(page, 'CORE-011');
    await page.goto(`/trips/${tripId}`);
    await waitForMapCanvas(page);
    await revealTripMap(page); // mobile: the sheet starts expanded over the map (2026-12-12)
    const t0 = Date.now();
    await expect(tripPins(page)).toHaveCount(2, { timeout: 15_000 });
    annotate(testInfo, 'metric', `pins visible after ${Date.now() - t0}ms post-canvas`);
    await expect(page.locator('[data-testid="trip-map-marker-style"]')).toHaveCount(2);
    await shot(page, 'CORE-011', 'first-render');
  });

  test('CORE-012 fitBounds가 검색 카드·교통 패널·내 위치 버튼 아래에 핀을 숨기지 않는다(#619, desktop+mobile)', async ({ page }, testInfo) => {
    tripId = await seedTwoPinTrip(page, 'CORE-012');
    await page.goto(`/trips/${tripId}`);
    await waitForMapCanvas(page);
    await revealTripMap(page); // mobile: the sheet starts expanded over the map (2026-12-12)
    const pins = tripPins(page);
    await expect(pins).toHaveCount(2, { timeout: 15_000 });
    // let the transport status arrive and the "fit once more under the panel" effect settle
    await page.waitForTimeout(1500);
    const surface = (await page.getByTestId('trip-map-surface').boundingBox()) as Box;
    const search = (await page.getByTestId('trip-map-place-search').boundingBox()) as Box;
    // 2026-12-01: 여행 지도도 검색창 아래 칩 줄 + 켠 교통 레이어 상태 카드다(옛 체크박스 패널 대신).
    const chipsLoc = page.getByTestId('map-filter-chips');
    const chips = (await chipsLoc.count()) > 0 ? ((await chipsLoc.boundingBox()) as Box) : null;
    const panelLoc = page.getByTestId('map-layer-status');
    const panel = (await panelLoc.count()) > 0 ? ((await panelLoc.boundingBox()) as Box) : null;
    const location = page.getByTestId('map-my-location');
    await expect(location).toBeVisible();
    const locationBox = (await location.boundingBox()) as Box;
    const n = await pins.count();
    for (let i = 0; i < n; i++) {
      const pin = (await pins.nth(i).boundingBox()) as Box;
      const label = await pins.nth(i).getAttribute('aria-label');
      expect(pin, `pin ${label} has box`).not.toBeNull();
      expect(intersects(pin, surface, 0), `pin ${label} inside map surface`).toBe(true);
      expect(pin.y, `pin ${label} not above surface`).toBeGreaterThanOrEqual(surface.y);
      expect(pin.y + pin.height, `pin ${label} not below surface`).toBeLessThanOrEqual(surface.y + surface.height + 1);
      expect(intersects(pin, search), `pin ${label} vs search card`).toBe(false);
      if (chips) expect(intersects(pin, chips), `pin ${label} vs chip row`).toBe(false);
      if (panel) expect(intersects(pin, panel), `pin ${label} vs transport status card`).toBe(false);
      expect(intersects(pin, locationBox), `pin ${label} vs location button`).toBe(false);
    }
    annotate(testInfo, 'verified-against', 'origin/main mapFitPadding.ts + TripMapView.fitToPoints');
    await shot(page, 'CORE-012', isMobileViewport(page) ? 'mobile-fit' : 'desktop-fit');
  });
});
