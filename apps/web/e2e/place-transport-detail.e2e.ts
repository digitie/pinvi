import type { Route } from '@playwright/test';
import { expect, test, type Locator, type Page } from './fixtures';

/*
 * 공항·지하철역 장소 상세(ADR-086) 브라우저 회귀 — PinVi 서버가 kor-travel-transport service export를 직접 읽어
 * 장소 상세 시트(`FeatureDetailCardBody`)에 "오늘 운항"·"주차장 현황(+ 주차 통계)"과 노선별 "열차 시간표"를 더한다.
 *
 * - 꺼진 배포(`airport_insights_available=false`)의 첫 화면은 예전 카드 그대로이고 공항·역 요청이 0건이다.
 * - 공항: 오늘 출발·도착 전환(요청 1건), 앞으로의 편 10개 + "더 보기", 주차장별 여유/전체 면, "지금 평소보다 붐빔",
 *   요일·시간대 패턴(숫자 표는 공통 VirtualTable). 390px에서 가로로 넘치지 않는다.
 * - 역: 일반철도·KTX 노선(`timetable_supported=false`)은 부르지 않고, 도시철도 노선마다 다음 열차·첫차·막차.
 * - 여객선 항구: 목적지별 다음 배와 전체 시간표(오늘부터 7일). 결항은 예보가 결항이라고 한 배에만 적고, 값이
 *   없으면(옛 transport) 말하지 않는다.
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
const AIRPORT_B = {
  ...EXPLORE_FEATURE,
  feature_id: 'feat-transport-place-b',
  name: '제주국제공항',
  // 탐색 지도는 화면 묶음(`ClusterLayer` 반경 48px, zoom 15까지)을 쓴다 — 기본 zoom 12에서 A와 수백 m 안이면 한 묶음
  // 거품이 되어 `feature:` 마커가 없다. 약 3.4 km(zoom 12에서 약 230px) 떨어뜨려 화면 안·팝업 밖에 따로 그려지게 한다.
  coord: { lon: 127.008, lat: 37.5465 },
};
const AIRPORT_B_REF = { kind: 'airport', iata_code: 'CJU', icao_code: 'RKPC' };
const STATION_A = {
  ...EXPLORE_FEATURE,
  name: '서울역',
  category: '06030200',
  category_label: '지하철역',
};
const STATION_B = {
  ...AIRPORT_B,
  name: '시청역',
  category: '06030200',
  category_label: '지하철역',
};
const LINE_A = {
  identity_key: '서울교통공사|1호선|133|서울역',
  source: 'kric_public_file',
  operator_name: '서울교통공사',
  line_name: '1호선',
  timetable_supported: true,
};
const LINE_B = {
  identity_key: '서울교통공사|2호선|201|시청',
  source: 'kric_public_file',
  operator_name: '서울교통공사',
  line_name: '2호선',
  timetable_supported: true,
};
const LINE_A_CITY_HALL = { ...LINE_A, identity_key: '서울교통공사|1호선||시청' };
const PORT = {
  ...EXPLORE_FEATURE,
  name: '인천 여객선터미널',
  category: '06060000',
  category_label: '여객선터미널',
  marker_color: 'P-10',
  marker_icon: 'ferry',
};
const PORT_KEY = 'data_go_kr_maritime:SEA1';
const PORT_ON = {
  transport_ref: {
    kind: 'ferry_port',
    port_key: PORT_KEY,
    source: 'data_go_kr_maritime',
    port_id: 'SEA1',
  },
  ferry_timetable_available: true,
};
const stationRef = (line: typeof LINE_A) => ({
  kind: 'rail_station',
  anchor_identity_key: line.identity_key,
  lines: [line],
});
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

function flightsBody(iata = 'GMP') {
  const prefix = iata === 'GMP' ? 'KE' : 'CJ';
  const flight = (n: number, direction: string, minutes: number) => ({
    direction,
    flight_number: `${prefix}${1000 + n}`,
    codeshare_flight_numbers: [`${prefix}${1000 + n}`],
    airline: '대한항공',
    scheduled_at: iso(minutes),
    estimated_at: null,
    origin_airport: direction === 'arrival' ? '제주' : '김포',
    destination_airport: direction === 'arrival' ? '김포' : '제주',
    status: direction === 'arrival' ? '도착' : '출발',
    line_type: '국내',
  });
  return {
    iata_code: iata,
    local_date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()),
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

/** 지난 배 하나와 앞으로의 배 둘. 두 번째 배는 목적지가 많다. */
function ferryBody(portKey: string, day: string) {
  const boat = (minutes: number, vessel: string, names: string[]) => ({
    departure_time: iso(minutes),
    vessel_name: vessel,
    destinations: names.map((port_name, i) => ({ port_name, fare_krw: i === 0 ? null : 23000 })),
  });
  return {
    port_key: portKey,
    service_date: day,
    status: 'available',
    collected_at: iso(-60),
    stale: false,
    source_name: '국내선박운항정보',
    departures: [
      boat(-30, '가나호', ['연평도']),
      boat(40, '다라호', ['덕적도', '자월도', '이작도', '승봉도', '소야도', '울도', '백아도']),
      boat(100, '마바호', ['덕적도']),
    ],
  };
}

/** 옆 역 하나. Map에서 찾은 장소가 있어야 누를 수 있다. */
const stop = (name: string, place: typeof EXPLORE_FEATURE | null = null) => ({
  station_name: name,
  identity_key: `서울교통공사|1호선||${name}`,
  place: place && { feature_id: place.feature_id, coord: place.coord },
});

function neighborsBody(identityKey: string) {
  const known = (name: string) => ({ status: 'known', stops: [stop(name)] });
  const second = identityKey === LINE_B.identity_key;
  return {
    identity_key: identityKey,
    station_name: second ? '시청' : '서울역',
    status: 'stored',
    stale: false,
    collected_at: iso(-60),
    source_name: 'KRIC',
    routes: [
      {
        route_code: second ? '2' : '1',
        route_name: second ? '2호선' : '1호선',
        previous: known(second ? '충정로(경기대입구)' : '시청'),
        next: second ? { status: 'list_end', stops: [] } : known('남영'),
      },
    ],
    amenities: [] as unknown[],
  };
}

interface TransportCalls {
  flights: string[];
  parking: string[];
  timetableKeys: string[];
  detailKeys: string[];
  ferryDays: string[];
}

/** 경로별 응답 바꾸기 — 상태 코드·오류 code·Retry-After, 또는 응답을 붙잡아 두는 문(deferred). */
interface Override {
  status?: number;
  code?: string;
  reason?: string;
  retryAfter?: string;
  gate?: Promise<void>;
  body?: unknown;
}

interface MockOptions {
  /** feature_id → detail-card에 덧씌울 값. */
  cards: Record<string, Record<string, unknown>>;
  /** 지도에 둘 장소(기본: 공항 하나). */
  features?: Array<typeof EXPLORE_FEATURE>;
  /** `flights:GMP` · `parking:GMP` · `timetable:<key>` → 응답 바꾸기. 테스트 도중 바꿔도 다음 요청부터 반영된다. */
  overrides?: Record<string, Override>;
}

async function fulfill(
  route: Route,
  override: Override | undefined,
  body: () => unknown,
): Promise<void> {
  if (override?.gate) await override.gate;
  if (override?.status && override.status >= 400) {
    await route.fulfill({
      status: override.status,
      contentType: 'application/json',
      // 실제 API는 CORS `expose_headers=["Retry-After"]`(apps/api/app/main.py)다 — mocked API도 교차 출처라 이 헤더를
      // 함께 줘야 브라우저 fetch가 Retry-After를 읽는다(없으면 화면이 잠김 없이 바로 "다시 시도"를 연다).
      headers: override.retryAfter
        ? { 'Retry-After': override.retryAfter, 'Access-Control-Expose-Headers': 'Retry-After' }
        : {},
      body: JSON.stringify({
        error: {
          code: override.code ?? 'ERROR',
          message: 'x',
          details: { reason: override.reason ?? '' },
        },
      }),
    });
    return;
  }
  await route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ data: override?.body ?? body() }),
  });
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

async function mockRoutes(page: Page, options: MockOptions): Promise<TransportCalls> {
  const calls: TransportCalls = {
    flights: [],
    parking: [],
    timetableKeys: [],
    detailKeys: [],
    ferryDays: [],
  };
  const overrides = options.overrides ?? {};
  const features = options.features ?? [EXPLORE_FEATURE];
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: userId }));
  await json(page, /.*\/auth\/me$/, () => ({ user_id: userId }));
  await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, (url) => {
    const id = decodeURIComponent(url.pathname.split('/').slice(-2)[0] ?? '');
    const feature = features.find((f) => f.feature_id === id) ?? EXPLORE_FEATURE;
    return {
      kind: 'place',
      feature_id: feature.feature_id,
      name: feature.name,
      category_label: feature.category_label,
      address_line: '서울 강서구 하늘길 112',
      introduction: null,
      visit_guide: null,
      ...(options.cards[feature.feature_id] ?? {}),
    };
  });
  await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
    items: features,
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
  // 시트의 장소 날씨 — 이 검사는 교통 섹션만 보므로 일시 오류로 답한다(날씨 칸은 degrade).
  await page.route(/.*\/features\/[^/?]+\/weather(\?.*)?$/, (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'upstream_unavailable', message: '잠시 후 다시' } }),
    }),
  );
  const airportRoute = (kind: 'flights' | 'parking', body: (iata: string) => unknown) =>
    page.route(
      new RegExp(`.*/transport/airports/iata/[A-Za-z]{3}/${kind}$`),
      async (route, request) => {
        if (!isFetch(request.resourceType())) return route.fallback();
        const iata = new URL(request.url()).pathname.split('/').slice(-2)[0] ?? '';
        calls[kind].push(iata);
        await fulfill(route, overrides[`${kind}:${iata}`], () => body(iata));
      },
    );
  await airportRoute('flights', (iata) => flightsBody(iata));
  await airportRoute('parking', () => parkingBody());
  await page.route(/.*\/transport\/rail-stations\/timetable\?.*$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const key = new URL(request.url()).searchParams.get('identity_key') ?? '';
    calls.timetableKeys.push(key);
    await fulfill(route, overrides[`timetable:${key}`], () => timetableBody(key));
  });
  await page.route(/.*\/transport\/rail-stations\/detail\?.*$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const key = new URL(request.url()).searchParams.get('identity_key') ?? '';
    calls.detailKeys.push(key);
    await fulfill(route, overrides[`detail:${key}`], () => neighborsBody(key));
  });
  await page.route(/.*\/transport\/ferry-ports\/timetable\?.*$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const params = new URL(request.url()).searchParams;
    const day = params.get('date') ?? '';
    calls.ferryDays.push(day);
    await fulfill(route, overrides[`ferry:${calls.ferryDays.length}`] ?? overrides.ferry, () =>
      ferryBody(params.get('port_key') ?? '', day),
    );
  });
  // 덧붙이는 칸은 정하지 않으면 없는 자료다.
  await page.route(
    /.*\/transport\/(airports\/iata\/[A-Z]{3}\/(departure|buses)|ferry-ports\/supplement)(\?.*)?$/,
    async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      const kind = new URL(request.url()).pathname.split('/').at(-1)!;
      await fulfill(route, overrides[kind] ?? { status: 404, code: 'UNAVAILABLE' }, () => null);
    },
  );
  return calls;
}

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

/** 탐색 지도에서 장소 마커 → 팝업 → "상세보기"로 전체 상세 시트를 연다. */
async function openExploreDetailSheet(
  page: Page,
  feature: typeof EXPLORE_FEATURE = EXPLORE_FEATURE,
  { navigate = true } = {},
): Promise<Locator> {
  if (navigate) await page.goto('/map');
  canvasOnly();
  const marker = page.locator(
    `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${feature.feature_id}"]`,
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

async function closeSheet(page: Page) {
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('feature-detail-modal')).toBeHidden();
}

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const AIRPORT_ON = { transport_ref: AIRPORT_REF, airport_insights_available: true };

test.describe('교통 장소 상세 시트 — 공항·지하철역(ADR-086)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('교통 장소 상세 시트 — 꺼진 배포는 예전 카드 그대로, 공항·역 요청 0건', async ({ page }) => {
    const calls = await mockRoutes(page, {
      cards: {
        [EXPLORE_FEATURE.feature_id]: {
          transport_ref: AIRPORT_REF,
          airport_insights_available: false,
        },
      },
    });
    const sheet = await openExploreDetailSheet(page);
    await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    // 늦게 붙는 요청까지 잡도록 잠시 지켜본다(요청이 생기면 바로 실패한다).
    await expect
      .poll(() => calls.flights.length + calls.parking.length + calls.timetableKeys.length, {
        timeout: 2_000,
        intervals: [250],
      })
      .toBe(0);
    await page.waitForTimeout(1_000);
    expect(calls).toEqual({
      flights: [],
      parking: [],
      timetableKeys: [],
      detailKeys: [],
      ferryDays: [],
    });
    await expect(sheet.getByTestId(`${ID}-airport-flights`)).toHaveCount(0);
    await expect(sheet.getByTestId(`${ID}-airport-parking`)).toHaveCount(0);
  });

  test('교통 장소 상세 시트 — 공항: 오늘 운항(출발·도착 전환, 더 보기)과 주차장 현황·통계', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, { cards: { [EXPLORE_FEATURE.feature_id]: AIRPORT_ON } });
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

    await sheet.getByRole('button', { name: '주차장', exact: true }).click();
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
    expect(calls.flights).toEqual(['GMP']);
    expect(calls.parking).toEqual(['GMP']);
  });

  test('교통 장소 상세 시트 — 공항 503은 다시 시도(잠김 뒤 다시 부름), 404 주차는 칸이 없다', async ({
    page,
  }) => {
    const overrides: Record<string, Override> = {
      'flights:GMP': {
        status: 503,
        code: 'TRANSPORT_EXPORT_UNAVAILABLE',
        reason: 'flights_upstream_unavailable',
        retryAfter: '2',
      },
      'parking:GMP': {
        status: 404,
        code: 'AIRPORT_PARKING_UNAVAILABLE',
        reason: 'no_parking_data',
      },
    };
    const calls = await mockRoutes(page, {
      cards: { [EXPLORE_FEATURE.feature_id]: AIRPORT_ON },
      overrides,
    });
    const sheet = await openExploreDetailSheet(page);
    const error = sheet.getByTestId(`${ID}-airport-flights-error`);
    await expect(error).toContainText('운항 정보를 잠시 불러올 수 없습니다');
    const retry = error.getByRole('button', { name: /다시 시도/ });
    await expect(retry).toBeDisabled();
    // 주차 404 — 제목까지 칸 전체가 없다.
    await expect.poll(() => calls.parking.length).toBe(1);
    await expect(sheet.getByRole('button', { name: '주차장', exact: true })).toHaveCount(0);
    delete overrides['flights:GMP'];
    await expect(retry).toBeEnabled({ timeout: 5_000 });
    await retry.click();
    await expect(sheet.getByTestId(`${ID}-airport-flights-list`)).toBeVisible();
    expect(calls.flights).toEqual(['GMP', 'GMP']);
  });

  test('교통 장소 상세 시트 — 공항 A → B: 늦게 오는 B 응답 동안 A의 운항이 보이지 않는다', async ({
    page,
  }) => {
    const bGate = gate();
    await mockRoutes(page, {
      features: [EXPLORE_FEATURE, AIRPORT_B],
      cards: {
        [EXPLORE_FEATURE.feature_id]: AIRPORT_ON,
        [AIRPORT_B.feature_id]: { transport_ref: AIRPORT_B_REF, airport_insights_available: true },
      },
      overrides: { 'flights:CJU': { gate: bGate.promise } },
    });
    let sheet = await openExploreDetailSheet(page);
    await expect(sheet.getByTestId(`${ID}-airport-flights-flight`).first()).toHaveAttribute(
      'data-flight-number',
      /^KE/,
    );
    await closeSheet(page);
    sheet = await openExploreDetailSheet(page, AIRPORT_B, { navigate: false });
    await expect(sheet.getByTestId(`${ID}-airport-flights-loading`)).toBeVisible();
    await expect(sheet.locator('[data-flight-number^="KE"]')).toHaveCount(0);
    bGate.open();
    await expect(sheet.getByTestId(`${ID}-airport-flights-flight`).first()).toHaveAttribute(
      'data-flight-number',
      /^CJ/,
    );
    await expect(sheet.locator('[data-flight-number^="KE"]')).toHaveCount(0);
  });

  test('교통 장소 상세 시트 — 지하철역: 일반철도 노선은 부르지 않고 방향별 다음 열차 두 편·첫차·막차', async ({
    page,
  }) => {
    const calls = await mockRoutes(page, {
      features: [STATION_A],
      cards: {
        [STATION_A.feature_id]: { transport_ref: STATION_REF, station_timetable_available: true },
      },
    });
    const sheet = await openExploreDetailSheet(page, STATION_A);
    const line = sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' });
    await expect(line.getByRole('heading', { level: 4, name: '인천행' })).toBeVisible();
    await expect(line.getByRole('list', { name: '다음 열차' }).getByRole('listitem')).toHaveText([
      /^10:03/,
      /^10:11/,
    ]);
    await expect(line).toContainText('첫차 05:20 · 막차 23:51');
    await expect(line.getByRole('list', { name: '앞뒤 역' }).getByRole('listitem')).toHaveText([
      '시청',
      '서울역',
      '남영',
    ]);
    await expect(line).toContainText('시간표 기준 예정 시각 · 실시간 아님');
    await expect(sheet.getByRole('table')).toHaveCount(0);
    await sheet.getByRole('button', { name: '전체 시간표' }).click();
    await expect(sheet.getByRole('heading', { name: '인천행 3회' })).toBeVisible();
    await expect(sheet.getByRole('table', { name: '인천행 오늘 전체 시간표' })).toBeVisible();
    expect(calls.timetableKeys).toEqual(['서울교통공사|1호선|133|서울역']);
    expect(calls.detailKeys).toEqual(['서울교통공사|1호선|133|서울역']);
  });

  test('교통 장소 상세 시트 — 역 A → B: 늦게 오는 B 시간표 동안 A의 시간표가 보이지 않는다', async ({
    page,
  }) => {
    const bGate = gate();
    await mockRoutes(page, {
      features: [STATION_A, STATION_B],
      cards: {
        [STATION_A.feature_id]: {
          transport_ref: stationRef(LINE_A),
          station_timetable_available: true,
        },
        [STATION_B.feature_id]: {
          transport_ref: stationRef(LINE_B),
          station_timetable_available: true,
        },
      },
      overrides: { [`timetable:${LINE_B.identity_key}`]: { gate: bGate.promise } },
    });
    let sheet = await openExploreDetailSheet(page, STATION_A);
    await expect(sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' })).toBeVisible();
    await closeSheet(page);
    sheet = await openExploreDetailSheet(page, STATION_B, { navigate: false });
    const lineB = sheet.getByRole('region', { name: '서울교통공사 2호선 시간표' });
    await expect(lineB.getByTestId(`${ID}-station-loading`)).toBeVisible();
    await expect(sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' })).toHaveCount(0);
    bGate.open();
    await expect(lineB.getByRole('heading', { level: 4, name: '인천행' })).toBeVisible();
    // 앞 역만 확인된 노선 — 다른 쪽은 비우고 1호선의 이웃도 남지 않는다.
    await expect(lineB.getByRole('list', { name: '앞뒤 역' }).getByRole('listitem')).toHaveCount(2);
    await expect(lineB).not.toContainText('남영');
    await expect(sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' })).toHaveCount(0);
  });

  test('교통 장소 상세 시트 — 늦게 온 앞뒤 역은 넣지 않고, 상세를 다시 열면 함께 보인다', async ({
    page,
  }) => {
    const late = gate();
    const overrides: Record<string, Override> = {
      [`detail:${LINE_A.identity_key}`]: { gate: late.promise },
    };
    await mockRoutes(page, {
      features: [STATION_A],
      cards: {
        [STATION_A.feature_id]: { transport_ref: STATION_REF, station_timetable_available: true },
      },
      overrides,
    });
    let sheet = await openExploreDetailSheet(page, STATION_A);
    const cards = sheet.getByRole('list', { name: '행선지별 열차' });
    await expect(cards).toBeVisible();
    const top = (await cards.boundingBox())!.y;
    const answered = page.waitForResponse(/\/transport\/rail-stations\/detail\?/);
    late.open();
    await (await answered).finished();
    await page.waitForTimeout(500);
    await expect(sheet.getByRole('list', { name: '앞뒤 역' })).toHaveCount(0);
    expect((await cards.boundingBox())!.y).toBe(top);
    delete overrides[`detail:${LINE_A.identity_key}`];
    await closeSheet(page);
    sheet = await openExploreDetailSheet(page, STATION_A, { navigate: false });
    await expect(sheet.getByRole('list', { name: '앞뒤 역' }).getByRole('listitem')).toHaveText([
      '시청',
      '서울역',
      '남영',
    ]);
  });
});

const amenity = (code: string, name: string, items: unknown[] = []) => ({
  code,
  name,
  status: items.length > 0 ? 'listed' : 'no_data',
  items,
  reference_date: items.length > 0 ? '2025-12-31' : null,
});

/** 서울역 다음이 두 역으로 갈라지고 그중 시청만 지도에 있다. */
function movingRoutes(page: Page, features = [STATION_A, STATION_B]) {
  const body = neighborsBody(LINE_A.identity_key);
  return mockRoutes(page, {
    features,
    cards: {
      [STATION_A.feature_id]: { transport_ref: STATION_REF, station_timetable_available: true },
      [STATION_B.feature_id]: {
        // 대표 노선은 2호선이고 1호선도 지난다.
        transport_ref: { ...stationRef(LINE_B), lines: [LINE_B, LINE_A_CITY_HALL] },
        station_timetable_available: true,
      },
    },
    overrides: {
      [`detail:${LINE_A.identity_key}`]: {
        body: {
          ...body,
          routes: [
            {
              ...body.routes[0]!,
              next: { status: 'branched', stops: [stop('남영'), stop('시청', STATION_B)] },
            },
          ],
          amenities: [
            amenity('elevator', '엘리베이터', [
              { ground: '지하', floor: '1', end_ground: '지상', end_floor: '1', exit_number: '1' },
            ]),
            amenity('toilet', '화장실', [{ gate: '내부', ground: '지하', floor: '2' }]),
            amenity('nursing_room', '수유실'),
            amenity('escalator', '에스컬레이터', [{ location: '4번 승강장' }]),
          ],
        },
      },
    },
  });
}

test.describe('교통 장소 상세 시트 — 터치 도중 역 전환', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('서울역을 밀던 손을 떼도 새로 연 시청역은 닫히지 않고 새 밀기는 한 번만 동작한다', async ({
    page,
  }) => {
    const calls = await movingRoutes(page);
    const sheet = await openExploreDetailSheet(page, STATION_A);
    const title = sheet.getByRole('heading', { level: 2 });
    const next = sheet.getByRole('button', { name: '시청 상세 보기' });
    await expect(next).toBeVisible();
    const session = await page.context().newCDPSession(page);
    const drag = async (distance: number) => {
      const box = (await sheet.boundingBox())!;
      const point = (dy: number) => ({ x: box.x + 150, y: box.y + 24 + dy });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [point(0)],
      });
      for (let i = 1; i <= 6; i += 1) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [point((distance * i) / 6)],
        });
      }
    };
    const release = () =>
      session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    try {
      await drag(110);
      await expect.poll(() => sheet.evaluate((el) => el.style.transform)).toMatch(/^translateY/);
      // 터치가 끝나기 전에 별도 입력으로 같은 시트의 장소만 바꾼다.
      await next.press('Enter');
      await expect(title).toHaveText('시청역');
      await expect.poll(() => sheet.evaluate((el) => el.style.transform)).toBe('');
      await release();
      await expect(sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' })).toBeVisible();
      await expect(sheet).toHaveAttribute('data-expanded', 'false');
      await expect(sheet).toHaveAttribute('data-map-fit-bottom', '');
      // 이전 손가락에 이어진 움직임을 버린 뒤 새 손가락으로는 정상적으로 펼쳐져야 한다.
      await drag(-180);
      await release();
      await expect(sheet).toHaveAttribute('data-expanded', 'true');
      await expect(sheet).not.toHaveAttribute('data-map-fit-bottom', '');
      // 첫 뒤로 가기는 전체 높이만 접는다. 두 번째에 앞서 보던 역으로 돌아간다.
      await page.goBack();
      await expect(sheet).toHaveAttribute('data-expanded', 'false');
      await expect(sheet).toHaveAttribute('data-map-fit-bottom', '');
      await expect(title).toHaveText('시청역');
      expect(calls.detailKeys).toEqual([LINE_A.identity_key, LINE_A_CITY_HALL.identity_key]);
      await page.goBack();
      await expect(title).toHaveText('서울역');
      await expect(sheet).toBeFocused();
      await expect
        .poll(() => calls.detailKeys)
        .toEqual([LINE_A.identity_key, LINE_A_CITY_HALL.identity_key, LINE_A.identity_key]);
      await page.goBack();
      await expect(sheet).toBeHidden();
      await expect(page).toHaveURL(/\/map(?:\?|$)/);
    } finally {
      await session.detach();
    }
  });
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test.describe(`교통 장소 상세 시트 — 옆 역으로 이동 (${viewport.width}px)`, () => {
    test.use({ viewport });

    test('교통 장소 상세 시트 — 뒤로 가기는 앞에 보던 역, X는 상세 닫기', async ({ page }) => {
      const calls = await movingRoutes(page);
      const sheet = await openExploreDetailSheet(page, STATION_A);
      const title = sheet.getByRole('heading', { level: 2 });
      const next = sheet.getByRole('button', { name: '시청 상세 보기' });
      // 지도에 없는 역은 이름만 있다.
      await expect(sheet.getByRole('list', { name: '앞뒤 역' }).getByRole('button')).toHaveCount(1);
      await next.click();
      await expect(title).toHaveText('시청역');
      // 대표 노선(2호선)이 아니라 따라온 1호선이 이어진다.
      await expect(sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' })).toBeVisible();
      const line = (name: string) => sheet.getByRole('button', { name, exact: true });
      await expect(line('1호선')).toHaveAttribute('aria-pressed', 'true');
      await line('2호선').click();
      await expect(sheet.getByRole('region', { name: '서울교통공사 2호선 시간표' })).toBeVisible();
      await expect(
        page.locator(`.maplibregl-marker[data-interaction-id="feature:${STATION_B.feature_id}"]`),
      ).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('feature-detail-modal')).toHaveCount(1);

      // 본문의 버튼에 초점이 있어도 돌아온 역의 상세로 초점이 옮겨진다.
      await line('2호선').focus();
      await page.goBack();
      await expect(title).toHaveText('서울역');
      await expect(sheet).toBeFocused();
      await next.click();
      await expect(title).toHaveText('시청역');
      await expect(line('1호선')).toHaveAttribute('aria-pressed', 'true');
      await expect(sheet.getByRole('list', { name: '앞뒤 역' })).toBeVisible();
      await sheet.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(sheet).toBeHidden();
      await expect(page).toHaveURL(/\/map/);
      // 역을 열거나 노선을 바꿀 때마다 그 역의 고른 노선만 한 번 부른다. 돌아온 역도 다시 부른다.
      expect(calls.detailKeys).toEqual([
        LINE_A.identity_key,
        LINE_A_CITY_HALL.identity_key,
        LINE_B.identity_key,
        LINE_A.identity_key,
        LINE_A_CITY_HALL.identity_key,
      ]);
    });

    test('교통 장소 상세 시트 — 옮겨 간 역은 표식 목록에 없고 칩을 꺼도 지도에서 강조한다', async ({
      page,
    }) => {
      await movingRoutes(page, [STATION_A]);
      const sheet = await openExploreDetailSheet(page, STATION_A);
      const marker = (id: string) =>
        page.locator(`.maplibregl-marker[data-interaction-id="feature:${id}"]`);
      const width = async (id: string) =>
        (await marker(id).getByTestId('circle-place-marker-dot').boundingBox())!.width;
      const selectedWidth = await width(STATION_A.feature_id);
      await sheet.getByRole('button', { name: '시청 상세 보기' }).click();
      await expect(marker(STATION_B.feature_id)).toBeInViewport({ ratio: 1 });
      await expect(marker(STATION_B.feature_id)).toContainText('시청역');
      // 처음 고른 장소와 같은 크기로 강조하고, 그 장소는 보통 크기로 돌아간다.
      await expect.poll(() => width(STATION_B.feature_id)).toBeCloseTo(selectedWidth, 0);
      await expect.poll(() => width(STATION_A.feature_id)).toBeLessThan(selectedWidth);
      await page.getByTestId('map-kind-chip-all').click();
      await expect(marker(STATION_A.feature_id)).toHaveCount(0);
      await expect(marker(STATION_B.feature_id)).toBeVisible();
      await sheet.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(marker(STATION_B.feature_id)).toHaveCount(0);
    });

    test('교통 장소 상세 시트 — 편의시설은 이어 보이고 위치와 나머지는 펼쳐 본다', async ({
      page,
    }) => {
      await movingRoutes(page);
      const sheet = await openExploreDetailSheet(page, STATION_A);
      const section = sheet.getByRole('region', { name: '편의시설' });
      await expect(section.getByRole('button')).toHaveText([
        /^엘리베이터/,
        /^화장실/,
        '나머지 시설 1가지 보기',
      ]);
      await expect(section).toContainText('기준일 2025년 12월 31일');
      await section.getByRole('button', { name: /^엘리베이터/ }).click();
      await expect(section.getByRole('list', { name: '엘리베이터 위치' })).toHaveText(
        '지하 1층 ↔ 지상 1층1번 출구',
      );
      await section.getByRole('button', { name: '나머지 시설 1가지 보기' }).click();
      await expect(section.getByRole('button', { name: /^에스컬레이터/ })).toBeVisible();
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  });
}

for (const [size, viewport] of [
  ['390px', { width: 390, height: 844 }],
  ['1440px', { width: 1440, height: 900 }],
] as const) {
  test.describe(`교통 장소 상세 시트 — 여객선 항구 ${size}`, () => {
    test.use({ viewport });

    test('교통 장소 상세 시트 — 여객선 항구: 다음 배를 먼저 보이고 전체 시간표에서 날을 고른다', async ({
      page,
    }) => {
      const overrides: Record<string, Override> = {};
      const calls = await mockRoutes(page, {
        features: [PORT],
        cards: { [PORT.feature_id]: PORT_ON },
        overrides,
      });
      const sheet = await openExploreDetailSheet(page, PORT);
      const cards = sheet.getByRole('list', { name: '목적지별 다음 배' }).getByRole('listitem');
      await expect(cards).toHaveCount(6);
      await expect(cards.first()).toContainText(
        /^덕적도\d\d:\d\d (40|39)분 뒤이후 \d\d:\d\d요금 정보 없음$/,
      );
      await expect(sheet).toContainText('결항은 출발 전에 선사에 확인해 주세요.');
      await expect(sheet).toContainText('예정 시각 · 실시간 아님');
      await sheet.getByRole('button', { name: '목적지 2곳 더 보기' }).click();
      await expect(cards).toHaveCount(8);

      await sheet.getByRole('button', { name: '전체 시간표' }).click();
      const full = sheet.getByRole('region', { name: '전체 시간표' });
      const days = full.getByRole('group', { name: '날짜' }).getByRole('button');
      await expect(days).toHaveCount(7);
      await expect(days.first()).toHaveAttribute('aria-pressed', 'true');
      await expect(full.getByRole('list', { name: '목적지와 요금' })).toHaveCount(3);
      expect((await days.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(calls.ferryDays).toHaveLength(1);

      // 마지막 날은 키보드로도 고를 수 있고, 배가 없는 날과 받지 못한 날을 다르게 적는다.
      overrides['ferry:2'] = {
        body: { ...ferryBody(PORT_KEY, ''), status: 'no_departures', departures: [] },
      };
      await days.last().focus();
      await expect(days.last()).toBeInViewport({ ratio: 0.9 });
      await page.keyboard.press('Enter');
      await expect(full).toContainText('이날은 등록된 배편이 없어요.');
      expect(calls.ferryDays).toHaveLength(2);
      expect(calls.ferryDays[1]! > calls.ferryDays[0]!).toBe(true);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test('교통 장소 상세 시트 — 여객선 항구: 결항한 배는 시각과 사유를 적고 다음 배로 세지 않는다', async ({
      page,
    }) => {
      const body = ferryBody(PORT_KEY, '');
      const reason = '풍랑주의보';
      const departures = body.departures.map((boat, i) => ({
        ...boat,
        forecast_status: i === 1 ? 'not_operating' : 'unknown',
        forecast_reason: i === 1 ? reason : null,
      }));
      await mockRoutes(page, {
        features: [PORT],
        cards: { [PORT.feature_id]: PORT_ON },
        overrides: { ferry: { body: { ...body, forecast_collected_at: iso(-30), departures } } },
      });
      const sheet = await openExploreDetailSheet(page, PORT);
      const cards = sheet.getByRole('list', { name: '목적지별 다음 배' }).getByRole('listitem');
      await expect(cards.first()).toContainText(
        /^덕적도\d\d:\d\d 1시간 (40|39)분 뒤오늘 마지막 배요금 정보 없음결항 \d\d:\d\d \(풍랑주의보\)$/,
      );
      await expect(cards.nth(1)).toContainText(/^[가-힣]+결항 \d\d:\d\d \(풍랑주의보\)$/);
      await expect(sheet).toContainText('결항 표시가 없는 배도 출발 전에 선사에 확인해 주세요.');
      await expect(sheet).toContainText(/결항은 .*\d\d:\d\d에 받은 예보/);

      await sheet.getByRole('button', { name: '전체 시간표' }).click();
      const full = sheet.getByRole('region', { name: '전체 시간표' });
      await expect(full.getByText('결항', { exact: true })).toHaveCount(1);
      await expect(full).toContainText(`결항 · ${reason}`);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test('교통 장소 상세 시트 — 여객선 항구: transport가 시간표를 주지 않으면 받지 못했다고 적는다', async ({
      page,
    }) => {
      await mockRoutes(page, {
        features: [PORT],
        cards: { [PORT.feature_id]: PORT_ON },
        overrides: { ferry: { status: 404, code: 'FERRY_TIMETABLE_UNAVAILABLE' } },
      });
      const sheet = await openExploreDetailSheet(page, PORT);
      await expect(sheet).toContainText('시간표를 받지 못했어요.');
      await expect(sheet.getByRole('button', { name: '전체 시간표' })).toHaveCount(0);
      await expect(sheet.getByTestId(`${ID}-address`)).toBeVisible();
    });
  });
}

test.describe('교통 장소 상세 시트 — 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('교통 장소 상세 시트 — 390px 공항 시트가 가로로 넘치지 않는다', async ({ page }) => {
    await mockRoutes(page, { cards: { [EXPLORE_FEATURE.feature_id]: AIRPORT_ON } });
    const sheet = await openExploreDetailSheet(page);
    await expect(sheet.getByTestId(`${ID}-airport-flights-list`)).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const box = await sheet.getByTestId(`${ID}-airport-flights-direction-departure`).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await sheet.getByRole('button', { name: '주차장', exact: true }).click();
    await expect(sheet.getByTestId(`${ID}-airport-parking-lots`)).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test('교통 장소 상세 시트 — 390px 지하철역 시트가 가로로 넘치지 않는다', async ({ page }) => {
    await mockRoutes(page, {
      features: [STATION_A],
      cards: {
        [STATION_A.feature_id]: { transport_ref: STATION_REF, station_timetable_available: true },
      },
    });
    const sheet = await openExploreDetailSheet(page, STATION_A);
    const line = sheet.getByRole('region', { name: '서울교통공사 1호선 시간표' });
    await expect(line.getByRole('list', { name: '다음 열차' })).toBeVisible();
    await expect(line.getByRole('list', { name: '앞뒤 역' })).toBeVisible();
    await sheet.getByRole('button', { name: '전체 시간표' }).click();
    await expect(sheet.getByRole('table')).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  /** 보이는 글자 칸이 잘리거나, 좁아서 한 글자씩 꺾이지 않는다. */
  const squeezed = (area: Locator) =>
    area.evaluate((root) =>
      [...root.querySelectorAll('p, span, dt, dd, th, td, button, a')]
        .filter((el) => el.textContent!.trim().length > 2 && !el.closest('.sr-only'))
        .filter((el) => {
          const { width } = el.getBoundingClientRect();
          const font = parseFloat(getComputedStyle(el).fontSize);
          const narrow = /[가-힣]{2}/.test(el.textContent!) && width < font * 1.9;
          return width > 0 && (el.scrollWidth - el.clientWidth > 1 || narrow);
        })
        .filter((el) => getComputedStyle(el).display !== 'inline')
        .filter((el) => !el.classList.contains('truncate'))
        .map((el) => el.textContent),
    );

  for (const percent of [100, 200]) {
    test(`교통 장소 상세 시트 — 출발 수속과 공항버스가 320px, 글자 ${percent}%에서 잘리지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      const gateRow = (terminal: string, name: string, wait: number | null) => ({
        terminal,
        gate_id: name,
        name,
        wait_minutes: wait,
        wait_over_limit: false,
        operating_hours: '04:00 ~ 22:00',
        smart_pass_only: false,
        observed_at: iso(-3),
        collected_at: iso(-2),
        is_stale: false,
      });
      const bus = {
        provider_id: '1',
        name: '6000',
        category: '시내버스',
        boarding_location: '제1여객터미널 1층 6번 승강장',
        route: '공항 → 솔빛역 → 달빛시외버스터미널 → 별빛호텔',
        suspended: false,
        cash_fare: 18000,
        card_fare: 17000,
        first_time: '05:00',
        last_time: '24:10',
        interval: '20~30분 (주말은 30~40분)',
        contact: '000-0000-0000',
      };
      await mockRoutes(page, {
        cards: { [EXPLORE_FEATURE.feature_id]: AIRPORT_ON },
        overrides: {
          departure: {
            body: {
              airport_code: 'GMP',
              congestion: null,
              process_time: null,
              departure_gates: [
                gateRow('T1', '3번 출국장 서쪽', 7),
                gateRow('T2', '1번 출국장', 12),
                gateRow('T1', '5번 출국장', null),
              ],
            },
          },
          buses: {
            body: {
              airport_code: 'GMP',
              provider: '인천국제공항공사',
              collected_at: iso(-600),
              items: [bus, { ...bus, provider_id: '2', name: '7000', suspended: true }],
            },
          },
        },
      });
      const sheet = await openExploreDetailSheet(page);
      await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
      const now = sheet.getByTestId('airport-now');
      await now.getByRole('button', { name: '출국장 3곳 모두 보기' }).click();
      expect(await squeezed(now)).toEqual([]);
      await sheet.getByRole('button', { name: '공항버스', exact: true }).click();
      const buses = sheet.getByTestId('airport-buses');
      await buses.getByRole('button', { name: /^6000/ }).click();
      await buses.getByRole('button', { name: /운행 중지로 안내된 노선/ }).click();
      expect(await squeezed(buses)).toEqual([]);
      expect(await squeezed(sheet.getByRole('group', { name: '공항 정보' }))).toEqual([]);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });

    test(`교통 장소 상세 시트 — 들르는 항구와 시설이 320px, 글자 ${percent}%에서 잘리지 않는다`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      const call = (port_name: string, back = true) => ({
        port_name,
        stops_forward: true,
        stops_reverse: back,
      });
      const body = ferryBody(PORT_KEY, '');
      await mockRoutes(page, {
        features: [PORT],
        cards: { [PORT.feature_id]: PORT_ON },
        overrides: {
          ferry: {
            body: {
              ...body,
              departures: body.departures.map((boat) => ({
                ...boat,
                vehicle_capacity: 40,
                booking_url: 'https://example.com/book',
              })),
              notices: [
                {
                  title: '인천 여객선 운임 지원',
                  provider: '인천광역시',
                  url: 'https://example.com/fare',
                  checked_on: '2027-01-02',
                },
              ],
            },
          },
          supplement: {
            body: {
              port_key: PORT_KEY,
              port_name: '인천',
              routes: [
                {
                  licensed_route_code: 'A',
                  licensed_route_name: '인천 - 덕적도 - 울도',
                  recently_operated: true,
                  monthly: [
                    {
                      month: '202611',
                      planned_sailings: 120,
                      operated_sailings: 104,
                      weather_cancellations: 11,
                    },
                  ],
                  services: [
                    { name: null, stops: [call('인천'), call('소이작도', false), call('덕적도')] },
                  ],
                },
              ],
              facilities: [
                {
                  provider_id: '1',
                  reference_date: '2024-10-20',
                  name: '인천',
                  route_name: 'A',
                  facility_type: '여객터미널',
                  facility_capacity: 1200,
                  ticket_office: '터미널 안 매표소',
                  berth_type: '부잔교',
                },
              ],
              collected_at: { routes: iso(-600), route_monthly: null },
            },
          },
        },
      });
      const sheet = await openExploreDetailSheet(page, PORT);
      await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
      const more = sheet.getByTestId('ferry-more');
      await more.getByRole('button', { name: /2026년 11월 계획/ }).click();
      await more.getByRole('button', { name: /^항구 시설/ }).click();
      expect(await squeezed(more)).toEqual([]);
      await sheet.getByRole('button', { name: '전체 시간표' }).click();
      const full = sheet.getByRole('region', { name: '전체 시간표' });
      await expect(full.getByRole('link', { name: '예약 사이트' }).first()).toBeVisible();
      await expect(full).toContainText('차량 40대까지 싣는 배');
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const [width, percent] of [
    [320, 100],
    [320, 200],
    [390, 200],
  ] as const) {
    test(`교통 장소 상세 시트 — 긴 앞뒤 역 이름이 잘리지 않는다 (${width}px, 글자 ${percent}%)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const key = LINE_A.identity_key;
      const body = neighborsBody(key);
      const side = (name: string) => ({ status: 'known', stops: [stop(name)] });
      await mockRoutes(page, {
        features: [STATION_A],
        cards: {
          [STATION_A.feature_id]: { transport_ref: STATION_REF, station_timetable_available: true },
        },
        overrides: {
          [`detail:${key}`]: {
            body: {
              ...body,
              station_name: '동대문역사문화공원',
              routes: [
                { ...body.routes[0]!, previous: side('을지로4가'), next: side('디지털미디어시티') },
              ],
            },
          },
        },
      });
      const sheet = await openExploreDetailSheet(page, STATION_A);
      const band = sheet.getByRole('list', { name: '앞뒤 역' });
      await expect(band).toBeVisible();
      await page.addStyleTag({ content: `html { font-size: ${percent}% !important; }` });
      const names = band.getByRole('listitem');
      await expect(names).toHaveText(['을지로4가', '동대문역사문화공원', '디지털미디어시티']);
      for (const item of [band, ...(await names.all())]) {
        const box = await item.evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            over: el.scrollWidth - el.clientWidth,
            tall: el.scrollHeight - el.clientHeight,
            // 글자가 들어갈 너비. 0이면 이름이 통째로 사라진다.
            room: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
            font: parseFloat(style.fontSize),
          };
        });
        expect(box.over).toBeLessThanOrEqual(0);
        expect(box.tall).toBeLessThanOrEqual(0);
        expect(box.room).toBeGreaterThanOrEqual(box.font);
        expect(box.font).toBe((14 * percent) / 100);
      }
    });
  }
});
