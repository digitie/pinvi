/**
 * NEAR — explore map (`/map`) transport panel: chips, zoom thresholds, markers, incidents,
 * freshness/truncation consistency, soft-fail, auth gate, mobile layout, a11y.
 *
 * UI reference (PinVi main b1cef056): apps/web/components/map/FeatureMapView.tsx (panel is stacked
 * under MapSearchBox in the same `w-72 max-w-[80vw]` column), TransportLayerControls.tsx,
 * lib/useTransportLayers.ts. Prod data: all four layers available since 2026-10-26.
 */
import { expect, test } from '@playwright/test';
import { loginAsUser, shot, waitForRequest } from '../../helpers/live';
import {
  LOADING_TEXT,
  DEFAULT_EXPLORE_ZOOM,
  FEATURES_IN_BOUNDS_RE,
  FRESHNESS_RE,
  LAYERS,
  LAYER_LABEL,
  MARKERS_RE,
  PANEL_LABELS,
  REMOVED_LAYERS,
  STALE_TEXT,
  STATUS_RE,
  TRUNCATED_TEXT,
  TransportRecorder,
  UNAVAILABLE_RE,
  ZOOM_IN_TEXT,
  boxesOverlap,
  chip,
  closeDetail,
  controls,
  detailDialog,
  expectLayerLineShape,
  incidentList,
  incidentToggle,
  layerGroup,
  layerStatusCard,
  legendMarkers,
  markersBody,
  markersQuery,
  nextMarkersResponse,
  panBy,
  searchAndFly,
  setLayer,
  stateLine,
  toggleExpectingRequest,
  waitForControls,
  zoomBy,
} from '../../helpers/nearby';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

test.describe('NEAR explore map panel', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('NEAR-001 layer chips: 주유소·교통 돌발 toggle chips in order (no 경로·영역), transport off, no markers request', async ({
    page,
  }) => {
    const rec = new TransportRecorder(page);
    const status = waitForRequest(page, STATUS_RE);
    await page.goto('/map');
    const statusRes = await status;
    expect(statusRes.ok()).toBe(true);
    await waitForControls(page);
    // 2026-11-16: 별도 '교통 정보' 패널이 없어지고 지도 레이어 체크박스 줄이 됐다. 2026-11-27: 경로·영역 제거.
    // 2026-11-29: 탐색 지도는 검색창 아래 분류 칩 줄의 토글 칩(aria-pressed)이다.
    await expect(controls(page).getByText('교통 정보', { exact: true })).toHaveCount(0);
    await expect(layerGroup(page).getByRole('button')).toHaveText(PANEL_LABELS);
    await expect(page.getByTestId('geometry-route-toggle')).toHaveCount(0);
    await expect(page.getByTestId('geometry-area-toggle')).toHaveCount(0);
    for (const layer of LAYERS) {
      await expect(chip(page, layer)).toHaveAttribute('aria-pressed', 'false');
      await expect(stateLine(page, layer)).toHaveCount(0);
    }
    expect(rec.markers(), 'no markers-in-bounds before any checkbox is on').toHaveLength(0);
    await expect(legendMarkers(page)).toHaveCount(0);
    await shot(page, 'NEAR-001', 'panel-idle');
  });

  test('NEAR-002 공항·휴게소 are gone: no checkbox, never requested, no markers even with every layer on', async ({
    page,
  }) => {
    const rec = new TransportRecorder(page);
    await page.goto('/map');
    await waitForControls(page);
    for (const layer of REMOVED_LAYERS) {
      await expect(chip(page, layer)).toHaveCount(0);
      await expect(controls(page).getByText(LAYER_LABEL[layer], { exact: true })).toHaveCount(0);
    }
    await zoomBy(page, -1); // 12 → 11: both remaining layers are requestable
    await toggleExpectingRequest(page, 'fuel_station');
    const res = await toggleExpectingRequest(
      page,
      'highway_incident',
      (q) => q.layers.includes('highway_incident') && q.layers.includes('fuel_station'),
    );
    expect(markersQuery(res).layers).toEqual(['fuel_station', 'highway_incident']);
    for (const layer of REMOVED_LAYERS) {
      expect(rec.layersRequested().has(layer), `${layer} never requested`).toBe(false);
      await expect(legendMarkers(page, layer)).toHaveCount(0);
      await expect(stateLine(page, layer)).toHaveCount(0);
    }
    await shot(page, 'NEAR-002', 'no-airport-rest-area');
  });

  test('NEAR-003 주유소 below zoom 11 briefly says to zoom in and is not requested; at zoom ≥11 it is', async ({
    page,
  }) => {
    const rec = new TransportRecorder(page);
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -(DEFAULT_EXPLORE_ZOOM - 10)); // 12 → 10
    const mark = Date.now();
    await setLayer(page, 'fuel_station', true);
    const hint = page.getByTestId('map-chip-status-text');
    await expect(hint).toContainText(ZOOM_IN_TEXT);
    await expect(stateLine(page, 'fuel_station')).toHaveCount(0);
    // requestableTransportLayers() drops fuel_station below 11 → with only that layer on, no request at all.
    await page.waitForTimeout(1_000);
    expect(rec.layersRequested(mark).has('fuel_station')).toBe(false);
    await shot(page, 'NEAR-003', 'fuel-below-min-zoom');
    await expect(hint).toHaveCount(0, { timeout: 10_000 }); // 저절로 사라진다

    const pending = nextMarkersResponse(
      page,
      (q) => q.layers.includes('fuel_station') && q.zoom >= 11,
    );
    await zoomBy(page, 2); // 10 → 12
    const res = await pending;
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    const line = stateLine(page, 'fuel_station');
    if (fuel.status === 'ok') {
      // the line follows the latest viewport response (may be a later bbox than `res`) — shape + non-zero
      await expect(line).toContainText(/[1-9]\d*곳/);
      expect(fuel.items.length, 'central Seoul has fuel stations at zoom 12').toBeGreaterThan(0);
    } else {
      await expect(line).toContainText(UNAVAILABLE_RE);
    }
    await shot(page, 'NEAR-003', 'fuel-at-zoom-12');
  });

  test('NEAR-007 교통 돌발 at zoom 7 (country scale) → list header count equals legend count, ≤5 rows', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -(DEFAULT_EXPLORE_ZOOM - 7));
    const res = await toggleExpectingRequest(
      page,
      'highway_incident',
      (q) => q.layers.includes('highway_incident') && q.zoom <= 8,
    );
    const inc = (await markersBody(res)).layers.find((l) => l.layer === 'highway_incident')!;
    await expectLayerLineShape(page, 'highway_incident');
    if (inc.status !== 'ok') {
      await expect(incidentList(page)).toHaveCount(0);
      return;
    }
    const withCoord = inc.items.filter((i) => i.coord).length;
    await expect(legendMarkers(page, 'highway_incident')).toHaveCount(withCoord);
    if (inc.items.length === 0) {
      await expect(incidentList(page)).toHaveCount(0);
      await expect(stateLine(page, 'highway_incident')).toContainText('0곳');
    } else {
      // 2026-11-30: 탐색 지도 돌발 목록도 접혀 있다가 '교통 돌발' 줄(▾)로 편다(여행 지도와 같다).
      await incidentToggle(page).click();
      await expect(incidentList(page)).toBeVisible();
      await expect(incidentList(page)).toContainText(`이 지역 교통 돌발 ${inc.items.length}건`);
      const rows = incidentList(page).getByRole('button');
      expect(await rows.count()).toBe(Math.min(5, inc.items.length));
      for (const row of await rows.all()) {
        const box = await row.boundingBox();
        expect(box?.height ?? 0, 'incident rows are 44px touch targets').toBeGreaterThanOrEqual(44);
      }
    }
    await shot(page, 'NEAR-007', 'incidents-zoom-7');
  });

  test('NEAR-010 toggling a layer off removes its markers and state line without a new request', async ({
    page,
  }) => {
    const rec = new TransportRecorder(page);
    await page.goto('/map');
    await waitForControls(page);
    // 기본 zoom 12(서울 도심) — 주유소가 늘 있다.
    const res = await toggleExpectingRequest(page, 'fuel_station');
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    // upstream(교통 서비스)이 내려가 있으면 지울 마커가 없다 — 같은 전제의 NEAR-004·005와 같이 skip한다.
    test.skip(
      fuel.status !== 'ok',
      `fuel layer ${fuel.status}/${fuel.reason ?? ''} — 지울 마커가 없다`,
    );
    expect(
      fuel.items.filter((i) => i.coord).length,
      'central Seoul has fuel stations at zoom 12',
    ).toBeGreaterThan(0);
    // 응답이 막 도착한 시점에는 상태 줄이 아직 "불러오는 중"이고 마커도 그려지기 전이다(2026-11-17: 그때 센
    // 마커 수 0으로 실패) — 결과 문구로 바뀌고 마커가 그려질 때까지 기다린다.
    await expectLayerLineShape(page, 'fuel_station');
    await expect(legendMarkers(page, 'fuel_station')).not.toHaveCount(0);
    const mark = Date.now();
    await setLayer(page, 'fuel_station', false);
    await expect(legendMarkers(page, 'fuel_station')).toHaveCount(0);
    await expect(stateLine(page, 'fuel_station')).toHaveCount(0);
    await page.waitForTimeout(800);
    expect(rec.markers(mark), 'no request when the last layer is switched off').toHaveLength(0);
  });

  test('NEAR-011 two layers on → one request with layers in display order and two state lines', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -1); // 12 → 11: 주유소 최소 zoom
    await toggleExpectingRequest(page, 'highway_incident');
    const res = await toggleExpectingRequest(
      page,
      'fuel_station',
      (q) => q.layers.includes('fuel_station') && q.layers.includes('highway_incident'),
    );
    expect(markersQuery(res).layers).toEqual(['fuel_station', 'highway_incident']);
    const body = await markersBody(res);
    expect(body.layers.map((l) => l.layer).sort()).toEqual(['fuel_station', 'highway_incident']);
    await expectLayerLineShape(page, 'fuel_station');
    await expectLayerLineShape(page, 'highway_incident');
    await shot(page, 'NEAR-011', 'two-layers');
  });

  test('NEAR-012 panning the map re-queries with a different bbox at the same zoom', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -(DEFAULT_EXPLORE_ZOOM - 9));
    const first = markersQuery(await toggleExpectingRequest(page, 'highway_incident'));
    const pending = nextMarkersResponse(
      page,
      (q) => q.layers.includes('highway_incident') && q.bbox.join(',') !== first.bbox.join(','),
    );
    await panBy(page, 'ArrowRight', 4);
    const second = markersQuery(await pending);
    expect(second.zoom).toBe(first.zoom);
    expect(second.bbox[0]).toBeGreaterThan(first.bbox[0]); // moved east
    await expectLayerLineShape(page, 'highway_incident');
  });

  test('NEAR-013 truncated flag ↔ "일부만 표시" line (dense fuel layer at zoom 11)', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -1); // 12 → 11, widest viewport that still requests fuel_station
    const res = await toggleExpectingRequest(
      page,
      'fuel_station',
      (q) => q.layers.includes('fuel_station') && q.zoom === 11,
    );
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    const line = stateLine(page, 'fuel_station');
    if (fuel.status !== 'ok') {
      await expect(line).toContainText(UNAVAILABLE_RE);
      return;
    }
    await expect(line).not.toContainText(LOADING_TEXT);
    if (fuel.truncated) {
      await expect(line).toContainText(TRUNCATED_TEXT);
      expect(fuel.items.length).toBeLessThanOrEqual(200);
    } else {
      await expect(line).not.toContainText(TRUNCATED_TEXT);
    }
    await shot(page, 'NEAR-013', 'fuel-zoom-11');
  });

  test('NEAR-014 freshness label and stale badge mirror the response freshness for every ok layer', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    // zoom 11: the lowest level at which both layers are requestable (주유소 min zoom 11)
    await zoomBy(page, -1);
    // Collect the result of every toggle instead of waiting for one 2-layer request.
    const results = new Map<string, Awaited<ReturnType<typeof markersBody>>['layers'][number]>();
    for (const layer of LAYERS) {
      const res = await toggleExpectingRequest(page, layer);
      for (const l of (await markersBody(res)).layers) results.set(l.layer, l);
    }
    for (const layer of LAYERS) {
      const line = stateLine(page, layer);
      await expect(line).toBeVisible();
      const result = results.get(layer);
      if (!result || result.status !== 'ok') continue;
      await expect(line).not.toContainText(LOADING_TEXT);
      await expect(line).toContainText(FRESHNESS_RE);
      if (result.freshness?.stale) await expect(line).toContainText(STALE_TEXT);
      else await expect(line).not.toContainText(STALE_TEXT);
    }
    await shot(page, 'NEAR-014', 'freshness-lines');
  });

  test('NEAR-015 layers reported unavailable by /transport/status still have a chip and degrade with a reason', async ({
    page,
  }) => {
    const status = waitForRequest(page, STATUS_RE);
    await page.goto('/map');
    const data = (
      (await (await status).json()) as {
        data: {
          enabled: boolean;
          layers: Array<{ layer: string; available: boolean; reason: string | null }>;
        };
      }
    ).data;
    expect(data.enabled, 'transport is enabled on prod').toBe(true);
    await waitForControls(page);
    for (const layer of LAYERS) await expect(chip(page, layer)).toBeVisible();
    // 지도에 남은 레이어만 본다(공항·휴게소는 status에 있어도 체크박스가 없다).
    const shown = new Set<string>(LAYERS);
    const down = data.layers.filter((l) => !l.available && shown.has(l.layer));
    test.info().annotations.push({ type: 'status', description: JSON.stringify(data.layers) });
    for (const l of down) {
      await setLayer(page, l.layer as (typeof LAYERS)[number], true);
      // 처음 읽은 상태보다 실제 조회 결과가 먼저다 — 조회가 되면 곳 수, 안 되면 이유를 보인다.
      await expectLayerLineShape(page, l.layer as (typeof LAYERS)[number]);
    }
    // No error banner and no crash either way.
    await expect(page.getByTestId('feature-map-error')).toHaveCount(0);
    await expect(page.getByTestId('feature-map')).toBeVisible();
  });

  test('NEAR-016 transport never breaks the base map: feature markers and search keep working', async ({
    page,
  }) => {
    const inBounds = waitForRequest(page, FEATURES_IN_BOUNDS_RE);
    await page.goto('/map');
    expect((await inBounds).ok()).toBe(true);
    await waitForControls(page);
    await zoomBy(page, -1); // zoom 11: both layers requestable
    for (const layer of LAYERS) await setLayer(page, layer, true);
    await nextMarkersResponse(page).catch(() => null);
    for (const layer of LAYERS) await expectLayerLineShape(page, layer);
    await expect(page.getByTestId('feature-map-error')).toHaveCount(0);
    await expect(page.locator('[data-testid="feature-map-marker-style"]').first()).toBeAttached({
      timeout: 20_000,
    });
    await searchAndFly(page, '서울역');
    await expect(page.getByTestId('map-search').getByRole('textbox')).toHaveValue('');
    await shot(page, 'NEAR-016', 'all-layers-plus-search');
  });

  test('NEAR-038 layer chips are keyboard operable toggle buttons, named, grouped, 44px tall', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await expect(layerGroup(page)).toBeVisible();
    for (const layer of LAYERS) {
      await expect(
        layerGroup(page).getByRole('button', { name: LAYER_LABEL[layer] }),
      ).toHaveAttribute('aria-pressed', 'false');
    }
    const incident = chip(page, 'highway_incident');
    await incident.focus();
    await expect(incident).toBeFocused();
    const pending = nextMarkersResponse(page, (q) => q.layers.includes('highway_incident'));
    await page.keyboard.press('Space');
    await expect(incident).toHaveAttribute('aria-pressed', 'true');
    await pending;
    await page.keyboard.press('Space');
    await expect(incident).toHaveAttribute('aria-pressed', 'false');
    for (const button of await layerGroup(page).getByRole('button').all()) {
      const box = await button.boundingBox();
      expect(
        box?.height ?? 0,
        `${await button.textContent()} chip is ≥44px`,
      ).toBeGreaterThanOrEqual(44);
    }
  });

  test('NEAR-039 "여기서 주변 보기" context action flies to zoom 15 and re-queries enabled layers', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await toggleExpectingRequest(page, 'fuel_station');
    const canvas = page.locator('.maplibregl-canvas').first();
    const box = (await canvas.boundingBox())!;
    const pending = nextMarkersResponse(
      page,
      (q) => q.zoom === 15 && q.layers.includes('fuel_station'),
    );
    await canvas.click({ button: 'right', position: { x: box.width / 2, y: box.height / 2 } });
    await page.getByRole('button', { name: '여기서 주변 보기' }).click();
    const q = markersQuery(await pending);
    expect(q.zoom).toBe(15);
    await expectLayerLineShape(page, 'fuel_station');
  });

  test('NEAR-040 legend marker count per layer equals items with coordinates in the response', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -1); // zoom 11
    await toggleExpectingRequest(page, 'fuel_station');
    const res = await toggleExpectingRequest(
      page,
      'highway_incident',
      (q) => q.layers.length === 2,
    );
    const body = await markersBody(res);
    for (const result of body.layers) {
      const expected = result.status === 'ok' ? result.items.filter((i) => i.coord).length : 0;
      await expect(legendMarkers(page, result.layer)).toHaveCount(expected);
      for (const marker of await legendMarkers(page, result.layer).all()) {
        await expect(marker).toHaveAttribute('data-feature-id', /^[A-Za-z0-9_-]{1,128}$/);
        await expect(marker).toHaveAttribute('data-marker-icon', /.+/);
        await expect(marker).toHaveAttribute('data-marker-color', /.+/);
      }
    }
  });
});

test.describe('NEAR explore map — auth gate', () => {
  test('NEAR-019 unauthenticated visit to /map ends on /login and never shows the panel', async ({
    page,
  }) => {
    const rec = new TransportRecorder(page);
    await page.context().clearCookies();
    await page.goto('/map');
    await page.waitForURL(/\/login/, { timeout: 30_000 });
    await expect(controls(page)).toHaveCount(0);
    // Any /transport call made before the redirect must have been rejected, never served.
    for (const { url } of rec.urls) {
      expect(MARKERS_RE.test(url), `no markers fetch while logged out: ${url}`).toBe(false);
    }
  });
});

test.describe('NEAR explore map — mobile layout', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile project only (390x844)');
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('NEAR-020 on 390px the panel sits under the search box, does not cover it, chips are tappable', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    const search = page.getByTestId('map-search').first();
    const searchBox = (await search.boundingBox())!;
    const panelBox = (await controls(page).boundingBox())!;
    expect(boxesOverlap(searchBox, panelBox)).toBe(false);
    expect(panelBox.y).toBeGreaterThanOrEqual(searchBox.y + searchBox.height);
    // 2026-11-30: on mobile the chip row runs to the screen edge and the zoom buttons sit below it.
    expect(Math.round(panelBox.x + panelBox.width)).toBe(390);
    const zoomCtrl = page.locator('.maplibregl-ctrl-top-right .maplibregl-ctrl-group').first();
    if ((await zoomCtrl.count()) > 0) {
      expect((await zoomCtrl.boundingBox())!.y).toBeGreaterThanOrEqual(
        panelBox.y + panelBox.height,
      );
    }
    const input = search.getByRole('textbox', { name: '장소·주소 검색' });
    await input.click({ position: { x: 12, y: 12 } });
    await expect(input).toBeFocused();
    await toggleExpectingRequest(page, 'fuel_station');
    await expectLayerLineShape(page, 'fuel_station');
    // 켠 레이어의 상태 카드는 칩 줄 아래에 붙는다.
    const statusBox = (await layerStatusCard(page).boundingBox())!;
    expect(statusBox.y).toBeGreaterThanOrEqual(panelBox.y + panelBox.height);
    await shot(page, 'NEAR-020', 'mobile-panel');
  });

  test('NEAR-021 mobile incident row opens the full-screen detail sheet and Escape/닫기 closes it', async ({
    page,
  }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -(DEFAULT_EXPLORE_ZOOM - 7));
    const res = await toggleExpectingRequest(page, 'highway_incident');
    const inc = (await markersBody(res)).layers.find((l) => l.layer === 'highway_incident')!;
    test.skip(
      inc.status !== 'ok' || inc.items.length === 0,
      'no active highway incidents right now',
    );
    await incidentToggle(page).click();
    await incidentList(page).getByRole('button').first().click();
    await expect(detailDialog(page)).toBeVisible();
    const dialogBox = (await detailDialog(page).boundingBox())!;
    expect(dialogBox.width).toBeGreaterThanOrEqual(390 * 0.9);
    await expect(detailDialog(page)).toContainText('교통 돌발');
    await shot(page, 'NEAR-021', 'mobile-incident-sheet');
    await closeDetail(page);
  });
});
