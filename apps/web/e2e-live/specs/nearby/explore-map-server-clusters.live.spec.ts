/**
 * NEAR-049..050 — 줄인 탐색 지도(z8, 수도권~충청)의 서버 묶음은 다시 묶지 않고 응답 묶음마다 거품 하나로 그린다(prod, read-only).
 *
 * #857(NEAR-048)이 여행 지도를 고치며 남긴 후속이다. 탐색 지도(`FeatureMapView`)는 서버 묶음과 장소를 한 `ClusterLayer`에
 * 섞어 클라이언트에서 **다시 묶었다**. 그래서 이웃 시군구 묶음이 한 거품으로 합쳐져 거품 숫자가 "장소 수"가 아니라 "묶음 수"가
 * 되었고, 합쳐진 거품을 누르면 라이브러리가 직접 확대해 공용 확대(`clusterFlyZoom`, 따라가기 해제)를 건너뛰었다. 이제 탐색 지도도
 * 여행 지도처럼 서버 묶음을 `ServerClusterBubble`로 그대로 그린다(`splitServerClusters`). 장소만 클라이언트에서 묶는다.
 *
 * - NEAR-049: '전체'(칩 없음) — 탐색 지도는 '전체'에서도 묶음을 그린다(여행 지도는 칩을 고른 때만, #857 소유자 결정).
 *   그린 거품 수 = 응답 clusters 수, 거품 라벨 "N곳"의 N 모음 = 응답 `feature_count` 모음.
 * - NEAR-050: '휴게소' 칩 — 같은 검사 + 빈 결과 문구 없음 + 화면 가운데 거품을 누르면 더 큰 zoom으로 다시 부르고, 그 응답의
 *   묶음도 다시 묶지 않고 그린다.
 *
 * 거품은 DOM 마커라 화면 밖(조회 bbox 안)이어도 센다 — NEAR-048과 같은 방식. 교통 마커의 클라이언트 묶음("N개 위치 묶음
 * 펼치기")은 이름이 달라 세지 않는다.
 *
 * UI reference: apps/web/components/map/FeatureMapView.tsx(`feature-map-frame`, `feature-map-empty`, 숨은 범례
 * `feature-map-marker-style[data-kind=cluster]`), apps/web/components/map/ServerClusterBubble.tsx(aria-label "N곳 묶음 — 눌러 확대",
 * 늘 보이는 라벨 "N곳"), apps/web/lib/exploreMapPoints.ts(`splitServerClusters`, `clusterFlyZoom` +2).
 *
 * Read-only: 지도 이동·칩·거품 누르기만 한다.
 */
import { expect, test, type Page, type Response } from '@playwright/test';
import { renderedMap, waitForCamera } from '../../helpers/mapCamera';
import { loginAsUser, shot } from '../../helpers/live';
import { explore, gotoExplore, isInBoundsResponse, readInBounds } from '../../helpers/search';

test.setTimeout(180_000);

/** NEAR-048과 같은 화면(파주~서울~인천~천안~대전~원주) — 가운데와 줌. */
const VIEW = { center: [127.25, 37.1] as [number, number], zoom: 8 };
const REST_AREA_GROUP = '06040100';
const REST_AREA_PREFIX = '060401';

const params = (r: Response) => new URL(r.url()).searchParams;
const zoomOf = (r: Response) => Number(params(r).get('zoom'));
const allKinds = (r: Response) =>
  isInBoundsResponse(r) &&
  params(r).getAll('category_groups').length === 0 &&
  params(r).getAll('kinds').length === 0;
const restAreaOnly = (r: Response) =>
  isInBoundsResponse(r) && params(r).getAll('category_groups').join(',') === REST_AREA_GROUP;

/** 탐색 지도의 서버 묶음 거품(`ServerClusterBubble`). */
const clusterBubbles = (page: Page) =>
  page.getByTestId('feature-map-frame').getByRole('button', { name: /곳 묶음 — 눌러 확대$/ });

/** 그린 거품 라벨("N곳")의 N — 정렬해 응답 `feature_count`와 견준다. */
async function bubbleCounts(page: Page): Promise<number[]> {
  const texts = await clusterBubbles(page).allTextContents();
  return texts.map((t) => Number(/(\d+)곳/.exec(t)?.[1] ?? NaN)).sort((a, b) => a - b);
}
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);

/** 지도를 VIEW로 옮기고, 그 화면의 조회 응답(`match`)을 돌려준다. */
async function jumpToView(page: Page, match: (r: Response) => boolean): Promise<Response> {
  const map = await renderedMap(page);
  const res = page.waitForResponse((r) => match(r) && zoomOf(r) <= 9, { timeout: 45_000 });
  await map.evaluate((m, view) => m.jumpTo(view), VIEW);
  await waitForCamera(map);
  return res;
}

/** 그린 거품이 응답 묶음과 하나씩 맞는다 — 수와 개수 모음 모두(클라이언트 재묶음이면 수가 줄고 숫자가 묶음 수가 된다). */
async function expectBubblesMatch(page: Page, clusterCounts: number[], what: string) {
  await expect(clusterBubbles(page), `${what}: 그린 묶음 거품 수 = 응답 clusters 수`).toHaveCount(
    clusterCounts.length,
    {
      timeout: 15_000,
    },
  );
  expect(await bubbleCounts(page), `${what}: 거품 라벨 N곳 = 응답 feature_count`).toEqual(
    sorted(clusterCounts),
  );
  // 숨은 범례(live 검사용)도 같은 묶음을 나열한다.
  await expect(
    page.locator('[data-testid="feature-map-marker-style"][data-kind="cluster"]'),
  ).toHaveCount(clusterCounts.length);
}

/** 지도 화면 가운데에 가장 가까운 거품 — 모바일 검색창·칩 줄 같은 오버레이 밑의 거품을 피한다. */
async function centralBubble(page: Page) {
  const canvas = await explore.canvas(page).boundingBox();
  if (!canvas) throw new Error('map canvas has no bounding box');
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;
  const bubbles = clusterBubbles(page);
  const n = await bubbles.count();
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < n; i += 1) {
    const b = await bubbles.nth(i).boundingBox();
    if (!b) continue;
    const d = Math.hypot(b.x + b.width / 2 - cx, b.y + b.height / 2 - cy);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  expect(best, '화면에 보이는 묶음 거품이 있다').toBeGreaterThanOrEqual(0);
  return bubbles.nth(best);
}

test.describe('NEAR explore map — server clusters drawn as-is (no client re-clustering)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test("NEAR-049 줄인 탐색 지도(z8) '전체' → 응답 묶음마다 거품 하나, 라벨 N곳 = 묶음 장소 수", async ({
    page,
  }, ti) => {
    await gotoExplore(page);
    const res = await jumpToView(page, allKinds);
    expect(res.status(), "'전체' in-bounds HTTP").toBe(200);
    const zoom = zoomOf(res);
    const body = await readInBounds(res);
    ti.annotations.push({
      type: 'explore-all-zoomed-out',
      description: `zoom=${zoom} bbox=${body.bbox} items=${body.items.length} clusters=${body.clusters} sum=${body.clusterCounts.reduce((a, b) => a + b, 0)}`,
    });
    expect(
      body.clusters,
      '수도권~충청 z8 전체는 서버 묶음으로 온다 — 0이면 Map 묶음 계약·데이터 문제',
    ).toBeGreaterThan(0);

    await expectBubblesMatch(page, body.clusterCounts, "'전체'");
    await expect(explore.empty(page)).toHaveCount(0);
    await shot(page, 'NEAR-049', 'explore-all-clusters');
  });

  test("NEAR-050 줄인 탐색 지도(z8) '휴게소' 칩 → 묶음 그대로, 빈 문구 없음, 거품 → 더 큰 zoom 재조회", async ({
    page,
  }, ti) => {
    await gotoExplore(page);
    await jumpToView(page, allKinds);

    const chip = page.getByTestId(`map-group-chip-${REST_AREA_GROUP}`);
    await expect(chip).toHaveText('휴게소');
    const first = page.waitForResponse(restAreaOnly, { timeout: 45_000 });
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    const res = await first;
    expect(res.status(), "'휴게소' 칩 in-bounds HTTP").toBe(200);
    const zoom = zoomOf(res);
    const body = await readInBounds(res);
    ti.annotations.push({
      type: 'explore-rest-area-zoomed-out',
      description: `zoom=${zoom} bbox=${body.bbox} items=${body.items.length} clusters=${body.clusters} counts=${body.clusterCounts.join('+')}`,
    });
    expect(zoom, '줄인 화면의 조회다(z ≤ 9)').toBeLessThanOrEqual(9);
    expect(
      body.items.length + body.clusters,
      '수도권~충청 범위에는 휴게소가 있다(Map 묶음 또는 항목) — 0이면 Map 데이터·필터 문제',
    ).toBeGreaterThan(0);
    expect(
      body.items.filter(
        (i) => i.kind !== 'place' || !(i.category ?? '').startsWith(REST_AREA_PREFIX),
      ),
      "'휴게소' 칩은 고속도로 휴게소 장소만 준다",
    ).toEqual([]);

    await expectBubblesMatch(page, body.clusterCounts, "'휴게소'");
    await expect(explore.empty(page)).toHaveCount(0);
    await shot(page, 'NEAR-050', 'explore-rest-area-clusters');

    if (body.clusters > 0) {
      const bubble = await centralBubble(page);
      await expect(bubble).toBeVisible({ timeout: 15_000 });
      const next = page.waitForResponse((r) => restAreaOnly(r) && zoomOf(r) > zoom, {
        timeout: 45_000,
      });
      await bubble.click();
      const nextRes = await next;
      expect(nextRes.status()).toBe(200);
      const nextZoom = zoomOf(nextRes);
      // 공용 확대(`clusterFlyZoom`)는 두 단계다 — 라이브러리 묶음 확대가 아니다.
      expect(nextZoom - zoom, '거품을 누르면 두 단계 확대(clusterFlyZoom)').toBe(2);
      const after = await readInBounds(nextRes);
      ti.annotations.push({
        type: 'explore-rest-area-zoom-in',
        description: `zoom=${nextZoom} items=${after.items.length} clusters=${after.clusters}`,
      });
      await expectBubblesMatch(page, after.clusterCounts, "'휴게소' 확대 뒤");
      if (after.items.length + after.clusters > 0) await expect(explore.empty(page)).toHaveCount(0);
      await shot(page, 'NEAR-050', 'explore-rest-area-zoom-in');
    }
  });
});
