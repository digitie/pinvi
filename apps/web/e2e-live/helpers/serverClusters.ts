/**
 * 서버 묶음 거품(`ServerClusterBubbleLayer`, 탐색 지도·여행 지도 공용) live 검사 helper — NEAR-048·049·050.
 *
 * 거품 층은 화면에서 겹치는 서버 묶음끼리 합치고(합친 거품 = 장소 수 합) 화면 밖 거품은 그리지 않는다. 그래서 "거품 수 = 응답
 * 묶음 수"는 성립하지 않는다. 합쳐도 장소 수는 보존되지만, supercluster는 합친 거품을 **가중 중심**이 화면 안일 때만 그린다 — 그
 * 잎은 중심에서 반경의 두 배(≈88px)까지 떨어질 수 있어 화면 가장자리에서는 정확한 합 비교가 깨진다. 그래서 범위로 본다:
 * 화면을 2×반경 px 줄인 안쪽 묶음 합 ≤ 그린 거품 라벨 'N곳' 합 ≤ 화면을 2×반경 px 늘린 바깥쪽 묶음 합. 정확한 합은 단위 시험
 * (`ServerClusterBubbleLayer.test.tsx`)이 본다.
 *
 * UI reference: apps/web/components/map/ServerClusterBubble.tsx(aria-label "N곳 묶음 — 눌러 확대", 늘 보이는 라벨 "N곳").
 */
import { expect, type Locator } from '@playwright/test';
import type { InBoundsClusterPoint } from './search';
import { renderedMap } from './mapCamera';

/**
 * `scope` 안의 서버 묶음 거품(`pinvi-server-cluster-bubble`). 장소·날씨·일정 핀의 클라이언트 묶음 거품은 같은 모양·이름
 * ("N곳 묶음 — 눌러 확대")이라 클래스로 가른다(#860).
 */
export const serverClusterBubbles = (scope: Locator) =>
  scope.locator('.pinvi-server-cluster-bubble[role="button"]');

/**
 * 거품 개수 합과 거품 수. 개수는 화면 읽기 이름 "N곳 묶음 — 눌러 확대"의 정확한 N이다 — 원 안 글자는 1만 이상이면 줄인다
 * ("1.2만곳", #860).
 */
async function drawnBubbles(scope: Locator): Promise<{ n: number; sum: number }> {
  const names = await serverClusterBubbles(scope).evaluateAll((els) =>
    els.map((el) => el.getAttribute('aria-label') ?? ''),
  );
  const sum = names.reduce((acc, t) => acc + Number(/^(\d+)곳 묶음/.exec(t)?.[1] ?? Number.NaN), 0);
  return { n: names.length, sum };
}

/** 원 안에 늘 보이는 개수 글자("79곳"·"9999곳"·"1.2만곳"·"23만곳"). */
export const BUBBLE_TEXT_RE = /^\d+(\.\d)?만?곳$/;

/** 실제로 보이는 표식만 독립적으로 세어 확대 뒤 안내와 비교한다. */
export async function expectZoomAnnouncement(scope: Locator) {
  const region = scope.getByTestId('map-zoom-announcement').getByRole('status');
  await expect.poll(async () => {
    const counts = await scope.evaluate((root) => {
      const view = root.querySelector('.maplibregl-canvas')!.getBoundingClientRect();
      let points = 0;
      let clusters = 0;
      for (const el of root.querySelectorAll('.maplibregl-marker[role="button"]')) {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.right <= view.left || rect.left >= view.right ||
            rect.bottom <= view.top || rect.top >= view.bottom ||
            !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        if (el.matches('.pinvi-server-cluster-bubble, [data-is-cluster="true"]')) clusters++;
        else points++;
      }
      return { points, clusters };
    });
    const items = [counts.points && '지점 ' + counts.points + '개', counts.clusters && '묶음 ' + counts.clusters + '개'];
    const expected = items.some(Boolean)
      ? '확대했습니다. ' + items.filter(Boolean).join('와 ') + '가 보입니다.'
      : '확대했습니다. 보이는 지점과 묶음이 없습니다.';
    return (await region.textContent()) === expected;
  }, { timeout: 15_000 }).toBe(true);
}

/** 합치기 반경(`SERVER_CLUSTER_MERGE_RADIUS`, apps/web/lib/exploreMapPoints.ts). 합친 거품의 잎은 중심에서 그 두 배까지 떨어진다. */
const MERGE_RADIUS_PX = 44;
const EDGE_PX = 2 * MERGE_RADIUS_PX;

type Box = [west: number, south: number, east: number, north: number];
const inBox = (c: InBoundsClusterPoint, [w, s, e, n]: Box) =>
  c.lon >= w && c.lon <= e && c.lat >= s && c.lat <= n;

/** 지금 지도 화면을 `insetPx`만큼 줄인(음수면 늘린) 경위도 상자 — `map.unproject`. 줄여서 비면 null. */
async function screenBox(scope: Locator, insetPx: number): Promise<Box | null> {
  const map = await renderedMap(scope.page());
  return map.evaluate((m, inset) => {
    const el = m.getContainer();
    const width = el.clientWidth;
    const height = el.clientHeight;
    if (width - 2 * inset <= 0 || height - 2 * inset <= 0) return null;
    const nw = m.unproject([inset, inset]);
    const se = m.unproject([width - inset, height - inset]);
    return [nw.lng, se.lat, se.lng, nw.lat] as Box;
  }, insetPx);
}

/**
 * 그린 거품이 응답 묶음과 맞는다 — 안쪽(화면 − 2×반경 px) 묶음 장소 수 합 ≤ 거품 라벨 N곳 합 ≤ 바깥쪽(화면 + 2×반경 px) 합,
 * 거품 수는 바깥쪽 묶음 수 이하이고 안쪽에 묶음이 있으면 1 이상. 거품 수와 라벨을 한 번에 읽어 함께 기다린다(그리는 도중의
 * 반쪽 상태로 판정하지 않는다).
 */
export async function expectServerBubblesMatch(
  scope: Locator,
  clusters: InBoundsClusterPoint[],
  what: string,
): Promise<{ innerSum: number; outerSum: number; drawnSum: number; drawn: number }> {
  const [inner, outer] = await Promise.all([screenBox(scope, EDGE_PX), screenBox(scope, -EDGE_PX)]);
  if (!outer) throw new Error('map container has no size');
  const innerHits = inner ? clusters.filter((c) => inBox(c, inner)) : [];
  const outerHits = clusters.filter((c) => inBox(c, outer));
  const innerSum = innerHits.reduce((acc, c) => acc + c.count, 0);
  const outerSum = outerHits.reduce((acc, c) => acc + c.count, 0);
  await expect
    .poll(
      async () => {
        const { n, sum } = await drawnBubbles(scope);
        return (
          sum >= innerSum &&
          sum <= outerSum &&
          n <= outerHits.length &&
          (innerHits.length === 0 || n >= 1)
        );
      },
      {
        message: `${what}: 안쪽 묶음 합(${innerSum}) ≤ 거품 라벨 N곳 합 ≤ 바깥쪽 묶음 합(${outerSum}), 거품 수 ≤ ${outerHits.length}`,
        timeout: 15_000,
      },
    )
    .toBe(true);
  const { n, sum } = await drawnBubbles(scope);
  return { innerSum, outerSum, drawnSum: sum, drawn: n };
}

/**
 * 누를 거품 — 화면 가운데에 가장 가깝고, 그 거품 가운데 점의 맨 위 요소가 그 거품인 것(검색창·칩 줄·다른 거품에 가려 클릭이
 * 가로채이지 않게). 없으면 실패.
 */
export async function clickableServerBubble(scope: Locator, canvas: Locator): Promise<Locator> {
  const box = await canvas.boundingBox();
  if (!box) throw new Error('map canvas has no bounding box');
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const bubbles = serverClusterBubbles(scope);
  const index = await bubbles.evaluateAll((els, c) => {
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return;
      const top = document.elementFromPoint(x, y);
      if (!top || !(el === top || el.contains(top))) return;
      const d = Math.hypot(x - c.x, y - c.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
      }
    });
    return best;
  }, center);
  expect(index, '가려지지 않은 서버 묶음 거품이 화면에 있다').toBeGreaterThanOrEqual(0);
  return bubbles.nth(index);
}
