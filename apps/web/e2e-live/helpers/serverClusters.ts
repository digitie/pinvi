/**
 * 서버 묶음 거품(`ServerClusterBubbleLayer`, 탐색 지도·여행 지도 공용) live 검사 helper — NEAR-048·049·050.
 *
 * 거품 층은 화면에서 겹치는 서버 묶음끼리 합치고(합친 거품 = 장소 수 합) 화면 밖 묶음은 그리지 않는다. 그래서 "거품 수 = 응답
 * 묶음 수"는 성립하지 않는다. 대신 **그린 거품 라벨 'N곳'의 합 = 지금 화면 안에 자리가 있는 응답 묶음의 `feature_count` 합**이다
 * (합쳐도 장소 수는 보존된다). 거품 수는 1 이상, 화면 안 응답 묶음 수 이하다.
 *
 * UI reference: apps/web/components/map/ServerClusterBubble.tsx(aria-label "N곳 묶음 — 눌러 확대", 늘 보이는 라벨 "N곳").
 */
import { expect, type Locator } from '@playwright/test';
import type { InBoundsClusterPoint } from './search';
import { renderedMap } from './mapCamera';

/** `scope` 안의 서버 묶음 거품. 교통 마커의 클라이언트 묶음("N개 위치 묶음 펼치기")은 이름이 달라 고르지 않는다. */
export const serverClusterBubbles = (scope: Locator) =>
  scope.getByRole('button', { name: /곳 묶음 — 눌러 확대$/ });

/** 거품 라벨 'N곳'의 N 합과 거품 수. */
async function drawnBubbles(scope: Locator): Promise<{ n: number; sum: number }> {
  const texts = await serverClusterBubbles(scope).allTextContents();
  const sum = texts.reduce((acc, t) => acc + Number(/(\d+)곳/.exec(t)?.[1] ?? Number.NaN), 0);
  return { n: texts.length, sum };
}

/** 지금 지도 화면 안에 자리가 있는 응답 묶음 — 거품 층이 그리는 대상. */
async function clustersOnScreen(scope: Locator, clusters: InBoundsClusterPoint[]) {
  const map = await renderedMap(scope.page());
  const [w, s, e, n] = await map.evaluate((m) => {
    const b = m.getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  });
  return clusters.filter((c) => c.lon >= w && c.lon <= e && c.lat >= s && c.lat <= n);
}

/**
 * 그린 거품이 응답 묶음과 맞는다 — 라벨 합 = 화면 안 응답 묶음 장소 수 합, 거품 수는 1 이상·화면 안 묶음 수 이하.
 * 거품 수와 라벨을 한 번에 읽어 함께 기다린다(그리는 도중의 반쪽 상태로 판정하지 않는다).
 */
export async function expectServerBubblesMatch(
  scope: Locator,
  clusters: InBoundsClusterPoint[],
  what: string,
): Promise<{ onScreen: number; expectedSum: number; drawn: number }> {
  const inside = await clustersOnScreen(scope, clusters);
  const expectedSum = inside.reduce((acc, c) => acc + c.count, 0);
  const maxBubbles = inside.length;
  await expect
    .poll(
      async () => {
        const { n, sum } = await drawnBubbles(scope);
        return { sum, countOk: maxBubbles === 0 ? n === 0 : n >= 1 && n <= maxBubbles };
      },
      {
        message: `${what}: 거품 라벨 N곳 합 = 화면 안 응답 묶음 feature_count 합(${expectedSum}), 거품 수 1..${maxBubbles}`,
        timeout: 15_000,
      },
    )
    .toEqual({ sum: expectedSum, countOk: true });
  const { n } = await drawnBubbles(scope);
  return { onScreen: inside.length, expectedSum, drawn: n };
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
