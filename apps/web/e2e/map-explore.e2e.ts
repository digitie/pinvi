import { expect, test } from './fixtures';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

// 탐색 지도(`/map`) — VWorld 키 유무와 무관하게 셸 + 컨트롤이 렌더된다.
test('탐색 지도가 검색·내 위치 컨트롤과 함께 렌더링된다', async ({ page }) => {
  // 키가 있으면 onLoad 에서 in-bounds 를 부르므로 mock(없으면 호출 안 됨 — 둘 다 허용).
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          items: [],
          clusters: [],
          cluster_unit: 'individual',
          zoom: 12,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
        },
      }),
    });
  });

  await page.goto('/map');

  await expect(page.getByRole('heading', { name: '탐색 지도' })).toBeVisible();
  await expect(page.getByTestId('map-search')).toBeVisible();
  await expect(page.getByTestId('map-my-location')).toBeVisible();
  await expect(page.getByTestId('feature-map')).toBeVisible();

  // VWorld 키 미설정 시 fallback, 설정 시 canvas — 둘 중 하나는 보여야 한다.
  const fallback = page.getByTestId('vworld-map-fallback');
  const canvas = page.locator('.maplibregl-canvas').first();
  await expect(fallback.or(canvas)).toBeVisible();
});

// 2026-11-02 prod e2e — 데스크톱 탐색 지도가 테두리 상자를 다 채우지 못하고 360px(min-h)에서 멈춰
// 아래 절반 이상이 비었다. 지도(또는 키가 없을 때의 fallback)는 지도 상자 높이를 채워야 한다.
test('탐색 지도는 데스크톱에서 지도 상자 높이를 채운다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          items: [],
          clusters: [],
          cluster_unit: 'individual',
          zoom: 12,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
        },
      }),
    });
  });

  await page.goto('/map');

  // 테두리 지도 상자 = `feature-map`의 첫 자식(검색·지도 영역).
  const frame = page.getByTestId('feature-map').locator(':scope > div').first();
  const surface = page
    .getByTestId('vworld-map-fallback')
    .or(page.getByTestId('vworld-map-container'))
    .first();
  await expect(surface).toBeVisible();
  const frameBox = await frame.boundingBox();
  const surfaceBox = await surface.boundingBox();
  expect(frameBox).not.toBeNull();
  expect(surfaceBox).not.toBeNull();
  expect(frameBox!.height).toBeGreaterThan(450);
  expect(Math.abs(surfaceBox!.height - frameBox!.height)).toBeLessThanOrEqual(4);
});

/* ───────────── 전체 화면 지도 + 여행 지도와 같은 장소 마커 (소유자 요청 2026-11-17) ───────────── */

const BBOX = { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 };
// 기본 중심(서울시청, `DEFAULT_MAP_CENTER`)에 둔 장소 — 진입하자마자 화면 가운데에 그려진다.
const CENTER_FEATURE = {
  feature_id: 'e2e-explore-feature-1',
  kind: 'place',
  name: '서울도서관',
  coord: { lon: 126.978, lat: 37.5665 },
  category: '미술관/박물관',
  category_label: '미술관/박물관',
  marker_color: 'P-09',
  marker_icon: 'museum',
};

type Box = { x: number; y: number; width: number; height: number };
const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** 탐색 지도가 부르는 API를 모두 mock한다(mock 없는 요청은 network fence 위반이다). */
async function mockExploreRoutes(
  page: import('@playwright/test').Page,
  items: (typeof CENTER_FEATURE)[] = [],
) {
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: { items, clusters: [], cluster_unit: 'individual', zoom: 14, bbox: BBOX },
      }),
    });
  });
  await page.route(/.*\/weather\/markers-in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { items: [], zoom: 14, bbox: BBOX } }),
    });
  });
  // 지도 레이어 패널은 교통 레이어(주유소·교통 돌발)만 담는다 — 기능을 켜야 패널이 그려진다. 레이어
  // 조회는 이 검사의 관심 밖이라 일시 오류로 답한다(레이어별 강등).
  await page.route(/.*\/transport\/status$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          enabled: true,
          layers: [
            { layer: 'fuel_station', available: true, reason: null, freshness: null },
            { layer: 'highway_incident', available: true, reason: null, freshness: null },
          ],
        },
      }),
    });
  });
  await page.route(/.*\/transport\/markers-in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'upstream_unavailable', message: '잠시 후 다시' } }),
    });
  });
  // 선택 popup의 상세·날씨 — 이 검사는 popup 자리만 보므로 일시 오류로 답한다(popup은 제목으로 degrade).
  await page.route(
    /.*\/features\/[^/?]+\/(detail-card|weather)(\?.*)?$/,
    async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'upstream_unavailable', message: '잠시 후 다시' } }),
      });
    },
  );
}

test('탐색 지도는 데스크톱에서 상단 바 아래 창 전체를 지도로 쓴다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockExploreRoutes(page);
  await page.goto('/map');

  const map = page.getByTestId('feature-map');
  await expect(map).toBeVisible();
  const header = (await page.getByRole('banner').boundingBox())!;
  const box = (await map.boundingBox())!;
  // 좌우·아래 여백 없음, 위는 얇은 상단 바(≤ 56px) 바로 아래.
  expect(header.height).toBeLessThanOrEqual(56);
  expect(box.x).toBe(0);
  expect(Math.round(box.width)).toBe(1440);
  expect(Math.abs(box.y - (header.y + header.height))).toBeLessThanOrEqual(1);
  expect(Math.abs(box.y + box.height - 900)).toBeLessThanOrEqual(1);
  // 페이지 자체는 스크롤되지 않는다.
  const scroll = await page.evaluate(() => ({
    h: document.scrollingElement!.scrollHeight,
    w: document.scrollingElement!.scrollWidth,
  }));
  expect(scroll.h).toBeLessThanOrEqual(900);
  expect(scroll.w).toBeLessThanOrEqual(1440);
  // 데스크톱에서는 칩 5개가 한 줄에 다 보인다(가로 스크롤 없음).
  await expect(page.getByTestId('transport-layer-toggle-highway_incident')).toBeAttached();
  const chipScroll = await page
    .getByTestId('map-filter-chips')
    .evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(chipScroll).toBeLessThanOrEqual(0);
  // 제목은 화면에서 숨기고 읽기 도구용으로 남긴다(h1 1개).
  await expect(page.getByRole('heading', { level: 1, name: '탐색 지도' })).toHaveCount(1);
});

test('탐색 지도는 390px 모바일에서 하단 탭바 위까지 지도로 쓰고 가로 스크롤이 없다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockExploreRoutes(page);
  await page.goto('/map');

  const map = page.getByTestId('feature-map');
  await expect(map).toBeVisible();
  const tabbar = (await page.getByRole('navigation', { name: '주요 메뉴' }).boundingBox())!;
  const box = (await map.boundingBox())!;
  // 모바일은 상단 바도 숨긴다 — 지도가 맨 위부터 탭바 위까지.
  await expect(page.getByRole('banner')).toBeHidden();
  expect(box.x).toBe(0);
  expect(box.y).toBe(0);
  expect(Math.round(box.width)).toBe(390);
  expect(Math.abs(box.y + box.height - tabbar.y)).toBeLessThanOrEqual(2);
  const scrollWidth = await page.evaluate(() => document.scrollingElement!.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(390);

  // 오버레이끼리 겹치지 않는다 — 위쪽 스택(둥근 검색창·분류 칩 줄)과 오른쪽 아래 내 위치 버튼, 그리고 둘 다
  // 지도 안(2026-11-29 검색창·칩 UX). 교통 칩은 /transport/status 응답 뒤에 붙으므로 그 뒤에 잰다.
  const lastChip = page.getByTestId('transport-layer-toggle-highway_incident');
  await expect(lastChip).toBeAttached();
  const stack = (await page.getByTestId('feature-map-overlay-stack').boundingBox())!;
  const search = (await page.getByRole('search', { name: '지도 검색' }).boundingBox())!;
  const chipsRow = page.getByTestId('map-filter-chips');
  const chips = (await chipsRow.boundingBox())!;
  const myLocation = (await page.getByTestId('map-my-location').boundingBox())!;
  expect(intersects(stack, myLocation)).toBe(false);
  // 모바일은 검색창·칩 줄이 화면 폭을 다 쓴다(확대/축소 버튼은 칩 줄 아래로 내려간다 — canvas 검사).
  expect(stack.x + stack.width).toBeLessThanOrEqual(390);
  // 검색창은 엄지가 닿는 큰 둥근 입력(≥ 48px), 칩 줄은 그 바로 아래에서 화면 오른쪽 끝까지 닿는다.
  expect(search.height).toBeGreaterThanOrEqual(48);
  expect(chips.y).toBeGreaterThanOrEqual(search.y + search.height);
  expect(Math.round(chips.x)).toBe(0);
  expect(Math.round(chips.x + chips.width)).toBe(390);
  // 잘린 오른쪽 끝은 흐려진다(스크롤 단서).
  await expect(chipsRow).toHaveAttribute('data-scroll-end', 'true');
  expect(myLocation.y + myLocation.height).toBeLessThanOrEqual(tabbar.y);

  // 390px에서 칩 줄은 가로로 스크롤된다 — 페이지는 그대로이고, Tab으로 닿은 마지막 칩이 보이게 스크롤된다.
  const scroll = await chipsRow.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  expect(scroll.sw).toBeGreaterThan(scroll.cw);
  await page.getByTestId('map-kind-chip-place').focus();
  // 장소 → 축제·행사 → 공지 → 휴게소 유가 → 주유소 → 교통 돌발.
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('Tab');
  await expect(lastChip).toBeFocused();
  await expect(lastChip).toBeInViewport();
  expect(await chipsRow.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(
    390,
  );
  // 칩 아이콘은 지도 마커와 같은 팔레트 색이다(2026-11-30 B안) — 토큰 클래스가 실제 CSS로 생성됐는지 본다.
  // 축제·행사 = KIND_MARKER.event P-11 #D81B60, 교통 돌발 = Map 돌발 마커 P-13 #757575.
  await expect(page.getByTestId('map-kind-chip-event').getByTestId('map-chip-icon')).toHaveCSS(
    'color',
    'rgb(216, 27, 96)',
  );
  await expect(lastChip.getByTestId('map-chip-icon')).toHaveCSS('color', 'rgb(117, 117, 117)');
  // 칩은 터치 타깃 44px 이상이다.
  const chipBox = (await lastChip.boundingBox())!;
  expect(chipBox.height).toBeGreaterThanOrEqual(44);
});

test('탐색 지도 장소 마커는 여행 지도와 같은 원형 + 상자 없는 이름 라벨이다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockExploreRoutes(page, [CENTER_FEATURE]);
  await page.goto('/map');
  const legend = page.locator(
    `[data-testid="feature-map-marker-style"][data-feature-id="${CENTER_FEATURE.feature_id}"]`,
  );

  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await expect(legend).toHaveAttribute('data-marker-size', '22');
  await expect(legend).toHaveAttribute('data-marker-label', 'true');
  await expect(legend).toHaveAttribute('data-marker-icon', 'museum');
  const marker = page.locator('.maplibregl-marker.explore-map-marker').first();
  await expect(marker).toBeVisible({ timeout: 20_000 });
  // 마커 루트 계약(live e2e `featureMarkerButtons`)은 그대로다.
  await expect(marker).toHaveAttribute('role', 'button');
  await expect(marker).toHaveAttribute('aria-label', CENTER_FEATURE.name);
  await expect(marker).toHaveAttribute(
    'data-interaction-id',
    `feature:${CENTER_FEATURE.feature_id}`,
  );
  const dot = marker.getByTestId('circle-place-marker-dot');
  const dotBox = (await dot.boundingBox())!;
  expect(Math.round(dotBox.width)).toBe(22);
  expect(Math.round(dotBox.height)).toBe(22);
  expect(await dot.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe('0px');
  const label = marker.getByTestId('circle-place-marker-label');
  await expect(label).toContainText(CENTER_FEATURE.name);
  const labelStyle = await label.evaluate((el) => {
    const style = getComputedStyle(el);
    return { bg: style.backgroundColor, shadow: style.boxShadow, border: style.borderTopWidth };
  });
  expect(labelStyle).toEqual({ bg: 'rgba(0, 0, 0, 0)', shadow: 'none', border: '0px' });
  // 원과 라벨 위치는 한 프레임에서 같이 잰다(따로 재면 그 사이 카메라가 움직일 수 있다).
  const gap = await marker.evaluate((el) => {
    const d = el.querySelector('[data-testid="circle-place-marker-dot"]')!.getBoundingClientRect();
    const l = el
      .querySelector('[data-testid="circle-place-marker-label"]')!
      .getBoundingClientRect();
    return l.left - d.right;
  });
  expect(gap).toBeGreaterThan(-1);
  // 장소별 날씨는 받지 않으므로 날씨 아이콘은 없다.
  await expect(marker.getByTestId('place-weather-glyph')).toHaveCount(0);
  // 라벨을 눌러도 장소가 선택되고 데스크톱 popup이 뜬다.
  await label.click();
  await expect(legend).toHaveAttribute('data-marker-selected', 'true');
  await expect(page.getByTestId('feature-map-popup')).toBeVisible();
});

test('탐색 지도 선택 popup은 왼쪽 위 분류 칩 줄을 덮지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockExploreRoutes(page, [CENTER_FEATURE]);
  await page.goto('/map');

  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  const marker = page.locator('.maplibregl-marker.explore-map-marker').first();
  await expect(marker).toBeVisible({ timeout: 20_000 });
  // 칩 줄은 내용 폭만큼만 차지한다 — 2026-11-29 전 레이어 패널 자리.
  const layers = page.getByTestId('map-filter-chips');
  const layersBox = (await layers.boundingBox())!;
  const dot = marker.getByTestId('circle-place-marker-dot');

  // 장소를 레이어 패널 바로 아래로 옮긴다 — 그 위로 자라는 popup은 패널을 덮게 된다.
  const dotBox = (await dot.boundingBox())!;
  const target = { x: layersBox.x + 120, y: layersBox.y + layersBox.height + 24 };
  await page.evaluate(
    ({ dx, dy }) => {
      const element = document.querySelector('.maplibregl-map');
      type Fiber = {
        memoizedProps?: {
          value?: {
            getSnapshot?: () => { map?: { panBy: (o: [number, number], a: object) => void } };
          };
        };
        return?: Fiber;
      };
      const record = element as unknown as Record<string, unknown>;
      const key = Object.keys(record).find((name) => name.startsWith('__reactFiber'));
      let fiber = key ? (record[key] as Fiber | undefined) : undefined;
      while (fiber) {
        const map = fiber.memoizedProps?.value?.getSnapshot?.()?.map;
        if (map) {
          map.panBy([dx, dy], { animate: false });
          return;
        }
        fiber = fiber.return;
      }
      throw new Error('map instance not found');
    },
    {
      dx: dotBox.x + dotBox.width / 2 - target.x,
      dy: dotBox.y + dotBox.height / 2 - target.y,
    },
  );
  await expect
    .poll(async () => {
      const b = (await dot.boundingBox())!;
      return Math.round(b.y + b.height / 2 - target.y);
    })
    .toBe(0);

  await dot.click();
  const popup = page.locator('.maplibregl-popup');
  await expect(popup).toBeVisible();
  // popup이 패널과 겹치지 않을 때까지 지도가 비켜 선다(구글 지도 InfoWindow autoPan과 같은 동작).
  await expect
    .poll(async () => intersects((await popup.boundingBox())!, (await layers.boundingBox())!), {
      timeout: 5_000,
    })
    .toBe(false);
  // 칩이 맨 위 요소다 — 무엇에도 가리지 않고 눌린다(force 없이).
  const toggle = page.getByTestId('transport-layer-toggle-fuel_station');
  const covered = await toggle.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(top && el.contains(top));
  });
  expect(covered).toBe(false);
  const before = await toggle.getAttribute('aria-pressed');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
  // popup은 그대로 열려 있다(지도만 옮겼다).
  await expect(page.getByTestId('feature-map-popup')).toBeVisible();
  // 칩으로 그 장소(kind=place)가 걸러지면 열린 popup도 닫힌다 — 지도에 없는 장소의 말풍선이 남지 않게.
  await page.getByTestId('map-kind-chip-event').click();
  await expect(page.getByTestId('feature-map-popup')).toHaveCount(0);
});

// 소유자 요청 2026-11-29 "상부 검색창과 분류 선택 ux" — 분류 칩은 in-bounds `kinds`를 바꿔 다시 불러온다(서버
// 묶음까지 같은 기준). 여러 개 고를 수 있고 다 끄면 전체다. 마커는 지도 canvas가 있어야 불러오므로 canvas 환경.
test('탐색 지도 분류 칩은 고른 kind만 in-bounds로 다시 불러와 마커를 거른다', async ({ page }) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await page.setViewportSize({ width: 390, height: 844 });
  await mockExploreRoutes(page);
  const EVENT_FEATURE = {
    ...CENTER_FEATURE,
    feature_id: 'e2e-explore-event-1',
    kind: 'event',
    name: '서울 빛초롱 축제',
    coord: { lon: 126.981, lat: 37.569 },
    category: '축제',
    category_label: '축제',
    marker_color: 'P-11',
    marker_icon: 'star',
  };
  const requested: string[][] = [];
  // 나중에 건 route가 먼저 맞는다 — mockExploreRoutes의 in-bounds를 이 검사의 것으로 덮는다.
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const kinds = new URL(request.url()).searchParams.getAll('kinds');
    requested.push(kinds);
    const items = [CENTER_FEATURE, EVENT_FEATURE].filter(
      (item) => kinds.length === 0 || kinds.includes(item.kind),
    );
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: { items, clusters: [], cluster_unit: 'individual', zoom: 14, bbox: BBOX },
      }),
    });
  });
  await page.goto('/map');

  const legend = (id: string) =>
    page.locator(`[data-testid="feature-map-marker-style"][data-feature-id="${id}"]`);
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1, { timeout: 20_000 });
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);
  expect(requested.at(-1)).toEqual([]);

  // 축제·행사만 — 장소 마커가 빠진다.
  const placeChip = page.getByTestId('map-kind-chip-place');
  const eventChip = page.getByTestId('map-kind-chip-event');
  await eventChip.click();
  await expect(eventChip).toHaveAttribute('aria-pressed', 'true');
  // 눌린 칩은 ink 채움, 마커 색 아이콘은 흰 원 위에 그대로 남는다(대비 유지).
  await expect(eventChip.getByTestId('map-chip-icon')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  await expect(eventChip.getByTestId('map-chip-icon')).toHaveCSS('color', 'rgb(216, 27, 96)');
  await expect.poll(() => requested.at(-1)).toEqual(['event']);
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(0);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);

  // 키보드로도 켠다(Space). 여러 개를 고르면 함께 조회하고, 순서는 칩 순서로 고정된다.
  await placeChip.focus();
  await page.keyboard.press('Space');
  await expect(placeChip).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => requested.at(-1)).toEqual(['place', 'event']);
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);

  // 고른 분류에 결과가 없으면 그 사실과 회복 행동을 알린다.
  await placeChip.click();
  await eventChip.click();
  const noticeChip = page.getByTestId('map-kind-chip-notice');
  await noticeChip.click();
  await expect.poll(() => requested.at(-1)).toEqual(['notice']);
  await expect(page.getByTestId('feature-map-empty')).toContainText(
    '고른 분류(공지)의 장소가 없습니다',
  );

  await expect(page.getByTestId('feature-map-empty')).toContainText('(공지)');
  await expect(page.getByTestId('map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');

  // 다 끄면 전체로 돌아온다(같은 화면은 캐시로 바로 그린다). '전체' 칩이 눌린다.
  const allChip = page.getByTestId('map-kind-chip-all');
  await noticeChip.click();
  for (const chip of [placeChip, eventChip, noticeChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(allChip).toHaveAttribute('aria-pressed', 'true');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);
  await expect(page.getByTestId('feature-map-empty')).toHaveCount(0);

  // 칩 목록 = 서버 기본 kind라 **전부 고름 = 미선택**: 네 칩을 다 켜면 '전체'로 접히고 kinds 없는 같은 조회다.
  const requestsBefore = requested.length;
  const priceChip = page.getByTestId('map-kind-chip-price');
  for (const chip of [placeChip, eventChip, noticeChip]) await chip.click();
  await expect.poll(() => requested.at(-1)).toEqual(['place', 'event', 'notice']);
  await priceChip.click();
  for (const chip of [placeChip, eventChip, noticeChip, priceChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(allChip).toHaveAttribute('aria-pressed', 'true');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);
  // kinds 없는 결과는 캐시에 있어 새 요청이 없고, 있었다면 kinds가 빈 요청이다.
  expect(requested.slice(requestsBefore).every((k) => k.length < 4)).toBe(true);

  // '전체'를 누르면 고른 분류를 한 번에 푼다.
  await eventChip.click();
  await expect(allChip).toHaveAttribute('aria-pressed', 'false');
  await allChip.click();
  await expect(allChip).toHaveAttribute('aria-pressed', 'true');
  await expect(eventChip).toHaveAttribute('aria-pressed', 'false');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);
});

// 적대 리뷰(2026-11-30) 차단 — 390px에서 칩 줄이 확대/축소 버튼 자리에서 잘려 주유소 칩 가운데가 지도 빈 곳에
// 놓였다(live CORE-049·050 모바일). 칩 줄은 화면 끝까지, 확대/축소 버튼은 칩 줄 아래로 내린다. 모든 칩이 (보이게
// 스크롤한 뒤) 가운데에서 맨 위 요소이고, 버튼끼리·내 위치 버튼과 겹치지 않는다.
test('탐색 지도 390px 칩 줄은 화면 끝까지 닿고 확대/축소 버튼은 칩 줄 아래로 내려간다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await page.setViewportSize({ width: 390, height: 844 });
  await mockExploreRoutes(page, [CENTER_FEATURE]);
  await page.goto('/map');
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  const chipsRow = page.getByTestId('map-filter-chips');
  await expect(page.getByTestId('transport-layer-toggle-highway_incident')).toBeAttached();

  const zoom = page.locator('.maplibregl-ctrl-top-right');
  await expect(zoom).toHaveAttribute('data-map-overlay', '');
  const zoomBox = (await zoom.locator('.maplibregl-ctrl-group').first().boundingBox())!;
  const chipsBox = (await chipsRow.boundingBox())!;
  const searchBox = (await page.getByRole('search', { name: '지도 검색' }).boundingBox())!;
  const myLocation = (await page.getByTestId('map-my-location').boundingBox())!;
  expect(zoomBox.y).toBeGreaterThanOrEqual(chipsBox.y + chipsBox.height);
  expect(intersects(zoomBox, searchBox)).toBe(false);
  expect(intersects(zoomBox, myLocation)).toBe(false);
  expect(Math.round(chipsBox.x + chipsBox.width)).toBe(390);

  // 모든 칩: 보이게 스크롤한 뒤 가운데 점의 맨 위 요소가 그 칩이다(force 없이 눌린다).
  const chips = chipsRow.getByRole('button');
  const count = await chips.count();
  expect(count).toBe(7);
  for (let i = 0; i < count; i += 1) {
    const chip = chips.nth(i);
    await chip.scrollIntoViewIfNeeded();
    const topmost = await chip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!top && el.contains(top);
    });
    expect(topmost, `${await chip.textContent()} 칩이 맨 위 요소`).toBe(true);
  }
  // 주유소 칩을 force 없이 눌러 켠다(CORE-049·050과 같은 조건).
  const fuel = page.getByTestId('transport-layer-toggle-fuel_station');
  await fuel.click();
  await expect(fuel).toHaveAttribute('aria-pressed', 'true');
  // 상태 카드는 확대/축소 버튼 열을 비운다.
  const card = (await page.getByTestId('map-layer-status').boundingBox())!;
  expect(intersects(card, zoomBox)).toBe(false);

  // 눌린 칩이 화면 밖으로 밀리면 그쪽 끝에 단서 점이 찍힌다.
  await chipsRow.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(page.getByTestId('map-filter-chips-hidden-pressed-end')).toBeVisible();
  await expect(chipsRow).toHaveAttribute('data-scroll-start', 'false');
  await chipsRow.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(page.getByTestId('map-filter-chips-hidden-pressed-end')).toHaveCount(0);
  await expect(chipsRow).toHaveAttribute('data-scroll-start', 'true');
});
