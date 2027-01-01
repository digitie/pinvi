import type { Page } from '@playwright/test';
import { detailCard, featureIdOf, json, mockRoutes, POI, TRIP_VIEW } from './placeFixtures';

const DATE = '2027-01-16';
const RISE_SET = {
  locdate: DATE,
  status: 'success',
  sunrise_at: `${DATE}T07:38:00+09:00`,
  sunset_at: `${DATE}T17:29:00+09:00`,
  moonrise_at: null,
  moonset_at: null,
  fetched_at: null,
  updated_at: '2026-06-01T09:00:00+09:00',
};
export const SKY_POI = {
  ...POI,
  title: '정동진',
  feature_id: 'feat-beach',
  feature: { coord: { lon: 129.0337, lat: 37.6904 }, category: '해변' },
  marker_icon: 'beach',
  planned_arrival_at: `${DATE}T07:20:00+09:00`,
  rise_set: RISE_SET,
};
const SECOND_POI = {
  ...SKY_POI,
  poi_id: '44444444-4444-4444-8444-444444444445',
  sort_order: '0200',
  title: '안목해변',
  feature_id: 'feat-beach-2',
  feature: { coord: { lon: 128.947, lat: 37.772 }, category: '해변' },
  planned_arrival_at: null,
};
const [first, second] = TRIP_VIEW.days as [
  (typeof TRIP_VIEW.days)[number],
  (typeof TRIP_VIEW.days)[number],
];
const SKY_TRIP = {
  ...TRIP_VIEW,
  trip: { ...TRIP_VIEW.trip, title: '동해 해돋이 여행', start_date: DATE, end_date: '2027-01-17' },
  days: [
    {
      ...first,
      date: DATE,
      effective_date: DATE,
      rise_set: RISE_SET,
      rise_set_reference: SKY_POI.title,
      pois: [SKY_POI],
    },
    {
      ...second,
      date: '2027-01-17',
      effective_date: '2027-01-17',
      rise_set: { ...RISE_SET, locdate: '2027-01-17' },
      rise_set_reference: SECOND_POI.title,
      pois: [SECOND_POI],
    },
  ],
};

/** 정동진에 07:20 도착하는 여행 */
export async function mockSkyTrip(page: Page) {
  await mockRoutes(page);
  await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => SKY_TRIP);
  await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, (url) => {
    const poi = featureIdOf(url) === SKY_POI.feature_id ? SKY_POI : SECOND_POI;
    return {
      ...detailCard(poi.feature_id),
      name: poi.title,
      coord: poi.feature.coord,
      category_label: '해변',
      address_line: '강원 강릉시',
      phone: null,
      business_hours: null,
      introduction: null,
    };
  });
}

/** 내 위치 단추의 동의를 이미 한 이용자 */
export const mockLocationConsent = (page: Page) =>
  json(page, /.*\/users\/me\/consents$/, () =>
    ['lbs_tos', 'location_collection'].map((consent_type) => ({
      consent_type,
      version: 'v1.0',
      agreed_at: '2026-06-10T00:00:00Z',
      withdrawn_at: null,
    })),
  );

/** 세로로 눕혀 든 휴대폰을 `heading`(자북 기준)으로 돌린다. */
export function turnPhone(page: Page, heading: number) {
  return page.evaluate((angle) => {
    // 시험용 브라우저는 창이 세로여도 화면이 90° 돌아갔다고 알린다.
    Object.defineProperty(screen.orientation, 'angle', { configurable: true, value: 0 });
    window.dispatchEvent(
      new DeviceOrientationEvent('deviceorientationabsolute', {
        absolute: true,
        alpha: (360 - angle) % 360,
        beta: 0,
        gamma: 0,
      }),
    );
  }, heading);
}
