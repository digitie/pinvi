import { expect, test, type Page } from './fixtures';

/**
 * 주유소·교통 돌발 마커와 상세 — kor-travel-transport 유가 지도와 같은 모양(소유자 요청 2026-11-27).
 *
 * - 주유소 마커: 상표 로고 칩 + 오른쪽 흰 가격 라벨("휘 1,650"), 판매하지 않는 유종은 라벨에도 없다.
 * - 교통 돌발 마커: 36px 원 배지.
 * - 화면 예산(22,000px²당 1곳)을 넘으면 묶음 거품, 안이면 펼친다.
 * - 상세: 판매 중인 유종만, `원/L`, 상표 로고. 가격 비교(ADR-086 — transport service export 직접): 전산보고 배지,
 *   유종별 등급 배지, 링 셋, 시군구 가격 분포 대화상자, 최근 30일 유가 그래프.
 *
 * 실제 MapLibre canvas가 있어야 마커가 붙는다(`test:e2e:map-canvas`). `PINVI_E2E_SHOT_DIR`을 주면 화면을 남긴다.
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const BBOX = { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 };
const CENTER = { lon: 126.978, lat: 37.5665 };
const FRESHNESS = {
  source_collected_at: '2026-10-23T09:00:00+09:00',
  loaded_at: '2026-10-23T09:05:00+09:00',
  age_seconds: 600,
  max_age_seconds: 172800,
  stale: false,
};
const BRANDS = [
  ['SKE', 'SK에너지'],
  ['GSC', 'GS칼텍스'],
  ['HDO', 'HD현대오일뱅크'],
  ['SOL', 'S-OIL'],
  ['RTO', '알뜰주유소'],
  ['ETC', '자가상표'],
] as const;

function station(index: number, lon: number, lat: number) {
  const [code, name] = BRANDS[index % BRANDS.length]!;
  const at = '2026-10-23T09:00:00+09:00';
  return {
    layer: 'fuel_station',
    feature_id: `f_e2e_fuel_${index}`,
    natural_key: `A${String(index).padStart(7, '0')}`,
    category: '06020000',
    marker_icon: 'fuel',
    marker_color: 'P-08',
    coord: { lon, lat },
    name: `${name.replace(/\s.*/, '')} 테스트${index}주유소`,
    address: { road: `서울 중구 세종대로 ${index + 1}`, jibun: null },
    brand_code: code,
    brand_name: name,
    phone: '02-000-0000',
    is_self: index % 2 === 0,
    is_24h: index % 3 === 0,
    has_carwash: true,
    has_cvs: index % 2 === 1,
    has_maintenance: false,
    lpg_available: false,
    source_last_seen_at: at,
    prices: [
      {
        product_key: 'gasoline',
        product_code: 'B027',
        product_name: '휘발유',
        price: 1650 + index,
        collected_at: at,
      },
      // 경유를 팔지 않는 주유소(첫 곳) — 라벨·상세 어디에도 없어야 한다.
      {
        product_key: 'diesel',
        product_code: 'D047',
        product_name: '경유',
        price: index === 0 ? null : 1540 + index,
        collected_at: at,
      },
      {
        product_key: 'lpg',
        product_code: 'K015',
        product_name: 'LPG',
        price: index === 0 ? 1100 : 0,
        collected_at: at,
      },
    ],
  };
}

const INCIDENT = {
  layer: 'highway_incident',
  feature_id: 'f_e2e_incident',
  category: '99000000',
  marker_icon: 'roadblock',
  marker_color: 'P-13',
  coord: { lon: CENTER.lon + 0.012, lat: CENTER.lat - 0.008 },
  title: '세종대로 사고',
  message: '2차로 사고 처리 중',
  incident_type: '사고',
  process_status: '처리중',
  route_no: '0010',
  route_name: '경부선',
  direction: '서울',
  point_name: '기흥IC',
  congestion_length: 1.5,
  occurred_at: '2026-10-23T08:40:00+09:00',
};

const SPARSE = [
  station(0, CENTER.lon, CENTER.lat),
  station(1, CENTER.lon - 0.014, CENTER.lat + 0.008),
  station(2, CENTER.lon + 0.016, CENTER.lat + 0.01),
];
// 시청 주변 0.04° 격자에 64곳 — 375px 화면 예산(11곳)과 데스크톱 예산(58곳)을 모두 넘는다.
const DENSE = Array.from({ length: 64 }, (_, i) =>
  station(i, CENTER.lon - 0.04 + (i % 8) * 0.0114, CENTER.lat - 0.025 + Math.floor(i / 8) * 0.007),
);

function comparison(scope: string, label: string, extra: Record<string, unknown> = {}) {
  return {
    scope,
    label,
    station_count: 12,
    minimum_price: 1600,
    average_price: 1661,
    maximum_price: 1780,
    price: 1650,
    difference: -11,
    percentile: 35,
    grade: 'B+',
    grade_label: '조금 싸요',
    sufficient: true,
    ...extra,
  };
}

/** transport `FuelPriceDistributionExport` 투영(PinVi `/transport/fuel-stations/opinet/{id}/price-distribution`). */
function distribution(stationId: string) {
  return {
    station_id: stationId,
    public_station_key: '128',
    station: {
      name: '테스트주유소',
      brand_code: 'SKE',
      brand_name: 'SK에너지',
      is_electronic: true,
      is_kpetro: true,
    },
    stale: false,
    distribution: {
      product_code: 'B027',
      generated_at: '2026-10-23T01:10:00Z',
      update_pending: false,
      minimum_sample: 3,
      sido_name: '서울',
      sigungu_name: '중구',
      grade_rule: [],
      sigungu: {
        scope: 'sigungu',
        label: '중구',
        station_count: 12,
        minimum_price: 1600,
        average_price: 1661,
        maximum_price: 1780,
        sufficient: true,
        bin_width: 50,
        histogram: [
          { start: 1600, end: 1650, count: 4 },
          { start: 1650, end: 1700, count: 5 },
          { start: 1700, end: 1750, count: 2 },
          { start: 1750, end: 1800, count: 1 },
        ],
        quantiles: [],
      },
      sido: null,
      nationwide: null,
      station: {
        price: 1650,
        sells_product: true,
        products: ['B027', 'K015'],
        comparisons: [
          comparison('sigungu', '중구'),
          comparison('sido', '서울', { grade: 'B', grade_label: '평범해요', difference: -3 }),
          comparison('nationwide', '전국', {
            grade: 'C',
            grade_label: '조금 비싸요',
            difference: 8,
          }),
        ],
        product_grades: [
          { ...comparison('sigungu', '중구'), product_code: 'B027' },
          {
            ...comparison('sigungu', '중구', { grade: 'A', grade_label: '싸요' }),
            product_code: 'K015',
          },
        ],
      },
    },
  };
}

function trend(stationId: string) {
  const items = Array.from({ length: 30 }, (_, day) => ({
    product_code: 'B027',
    observed_at: new Date(Date.now() - day * 86_400_000).toISOString(),
    price: 1650 + (day % 5) * 4,
  }));
  return { station_id: stationId, stale: false, truncated: false, items };
}

async function mockRoutes(page: Page, stations: ReturnType<typeof station>[]) {
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: { items: [], clusters: [], cluster_unit: 'individual', zoom: 12, bbox: BBOX },
      }),
    });
  });
  await page.route(/.*\/weather\/markers-in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { items: [], zoom: 12, bbox: BBOX } }),
    });
  });
  await page.route(/.*\/transport\/status$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          enabled: true,
          layers: [
            { layer: 'fuel_station', available: true, reason: null, freshness: FRESHNESS },
            { layer: 'highway_incident', available: true, reason: null, freshness: FRESHNESS },
          ],
        },
      }),
    });
  });
  await page.route(/.*\/transport\/markers-in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const layers = (new URL(request.url()).searchParams.get('layers') ?? '')
      .split(',')
      .filter(Boolean);
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          bbox: BBOX,
          zoom: 12,
          layers: layers.map((layer) => ({
            layer,
            status: 'ok',
            reason: null,
            freshness: FRESHNESS,
            truncated: false,
            items:
              layer === 'fuel_station' ? stations : layer === 'highway_incident' ? [INCIDENT] : [],
          })),
        },
      }),
    });
  });
  await page.route(/.*\/transport\/fuel-stations\/[^/?]+(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const id = new URL(request.url()).pathname.split('/').pop();
    const item = stations.find((s) => s.feature_id === id) ?? stations[0];
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { item, freshness: FRESHNESS, fuel_insights_available: true } }),
    });
  });
  await page.route(
    /.*\/transport\/fuel-stations\/opinet\/[^/?]+\/price-(distribution|history)(\?.*)?$/,
    async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      const parts = new URL(request.url()).pathname.split('/');
      const kind = parts.pop();
      const id = parts.pop() ?? '';
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: kind === 'price-distribution' ? distribution(id) : trend(id),
        }),
      });
    },
  );
  await page.route(/.*\/transport\/highway-incidents\/[^/?]+(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { item: INCIDENT, freshness: FRESHNESS } }),
    });
  });
}

async function shot(page: Page, name: string) {
  const dir = process.env.PINVI_E2E_SHOT_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
}

/** 탐색 지도 교통 레이어는 칩 줄의 토글 칩이다(2026-11-29) — 눌러 켜고 켜졌는지 확인한다. */
async function pressChip(page: Page, testId: string) {
  const chip = page.getByTestId(testId);
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
}

const fuelMarker = (page: Page, id: string) =>
  page.locator(`.maplibregl-marker[data-interaction-id="transport:fuel_station:${id}"]`);

for (const viewport of [
  { name: '320', width: 320, height: 640 },
  { name: '375', width: 375, height: 812 },
  { name: 'desktop', width: 1440, height: 900 },
]) {
  test(`주유소 마커는 transport식 로고 칩 + 가격 라벨이고 상세는 판매 유종만 (${viewport.name})`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockRoutes(page, SPARSE);
    await page.goto('/map');
    await pressChip(page, 'transport-layer-toggle-fuel_station');
    await pressChip(page, 'transport-layer-toggle-highway_incident');
    // 탐색 지도의 돌발 목록도 여행 지도처럼 접혀 있다가 '교통 돌발' 줄(▾)로 편다 — 지도를 덮지 않게(적대 리뷰
    // 2026-11-30). 접힘·펼침을 고정한 뒤 다시 접어 아래 마커 검사를 가리지 않게 한다.
    const incidentToggle = page.getByTestId('transport-incident-toggle');
    await expect(incidentToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('transport-incident-list')).toHaveCount(0);
    await incidentToggle.click();
    await expect(page.getByTestId('transport-incident-list')).toBeVisible();
    await incidentToggle.click();
    await expect(page.getByTestId('transport-incident-list')).toHaveCount(0);

    const first = fuelMarker(page, SPARSE[0]!.feature_id);
    await expect(first).toBeVisible({ timeout: 20_000 });
    // 예산 안 — 묶지 않고 세 곳 모두 펼친다.
    await expect(page.getByTestId('fuel-station-marker')).toHaveCount(3);
    await expect(page.locator('.maplibregl-marker[data-is-cluster="true"]')).toHaveCount(0);
    const chip = first.getByTestId('fuel-station-marker');
    const box = (await chip.boundingBox())!;
    // 로고 60×36 + 양쪽 안쪽 여백 각 2px + 테두리 각 1px.
    expect(Math.round(box.width)).toBe(66);
    expect(Math.round(box.height)).toBe(42);
    const label = first.getByTestId('fuel-station-marker-price');
    // 첫 곳은 경유를 팔지 않는다 — 라벨에 경유 줄이 없다(LPG는 판다).
    await expect(label).toHaveText('휘 1,650\nLPG 1,100');
    await expect(first).toHaveAttribute('aria-label', /휘발유 1,650원, LPG 1,100원 상세 보기$/);
    // 교통 돌발은 36px 원 배지.
    const incident = page.locator(
      '.maplibregl-marker[data-interaction-id="transport:highway_incident:f_e2e_incident"]',
    );
    const dot = incident.getByTestId('circle-place-marker-dot');
    await expect(dot).toBeVisible();
    expect(Math.round((await dot.boundingBox())!.width)).toBe(36);
    await shot(page, `fuel-markers-sparse-${viewport.name}`);

    // 320px에서는 펼친 레이어 패널이 지도 가운데를 덮어 포인터로 못 누른다 — 키보드(role=button)로 연다. 넓은 화면은 포인터 경로(라벨은 pointer-events:none)를 검증한다.
    if (viewport.width < 375) {
      await first.focus();
      await page.keyboard.press('Enter');
    } else {
      await chip.click();
    }
    // 누른 마커는 선택 상태다(칩 바깥 outline).
    await expect(first).toHaveAttribute('data-selected', 'true');
    const prices = page.getByTestId('transport-fuel-prices');
    await expect(prices).toBeVisible();
    await expect(prices.getByTestId('transport-fuel-price')).toHaveCount(2);
    await expect(prices).toContainText('1,650원/L');
    await expect(prices).not.toContainText('경유');
    await expect(page.getByTestId('fuel-brand')).toContainText('SK에너지');
    // 가격 비교(ADR-086): 인증 배지 둘, 유종별 등급 배지, 링 셋, 30일 그래프. 예전 "가격 추이 보기"는 없다.
    await expect(page.getByTestId('fuel-cert-badge')).toHaveCount(2);
    // 배지의 보이는 글자(화면 읽기용 문장은 같은 배지 안 sr-only라 textContent에 함께 들어간다).
    await expect(prices.getByTestId('fuel-product-grade-label').first()).toHaveText('B+ 조금 싸요');
    const rings = page.getByTestId('fuel-grade-rings');
    await expect(rings.getByRole('listitem')).toHaveCount(3);
    await expect(rings).toContainText('평균 -11원');
    await expect(rings).not.toContainText('평균 평균');
    const chart = page.getByTestId('fuel-trend-chart');
    await expect(chart).toBeVisible();
    await expect(chart.locator('canvas, svg').first()).toBeVisible();
    await expect(page.getByTestId('fuel-selected-price')).toContainText('1,650원/L (B+)');
    await expect(page.getByTestId('transport-price-history-open')).toHaveCount(0);
    // 좁은 화면에서도 가로 넘침이 없다.
    const overflow = await page
      .getByTestId('transport-detail')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await chart.hover();
    await expect(chart.locator('.fuel-chart-tooltip')).toContainText('KST');
    await expect(chart.locator('.fuel-chart-tooltip')).toContainText('휘발유');
    await shot(page, `fuel-detail-${viewport.name}`);
    const keyboard = page.getByRole('button', { name: /날짜 선택/ });
    await keyboard.focus();
    await keyboard.press('Home');
    const price = page.getByTestId('fuel-trend').getByRole('status');
    await expect(price).toContainText('KST');
    await expect(keyboard).toHaveAccessibleName(/날짜 선택 해제/);
    await keyboard.press('Enter');
    await expect(price).toHaveCount(0);
    await expect(keyboard).toBeFocused();
    await expect(page.getByTestId('transport-detail')).toBeVisible();
    // 시군구 가격 분포 대화상자 — 이 주유소 구간 강조, 닫으면 여는 버튼으로 초점이 돌아온다.
    const openDistribution = page.getByTestId('fuel-distribution-open');
    await expect(openDistribution).toHaveText('중구 가격 분포');
    await openDistribution.click();
    const distributionDialog = page.getByTestId('fuel-distribution-dialog');
    await expect(distributionDialog).toContainText('중구 휘발유 가격 분포');
    await expect(
      distributionDialog.locator(
        '[data-testid="fuel-distribution-histogram"] rect[data-station="true"]',
      ),
    ).toHaveCount(1);
    await shot(page, `fuel-distribution-${viewport.name}`);
    await page.keyboard.press('Escape');
    await expect(distributionDialog).toHaveCount(0);
    await expect(openDistribution).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(page.getByTestId('transport-detail')).toHaveCount(0);
    if (viewport.width < 375) {
      // 시트가 열렸던 마커로 초점을 돌려준 뒤에 다음 마커를 선택한다.
      await expect(first).toBeFocused();
      await incident.press('Enter');
    } else {
      await dot.click();
    }
    await expect(page.getByTestId('transport-incident-route')).toHaveText('0010 · 경부선');
    await expect(page.getByTestId('transport-incident-status')).toHaveText('사고 · 처리중');
    await shot(page, `incident-detail-${viewport.name}`);
  });

  test(`주유소가 화면 예산보다 많으면 묶는다 (${viewport.name})`, async ({ page }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockRoutes(page, DENSE);
    await page.goto('/map');
    await pressChip(page, 'transport-layer-toggle-fuel_station');
    await expect(
      page.getByTestId('transport-marker-legend').getByTestId('transport-marker'),
    ).toHaveCount(64);
    // 64곳은 두 화면 예산을 모두 넘는다 — 일부는 묶음 거품이 되고 펼친 마커는 64곳보다 적다.
    await expect
      .poll(async () => page.getByTestId('fuel-station-marker').count(), { timeout: 20_000 })
      .toBeLessThan(64);
    // 실제로 묶음 거품이 있다(화면 밖 컬링만으로 줄어든 것이 아니다).
    await expect
      .poll(async () => page.locator('.maplibregl-marker[data-is-cluster="true"]').count())
      .toBeGreaterThan(0);
    await shot(page, `fuel-markers-dense-${viewport.name}`);
  });
}

test('주유소 마커는 transport식 — 상세 좌표가 유가 지도 밖이어도 가격과 연락처를 유지한다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  // 로컬 HTTP에서도 외부 링크는 숨긴다. 좌표 경계 단독 판정은 fuelStationUrl 단위 시험에서 맡는다.
  const stationOnMap = SPARSE[0]!;
  await mockRoutes(page, [stationOnMap]);
  // 지도에 보인 마커와 나중에 받은 상세의 좌표가 다르다. 공개 키와 가격 응답은 정상이다.
  await page.route(`**/transport/fuel-stations/${stationOnMap.feature_id}*`, (route) =>
    route.fulfill({
      json: {
        data: {
          item: {
            ...stationOnMap,
            coord: { lon: 132.001, lat: CENTER.lat },
            address: { road: '상세에서 받은 주소', jibun: null },
          },
          freshness: FRESHNESS,
          fuel_insights_available: true,
        },
      },
    }),
  );
  await page.goto('/map');
  await pressChip(page, 'transport-layer-toggle-fuel_station');
  await fuelMarker(page, stationOnMap.feature_id).getByTestId('fuel-station-marker').click();
  const contact = page.locator('.fuel-contact');
  await expect(contact.getByText('상세에서 받은 주소', { exact: true })).toBeVisible();
  await expect(contact).toContainText(stationOnMap.phone);
  await expect(page.getByTestId('fuel-selected-price')).toContainText('1,650원/L (B+)');
  await expect(page.getByRole('link', { name: 'Fuel에서 열기' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '주유소 정보', exact: true })).toBeVisible();
  await page.getByTestId('fuel-distribution-open').click();
  await expect(page.getByTestId('fuel-distribution-dialog')).toContainText('중구 휘발유 가격 분포');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fuel-distribution-open')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Fuel에서 열기' })).toHaveCount(0);
});

test('주유소 마커는 transport식 — 처음 상태가 준비 전이어도 조회가 되면 보이고, 실패하면 다시 시도한다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await mockRoutes(page, SPARSE);
  await page.route(/.*\/transport\/status$/, (route) =>
    route.fulfill({
      json: {
        data: {
          enabled: true,
          layers: [
            { layer: 'fuel_station', available: false, reason: 'NOT_LOADED', freshness: null },
          ],
        },
      },
    }),
  );
  // 누르기 전에는 늘 실패한다 — 지도가 자리 잡으며 다시 조회해도 버튼이 먼저 사라지지 않는다.
  await page.addInitScript(() =>
    document.addEventListener(
      'click',
      (event) => {
        if ((event.target as Element).closest('[data-testid="transport-layer-retry-fuel_station"]'))
          document.documentElement.dataset.retried = '';
      },
      true,
    ),
  );
  await page.route(/.*\/transport\/markers-in-bounds(\?.*)?$/, async (route) =>
    (await page.locator('html[data-retried]').count()) === 0
      ? route.fulfill({
          status: 429,
          json: { error: { code: 'RATE_LIMITED', message: '요청이 많습니다.' } },
        })
      : route.fallback(),
  );
  await page.goto('/map');
  await pressChip(page, 'transport-layer-toggle-fuel_station');
  const line = page.getByTestId('transport-layer-state-fuel_station');
  await expect(line).toContainText('요청이 많아요. 잠시 후 다시 시도해 주세요.');
  await page.getByRole('button', { name: '주유소 다시 시도' }).click();
  await expect(line).toHaveText('10분 전 갱신');
  await expect(line).not.toContainText('준비하고 있어요');
  await expect(page.getByTestId('fuel-station-marker')).toHaveCount(3);
});

test('탐색 지도 분류 칩은 주유소만 켜면 일반 장소를 가리고 전체로 돌아가면 복원한다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await mockRoutes(page, SPARSE);
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, (route) =>
    route.fulfill({
      json: {
        data: {
          items: [
            {
              feature_id: 'explore-library',
              kind: 'place',
              name: '서울도서관',
              coord: CENTER,
              category: '미술관/박물관',
              category_label: '미술관/박물관',
              marker_color: 'P-09',
              marker_icon: 'museum',
            },
          ],
          clusters: [],
          cluster_unit: 'individual',
          zoom: 12,
          bbox: BBOX,
        },
      },
    }),
  );
  await page.goto('/map');
  const places = page.locator('.maplibregl-marker.explore-map-marker');
  await expect(places.first()).toBeVisible();
  await pressChip(page, 'transport-layer-toggle-fuel_station');
  await expect(page.getByTestId('fuel-station-marker')).toHaveCount(3);
  await expect(places).toHaveCount(0);
  await pressChip(page, 'map-kind-chip-all');
  await expect(places.first()).toBeVisible();
  await expect(page.getByTestId('fuel-station-marker')).toHaveCount(0);
});
