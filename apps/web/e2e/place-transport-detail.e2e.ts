import { expect, test, type Locator, type Page } from './fixtures';

/*
 * 공항·지하철역 장소 상세(ADR-086) 브라우저 회귀 — PinVi 서버가 kor-travel-transport service export를 직접 읽어
 * 장소 상세 시트(`FeatureDetailCardBody`)에 "오늘 운항"·"주차장 현황(+ 주차 통계)"과 노선별 "열차 시간표"를 더한다.
 *
 * - 꺼진 배포(`airport_insights_available=false`)의 첫 화면은 예전 카드 그대로이고 공항·역 요청이 0건이다.
 * - 공항: 오늘 출발·도착 전환(요청 1건), 앞으로의 편 10개 + "더 보기", 주차장별 여유/전체 면, "지금 평소보다 붐빔",
 *   요일·시간대 패턴(숫자 표는 공통 VirtualTable). 390px에서 가로로 넘치지 않는다.
 * - 역: 일반철도·KTX 노선(`timetable_supported=false`)은 부르지 않고, 도시철도 노선마다 다음 열차·첫차·막차.
 * - 시트는 실지도 canvas가 있어야 마커를 누를 수 있어 `test:e2e:map-canvas`(이름 접두어 "교통 장소 상세 시트")에서만 돈다.
 *
 * PinVi API는 `page.route`로 대신한다(서버 투영·오류 의미는 api `test_transport_airport_rail_api.py`가 고정한다).
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const userId = '22222222-2222-4222-8222-222222222222';
const ID = 'feature-detail-card-body';

/** 탐색 지도 기본 중심(서울시청) 근처 — 진입하자마자 화면 안. */
const EXPLORE_FEATURE = {
  feature_id: 'feat-transport-place',
  kind: 'place',
  name: '김포국제공항',
  coord: { lon: 126.978, lat: 37.5665 },
  category: '06050000',
  category_label: '공항',
  marker_color: 'P-08',
  marker_icon: 'airport',
};

const AIRPORT_REF = { kind: 'airport', iata_code: 'GMP', icao_code: 'RKSS' };
const STATION_REF = {
  kind: 'rail_station',
  anchor_identity_key: '서울교통공사|1호선|133|서울역',
  lines: [
    {
      identity_key: 'kric_general_portal:NAT010000',
      source: 'kric_general_portal',
      timetable_supported: false,
    },
    {
      identity_key: '서울교통공사|1호선|133|서울역',
      source: 'kric_public_file',
      operator_name: '서울교통공사',
      line_name: '1호선',
      timetable_supported: true,
    },
  ],
};

const iso = (minutesFromNow: number) =>
  new Date(Date.now() + minutesFromNow * 60_000).toISOString();

function flightsBody() {
  const flight = (n: number, direction: string, minutes: number) => ({
    direction,
    flight_number: `KE${1000 + n}`,
    codeshare_flight_numbers: [`KE${1000 + n}`],
    airline: '대한항공',
    scheduled_at: iso(minutes),
    estimated_at: null,
    origin_airport: direction === 'arrival' ? '제주' : '김포',
    destination_airport: direction === 'arrival' ? '김포' : '제주',
    status: direction === 'arrival' ? '도착' : '출발',
    line_type: '국내',
  });
  return {
    iata_code: 'GMP',
    local_date: '2026-12-02',
    sample: false,
    collected_at: iso(-1),
    items: [
      ...Array.from({ length: 13 }, (_, i) => flight(i, 'departure', 10 + i * 5)),
      flight(99, 'arrival', 20),
    ],
  };
}

function parkingBody() {
  const lot = (name: string, available: number) => ({
    parking_lot_name: name,
    terminal: '국내선',
    category: '단기',
    available_spaces: available,
    total_spaces: 1200,
    occupied_spaces: 1200 - available,
    occupancy_ratio: (100 * (1200 - available)) / 1200,
    congestion_label: '혼잡',
    observed_at: iso(-5),
    fresh: true,
    typical: { sample_days: 4, occupancy_ratio: 85 },
    comparison: 'busier',
  });
  return {
    iata_code: 'GMP',
    airport_name: '김포국제공항',
    stale: false,
    totals: {
      lot_count: 2,
      available_spaces: 310,
      total_spaces: 2400,
      occupancy_ratio: 87.1,
      observed_at: iso(-5),
    },
    lots: [
      lot('국내선 제1주차장(장기 주차 전용 구역 포함 아주 긴 이름)', 27),
      lot('국내선 제2주차장', 283),
    ],
    typical_now: {
      weekday: 2,
      hour: 12,
      history_days: 28,
      threshold_points: 10,
      lot_count: 2,
      occupancy_ratio: 87.1,
      typical_occupancy_ratio: 74.6,
      difference_points: 12.5,
      comparison: 'busier',
      label: '평소보다 붐빔',
    },
    weekday_hour_available: true,
    weekday_hour: {
      history_days: 14,
      rows: Array.from({ length: 7 }, (_, weekday) => ({
        weekday,
        weekday_name: ['월', '화', '수', '목', '금', '토', '일'][weekday],
        observations: 100,
        average_available_spaces: Array.from({ length: 24 }, (_, h) => 400 - h * 10 - weekday * 5),
      })),
    },
  };
}

function timetableBody(identityKey: string) {
  const train = (number: string, time: string) => ({
    train_number: number,
    departure_time: time,
    arrival_time: null,
    origin_name: '소요산',
    destination_name: '인천',
  });
  return {
    identity_key: identityKey,
    station_name: '서울역',
    line_name: '1호선',
    service_date: '2026-12-02',
    basis: 'calendar',
    status: 'stored',
    collection_status: 'stored',
    stale: false,
    collected_at: iso(-60),
    source_name: 'KRIC',
    next_departures_available: true,
    groups: [
      {
        destination_name: '인천',
        arrival_only: false,
        first_time: '05:20',
        last_time: '23:51',
        next_departures: [train('K101', '10:03'), train('K103', '10:11'), train('K105', '10:19')],
        departures: [train('K001', '05:20'), train('K101', '10:03'), train('K999', '23:51')],
      },
    ],
  };
}

interface TransportCalls {
  flights: number;
  parking: number;
  timetableKeys: string[];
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

async function mockRoutes(page: Page, card: Record<string, unknown>): Promise<TransportCalls> {
  const calls: TransportCalls = { flights: 0, parking: 0, timetableKeys: [] };
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: userId }));
  await json(page, /.*\/auth\/me$/, () => ({ user_id: userId }));
  await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, () => ({
    kind: 'place',
    feature_id: EXPLORE_FEATURE.feature_id,
    name: EXPLORE_FEATURE.name,
    category_label: '공항',
    address_line: '서울 강서구 하늘길 112',
    introduction: null,
    visit_guide: null,
    ...card,
  }));
  await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
    items: [EXPLORE_FEATURE],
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
  await json(page, /.*\/transport\/airports\/iata\/[A-Za-z]{3}\/flights$/, () => {
    calls.flights += 1;
    return flightsBody();
  });
  await json(page, /.*\/transport\/airports\/iata\/[A-Za-z]{3}\/parking$/, () => {
    calls.parking += 1;
    return parkingBody();
  });
  await json(page, /.*\/transport\/rail-stations\/timetable\?.*$/, (url) => {
    const key = url.searchParams.get('identity_key') ?? '';
    calls.timetableKeys.push(key);
    return timetableBody(key);
  });
  return calls;
}

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

/** 탐색 지도에서 장소 마커 → 팝업 → "상세보기"로 전체 상세 시트를 연다. */
async function openExploreDetailSheet(page: Page): Promise<Locator> {
  await page.goto('/map');
  canvasOnly();
  const marker = page.locator(
    `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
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

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('교통 장소 상세 시트 — 공항·지하철역(ADR-086)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('교통 장소 상세 시트 — 꺼진 배포는 예전 카드 그대로, 공항·역 요청 0건', async ({ page }) => {
    const calls = await mockRoutes(page, {
      transport_ref: AIRPORT_REF,
      airport_insights_available: false,
    });
    const sheet = await openExploreDetailSheet(page);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    await expect(sheet.getByTestId(`${ID}-airport-flights`)).toHaveCount(0);
    await expect(sheet.getByTestId(`${ID}-airport-parking`)).toHaveCount(0);
    expect(calls).toEqual({ flights: 0, parking: 0, timetableKeys: [] });
  });

  test('교통 장소 상세 시트 — 공항: 오늘 운항(출발·도착 전환, 더 보기)과 주차장 현황·통계', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, {
      transport_ref: AIRPORT_REF,
      airport_insights_available: true,
    });
    const sheet = await openExploreDetailSheet(page);
    const flights = sheet.getByRole('region', { name: '오늘 운항' });
    await expect(flights.getByTestId(`${ID}-airport-flights-flight`)).toHaveCount(10);
    await flights.getByTestId(`${ID}-airport-flights-more`).click();
    await expect(flights.getByTestId(`${ID}-airport-flights-flight`)).toHaveCount(13);
    const arrival = flights.getByTestId(`${ID}-airport-flights-direction-arrival`);
    await arrival.click();
    await expect(arrival).toHaveAttribute('aria-pressed', 'true');
    await expect(flights.getByTestId(`${ID}-airport-flights-flight`)).toHaveCount(1);
    await expect(flights.getByTestId(`${ID}-airport-flights-flight`)).toContainText('제주');

    const parking = sheet.getByRole('region', { name: '주차장 현황' });
    await expect(parking.getByTestId(`${ID}-airport-parking-totals`)).toContainText(
      '여유 310 / 전체 2,400면',
    );
    await expect(parking.getByTestId(`${ID}-airport-parking-typical-now`)).toContainText(
      '지금 평소보다 붐빔',
    );
    await expect(parking.getByTestId(`${ID}-airport-parking-lot`)).toHaveCount(2);
    const pattern = parking.getByTestId(`${ID}-airport-parking-pattern`);
    await expect(pattern.locator('[data-level]')).toHaveCount(24);
    await pattern.getByText(/시간대별 숫자 보기/).click();
    await expect(pattern.getByRole('table')).toBeVisible();
    // 방향을 바꿔도 다시 부르지 않는다(오늘 한 번씩).
    expect(calls.flights).toBe(1);
    expect(calls.parking).toBe(1);
  });

  test('교통 장소 상세 시트 — 지하철역: 일반철도 노선은 부르지 않고 노선별 다음 열차·첫차·막차', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, {
      name: '서울역',
      transport_ref: STATION_REF,
      station_timetable_available: true,
    });
    const sheet = await openExploreDetailSheet(page);
    const line = sheet.getByRole('region', { name: '서울교통공사 1호선' });
    await expect(line.getByRole('heading', { name: '인천 방면' })).toBeVisible();
    await expect(line.getByRole('list', { name: '다음 열차' }).getByRole('listitem')).toHaveText([
      '10:03',
      '10:11',
      '10:19',
    ]);
    await expect(line).toContainText('첫차 05:20 · 막차 23:51');
    await line.getByText('전체 시간표 3회').click();
    await expect(line.getByRole('table', { name: '인천 방면 오늘 전체 시간표' })).toBeVisible();
    expect(calls.timetableKeys).toEqual(['서울교통공사|1호선|133|서울역']);
  });
});

test.describe('교통 장소 상세 시트 — 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('교통 장소 상세 시트 — 390px 공항 시트가 가로로 넘치지 않는다', async ({ page }) => {
    await mockRoutes(page, { transport_ref: AIRPORT_REF, airport_insights_available: true });
    const sheet = await openExploreDetailSheet(page);
    await expect(sheet.getByTestId(`${ID}-airport-parking-lots`)).toBeVisible();
    await expect(sheet.getByTestId(`${ID}-airport-flights-list`)).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const box = await sheet.getByTestId(`${ID}-airport-flights-direction-departure`).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});
