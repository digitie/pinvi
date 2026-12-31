import { mockTripUser } from './tripUser';
import { expect, test, type Page } from './fixtures';
import { expectNoticeClear, cutBasemap, NOTICE_VIEWPORTS } from './basemap-notice';

const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';

test.beforeEach(async ({ page }) => {
  await mockTripUser(page, userId);
});

const poiId = '44444444-4444-4444-8444-444444444444';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

function trip(title = '서울 주말 산책', overrides: Record<string, unknown> = {}) {
  return {
    trip_id: tripId,
    owner_user_id: userId,
    title,
    description: null,
    region_hint: '서울',
    primary_region_code: '11',
    primary_region_source: 'manual',
    start_date: '2099-06-20',
    end_date: '2099-06-21',
    visibility: 'private',
    status: 'draft',
    version: 1,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
    ...overrides,
  };
}

async function mockTripDetail(page: Page) {
  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          trip: trip(),
          days: [
            {
              day_index: 1,
              date: '2026-06-20',
              title: '1일차',
              weather_cards: {},
              weather_by_feature_id: {},
              pois: [
                {
                  poi_id: poiId,
                  feature_id: 'feat-gyeongbokgung',
                  sort_order: '0100',
                  title: '경복궁',
                  feature: { coord: { lon: 126.977, lat: 37.5796 }, category: '국가유산' },
                  marker_color: 'P-03',
                  marker_icon: 'monument',
                  feature_resolution_state: 'found',
                  user_note: null,
                  planned_arrival_at: null,
                  planned_departure_at: null,
                  budget_amount: null,
                  actual_amount: null,
                  currency: 'KRW',
                  user_url: null,
                  rise_set: null,
                  feature_link_broken_at: null,
                  version: 1,
                  created_at: '2026-06-01T09:00:00+09:00',
                  updated_at: '2026-06-01T09:00:00+09:00',
                },
              ],
            },
          ],
          companions: [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });
}

async function expectTripMapSurface(page: Page) {
  const fallback = page.getByTestId('vworld-map-fallback');
  const canvas = page.locator('.maplibregl-canvas').first();

  if (process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS === '1') {
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(300);
    expect(box?.height ?? 0).toBeGreaterThan(300);
    await expect(fallback).toHaveCount(0);
    return;
  }

  await expect(fallback.or(canvas)).toBeVisible({ timeout: 20_000 });
}

async function mockTripList(page: Page) {
  await page.route(/.*\/trips(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: [trip()],
        meta: {
          cursor: null,
          has_more: false,
          total: null,
          page: null,
          limit: 50,
          version: null,
        },
      }),
    });
  });
}

test('/trips는 meta null 목록 응답과 전체 지도 POI를 렌더링한다', async ({ page }) => {
  await mockTripList(page);
  await mockTripDetail(page);

  await page.goto('/trips');

  await expect(page.getByRole('heading', { name: '여행' })).toBeVisible();
  await expect(page.getByTestId('trip-list')).toContainText('서울 주말 산책');
  await expect(page.getByTestId('trip-map')).toBeVisible();
  await expectTripMapSurface(page);
  await expect(
    page.locator(`[data-testid="trip-map-marker-style"][data-poi-id="${poiId}"]`),
  ).toHaveText('경복궁');
});

test('/trips는 예정 여행을 날짜 오름차순으로 보여주고 지난 여행은 필터로 분리한다', async ({
  page,
}) => {
  const trips = [
    trip('제주 여름휴가', {
      trip_id: '11111111-1111-4111-8111-111111111113',
      start_date: '2099-08-01',
      end_date: '2099-08-03',
      status: 'planned',
    }),
    trip('부산 1박 2일', {
      trip_id: '11111111-1111-4111-8111-111111111114',
      start_date: '2099-07-01',
      end_date: '2099-07-02',
      status: 'planned',
    }),
    trip('속초 겨울 여행', {
      trip_id: '11111111-1111-4111-8111-111111111115',
      start_date: '2000-01-01',
      end_date: '2000-01-03',
      status: 'completed',
    }),
    trip('강릉 당일치기', {
      trip_id: '11111111-1111-4111-8111-111111111116',
      start_date: '2099-07-01',
      end_date: '2099-07-01',
      status: 'planned',
    }),
  ];

  await page.route(/.*\/trips(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: trips }),
    });
  });
  await mockTripDetail(page);

  await page.goto('/trips');

  // 필터는 탭이 아니라 토글 그룹(aria-pressed) — T-314.
  await expect(page.getByRole('button', { name: /^예정 \d+$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('trip-list').locator('h2')).toHaveText([
    '강릉 당일치기',
    '부산 1박 2일',
    '제주 여름휴가',
  ]);
  await expect(page.getByTestId('trip-list')).not.toContainText('속초 겨울 여행');

  await page.getByRole('button', { name: /^과거 \d+$/ }).click();
  await expect(page.getByTestId('trip-list').locator('h2')).toHaveText(['속초 겨울 여행']);
});

test('/trips는 320px에서도 제목 옆 도구와 두 필터 그룹을 각각 한 줄에 담는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await mockTripList(page);
  await mockTripDetail(page);
  await page.goto('/trips');

  const card = page
    .getByTestId('trip-list')
    .getByRole('link', { name: /서울 주말 산책.*열기\/업데이트/ });
  await expect(card).toHaveAttribute('href', `/trips/${tripId}`);
  expect(await card.evaluate((el) => el.clientHeight)).toBeLessThan(120);

  const trash = page.getByRole('link', { name: '휴지통' });
  const manage = page.getByRole('button', { name: '새 여행 만들기' });
  const refresh = page.getByRole('button', { name: '새로고침' });
  await expect(trash).toHaveAttribute('href', '/trips/trash');
  const title = await page.getByRole('heading', { name: '여행', exact: true }).boundingBox();
  const totals = page.getByTestId('trip-totals');
  await expect(totals).toHaveText('초안 1');
  await expect(page.getByRole('button', { name: '예정 1', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '과거 0', exact: true })).toBeVisible();
  expect(await totals.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const action of [trash, manage, refresh]) {
    const box = await action.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(box!.y + box!.height / 2 - title!.y - title!.height / 2)).toBeLessThan(2);
  }

  const scope = page.getByRole('group', { name: '여행 소유 구분' });
  const bucket = page.getByRole('group', { name: '여행 필터' });
  // 필터에 수를 함께 적어 두 묶음이 한 줄씩 쓴다. 묶음 안에서는 줄이 바뀌지 않는다.
  for (const group of [scope, bucket]) expect((await group.boundingBox())!.height).toBeLessThan(50);
  await manage.click();
  await expect(page.getByTestId('trip-create-title')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: '새 여행 닫기' }).click();
  await expect(page.getByTestId('trip-create-title')).toBeHidden();
});

test.describe('/trips Samsung Internet 모바일 레이아웃', () => {
  test.use({
    viewport: { width: 1180, height: 915 },
    deviceScaleFactor: 2.625,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  });

  test('큰 layout viewport에서도 지도 없이 여행 목록을 먼저 렌더링하고 관리 폼은 필요할 때 연다', async ({
    page,
  }) => {
    await page.route(/.*\/trips(\?.*)?$/, async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: [trip()] }),
      });
    });
    await mockTripDetail(page);

    await page.goto('/trips');

    await expect(page.getByRole('heading', { name: '여행' })).toBeVisible();
    await expect(page.getByTestId('trip-list')).toBeVisible();
    await expect(page.getByTestId('trip-list')).toContainText('서울 주말 산책');
    await expect(page.getByTestId('trip-map')).toBeHidden();
    await expect(page.getByTestId('trip-create-title')).toBeHidden();

    await page.getByRole('button', { name: '새 여행 만들기' }).click();
    await expect(page.getByTestId('trip-create-title')).toBeVisible();
  });
});

test('/trips에서 날짜가 없는 초안 여행을 저장할 수 있다', async ({ page }) => {
  let created = false;

  await page.route(/.*\/trips(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      expect(body).toMatchObject({
        title: '날짜 미정 초안',
        start_date: null,
        end_date: null,
        visibility: 'private',
      });
      created = true;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          data: trip('날짜 미정 초안', { start_date: null, end_date: null }),
        }),
      });
      return;
    }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });

  await page.goto('/trips');
  await page.getByRole('button', { name: '새 여행 만들기' }).click();
  await page.getByTestId('trip-create-title').fill('날짜 미정 초안');
  await page.getByTestId('trip-create-submit').click();

  await expect(page.getByText('초안 여행을 저장했습니다.')).toBeVisible();
  await expect(page.getByTestId('trip-list')).toContainText('날짜 미정 초안');
  expect(created).toBe(true);
});

for (const viewport of NOTICE_VIEWPORTS.filter(({ width }) => width >= 1024)) {
  test(`바탕지도 중단 안내는 전체 여행 지도에서 가리거나 가려지지 않는다 ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await cutBasemap(page);
    await mockTripList(page);
    await mockTripDetail(page);
    await page.goto('/trips');
    const scope = 'section[aria-label="전체 여행 지도"]';
    await expect(page.locator(scope)).toContainText('장소 1곳');
    await expectNoticeClear(page, scope, '여행목록');
    // 장소를 고르면 왼쪽 아래에 카드가 뜬다.
    await page.locator('.maplibregl-marker[role="button"]').first().click();
    await expect(page.locator(scope).getByRole('link', { name: '여행 열기' })).toBeVisible();
    await expectNoticeClear(page, scope, '여행목록-장소');
  });
}

test('여행 더 보기는 다음 커서로 동행을 찾고 범위를 바꾸면 첫 페이지부터 조회한다', async ({
  page,
}) => {
  const other = trip('부산 동행', {
    trip_id: '55555555-5555-4555-8555-555555555555',
    owner_user_id: '33333333-3333-4333-8333-333333333333',
  });
  await mockTripDetail(page);
  await page.route(/.*\/trips\?.*$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const query = new URL(request.url()).searchParams;
    const joined = query.get('scope') === 'joined';
    const first = !joined && query.get('cursor') === null;
    if (joined) expect(query.has('cursor')).toBe(false);
    else if (!first) expect(query.get('cursor')).toBe('next');
    await route.fulfill({
      json: {
        data: [first ? trip() : other],
        meta: { has_more: first, cursor: first ? 'next' : null },
      },
    });
  });

  await page.goto('/trips');
  await page.getByRole('button', { name: '여행 더 보기' }).click();
  await expect(page.getByTestId('trip-list').locator('h2')).toHaveCount(2);
  await expect(page.getByText('동행', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '여행 더 보기' })).toHaveCount(0);
  await page.getByRole('button', { name: '동행 여행' }).click();
  await expect(page.getByTestId('trip-list').locator('h2')).toHaveText(['부산 동행']);
});

test('과거 날짜로 저장한 초안은 모바일 과거 목록에서 바로 확인한다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 744 });
  await mockTripDetail(page);
  const past = trip('보관할 여행', { start_date: '2020-01-01', end_date: '2020-01-03' });
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/trips',
    async (route, req) => {
      if (req.method() === 'POST') return route.fulfill({ status: 201, json: { data: past } });
      return route.fulfill({ json: { data: [] } });
    },
  );
  await page.goto('/trips');
  await page.getByRole('button', { name: '새 여행 만들기' }).click();
  await page.getByTestId('trip-create-title').fill(past.title);
  await page.getByTestId('trip-create-start').fill('2020-01-01');
  await page.getByTestId('trip-create-end').fill('2020-01-03');
  await page.getByTestId('trip-create-submit').click();
  await expect(page.getByTestId('trip-list')).toContainText(past.title);
  await expect(page.getByRole('button', { name: /^과거 \d+$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('trip-create-title')).toBeHidden();
});
