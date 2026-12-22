import type { Route } from '@playwright/test';
import { expect, test, type Locator, type Page } from './fixtures';
import { expectFoodPicks, menuFood } from './rest-menu-fixture';

/*
 * 주유소 장소 상세 브라우저 회귀(Map #1639 `transport_ref.kind="fuel_station"`) — 통합 검색으로 고른 주유소(PG place,
 * UUID id, 06020000)를 열면 상세 시트(`FeatureDetailCardBody` → `TransportPlaceInsights` → `FuelStationPlaceInsights`)에
 * 교통 레이어 주유소 시트와 같은 유가 본문(상표·유종별 원/L·편의시설)이 붙는다. 값은 카드의
 * `transport_ref.state_feature_id`로 부르는 PinVi `/transport/fuel-stations/{id}`(Transport 직결)에서 온다.
 *
 * - 장소 UUID로는 부르지 않는다(교통 상태 id와 다른 이름공간).
 * - 꺼진 배포(`fuel_station_insights_available=false`)·`transport_ref`가 없는 카드(Map #1639 전)는 예전 카드 그대로이고
 *   주유소 요청이 0건이다.
 * - 404는 칸이 없고 기본 카드가 남는다.
 * - 시트는 지도 popup → "상세보기"로 열려 `test:e2e:map-canvas`(이름 접두어 "주유소 장소 상세 시트")에서만 돈다.
 *
 * PinVi API는 `page.route`로 대신한다(서버 투영은 api `test_feature_detail.py`가 고정한다).
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const userId = '22222222-2222-4222-8222-222222222222';
const ID = 'feature-detail-card-body';
const SECTION = `${ID}-fuel-station`;

/** 탐색 지도 기본 중심(서울시청) 근처. Map PG 주유소 place(UUID id, 06020000). */
const FUEL_PLACE = {
  feature_id: '0b9f6c1e-0000-4000-8000-00000000f001',
  kind: 'place',
  name: 'SK 세종대로주유소',
  coord: { lon: 126.978, lat: 37.5665 },
  category: '06020000',
  category_label: '주유소',
  marker_color: 'P-08',
  marker_icon: 'fuel',
};

const FUEL_STATION_REF = {
  kind: 'fuel_station',
  natural_key: 'A0017055',
  state_feature_id: 'f_global_p_3c0c2820e96d28d3',
};
const ON = { fuel_station_insights_available: true, transport_ref: FUEL_STATION_REF };

const iso = (minutesFromNow: number) =>
  new Date(Date.now() + minutesFromNow * 60_000).toISOString();

/** `/transport/fuel-stations/{state_feature_id}` 응답 — 교통 레이어 시트와 같은 `TransportDetailResponse`. */
function fuelBody() {
  return {
    item: {
      layer: 'fuel_station',
      feature_id: FUEL_STATION_REF.state_feature_id,
      natural_key: FUEL_STATION_REF.natural_key,
      category: '06020000',
      marker_icon: 'fuel',
      marker_color: 'P-08',
      coord: FUEL_PLACE.coord,
      name: FUEL_PLACE.name,
      address: { road: '서울 중구 세종대로 110', jibun: null },
      brand_code: 'SKE',
      brand_name: 'SK에너지',
      phone: '02-000-0000',
      is_self: true,
      source_last_seen_at: iso(-30),
      prices: [
        { product_key: 'gasoline', product_code: 'B027', price: 1700, collected_at: iso(-30) },
        { product_key: 'diesel', product_code: 'D047', price: 1550, collected_at: iso(-30) },
      ],
    },
    freshness: {
      source_collected_at: iso(-30),
      loaded_at: iso(-20),
      age_seconds: 1200,
      max_age_seconds: 172800,
      stale: false,
    },
    // transport 직결(가격 비교·추이)은 이 회귀의 관심 밖 — 예전 본문으로 고정한다.
    fuel_insights_available: false,
    food: { ...menuFood, paired_distance_m: 55 },
  };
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

async function fulfillFuel(route: Route, status: number | undefined): Promise<void> {
  if (status && status >= 400) {
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'TRANSPORT_FEATURE_NOT_FOUND', message: 'x' } }),
    });
    return;
  }
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ data: fuelBody() }),
  });
}

/** 주유소 상세 요청의 경로 끝(id) 기록 — 상태 id 경로와 장소 UUID 경로를 함께 받는다. */
async function mockRoutes(
  page: Page,
  card: Record<string, unknown>,
  status?: number,
): Promise<string[]> {
  const calls: string[] = [];
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: userId }));
  await json(page, /.*\/auth\/me$/, () => ({ user_id: userId }));
  await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, () => ({
    kind: 'place',
    feature_id: FUEL_PLACE.feature_id,
    name: FUEL_PLACE.name,
    coord: FUEL_PLACE.coord,
    category: FUEL_PLACE.category,
    category_label: FUEL_PLACE.category_label,
    address_line: '서울 중구 세종대로 110',
    introduction: null,
    visit_guide: null,
    ...card,
  }));
  // 지도 장소 표면은 주유소 계층을 뺀다(Map 선택자 exclude) — 지도에는 아무것도 없고 검색으로만 고른다.
  await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
    items: [],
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
  await json(page, /.*\/search(\?.*)?$/, () => ({
    results: [{ source: 'feature', ...FUEL_PLACE }],
    degraded_sources: [],
  }));
  // 시트의 장소 날씨 — 이 검사는 주유소 칸만 보므로 일시 오류로 답한다(날씨 칸은 degrade).
  await page.route(/.*\/features\/[^/?]+\/weather(\?.*)?$/, (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'upstream_unavailable', message: '잠시 후 다시' } }),
    }),
  );
  await page.route(/.*\/transport\/fuel-stations\/[A-Za-z0-9_-]+$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    calls.push(new URL(request.url()).pathname.split('/').at(-1) ?? '');
    await fulfillFuel(route, status);
  });
  return calls;
}

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

/** 통합 검색 → 주유소 결과 → popup → "상세보기". */
async function openFuelSheetFromSearch(page: Page): Promise<Locator> {
  await page.goto('/map');
  canvasOnly();
  const search = page.getByTestId('map-search');
  await search.getByRole('textbox', { name: '장소·주소 검색' }).fill('세종대로주유소');
  await search.getByTestId('map-search-result-feature').first().click();
  const popup = page.getByTestId('feature-map-popup');
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute('data-feature-id', FUEL_PLACE.feature_id);
  await popup.getByTestId('feature-map-detail-open').click();
  const sheet = page.getByTestId('feature-detail-modal');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId(ID)).toBeVisible();
  return sheet;
}

test.describe('주유소 장소 상세 시트 — 검색으로 연 주유소의 유가(Map #1639)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('주유소 장소 상세 시트 — 검색 → 주유소(transport_ref 상태 id): 상표·유종별 원 단위 가격', async ({
    page,
  }, testInfo) => {
    const calls = await mockRoutes(page, ON);
    const sheet = await openFuelSheetFromSearch(page);
    const section = sheet.getByTestId(SECTION);
    await expect(section).toHaveAttribute('data-state', 'ok');
    await expect(sheet.getByRole('region', { name: '주유소 유가' })).toBeVisible();
    await expect(section.getByTestId('fuel-brand')).toContainText('SK에너지');
    const rows = section.getByTestId('transport-fuel-price');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('휘발유');
    await expect(rows.nth(0)).toContainText('1,700원/L');
    await expect(rows.nth(1)).toContainText('경유');
    await expect(section.getByRole('heading', { name: '평택휴게소 먹거리' })).toBeVisible();
    await expectFoodPicks(section, testInfo);
    // 상태 id로 한 번만 부른다 — 장소 UUID는 보내지 않는다.
    expect(calls).toEqual([FUEL_STATION_REF.state_feature_id]);
  });

  test('주유소 장소 상세 시트 — transport_ref가 없는 카드(Map #1639 전)는 칸 없이 기본 카드, 주유소 요청 0건', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, { fuel_station_insights_available: true });
    const sheet = await openFuelSheetFromSearch(page);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(calls).toHaveLength(0);
    await expect(sheet.getByTestId(SECTION)).toHaveCount(0);
  });

  test('주유소 장소 상세 시트 — 꺼진 배포는 예전 카드 그대로, 주유소 요청 0건', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, {
      fuel_station_insights_available: false,
      transport_ref: FUEL_STATION_REF,
    });
    const sheet = await openFuelSheetFromSearch(page);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(calls).toHaveLength(0);
    await expect(sheet.getByTestId(SECTION)).toHaveCount(0);
  });

  test('주유소 장소 상세 시트 — 유가 자료에 오래 없는 주유소는 운영 여부 확인 필요를 보인다', async ({
    page,
  }) => {
    await mockRoutes(page, { ...ON, operation_unconfirmed: true });
    const sheet = await openFuelSheetFromSearch(page);
    await expect(sheet.getByText('운영 여부 확인 필요')).toBeVisible();
  });

  test('주유소 장소 상세 시트 — 상태 없음(404)은 칸 없이 기본 카드', async ({ page }) => {
    const calls = await mockRoutes(page, ON, 404);
    const sheet = await openFuelSheetFromSearch(page);
    await expect.poll(() => calls.length).toBe(1);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await expect(sheet.getByTestId(SECTION)).toHaveCount(0);
  });
});
