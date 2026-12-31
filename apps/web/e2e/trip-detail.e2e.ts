import { mockTripUser } from './tripUser';
import { coveredBy, expectNoticeClear, cutBasemap, NOTICE_VIEWPORTS } from './basemap-notice';
import { expect, test, type Locator, type Page } from './fixtures';
import {
  clickDayRename,
  closeMobileTripPanel,
  openDayInfo,
  openMobileTripPanel,
  realtimeStatus,
  choosePoiMenu,
  selectedDayPlaces,
} from './tripUi';

const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';
const snapshotPoiId = '44444444-4444-4444-8444-444444444445';
const brokenPoiId = '44444444-4444-4444-8444-444444444446';
const manualPoiId = '44444444-4444-4444-8444-444444444447';
const unverifiedPoiId = '44444444-4444-4444-8444-444444444448';
const retiredPoiId = '44444444-4444-4444-8444-444444444449';
const suppressedPoiId = '44444444-4444-4444-8444-444444444450';
const companionId = '55555555-5555-4555-8555-555555555555';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

const TRIP_VIEW = {
  trip: {
    trip_id: tripId,
    owner_user_id: userId,
    title: '부산 2박 3일',
    description: null,
    region_hint: '부산',
    primary_region_code: '26',
    primary_region_source: 'manual',
    start_date: '2026-07-01',
    end_date: '2026-07-03',
    visibility: 'private',
    status: 'planned',
    version: 1,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  },
  days: [
    {
      day_index: 1,
      date: '2026-07-01',
      effective_date: '2026-07-01',
      title: '1일차',
      holidays: [],
      weather_cards: {},
      weather_by_feature_id: {},
      pois: [
        {
          poi_id: poiId,
          feature_id: 'feat-haeundae',
          sort_order: '0100',
          title: '해운대 해수욕장',
          feature: { coord: { lon: 129.16, lat: 35.158 } },
          marker_color: 'P-07',
          marker_icon: 'swimming',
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
  companions: [
    {
      companion_id: companionId,
      trip_id: tripId,
      user_id: null,
      invited_email: 'friend@example.com',
      invited_nickname: '동행',
      role: 'editor',
      invited_at: '2026-06-01T09:00:00+09:00',
      joined_at: null,
      created_at: '2026-06-01T09:00:00+09:00',
      updated_at: '2026-06-01T09:00:00+09:00',
    },
  ],
  share_links: [],
  broken_feature_count: 0,
};

const BASE_MARKER_DAY = TRIP_VIEW.days[0]!;
const BASE_MARKER_POI = BASE_MARKER_DAY.pois[0]!;
const DAY_ATTACHMENT = {
  attachment_id: '66666666-6666-4666-8666-666666666666',
  trip_id: tripId,
  trip_poi_id: null,
  source_attachment_id: null,
  bucket: 'pinvi-media',
  storage_key: 'user-uploads/trip_day_attachment/u/2026/07/day-plan.pdf',
  original_filename: 'day-plan.pdf',
  content_type: 'application/pdf',
  byte_size: 2048,
  public_url: null,
  role: 'document',
  description: null,
  sort_order: 0,
  created_at: '2026-06-01T09:00:00+09:00',
  updated_at: '2026-06-01T09:00:00+09:00',
};
const POI_ATTACHMENT = {
  ...DAY_ATTACHMENT,
  attachment_id: '77777777-7777-4777-8777-777777777777',
  trip_poi_id: poiId,
  storage_key: 'user-uploads/poi_attachment/u/2026/07/ticket.jpg',
  original_filename: 'ticket.jpg',
  content_type: 'image/jpeg',
  byte_size: 1024,
  role: 'image',
};

const MARKER_VIEW = {
  ...TRIP_VIEW,
  days: [
    {
      ...BASE_MARKER_DAY,
      pois: [
        {
          ...BASE_MARKER_POI,
          title: '해운대 custom',
          feature: {
            coord: { lon: 129.16, lat: 35.158 },
            marker_color: 'P-07',
            marker_icon: 'swimming',
            category: '해수욕장',
          },
          marker_color: 'P-10',
          marker_icon: 'lodging',
        },
        {
          ...BASE_MARKER_POI,
          poi_id: snapshotPoiId,
          feature_id: 'feat-heritage',
          title: '국가유산 snapshot',
          feature: {
            coord: { lon: 126.977, lat: 37.5796 },
            marker_color: 'P-03',
            marker_icon: 'monument',
            category: '국가유산',
          },
          marker_color: null,
          marker_icon: null,
        },
        {
          ...BASE_MARKER_POI,
          poi_id: brokenPoiId,
          feature_id: 'feat-notice-broken',
          title: '공지 broken',
          feature: { coord: { lon: 127.02, lat: 37.56 }, category: '공지' },
          marker_color: null,
          marker_icon: null,
          feature_resolution_state: 'missing',
          feature_link_broken_at: '2026-06-28T09:00:00+09:00',
        },
        {
          ...BASE_MARKER_POI,
          poi_id: unverifiedPoiId,
          feature_id: 'feat-transport-unverified',
          title: '저장된 미확인 장소',
          feature: { coord: { lon: 127.03, lat: 37.57 }, category: '관광지' },
          marker_color: null,
          marker_icon: null,
          feature_resolution_state: 'unverified',
          feature_link_broken_at: null,
        },
        {
          ...BASE_MARKER_POI,
          poi_id: retiredPoiId,
          feature_id: 'feat-retired',
          title: '종료된 장소 저장본',
          feature: { coord: { lon: 127.04, lat: 37.58 }, category: '관광지' },
          marker_color: null,
          marker_icon: null,
          feature_resolution_state: 'retired',
          feature_link_broken_at: '2026-06-29T09:00:00+09:00',
        },
        {
          ...BASE_MARKER_POI,
          poi_id: suppressedPoiId,
          feature_id: 'feat-suppressed',
          title: '비공개 장소 저장본',
          feature: { coord: { lon: 127.05, lat: 37.59 }, category: '관광지' },
          marker_color: null,
          marker_icon: null,
          feature_resolution_state: 'suppressed',
          feature_link_broken_at: null,
        },
      ],
    },
  ],
  broken_feature_count: 2,
};

const LAYER_VIEW = {
  ...TRIP_VIEW,
  days: [
    BASE_MARKER_DAY,
    {
      ...BASE_MARKER_DAY,
      day_index: 2,
      date: '2026-07-02',
      title: '2일차',
      pois: [
        {
          ...BASE_MARKER_POI,
          poi_id: snapshotPoiId,
          feature_id: 'feat-gamcheon',
          title: '감천문화마을',
          feature: {
            coord: { lon: 129.01, lat: 35.1 },
            marker_color: 'P-04',
            marker_icon: 'camera',
            category: '마을',
          },
          marker_color: 'P-04',
          marker_icon: 'camera',
        },
      ],
    },
  ],
};

const HOLIDAY_VIEW = {
  ...TRIP_VIEW,
  trip: {
    ...TRIP_VIEW.trip,
    start_date: '2026-08-15',
    end_date: '2026-08-16',
  },
  days: [
    {
      ...BASE_MARKER_DAY,
      date: '2026-08-15',
      holidays: [{ date: '2026-08-15', name: '광복절', dataset: 'holidays' }],
    },
  ],
};

type MutableTripDetailView = Omit<typeof TRIP_VIEW, 'trip' | 'days'> & {
  trip: Omit<typeof TRIP_VIEW.trip, 'start_date' | 'end_date'> & {
    start_date: string | null;
    end_date: string | null;
  };
  days: unknown[];
};

interface MockTripDetailOptions {
  attachmentsByPath?: (pathname: string) => unknown[];
  onWeatherRequest?: (url: URL) => void;
  featuresInBounds?: unknown | (() => unknown);
  /** detail-card 응답에 덧씌울 값(기본: 소개·이용 안내 없는 place 카드). */
  detailCard?: (featureId: string) => Record<string, unknown>;
}

function emptyFeaturesInBounds() {
  return {
    items: [],
    clusters: [],
    cluster_unit: 'individual',
    zoom: 12,
    bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
  };
}

async function mockTripDetailRoutes(
  page: Page,
  tripView: unknown | (() => unknown) = TRIP_VIEW,
  options: MockTripDetailOptions = {},
) {
  await page.route(/.*\/auth\/refresh$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { user_id: userId } }),
    });
  });

  await mockTripUser(page, userId);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/comments(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/.*attachments(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const pathname = new URL(request.url()).pathname;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: options.attachmentsByPath?.(pathname) ?? [] }),
    });
  });

  await page.route(/.*\/features\/[^/]+\/weather(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const url = new URL(request.url());
    options.onWeatherRequest?.(url);
    const parts = url.pathname.split('/');
    const featureId = decodeURIComponent(parts[parts.length - 2] ?? '');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          feature_id: featureId,
          asof: null,
          latest_at: null,
          is_stale: false,
          source_styles: [],
          metrics: [],
        },
      }),
    });
  });

  // 장소 정보 패널의 출처 소개(TourAPI)는 지도 상세 카드를 읽는다 — 소개 없는 place 카드로 답한다.
  await page.route(/.*\/features\/[^/]+\/detail-card(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const parts = new URL(request.url()).pathname.split('/');
    const featureId = decodeURIComponent(parts[parts.length - 2] ?? '');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          kind: 'place',
          feature_id: featureId,
          name: featureId,
          introduction: null,
          visit_guide: null,
          ...options.detailCard?.(featureId),
        },
      }),
    });
  });

  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const data =
      typeof options.featuresInBounds === 'function'
        ? options.featuresInBounds()
        : (options.featuresInBounds ?? emptyFeaturesInBounds());
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data }),
    });
  });

  await page.route(/.*\/users\/me\/telegram-targets$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/telegram-targets$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: typeof tripView === 'function' ? tripView() : tripView }),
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

async function expectMyMapsDetailLayout(page: Page) {
  const panel = page.getByTestId('trip-detail-panel');
  const map = page.getByTestId('trip-detail-map');

  await expect(panel).toBeVisible();
  await expect(map).toBeVisible();

  const panelBox = await panel.boundingBox();
  const mapBox = await map.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(mapBox).not.toBeNull();
  // 지도는 창 너비를 다 쓰고 여행 패널은 그 위 왼쪽에 뜬다(소유자 2026-12-22).
  expect(mapBox!.x).toBe(0);
  expect(mapBox!.width).toBe(page.viewportSize()!.width);
  expect(panelBox!.x).toBe(mapBox!.x);
  expect(panelBox!.y).toBe(mapBox!.y);
  expect(panelBox!.width).toBe(440);
  expect(panelBox!.y + panelBox!.height).toBe(mapBox!.y + mapBox!.height);
  expect(mapBox?.height ?? 0).toBeGreaterThan(500);
}

/**
 * 모바일 패널은 아래 시트다(소유자 2026-11-16: 지도 아닌 영역이 지도보다 컸다). 접힌 시트는 지도 아래쪽에
 * 붙어 지도 폭 전체를 쓰고, 위 작업 헤더와 시트 사이에 보이는 지도가 시트보다 크다.
 */
async function expectMobileSheetLayout(page: Page) {
  const panel = page.getByTestId('trip-detail-panel');
  const map = page.getByTestId('trip-detail-map');
  const topPanel = page.getByTestId('trip-top-panel');

  await expect(panel).toBeVisible();
  await expect(map).toBeVisible();
  // 2026-12-12: the sheet opens expanded (list first) — shrink it to the half-height sheet first.
  const shrink = page.getByRole('button', { name: '패널 줄이기' });
  if (await shrink.isVisible()) await shrink.click();
  await expect(page.getByRole('button', { name: '패널 펼치기' })).toBeVisible();

  const panelBox = (await panel.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  const topBox = (await topPanel.boundingBox())!;
  expect(mapBox.height).toBeGreaterThan(500);
  // 아래에 붙은 시트. 폭은 640px까지이고 가운데에 선다.
  expect(Math.abs(panelBox.width - Math.min(640, mapBox.width))).toBeLessThan(2);
  expect(Math.abs(panelBox.x + panelBox.width / 2 - (mapBox.x + mapBox.width / 2))).toBeLessThan(2);
  expect(Math.abs(panelBox.y + panelBox.height - (mapBox.y + mapBox.height))).toBeLessThan(2);
  // 헤더 아래·시트 위로 보이는 지도 > 시트
  const visibleMap = panelBox.y - (topBox.y + topBox.height);
  expect(visibleMap).toBeGreaterThan(panelBox.height);

  // 펼치면 작업 헤더 아래까지 덮고, 다시 줄일 수 있다.
  await page.getByRole('button', { name: '패널 펼치기' }).click();
  const expanded = (await panel.boundingBox())!;
  expect(expanded.y).toBeGreaterThanOrEqual(topBox.y + topBox.height - 1);
  expect(expanded.height).toBeGreaterThan(panelBox.height);
  await page.getByRole('button', { name: '패널 줄이기' }).click();
  expect((await panel.boundingBox())!.height).toBeCloseTo(panelBox.height, 0);
}

async function expectMobileMapFirstLayout(page: Page) {
  const topPanel = page.getByTestId('trip-top-panel');
  const map = page.getByTestId('trip-detail-map');

  await expect(topPanel).toBeVisible();
  await expect(map).toBeVisible();
  await expect(page.getByLabel('사용자 메뉴')).toHaveCount(0);

  const topPanelBox = await topPanel.boundingBox();
  const mapBox = await map.boundingBox();
  expect(topPanelBox).not.toBeNull();
  expect(mapBox).not.toBeNull();
  expect(topPanelBox?.height ?? 999).toBeLessThan(72);
  expect(mapBox?.y ?? 999).toBeLessThan(4);
  expect(mapBox?.height ?? 0).toBeGreaterThan(850);
}

async function installClosingWebSocket(page: Page, code: number, reason: string) {
  await page.addInitScript(
    ({ closeCode, closeReason }) => {
      class ClosingWebSocket extends EventTarget {
        static readonly CONNECTING = 0;
        static readonly OPEN = 1;
        static readonly CLOSING = 2;
        static readonly CLOSED = 3;

        readonly url: string;
        readyState = ClosingWebSocket.CONNECTING;

        constructor(url: string) {
          super();
          this.url = url;
          window.setTimeout(() => {
            this.readyState = ClosingWebSocket.OPEN;
            this.dispatchEvent(new Event('open'));
            window.setTimeout(() => {
              this.readyState = ClosingWebSocket.CLOSED;
              this.dispatchEvent(
                new CloseEvent('close', {
                  code: closeCode,
                  reason: closeReason,
                  wasClean: false,
                }),
              );
            }, 20);
          }, 0);
        }

        send() {}

        close() {
          this.readyState = ClosingWebSocket.CLOSED;
          this.dispatchEvent(
            new CloseEvent('close', { code: 1000, reason: 'manual', wasClean: true }),
          );
        }
      }

      window.WebSocket = ClosingWebSocket as unknown as typeof WebSocket;
    },
    { closeCode: code, closeReason: reason },
  );
}

test('trip 상세가 TripView를 받아 헤더·POI·협업 섹션을 렌더링한다', async ({ page }) => {
  await mockTripDetailRoutes(page);

  await page.goto(`/trips/${tripId}`);

  await expect(page.getByTestId('trip-detail-shell')).toBeVisible();
  await expect(page.getByTestId('trip-top-panel')).toBeVisible();
  await expectMyMapsDetailLayout(page);
  await expectTripMapSurface(page);
  await expect(page.getByRole('heading', { name: '부산 2박 3일' })).toBeVisible();
  await expect(page.getByTestId('trip-layer-list')).toContainText('1일차');
  await expect(page.getByTestId('trip-detail-panel')).not.toContainText('Day plan');
  await expect(page.getByTestId('trip-layer-list')).not.toContainText('지도 레이어');
  await expect(page.getByTestId('trip-layer-list')).not.toContainText('일정 레이어');
  await expect(page.getByTestId('trip-layer-list')).not.toContainText('장소 추가');
  await expect(page.getByRole('tab', { name: '1일차' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '1일차 지도 표시' })).toBeChecked();
  await expect(page.getByTestId('trip-map-place-search')).toBeVisible();
  await expect(page.getByTestId('trip-detail-map').locator('aside')).toHaveCount(0);
  await expect(page.getByTestId('trip-poi-list')).toContainText('해운대 해수욕장');

  await page.getByRole('tab', { name: /동행/ }).click();
  await expect(page.getByTestId('companion-list')).toContainText('동행');
  await page.getByRole('tab', { name: '공유' }).click();
  await expect(page.getByTestId('trip-detail-panel')).toContainText('공유 링크');
  await page.getByRole('tab', { name: '파일' }).click();
  await expect(page.getByTestId('trip-detail-panel')).toContainText('첨부');
  await page.getByRole('tab', { name: '댓글' }).click();
  await expect(page.getByTestId('trip-detail-panel')).toContainText('댓글');
});

test('trip 상세가 공휴일인 일자를 날짜 UI에 표시한다', async ({ page }) => {
  await mockTripDetailRoutes(page, HOLIDAY_VIEW);

  await page.goto(`/trips/${tripId}`);

  // 특일 이름은 일자 ⓘ 팝업 맨 위(이름만, 2026-12-12)
  await page.getByTestId('trip-day-info').first().click();
  await expect(page.getByTestId('trip-day-holiday')).toHaveText('광복절');
  await page.keyboard.press('Escape');
});

test.describe('Samsung Internet 모바일 상세 레이아웃', () => {
  test.use({
    viewport: { width: 1180, height: 915 },
    deviceScaleFactor: 2.625,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  });

  test('큰 layout viewport에서도 상단 메뉴만 남기고 상세 패널을 아래 시트로 연다', async ({
    page,
  }) => {
    await mockTripDetailRoutes(page);

    await page.goto(`/trips/${tripId}`);

    // 2026-12-12: the sheet starts open and expanded (list first); the header toggle closes it.
    await expect(page.getByTestId('trip-detail-panel')).toBeVisible();
    await expect(page.getByRole('button', { name: '패널 펼치기' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '패널 줄이기' })).toBeVisible();
    await expect(page.getByRole('button', { name: '패널 접기' })).toBeHidden();
    await closeMobileTripPanel(page);
    await expectMobileMapFirstLayout(page);
    await expect(page.getByRole('button', { name: '일정 목록 보기' })).toBeVisible();
    await expect(page.getByTestId('trip-detail-map')).toBeVisible();
    await page.getByRole('button', { name: '일정 목록 보기' }).click();
    await expectMobileSheetLayout(page);
    await expect(page.getByTestId('trip-detail-panel')).toContainText('1일차');
    await expect(page.getByTestId('trip-detail-panel')).not.toContainText('Day plan');
    await expect(page.getByTestId('trip-detail-panel')).not.toContainText('지도 레이어');
    await expect(page.getByTestId('trip-detail-panel')).not.toContainText('장소 추가');
    // one add-day row at the end of the day list (the drawer/header buttons were removed)
    await expect(page.getByTestId('trip-add-day')).toBeVisible();
    await expect(page.getByTestId('trip-add-day-drawer')).toHaveCount(0);
    await expect(page.getByTestId('trip-add-layer')).toHaveCount(0);
    await expect(page.getByTestId('trip-layer-list')).not.toContainText('이름 변경');
    // 시트 머리는 한 줄이다: 탭과 접기 단추. 여행 정보와 메뉴는 화면 맨 위 줄에 있다.
    const sheetHeader = page.getByTestId('trip-panel-sheet-header');
    await expect(sheetHeader.getByRole('tablist', { name: '여행 작업 탭' })).toBeVisible();
    await expect(page.getByTestId('trip-info')).toBeVisible();
    await expect(page.getByTestId('trip-actions-menu')).toBeVisible();
    await expect(sheetHeader.getByTestId('trip-panel-expand')).toBeVisible();
    await expect(page.getByTestId('trip-view-switch')).toHaveAccessibleName('지도 보기');
    const addDayBox = await page.getByTestId('trip-add-day').boundingBox();
    const tabsBox = await page.getByRole('tablist', { name: '여행 작업 탭' }).boundingBox();
    expect(addDayBox).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    expect(addDayBox?.y ?? 0).toBeGreaterThan(tabsBox?.y ?? 999);
    await page
      .getByRole('button', { name: /해운대 해수욕장/ })
      .first()
      .click();
    await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
    await expect(
      page.locator(`[data-testid="trip-map-marker-style"][data-poi-id="${poiId}"]`),
    ).toHaveAttribute('data-marker-selected', 'true');
  });
});

test('상세 지도는 왼쪽 일자 레이어 표시 상태만 반영하고 오른쪽 패널을 두지 않는다', async ({
  page,
}) => {
  await mockTripDetailRoutes(page, LAYER_VIEW);

  await page.goto(`/trips/${tripId}`);

  const secondMarker = page.locator(
    `[data-testid="trip-map-marker-style"][data-poi-id="${snapshotPoiId}"]`,
  );
  await expect(secondMarker).toHaveText('감천문화마을');
  await page.getByRole('tab', { name: /2일차/ }).click();
  await expect(page.getByTestId('trip-map-marker-style')).toHaveCount(1);
  await expect(secondMarker).toHaveAttribute('data-stop-number', '1');
  const selected = page.locator('[data-day-selected="true"]');
  await expect(selected).toHaveAttribute('data-day-index', '2');
  await expect(selected.getByRole('tab')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: '전체 일정 보기' }).click();
  await expect(page.getByTestId('trip-map-marker-style')).toHaveCount(2);
  await page.getByRole('checkbox', { name: '2일차 지도 표시' }).uncheck();
  await expect(secondMarker).toHaveCount(0);
  await expect(page.getByTestId('trip-detail-map').locator('aside')).toHaveCount(0);
});

test('여행 지도 marker는 5상태와 transport unverified를 구분한다', async ({ page }) => {
  await mockTripDetailRoutes(page, MARKER_VIEW);

  await page.goto(`/trips/${tripId}`);

  const custom = page.locator(`[data-testid="trip-map-marker-style"][data-poi-id="${poiId}"]`);
  const snapshot = page.locator(
    `[data-testid="trip-map-marker-style"][data-poi-id="${snapshotPoiId}"]`,
  );
  const broken = page.locator(
    `[data-testid="trip-map-marker-style"][data-poi-id="${brokenPoiId}"]`,
  );
  const unverified = page.locator(
    `[data-testid="trip-map-marker-style"][data-poi-id="${unverifiedPoiId}"]`,
  );
  const retired = page.locator(
    `[data-testid="trip-map-marker-style"][data-poi-id="${retiredPoiId}"]`,
  );
  const suppressed = page.locator(
    `[data-testid="trip-map-marker-style"][data-poi-id="${suppressedPoiId}"]`,
  );

  await expect(custom).toHaveAttribute('data-marker-color', 'P-10');
  await expect(custom).toHaveAttribute('data-marker-icon', 'lodging');
  await expect(custom).toHaveAttribute('data-marker-rendered-icon', 'lodging');
  await expect(custom).toHaveAttribute('data-marker-size', '33');
  await expect(custom).toHaveAttribute('data-marker-source', 'resolved');

  await expect(snapshot).toHaveAttribute('data-marker-color', 'P-03');
  await expect(snapshot).toHaveAttribute('data-marker-icon', 'monument');
  await expect(snapshot).toHaveAttribute('data-marker-rendered-icon', 'monument');
  await expect(snapshot).toHaveAttribute('data-marker-size', '33');
  await expect(snapshot).toHaveAttribute('data-marker-source', 'snapshot');
  await expect(snapshot).toHaveAttribute('data-marker-category', '국가유산');

  await expect(broken).toHaveAttribute('data-marker-color', 'P-14');
  await expect(broken).toHaveAttribute('data-marker-icon', 'alert');
  await expect(broken).toHaveAttribute('data-marker-rendered-icon', 'danger');
  await expect(broken).toHaveAttribute('data-marker-size', '33');
  await expect(broken).toHaveAttribute('data-marker-source', 'category');
  await expect(broken).toHaveAttribute('data-feature-resolution-state', 'missing');

  await expect(unverified).toHaveAttribute('data-feature-resolution-state', 'unverified');
  await expect(retired).toHaveAttribute('data-feature-resolution-state', 'retired');
  await expect(suppressed).toHaveAttribute('data-feature-resolution-state', 'suppressed');
  await expect(page.getByLabel('종료된 장소 정보').first()).toBeVisible();
  await expect(page.getByLabel('비공개 장소 정보').first()).toBeVisible();
  await expect(page.getByLabel('장소 정보 사용 불가').first()).toBeVisible();
  await expect(page.getByLabel('저장된 정보 · 최신 상태 확인 실패').first()).toBeVisible();

  await page
    .getByTestId('trip-poi-list')
    .locator('button[aria-current]')
    .filter({ hasText: '공지 broken' })
    .click();
  await expect(broken).toHaveAttribute('data-marker-selected', 'true');
  await expect(page.getByText(/라이브러리에서 삭제된 장소/)).toHaveCount(0);

  await page
    .getByTestId('trip-poi-list')
    .locator('button[aria-current]')
    .filter({ hasText: '저장된 미확인 장소' })
    .click();
  await expect(unverified).toHaveAttribute('data-marker-selected', 'true');

  // GitHub CI는 VWorld key 없이 fallback을 렌더링하므로 MapLibre Popup이 마운트되지 않는다.
  // 실제 popup 문구는 trip-feature-resolution-live-mutating.live.ts에서 검증한다.
});

test('여행 목록은 retired/suppressed/missing/unverified 안내와 broken count를 구분한다', async ({
  page,
}) => {
  await mockTripDetailRoutes(page, MARKER_VIEW);

  await page.goto(`/trips/${tripId}`);

  await expect(page.getByLabel('종료된 장소 정보').first()).toBeVisible();
  await expect(page.getByLabel('비공개 장소 정보').first()).toBeVisible();
  await expect(page.getByLabel('장소 정보 사용 불가').first()).toBeVisible();
  await expect(page.getByLabel('저장된 정보 · 최신 상태 확인 실패').first()).toBeVisible();
  await expect(page.getByText('정보 사용 불가 2곳').first()).toBeVisible();
});

test('여행 지도는 feature를 보이고 빈 좌표에서 주소 포함 POI를 생성한다', async ({ page }) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

  let createdBody: Record<string, unknown> | null = null;
  let currentView = structuredClone(TRIP_VIEW) as MutableTripDetailView;
  const mapFeature = {
    feature_id: 'feat-biff',
    kind: 'place',
    name: 'BIFF 광장',
    coord: { lon: 129.03, lat: 35.1 },
    category: '관광명소',
    marker_color: 'P-11',
    marker_icon: 'attraction',
  };

  await page.route(/.*\/geo\/reverse(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          status: 'ok',
          total: 1,
          candidates: [
            {
              address: {
                road: '부산 중구 비프광장로 36',
                jibun: '부산 중구 남포동5가',
              },
              region: {
                sido_code: '26',
                sigungu_code: '26110',
                sido_name: '부산광역시',
                sigungu_name: '중구',
              },
              source: 'road_address',
              distance_m: 12,
              confidence: 0.93,
            },
          ],
        },
      }),
    });
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/pois$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    createdBody = request.postDataJSON() as Record<string, unknown>;
    const snapshot = createdBody.feature_snapshot as Record<string, unknown>;
    const createdPoi = {
      ...BASE_MARKER_POI,
      poi_id: manualPoiId,
      feature_id: null,
      sort_order: String(createdBody.sort_order),
      title: String(snapshot.title),
      feature: snapshot,
      marker_color: createdBody.custom_marker_color as string,
      marker_icon: createdBody.custom_marker_icon as string,
      version: 1,
    };
    const firstDay = currentView.days[0] as typeof BASE_MARKER_DAY & {
      pois: Array<Record<string, unknown>>;
    };
    currentView = {
      ...currentView,
      days: [
        {
          ...firstDay,
          pois: [...firstDay.pois, createdPoi],
        },
      ],
    };
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          attachment_id: manualPoiId,
          trip_id: tripId,
          day_index: 1,
          sort_order: createdPoi.sort_order,
          feature_id: null,
          feature_link_broken_at: null,
          feature_snapshot: snapshot,
          custom_marker_color: createdPoi.marker_color,
          custom_marker_icon: createdPoi.marker_icon,
          planned_arrival_at: null,
          planned_departure_at: null,
          user_note: null,
          budget_amount: null,
          actual_amount: null,
          currency: 'KRW',
          user_url: null,
          rise_set: null,
          version: 1,
          created_at: '2026-06-01T09:00:00+09:00',
          updated_at: '2026-06-01T09:00:00+09:00',
        },
      }),
    });
  });

  await mockTripDetailRoutes(page, () => currentView, {
    featuresInBounds: {
      ...emptyFeaturesInBounds(),
      items: [mapFeature],
      bbox: { lng_min: 128.9, lat_min: 35.0, lng_max: 129.2, lat_max: 35.2 },
    },
  });

  await page.goto(`/trips/${tripId}`);
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(
    page.locator('[data-testid="trip-map-feature-style"][data-feature-id="feat-biff"]'),
  ).toHaveText('BIFF 광장');

  const canvas = page.locator('.maplibregl-canvas').first();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(
    (box?.x ?? 0) + Math.floor((box?.width ?? 600) / 2),
    (box?.y ?? 0) + Math.floor((box?.height ?? 600) / 2),
    { button: 'right' },
  );

  const dialog = page.getByTestId('manual-poi-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('manual-poi-address')).toContainText('부산 중구 비프광장로 36');
  await page.getByTestId('manual-poi-submit').click();

  await expect(
    page.locator(`[data-testid="trip-map-marker-style"][data-poi-id="${manualPoiId}"]`),
  ).toHaveText('부산 중구 비프광장로 36');
  expect(createdBody).not.toBeNull();
  const submittedBody = createdBody as unknown as Record<string, unknown>;
  expect(submittedBody).toMatchObject({
    day_index: 1,
    feature_id: null,
    custom_marker_color: 'P-08',
    custom_marker_icon: 'marker',
  });
  expect(submittedBody.feature_snapshot).toMatchObject({
    title: '부산 중구 비프광장로 36',
    address_label: '부산 중구 비프광장로 36',
    address: { road: '부산 중구 비프광장로 36' },
    region: { sido_code: '26', sigungu_code: '26110' },
  });
});

// 2026-12-01 — 여행 지도 분류 칩은 탐색 지도와 같다: 지도 feature 레이어만 고른 kind로 다시 불러 거르고, 여행 장소
// 마커는 그대로 둔다.
test('여행 지도 분류 칩은 지도 feature만 고른 kind로 다시 불러오고 여행 장소 마커는 남긴다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  const placeFeature = {
    feature_id: 'feat-trip-chip-place',
    kind: 'place',
    name: 'BIFF 광장',
    coord: { lon: 129.03, lat: 35.1 },
    category: '01000000',
    marker_color: 'P-11',
    marker_icon: 'attraction',
  };
  const eventFeature = {
    ...placeFeature,
    feature_id: 'feat-trip-chip-event',
    kind: 'event',
    name: '부산 불꽃축제',
    coord: { lon: 129.12, lat: 35.15 },
    category: '01090000',
  };
  await mockTripDetailRoutes(page);
  await mockTransportEnabled(page);
  await page.route(/.*\/transport\/markers-near(\?.*)?$/, (route) =>
    route.fulfill({
      json: {
        data: {
          radius_m: { fuel_station: 10000 },
          layers: [{ layer: 'fuel_station', status: 'ok', truncated: false, items: [] }],
        },
      },
    }),
  );
  const requested: string[][] = [];
  // 나중에 건 route가 먼저 맞는다 — mockTripDetailRoutes의 in-bounds를 이 검사의 것으로 덮는다.
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const kinds = new URL(request.url()).searchParams.getAll('kinds');
    requested.push(kinds);
    const items = [placeFeature, eventFeature].filter(
      (item) => kinds.length === 0 || kinds.includes(item.kind),
    );
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          ...emptyFeaturesInBounds(),
          items,
          bbox: { lng_min: 128.9, lat_min: 35.0, lng_max: 129.2, lat_max: 35.2 },
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  const feature = (id: string) =>
    page.locator(`[data-testid="trip-map-feature-style"][data-feature-id="${id}"]`);
  const tripMarkers = page.getByTestId('trip-map-marker-style');
  await expect(feature(placeFeature.feature_id)).toHaveCount(1);
  await expect(feature(eventFeature.feature_id)).toHaveCount(1);
  const tripMarkerCount = await tripMarkers.count();
  expect(tripMarkerCount).toBeGreaterThan(0);
  expect(requested.at(-1)).toEqual([]);

  const eventChip = page.getByTestId('map-kind-chip-event');
  await eventChip.click();
  await expect(eventChip).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => requested.at(-1)).toEqual(['event']);
  await expect(feature(placeFeature.feature_id)).toHaveCount(0);
  await expect(feature(eventFeature.feature_id)).toHaveCount(1);
  // 여행 장소 마커는 칩과 상관없다.
  await expect(tripMarkers).toHaveCount(tripMarkerCount);

  await page.getByTestId('map-kind-chip-all').click();
  await expect.poll(() => requested.at(-1)).toEqual([]);
  await expect(feature(placeFeature.feature_id)).toHaveCount(1);

  await page.getByTestId('transport-layer-toggle-fuel_station').click();
  await expect(feature(placeFeature.feature_id)).toHaveCount(0);
  await expect(feature(eventFeature.feature_id)).toHaveCount(0);
  await expect(tripMarkers).toHaveCount(tripMarkerCount);
  await page.getByTestId('map-kind-chip-all').click();
  await expect(feature(placeFeature.feature_id)).toHaveCount(1);
  await expect(feature(eventFeature.feature_id)).toHaveCount(1);

  // 눌린 '전체'를 다시 누르면 지도 장소만 비운다.
  await page.getByTestId('map-kind-chip-all').click();
  await expect(page.getByTestId('map-kind-chip-all')).toHaveAttribute('aria-pressed', 'false');
  await expect(feature(placeFeature.feature_id)).toHaveCount(0);
  await expect(feature(eventFeature.feature_id)).toHaveCount(0);
  await expect(tripMarkers).toHaveCount(tripMarkerCount);
});

// #733: 장소 추가 뒤 목록 행은 POST 응답으로 곧바로 보여야 한다. 그 뒤의 `GET /trips/{id}` 재조회는
// weather 보강을 기다려 운영에서 2~7 s(겹치면 15 s 이상) 걸린다 — 여기서는 그 재조회를 붙잡아 둔다.
test('검색 결과로 장소를 추가하면 느린 재조회를 기다리지 않고 목록에 곧바로 나타난다', async ({
  page,
}) => {
  const addedPoiId = '44444444-4444-4444-8444-444444444451';
  let created = false;
  let releaseReload: () => void = () => undefined;
  const reloadHeld = new Promise<void>((resolve) => {
    releaseReload = resolve;
  });

  await mockTripDetailRoutes(page);
  // 이 route가 mockTripDetailRoutes의 trip GET보다 나중에 등록돼 먼저 처리된다.
  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType()) || !created) return route.fallback();
    await reloadHeld;
    await route.fallback().catch(() => undefined);
  });
  await page.route(/.*\/search(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          results: [
            {
              source: 'feature',
              name: '광안리 해수욕장',
              coord: { lon: 129.118, lat: 35.153 },
              feature_id: 'feat-gwangalli',
              category: 'beach',
              category_label: '해수욕장',
              marker_color: 'P-07',
              marker_icon: 'swimming',
            },
          ],
          degraded_sources: [],
        },
      }),
    });
  });
  await page.route(/.*\/trips\/[0-9a-f-]{36}\/pois$/, async (route, request) => {
    if (!isFetch(request.resourceType()) || request.method() !== 'POST') return route.fallback();
    const body = request.postDataJSON() as Record<string, unknown>;
    created = true;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          attachment_id: addedPoiId,
          trip_id: tripId,
          day_index: body.day_index,
          sort_order: body.sort_order,
          feature_id: body.feature_id,
          feature_link_broken_at: null,
          feature_snapshot: body.feature_snapshot,
          custom_marker_color: null,
          custom_marker_icon: null,
          source: 'feature',
          external_ref: null,
          planned_arrival_at: null,
          planned_departure_at: null,
          user_note: null,
          budget_amount: null,
          actual_amount: null,
          currency: 'KRW',
          user_url: null,
          rise_set: null,
          version: 1,
          created_at: '2026-11-11T12:06:31Z',
          updated_at: '2026-11-11T12:06:31Z',
        },
      }),
    });
  });

  try {
    await page.goto(`/trips/${tripId}`);
    const rows = page.getByTestId('trip-poi-list').locator('> li');
    await expect(rows).toHaveCount(1);
    const search = page.getByTestId('trip-map-place-search').getByTestId('map-search');
    await search.getByRole('textbox', { name: /장소(·주소)? 검색$/ }).fill('광안리');
    await search.getByTestId('map-search-result-feature').first().click();

    await expect(rows).toHaveCount(2, { timeout: 5_000 });
    await expect(page.getByTestId('trip-poi-list')).toContainText('광안리 해수욕장');
  } finally {
    releaseReload();
  }
});

test('종료일을 넘는 일자 추가는 막지 않는다 — 서버가 7일 상한 안에서 종료일을 늘린다', async ({
  page,
}) => {
  await mockTripDetailRoutes(page, {
    ...TRIP_VIEW,
    trip: {
      ...TRIP_VIEW.trip,
      start_date: '2026-07-01',
      end_date: '2026-07-01',
    },
  });

  await page.goto(`/trips/${tripId}`);

  const addDay = page.getByTestId('trip-add-day');
  await expect(addDay).toContainText('2일차 추가');
  await expect(addDay).toContainText('1/7일');
  await expect(addDay).toBeEnabled();
  await expect(addDay).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId('trip-add-day-hint')).toHaveCount(0);
});

test('7일 상한에 닿으면 일자 추가 줄은 aria-disabled이고 누르면 이유를 보인다', async ({
  page,
}) => {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = `2026-07-0${index + 1}`;
    return {
      ...BASE_MARKER_DAY,
      day_index: index + 1,
      date,
      effective_date: date,
      title: null,
      pois: [],
    };
  });
  let posted = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/trips\/[0-9a-f-]{36}\/days$/.test(request.url())) {
      posted += 1;
    }
  });
  await mockTripDetailRoutes(page, {
    ...TRIP_VIEW,
    trip: { ...TRIP_VIEW.trip, start_date: '2026-07-01', end_date: '2026-07-07' },
    days,
  });

  await page.goto(`/trips/${tripId}`);

  const addDay = page.getByTestId('trip-add-day');
  await expect(addDay).toContainText('8일차 추가');
  await expect(addDay).toContainText('7/7일');
  // aria-disabled (not disabled) so the click can show why
  await expect(addDay).toHaveAttribute('aria-disabled', 'true');
  // Playwright treats aria-disabled as not enabled — force the click to reach the hint handler
  await addDay.click({ force: true });
  const hint = page.getByTestId('trip-add-day-hint');
  await expect(hint).toHaveAttribute('role', 'status');
  await expect(hint).toHaveText('여행은 최대 7일까지 만들 수 있어요.');
  await expect(addDay).toHaveAttribute('aria-describedby', 'trip-add-day-hint');
  expect(posted).toBe(0);
});

test('여행 기간이 올바르지 않으면 일자를 추가할 수 없다', async ({ page }) => {
  await mockTripDetailRoutes(page, {
    ...TRIP_VIEW,
    trip: {
      ...TRIP_VIEW.trip,
      start_date: '2026-07-03',
      end_date: '2026-07-01',
    },
    days: [],
  });

  await page.goto(`/trips/${tripId}`);

  const addDay = page.getByTestId('trip-add-day');
  await expect(addDay).toHaveAttribute('aria-disabled', 'true');
  await addDay.click({ force: true }); // aria-disabled → force
  await expect(page.getByTestId('trip-add-day-hint')).toHaveText(
    '종료일이 시작일보다 빠릅니다. 여행 기간을 먼저 수정해주세요.',
  );
});

test('날짜가 없는 여행도 Day Plan 내부 버튼으로 일자를 추가할 수 있다', async ({ page }) => {
  let currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    trip: {
      ...TRIP_VIEW.trip,
      start_date: null,
      end_date: null,
    },
    days: [],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const body = request.postDataJSON() as { day_index: number; date?: string | null };
    const day = {
      trip_id: tripId,
      day_index: body.day_index,
      date: body.date ?? null,
      title: null,
      note: null,
      version: 1,
      created_at: '2026-06-01T09:00:00+09:00',
      updated_at: '2026-06-01T09:00:00+09:00',
    };
    currentView = {
      ...currentView,
      days: [{ ...day, weather_cards: {}, weather_by_feature_id: {}, pois: [] }],
    };
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: day }),
    });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);

  await expect(page.getByTestId('trip-layer-list')).not.toContainText('아직');
  await expect(page.getByTestId('trip-detail-panel')).not.toContainText('Day plan');
  await expect(page.getByTestId('trip-layer-list')).not.toContainText('일정 레이어');
  await page.getByTestId('trip-add-day').click();
  await expect(page.getByRole('tab', { name: '1일차' })).toBeVisible();
  // 날짜 없는 일자는 머리글이 'n일차'만이다(2026-12-12 — 날짜 자리를 '미정'으로 채우지 않는다).
  await expect(page.getByTestId('trip-day-row').first()).toContainText('1일차');
  await expect(page.getByTestId('trip-day-date')).toHaveCount(0);
});

test('삭제로 비어 있는 가장 빠른 일자를 다시 생성한다', async ({ page }) => {
  let createdBody: { day_index?: number; date?: string | null } | null = null;
  const makeEmptyDay = (dayIndex: number, date: string) => ({
    ...BASE_MARKER_DAY,
    day_index: dayIndex,
    date,
    effective_date: date,
    title: `${dayIndex}일차`,
    pois: [],
  });
  let currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    trip: {
      ...TRIP_VIEW.trip,
      start_date: '2026-07-01',
      end_date: '2026-07-04',
    },
    days: [
      makeEmptyDay(2, '2026-07-02'),
      makeEmptyDay(3, '2026-07-03'),
      makeEmptyDay(4, '2026-07-04'),
    ],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    createdBody = request.postDataJSON() as { day_index?: number; date?: string | null };
    const day = {
      trip_id: tripId,
      day_index: createdBody.day_index,
      date: createdBody.date ?? null,
      title: null,
      note: null,
      version: 1,
      created_at: '2026-06-01T09:00:00+09:00',
      updated_at: '2026-06-01T09:00:00+09:00',
    };
    currentView = {
      ...currentView,
      days: [
        { ...makeEmptyDay(Number(createdBody.day_index), String(createdBody.date)), title: null },
        ...currentView.days,
      ].sort((a, b) => {
        const left = (a as { day_index: number }).day_index;
        const right = (b as { day_index: number }).day_index;
        return left - right;
      }),
    };
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: day }),
    });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);

  await expect(page.getByRole('tab', { name: /(?:^|\s)1일차$/ })).toHaveCount(0);
  await expect(page.getByTestId('trip-add-day')).toContainText('1일차 추가');
  await page.getByTestId('trip-add-day').click();
  await expect(page.getByRole('tab', { name: '1일차' })).toBeVisible();
  expect(createdBody).toMatchObject({ day_index: 1, date: '2026-07-01' });
});

test('일자 설정에서 날짜를 수정할 수 있다', async ({ page }) => {
  let patchedBody: Record<string, unknown> | null = null;
  let currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    days: [{ ...BASE_MARKER_DAY, title: '첫날', pois: [] }],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() !== 'PATCH') return route.fallback();
    patchedBody = request.postDataJSON() as Record<string, unknown>;
    expect(request.headers()['if-match']).toBe('1');
    const currentDay = currentView.days[0] as typeof BASE_MARKER_DAY;
    const updatedDay = {
      ...currentDay,
      ...patchedBody,
      effective_date: patchedBody.date,
      trip_id: tripId,
      note: null,
      version: 2,
      created_at: '2026-06-01T09:00:00+09:00',
      updated_at: '2026-06-01T09:00:00+09:00',
    };
    currentView = { ...currentView, days: [{ ...updatedDay, pois: [] }] };
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: updatedDay }),
    });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);

  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await page.locator('#trip-day-date-input').fill('2026-07-02');
  await page.getByRole('button', { name: '저장' }).click();

  await expect(page.getByTestId('trip-layer-list')).toContainText('7월 2일'); // heading drops the year
  expect(patchedBody).toMatchObject({ date: '2026-07-02' });
});

test('일자 설정 저장이 실패하면 다이얼로그가 열린 채 모달 안에 원인을 보여준다', async ({
  page,
}) => {
  // T-315 4차 리뷰: 실패 시 다이얼로그를 유지하도록 바꾼 뒤에는 오류가 **모달 안**에 있어야 한다
  // (바깥 배너는 scrim 뒤라 보이지도, aria-modal 안에서 읽히지도 않는다).
  const currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    days: [{ ...BASE_MARKER_DAY, title: '첫날', pois: [] }],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() !== 'PATCH') return route.fallback();
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'INTERNAL', message: '서버 오류입니다.' } }),
    });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await page.locator('#trip-day-title-input').fill('바뀐 이름');
  await page.getByRole('button', { name: '저장' }).click();

  const dialog = page.getByTestId('trip-day-title-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('trip-day-settings-error')).toBeVisible();
  // 입력값은 보존된다.
  await expect(page.locator('#trip-day-title-input')).toHaveValue('바뀐 이름');
});

test('일자 설정 오류는 그 다이얼로그 세션에서만 보인다', async ({ page }) => {
  // T-315 5차 리뷰: 전역 mutationError를 그대로 넘기면 아무것도 하지 않은 새 다이얼로그가
  // 이전(또는 무관한) 실패를 role=alert로 띄운다.
  const currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    days: [{ ...BASE_MARKER_DAY, title: '첫날', pois: [] }],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() !== 'PATCH') return route.fallback();
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'INTERNAL', message: '서버 오류입니다.' } }),
    });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await page.locator('#trip-day-title-input').fill('바뀐 이름');
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('trip-day-settings-error')).toBeVisible();

  // 저장하지 못한 내용이 남아 있어 버릴지 묻는다. 닫았다 다시 열면 오류는 남아 있지 않다.
  await page.getByRole('button', { name: '취소' }).click();
  await page.getByTestId('discard-confirm').getByRole('button', { name: '버리기' }).click();
  await expect(page.getByTestId('trip-day-title-dialog')).toHaveCount(0);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await expect(page.getByTestId('trip-day-settings-error')).toHaveCount(0);
  await expect(page.locator('#trip-day-title-input')).toHaveValue('첫날');
});

test('일자 설정은 연 시점 version으로 저장해 동시 변경을 409로 드러낸다', async ({ page }) => {
  // T-315 5차 리뷰 P1: 열려 있는 동안 들어온 서버 갱신 version으로 저장하면 남의 변경을
  // 조용히 덮는다(lost update). If-Match는 **다이얼로그를 연 시점**의 version이어야 한다.
  const ifMatchHeaders: string[] = [];
  const currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    days: [{ ...BASE_MARKER_DAY, title: '첫날', version: 1, pois: [] }],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() !== 'PATCH') return route.fallback();
    ifMatchHeaders.push(request.headers()['if-match'] ?? '');
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: 'VERSION_CONFLICT', message: '버전이 다릅니다.' },
      }),
    });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await page.locator('#trip-day-title-input').fill('내가 쓴 이름');

  // 다이얼로그가 열려 있는 동안 다른 사용자가 바꾼 상태(version 2)가 서버에 반영된다.
  currentView.days = [
    { ...BASE_MARKER_DAY, title: '남이 바꾼 이름', version: 2, pois: [] },
  ] as MutableTripDetailView['days'];

  await page.getByRole('button', { name: '저장' }).click();

  // 연 시점 version(1)으로 보내야 서버가 409로 막는다.
  await expect.poll(() => ifMatchHeaders).toContain('1');
  expect(ifMatchHeaders).not.toContain('2');
  // 충돌이므로 다이얼로그는 열린 채 남고 내 입력도 보존된다.
  await expect(page.getByTestId('trip-day-title-dialog')).toBeVisible();
  await expect(page.locator('#trip-day-title-input')).toHaveValue('내가 쓴 이름');
  await expect(page.getByTestId('trip-day-settings-error')).toBeVisible();
});

test('일자 설정 409 뒤 한 번 더 저장하면 최신 version으로 덮어쓴다', async ({ page }) => {
  // T-315 6차 리뷰 P1: 스냅샷을 409 뒤에도 그대로 두면 재시도가 영원히 409고, 유일한 탈출
  // (취소→재오픈)이 사용자의 입력을 버린다. 고지한 대로 "한 번 더 누르면 덮어쓰기"가 되어야 한다.
  const ifMatchHeaders: string[] = [];
  let serverVersion = 2; // 다이얼로그를 여는 시점엔 1이지만, 열려 있는 동안 남이 2로 올렸다.
  const currentView: MutableTripDetailView = {
    ...TRIP_VIEW,
    days: [{ ...BASE_MARKER_DAY, title: '첫날', version: 1, pois: [] }],
  };

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() !== 'PATCH') return route.fallback();
    const ifMatch = request.headers()['if-match'] ?? '';
    ifMatchHeaders.push(ifMatch);
    if (ifMatch !== String(serverVersion)) {
      // 서버가 최신 상태를 반영해 준다(reload가 version 2를 보게 된다).
      currentView.days = [
        { ...BASE_MARKER_DAY, title: '남이 바꾼 이름', version: serverVersion, pois: [] },
      ] as MutableTripDetailView['days'];
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'VERSION_CONFLICT', message: '버전이 다릅니다.' },
        }),
      });
      return;
    }
    serverVersion += 1;
    const saved = {
      ...BASE_MARKER_DAY,
      ...(request.postDataJSON() as Record<string, unknown>),
      trip_id: tripId,
      note: null,
      version: serverVersion,
      created_at: '2026-06-01T09:00:00+09:00',
      updated_at: '2026-06-01T09:00:00+09:00',
    };
    currentView.days = [{ ...saved, pois: [] }] as MutableTripDetailView['days'];
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: saved }) });
  });
  await mockTripDetailRoutes(page, () => currentView);

  await page.goto(`/trips/${tripId}`);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await page.locator('#trip-day-title-input').fill('내가 쓴 이름');
  await page.getByRole('button', { name: '저장' }).click();

  // 1차: 연 시점 version(1)으로 보내 409 — 안내가 모달 안에 뜨고 내 입력은 남는다.
  await expect(page.getByTestId('trip-day-settings-error')).toBeVisible();
  await expect(page.locator('#trip-day-title-input')).toHaveValue('내가 쓴 이름');

  // 2차: 같은 다이얼로그에서 한 번 더 저장하면 최신 version(2)으로 나가 성공한다.
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByTestId('trip-day-title-dialog')).toHaveCount(0);
  expect(ifMatchHeaders).toEqual(['1', '2']);
});

test('Day Plan 안에서 날짜·장소 파일을, 일자 ⓘ에서 날짜에 맞는 날씨를 보여준다', async ({
  page,
}) => {
  const weatherRequests: URL[] = [];
  const weatherCardKey = 'weather-card:haeundae';
  const weatherCard = {
    asof: '2026-07-01T00:00:00+09:00',
    latest_at: '2026-07-01T09:00:00+09:00',
    is_stale: false,
    source_styles: ['observed', 'short'],
    metrics: [
      {
        metric_key: 'T1H',
        metric_name: '기온',
        forecast_style: 'observed',
        timeline_bucket: 'now',
        valid_at: null,
        issued_at: null,
        observed_at: '2026-07-01T09:00:00+09:00',
        value_number: 24,
        value_text: null,
        unit: '℃',
        severity: null,
      },
      {
        metric_key: 'TMP',
        metric_name: '기온',
        forecast_style: 'short',
        timeline_bucket: 'forecast',
        valid_at: '2026-07-01T15:00:00+09:00',
        issued_at: '2026-07-01T05:00:00+09:00',
        observed_at: null,
        value_number: 27,
        value_text: null,
        unit: '℃',
        severity: null,
      },
      {
        metric_key: 'PM10',
        metric_name: '미세',
        forecast_style: 'observed',
        timeline_bucket: 'now',
        valid_at: null,
        issued_at: null,
        observed_at: '2026-07-01T09:00:00+09:00',
        value_number: 32,
        value_text: null,
        unit: '㎍/㎥',
        severity: '보통',
      },
      {
        metric_key: 'TMP',
        metric_name: '기온',
        forecast_style: 'short',
        timeline_bucket: 'forecast',
        valid_at: '2026-07-02T15:00:00+09:00',
        issued_at: '2026-07-01T05:00:00+09:00',
        observed_at: null,
        value_number: 99,
        value_text: null,
        unit: '℃',
        severity: null,
      },
    ],
  };
  const weatherView = {
    ...TRIP_VIEW,
    days: [
      {
        ...BASE_MARKER_DAY,
        weather_cards: { [weatherCardKey]: weatherCard },
        weather_by_feature_id: {
          'feat-haeundae': { state: 'found', card_key: weatherCardKey },
        },
      },
    ],
  };
  await mockTripDetailRoutes(page, weatherView, {
    onWeatherRequest: (url) => weatherRequests.push(url),
    attachmentsByPath: (pathname) => {
      if (pathname.endsWith('/days/1/attachments')) return [DAY_ATTACHMENT];
      if (pathname.endsWith(`/pois/${poiId}/attachments`)) return [POI_ATTACHMENT];
      return [];
    },
  });

  await page.goto(`/trips/${tripId}`);

  const plan = page.getByTestId('trip-layer-list');
  await expect(plan.getByTestId('trip-attachment-list')).toHaveCount(0);
  await page.getByRole('button', { name: '1일차 파일 목록 열기' }).click();
  await expect(plan).toContainText('day-plan.pdf');
  await choosePoiMenu(page, '파일 1개');
  await expect(plan).toContainText('ticket.jpg');
  // 2026-12-12: the date weather moved from the day body into the day ⓘ popover
  const dayInfo = await openDayInfo(page, '1일차');
  await expect(dayInfo).toContainText('현재');
  await expect(dayInfo).toContainText('예보');
  await expect(dayInfo).toContainText('미세먼지');
  await expect(dayInfo).not.toContainText('99℃');
  expect(weatherRequests).toHaveLength(0);
});

test('실시간 권한 상실 close는 안내와 여행 목록 이동 링크를 보여준다', async ({ page }) => {
  await installClosingWebSocket(page, 4403, 'permission_denied');
  await mockTripDetailRoutes(page);

  await page.goto(`/trips/${tripId}`);

  await expect(await realtimeStatus(page)).toContainText('권한 없음'); // trip ⓘ popover
  await expect(page.getByTestId('trip-realtime-permission-lost')).toContainText(
    '여행 접근 권한이 사라져 실시간 연결을 종료했습니다.',
  );
  await expect(page.getByRole('link', { name: '여행 목록으로 이동' })).toHaveAttribute(
    'href',
    '/trips',
  );
});

test('실시간 rate limit close는 backoff 안내를 보여준다', async ({ page }) => {
  await installClosingWebSocket(page, 4429, 'rate_limited');
  await mockTripDetailRoutes(page);

  await page.goto(`/trips/${tripId}`);

  await expect(await realtimeStatus(page)).toContainText(/속도 제한|재연결 대기/); // trip ⓘ popover
  await expect(page.getByTestId('trip-realtime-backoff-notice')).toContainText(
    '실시간 연결을 잠시 늦춰 다시 시도합니다.',
  );
});

// 2026-11-02 prod e2e — 교통 정보 컨트롤(ADR-076)과 지도 장소 검색창이 둘 다 지도 왼쪽 위에
// 따로 떠서 교통 패널이 검색창을 덮었다(데스크톱·모바일 모두 입력란 왼쪽을 누를 수 없었다).
// 둘은 한 세로 스택이어야 한다.
async function mockTransportEnabled(page: Page) {
  await page.route(/.*\/transport\/status$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          enabled: true,
          layers: [
            { layer: 'fuel_station', available: true, reason: null, freshness: null },
            { layer: 'rest_area', available: true, reason: null, freshness: null },
            { layer: 'highway_incident', available: true, reason: null, freshness: null },
            { layer: 'airport', available: true, reason: null, freshness: null },
          ],
        },
      }),
    });
  });
}

type Box = { x: number; y: number; width: number; height: number };
function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function expectSearchNotCoveredByTransport(page: Page) {
  const search = page.getByTestId('trip-map-place-search');
  // 2026-12-01 — 여행 지도도 탐색 지도처럼 검색창 아래 칩 줄(분류 + 교통 레이어)이다(옛 체크박스 패널 대신).
  const chips = page.getByTestId('map-filter-chips');
  await expect(search).toBeVisible();
  await expect(chips).toBeVisible();
  await expect(page.getByTestId('map-layer-controls')).toHaveCount(0);
  const searchBox = await search.boundingBox();
  const chipsBox = await chips.boundingBox();
  expect(searchBox).not.toBeNull();
  expect(chipsBox).not.toBeNull();
  expect(boxesOverlap(searchBox!, chipsBox!)).toBe(false);
  // 휴대전화는 검색 줄 아래, 데스크톱은 검색칸 오른쪽에 칩이 온다.
  expect(
    chipsBox!.y >= searchBox!.y + searchBox!.height ||
      chipsBox!.x >= searchBox!.x + searchBox!.width,
  ).toBe(true);
  // 입력란 왼쪽 끝을 실제로 누를 수 있어야 한다 — 다른 요소가 덮으면 click이 막힌다.
  const input = search.getByRole('textbox', { name: /장소(·주소)? 검색$/ });
  await input.click({ position: { x: 12, y: 12 }, timeout: 5_000 });
  await expect(input).toBeFocused();
}

test('교통 정보 컨트롤은 지도 장소 검색창을 덮지 않는다(데스크톱)', async ({ page }) => {
  await mockTripDetailRoutes(page);
  await mockTransportEnabled(page);

  await page.goto(`/trips/${tripId}`);

  await expect(page.getByTestId('trip-detail-shell')).toBeVisible();
  await expectSearchNotCoveredByTransport(page);
});

// 2026-11-16 — 여행 지도의 주유소·교통 돌발은 화면 범위가 아니라 여행 장소 반경(주유소 10 km·교통 돌발
// 20 km)이다. 토글은 검색창 아래 칩 줄의 교통 칩이고(2026-12-01, 옛 체크박스 패널 대신) 공항·휴게소·경로·영역은 없다.
test('여행 장소 반경으로 조회하고 갱신 시각이 없는 주유소 건수는 숨긴다', async ({ page }) => {
  await mockTripDetailRoutes(page);
  await mockTransportEnabled(page);
  const nearQueries: URLSearchParams[] = [];
  let boundsRequests = 0;
  await page.route(/.*\/transport\/markers-in-bounds(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    boundsRequests += 1;
    await route.abort();
  });
  await page.route(/.*\/transport\/markers-near(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    const query = new URL(request.url()).searchParams;
    nearQueries.push(query);
    const layers = (query.get('layers') ?? '').split(',');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          radius_m: Object.fromEntries(
            layers.map((layer) => [layer, layer === 'fuel_station' ? 10000 : 20000]),
          ),
          layers: layers.map((layer) => ({ layer, status: 'ok', truncated: false, items: [] })),
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  const chips = page.getByTestId('map-filter-chips');
  await expect(chips).toBeVisible();
  await expect(
    chips.getByRole('group', { name: '지도 레이어 표시' }).getByRole('button'),
  ).toHaveText(['주유소', '교통 돌발']);
  await expect(page.getByTestId('transport-layer-toggle-airport')).toHaveCount(0);
  await expect(page.getByTestId('transport-layer-toggle-rest_area')).toHaveCount(0);
  // 켠 레이어가 없으면 상태 카드도 없다.
  await expect(page.getByTestId('map-layer-status')).toHaveCount(0);

  const fuel = page.getByTestId('transport-layer-toggle-fuel_station');
  await fuel.click();
  await expect(fuel).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => nearQueries.at(-1)?.get('layers')).toBe('fuel_station');
  await expect(page.getByTestId('transport-layer-state-fuel_station')).toHaveCount(0);
  await expect(page.getByTestId('map-layer-status')).toBeHidden();
  await page.getByTestId('transport-layer-toggle-highway_incident').click();
  await expect(page.getByTestId('transport-layer-state-highway_incident')).toContainText(
    '여행 장소 20km 이내',
  );
  const last = nearQueries.at(-1)!;
  expect(last.get('layers')).toBe('fuel_station,highway_incident');
  // 여행 장소 좌표(lon,lat;…)를 보낸다 — 화면 bbox가 아니다.
  expect(last.get('points')).toMatch(/^\d+\.\d{5},\d+\.\d{5}(;\d+\.\d{5},\d+\.\d{5})*$/);
  expect(last.get('bbox')).toBeNull();
  expect(boundsRequests).toBe(0);
});

test.describe('모바일 지도 오버레이', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('교통 정보 컨트롤은 지도 장소 검색창을 덮지 않는다(모바일)', async ({ page }) => {
    await mockTripDetailRoutes(page);
    await mockTransportEnabled(page);

    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page); // the sheet starts expanded over the map (2026-12-12)

    await expect(page.getByTestId('trip-detail-map')).toBeVisible();
    await expectSearchNotCoveredByTransport(page);
  });

  // 2026-12-01 소유자 요청 — 여행 지도도 탐색 지도와 같은 둥근 검색창 + 칩 줄. 칩 줄은 화면 양 끝까지 닿고, 스택은
  // 작업 헤더(56px) 바로 아래다.
  test('여행 지도 검색창은 둥근 floating이고 칩 줄은 화면 끝까지 닿는다(모바일)', async ({
    page,
  }) => {
    await mockTripDetailRoutes(page);
    await mockTransportEnabled(page);

    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page); // the sheet starts expanded over the map (2026-12-12)

    const search = page.getByTestId('trip-map-place-search');
    const form = search.getByRole('search', { name: '지도 검색' });
    await expect(form).toBeVisible();
    await expect(search.getByRole('textbox', { name: /장소(·주소)? 검색$/ })).toHaveCSS(
      'font-size',
      '16px',
    );
    const mapBox = (await page.getByTestId('trip-detail-map').boundingBox())!;
    const formBox = (await form.boundingBox())!;
    // 프로필 버튼을 포함한 상단 바(8 + 56px)와 검색창 사이 여백은 8px이다.
    expect(Math.round(formBox.y - mapBox.y)).toBe(72);

    const chipsRow = page.getByTestId('map-filter-chips');
    await expect(page.getByTestId('transport-layer-toggle-highway_incident')).toBeAttached();
    const chipsBox = (await chipsRow.boundingBox())!;
    expect(Math.round(chipsBox.x)).toBe(0);
    expect(Math.round(chipsBox.x + chipsBox.width)).toBe(390);
    // 분류 12개 + 추천여행지 + 교통 2개 — 탐색 지도와 같은 칩이다.
    await expect(chipsRow.getByRole('button')).toHaveCount(15);
    await expect(chipsRow.getByTestId('map-recommendations')).toHaveAccessibleName('추천여행지');
    // 가로 스크롤은 칩 줄 안에서만 — 문서는 넘치지 않는다.
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  });
});

// #704 — 데스크톱 여행 지도는 창 높이 안에 있어야 한다. 왼쪽 패널 내용이 길면 셸이 자라 900px 창에서
// 지도가 ~1590px가 되고 핀이 fold 아래에 그려졌다. 패널은 안에서 따로 스크롤한다.
const LONG_PANEL_POIS = Array.from({ length: 30 }, (_, index) => ({
  ...BASE_MARKER_POI,
  poi_id: `44444444-4444-4444-8444-${String(500000000000 + index)}`,
  feature_id: `feat-long-${index}`,
  sort_order: String(100 + index).padStart(4, '0'),
  title: `긴 목록 장소 ${index + 1}`,
  // 남북으로 넓게 — 맞춤이 지도 높이를 다 쓰고 최소 확대에도 걸리게 한다. 가장 낮은 창(지도 491px)에서도 최소
  // 확대로 다 들어가는 만큼만 넓힌다.
  feature: { coord: { lon: 126.5 + (index % 6) * 0.5, lat: 33.5 + index * 0.13 } },
}));
const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const LONG_PANEL_VIEW = {
  ...TRIP_VIEW,
  days: [{ ...BASE_MARKER_DAY, pois: LONG_PANEL_POIS }],
};

/** 실지도 검증 환경: 바탕지도 tile은 빈 PNG로 — 외부 망 없이 maplibre 마커 위치(맞춤)만 잰다. */
async function stubTilesInCanvasMode(page: Page) {
  if (process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1') return;
  await page.route(
    (url) => url.protocol === 'https:',
    async (route, request) => {
      if (request.resourceType() !== 'image' && !/\.(png|jpe?g|webp)(\?|$)/i.test(request.url())) {
        return route.fallback();
      }
      await route.fulfill({ contentType: 'image/png', body: TRANSPARENT_PNG });
    },
  );
}

const LONG_TITLE_VIEW = {
  ...LONG_PANEL_VIEW,
  trip: {
    ...LONG_PANEL_VIEW.trip,
    title:
      '아주 긴 여행 제목 — 강원 영월·경북 영주·안동을 잇는 늦가을 국가유산 답사와 동굴 탐방 4박 5일 일정',
  },
};

for (const { label, viewport, view, minFitSpanPath } of [
  {
    label: '',
    viewport: { width: 1440, height: 900 },
    view: LONG_PANEL_VIEW,
  },
  {
    label: '',
    viewport: { width: 1280, height: 720 },
    view: LONG_PANEL_VIEW,
  },
  // 짧은 노트북 창.
  {
    label: '',
    viewport: { width: 1280, height: 600 },
    view: LONG_PANEL_VIEW,
  },
  // 셸 바닥(560px).
  { label: '', viewport: { width: 1280, height: 560 }, view: LONG_PANEL_VIEW },
  // 가장 좁은 데스크톱 + 긴 제목: 제목은 한 줄로 줄이고 문서는 스크롤하지 않는다.
  // 맞춤 폭이 MIN_FIT_SPAN보다 좁아 낮은 지도 여백 경로를 탄다.
  {
    label: ' 긴 제목',
    viewport: { width: 1024, height: 560 },
    view: LONG_TITLE_VIEW,
    minFitSpanPath: true,
  },
]) {
  test.describe(`데스크톱 여행 지도 높이 ${viewport.width}x${viewport.height}${label}`, () => {
    test.use({ viewport });

    test('지도는 창 안에 있고 왼쪽 패널만 따로 스크롤한다(#704)', async ({ page }) => {
      await mockTripDetailRoutes(page, view);
      await stubTilesInCanvasMode(page);

      await page.goto(`/trips/${tripId}`);

      const map = page.getByTestId('trip-detail-map');
      const panel = page.getByTestId('trip-detail-panel');
      await expect(map).toBeVisible();
      await expect(page.getByTestId('trip-poi-list')).toContainText('긴 목록 장소 30');

      const mapBox = await map.boundingBox();
      expect(mapBox).not.toBeNull();
      expect(mapBox!.y).toBeGreaterThanOrEqual(0);
      expect(mapBox!.y + mapBox!.height).toBeLessThanOrEqual(viewport.height + 1);
      // 제목과 탭은 지도 위 패널에 있어 지도가 전체 메뉴(약 68px)만 빼고 다 쓴다(소유자 2026-12-22).
      expect(mapBox!.height).toBeGreaterThan(viewport.height - 80);
      // 지도 표면(maplibre 컨테이너)도 열 안에 있다 — 고정 최소 높이로 열 밖에 넘치지 않는다.
      const surface = page.getByTestId('trip-map-surface');
      await expect(surface).toBeVisible();
      const surfaceBox = (await surface.boundingBox())!;
      expect(surfaceBox.y + surfaceBox.height).toBeLessThanOrEqual(mapBox!.y + mapBox!.height + 1);
      // 그 안의 지도·fallback·로딩 상자도 표면 밖으로 넘치지 않는다(잘린 채 가운데 문구가 숨지 않게).
      const mapBody = page
        .getByTestId('vworld-map-fallback')
        .or(page.locator('.maplibregl-canvas'))
        .first();
      await expect(mapBody).toBeVisible({ timeout: 20_000 });
      const bodyBox = await mapBody.boundingBox();
      expect(bodyBox).not.toBeNull();
      expect(bodyBox!.y + bodyBox!.height).toBeLessThanOrEqual(
        surfaceBox.y + surfaceBox.height + 1,
      );
      expect(bodyBox!.height).toBeLessThanOrEqual(surfaceBox.height + 1);

      // 문서는 스크롤되지 않고, 길어진 패널 안쪽 영역이 스크롤된다.
      const scroll = await page.evaluate(() => {
        const root = document.scrollingElement!;
        const panelEl = document.querySelector('[data-testid="trip-detail-panel"]')!;
        const scroller = [panelEl, ...panelEl.querySelectorAll('*')].find((element) => {
          const style = getComputedStyle(element);
          return (
            /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight
          );
        });
        return {
          documentOverflow: root.scrollHeight - window.innerHeight,
          panelScrolls: scroller != null,
        };
      });
      expect(scroll.documentOverflow).toBeLessThanOrEqual(1);
      expect(scroll.panelScrolls).toBe(true);
      const panelBox = await panel.boundingBox();
      expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(viewport.height + 1);

      // 목록 끝까지 갈 수 있다 — 키보드(End)로 패널 영역만 스크롤하고 문서는 그대로다.
      const panelScroll = page.getByTestId('trip-detail-panel-scroll');
      // 넘칠 때만 초점을 받고, 상세 패널(aside)과 겹치는 landmark 이름을 하나 더 만들지 않는다.
      await expect(panelScroll).toHaveAttribute('tabindex', '0');
      await expect(panelScroll).not.toHaveAttribute('role', 'region');
      await expect(panelScroll).toHaveAttribute('role', 'group');
      await expect(panelScroll).toHaveAccessibleName('여행 상세 내용');
      await panelScroll.focus();
      // 초점 링은 안쪽(-2px)에 그린다 — 바깥 outline은 이웃 열·헤더·창 끝에 잘려 보이지 않았다.
      const ring = await panelScroll.evaluate((el) => {
        const style = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const inside = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          return hit != null && (hit === el || el.contains(hit));
        };
        return {
          focusVisible: el.matches(':focus-visible'),
          outlineStyle: style.outlineStyle,
          outlineWidth: parseFloat(style.outlineWidth),
          outlineOffset: parseFloat(style.outlineOffset),
          edgesVisible: [
            inside(r.left + 1, r.top + r.height / 2),
            inside(r.right - 1, r.top + r.height / 2),
            inside(r.left + r.width / 2, r.top + 1),
            inside(r.left + r.width / 2, Math.min(r.bottom, window.innerHeight) - 1),
          ],
        };
      });
      expect(ring.focusVisible).toBe(true);
      expect(ring.outlineStyle).not.toBe('none');
      expect(ring.outlineWidth).toBeGreaterThanOrEqual(2);
      expect(ring.outlineOffset + ring.outlineWidth).toBeLessThanOrEqual(0);
      expect(ring.edgesVisible).toEqual([true, true, true, true]);
      await page.keyboard.press('End');
      await expect
        .poll(() =>
          panelScroll.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2),
        )
        .toBe(true);
      await expect(page.getByText('긴 목록 장소 30', { exact: true }).first()).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await panelScroll.evaluate((el) => {
        el.scrollTop = 0;
      });

      if (minFitSpanPath) {
        // 전제: 검색 줄 clearance(원형 마커 28+간격 24)와 기본 아래 여백 64를 빼면 MIN_FIT_SPAN(120)보다 좁다.
        // 지도 위 장소 검색(일정 패널 안의 같은 검색 상자가 아니라).
        const anchor = (await page
          .getByTestId('trip-map-place-search')
          .locator('[data-map-fit-anchor]')
          .boundingBox())!;
        const surfaceTop = surfaceBox.y;
        const topClearance = Math.min(
          anchor.y + anchor.height - surfaceTop + 52,
          surfaceBox.height * 0.6,
        );
        // 원형 마커(28px)를 고려하면 이 창에서 맞춤 폭이 MIN_FIT_SPAN(120)을 넘을 수 있다 — 낮은 지도
        // 여백 경로 자체는 tests/tripMapViewFit.test.tsx('낮은 지도…', 300px 컨테이너)가 고정한다. 여기서는
        // 어느 경로든 아래 실지도 단언(모든 핀이 보이는 지도 안)이 지켜지는지를 본다.
        test.info().annotations.push({
          type: 'fit-path',
          description:
            surfaceBox.height - Math.max(64, topClearance) - 64 < 120 ? 'low-map' : 'normal',
        });
      }

      if (process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1') return;
      // 실지도: 맞춤 뒤 그려진 모든 핀(cluster 포함) 앵커가 보이는 지도 영역(= 창 안) 안에 있다.
      // trip-map-marker-style은 숨은 범례라 위치가 없다 — 실제 maplibre 마커를 잰다.
      const markers = page.locator('.maplibregl-marker.trip-map-marker');
      await expect(markers.first()).toBeVisible({ timeout: 20_000 });
      await expect
        .poll(
          async () => {
            // 원형 마커는 원의 중심이 좌표다 — 이름 라벨을 뺀 원 상자를 잰다.
            const boxes = await markers.evaluateAll((elements) =>
              elements.map(
                (element) =>
                  (element.querySelector('[data-testid="circle-place-marker-dot"]') ?? element)
                    .getBoundingClientRect()
                    .toJSON() as DOMRect,
              ),
            );
            const visibleBottom = Math.min(mapBox!.y + mapBox!.height, viewport.height);
            return boxes.filter(
              (box) =>
                // 왼쪽에 떠 있는 여행 패널 밑으로도 들어가지 않는다.
                box.left < panelBox!.x + panelBox!.width ||
                box.left + box.width / 2 > mapBox!.x + mapBox!.width ||
                box.bottom < mapBox!.y ||
                box.bottom > visibleBottom,
            );
          },
          { timeout: 15_000 },
        )
        .toEqual([]);
    });
  });
}

test('데스크톱 패널이 넘치지 않으면 스크롤 영역은 초점을 받지 않는다(#704)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockTripDetailRoutes(page);
  await stubTilesInCanvasMode(page);
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByTestId('trip-poi-list')).toContainText('해운대 해수욕장');
  const panelScroll = page.getByTestId('trip-detail-panel-scroll');
  // 전제: 이 화면은 넘치지 않는다. observer 첫 콜백이 지나도록 두 프레임 기다린다.
  expect(await panelScroll.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await expect(panelScroll).not.toHaveAttribute('tabindex', /.*/);
  // 내용이 늘어 넘치면 초점을 받고, 다시 줄면 뗀다(동적 경로).
  await panelScroll.evaluate((el) => {
    const filler = document.createElement('div');
    filler.id = 'e2e-filler';
    filler.style.height = '3000px';
    el.firstElementChild?.appendChild(filler);
  });
  await expect(panelScroll).toHaveAttribute('tabindex', '0');
  await panelScroll.evaluate((el) => el.querySelector('#e2e-filler')?.remove());
  await expect(panelScroll).not.toHaveAttribute('tabindex', /.*/);
});

// 리뷰(2026-12-02): 오버레이 스택에서 max-h·overflow를 걷어 낸 뒤 짧은 지도(가로 휴대폰)에서 상태 카드가 지도 아래로
// 잘려 닿을 수 없었다. 스택은 지도 높이 안에 묶이고 카드가 줄어들어 안에서 스크롤해야 한다.
test.describe('가로 휴대폰 여행 지도 오버레이 높이', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test('짧은 지도에서도 교통 상태 카드는 지도 안에 남고 안에서 스크롤한다', async ({ page }) => {
    await mockTripDetailRoutes(page);
    await mockTransportEnabled(page);
    // 교통 칩은 여행 장소 반경 조회(`/transport/markers-near`)를 부른다 — 돌발 5건을 돌려 펼친 목록이 카드를 키우게 한다.
    await page.route(/.*\/transport\/markers-near(\?.*)?$/, async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      const layers = (new URL(request.url()).searchParams.get('layers') ?? '').split(',');
      const incidents = Array.from({ length: 5 }, (_, index) => ({
        layer: 'highway_incident',
        feature_id: `inc-short-${index}`,
        category: '99000000',
        marker_icon: 'roadblock',
        marker_color: 'P-13',
        coord: { lon: 129.0 + index * 0.01, lat: 35.1 },
        title: `교통 돌발 ${index + 1}`,
        process_status: '처리중',
        occurred_at: '2026-11-08T09:00:00+09:00',
      }));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            radius_m: Object.fromEntries(
              layers.map((layer) => [layer, layer === 'fuel_station' ? 10000 : 20000]),
            ),
            layers: layers.map((layer) => ({
              layer,
              status: 'ok',
              truncated: false,
              items: layer === 'highway_incident' ? incidents : [],
            })),
          },
        }),
      });
    });
    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page); // the sheet starts expanded over the map (2026-12-12)

    await page.getByTestId('transport-layer-toggle-fuel_station').click();
    await page.getByTestId('transport-layer-toggle-highway_incident').click();
    const card = page.getByTestId('map-layer-status');
    await expect(card).toBeVisible();
    await expect(card).toHaveCSS('overflow-y', 'auto');
    // 돌발 목록을 펴 카드를 가장 크게 만든 뒤 잰다(상세는 열지 않는다 — 목록 행이 아니라 상태 줄 토글만 누른다).
    await page.getByTestId('transport-incident-toggle').click();
    await expect(page.getByTestId('transport-incident-list')).toBeVisible();
    const surface = (await page.getByTestId('trip-map-surface').boundingBox())!;
    const stack = (await page.getByTestId('trip-map-overlay-stack').boundingBox())!;
    const cardBox = (await card.boundingBox())!;
    expect(stack.y + stack.height).toBeLessThanOrEqual(surface.y + surface.height + 1);
    expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(surface.y + surface.height + 1);
    // 칩 줄은 줄어들지 않고 카드 위에 그대로 있다.
    const chipsBox = (await page.getByTestId('map-filter-chips').boundingBox())!;
    expect(chipsBox.height).toBeGreaterThanOrEqual(44);
    expect(cardBox.y).toBeGreaterThanOrEqual(chipsBox.y + chipsBox.height);
  });
});

test.describe('모바일 여행 지도 교통 결과(#712)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('교통 결과가 와도 지도를 다시 맞추지 않고 같은 레이어를 다시 조회하지 않는다', async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    // 교통 돌발은 zoom 7 이상에서만 조회한다 — 맞춤 zoom이 그 위가 되게 영남 네 곳으로 좁힌다.
    const nearbyPois = [
      { lon: 128.6, lat: 35.87 },
      { lon: 128.73, lat: 36.57 },
      { lon: 129.21, lat: 35.84 },
      { lon: 129.16, lat: 35.16 },
    ].map((coord, index) => ({ ...LONG_PANEL_POIS[index]!, feature: { coord } }));
    await mockTripDetailRoutes(page, {
      ...TRIP_VIEW,
      days: [{ ...BASE_MARKER_DAY, pois: nearbyPois }],
    });
    await mockTransportEnabled(page);
    await stubTilesInCanvasMode(page);
    const markersRequests: string[] = [];
    // 여행 지도는 여행 장소 반경으로 조회한다(2026-11-16).
    await page.route(/.*\/transport\/markers-near(\?.*)?$/, async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      markersRequests.push(request.url());
      // 실제처럼 결과가 조금 늦게 온다 — 그 사이 지도가 멈춘 상태여야 한다.
      await new Promise((resolve) => setTimeout(resolve, 300));
      const items = Array.from({ length: 5 }, (_, index) => ({
        layer: 'highway_incident',
        feature_id: `inc-${index}`,
        category: '99000000',
        marker_icon: 'roadblock',
        marker_color: 'P-13',
        coord: { lon: 127.0 + index * 0.1, lat: 35.5 + index * 0.1 },
        title: `교통 돌발 ${index + 1}`,
        process_status: '처리중',
        occurred_at: '2026-11-08T09:00:00+09:00',
      }));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            radius_m: { highway_incident: 20000 },
            layers: [{ layer: 'highway_incident', status: 'ok', truncated: false, items }],
          },
        }),
      });
    });

    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page); // the sheet starts expanded over the map (2026-12-12)
    await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('map-filter-chips')).toBeVisible();
    await page.waitForTimeout(1_000);
    markersRequests.length = 0;

    await page.getByTestId('transport-layer-toggle-highway_incident').click();
    await expect(page.getByTestId('transport-layer-state-highway_incident')).toContainText('5곳', {
      timeout: 10_000,
    });
    // 결과가 온 뒤 디바운스(250ms)·재맞춤이 끝날 시간을 넉넉히 준다.
    await page.waitForTimeout(1_500);
    expect(markersRequests).toHaveLength(1);
    // #729: 맞춤이 끝난 뒤 돌발 목록이 저절로 펼쳐져 핀을 덮지 않는다 — 칩 줄과 교통 상태 카드 어느 것도
    // 핀과 겹치지 않고, 핀을 실제로 누를 수 있다.
    const chipsBox = (await page.getByTestId('map-filter-chips').boundingBox())!;
    const statusBox = (await page.getByTestId('map-layer-status').boundingBox())!;
    const markers = page.locator('.maplibregl-marker.trip-map-marker');
    await expect(markers).toHaveCount(nearbyPois.length);
    for (const marker of await markers.all()) {
      const markerBox = (await marker.boundingBox())!;
      expect(boxesOverlap(markerBox, chipsBox)).toBe(false);
      expect(boxesOverlap(markerBox, statusBox)).toBe(false);
      await marker.click({ trial: true, timeout: 5_000 });
    }
    const toggle = page.getByTestId('transport-incident-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('transport-incident-list')).toHaveCount(0);
    // 펼치는 것은 사용자다 — 펼쳐도 다시 맞추거나 다시 조회하지 않는다.
    await toggle.click();
    await expect(page.getByTestId('transport-incident-list')).toBeVisible();
    await page.waitForTimeout(800);
    expect(markersRequests).toHaveLength(1);
  });
});

// 2026-11-16 소유자 요청 — 구글 지도식 원형 마커·이름 라벨·날씨 아이콘, 아이콘 고르기, 내 위치 따라가기,
// 모바일 목록 탭 → 지도 가운데, 모바일 아래 시트.
// 시각은 테스트 실행 시점 기준 — 마커 날씨는 장소 줄과 같이 오늘 일자면 지금 날씨다(2026-12-24).
const OBSERVED_NOW = new Date(Date.now() - 10 * 60_000).toISOString();
const TODAY_KST = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const RAINY_WEATHER_VIEW = {
  ...TRIP_VIEW,
  days: [
    {
      ...TRIP_VIEW.days[0],
      date: TODAY_KST,
      effective_date: TODAY_KST,
      weather_cards: {
        'card-1': {
          asof: OBSERVED_NOW,
          latest_at: null,
          is_stale: false,
          source_styles: ['nowcast'],
          metrics: [
            {
              metric_key: 'PTY',
              forecast_style: 'nowcast',
              provider: 'python-kma-api',
              observed_at: OBSERVED_NOW,
              value_number: 1,
            },
            {
              metric_key: 'T1H',
              forecast_style: 'nowcast',
              provider: 'python-kma-api',
              observed_at: OBSERVED_NOW,
              value_number: 21,
              unit: 'deg_c',
            },
          ],
        },
      },
      weather_by_feature_id: { 'feat-haeundae': { state: 'found', card_key: 'card-1' } },
    },
  ],
};

test('여행 장소 마커는 원형 + 상자 없는 이름 라벨 + 현재 날씨 아이콘이다', async ({ page }) => {
  await mockTripDetailRoutes(page, RAINY_WEATHER_VIEW);
  await stubTilesInCanvasMode(page);
  await page.goto(`/trips/${tripId}`);
  const legend = page.locator(`[data-testid="trip-map-marker-style"][data-poi-id="${poiId}"]`);
  await expect(legend).toHaveAttribute('data-marker-size', '33');
  await expect(legend).toHaveAttribute('data-marker-weather', 'rain');

  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  const marker = page.locator('.maplibregl-marker.trip-map-marker').first();
  await expect(marker).toBeVisible({ timeout: 20_000 });
  const dot = marker.getByTestId('circle-place-marker-dot');
  const dotBox = (await dot.boundingBox())!;
  expect(Math.round(dotBox.width)).toBe(33);
  expect(Math.round(dotBox.height)).toBe(33);
  expect(await dot.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe('0px');
  const label = marker.getByTestId('circle-place-marker-label');
  await expect(label).toContainText('해운대 해수욕장');
  // 상자 없는 글자 — 배경·테두리·그림자 없음, 원 오른쪽.
  const labelStyle = await label.evaluate((el) => {
    const style = getComputedStyle(el);
    return { bg: style.backgroundColor, shadow: style.boxShadow, border: style.borderTopWidth };
  });
  expect(labelStyle).toEqual({ bg: 'rgba(0, 0, 0, 0)', shadow: 'none', border: '0px' });
  // 핀 하나 여행은 flyTo(애니메이션)로 맞추므로 이 시점에도 마커가 움직이는 중일 수 있다. 원과 라벨을
  // 따로 boundingBox로 재면 그 사이 카메라가 옮긴 거리(수십 px)가 섞인다 — 같은 layout에서 함께 잰다.
  const labelLayout = await marker.evaluate((el) => {
    const dotRect = el
      .querySelector('[data-testid="circle-place-marker-dot"]')!
      .getBoundingClientRect();
    const labelRect = el
      .querySelector('[data-testid="circle-place-marker-label"]')!
      .getBoundingClientRect();
    return {
      gap: labelRect.left - dotRect.right,
      centerDy: Math.abs(labelRect.top + labelRect.height / 2 - (dotRect.top + dotRect.height / 2)),
    };
  });
  // CirclePlaceMarker는 원과 라벨 사이 4px 간격, 세로 가운데 정렬이다.
  expect(labelLayout.gap).toBeGreaterThanOrEqual(3);
  expect(labelLayout.centerDy).toBeLessThan(2);
  await expect(marker.getByTestId('place-weather-glyph')).toHaveAttribute(
    'data-weather-kind',
    'rain',
  );
  // 라벨을 눌러도 장소가 선택된다.
  await label.click();
  await expect(legend).toHaveAttribute('data-marker-selected', 'true');
});

test('여행 지도 분류 칩은 전국 화면에서 휴게소 묶음을 먼저 보이고 누른 뒤 개별 장소까지 확대한다', async ({
  page,
}) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await page.setViewportSize({ width: 1440, height: 900 });
  const restName = (id: string) => (id === 'trip-rest-up' ? '상행 휴게소' : '하행 휴게소');
  await mockTripDetailRoutes(
    page,
    {
      ...TRIP_VIEW,
      days: [{ ...BASE_MARKER_DAY, pois: [] }],
    },
    { detailCard: (id) => ({ name: restName(id) }) },
  );
  await stubTilesInCanvasMode(page);
  const zooms: number[] = [];
  let restCenter: { lon: number; lat: number } | undefined;
  await page.route(/.*\/features\/in-bounds(\?.*)?$/, async (route, request) => {
    const params = new URL(request.url()).searchParams;
    if (params.get('category_groups') !== '06040100') return route.fallback();
    const zoom = Number(params.get('zoom'));
    zooms.push(zoom);
    const [west, south, east, north] = params.get('bbox')!.split(',').map(Number);
    // 최초 조회의 중심에서 벗어난 고정 좌표다. 빈 곳으로 확대하면 두 곳 모두 사라진다.
    restCenter ??= { lon: west! + (east! - west!) * 0.65, lat: (south! + north!) / 2 };
    const { lon, lat } = restCenter;
    const visible = west! <= lon && lon <= east! && south! <= lat && lat <= north!;
    const clusters =
      zoom < 12 && visible ? [{ cluster_key: 'r', feature_count: 2, coord: restCenter }] : [];
    const items = ['trip-rest-up', 'trip-rest-down']
      .map((id, index) => ({
        feature_id: id,
        kind: 'place',
        name: restName(id),
        coord: { lon: lon + (index ? 1 : -1) * 0.002, lat },
        category: '06040101',
        marker_color: 'P-15',
        marker_icon: 'restaurant',
      }))
      .filter(
        ({ coord }) =>
          zoom >= 12 && coord.lon >= west! && coord.lon <= east! && lat >= south! && lat <= north!,
      );
    await route.fulfill({ json: { data: { ...emptyFeaturesInBounds(), items, clusters, zoom } } });
  });
  const initial = page.waitForResponse((r) => r.url().includes('/features/in-bounds?'));
  await page.goto(`/trips/${tripId}`);
  const originalZoom = Number(new URL((await initial).url()).searchParams.get('zoom'));
  expect(originalZoom).toBeLessThan(12);
  await page.getByTestId('map-group-chip-06040100').click();
  const cluster = page.getByRole('button', { name: '휴게소 2곳 — 눌러 확대' });
  await expect(cluster).toBeVisible();
  expect(zooms[0]).toBe(originalZoom);
  await cluster.click();
  const markers = page.locator('.maplibregl-marker.trip-map-feature-marker');
  await expect(markers).toHaveCount(2);
  expect(zooms.at(-1)).toBeGreaterThanOrEqual(13);
  await page.getByRole('button', { name: '상행 휴게소' }).click();
  await expect(page.getByTestId('trip-map-popup-card')).toContainText('상행 휴게소');
});

test('여행 지도 묶음을 누르면 패널을 비켜 확대한 뒤 보이는 지점을 알린다', async ({ page }) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  const coords = [
    { lon: 128.73, lat: 36.57 },
    { lon: 128.75, lat: 36.57 },
    { lon: 126.9, lat: 35.1 },
  ];
  await mockTripDetailRoutes(page, {
    ...TRIP_VIEW,
    days: [
      {
        ...BASE_MARKER_DAY,
        pois: coords.map((coord, index) => ({ ...LONG_PANEL_POIS[index]!, feature: { coord } })),
      },
    ],
  });
  await stubTilesInCanvasMode(page);
  await page.goto(`/trips/${tripId}`);
  const cluster = page.locator('.maplibregl-marker[data-is-cluster="true"]').first();
  await expect(cluster).toBeVisible({ timeout: 20_000 });
  await cluster.click();
  await expect(page.locator('.maplibregl-marker.trip-map-marker')).toHaveCount(2);
  // 왼쪽 패널만큼 비켜 옮겨도 지도가 멈춘 자리를 알아본다.
  await expect(page.getByTestId('map-zoom-announcement').getByRole('status')).toContainText(
    /지점 [1-9]/,
    { timeout: 15_000 },
  );
  await expect(page.locator('.maplibregl-canvas')).toBeFocused();
});

for (const viewport of NOTICE_VIEWPORTS) {
  test(`바탕지도 중단 안내는 여행 상세에서 가리거나 가려지지 않는다 ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await cutBasemap(page);
    await mockTripDetailRoutes(page, TRIP_VIEW);
    await page.goto(`/trips/${tripId}`);
    await expect(page.locator('[data-slot="basemap-notice"]')).toBeVisible({ timeout: 30_000 });
    const clear = (state: string) =>
      expectNoticeClear(page, '[data-testid="trip-map-overlay-stack"]', `여행상세-${state}`);

    if (viewport.width < 1024) {
      // 목록 시트는 전체 높이로 시작해 지도를 덮는다. 줄이면 안내가 그대로 있다.
      await expect(page.getByRole('button', { name: '패널 줄이기' })).toBeVisible();
      expect(await coveredBy(page)).not.toEqual([]);
      await page.getByRole('button', { name: '패널 줄이기' }).click();
      await clear('절반');
      await page.getByTestId('trip-view-switch').click();
      await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
      await clear('닫힘');
    } else {
      await clear('패널');
      await page.getByTestId('trip-poi-list').getByText('해운대 해수욕장').first().click();
      await expect(page.getByRole('button', { name: '장소 정보 닫기' })).toBeVisible();
      await clear('패널과상세');
    }
  });
}

test('마커 아이콘은 텍스트 대신 아이콘 칩으로 고르고 custom_marker_icon으로 저장한다', async ({
  page,
}) => {
  let patchedBody: Record<string, unknown> | null = null;
  await page.route(/.*\/trips\/[0-9a-f-]{36}\/pois\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() !== 'PATCH') return route.fallback();
    patchedBody = request.postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: { ...TRIP_VIEW.days[0]!.pois[0], ...patchedBody, version: 2 },
      }),
    });
  });
  await mockTripDetailRoutes(page);
  await page.goto(`/trips/${tripId}`);
  await choosePoiMenu(page, '장소 편집');
  const editor = page.getByTestId('poi-editor');
  // 아이콘은 접힌 편집 항목 안에 있다 — 요약은 지금 아이콘 이름.
  await expect(editor.getByTestId('poi-edit-section-icon-summary')).toHaveText('물놀이');
  await editor.getByRole('button', { name: '아이콘', exact: true }).click();
  await expect(editor.getByLabel('maki 아이콘')).toHaveCount(0);
  const icons = editor.getByRole('group', { name: '마커 아이콘' });
  await expect(icons.getByRole('button', { name: '물놀이' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await icons.getByRole('button', { name: '카페' }).click();
  await expect(icons.getByRole('button', { name: '카페' })).toHaveAttribute('aria-pressed', 'true');
  await editor.getByRole('button', { name: '저장' }).click();
  await expect.poll(() => patchedBody?.custom_marker_icon).toBe('cafe');
});

test.describe('모바일 지도 비율·목록 탭 가운데·내 위치(2026-11-16)', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ['geolocation'],
    geolocation: { latitude: 35.158, longitude: 129.16 },
  });

  test('패널은 아래 시트 — 위로 지도가 보이고, 목록에서 장소를 누르면 시트를 닫고 지도 가운데로', async ({
    page,
  }) => {
    await mockTripDetailRoutes(page, {
      ...TRIP_VIEW,
      days: [{ ...BASE_MARKER_DAY, pois: LONG_PANEL_POIS.slice(0, 6) }],
    });
    await stubTilesInCanvasMode(page);
    await page.goto(`/trips/${tripId}`);
    await openMobileTripPanel(page); // already open on load since 2026-12-12
    await expectMobileSheetLayout(page);
    const target = LONG_PANEL_POIS[0]!;
    await page
      .getByRole('button', { name: new RegExp(`${target.title}$`) })
      .first()
      .click();
    await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
    const legend = page.locator(
      `[data-testid="trip-map-marker-style"][data-poi-id="${target.poi_id}"]`,
    );
    await expect(legend).toHaveAttribute('data-marker-selected', 'true');

    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    const dot = page
      .locator(`.maplibregl-marker.trip-map-marker[data-interaction-id="poi:${target.poi_id}"]`)
      .getByTestId('circle-place-marker-dot');
    const offCentre = async () => {
      const map = (await page.getByTestId('trip-detail-map').boundingBox())!;
      const box = (await dot.boundingBox())!;
      return {
        dx: Math.abs(box.x + box.width / 2 - (map.x + map.width / 2)),
        dy: Math.abs(box.y + box.height / 2 - (map.y + map.height / 2)),
      };
    };
    // 가로는 정확히 가운데, 세로는 검색 줄·아래 칩을 피한 보이는 영역의 가운데(지도 높이 1/4 안).
    await expect.poll(async () => (await offCentre()).dx, { timeout: 10_000 }).toBeLessThan(4);
    expect((await offCentre()).dy).toBeLessThan(844 / 4);
    // 지도를 끌어 옮긴 뒤 같은 장소를 목록에서 다시 누르면 다시 가운데로 온다.
    // 장소 상세가 지도 아래쪽을 덮는다 — 그 위로 보이는 지도에서 끈다.
    await page.mouse.move(120, 290);
    await page.mouse.down();
    await page.mouse.move(260, 200, { steps: 10 });
    await page.mouse.up();
    await expect.poll(async () => (await offCentre()).dx).toBeGreaterThan(40);
    await page.getByRole('button', { name: '일정 목록 보기' }).click();
    await page
      .getByRole('button', { name: new RegExp(`${target.title}$`) })
      .first()
      .click();
    await expect.poll(async () => (await offCentre()).dx, { timeout: 10_000 }).toBeLessThan(4);
  });

  test('장소 정보 패널이 열리면 내 위치 버튼이 패널 위로 올라간다 — 가려지지 않는다', async ({
    page,
  }) => {
    await mockTripDetailRoutes(page);
    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page); // the sheet starts expanded over the map (2026-12-12)
    const button = page.getByTestId('map-my-location');
    await expect(button).toBeVisible();
    const before = (await button.boundingBox())!;
    await expect(page.getByTestId('map-my-location-control')).toHaveAttribute(
      'data-lifted',
      'false',
    );

    await page.getByRole('button', { name: '일정 목록 보기' }).click();
    await page
      .getByRole('button', { name: /해운대 해수욕장/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('map-my-location-control')).toHaveAttribute(
      'data-lifted',
      'true',
    );
    const panelBox = (await panel.boundingBox())!;
    const lifted = (await button.boundingBox())!;
    // 버튼 아래 끝이 패널 위 끝보다 위 — 겹치지 않고, 실제로 눌린다.
    expect(lifted.y + lifted.height).toBeLessThanOrEqual(panelBox.y);
    expect(lifted.y).toBeLessThan(before.y);
    await button.click({ trial: true });

    // 패널을 닫으면 원래 자리로 돌아온다.
    await panel.getByRole('button', { name: /닫기/ }).first().click();
    await expect(panel).toHaveCount(0);
    await expect(page.getByTestId('map-my-location-control')).toHaveAttribute(
      'data-lifted',
      'false',
    );
    expect(Math.round((await button.boundingBox())!.y)).toBe(Math.round(before.y));
  });

  test('내 위치 버튼 — 동의 후 따라가기 모드, 40px 이상 터치 타깃', async ({ page }) => {
    await page.route(/.*\/users\/me\/consents$/, async (route, request) => {
      if (!isFetch(request.resourceType())) return route.fallback();
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: ['lbs_tos', 'location_collection'].map((consent_type) => ({
            consent_type,
            version: 'v1.0',
            agreed_at: '2026-06-10T00:00:00Z',
            withdrawn_at: null,
          })),
        }),
      });
    });
    await mockTripDetailRoutes(page);
    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page); // the sheet starts expanded over the map (2026-12-12)
    const button = page.getByTestId('map-my-location');
    await expect(button).toHaveAttribute('data-follow-mode', 'off');
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
    await button.click();
    await expect(button).toHaveAttribute('data-follow-mode', 'follow');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).toHaveAccessibleName('내 위치를 따라가는 중');
  });
});

test.describe('장소 정보 패널 소개 갤러리·이용 안내 — 360px(ADR-126)', () => {
  test.use({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });

  const kogl = (type: 1 | 3) => ({
    kogl_type: type,
    no_derivatives: type === 3,
    license_label:
      type === 3 ? '공공누리 제3유형: 출처표시 + 변경금지' : '공공누리 제1유형: 출처표시',
    license_url: `https://www.kogl.or.kr/info/licenseType${type}.do`,
  });
  const images = [1, 2, 3].map((n) => ({
    url: `https://tong.visitkorea.or.kr/cms/resource/e2e/${n}.png`,
    alt: `해운대 사진 ${n}`,
    ...kogl(n === 1 ? 3 : 1),
  }));

  test('사진 3장 갤러리는 페이지 가로 스크롤 없이 이미지마다 공공누리 링크, 배지는 aria-expanded로 펼친다', async ({
    page,
  }) => {
    // 원천 이미지 서버로 실제 요청이 나가지 않게 1×1 PNG로 답한다.
    await page.route(/^https:\/\/tong\.visitkorea\.or\.kr\/.*/, (route) =>
      route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          'base64',
        ),
      }),
    );
    await mockTripDetailRoutes(page, TRIP_VIEW, {
      detailCard: () => ({
        introduction: {
          provider: 'tourapi',
          attribution: '한국관광공사',
          reference_date: null,
          overview: '부산을 대표하는 해수욕장이다.',
          images,
          ...kogl(3),
        },
        visit_guide: {
          provider: 'tourapi',
          attribution: '한국관광공사',
          reference_date: null,
          usage_hours: null,
          rest_days: null,
          parking: '공영주차장 이용',
          parking_fee: null,
          fees: [],
          fee_text: '무료',
          discount: null,
          reservation: null,
          inquiry: '051-749-7621',
          transport: null,
          facilities: null,
          capacity: null,
          accommodation_available: null,
          pet_note: null,
          accessibility: [
            { group: 'physical', facility: 'parking', label: '주차', text: '장애인 주차 10면' },
          ],
        },
      }),
    });
    await stubTilesInCanvasMode(page);
    await page.goto(`/trips/${tripId}`);
    if (process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS === '1') {
      await closeMobileTripPanel(page);
      const marker = page
        .locator('.maplibregl-marker.trip-map-marker')
        .filter({ hasText: '해운대 해수욕장' })
        .first();
      await marker.click();
      const preview = page.getByTestId('trip-map-popup-card');
      await expect(preview).toBeVisible();
      await expect(page.getByTestId('place-info-panel')).toHaveCount(0);
      const mapBox = (await page.getByTestId('trip-detail-map').boundingBox())!;
      await page.mouse.move(mapBox.x + 24, mapBox.y + mapBox.height - 135);
      await page.mouse.down();
      await page.mouse.move(mapBox.x + 58, mapBox.y + mapBox.height - 170, { steps: 12 });
      await page.mouse.up();
      await expect(preview).toBeVisible();
      await marker.getByTestId('circle-place-marker-dot').click();
      await expect(page.getByTestId('place-info-panel')).toHaveCount(0);
      await preview.getByRole('button', { name: '상세보기' }).click();
      await expect(preview).toHaveCount(0);
    } else {
      await openMobileTripPanel(page);
      await page
        .getByRole('button', { name: /해운대 해수욕장/ })
        .first()
        .click();
    }
    const panel = page.getByTestId('place-info-panel');
    await expect(panel).toBeVisible();

    const gallery = panel.getByTestId('place-info-introduction-gallery');
    await expect(gallery).toBeVisible();
    const figures = gallery.getByTestId('place-info-introduction-figure');
    const photo = figures.first().getByTestId('place-info-introduction-image');
    await expect(photo).toBeVisible();
    expect((await photo.boundingBox())!.width).toBeGreaterThan(220);
    expect((await photo.boundingBox())!.height).toBeGreaterThan(200);
    await expect(figures).toHaveCount(3);
    for (let i = 0; i < 3; i += 1) {
      const license = figures.nth(i).getByTestId('place-info-introduction-license');
      await expect(license).toHaveAttribute(
        'href',
        /^https:\/\/www\.kogl\.or\.kr\/info\/licenseType[13]\.do$/,
      );
      await expect(figures.nth(i).getByTestId('place-info-introduction-image')).toHaveCSS(
        'object-fit',
        'contain',
      );
    }
    await expect(figures.nth(0).getByTestId('place-info-introduction-license')).toHaveAttribute(
      'data-kogl-type',
      '3',
    );
    // 갤러리는 자기 안에서만 가로로 넘긴다 — 페이지는 가로로 넘치지 않는다.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const badge = panel.getByTestId('place-info-visit-guide-accessibility-toggle');
    await expect(badge).toHaveAttribute('aria-expanded', 'false');
    await badge.click();
    await expect(badge).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByTestId('place-info-visit-guide-accessibility')).toContainText(
      '주차: 장애인 주차 10면',
    );
    await expect(panel.getByTestId('place-info-visit-guide-pet-toggle')).toHaveCount(0);
    await badge.click();
    await expect(badge).toHaveAttribute('aria-expanded', 'false');
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);
  });
});

// 2026-11-27 소유자 요청 — 같은 일자 안에서만 되던 장소 끌어 놓기를 일자끼리도.
test.describe('장소를 다른 일자로 옮기기', () => {
  const day = (index: number, date: string, pois: unknown[]) => ({
    ...BASE_MARKER_DAY,
    day_index: index,
    date,
    effective_date: date,
    title: `${index}일차`,
    pois,
  });
  const haeundae = { ...BASE_MARKER_POI, sort_order: '002s' };
  const gwangalli = {
    ...BASE_MARKER_POI,
    poi_id: manualPoiId,
    feature_id: null,
    title: '광안리 해변',
    sort_order: '005k',
    feature: { coord: { lon: 129.118, lat: 35.153 } },
    feature_resolution_state: 'not_linked',
  };
  const gamcheon = {
    ...BASE_MARKER_POI,
    poi_id: snapshotPoiId,
    feature_id: 'feat-gamcheon',
    title: '감천문화마을',
    sort_order: '002s',
    feature: { coord: { lon: 129.01, lat: 35.1 } },
  };
  const viewWith = (days: unknown[]) => ({ ...TRIP_VIEW, days });
  const poiResponse = (
    poi: { poi_id: string; feature_id: string | null; title: string },
    dayIndex: number,
    sortOrder: string,
    version: number,
  ) => ({
    attachment_id: poi.poi_id,
    trip_id: tripId,
    day_index: dayIndex,
    sort_order: sortOrder,
    feature_id: poi.feature_id,
    feature_link_broken_at: null,
    feature_snapshot: { name: poi.title },
    custom_marker_color: null,
    custom_marker_icon: null,
    source: 'feature',
    external_ref: null,
    planned_arrival_at: null,
    planned_departure_at: null,
    user_note: null,
    budget_amount: null,
    actual_amount: null,
    currency: 'KRW',
    user_url: null,
    rise_set: null,
    version,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  });

  async function mockMove(
    page: Page,
    onMove: (poiId: string, body: Record<string, unknown>, ifMatch: string | undefined) => unknown,
  ) {
    await page.route(
      /.*\/trips\/[0-9a-f-]{36}\/pois\/[0-9a-f-]{36}\/move$/,
      async (route, request) => {
        if (!isFetch(request.resourceType()) || request.method() !== 'POST') {
          return route.fallback();
        }
        const movedId = new URL(request.url()).pathname.split('/').at(-2)!;
        const data = onMove(
          movedId,
          request.postDataJSON() as Record<string, unknown>,
          request.headers()['if-match'],
        );
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data }) });
      },
    );
  }

  test('펼친 일자의 장소를 접힌 일자 줄에 끌어 놓으면 그 일자 맨 끝으로 옮긴다', async ({
    page,
  }) => {
    let view = viewWith([
      day(1, '2026-07-01', [haeundae, gwangalli]),
      day(2, '2026-07-02', [gamcheon]),
      day(3, '2026-07-03', []),
    ]);
    const calls: { poiId: string; body: Record<string, unknown>; ifMatch?: string }[] = [];
    await mockMove(page, (movedId, body, ifMatch) => {
      calls.push({ poiId: movedId, body, ifMatch });
      view = viewWith([
        day(1, '2026-07-01', [gwangalli]),
        day(2, '2026-07-02', [gamcheon, { ...haeundae, sort_order: '005k', version: 2 }]),
        day(3, '2026-07-03', []),
      ]);
      return {
        poi: poiResponse(haeundae, 2, '005k', 2),
        from_day_index: 1,
        changed: [poiResponse(haeundae, 2, '005k', 2)],
      };
    });
    await mockTripDetailRoutes(page, () => view);
    await page.goto(`/trips/${tripId}`);
    const rows = page.locator('[data-day-index="1"] [data-poi-row]');
    await expect(rows).toHaveCount(2);

    const source = rows.first();
    const target = page.getByRole('tab', { name: /(?:^|\s)2일차$/ });
    const dayRow = page.locator('[data-testid="trip-day-row"][data-day-index="2"]');
    const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await source.dispatchEvent('dragstart', { dataTransfer });
    await target.dispatchEvent('dragover', { dataTransfer });
    await expect(dayRow).toHaveAttribute('data-drop-target', 'true');
    await expect(dayRow.locator('[data-poi-row]').last()).toHaveAttribute(
      'data-drop-indicator',
      'after',
    );
    await target.dispatchEvent('drop', { dataTransfer });
    await source.dispatchEvent('dragend', { dataTransfer });

    await expect.poll(() => calls.length).toBe(1);
    expect(calls[0]).toEqual({
      poiId,
      body: { day_index: 2, before_poi_id: null },
      ifMatch: '1',
    });
    await expect(dayRow).not.toHaveAttribute('data-drop-target', 'true');
    await expect(dayRow).toHaveAttribute('data-day-selected', 'true');
    await expect(target).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('checkbox', { name: '1일차 지도 표시' })).not.toBeChecked();
    await expect(page.getByTestId('poi-add-notice')).toHaveText(
      "'해운대 해수욕장'을(를) 2일차로 옮겼어요.",
    );
    await expect(rows).toHaveCount(1);
    // the 'N곳' chip was removed from day rows (2026-12-12) — the moved place shows in the collapsed preview
    await expect(page.locator('[data-testid="trip-day-row"][data-day-index="2"]')).toContainText(
      '해운대 해수욕장',
    );
  });

  test('좁은 창에서도 마우스로 손잡이를 끌어 빈 날짜에 놓을 수 있다', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    let view = viewWith([day(1, '2026-07-01', [haeundae]), day(2, '2026-07-02', [])]);
    const moves: Record<string, unknown>[] = [];
    await mockMove(page, (_, body) => {
      moves.push(body);
      view = viewWith([
        day(1, '2026-07-01', []),
        day(2, '2026-07-02', [{ ...haeundae, version: 2 }]),
      ]);
      return { poi: poiResponse(haeundae, 2, '002s', 2), from_day_index: 1, changed: [] };
    });
    await mockTripDetailRoutes(page, () => view);
    await page.goto(`/trips/${tripId}`);
    await expect(page.getByTestId('trip-panel-sheet-header')).toBeVisible();
    const row = page.locator(`[data-poi-row="${poiId}"]`);
    await expect(row).toHaveAttribute('draggable', 'true');
    const destination = page.getByRole('tab', { name: /2일차$/ });
    await row.locator('[data-poi-drag-handle]').dragTo(destination);
    await expect(destination).toHaveAttribute('aria-selected', 'true');
    await expect(selectedDayPlaces(page)).toContainText('해운대 해수욕장');
    expect(moves).toEqual([{ day_index: 2, before_poi_id: null }]);
  });

  test('빈 일자와 접힌 일자 미리보기 줄 앞에도 놓을 수 있다', async ({ page }) => {
    const view = viewWith([
      day(1, '2026-07-01', [haeundae, gwangalli]),
      day(2, '2026-07-02', [gamcheon]),
      day(3, '2026-07-03', []),
    ]);
    const bodies: Record<string, unknown>[] = [];
    await mockMove(page, (_movedId, body) => {
      bodies.push(body);
      return {
        poi: poiResponse(gwangalli, Number(body.day_index), '002s', 2),
        from_day_index: 1,
        changed: [],
      };
    });
    await mockTripDetailRoutes(page, () => view);
    await page.goto(`/trips/${tripId}`);
    const rows = page.locator('[data-day-index="1"] [data-poi-row]');
    await expect(rows).toHaveCount(2);

    // 빈 3일차 줄
    let dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await rows.nth(1).dispatchEvent('dragstart', { dataTransfer });
    const empty = page.getByRole('tab', { name: /(?:^|\s)3일차$/ });
    await empty.dispatchEvent('dragover', { dataTransfer });
    await empty.dispatchEvent('drop', { dataTransfer });
    await rows.nth(1).dispatchEvent('dragend', { dataTransfer });
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toEqual({ day_index: 3, before_poi_id: null });

    await expect(empty).toHaveAttribute('aria-selected', 'true');
    // 2일차 줄 위쪽 절반 → 그 장소 앞
    await expect(rows).toHaveCount(2);
    dataTransfer = await page.evaluateHandle(() => new DataTransfer());
    await rows.nth(1).dispatchEvent('dragstart', { dataTransfer });
    const preview = page.locator(`[data-poi-row="${snapshotPoiId}"]`);
    const box = (await preview.boundingBox())!;
    const point = { clientX: box.x + box.width / 2, clientY: box.y + 2 };
    await preview.dispatchEvent('dragover', { dataTransfer, ...point });
    await preview.dispatchEvent('drop', { dataTransfer, ...point });
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1]).toEqual({ day_index: 2, before_poi_id: snapshotPoiId });
  });

  test('장소 줄에서 Alt+아래 화살표 — 마지막 장소가 다음 일자 맨 앞으로 가고 초점이 따라간다', async ({
    page,
  }) => {
    let view = viewWith([
      day(1, '2026-07-01', [haeundae, gwangalli]),
      day(2, '2026-07-02', [gamcheon]),
    ]);
    const bodies: Record<string, unknown>[] = [];
    await mockMove(page, (_movedId, body) => {
      bodies.push(body);
      view = viewWith([
        day(1, '2026-07-01', [haeundae]),
        day(2, '2026-07-02', [
          { ...gwangalli, sort_order: '002s', version: 2 },
          { ...gamcheon, sort_order: '005k', version: 2 },
        ]),
      ]);
      return { poi: poiResponse(gwangalli, 2, '002s', 2), from_day_index: 1, changed: [] };
    });
    await mockTripDetailRoutes(page, () => view);
    await page.goto(`/trips/${tripId}`);
    const rows = selectedDayPlaces(page).locator('> li');
    await expect(rows).toHaveCount(2);

    const rowButton = rows.nth(1).locator('button[aria-current]');
    await expect(rowButton).toHaveAccessibleDescription(/1일차 2번째\..*위·아래 화살표로 한 칸씩/);
    await rowButton.focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toEqual({ day_index: 2, before_poi_id: snapshotPoiId });
    await expect(page.getByRole('tab', { name: /(?:^|\s)2일차$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(rows.first()).toContainText('광안리 해변');
    await expect(rows.first().locator('button[aria-current]')).toBeFocused();
  });

  test('실제 마우스로 끌어 행 사이 여백에 놓으면 그 틈으로 간다(일자 맨 끝으로 튀지 않는다)', async ({
    page,
  }) => {
    const yongkungsa = {
      ...gwangalli,
      poi_id: brokenPoiId,
      title: '해동용궁사',
      sort_order: '008c',
    };
    const view = viewWith([
      day(1, '2026-07-01', [haeundae, gwangalli, yongkungsa]),
      day(2, '2026-07-02', [gamcheon]),
    ]);
    const bodies: Record<string, unknown>[] = [];
    await mockMove(page, (_movedId, body) => {
      bodies.push(body);
      return { poi: poiResponse(haeundae, 1, '006', 2), from_day_index: 1, changed: [] };
    });
    await mockTripDetailRoutes(page, () => view);
    await page.goto(`/trips/${tripId}`);
    const rows = selectedDayPlaces(page).locator('> li');
    await expect(rows).toHaveCount(3);

    const grip = rows.first().locator('[title="끌어서 순서 변경"]');
    const from = (await grip.boundingBox())!;
    const second = (await rows.nth(1).boundingBox())!;
    const third = (await rows.nth(2).boundingBox())!;
    // 둘째·셋째 행 사이 여백(행에 속하지 않는 margin) 한가운데.
    const gapY = (second.y + second.height + third.y) / 2;
    expect(third.y - (second.y + second.height)).toBeGreaterThan(2);
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, gapY, { steps: 12 });
    await expect(rows.nth(2)).toHaveAttribute('data-drop-indicator', 'before');
    await page.mouse.up();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toEqual({ day_index: 1, before_poi_id: brokenPoiId });
  });

  test('키보드 이동이 409로 실패하면 초점이 그 장소 줄에 남고 실패를 알린다', async ({ page }) => {
    const view = viewWith([
      day(1, '2026-07-01', [haeundae, gwangalli]),
      day(2, '2026-07-02', [gamcheon]),
    ]);
    let calls = 0;
    await page.route(
      /.*\/trips\/[0-9a-f-]{36}\/pois\/[0-9a-f-]{36}\/move$/,
      async (route, request) => {
        if (!isFetch(request.resourceType()) || request.method() !== 'POST') {
          return route.fallback();
        }
        calls += 1;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'VERSION_CONFLICT', message: '동시 편집 충돌 — 다시 불러와 주세요.' },
          }),
        });
      },
    );
    await mockTripDetailRoutes(page, () => view);
    await page.goto(`/trips/${tripId}`);
    const rows = selectedDayPlaces(page).locator('> li');
    await expect(rows).toHaveCount(2);

    await rows.first().locator('button[aria-current]').focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(() => calls).toBe(1);
    await expect(page.getByTestId('poi-mutation-error')).toContainText('동시 편집 충돌');
    await expect(page.getByTestId('trip-poi-move-status')).toHaveText(
      "'해운대 해수욕장'을(를) 옮기지 못했습니다.",
    );
    await expect(rows.first().locator('button[aria-current]')).toBeFocused();
    await expect(page.getByRole('tab', { name: /(?:^|\s)1일차$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });
});

test('모바일 날짜 선택은 펼친 일정 위에 번호가 있는 핀을 맞춘다', async ({ page }) => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  await page.setViewportSize({ width: 390, height: 844 });
  await mockTripDetailRoutes(page, LAYER_VIEW);
  await page.goto('/trips/' + tripId);
  // 날짜를 골라도 시트 높이는 그대로라(2026-12-24) 지도가 보이게 먼저 줄인다.
  await page.getByRole('button', { name: '패널 줄이기' }).click();
  await page.getByRole('tab', { name: /2일차/ }).click();
  const marker = page
    .locator('.maplibregl-marker.trip-map-marker')
    .filter({ hasText: '감천문화마을' });
  await expect(marker.getByTestId('trip-stop-number')).toHaveText('1');
  const panel = (await page.getByTestId('trip-detail-panel').boundingBox())!;
  const chips = (await page.getByTestId('map-filter-chips').boundingBox())!;
  await expect
    .poll(async () => {
      const dot = await marker.getByTestId('circle-place-marker-dot').boundingBox();
      return (
        !!dot &&
        dot.y > chips.y + chips.height &&
        dot.y + dot.height < panel.y &&
        Math.abs(dot.x + dot.width / 2 - 195) < 3
      );
    })
    .toBe(true);
});

// 소유자 2026-12-22: 데스크톱 여행 패널(제목·탭·내용)은 지도 위 왼쪽에 뜨고 옆으로 접는다. 지도 크기와 보던 위치는 그대로다.
const FLOATING_PANEL_VIEW = {
  ...TRIP_VIEW,
  days: [
    {
      ...BASE_MARKER_DAY,
      pois: [
        { lon: 128.6, lat: 35.87 },
        { lon: 128.73, lat: 36.57 },
        { lon: 129.21, lat: 35.84 },
      ].map((coord, index) => ({ ...LONG_PANEL_POIS[index]!, feature: { coord } })),
    },
  ],
};

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test.describe(`여행 패널은 지도 위에 뜬다 ${viewport.width}`, () => {
    test.use({ viewport });

    test('제목과 탭은 패널 안에 고정하고, 접은 상태는 다시 열어도 이어진다', async ({ page }) => {
      await mockTripDetailRoutes(page, FLOATING_PANEL_VIEW);
      await stubTilesInCanvasMode(page);
      await page.goto(`/trips/${tripId}`);
      const panel = page.getByTestId('trip-detail-panel');
      const map = page.getByTestId('trip-detail-map');
      await expect(page.getByTestId('trip-poi-list')).toContainText('긴 목록 장소 3');
      const nav = await boxOf(page.getByRole('banner'));
      const before = await boxOf(map);
      // 지도는 전체 메뉴 바로 아래에서 창 아래까지다.
      expect(before.y).toBeLessThanOrEqual(nav.y + nav.height + 1);
      expect(before.y + before.height).toBeGreaterThanOrEqual(viewport.height - 1);
      const header = panel.getByTestId('trip-top-panel');
      await expect(header.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(header.getByRole('link', { name: '여행 목록' })).toBeVisible();
      const tabs = header.getByRole('tablist', { name: '여행 작업 탭' });
      for (const name of ['파일', '공유', '동행', '댓글']) {
        await tabs.getByRole('tab', { name }).click();
        await expect(tabs.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
        // 어느 탭도 패널 폭을 넘지 않는다.
        const scroll = page.getByTestId('trip-detail-panel-scroll');
        expect(
          await scroll.evaluate((el) => el.scrollWidth - el.clientWidth),
          `${name} 탭 가로 넘침`,
        ).toBeLessThanOrEqual(0);
      }

      // 같은 일을 하는 버튼은 손잡이 하나다. 키보드로도 접고 편다.
      const handle = page.locator('button[aria-controls="trip-detail-panel"]');
      await expect(handle).toHaveCount(1);
      await expect(handle).toHaveAccessibleName('패널 접기');
      await handle.focus();
      await page.keyboard.press('Enter');
      await expect(panel).toBeHidden();
      await expect(handle).toHaveAccessibleName('패널 열기');
      await expect(handle).toHaveAttribute('aria-expanded', 'false');
      await expect(handle).toBeFocused();
      await expect(handle).toBeInViewport({ ratio: 1 });
      await expect(map.getByRole('link', { name: '여행 목록' })).toBeVisible();
      expect(await boxOf(map)).toEqual(before);

      await page.reload();
      await expect(handle).toHaveAccessibleName('패널 열기');
      await expect(panel).toBeHidden();
      await handle.click();
      await expect(panel).toBeVisible();
      await expect(header.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(map.getByRole('link', { name: '여행 목록' })).toHaveCount(0);
    });

    test('마커가 패널에 가려지지 않고, 접고 펴도 지도가 움직이지 않는다', async ({ page }) => {
      test.skip(
        process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
        'VWorld canvas 검증 환경에서 실행',
      );
      await mockTripDetailRoutes(page, FLOATING_PANEL_VIEW);
      await stubTilesInCanvasMode(page);
      await page.goto(`/trips/${tripId}`);
      const panel = page.getByTestId('trip-detail-panel');
      const handle = page.getByTestId('trip-panel-handle');
      const dots = page.getByTestId('circle-place-marker-dot');
      const lefts = () =>
        dots.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
      const settled = async () => {
        let last: number[] = [];
        await expect
          .poll(async () => {
            const now = await lefts();
            const same = now.length > 0 && now.every((value, index) => value === last[index]);
            last = now;
            return same;
          })
          .toBe(true);
        return last;
      };
      await expect(dots).toHaveCount(3, { timeout: 20_000 });
      const fitted = await settled();
      const panelBox = await boxOf(panel);
      for (const left of fitted) expect(left).toBeGreaterThan(panelBox.x + panelBox.width);

      await handle.click();
      await expect(panel).toBeHidden();
      await page.waitForTimeout(500);
      expect(await lefts()).toEqual(fitted);
      await handle.click();
      await expect(panel).toBeVisible();
      await page.waitForTimeout(500);
      expect(await lefts()).toEqual(fitted);

      // 장소를 고르면 상세가 일정 바로 오른쪽에 열리고, 마커는 남은 지도 안에 온다.
      await page.getByTestId('trip-poi-list').getByText('긴 목록 장소 2').click();
      const detail = page.getByTestId('place-info-panel');
      await expect(detail).toBeVisible();
      await settled();
      const info = await boxOf(detail);
      // 1200px 이상은 일정 옆의 390px 카드, 그보다 좁으면 일정 자리에 열린다.
      const beside = viewport.width >= 1200;
      expect(info.width).toBe(beside ? 390 : panelBox.width);
      if (beside) expect(info.x).toBeGreaterThan(panelBox.x + panelBox.width);
      else expect(info.x).toBe(panelBox.x);
      const selected = page.locator('.maplibregl-marker', { hasText: '긴 목록 장소 2' });
      const dot = await boxOf(selected.getByTestId('circle-place-marker-dot'));
      expect(dot.x).toBeGreaterThan(info.x + info.width);
      expect(dot.x + dot.width).toBeLessThan(viewport.width);

      // 검색창·칩·확대 버튼·내 위치 버튼·출처 표시·손잡이는 서로, 그리고 패널과 겹치지 않는다.
      const free = {
        search: page.getByTestId('trip-map-place-search').locator('form'),
        chips: page.getByTestId('map-filter-chips'),
        zoomIn: page.getByTestId('map-zoom-in'),
        zoomOut: page.getByTestId('map-zoom-out'),
        location: page.getByTestId('map-my-location'),
        attribution: page.locator('.maplibregl-ctrl-attrib'),
      };
      const expectClear = async (leftEdge: number) => {
        const boxes = [];
        for (const [name, locator] of Object.entries(free)) {
          await expect(locator).toBeVisible();
          const box = await boxOf(locator);
          expect(box.x, `${name} 왼쪽`).toBeGreaterThanOrEqual(leftEdge - 9);
          expect(box.x + box.width, `${name} 오른쪽`).toBeLessThanOrEqual(viewport.width);
          boxes.push({ name, ...box });
        }
        for (const [index, a] of boxes.entries()) {
          for (const b of boxes.slice(index + 1)) {
            const overlap =
              Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
              Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
            expect(overlap, `${a.name}와 ${b.name}`).toBe(false);
          }
        }
      };
      await expect(handle).toBeInViewport({ ratio: 1 });
      // 검색칸과 칩은 일정 오른쪽에 그대로 있고, 상세는 그 아래에 열린다.
      await expectClear(panelBox.x + panelBox.width + 8);
      if (beside) {
        const search = await boxOf(free.search);
        expect(info.y).toBeGreaterThanOrEqual(search.y + search.height + 8);
      }
      const at = await lefts();
      await handle.click();
      await expect(panel).toBeHidden();
      await page.waitForTimeout(500);
      const moved = await boxOf(detail);
      expect(moved.x).toBeLessThan(40);
      expect(moved.width).toBe(beside ? 390 : panelBox.width);
      await expectClear(0);
      expect(await lefts()).toEqual(at);
    });
  });
}
