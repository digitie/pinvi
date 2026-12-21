/**
 * NEAR-049..050 — 줄인 탐색 지도(z8, 수도권~충청)의 서버 묶음 거품: 장소 마커와 섞어 묶지 않고, 겹치는 묶음끼리만 장소 수 합으로
 * 합친다(prod, read-only).
 *
 * #857(NEAR-048)의 후속이다. 탐색 지도(`FeatureMapView`)는 서버 묶음과 장소를 한 `ClusterLayer`에 섞어 묶었다. 그래서 합쳐진
 * 거품 숫자가 "장소 수"가 아니라 "점 개수"(묶음 수)였고, 누르면 라이브러리가 직접 확대해 공용 확대(따라가기 해제 +
 * `clusterFlyZoom`)를 건너뛰었다. 이제 탐색 지도·여행 지도가 같은 `ServerClusterBubbleLayer`를 쓴다 — 서버 묶음끼리만 화면
 * 충돌을 합치고(반경 44px, z13까지), 합친 거품에는 장소 수 합을 단다. 화면 밖 묶음은 그리지 않는다.
 *
 * 검사(`helpers/serverClusters.ts`): 안쪽(화면 − 2×반경 88px) 응답 묶음 feature_count 합 ≤ 거품 라벨 'N곳' 합 ≤ 바깥쪽(화면 + 88px) 합(합쳐도 장소 수는
 * 그대로지만 합친 거품은 가중 중심이 화면 안일 때만 그려져 가장자리에서 정확한 합이 깨진다 — 정확한 합은 단위 시험), 거품 수는
 * 바깥쪽 묶음 수 이하·안쪽에 묶음이 있으면 1 이상. 거품 수와 라벨은 함께 기다린다.
 *
 * - NEAR-049: '전체'(칩 없음) — 탐색 지도는 '전체'에서도 묶음을 그린다(여행 지도는 칩을 고른 때만, #857 소유자 결정).
 * - NEAR-050: '휴게소' 칩 — 같은 검사 + 빈 결과 문구 없음 + 가려지지 않은(`elementFromPoint`) 가운데 거품을 누르면 적어도 세
 *   단계 더 큰 zoom(`max(+3, 합침이 풀리는 줌)`)으로 다시 부르고, 그 응답에도 같은 검사.
 *
 * UI reference: apps/web/components/map/FeatureMapView.tsx(`feature-map-frame`, `feature-map-empty`, 숨은 범례
 * `feature-map-marker-style[data-kind=cluster]` — 응답 묶음마다 하나), apps/web/components/map/ServerClusterBubble.tsx
 * (`ServerClusterBubbleLayer`, aria-label "N곳 묶음 — 눌러 확대"), @kor-travel/ui/map-markers(`clusterFlyZoom`).
 *
 * Read-only: 지도 이동·칩·거품 누르기만 한다.
 */
import { expect, test, type Page, type Response } from '@playwright/test';
import { renderedMap, waitForCamera } from '../../helpers/mapCamera';
import { loginAsUser, shot } from '../../helpers/live';
import {
  desktopOnly,
  explore,
  gotoExplore,
  isInBoundsResponse,
  readInBounds,
} from '../../helpers/search';
import {
  clickableServerBubble,
  expectServerBubblesMatch,
  expectedZoomAnnouncement,
  serverClusterBubbles,
} from '../../helpers/serverClusters';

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

const frame = (page: Page) => page.getByTestId('feature-map-frame');
const sum = (xs: { count: number }[]) => xs.reduce((acc, x) => acc + x.count, 0);

/** 지도를 VIEW로 옮기고, 그 화면의 조회 응답(`match`)을 돌려준다. */
async function jumpToView(page: Page, match: (r: Response) => boolean): Promise<Response> {
  const map = await renderedMap(page);
  const res = page.waitForResponse((r) => match(r) && zoomOf(r) <= 9, { timeout: 45_000 });
  await map.evaluate((m, view) => m.jumpTo(view), VIEW);
  await waitForCamera(map);
  return res;
}

/** 숨은 범례(live 검사용)는 합치기 전 응답 묶음을 하나씩 나열한다. */
async function expectLegendClusters(page: Page, n: number) {
  await expect(
    page.locator('[data-testid="feature-map-marker-style"][data-kind="cluster"]'),
  ).toHaveCount(n);
}

test.describe('NEAR explore map — server cluster bubbles (merged by count sum, not mixed with places)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test("NEAR-049 줄인 탐색 지도(z8) '전체' → 거품 라벨 합이 화면 안팎 응답 묶음 장소 수 합 범위 안", async ({
    page,
  }, ti) => {
    await gotoExplore(page);
    const res = await jumpToView(page, allKinds);
    expect(res.status(), "'전체' in-bounds HTTP").toBe(200);
    const zoom = zoomOf(res);
    const body = await readInBounds(res);
    expect(
      body.clusters,
      '수도권~충청 z8 전체는 서버 묶음으로 온다 — 0이면 Map 묶음 계약·데이터 문제',
    ).toBeGreaterThan(0);

    const drawn = await expectServerBubblesMatch(frame(page), body.clusterPoints, "'전체'");
    ti.annotations.push({
      type: 'explore-all-zoomed-out',
      description: `zoom=${zoom} bbox=${body.bbox} items=${body.items.length} clusters=${body.clusters} sum=${sum(body.clusterPoints)} labels=${drawn.drawnSum} range=${drawn.innerSum}..${drawn.outerSum} bubbles=${drawn.drawn}`,
    });
    await expectLegendClusters(page, body.clusters);
    await expect(explore.empty(page)).toHaveCount(0);
    await shot(page, 'NEAR-049', 'explore-all-clusters');
  });

  test("NEAR-050 줄인 탐색 지도(z8) '휴게소' 칩 → 거품 라벨 합이 장소 수 합 범위 안, 빈 문구 없음, 거품 → 더 큰 zoom 재조회", async ({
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

    const drawn = await expectServerBubblesMatch(frame(page), body.clusterPoints, "'휴게소'");
    ti.annotations.push({
      type: 'explore-rest-area-zoomed-out',
      description: `zoom=${zoom} bbox=${body.bbox} items=${body.items.length} clusters=${body.clusters} sum=${sum(body.clusterPoints)} labels=${drawn.drawnSum} range=${drawn.innerSum}..${drawn.outerSum} bubbles=${drawn.drawn}`,
    });
    await expectLegendClusters(page, body.clusters);
    await expect(explore.empty(page)).toHaveCount(0);
    await shot(page, 'NEAR-050', 'explore-rest-area-clusters');

    if (drawn.drawn > 0) {
      const bubble = await clickableServerBubble(frame(page), explore.canvas(page));
      const next = page.waitForResponse((r) => restAreaOnly(r) && zoomOf(r) > zoom, {
        timeout: 45_000,
      });
      await bubble.focus();
      await expect(bubble).toBeFocused();
      await bubble.press('Enter');
      // 누른 거품은 확대로 사라진다 — 포커스는 body가 아니라 지도 캔버스에 남는다(#860).
      await expect(explore.canvas(page)).toBeFocused();
      const nextRes = await next;
      expect(nextRes.status()).toBe(200);
      const after = await readInBounds(nextRes);
      // 새 상태를 화면 읽기 프로그램에 알린다(polite) — 수는 확대 뒤 응답에서 그리는 장소 수다(확대 전 화면의 수가 아니다).
      await expect(frame(page).getByTestId('map-zoom-announcement')).toHaveText(
        expectedZoomAnnouncement(after.items, after.clusterPoints),
        { timeout: 15_000 },
      );
      const nextZoom = zoomOf(nextRes);
      // 공용 확대 `clusterFlyZoom` = max(+3, 합침이 풀리는 줌), 상한 17 — 라이브러리 기본 확대가 아니다.
      expect(nextZoom - zoom, '거품을 누르면 적어도 세 단계 확대(clusterFlyZoom)').toBeGreaterThanOrEqual(3);
      expect(nextZoom).toBeLessThanOrEqual(17);
      const afterDrawn = await expectServerBubblesMatch(
        frame(page),
        after.clusterPoints,
        "'휴게소' 확대 뒤",
      );
      // 확대 응답을 반영해 거품 층을 다시 그린 뒤에도 키보드 포커스를 유지한다.
      await expect(explore.canvas(page)).toBeFocused();
      ti.annotations.push({
        type: 'explore-rest-area-zoom-in',
        description: `zoom=${nextZoom} items=${after.items.length} clusters=${after.clusters} labels=${afterDrawn.drawnSum} range=${afterDrawn.innerSum}..${afterDrawn.outerSum} bubbles=${afterDrawn.drawn}`,
      });
      if (after.items.length + after.clusters > 0) await expect(explore.empty(page)).toHaveCount(0);
      await shot(page, 'NEAR-050', 'explore-rest-area-zoom-in');
    }
  });

  test("NEAR-051 탐색 지도 '지도 표식 건너뛰기' — 포커스를 받으면 보이고, 누르면 표식을 건너뛴 도착점으로 간다", async ({
    page,
  }) => {
    desktopOnly();
    await gotoExplore(page);
    await jumpToView(page, allKinds);
    // 건너뛸 표식이 있는 화면이다(z8 전체 = 서버 묶음 거품).
    await expect(serverClusterBubbles(frame(page)).first()).toBeAttached({ timeout: 15_000 });

    const link = frame(page).getByRole('link', { name: '지도 표식 건너뛰기' });
    await link.focus();
    await expect(link).toBeFocused();
    // 평소 숨김(sr-only) — 포커스를 받으면 화면에 보인다(크기가 1px이 아니다).
    const box = await link.boundingBox();
    expect(box?.width ?? 0, '포커스 받은 건너뛰기 링크가 보인다').toBeGreaterThan(40);
    await shot(page, 'NEAR-051', 'skip-link-focused');

    await page.keyboard.press('Enter');
    const target = frame(page).locator('[data-slot="map-marker-skip-target"]');
    await expect(target).toBeFocused();
    // 다음 Tab은 지도 표식(마커 버튼)이 아니다.
    await page.keyboard.press('Tab');
    const inMarker = await page.evaluate(
      () => document.activeElement?.closest('.maplibregl-marker') != null,
    );
    expect(inMarker, '건너뛴 뒤의 Tab은 지도 표식으로 돌아가지 않는다').toBe(false);
  });
});
