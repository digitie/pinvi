/**
 * NEAR-048 — 여행 지도에서 휴게소 칩으로 개별 장소까지 확대하고 다시 줄여 서버 묶음을 확인한다.
 *
 * 2026-12-03 prod(모바일 Samsung 브라우저): 여행 지도(`/trips/{id}`)를 50 km 축척까지 줄이고 '휴게소' 칩
 * (`map-group-chip-06040100`)을 누르면 "이 범위에 고른 분류(휴게소)의 장소가 없습니다"가 떴다. 같은 범위의 Map in-bounds는
 * z7~12에서 개별 항목 없이 **서버 묶음만** 준다(z8: items 0 · clusters 39 · 휴게소 79곳). 탐색 지도(`toExplorePoints`)는 묶음을
 * 그렸지만 여행 지도(`TripMapView`)는 `data.items`만 담아 묶음을 버렸다. NEAR-047은 탐색 지도 z15라 이것을 보지 못했다.
 *
 * 장소 없는 여행을 쓴다 — 맞춤이 없어 기본 시점(전국 z7)에 남으므로 지도를 그 화면으로 옮긴 뒤 칩을 누른다.
 *
 * UI reference: apps/web/components/trips/TripMapView.tsx(`trip-map-feature-cluster` 숨은 범례,
 * `trip-map-features-empty`), apps/web/components/map/ServerClusterBubble.tsx(휴게소만 센 묶음 = 휴게소 아이콘,
 * aria-label "휴게소 N곳 — 눌러 확대", `ServerClusterBubbleLayer` — 탐색 지도와 같은 층). 그 층은 겹치는 서버 묶음끼리 장소 수 합으로 합치고 화면 밖은
 * 그리지 않으므로, 그린 거품 라벨 합이 화면 ∓2×반경 px 안 응답 묶음 `feature_count` 합 범위 안인지 본다(`helpers/serverClusters.ts`, #859). 묶음
 * 개수에는 이미 여행에 넣은 장소도 들 수 있다(빈 여행이라 여기서는 상관없다).
 *
 * Mutating: `[e2e]` 빈 여행 하나를 만들고 끝에 지운다(+ sweep).
 */
import { expect, test, type Page, type Response } from '@playwright/test';
import { renderedMap, waitForCamera } from '../../helpers/mapCamera';
import { createTrip, deleteAllE2eTrips, deleteTrip, e2ePrefix, loginAsUser, shot } from '../../helpers/live';
import { waitForControls } from '../../helpers/nearby';
import { isInBoundsResponse, readInBounds } from '../../helpers/search';
import {
  clickableServerBubble,
  expectServerBubblesMatch,
  expectZoomAnnouncement,
  serverClusterBubbles,
} from '../../helpers/serverClusters';

test.setTimeout(180_000);

/** 소유자 화면(파주~서울~인천~천안~대전~원주, 경부·영동·중부선) — 가운데와 줌. */
const VIEW = { center: [127.25, 37.1] as [number, number], zoom: 8 };
const REST_AREA_GROUP = '06040100';
const REST_AREA_PREFIX = '060401';

const groupsOf = (r: Response) => new URL(r.url()).searchParams.getAll('category_groups');
const zoomOf = (r: Response) => Number(new URL(r.url()).searchParams.get('zoom'));
const restAreaOnly = (r: Response) => isInBoundsResponse(r) && groupsOf(r).join(',') === REST_AREA_GROUP;
/** 여행 지도 화면 — 서버 묶음 거품(`ServerClusterBubbleLayer`)을 이 안에서 찾는다. */
const surface = (page: Page) => page.getByTestId('trip-map-surface');
const clusterBubbles = (page: Page) => serverClusterBubbles(surface(page));

async function featureLegendCounts(page: Page) {
  return {
    items: await page.getByTestId('trip-map-feature-style').count(),
    clusters: await page.getByTestId('trip-map-feature-cluster').count(),
  };
}

test.describe('NEAR trip map — zoomed-out rest-area chip', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test.afterAll(async ({ browser }) => {
    const page = await browser.newPage();
    await loginAsUser(page);
    await deleteAllE2eTrips(page).catch(() => 0);
    await page.close();
  });

  test("NEAR-048 줄인 여행 지도(z8)에서 '휴게소' 칩 → 서버 묶음이 보이고 빈 결과 문구가 없다", async ({ page }, ti) => {
    const trip = await createTrip(page, {
      title: `${e2ePrefix} NEAR rest-area zoomed-out ${Date.now()}`,
      start: '2026-12-05',
      end: '2026-12-07',
    });
    try {
      await page.goto(`/trips/${trip.id}`);
      await expect(page.getByTestId('trip-detail-map')).toBeVisible({ timeout: 30_000 });
      await waitForControls(page);

      const map = await renderedMap(page);
      await map.evaluate((m, view) => m.jumpTo(view), VIEW);
      await waitForCamera(map);

      const chip = page.getByTestId(`map-group-chip-${REST_AREA_GROUP}`);
      await expect(chip).toHaveText('휴게소');
      const first = page.waitForResponse(restAreaOnly, { timeout: 45_000 });
      await chip.click();
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      const detail = await first;
      expect(detail.status()).toBe(200);
      expect(zoomOf(detail)).toBe(13);
      expect((await readInBounds(detail)).clusters).toBe(0);

      // 직접 축소한 뒤에도 휴게소 칩은 켜져 있고 자동으로 다시 확대하지 않는다.
      const overview = page.waitForResponse((r) => restAreaOnly(r) && zoomOf(r) === VIEW.zoom, {
        timeout: 45_000,
      });
      await map.evaluate((m, view) => m.jumpTo(view), VIEW);
      await waitForCamera(map);
      const res = await overview;
      expect(res.status(), "'휴게소' 칩 in-bounds HTTP").toBe(200);
      const zoom = zoomOf(res);
      const body = await readInBounds(res);
      ti.annotations.push({
        type: 'trip-rest-area-zoomed-out',
        description: `zoom=${zoom} bbox=${body.bbox} items=${body.items.length} clusters=${body.clusters}`,
      });
      expect(zoom, '줄인 화면의 조회다(z ≤ 9)').toBeLessThanOrEqual(9);
      expect(
        body.items.length + body.clusters,
        '수도권~충청 범위에는 휴게소가 있다(Map 묶음 또는 항목) — 0이면 Map 데이터·필터 문제',
      ).toBeGreaterThan(0);
      expect(
        body.items.filter((i) => i.kind !== 'place' || !(i.category ?? '').startsWith(REST_AREA_PREFIX)),
        "'휴게소' 칩은 고속도로 휴게소 장소만 준다",
      ).toEqual([]);

      // 응답의 묶음·항목이 지도에 그려지고(숨은 범례로 센다), 빈 결과 문구는 없다.
      await expect
        .poll(async () => {
          const c = await featureLegendCounts(page);
          return c.items + c.clusters;
        }, { message: '여행 지도에 휴게소 묶음·장소가 그려진다', timeout: 15_000 })
        .toBeGreaterThan(0);
      // 숨은 범례가 아니라 실제로 그린 거품을 본다 — 라벨 합이 화면 안팎 응답 묶음 장소 수 합 범위 안(겹치는 묶음은 합쳐진다).
      const drawn = await expectServerBubblesMatch(surface(page), body.clusterPoints, "여행 지도 '휴게소'");
      ti.annotations.push({
        type: 'trip-rest-area-bubbles',
        description: `labels=${drawn.drawnSum} range=${drawn.innerSum}..${drawn.outerSum} bubbles=${drawn.drawn}`,
      });
      if (drawn.drawn > 0) {
        // 휴게소만 센 묶음은 개수 대신 휴게소 아이콘이다.
        await expect(clusterBubbles(page).first().getByTestId('rest-area-cluster')).toBeVisible();
      }
      await expect(page.getByTestId('trip-map-features-empty')).toHaveCount(0);
      await shot(page, 'NEAR-048', 'trip-rest-area-zoomed-out');

      // 묶음 거품을 누르면 확대하고, 더 큰 줌으로 다시 부른다.
      if (drawn.drawn > 0) {
        const bubble = await clickableServerBubble(
          surface(page),
          page.locator('.maplibregl-canvas').first(),
        );
        const next = page.waitForResponse((r) => restAreaOnly(r) && zoomOf(r) > zoom, { timeout: 45_000 });
        await bubble.click();
        // 누른 거품은 확대로 사라진다 — 포커스는 body가 아니라 지도 캔버스에 남는다(#860).
        await expect(page.locator('.maplibregl-canvas').first()).toBeFocused();
        const nextRes = await next;
        expect(nextRes.status()).toBe(200);
        const after = await readInBounds(nextRes);
        expect(zoomOf(nextRes)).toBeGreaterThanOrEqual(13);
        expect(after.clusters).toBe(0);
        await expectZoomAnnouncement(surface(page));
        ti.annotations.push({
          type: 'trip-rest-area-zoom-in',
          description: `zoom=${zoomOf(nextRes)} items=${after.items.length} clusters=${after.clusters}`,
        });
        await expect(page.getByTestId('trip-map-features-empty')).toHaveCount(0);
      }
    } finally {
      await deleteTrip(page, trip.id).catch(() => undefined);
    }
  });
});
