import { type Page } from './fixtures';
import { mockTripUser } from './tripUser';
const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';
const DATE = '2026-07-01';
const DATE2 = '2026-07-02';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const forecast = (
  key: string,
  value: number,
  unit: string | null,
  provider = 'python-kma-api',
  date = DATE,
) => ({
  metric_key: key,
  metric_name: null,
  forecast_style: 'short',
  timeline_bucket: 'forecast',
  valid_at: `${date}T15:00:00+09:00`,
  issued_at: `${DATE}T05:00:00+09:00`,
  provider,
  value_number: value,
  value_text: null,
  unit,
});

const DAY_CARD = {
  asof: `${DATE}T00:00:00+09:00`,
  latest_at: `${DATE}T11:00:00+09:00`,
  is_stale: true,
  source_styles: ['short'],
  metrics: [
    forecast('TMP', 5.2, 'deg_c'),
    forecast('TMN', 5, 'deg_c'),
    forecast('TMX', 13, 'deg_c'),
    forecast('SKY', 4, 'code'),
    forecast('POP', 30, '%'),
    forecast('FEELS_LIKE', 5.2, 'deg_c', 'openweathermap'),
    forecast('CLOUD_COVER', 0, '%', 'openweathermap'),
    forecast('REH', 78, '%', 'openweathermap'),
    // 2일차(선택 안 한 일자) — 날짜 칩 팝업으로 본다.
    forecast('TMP', 8, 'deg_c', 'python-kma-api', DATE2),
    forecast('TMN', 2, 'deg_c', 'python-kma-api', DATE2),
    forecast('TMX', 11, 'deg_c', 'python-kma-api', DATE2),
    forecast('SKY', 1, 'code', 'python-kma-api', DATE2),
    forecast('POP', 10, '%', 'python-kma-api', DATE2),
  ],
};

const POI = {
  poi_id: poiId,
  feature_id: 'feat-bella',
  sort_order: '0100',
  title: '벨라스테이춘천',
  feature: { coord: { lon: 127.73, lat: 37.88 }, category: '숙박' },
  marker_color: 'P-09',
  marker_icon: 'lodging',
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
};

const TRIP_VIEW = {
  trip: {
    trip_id: tripId,
    owner_user_id: userId,
    title: '춘천 1박 2일',
    description: null,
    region_hint: '춘천',
    primary_region_code: '51',
    primary_region_source: 'manual',
    start_date: DATE,
    end_date: '2026-07-02',
    visibility: 'private',
    status: 'planned',
    version: 1,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  },
  days: [
    {
      day_index: 1,
      date: DATE,
      effective_date: DATE,
      title: '1일차',
      holidays: [],
      weather_cards: { 'card-1': DAY_CARD },
      weather_by_feature_id: { 'feat-bella': { state: 'found', card_key: 'card-1' } },
      pois: [POI],
    },
    {
      day_index: 2,
      date: DATE2,
      effective_date: DATE2,
      title: '2일차',
      holidays: [],
      weather_cards: { 'card-1': DAY_CARD },
      weather_by_feature_id: { 'feat-bella': { state: 'found', card_key: 'card-1' } },
      pois: [{ ...POI, poi_id: '44444444-4444-4444-8444-444444444445', sort_order: '0200' }],
    },
  ],
  companions: [],
  share_links: [],
  broken_feature_count: 0,
};

const MAP_FEATURE = {
  feature_id: 'feat-pharmacy',
  kind: 'place',
  name: '늘푸른약국',
  coord: { lon: 127.7335, lat: 37.8815 },
  category: '약국',
  category_label: '약국',
  marker_color: 'P-05',
  marker_icon: 'pharmacy',
};
// 탐색 지도 기본 중심(서울시청) — 진입하자마자 화면 가운데.
const EXPLORE_FEATURE = {
  ...MAP_FEATURE,
  feature_id: 'feat-pharmacy-seoul',
  coord: { lon: 126.978, lat: 37.5665 },
};

const OVERVIEW =
  '춘천 중앙시장 옆 오래된 동네 약국이다. 여행 중 상비약과 간단한 처방약을 구할 수 있고, 주말 오전에도 문을 연다. 주차는 시장 공영주차장을 이용한다.';

function detailCard(featureId: string) {
  return {
    kind: 'place',
    feature_id: featureId,
    name: '늘푸른약국',
    coord: (featureId === EXPLORE_FEATURE.feature_id ? EXPLORE_FEATURE : MAP_FEATURE).coord,
    category_label: '약국',
    address_line: '강원 춘천시 중앙로 12',
    phone: '033-123-4567',
    business_hours: ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일']
      .map((day) => `${day}: 09:00~19:00`)
      .join('\n'),
    introduction: {
      provider: 'tourapi',
      attribution: '한국관광공사',
      reference_date: null,
      overview: OVERVIEW,
      images: [
        {
          url: 'https://tong.visitkorea.or.kr/cms/resource/e2e/1.png',
          alt: '늘푸른약국 외관',
          kogl_type: 1,
          no_derivatives: false,
          license_label: '공공누리 제1유형: 출처표시',
          license_url: 'https://www.kogl.or.kr/info/licenseType1.do',
        },
      ],
    },
  };
}

/** 장소 날씨(현재) — 실행 시각 기준 실황이어야 "현재 기온"이 뜬다. */
function featureWeather(featureId: string) {
  const observed = new Date(Date.now() - 30 * 60_000).toISOString();
  return {
    feature_id: featureId,
    asof: null,
    latest_at: observed,
    is_stale: false,
    source_styles: ['nowcast'],
    metrics: [
      {
        metric_key: 'T1H',
        forecast_style: 'nowcast',
        provider: 'python-kma-api',
        observed_at: observed,
        value_number: 6,
        unit: 'deg_c',
      },
      {
        metric_key: 'PTY',
        forecast_style: 'nowcast',
        provider: 'python-kma-api',
        observed_at: observed,
        value_number: 1,
      },
    ],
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

const featureIdOf = (url: URL) => decodeURIComponent(url.pathname.split('/').slice(-2)[0] ?? '');

async function mockRoutes(page: Page) {
  // 원천 이미지·바탕지도 tile은 1×1 PNG — 외부 망에 나가지 않는다.
  await page.route(/^https:\/\/tong\.visitkorea\.or\.kr\/.*/, (route) =>
    route.fulfill({ contentType: 'image/png', body: PNG }),
  );
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: userId }));
  await mockTripUser(page, userId);
  await json(page, /.*\/trips\/[0-9a-f-]{36}\/comments(\?.*)?$/, () => []);
  await json(page, /.*\/features\/[^/]+\/weather(\?.*)?$/, (url) =>
    featureWeather(featureIdOf(url)),
  );
  await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, (url) =>
    detailCard(featureIdOf(url)),
  );
  await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
    items: [MAP_FEATURE, EXPLORE_FEATURE],
    clusters: [],
    cluster_unit: 'individual',
    zoom: 15,
    bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.9, lat_max: 37.95 },
  }));
  await json(page, /.*\/weather\/markers-in-bounds(\?.*)?$/, () => ({
    items: [],
    zoom: 15,
    bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.9, lat_max: 37.95 },
  }));
  await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => TRIP_VIEW);
}

export {
  DATE,
  EXPLORE_FEATURE,
  MAP_FEATURE,
  OVERVIEW,
  POI,
  TRIP_VIEW,
  detailCard,
  featureIdOf,
  featureWeather,
  forecast,
  json,
  mockRoutes,
  poiId,
  tripId,
};
