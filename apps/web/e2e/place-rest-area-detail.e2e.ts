import type { Route } from '@playwright/test';
import { expect, test, type Locator, type Page } from './fixtures';
import { expectFoodPicks, menuFood } from './rest-menu-fixture';

/*
 * 고속도로 휴게소 장소 상세 브라우저 회귀(소유자 결정 2026-12-02) — 지도 '휴게소' 분류 칩으로 고른 휴게소 장소를 열면
 * 상세 시트(`FeatureDetailCardBody` → `TransportPlaceInsights` → `RestAreaPlaceInsights`)에 방향별 주유소 유가(휘발유·
 * 경유·LPG, 관측 시각, 늦은 갱신 안내), 편의시설, 먹거리 요약이 붙는다. 값은 카드의 `transport_ref.state_feature_id`
 * (Map #1604)로 부르는 PinVi `/transport/rest-areas/{id}`(Transport 직결)에서 온다.
 *
 * - 응답은 목록 모양이다(Map ADR-136 — 양방향 휴게소는 방향마다 주유소 한 곳). 서버가 옛 단일 객체도 목록으로 편다.
 * - 꺼진 배포(`rest_area_insights_available=false`)·`transport_ref`가 없는 카드는 예전 카드 그대로이고 휴게소 요청이 0건이다
 *   (이름·좌표 매칭 폴백 `/by-place`는 T-REST-AREA-REF ②로 걷었다 — 그 주소로 가는 요청도 0건이어야 한다).
 * - 404(이어진 휴게소 없음)는 칸이 없고 기본 카드가 남는다. 503은 "다시 시도".
 * - 시트는 실지도 canvas가 있어야 마커를 누를 수 있어 `test:e2e:map-canvas`(이름 접두어 "휴게소 장소 상세 시트")에서만 돈다.
 *
 * PinVi API는 `page.route`로 대신한다(서버 투영은 api `test_rest_area_place_api.py`가 고정한다).
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const userId = '22222222-2222-4222-8222-222222222222';
const ID = 'feature-detail-card-body';
const SECTION = `${ID}-rest-area`;
const REST_AREA_CHIP = 'map-group-chip-06040100';

/** 탐색 지도 기본 중심(서울시청) 근처 — 진입하자마자 화면 안. Map PG 휴게소 place(UUID id, 06040101). */
const REST_AREA = {
  feature_id: '0b9f6c1e-0000-4000-8000-00000000a001',
  kind: 'place',
  name: '평택휴게소',
  coord: { lon: 126.978, lat: 37.5665 },
  category: '06040101',
  category_label: '고속도로 휴게소',
  marker_color: 'P-06',
  marker_icon: 'fast-food',
};

const iso = (minutesFromNow: number) =>
  new Date(Date.now() + minutesFromNow * 60_000).toISOString();

const freshness = (dataset: string, stale = false) => ({
  source_collected_at: iso(-30),
  loaded_at: iso(-20),
  age_seconds: 1200,
  max_age_seconds: 172800,
  stale,
  dataset,
});

/**
 * `/transport/rest-areas/{state_feature_id}` 응답(`TransportDetailResponse`). 휴게소 항목의 `fuel_prices`는
 * 방향별 주유소 둘(목록 모양, Map ADR-136) — 실제 원천 행: 괄호가 이름 가운데에 오고 원천 direction은 괄호와 어긋난다
 * (평택(평택)주유소의 direction "제천"). 표시 이름 "평택 방향"은 웹이 마지막 괄호에서 만든다(`@pinvi/domain`, #848).
 */
function restAreaBody({
  fuel_prices,
  ...overrides
}: Record<string, unknown> & { fuel_prices?: unknown } = {}) {
  return {
    item: {
      layer: 'rest_area',
      feature_id: 'f_global_p_0123456789abcdef',
      category: '06040101',
      marker_icon: 'fast-food',
      marker_color: 'P-06',
      coord: REST_AREA.coord,
      name: '평택휴게소',
      address: { road: null, jibun: null },
      route_name: '경부선',
      direction: null,
      phone: '031-000-0000',
      has_gas_station: true,
      has_lpg_station: true,
      has_ev_charger: false,
      fuel_prices: fuel_prices ?? [
        {
          service_area_name: '평택(평택)주유소',
          direction: '제천',
          oil_company: 'GS칼텍스',
          gasoline_price: 1689,
          diesel_price: 1579,
          lpg_price: null,
          observed_at: iso(-60),
        },
        {
          service_area_name: '평택(제천)주유소',
          direction: '평택',
          oil_company: 'S-OIL',
          gasoline_price: 1695,
          diesel_price: null,
          lpg_price: 1049,
          observed_at: iso(-90),
        },
      ],
    },
    freshness: freshness('transport.rest_areas'),
    fuel_price_freshness: freshness('transport.rest_area_fuel_prices', true),
    food: {
      rest_area_name: '평택휴게소',
      std_rest_code: '000123',
      route_name: '경부선',
      menu_count: 41,
      price_min: 3500,
      price_median: 9000,
      price_max: 15000,
      featured: [
        { name: '평택 우동', price: 7500, tags: ['best'], season: 'all_year' },
        { name: '한우국밥', price: 13000, tags: ['premium'], season: null },
      ],
      seasonal: [],
      menu_updated_on: '2026-11-20',
      source_collected_at: iso(-600),
      attribution: '한국도로공사',
    },
    ...overrides,
  };
}

interface Override {
  status?: number;
  code?: string;
  retryAfter?: string;
  body?: Record<string, unknown>;
}

async function json(page: Page, re: RegExp, data: (url: URL) => unknown) {
  await page.route(re, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: data(new URL(request.url())) }),
    });
  });
}

async function fulfill(route: Route, override: Override | undefined): Promise<void> {
  if (override?.status && override.status >= 400) {
    await route.fulfill({
      status: override.status,
      contentType: 'application/json',
      headers: override.retryAfter
        ? { 'Retry-After': override.retryAfter, 'Access-Control-Expose-Headers': 'Retry-After' }
        : {},
      body: JSON.stringify({ error: { code: override.code ?? 'ERROR', message: 'x' } }),
    });
    return;
  }
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ data: restAreaBody(override?.body) }),
  });
}

/**
 * 휴게소 요청 기록 — 배열은 걷은 이름 매칭 폴백(`/by-place`)으로 간 요청(늘 0건이어야 한다), `.state`는 상태 id 경로
 * (`/rest-areas/{id}`, Map #1604 transport_ref). `override.current`를 시험 도중 바꾸면 다음 요청부터 반영된다.
 */
async function mockRoutes(
  page: Page,
  card: Record<string, unknown>,
  override: { current?: Override } = {},
): Promise<URLSearchParams[] & { state: string[] }> {
  const calls: URLSearchParams[] & { state: string[] } = Object.assign([], { state: [] });
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: userId }));
  await json(page, /.*\/auth\/me$/, () => ({ user_id: userId }));
  await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, () => ({
    kind: 'place',
    feature_id: REST_AREA.feature_id,
    name: REST_AREA.name,
    coord: REST_AREA.coord,
    category: REST_AREA.category,
    category_label: REST_AREA.category_label,
    address_line: '경기 평택시 경부고속도로',
    introduction: null,
    visit_guide: null,
    ...card,
  }));
  await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
    items: [REST_AREA],
    clusters: [],
    cluster_unit: 'individual',
    zoom: 15,
    bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.2, lat_max: 37.7 },
  }));
  await json(page, /.*\/weather\/markers-in-bounds(\?.*)?$/, () => ({
    items: [],
    zoom: 15,
    bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.2, lat_max: 37.7 },
  }));
  // 시트의 장소 날씨 — 이 검사는 휴게소 칸만 보므로 일시 오류로 답한다(날씨 칸은 degrade).
  await page.route(/.*\/features\/[^/?]+\/weather(\?.*)?$/, (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'upstream_unavailable', message: '잠시 후 다시' } }),
    }),
  );
  await page.route(/.*\/transport\/rest-areas\/by-place\?.*$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    calls.push(new URL(request.url()).searchParams);
    await fulfill(route, override.current);
  });
  await page.route(/.*\/transport\/rest-areas\/f_[A-Za-z0-9_-]+$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    calls.state.push(new URL(request.url()).pathname.split('/').at(-1) ?? '');
    await fulfill(route, override.current);
  });
  return calls;
}

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

/** '휴게소' 칩 → 휴게소 마커 → 팝업 → "상세보기". */
async function openRestAreaSheet(page: Page): Promise<Locator> {
  await page.goto('/map');
  canvasOnly();
  const chip = page.getByTestId(REST_AREA_CHIP);
  await expect(chip).toHaveText('휴게소');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  const marker = page.locator(
    `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${REST_AREA.feature_id}"]`,
  );
  await expect(marker).toBeVisible({ timeout: 20_000 });
  await marker.click();
  const popup = page.getByTestId('feature-map-popup');
  await expect(popup).toBeVisible();
  await popup.getByTestId('feature-map-detail-open').click();
  const sheet = page.getByTestId('feature-detail-modal');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId(ID)).toBeVisible();
  return sheet;
}

const REST_AREA_REF = {
  kind: 'rest_area',
  natural_key: '평택(평택)::::',
  state_feature_id: 'f_global_p_0123456789abcdef',
  std_rest_code: '000123',
};
const ON = { rest_area_insights_available: true, transport_ref: REST_AREA_REF };

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('휴게소 장소 상세 시트 — 방향별 유가·먹거리(2026-12-02)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('휴게소 장소 상세 시트 — 휴게소 칩 → 평택휴게소(transport_ref 상태 id): 방향별 원 단위 유가, 관측 시각, 늦은 갱신, 편의시설, 먹거리', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, ON);
    const sheet = await openRestAreaSheet(page);
    // 주소는 이름 아래와 정보 줄에 한 번씩 나온다.
    await expect(sheet.getByTestId('feature-detail-modal-subtitle')).toHaveText(
      '경기 평택시 경부고속도로',
    );
    await expect(sheet.getByText('경기 평택시 경부고속도로', { exact: true })).toHaveCount(2);
    const section = sheet.getByTestId(SECTION);
    await expect(section).toHaveAttribute('data-state', 'ok');
    await expect(sheet.getByRole('region', { name: '휴게소 주유·먹거리' })).toBeVisible();

    const stations = section.getByTestId(`${SECTION}-fuel-station`);
    await expect(stations).toHaveCount(2);
    await expect(stations.nth(0).getByTestId(`${SECTION}-fuel-station-title`)).toHaveText(
      '평택 방향',
    );
    await expect(stations.nth(1).getByTestId(`${SECTION}-fuel-station-title`)).toHaveText(
      '제천 방향',
    );
    // 판매 중인 유종만, `1,689원/L`.
    const busan = stations.nth(0).getByTestId('transport-fuel-price');
    await expect(busan).toHaveCount(2);
    await expect(busan.nth(0)).toContainText('휘발유');
    await expect(busan.nth(0)).toContainText('1,689원/L');
    await expect(busan.nth(1)).toContainText('경유');
    const seoul = stations.nth(1).getByTestId('transport-fuel-price');
    await expect(seoul).toHaveCount(2);
    await expect(seoul.nth(1)).toContainText('LPG');
    await expect(seoul.nth(1)).toContainText('1,049원/L');
    await expect(stations.nth(0)).toContainText('GS칼텍스');
    await expect(stations.nth(0).getByTestId(`${SECTION}-fuel-station-observed`)).toContainText(
      '기준',
    );
    await expect(section.getByTestId(`${SECTION}-fuel-stale`)).toContainText('늦게 갱신');

    const amenities = section.getByTestId(`${SECTION}-amenities`);
    await expect(amenities).toContainText('경부선');
    await expect(amenities.locator('[data-amenity="lpg"]')).toContainText('있음');
    await expect(amenities.locator('[data-amenity="ev"]')).toContainText('없음');

    const food = section.getByTestId(`${SECTION}-food`);
    await expect(food.getByTestId('rest-area-food-featured')).toContainText('평택 우동');
    await expect(food.getByTestId('rest-area-food-price-range')).toContainText('메뉴 41개');
    await expect(food.getByTestId('rest-area-food-source')).toContainText('한국도로공사');

    // 상태 id로 한 번만 부른다(장소 UUID는 보내지 않는다 — transport 상태 id와 다른 이름공간). 이름 매칭은 없다.
    expect(calls.state).toEqual([REST_AREA_REF.state_feature_id]);
    expect(calls).toHaveLength(0);
  });

  test('휴게소 장소 상세 시트 — transport_ref가 없는 카드는 칸 없이 기본 카드, 이름 매칭 요청 0건', async ({
    page,
  }) => {
    // 옛 서버가 플래그를 true로 줘도 키가 없으면 이름·좌표로 찾지 않는다(T-REST-AREA-REF ②).
    const calls = await mockRoutes(page, { rest_area_insights_available: true });
    const sheet = await openRestAreaSheet(page);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(calls).toHaveLength(0);
    expect(calls.state).toHaveLength(0);
    await expect(sheet.getByTestId(SECTION)).toHaveCount(0);
  });

  test('휴게소 장소 상세 시트 — 꺼진 배포는 예전 카드 그대로, 휴게소 요청 0건', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, { rest_area_insights_available: false });
    const sheet = await openRestAreaSheet(page);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(calls).toHaveLength(0);
    expect(calls.state).toHaveLength(0);
    await expect(sheet.getByTestId(SECTION)).toHaveCount(0);
  });

  test('휴게소 장소 상세 시트 — 이어진 휴게소 없음(404)은 칸 없이 기본 카드, 유가 없음은 안내 한 줄', async ({
    page,
  }) => {
    const override: { current?: Override } = {
      current: { status: 404, code: 'TRANSPORT_FEATURE_NOT_FOUND' },
    };
    const calls = await mockRoutes(page, ON, override);
    const sheet = await openRestAreaSheet(page);
    await expect.poll(() => calls.state.length).toBe(1);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await expect(sheet.getByTestId(SECTION)).toHaveCount(0);

    // 다시 열면(새 요청) 유가가 빈 목록인 휴게소 — 칸은 있고 안내 한 줄, 먹거리는 그대로.
    override.current = { body: { fuel_prices: [], fuel_price_freshness: null } };
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('feature-detail-modal')).toBeHidden();
    // 닫힌 상세의 방문 기록이 치워지고 지도 팝업의 것만 남은 뒤에 옮긴다. 정리 중에 옮기면 그 이동이 끊긴다.
    await expect
      .poll(() =>
        page.evaluate(
          () => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0,
        ),
      )
      .toBe(1);
    const reopened = await openRestAreaSheet(page);
    const section = reopened.getByTestId(SECTION);
    await expect(section.getByTestId(`${SECTION}-fuel-empty`)).toContainText('주유소 유가');
    await expect(section.getByTestId(`${SECTION}-fuel-station`)).toHaveCount(0);
    await expect(section.getByTestId(`${SECTION}-fuel-stale`)).toHaveCount(0);
    await expect(section.getByTestId(`${SECTION}-food`)).toBeVisible();
  });

  test('휴게소 장소 상세 시트 — 503은 다시 시도(잠김 뒤 다시 부름)', async ({ page }) => {
    const override: { current?: Override } = {
      current: { status: 503, code: 'TRANSPORT_UNAVAILABLE', retryAfter: '2' },
    };
    const calls = await mockRoutes(page, ON, override);
    const sheet = await openRestAreaSheet(page);
    const error = sheet.getByTestId(`${SECTION}-error`);
    await expect(error).toContainText('휴게소 정보를 잠시 불러올 수 없습니다');
    const retry = error.getByRole('button', { name: /다시 시도/ });
    await expect(retry).toBeDisabled();
    override.current = undefined;
    await expect(retry).toBeEnabled({ timeout: 5_000 });
    await retry.click();
    await expect(sheet.getByTestId(`${SECTION}-fuel-station`)).toHaveCount(2);
    expect(calls.state).toHaveLength(2);
    expect(calls).toHaveLength(0);
  });
});

test.describe('휴게소 장소 상세 시트 — 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('휴게소 장소 상세 시트 — AI 추천 메뉴와 전체 메뉴를 구분한다', async ({
    page,
  }, testInfo) => {
    await mockRoutes(page, ON, { current: { body: { food: menuFood } } });
    const sheet = await openRestAreaSheet(page);
    await expectFoodPicks(sheet, testInfo);
  });

  test('휴게소 장소 상세 시트 — 390px 시트가 가로로 넘치지 않는다', async ({ page }) => {
    await mockRoutes(page, ON);
    const sheet = await openRestAreaSheet(page);
    await expect(sheet.getByTestId(`${SECTION}-fuel-station`)).toHaveCount(2);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test('빈 장소 본문에는 안내문 없이 외부 조회 버튼만 남긴다', async ({ page }) => {
  await mockRoutes(page, { address_line: null, coord: null, category_label: null });
  const sheet = await openRestAreaSheet(page);
  await expect(sheet.getByTestId(ID)).toHaveText('카카오·네이버');
  await expect(sheet.getByRole('button', { name: '카카오·네이버에서 더 보기' })).toBeVisible();
  await expect(sheet.getByRole('region', { name: '지도 앱' })).toHaveCount(0);
});
