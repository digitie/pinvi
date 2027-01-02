import { expect, test } from './fixtures';
import { mockTripUser } from './tripUser';
import { expectNoticeClear, cutBasemap, NOTICE_VIEWPORTS } from './basemap-notice';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

// 탐색 지도(`/map`) — VWorld 키 유무와 무관하게 셸 + 컨트롤이 렌더된다.
test('탐색 지도가 검색·내 위치 컨트롤과 함께 렌더링된다', async ({ page }) => {
  // 키가 있으면 onLoad 에서 in-bounds 를 부르므로 mock(없으면 호출 안 됨 — 둘 다 허용).
  await mockExploreRoutes(page);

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
  await mockExploreRoutes(page);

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

const afterPlace = [
  '관광지',
  '음식점',
  '카페',
  '숙박',
  '역',
  '공항',
  '여객선',
  '휴게소',
  '화장실',
  '축제·행사',
  '공지',
  '졸음쉼터',
  '주차·충전·뱃길 검색',
  '주유소',
  '교통 돌발',
];
const expectedChips = ['전체', '추천여행지', '장소', '숲·산', ...afterPlace];

test('지도 준비 전에 입력한 검색어를 한 번만 조회하고 실패 뒤 다시 검색할 수 있다', async ({
  page,
}) => {
  await mockExploreRoutes(page);
  const queries: string[] = [];
  await page.route(/\/search\?/, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('q') ?? '';
    queries.push(query);
    if (queries.length === 1) {
      return route.fulfill({
        status: 503,
        json: { error: { code: 'UNAVAILABLE', message: '검색을 잠시 사용할 수 없습니다.' } },
      });
    }
    return route.fulfill({
      json: { data: { results: [{ source: 'feature', ...CENTER_FEATURE }], degraded_sources: [] } },
    });
  });

  // 서버가 보낸 입력칸에 먼저 쓴다. 앱 스크립트는 입력을 마친 뒤에만 내려받는다.
  let resume!: () => void;
  const ready = new Promise<void>((resolve) => (resume = resolve));
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async (route) => {
    await ready;
    await route.fallback();
  });
  const search = page.getByTestId('map-search');
  const input = search.getByRole('textbox', { name: '장소·주소 검색' });
  try {
    await page.goto('/map', { waitUntil: 'commit' });
    await input.fill('서울도서관');
    expect(queries).toEqual([]);
  } finally {
    resume();
  }
  await expect(search.getByRole('alert')).toContainText('검색을 잠시 사용할 수 없습니다.');
  await expect(input).toHaveValue('서울도서관');
  await input.press('Enter');
  const result = search.getByTestId('map-search-result-feature');
  await expect(result).toContainText('서울도서관');
  await expect(search.getByRole('alert')).toHaveCount(0);
  await search.getByRole('button', { name: '검색어 지우기' }).click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(result).toHaveCount(0);
  expect(queries).toEqual(['서울도서관', '서울도서관']);
});

test('탐색 지도는 데스크톱에서 상단 바 아래 창 전체를 지도로 쓴다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockExploreRoutes(page);
  await page.goto('/map');

  const map = page.getByTestId('feature-map');
  await expect(map).toBeVisible();
  const profile = page.getByRole('button', { name: '프로필 메뉴' });
  await expect(profile).toHaveCount(1);
  await expect(page.getByRole('banner').getByRole('button', { name: '프로필 메뉴' })).toBeVisible();
  const header = (await page.getByRole('banner').boundingBox())!;
  const box = (await map.boundingBox())!;
  // 좌우·아래 여백 없음, 위는 상단 바(64px과 아래 선) 바로 아래.
  expect(header.height).toBeLessThanOrEqual(65);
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
  // 추천여행지와 교통 검색을 포함한 칩은 데스크톱(46rem)에서도 한 줄 가로 스크롤이다 — 페이지는 그대로이고
  // 모든 칩에 닿으며, 잘린 끝 흐림과 화면 밖 눌린 칩 단서가 그대로 동작한다.
  const lastChip = page.getByTestId('transport-layer-toggle-highway_incident');
  await expect(lastChip).toBeAttached();
  const chipsRow = page.getByTestId('map-filter-chips');
  const chips = chipsRow.getByRole('button');
  await expect(chips).toHaveText(expectedChips);
  await expect(chipsRow.getByTestId('map-recommendations')).toHaveAccessibleName('추천여행지');
  await expect(chipsRow).toHaveAttribute('data-scroll-end', 'true');
  for (let i = 0; i < expectedChips.length; i += 1) {
    const chip = chips.nth(i);
    await chip.scrollIntoViewIfNeeded();
    await expect(chip).toBeInViewport();
  }
  expect(await chipsRow.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await lastChip.click();
  await expect(lastChip).toHaveAttribute('aria-pressed', 'true');
  await chipsRow.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(page.getByTestId('map-filter-chips-hidden-pressed-end')).toBeVisible();
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(
    1440,
  );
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
  // 검색창과 프로필은 첫 줄을 나눠 쓰고 칩 줄은 화면 폭을 다 쓴다.
  const profile = page.getByRole('button', { name: '프로필 메뉴' });
  await expect(profile).toHaveCount(1);
  await expect(profile).toBeVisible();
  const trigger = (await profile.boundingBox())!;
  expect(trigger.x).toBeGreaterThanOrEqual(search.x + search.width);
  expect(trigger.x + trigger.width).toBeLessThanOrEqual(390);
  expect(trigger.y + trigger.height).toBeLessThanOrEqual(chips.y);
  expect(trigger.width).toBeGreaterThanOrEqual(44);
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
  for (const label of ['숲·산', ...afterPlace]) {
    await page.keyboard.press('Tab');
    const focused = chipsRow.locator('button:focus');
    await expect(focused).toHaveText(label);
    await expect(focused).toBeInViewport();
  }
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
  await expect(legend).toHaveAttribute('data-marker-size', '33');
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
  expect(Math.round(dotBox.width)).toBe(33);
  expect(Math.round(dotBox.height)).toBe(33);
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
  // 칩은 데스크톱에서도 가로 스크롤이다 — 칩 줄 안에서 보이게 옮긴 뒤 잰다.
  await toggle.scrollIntoViewIfNeeded();
  const covered = await toggle.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(top && el.contains(top));
  });
  expect(covered).toBe(false);
  const before = await toggle.getAttribute('aria-pressed');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
  const markers = page.locator('.maplibregl-marker.explore-map-marker');
  await expect(page.getByTestId('feature-map-popup')).toHaveCount(0);
  await expect(markers).toHaveCount(0);
  await page.getByTestId('map-kind-chip-all').click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(markers.first()).toBeVisible();
});

// 소유자 요청 2026-11-29 "상부 검색창과 분류 선택 ux" — 분류 칩은 in-bounds `kinds`를 바꿔 다시 불러온다(서버
// 묶음까지 같은 기준). 여러 개 고를 수 있고 다 끄면 빈 지도다. 마커는 지도 canvas가 있어야 불러오므로 canvas 환경.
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
        data: {
          items,
          clusters: [],
          truncated: items.length === 0,
          cluster_unit: 'individual',
          zoom: 14,
          bbox: BBOX,
        },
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
  // 눌린 칩은 ink 채움이고 아이콘은 글자와 같은 흰색, 누르지 않은 칩의 아이콘은 마커 색이다(대비 유지).
  const icon = eventChip.getByTestId('map-chip-icon');
  await expect(eventChip.getByTestId('map-chip-pill')).toHaveCSS(
    'background-color',
    'rgb(34, 34, 34)',
  );
  await expect(icon).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect.poll(() => requested.at(-1)).toEqual(['event']);
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(0);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);

  // 키보드로도 켠다(Space). 여러 개를 고르면 함께 조회하고, 순서는 칩 순서로 고정된다.
  await placeChip.focus();
  await page.keyboard.press('Space');
  await expect(placeChip).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => requested.at(-1)).toEqual(['place', 'event']);
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);

  // 빈 결과가 와도 선택을 유지하고 지도 위에 안내를 띄우지 않는다.
  await placeChip.click();
  await eventChip.click();
  const noticeChip = page.getByTestId('map-kind-chip-notice');
  const emptyResponse = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return (
      res.request().method() === 'GET' &&
      url.pathname === '/features/in-bounds' &&
      url.searchParams.getAll('kinds').join() === 'notice'
    );
  });
  await noticeChip.click();
  const response = await emptyResponse;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ data: { items: [], clusters: [] } });
  await expect(page.getByTestId('feature-map-error')).toHaveCount(0);
  await expect(page.getByTestId('feature-map-loading')).toHaveCount(0);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(0);
  await expect(noticeChip).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByText(/장소가 없습니다|지도를 움직여|0건 표시|일부 장소만 표시/),
  ).toHaveCount(0);
  await expect(page.getByTestId('map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');

  // 다 끄면 장소를 비운다. '전체'를 누르면 돌아온다(같은 화면은 캐시로 바로 그린다).
  const allChip = page.getByTestId('map-kind-chip-all');
  await noticeChip.click();
  for (const chip of [placeChip, eventChip, noticeChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(allChip).toHaveAttribute('aria-pressed', 'false');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(0);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(0);
  await allChip.click();
  await expect(allChip).toHaveAttribute('aria-pressed', 'true');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);
  await expect(page.getByTestId('feature-map-empty')).toHaveCount(0);

  // 칩 목록 = 서버 기본 kind라 세 칩을 다 켠 **쿼리**는 kinds 없는 기본 조회와 같다. 칩은 접지 않는다(2차, R9) — 세
  // 칩은 눌린 채 남고 '전체'는 눌리지 않는다. 같은 쿼리라 캐시로 그리고, 새 요청이 있었다면 kinds가 빈 요청이다.
  // '휴게소 유가'(price) kind 칩은 없다(2026-12-02 — Map PG 유가 feature 퇴역, 휴게소는 분류 칩 '휴게소').
  await expect(page.getByTestId('map-kind-chip-price')).toHaveCount(0);
  const requestsBefore = requested.length;
  // {장소, 축제·행사}는 앞에서 이미 부른 조합이라 viewport 캐시가 그린다(새 요청이 없을 수 있다) — 칩 상태로 본다.
  for (const chip of [placeChip, eventChip]) {
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  await noticeChip.click();
  for (const chip of [placeChip, eventChip, noticeChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(allChip).toHaveAttribute('aria-pressed', 'false');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);
  await expect(legend(EVENT_FEATURE.feature_id)).toHaveCount(1);
  expect(requested.slice(requestsBefore).every((k) => k.length < 3)).toBe(true);
  // 그 상태에서 '전체'를 누르면 칩 모양만 바뀌고 요청은 없다(같은 쿼리).
  const beforeAll = requested.length;
  await allChip.click();
  for (const chip of [placeChip, eventChip, noticeChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(allChip).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  expect(requested.length).toBe(beforeAll);

  // '전체'를 누르면 고른 분류를 한 번에 푼다.
  await eventChip.click();
  await expect(allChip).toHaveAttribute('aria-pressed', 'false');
  await allChip.click();
  await expect(allChip).toHaveAttribute('aria-pressed', 'true');
  await expect(eventChip).toHaveAttribute('aria-pressed', 'false');
  await expect(legend(CENTER_FEATURE.feature_id)).toHaveCount(1);
});

test('탐색 지도 390px 칩 줄은 화면 끝까지 닿고 현재 위치 위에서 지도 종류를 고른다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await page.setViewportSize({ width: 390, height: 844 });
  await mockExploreRoutes(page, [CENTER_FEATURE]);
  await page.goto('/map');
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  const chipsRow = page.getByTestId('map-filter-chips');
  await expect(page.getByTestId('transport-layer-toggle-highway_incident')).toBeAttached();

  const style = page.getByRole('button', { name: '지도 종류', exact: true });
  await expect(style).toBeVisible();
  await expect(
    page.locator('.maplibregl-ctrl-zoom-in, [data-testid=map-zoom-in], [data-testid=map-zoom-out]'),
  ).toHaveCount(0);
  await expect(page.locator('.pinvi-map-style')).toHaveAttribute('data-map-overlay', '');
  const styleBox = (await style.boundingBox())!;
  const info = page.locator('.maplibregl-ctrl-attrib-button');
  await expect(info).toBeVisible();
  const infoBox = (await info.boundingBox())!;
  // 지도 단추는 오른쪽 아래에 세로로, 축척과 출처는 왼쪽 아래에 있다.
  expect(infoBox.x + infoBox.width).toBeLessThanOrEqual(styleBox.x);
  const chipsBox = (await chipsRow.boundingBox())!;
  const searchBox = (await page.getByRole('search', { name: '지도 검색' }).boundingBox())!;
  const myLocation = (await page.getByTestId('map-my-location').boundingBox())!;
  expect(styleBox.y).toBeGreaterThanOrEqual(chipsBox.y + chipsBox.height);
  expect(intersects(styleBox, searchBox)).toBe(false);
  expect(myLocation.x + myLocation.width).toBeGreaterThan(390 - 24);
  expect(myLocation.x).toBe(styleBox.x);
  expect(myLocation.y - styleBox.y - styleBox.height).toBe(8);
  const scale = page.locator('.maplibregl-ctrl-scale');
  await expect(scale).toBeVisible();
  const scaleBox = (await scale.boundingBox())!;
  expect(scaleBox.x).toBeGreaterThanOrEqual(infoBox.x + infoBox.width);
  expect(scaleBox.x + scaleBox.width).toBeLessThanOrEqual(styleBox.x - 8);
  await info.click();
  await expect(scale).toBeHidden();
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeVisible();
  await info.click();
  await expect(scale).toBeVisible();
  expect(intersects(styleBox, myLocation)).toBe(false);
  expect(Math.round(chipsBox.x + chipsBox.width)).toBe(390);

  // 모든 칩: 보이게 스크롤한 뒤 가운데 점의 맨 위 요소가 그 칩이다(force 없이 눌린다).
  const chips = chipsRow.getByRole('button');
  await expect(chips).toHaveText(expectedChips);
  for (let i = 0; i < expectedChips.length; i += 1) {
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
  // 상태 카드가 지도 종류 버튼을 가리지 않는다.
  const card = (await page.getByTestId('map-layer-status').boundingBox())!;
  expect(intersects(card, styleBox)).toBe(false);

  // 눌린 칩이 화면 밖으로 밀리면 그쪽 끝에 단서 점이 찍힌다.
  await chipsRow.evaluate((el) => el.scrollTo({ left: 0 }));
  await expect(page.getByTestId('map-filter-chips-hidden-pressed-end')).toBeVisible();
  await expect(chipsRow).toHaveAttribute('data-scroll-start', 'false');
  await chipsRow.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(page.getByTestId('map-filter-chips-hidden-pressed-end')).toHaveCount(0);
  await expect(chipsRow).toHaveAttribute('data-scroll-start', 'true');
});

test('탐색 지도 390px 칩 줄과 함께 쓰는 지도 종류는 프로필과 동기화되고 새로고침 뒤에도 남는다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await mockExploreRoutes(page, [CENTER_FEATURE]);
  await mockTripUser(page);
  const tiles = new Set<string>();
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.hostname === 'api.vworld.kr') tiles.add(url.pathname.split('/')[5]!);
  });
  await page.goto('/map');
  const style = page.getByRole('button', { name: '지도 종류', exact: true });
  await expect(style).toBeVisible({ timeout: 20000 });
  await expect.poll(() => tiles.has('midnight')).toBe(true);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => tiles.has('Base')).toBe(true);
  tiles.clear();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => tiles.has('midnight')).toBe(true);
  await style.click();
  await page.getByRole('button', { name: '밝은 지도' }).click();
  await expect.poll(() => tiles.has('Base')).toBe(true);
  await expect(style).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(style).toBeVisible();
  await page.getByRole('button', { name: '프로필 메뉴' }).click();
  const select = page.getByRole('combobox', { name: '지도 종류' });
  await expect(select).toHaveValue('base');
  await select.selectOption('hybrid');
  await expect.poll(() => tiles.has('Satellite') && tiles.has('Hybrid')).toBe(true);
  await page.keyboard.press('Escape');
  await style.click();
  await expect(page.getByRole('button', { name: '위성 + 도로' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

async function desktopZoom(page: import('@playwright/test').Page, direction: 'in' | 'out') {
  const controls = page.getByTestId('map-my-location-control');
  await expect(controls).toHaveAttribute('data-map-overlay', '');
  await expect(page.locator('.pinvi-map-style')).toBeVisible();
  await controls.getByTestId('map-zoom-' + direction).click();
}

/* ───────────── 장소 세부 분류 칩(2차, OR — 2026-12-01) ─────────────
 * `docs/architecture/explore-map-category-chips.md` §2.2 시퀀스 ①~⑤·§5.4 popup 출처. 마커는 지도 canvas가 있어야
 * 불러오므로 canvas 환경이고, 제목은 `test:e2e:map-canvas` allowlist의 '탐색 지도 분류 칩은'으로 시작한다.
 * 같은 화면의 같은 쿼리는 viewport 캐시가 그린다 — 그래서 요청은 "처음 보는 쿼리의 순서"로 고정하고(정확한 요청
 * 시퀀스는 vitest `FeatureMapView.categoryChips.test.tsx`가 캐시 없이 본다), '0건'은 요청 수가 그대로인지로 본다. */

const CATEGORY_FIXTURES = [
  { id: 'e2e-cat-sight', kind: 'place', name: '경복궁', category: '01020100', icon: 'attraction' },
  {
    id: 'e2e-cat-food',
    kind: 'place',
    name: '을지로 식당',
    category: '02010100',
    icon: 'restaurant',
  },
  { id: 'e2e-cat-cafe', kind: 'place', name: '정동 카페', category: '02020100', icon: 'cafe' },
  { id: 'e2e-cat-stay', kind: 'place', name: '명동 호텔', category: '03010000', icon: 'lodging' },
  {
    id: 'e2e-cat-event',
    kind: 'event',
    name: '서울 빛초롱 축제',
    category: '01090000',
    icon: 'star',
  },
  {
    id: 'e2e-cat-notice',
    kind: 'notice',
    name: '청계천 통제',
    category: '99000000',
    icon: 'alert',
  },
  // 휴게소 칩 = 고속도로 휴게소(06040100, Map이 적재하는 06040101이 그 하위) 장소.
  {
    id: 'e2e-cat-rest',
    kind: 'place',
    name: '기흥휴게소',
    category: '06040101',
    icon: 'fast-food',
  },
  // 역 칩 = 기차역(06030300) + 지하철역(06030200). 버스 정류장(06030100)은 같은 부모(06030000)지만 역이 아니다.
  { id: 'e2e-cat-train', kind: 'place', name: '서울역', category: '06030300', icon: 'rail' },
  { id: 'e2e-cat-subway', kind: 'place', name: '시청역', category: '06030200', icon: 'rail' },
  { id: 'e2e-cat-bus', kind: 'place', name: '숭례문 정류장', category: '06030100', icon: 'bus' },
  {
    id: 'e2e-cat-airport',
    kind: 'place',
    name: '김포국제공항',
    category: '06050000',
    icon: 'airport',
  },
  {
    id: 'e2e-cat-toilet',
    kind: 'place',
    name: '정동 화장실',
    category: '05060000',
    icon: 'toilet',
  },
].map((f, i) => ({
  feature_id: f.id,
  kind: f.kind,
  name: f.name,
  coord: { lon: 126.972 + i * 0.002, lat: 37.562 + i * 0.001 },
  category: f.category,
  category_label: null,
  marker_color: 'P-08',
  marker_icon: f.icon,
}));

/** 기본 확대(12)에서는 역이 숨는다 — 확대 13부터 보인다. */
const STATIONS = ['e2e-cat-train', 'e2e-cat-subway'];
/** 공중화장실은 그 분류를 골랐을 때만 온다. */
const RESTROOM = 'e2e-cat-toilet';
const OVERVIEW = CATEGORY_FIXTURES.map((f) => f.feature_id).filter(
  (id) => !STATIONS.includes(id) && id !== RESTROOM,
);

/** Map 선택자 의미를 흉내 낸 in-bounds 목 — kinds ∪ (place 중 분류 접두) − 제외 분류. 고른 것이 없으면 전부. */
function categoryAnswer(kinds: string[], groups: string[], excluded: string[]) {
  const within = (codes: string[], category: string) =>
    codes.some((code) => category.startsWith(code.replace(/(00)+$/, '')));
  return CATEGORY_FIXTURES.filter((f) => {
    if (f.kind === 'place' && within(excluded, f.category)) return false;
    if (f.feature_id === RESTROOM) return groups.includes(f.category);
    if (kinds.length === 0 && groups.length === 0) return true;
    return kinds.includes(f.kind) || (f.kind === 'place' && within(groups, f.category));
  });
}

type Query = { kinds: string[]; groups: string[] };
const q = (kinds: string[] = [], groups: string[] = []): Query => ({ kinds, groups });

async function openCategoryMap(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockExploreRoutes(page);
  const requested: Query[] = [];
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const params = new URL(request.url()).searchParams;
    const query = q(params.getAll('kinds'), params.getAll('category_groups'));
    // 옛 단일 `category`는 보내지 않는다.
    expect(params.has('category')).toBe(false);
    requested.push(query);
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          items: categoryAnswer(
            query.kinds,
            query.groups,
            params.getAll('exclude_category_groups'),
          ),
          clusters: [],
          cluster_unit: 'individual',
          zoom: 14,
          bbox: BBOX,
        },
      }),
    });
  });
  await page.goto('/map');
  const shown = page.locator('[data-testid="feature-map-marker-style"][data-kind="feature"]');
  await expect(shown).toHaveCount(OVERVIEW.length, { timeout: 20_000 });
  /** 처음 보는 쿼리의 순서(같은 쿼리의 반복 요청·캐시는 접는다). */
  const distinct = () => {
    const seen = new Set<string>();
    return requested.filter((r) => {
      const key = JSON.stringify(r);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };
  /** 지도에 보이는 장소 이름(칩 순서와 무관하게 정렬). */
  const shownNames = async () => (await shown.allTextContents()).sort();
  const names = (...ids: string[]) =>
    CATEGORY_FIXTURES.filter((f) => ids.includes(f.feature_id))
      .map((f) => f.name)
      .sort();
  return { requested, distinct, shownNames, names };
}

const chipOf = (page: import('@playwright/test').Page, testId: string) => page.getByTestId(testId);

test.describe('탐색 지도 분류 칩은 장소 세부 분류를 OR로 고른다', () => {
  test.beforeEach(() => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
  });

  test('탐색 지도 분류 칩은 ① 장소가 켜진 채 음식점을 누르면 상태·요청 없이 안내를 다시 알린다', async ({
    page,
  }) => {
    const { requested, distinct } = await openCategoryMap(page);
    await chipOf(page, 'map-kind-chip-place').click();
    await expect.poll(() => distinct()).toEqual([q(), q(['place'])]);
    const before = requested.length;
    const food = chipOf(page, 'map-group-chip-02010000');
    await expect(food).toHaveAttribute('aria-disabled', 'true');
    // `aria-disabled`라 Playwright click은 actionability에서 멈춘다 — 사용자처럼 포커스 + Enter로 누른다(버튼은 활성).
    await food.focus();
    await page.keyboard.press('Enter');
    const hint = page.getByTestId('map-chip-status-text');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('장소에 포함된 분류입니다');
    await expect(page.getByTestId('map-chip-status')).toHaveAttribute('role', 'status');
    const firstSeq = Number(await hint.getAttribute('data-seq'));
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => Number(await hint.getAttribute('data-seq')))
      .toBeGreaterThan(firstSeq);
    await expect(food).toHaveAttribute('aria-pressed', 'false');
    await page.waitForTimeout(500);
    expect(requested.length).toBe(before);
  });

  test('탐색 지도 분류 칩은 ② 분류 3개 뒤 장소를 켜고 끄면 분류가 포함됐다가 다시 실효가 된다', async ({
    page,
  }) => {
    const { distinct, shownNames, names } = await openCategoryMap(page);
    const groups = ['02010000', '02020000', '03000000'];
    for (const code of groups) await chipOf(page, `map-group-chip-${code}`).click();
    await expect.poll(shownNames).toEqual(names('e2e-cat-food', 'e2e-cat-cafe', 'e2e-cat-stay'));

    await chipOf(page, 'map-kind-chip-place').click();
    await expect.poll(shownNames).toEqual(
      names(
        'e2e-cat-sight',
        'e2e-cat-food',
        'e2e-cat-cafe',
        'e2e-cat-stay',
        ...STATIONS,
        'e2e-cat-bus',
        'e2e-cat-airport',
        // 고속도로 휴게소도 장소다(2026-12-02 '휴게소' 칩 fixture).
        'e2e-cat-rest',
      ),
    );
    for (const code of groups) {
      const chip = chipOf(page, `map-group-chip-${code}`);
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await expect(chip).toHaveAttribute('aria-disabled', 'true');
      await expect(chip.getByTestId('map-chip-included')).toBeVisible();
    }
    const sights = chipOf(page, 'map-group-chip-01000000');
    await expect(sights).toHaveAttribute('aria-pressed', 'false');
    // 포함 채움(surface-strong #f2f2f2).
    await expect(sights.getByTestId('map-chip-pill')).toHaveCSS(
      'background-color',
      'rgb(242, 242, 242)',
    );

    await chipOf(page, 'map-kind-chip-place').click();
    await expect.poll(shownNames).toEqual(names('e2e-cat-food', 'e2e-cat-cafe', 'e2e-cat-stay'));
    expect(distinct()).toEqual([
      q(),
      q([], ['02010000']),
      q([], ['02010000', '02020000']),
      q([], groups),
      q(['place']),
    ]);
  });

  test("탐색 지도 분류 칩은 ③ kind 2개와 음식점에서 장소를 켜면 기본 조회와 같고 '전체'는 눌리지 않는다", async ({
    page,
  }) => {
    const { distinct, shownNames, names } = await openCategoryMap(page);
    for (const k of ['event', 'notice']) await chipOf(page, `map-kind-chip-${k}`).click();
    await chipOf(page, 'map-group-chip-02010000').click();
    await expect.poll(shownNames).toEqual(names('e2e-cat-event', 'e2e-cat-notice', 'e2e-cat-food'));

    await chipOf(page, 'map-kind-chip-place').click();
    await expect.poll(shownNames).toEqual(names(...OVERVIEW, ...STATIONS));
    for (const k of ['place', 'event', 'notice']) {
      await expect(chipOf(page, `map-kind-chip-${k}`)).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(chipOf(page, 'map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');
    await expect(chipOf(page, 'map-group-chip-02010000')).toHaveAttribute('aria-pressed', 'true');

    await chipOf(page, 'map-kind-chip-place').click();
    await expect.poll(shownNames).toEqual(names('e2e-cat-event', 'e2e-cat-notice', 'e2e-cat-food'));
    // 장소를 켠 쿼리는 기본(파라미터 없음)과 같아 새 쿼리가 생기지 않는다.
    expect(distinct()).toEqual([
      q(),
      q(['event']),
      q(['event', 'notice']),
      q(['event', 'notice'], ['02010000']),
    ]);
  });

  test('탐색 지도 분류 칩은 ④ 장소·음식점에서 전체 → 장소 → 장소면 지도를 비우고 음식점은 돌아오지 않는다', async ({
    page,
  }) => {
    const { distinct, shownNames, names } = await openCategoryMap(page);
    await chipOf(page, 'map-group-chip-02010000').click();
    await chipOf(page, 'map-kind-chip-place').click();
    await chipOf(page, 'map-kind-chip-all').click();
    await expect(chipOf(page, 'map-group-chip-02010000')).toHaveAttribute('aria-pressed', 'false');
    await chipOf(page, 'map-kind-chip-place').click();
    await chipOf(page, 'map-kind-chip-place').click();
    await expect(chipOf(page, 'map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');
    await expect(chipOf(page, 'map-group-chip-02010000')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(shownNames).toEqual([]);
    expect(distinct()).toEqual([q(), q([], ['02010000']), q(['place'])]);
    // '전체'로 돌아오고, 눌린 '전체'를 다시 누르면 비운다.
    await chipOf(page, 'map-kind-chip-all').click();
    // 기본 줌 12에서는 역이 숨는다. 전체 선택을 먼저 확인한 뒤 역 표시 배율로 올린다.
    await expect(chipOf(page, 'map-kind-chip-all')).toHaveAttribute('aria-pressed', 'true');
    await desktopZoom(page, 'in');
    await expect.poll(shownNames).toEqual(names(...OVERVIEW, ...STATIONS));
    await chipOf(page, 'map-kind-chip-all').click();
    await expect(chipOf(page, 'map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(shownNames).toEqual([]);
  });

  // 같은 쿼리라 viewport 캐시도 요청을 막으므로, 이 시험은 "네트워크 요청이 없고 칩 모양만 바뀐다"까지만 보인다. 조회 자체를
  // 부르지 않는다(캐시 때문이 아니다)는 vitest `FeatureMapView.categoryChips.test.tsx` ⑤가 캐시 없이 고정한다.
  test("탐색 지도 분류 칩은 ⑤ kind 3개가 눌린 상태에서 '전체'를 누르면 칩 모양만 바뀌고 네트워크 요청이 없다", async ({
    page,
  }) => {
    const { requested } = await openCategoryMap(page);
    for (const k of ['place', 'event', 'notice']) {
      await chipOf(page, `map-kind-chip-${k}`).click();
    }
    await expect(chipOf(page, 'map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');
    await page.waitForTimeout(500);
    const before = requested.length;
    await chipOf(page, 'map-kind-chip-all').click();
    for (const k of ['place', 'event', 'notice']) {
      await expect(chipOf(page, `map-kind-chip-${k}`)).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(chipOf(page, 'map-kind-chip-all')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(500);
    expect(requested.length).toBe(before);
  });

  test("탐색 지도 분류 칩은 '관광지'만 고르면 category_groups=01000000만 보내고 축제 마커를 섞지 않는다", async ({
    page,
  }) => {
    const { requested, shownNames, names } = await openCategoryMap(page);
    await chipOf(page, 'map-group-chip-01000000').click();
    await expect.poll(() => requested.at(-1)).toEqual(q([], ['01000000']));
    await expect.poll(shownNames).toEqual(names('e2e-cat-sight'));
    // 축제(01090000)는 kind=event라 '관광지'(place)에 따라오지 않는다.
    expect(await shownNames()).not.toContain('서울 빛초롱 축제');
    await expect(page.getByTestId('feature-map-empty')).toHaveCount(0);
  });

  test('탐색 지도 분류 칩은 역 하나로 기차역·지하철역 두 코드를 보내고 버스 정류장은 섞지 않는다', async ({
    page,
  }) => {
    const { distinct, shownNames, names } = await openCategoryMap(page);
    const station = chipOf(page, 'map-group-chip-06030300');
    await expect(station).toHaveText('역');
    await station.click();
    await expect(station).toHaveAttribute('aria-pressed', 'true');
    // 기본 확대(12)에서는 조회하지 않고 확대하라고 잠깐 알린다. 칩·검색창과 겹치지 않는다.
    const notice = page.getByTestId('map-chip-status-text');
    await expect(notice).toHaveText('지도를 확대하면 역이 보입니다');
    const noticeBox = (await notice.boundingBox())!;
    const chipsBox = (await page.getByTestId('map-filter-chips').boundingBox())!;
    expect(noticeBox.y).toBeGreaterThanOrEqual(chipsBox.y + chipsBox.height);
    await expect(notice).toHaveCount(0);
    await expect.poll(shownNames).toEqual([]);
    expect(distinct()).toEqual([q()]);
    await desktopZoom(page, 'in');
    await expect.poll(shownNames).toEqual(names('e2e-cat-train', 'e2e-cat-subway'));
    // 다시 축소해 숨어도 알리지 않는다.
    await desktopZoom(page, 'out');
    await expect.poll(shownNames).toEqual([]);
    await expect(notice).toHaveCount(0);
    await desktopZoom(page, 'in');
    await expect.poll(shownNames).toEqual(names('e2e-cat-train', 'e2e-cat-subway'));
    await chipOf(page, 'map-group-chip-06050000').click();
    await expect
      .poll(shownNames)
      .toEqual(names('e2e-cat-train', 'e2e-cat-subway', 'e2e-cat-airport'));
    expect(await shownNames()).not.toContain('숭례문 정류장');
    expect(distinct()).toEqual([
      q(),
      q([], ['06030300', '06030200']),
      q([], ['06030300', '06030200', '06050000']),
    ]);
  });

  test('탐색 지도 분류 칩은 휴게소 하나로 고속도로 휴게소 06040100을 보내고 고속도로 휴게소 장소만 보인다', async ({
    page,
  }) => {
    const { distinct, shownNames, names } = await openCategoryMap(page);
    const restArea = chipOf(page, 'map-group-chip-06040100');
    await expect(restArea).toHaveText('휴게소');
    await expect(restArea).toHaveAccessibleName('휴게소(고속도로)');
    await restArea.click();
    await expect(restArea).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(shownNames).toEqual(names('e2e-cat-rest'));
    expect(distinct()).toEqual([q(), q([], ['06040100'])]);
    await expect(page.getByTestId('feature-map-empty')).toHaveCount(0);
  });

  test("탐색 지도 분류 칩은 화장실을 눌렀을 때만 화장실을 보이고 '장소'와 함께 켜고 끈다", async ({
    page,
  }) => {
    const { distinct, shownNames, names } = await openCategoryMap(page);
    const toilet = chipOf(page, 'map-group-chip-05060000');
    await expect(toilet).toHaveText('화장실');
    await chipOf(page, 'map-kind-chip-place').click();
    const places = OVERVIEW.filter((id) => !['e2e-cat-event', 'e2e-cat-notice'].includes(id));
    await expect.poll(shownNames).toEqual(names(...places));
    // 장소에 들지 않으므로 장소를 켠 채로도 눌린다.
    await expect(toilet).not.toHaveAttribute('aria-disabled', 'true');
    await toilet.click();
    // 분류 칩을 켜면 확대가 13이 되어 역도 보인다.
    await expect.poll(shownNames).toEqual(names(...places, ...STATIONS, RESTROOM));
    await chipOf(page, 'map-kind-chip-place').click();
    await expect.poll(shownNames).toEqual(names(RESTROOM));
    await toilet.click();
    await expect.poll(shownNames).toEqual([]);
    expect(distinct()).toEqual([
      q(),
      q(['place']),
      q(['place'], ['05060000']),
      q([], ['05060000']),
    ]);
  });

  test('탐색 지도 분류 칩은 여객선터미널을 하나씩 받아 가까운 곳끼리 숫자로 묶는다', async ({
    page,
  }) => {
    await openCategoryMap(page);
    const asked: string[][] = [];
    // 앞의 세 항구는 기본 확대에서 붙어 있고 마지막 항구는 떨어져 있다.
    const ports = [0, 0.002, 0.004, 0.05].map((shift, i) => ({
      feature_id: `e2e-port-${i}`,
      kind: 'place',
      name: `항구${i} 여객선터미널`,
      coord: { lon: 126.978 + shift, lat: 37.5665 },
      category: '06060000',
      category_label: '여객선터미널',
      marker_color: 'P-10',
      marker_icon: 'ferry',
    }));
    await page.route(/.*\/features\/in-bounds(\?.*)?$/, (route, request) => {
      asked.push(new URL(request.url()).searchParams.getAll('unclustered_category_groups'));
      return route.fulfill({
        json: {
          data: { items: ports, clusters: [], cluster_unit: 'sigungu', zoom: 12, bbox: BBOX },
        },
      });
    });
    const chip = chipOf(page, 'map-group-chip-06060000');
    await expect(chip).toHaveText('여객선');
    await expect(chip).toHaveAccessibleName('여객선(여객선터미널)');
    await chip.click();
    // 칩을 켜면 바로 펼치고, 사용자가 다시 축소할 때만 묶는다.
    await expect(page.getByRole('button', { name: '항구0 여객선터미널' })).toBeVisible();
    await desktopZoom(page, 'out');
    const cluster = page.getByRole('button', { name: '3곳 묶음 — 눌러 확대' });
    await expect(cluster).toBeVisible();
    await expect(page.getByRole('button', { name: '항구3 여객선터미널' })).toBeVisible();
    expect(asked[0]).toEqual(['06060000']);
    await cluster.click();
    await expect(page.getByRole('button', { name: '항구0 여객선터미널' })).toBeVisible();
    await expect(cluster).toHaveCount(0);
  });

  test('탐색 지도 분류 칩은 휴게소만 고르면 묶음을 개수 대신 휴게소 아이콘으로 그린다', async ({
    page,
  }) => {
    await openCategoryMap(page);
    const rest = CATEGORY_FIXTURES.find((f) => f.feature_id === 'e2e-cat-rest')!;
    const food = CATEGORY_FIXTURES.find((f) => f.feature_id === 'e2e-cat-food')!;
    await page.route(/.*\/features\/in-bounds(\?.*)?$/, (route, request) => {
      const params = new URL(request.url()).searchParams;
      const mixed = params.getAll('category_groups').includes('02010000');
      const items = [0, 1, 2].map((i) => ({
        ...(mixed && i === 2 ? food : rest),
        feature_id: 'rest-group-' + i,
        coord: { lon: 126.978 + i * 0.0025, lat: 37.5665 },
      }));
      return route.fulfill({
        json: {
          data: {
            items,
            clusters: [],
            cluster_unit: 'individual',
            zoom: Number(params.get('zoom')),
            bbox: BBOX,
          },
        },
      });
    });
    await chipOf(page, 'map-group-chip-06040100').click();
    const markers = page.locator('.maplibregl-marker.explore-map-marker');
    await expect(markers).toHaveCount(3);
    await desktopZoom(page, 'out');
    const cluster = page.getByRole('button', { name: '휴게소 3곳 — 눌러 확대' });
    await expect(cluster).toBeVisible();
    await expect(cluster).not.toContainText('3곳');
    const box = (await cluster.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await chipOf(page, 'map-group-chip-02010000').click();
    await expect(page.getByRole('button', { name: food.name })).toBeVisible();
    await desktopZoom(page, 'out');
    await expect(page.getByRole('button', { name: '3곳 묶음 — 눌러 확대' })).toContainText('3곳');
  });

  test('탐색 지도 분류 칩은 검색으로 고른 장소의 popup을 칩을 바꿔도 남긴다', async ({ page }) => {
    await page.route('**/auth/me', (route) =>
      route.fulfill({ json: { data: { user_id: '00000000-0000-4000-8000-000000000017' } } }),
    );
    await openCategoryMap(page);
    const food = CATEGORY_FIXTURES[1]!;
    await page.route(/.*\/search(\?.*)?$/, async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            results: [
              {
                source: 'feature',
                name: food.name,
                kind: 'place',
                coord: food.coord,
                feature_id: food.feature_id,
                category: food.category,
                category_label: '한식',
                marker_color: 'P-01',
                marker_icon: 'restaurant',
              },
            ],
            degraded_sources: [],
          },
        }),
      });
    });
    const search = page.getByTestId('map-search');
    await search.getByRole('textbox', { name: '장소·주소 검색' }).fill('을지로');
    await search.getByTestId('map-search-result-feature').first().click();
    const popup = page.getByTestId('feature-map-popup');
    await expect(popup).toBeVisible();
    await expect(popup).toHaveAttribute('data-feature-id', food.feature_id);
    // 이 장소(place)를 빼는 선택 — 검색 출처라 popup은 남는다.
    await chipOf(page, 'map-kind-chip-event').click();
    await expect(chipOf(page, 'map-kind-chip-event')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(500);
    await expect(popup).toBeVisible();
  });
});

test.describe('분류 줄 입력', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('마우스 끌기는 선택하지 않고 터치 탭은 한 번만 선택한다', async ({ page }) => {
    await mockExploreRoutes(page, [CENTER_FEATURE]);
    await page.goto('/map');
    const row = page.getByTestId('map-filter-chips');
    const place = page.getByTestId('map-kind-chip-place');
    await expect(place).toBeVisible();
    const box = (await place.boundingBox())!;
    await page.mouse.move(box.x + 15, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(30, box.y + 20, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(60);
    await expect(place).toHaveAttribute('aria-pressed', 'false');
    await place.tap();
    await expect(place).toHaveAttribute('aria-pressed', 'true');
    const start = await row.evaluate((el) => el.scrollLeft);
    const session = await page.context().newCDPSession(page);
    const y = box.y + 20;
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: 320, y }],
      });
      for (const x of [290, 255, 210, 160, 110, 65]) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await session.detach();
    }
    await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(start + 80);
    await expect(row.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(place).toHaveAttribute('aria-pressed', 'true');
  });
});

for (const viewport of NOTICE_VIEWPORTS) {
  test(`바탕지도 중단 안내는 탐색 지도에서 가리거나 가려지지 않는다 ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await cutBasemap(page);
    await mockExploreRoutes(page, [CENTER_FEATURE]);
    await page.goto('/map');
    const scope = '[data-testid="feature-map-frame"]';
    await expectNoticeClear(page, scope, '탐색');
    const marker = page.locator('.maplibregl-marker.explore-map-marker').first();
    await marker.getByTestId('circle-place-marker-dot').click();
    await page.getByRole('button', { name: '상세보기' }).click();
    await expect(page.locator('[data-slot="detail-sheet"]')).toBeVisible();
    await expectNoticeClear(page, scope, '탐색-상세');
  });
}
