import { expect, test, type Page } from './fixtures';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

const FRESHNESS = {
  source_collected_at: '2026-10-23T09:00:00+09:00',
  loaded_at: '2026-10-23T09:05:00+09:00',
  age_seconds: 600,
  max_age_seconds: 172800,
  stale: false,
};

async function mockMapReads(page: Page) {
  // 캔버스가 로드되면 기본 날씨와 활성화한 교통 레이어도 현재 영역을 조회한다.
  await page.route(/\/weather\/markers-in-bounds\?/, (route) =>
    route.fulfill({
      json: {
        data: {
          items: [],
          zoom: 12,
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
        },
      },
    }),
  );
  await page.route(/\/transport\/markers-in-bounds\?/, (route) =>
    route.fulfill({
      json: {
        data: {
          bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
          zoom: 12,
          layers: [
            {
              layer: 'fuel_station',
              status: 'unavailable',
              reason: 'NOT_LOADED',
              freshness: null,
              truncated: false,
              items: [],
            },
          ],
        },
      },
    }),
  );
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
}

async function mockTransportStatus(page: Page, enabled: boolean) {
  await page.route(/.*\/transport\/status$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: enabled
          ? {
              enabled: true,
              layers: [
                { layer: 'fuel_station', available: false, reason: 'NOT_LOADED', freshness: null },
                { layer: 'rest_area', available: true, reason: null, freshness: FRESHNESS },
                { layer: 'highway_incident', available: true, reason: null, freshness: FRESHNESS },
                { layer: 'airport', available: true, reason: null, freshness: FRESHNESS },
              ],
            }
          : { enabled: false, layers: [] },
      }),
    });
  });
}

// ADR-076 — 교통 정보 레이어 컨트롤은 기능이 켜져 있을 때만 보인다.
test('교통 정보가 켜져 있으면 레이어 토글이 보이고 적재 전 레이어를 알린다', async ({ page }) => {
  await mockMapReads(page);
  await mockTransportStatus(page, true);

  await page.goto('/map');

  // 2026-11-29: 탐색 지도의 교통 레이어는 검색창 아래 칩 줄의 토글 칩이다(여행 지도는 체크박스 패널 그대로).
  // 공항·휴게소는 없다(경로·영역도 2026-11-27 제거).
  const chips = page.getByTestId('map-filter-chips');
  await expect(chips).toBeVisible();
  const layerChips = chips.getByRole('group', { name: '지도 레이어 표시' }).getByRole('button');
  await expect(layerChips).toHaveText(['졸음쉼터', '주차·충전·뱃길 검색', '주유소', '교통 돌발']);
  await expect(page.getByTestId('transport-layer-toggle-airport')).toHaveCount(0);
  await expect(page.getByTestId('transport-layer-toggle-rest_area')).toHaveCount(0);
  // 켠 레이어가 없으면 상태 카드도 없다.
  await expect(page.getByTestId('map-layer-status')).toHaveCount(0);
  const fuel = page.getByTestId('transport-layer-toggle-fuel_station');
  await expect(fuel).toHaveAttribute('aria-pressed', 'false');
  await fuel.click();
  await expect(fuel).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('map-layer-status')).toBeVisible();
  // 상태 응답에서 주유소는 NOT_LOADED — 켜면 준비 중이라고 알린다.
  await expect(page.getByTestId('transport-layer-state-fuel_station')).toContainText(
    '정보를 준비하고 있어요. 잠시 후 다시 시도해 주세요.',
  );
});

test('교통 정보가 꺼져 있으면 지도 화면은 지금과 같다', async ({ page }) => {
  await mockMapReads(page);
  await mockTransportStatus(page, false);

  await page.goto('/map');

  await expect(page.getByTestId('feature-map')).toBeVisible();
  // 교통 칩은 없고 분류 칩만 남는다.
  const chips = page.getByTestId('map-filter-chips');
  await expect(chips.getByRole('group', { name: '장소 분류' })).toBeVisible();
  await expect(chips.getByRole('group', { name: '지도 레이어 표시' })).toHaveCount(0);
  await expect(page.getByTestId('map-layer-status')).toHaveCount(0);
  await expect(page.getByTestId('transport-layer-toggle-fuel_station')).toHaveCount(0);
  await expect(page.getByTestId('transport-layer-toggle-highway_incident')).toHaveCount(0);
});

test('390px에서 졸음쉼터를 전환하고 주차 검색을 닫으면 검색 버튼으로 돌아온다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockMapReads(page);
  await mockTransportStatus(page, true);
  await page.route(/\/transport\/mobility\/(shelters|parking)\?/, async (route) => {
    const url = new URL(route.request().url());
    const dataset = url.pathname.split('/').at(-1);
    await route.fulfill({
      json: { data: { dataset, items: [], has_more: false, collected_at: FRESHNESS.loaded_at } },
    });
  });
  await page.goto('/map');
  const chips = page.getByTestId('map-filter-chips');
  const shelter = chips.getByRole('button', { name: '졸음쉼터' });
  await shelter.click();
  await expect(shelter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('화면 안에 졸음쉼터가 없습니다')).toBeVisible();
  await chips.getByRole('button', { name: '전체', exact: true }).click();
  await expect(shelter).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('화면 안에 졸음쉼터가 없습니다')).toHaveCount(0);

  const open = chips.getByRole('button', { name: '주차·충전·뱃길 검색' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '전국 주차·충전·뱃길 검색' });
  await expect(dialog.getByText('검색 결과가 없습니다.')).toBeVisible();
  await dialog.getByRole('textbox', { name: '이름 또는 주소' }).fill('서울역');
  const query = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname.endsWith('/transport/mobility/parking') && url.searchParams.get('q') === '서울역'
    );
  });
  await dialog.getByRole('button', { name: '검색', exact: true }).click();
  await query;
  await expect(dialog.getByText('검색 결과가 없습니다.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});
