import { expect, test, type Page } from './fixtures';

/*
 * 2026-11-29 소유자 요청 — 화면 개선 4건의 브라우저 회귀(PR "날씨·팝업 컴팩트").
 *  1. 장소 정보 항목 버튼은 아이콘만(이름·툴팁·펼침 상태 유지)
 *  2. 일자 헤더 날짜 옆 날씨(아이콘+최고/최저) → 누르면 그 날짜 예보 팝업
 *  3. 예보는 핵심만 한두 줄, 출처는 아이콘 팝업(출처·갱신 시각·오래된 정보)
 *  4. 지도 마커 팝업 = 상세 미리보기, "상세보기"는 전체 상세 시트, "일정에 추가"는 컴팩트 버튼
 * 이름 접두어 "컴팩트 팝업·날씨"는 `test:e2e:map-canvas` grep이 잡는다(4는 실지도 canvas가 있어야 돈다).
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';
const DATE = '2026-07-01';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const forecast = (
  key: string,
  value: number,
  unit: string | null,
  provider = 'python-kma-api',
) => ({
  metric_key: key,
  metric_name: null,
  forecast_style: 'short',
  timeline_bucket: 'forecast',
  valid_at: `${DATE}T15:00:00+09:00`,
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
  await json(page, /.*\/auth\/me$/, () => ({ user_id: userId }));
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

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

test.describe('컴팩트 팝업·날씨 — 일정', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('컴팩트 팝업·날씨 — 날짜 옆 날씨 칩은 최고/최저를 보이고 누르면 그 날짜 예보 팝업이 열린다', async ({
    page,
  }) => {
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    const chip = page.getByTestId('trip-day-weather-chip');
    await expect(chip).toHaveText('13°/5°');
    await expect(chip).toHaveAccessibleName(/^1일차 날씨: 흐림, 최고 13도, 최저 5도, 강수확률 30%/);
    await chip.click();
    const popover = page.getByTestId('trip-day-weather-popover');
    await expect(popover).toBeVisible();
    await expect(popover).toContainText('최저 5°C');
    await expect(popover).toContainText('최고 13°C');
    await expect(popover).toContainText('강수확률 30%');
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await expect(chip).toBeFocused();
  });

  test('컴팩트 팝업·날씨 — 예보는 핵심만 보이고 출처는 아이콘 팝업(출처·갱신·오래된 정보)', async ({
    page,
  }) => {
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    const day = page.getByRole('region', { name: '날짜 날씨' });
    const group = day.getByTestId('trip-weather-group');
    await expect(group).toContainText('하늘 흐림');
    // 출처·부가 지표는 본문에 없다.
    await expect(day).not.toContainText('OpenWeatherMap');
    await expect(day.getByText('습도 78%')).toBeHidden();
    // 한두 줄 — 24px 줄(출처 아이콘·+N 버튼 높이) 두 줄 + 여유.
    const box = (await group.boundingBox())!;
    expect(box.height).toBeLessThanOrEqual(56);

    await group.getByRole('button', { name: /나머지 지표 3개 더 보기/ }).click();
    await expect(day.getByText('습도 78%')).toBeVisible();

    const info = group.getByTestId('trip-weather-source-trigger');
    await expect(info).toHaveAttribute('data-stale', 'true');
    await info.click();
    const popover = page.getByTestId('trip-weather-source-popover');
    await expect(popover).toBeVisible();
    await expect(popover.getByTestId('trip-weather-source-providers')).toHaveText(
      /기상청.*OpenWeatherMap|OpenWeatherMap.*기상청/,
    );
    await expect(popover.getByTestId('trip-weather-source-updated')).toHaveText('7.1 11:00');
    await expect(popover.getByTestId('trip-weather-source-stale')).toContainText(
      '오래된 정보 포함',
    );
    // 작은 팝업 — 화면 폭의 일부만.
    expect((await popover.boundingBox())!.width).toBeLessThanOrEqual(260);
  });

  test('컴팩트 팝업·날씨 — 장소 정보 항목 버튼은 아이콘만, 이름·툴팁·펼침 상태를 유지한다', async ({
    page,
  }) => {
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    await expect(panel).toBeVisible();
    const toggles = panel.getByTestId('place-info-sections').getByRole('button');
    const names = ['날씨·예보', '영업 정보', '메모', '링크'];
    for (const [index, name] of names.entries()) {
      const toggle = toggles.nth(index);
      await expect(toggle).toHaveAccessibleName(name);
      await expect(toggle).toHaveAttribute('title', name);
      await expect(toggle).toHaveText(''); // 글자 없이 아이콘만
      const size = (await toggle.boundingBox())!;
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
    const memo = panel.getByTestId('place-info-memo-toggle');
    const idleBg = await memo.evaluate((el) => getComputedStyle(el).backgroundColor);
    await memo.click();
    await expect(memo).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByTestId('place-info-memo')).toBeVisible();
    // 펼친 항목은 색으로도 구분된다.
    expect(await memo.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(idleBg);
    // 키보드 포커스 표시(focus-visible outline).
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(memo).toBeFocused();
    expect(await memo.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  });
});

test.describe('컴팩트 팝업·날씨 — 지도 팝업', () => {
  test('컴팩트 팝업·날씨 — 탐색 지도 팝업은 상세 미리보기, 상세보기는 전체 상세 시트를 연다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockRoutes(page);
    await page.goto('/map');
    canvasOnly();
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.click();
    const popup = page.getByTestId('feature-map-popup');
    await expect(popup).toBeVisible();
    await expect(popup.getByTestId('feature-popup-category')).toHaveText('약국');
    await expect(popup.getByTestId('feature-popup-address')).toContainText('강원 춘천시 중앙로 12');
    await expect(popup.getByTestId('feature-popup-schedule')).toContainText('09:00~19:00');
    await expect(popup.getByTestId('feature-popup-weather')).toContainText(/현재 기온 6°C · 비/);
    await expect(popup.getByTestId('feature-popup-thumbnail')).toHaveCSS('object-fit', 'contain');
    const caption = popup.getByTestId('feature-popup-attribution');
    await expect(caption).toContainText('출처: 한국관광공사 · 공공누리 제1유형: 출처표시');
    // 공공누리 유형 링크는 사진마다, 잘리지 않는다(말줄임·넘침 없음).
    await expect(popup.getByTestId('feature-popup-license')).toHaveAttribute(
      'href',
      'https://www.kogl.or.kr/info/licenseType1.do',
    );
    expect(await caption.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(caption).not.toHaveCSS('text-overflow', 'ellipsis');
    // 소개는 두 줄로 잘린다 — 전문은 상세 시트에.
    const overview = popup.getByTestId('feature-popup-overview');
    const clipped = await overview.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    expect(clipped).toBe(true);
    // 옛 팝업(이름·분류 + 큰 버튼 두 줄)보다 작은 면적 — 폭 280px 안.
    expect((await popup.boundingBox())!.width).toBeLessThanOrEqual(282);

    await popup.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('feature-detail-card-body-introduction-overview')).toHaveText(
      OVERVIEW,
    );
    await expect(sheet.getByTestId('feature-detail-card-body-hours')).toContainText(
      '일요일: 09:00~19:00',
    );
    await expect(
      sheet.getByTestId('feature-detail-card-body-introduction-license'),
    ).toHaveAttribute('href', 'https://www.kogl.or.kr/info/licenseType1.do');
  });

  test('컴팩트 팝업·날씨 — 여행 지도 feature 팝업은 미리보기와 컴팩트 "일정에 추가"', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    canvasOnly();
    const marker = page.locator('.maplibregl-marker.trip-map-feature-marker').first();
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.click();
    const card = page.getByTestId('trip-map-popup-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('data-loaded', 'true');
    await expect(card.getByTestId('feature-popup-address')).toContainText('강원 춘천시 중앙로 12');
    await expect(card.getByTestId('feature-popup-weather')).toContainText('현재 기온 6°C');
    const add = card.getByRole('button', { name: '일정에 추가' });
    await expect(add).toHaveText('추가');
    const addBox = (await add.boundingBox())!;
    const detailBox = (await card.getByTestId('trip-map-detail-open').boundingBox())!;
    // 두 버튼은 한 줄에 — 옛 팝업의 전폭 버튼 두 줄이 아니다.
    expect(Math.abs(addBox.y - detailBox.y)).toBeLessThan(2);
    expect(addBox.width).toBeLessThan(detailBox.width);
    await card.getByTestId('trip-map-detail-open').click();
    await expect(page.getByTestId('feature-detail-modal')).toBeVisible();
  });

  test('컴팩트 팝업·날씨 — 390px 모바일 탐색 지도 팝업은 화면 안에 들어가고 가로 스크롤이 없다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRoutes(page);
    await page.goto('/map');
    canvasOnly();
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.click();
    // 모바일 탭은 상세 시트를 바로 연다(ADR-056) — 닫으면 미리보기 팝업이 남는다.
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    const popup = page.getByTestId('feature-map-popup');
    await expect(popup).toBeVisible();
    await expect(popup.getByTestId('feature-popup-address')).toBeVisible();
    // 좁은 팝업에서도 공공누리 유형 링크가 통째로 보인다(줄바꿈, 말줄임 없음).
    const license = popup.getByTestId('feature-popup-license');
    await expect(license).toHaveText(/공공누리 제1유형: 출처표시/);
    const licenseBox = (await license.boundingBox())!;
    const box = (await popup.boundingBox())!;
    expect(licenseBox.x + licenseBox.width).toBeLessThanOrEqual(box.x + box.width);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const scrollWidth = await page.evaluate(() => document.scrollingElement!.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(390);
  });
});
