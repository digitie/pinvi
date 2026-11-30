import { expect, test, type Locator, type Page } from './fixtures';

/*
 * Map 2차 원천의 장소 안내 표시(ADR-085) 브라우저 회귀 — 여행 장소 정보 패널(`PlaceInfoPanel`).
 *
 * - 관광사진(Map #1584): 원천 안내가 없는 장소(`tourapi_photo_gallery`)와 국가유산 장소 뒤에 붙은 사진 — 사진마다
 *   "한국관광공사 (촬영자)" 출처 + 공공누리 제1유형 링크, 소개문 출처는 따로.
 * - 이미지 호스트: 한국관광공사 이미지 서버(`tong.visitkorea.or.kr`) https만 그린다. 다른 호스트·http 사진은 화면이
 *   요청조차 하지 않는다 — mocked network fence가 처리되지 않은 외부 요청을 실패로 잡는다.
 * - 고캠핑(Map #1585): 요약의 "현재 휴장" 배지, 이용 안내 휴무 줄 원문·출처.
 * - 해양수산부 해수욕장(Map #1583): 이용 안내의 "해수욕장 안내" 칸 — 폭·길이(m)·특징·관련 사이트(새 창)·비상연락처(tel).
 * - 모르는 원천은 출처 표시 조건을 몰라 항목을 만들지 않는다.
 *
 * PinVi API는 `page.route`로 대신한다(서버 투영 규칙은 api unit `test_phase2_source_display.py`가 고정한다).
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';
const POI_TITLE = '여행 장소';

const GALLERY = 'https://tong.visitkorea.or.kr/cms2/website/63/2541463.jpg';
const GALLERY_2 = 'https://tong.visitkorea.or.kr/cms2/website/64/2541464.jpg';
const KOGL1 = 'https://www.kogl.or.kr/info/licenseType1.do';
/** 1×1 PNG — 원천 이미지 서버로 실제 요청이 나가지 않게 대신 답한다. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

function photo(url: string, attribution: string, alt = '근정전') {
  return {
    url,
    alt,
    attribution,
    kogl_type: 1,
    no_derivatives: false,
    license_label: '공공누리 제1유형: 출처표시',
    license_url: KOGL1,
  };
}

function guide(over: Record<string, unknown>) {
  return {
    reference_date: null,
    usage_hours: null,
    rest_days: null,
    parking: null,
    parking_fee: null,
    fees: [],
    fee_text: null,
    discount: null,
    reservation: null,
    inquiry: null,
    transport: null,
    facilities: null,
    capacity: null,
    accommodation_available: null,
    pet_note: null,
    accessibility: [],
    ...over,
  };
}

const POI = {
  poi_id: poiId,
  feature_id: 'feat-new-source',
  sort_order: '0100',
  title: POI_TITLE,
  feature: { coord: { lon: 126.977, lat: 37.579 } },
  marker_color: 'P-02',
  marker_icon: 'attraction',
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
    title: '새 원천 둘러보기',
    description: null,
    region_hint: '서울',
    primary_region_code: '11',
    primary_region_source: 'manual',
    start_date: '2026-07-01',
    end_date: '2026-07-01',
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
      pois: [POI],
    },
  ],
  companions: [],
  share_links: [],
  broken_feature_count: 0,
};

interface Mocks {
  /** detail-card 응답에 덧씌울 값. 바꾸면 다음 요청부터 반영된다(새로 열기와 함께 쓴다). */
  card: Record<string, unknown>;
  /** detail-card 응답 횟수 — "응답을 받은 뒤에도 항목이 없다"를 확인할 때 기다린다. */
  detailCardResponses: number;
  /** 원천 이미지 서버로 간 요청(경로). */
  imageRequests: string[];
}

async function json(page: Page, re: RegExp, data: (url: URL) => unknown, onServed?: () => void) {
  await page.route(re, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: data(new URL(request.url())) }),
    });
    onServed?.();
  });
}

const featureIdOf = (url: URL) => decodeURIComponent(url.pathname.split('/').slice(-2)[0] ?? '');

async function mockRoutes(page: Page, card: Record<string, unknown>): Promise<Mocks> {
  const mocks: Mocks = { card, detailCardResponses: 0, imageRequests: [] };
  await page.route(/^https:\/\/tong\.visitkorea\.or\.kr\/.*/, async (route) => {
    mocks.imageRequests.push(new URL(route.request().url()).pathname);
    await route.fulfill({ contentType: 'image/png', body: PNG });
  });
  await json(page, /.*\/auth\/refresh$/, () => ({ user_id: userId }));
  await json(page, /.*\/auth\/me$/, () => ({ user_id: userId }));
  await json(page, /.*\/trips\/[0-9a-f-]{36}\/comments(\?.*)?$/, () => []);
  await json(page, /.*\/features\/[^/]+\/weather(\?.*)?$/, (url) => ({
    feature_id: featureIdOf(url),
    asof: null,
    latest_at: null,
    is_stale: false,
    source_styles: [],
    metrics: [],
  }));
  await json(
    page,
    /.*\/features\/[^/]+\/detail-card(\?.*)?$/,
    (url) => ({
      kind: 'place',
      feature_id: featureIdOf(url),
      name: POI_TITLE,
      category_label: '관광지',
      address_line: '서울 종로구 사직로 161',
      introduction: null,
      visit_guide: null,
      ...mocks.card,
    }),
    () => {
      mocks.detailCardResponses += 1;
    },
  );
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
  await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => TRIP_VIEW);
  return mocks;
}

async function openPlacePanel(page: Page, { mobile = false } = {}): Promise<Locator> {
  await page.goto(`/trips/${tripId}`);
  // 모바일 웹은 목록이 아래 시트라 먼저 연다(목록에서 장소를 고르면 시트가 닫히고 장소 정보 패널이 뜬다).
  if (mobile) await page.getByRole('button', { name: '패널 열기' }).click();
  await page
    .getByRole('button', { name: new RegExp(POI_TITLE) })
    .first()
    .click();
  const panel = page.getByTestId('place-info-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** 원본 이미지가 실제로 불러와졌는지(깨진 이미지는 화면에서 빠진다). */
async function expectLoaded(img: Locator) {
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
}

async function expectNewTabLink(link: Locator, href: string) {
  await expect(link).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
}

test.describe('2차 원천 표시 — 여행 장소 정보 패널(ADR-085)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('관광사진만 있는 장소 — 사진마다 촬영자 출처와 공공누리 제1유형, 블록 아래 출처 줄은 없다', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, {
      introduction: {
        provider: 'tourapi_photo_gallery',
        attribution: '한국관광공사 관광사진 갤러리',
        reference_date: null,
        overview: null,
        images: [
          photo(GALLERY, '한국관광공사 (김지호)'),
          photo(GALLERY_2, '한국관광공사 (라이브스튜디오)', '경회루'),
        ],
        kogl_type: 1,
        license_label: '공공누리 제1유형: 출처표시',
        license_url: KOGL1,
      },
    });
    const panel = await openPlacePanel(page);
    await panel.getByTestId('place-info-about-toggle').click();
    const about = panel.getByRole('region', { name: '소개' });
    const gallery = about.getByTestId('place-info-introduction-gallery');
    await expect(gallery).toHaveAccessibleName('사진 2장');
    const figures = gallery.getByTestId('place-info-introduction-figure');
    await expect(figures).toHaveCount(2);

    const first = figures.nth(0);
    const img = first.getByTestId('place-info-introduction-image');
    await expect(img).toHaveAttribute('src', GALLERY);
    await expectLoaded(img);
    // 크롭 없이 원본 비율(ADR-080) — 갤러리 사진도 같다.
    await expect(img).toHaveCSS('object-fit', 'contain');
    await expect(first.getByTestId('place-info-introduction-image-attribution')).toHaveText(
      '출처: 한국관광공사 (김지호)',
    );
    const license = first.getByTestId('place-info-introduction-license');
    await expectNewTabLink(license, KOGL1);
    await expect(license).toHaveAttribute('data-kogl-type', '1');
    await expect(
      figures.nth(1).getByTestId('place-info-introduction-image-attribution'),
    ).toHaveText('출처: 한국관광공사 (라이브스튜디오)');
    // 소개문이 없으니 블록 아래 출처 줄도 없다(관광사진 갤러리 이름만 덩그러니 남지 않게).
    await expect(about.getByTestId('place-info-introduction-attribution')).toHaveCount(0);
    expect(mocks.imageRequests).toContain(new URL(GALLERY).pathname);
  });

  test('국가유산 장소 뒤의 관광사진 — 다른 호스트·http 사진은 요청조차 않고, 소개문 출처는 사진 출처와 따로', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, {
      introduction: {
        provider: 'krheritage',
        attribution: '국가유산청, www.khs.go.kr',
        reference_date: null,
        overview: '조선 왕조의 법궁이다.',
        images: [
          // 화면도 한 번 더 거른다(서버 검증과 이중) — 다른 호스트·http는 그리지 않는다.
          photo('https://evil.example/a.jpg', '한국관광공사 (가짜)'),
          photo('http://tong.visitkorea.or.kr/cms2/website/63/1.jpg', '한국관광공사 (평문)'),
          // 출처가 없는 사진은 국가유산 장소에서 누구의 사진인지 몰라 그리지 않는다.
          { ...photo(GALLERY_2, ''), attribution: null },
          photo(GALLERY, '한국관광공사 (김지호)'),
        ],
        kogl_type: 1,
        license_label: '공공누리 제1유형: 출처표시',
        license_url: KOGL1,
      },
    });
    const panel = await openPlacePanel(page);
    await panel.getByTestId('place-info-about-toggle').click();
    const about = panel.getByRole('region', { name: '소개' });
    const figure = about.getByTestId('place-info-introduction-figure');
    await expect(figure).toHaveCount(1);
    const img = figure.getByTestId('place-info-introduction-image');
    await expect(img).toHaveAttribute('src', GALLERY);
    await expectLoaded(img);
    await expect(figure.getByTestId('place-info-introduction-image-attribution')).toHaveText(
      '출처: 한국관광공사 (김지호)',
    );
    // 소개문 출처는 사진 밖 블록 아래 — 국가유산청이 사진의 출처로 읽히지 않는다.
    const overviewAttribution = about.getByTestId('place-info-introduction-attribution');
    await expect(overviewAttribution).toHaveText('출처: 국가유산청, www.khs.go.kr');
    await expect(figure).not.toContainText('국가유산청');
    expect(mocks.imageRequests).toEqual([new URL(GALLERY).pathname]);
  });

  test('고캠핑 휴장 — 요약에 "현재 휴장" 배지, 이용 안내 휴무 줄은 원문·출처는 한국관광공사 고캠핑', async ({
    page,
  }) => {
    await mockRoutes(page, {
      category_label: '캠핑장',
      operating_status: 'temporarily_closed',
      introduction: {
        provider: 'gocamping',
        attribution: '한국관광공사 고캠핑',
        reference_date: '2026-11-20',
        overview: '계곡 옆 캠핑장이다.',
        images: [],
        kogl_type: null,
        license_label: null,
        license_url: null,
      },
      visit_guide: guide({
        provider: 'gocamping',
        attribution: '한국관광공사 고캠핑',
        reference_date: '2026-11-20',
        rest_days: '현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28',
        capacity: '일반야영장 20면 · 자동차야영장 10면',
        accommodation_available: true,
      }),
    });
    const panel = await openPlacePanel(page);
    const badge = panel.getByTestId('place-info-summary').getByTestId('place-info-closed');
    await expect(badge).toHaveText('현재 휴장');
    await expect(badge).toBeVisible();

    await panel.getByTestId('place-info-guide-toggle').click();
    const section = panel.getByRole('region', { name: '이용 안내' });
    await expect(section.getByTestId('place-info-visit-guide-rest_days')).toContainText(
      '현재 휴장 · 휴장기간 2026-12-01 ~ 2027-02-28',
    );
    await expect(section.getByTestId('place-info-visit-guide-attribution')).toHaveText(
      '출처: 한국관광공사 고캠핑 · 기준일 2026-11-20',
    );
    await panel.getByTestId('place-info-about-toggle').click();
    await expect(panel.getByTestId('place-info-introduction-attribution')).toHaveText(
      '출처: 한국관광공사 고캠핑 · 기준일 2026-11-20',
    );
  });

  test('해양수산부 해수욕장 — 폭·길이(m)·특징·관련 사이트(새 창)·비상연락처(tel)', async ({
    page,
  }) => {
    await mockRoutes(page, {
      category_label: '해수욕장',
      visit_guide: guide({
        provider: 'mof_beach',
        attribution: '해양수산부',
        beach: {
          characteristics: '모래',
          width_m: 60,
          length_m: 1800,
          related_site_name: '강릉 관광',
          related_site_url: 'http://www.gn.go.kr/tour',
          emergency_contact: '경포보건지소(033-640-4531)',
        },
      }),
    });
    const panel = await openPlacePanel(page);
    // 소개문·사진이 없는 해수욕장은 소개 항목이 없고 이용 안내 항목만 있다.
    await expect(panel.getByTestId('place-info-about-toggle')).toHaveCount(0);
    await panel.getByTestId('place-info-guide-toggle').click();
    const beach = panel.getByRole('region', { name: '해수욕장 안내' });
    await expect(beach.getByRole('heading', { level: 4, name: '해수욕장 안내' })).toBeVisible();
    await expect(beach.getByTestId('place-info-visit-guide-beach-characteristics')).toContainText(
      '모래',
    );
    await expect(beach.getByTestId('place-info-visit-guide-beach-width')).toContainText('60m');
    await expect(beach.getByTestId('place-info-visit-guide-beach-length')).toContainText('1,800m');
    const site = beach.getByTestId('place-info-visit-guide-beach-related-site-link');
    await expectNewTabLink(site, 'http://www.gn.go.kr/tour');
    await expect(site).toContainText('강릉 관광');
    const contact = beach.getByTestId('place-info-visit-guide-beach-emergency_contact');
    await expect(contact).toContainText('경포보건지소(033-640-4531)');
    await expect(contact.getByTestId('place-info-visit-guide-beach-tel')).toHaveAttribute(
      'href',
      'tel:0336404531',
    );
    await expect(panel.getByTestId('place-info-visit-guide-attribution')).toHaveText(
      '출처: 해양수산부',
    );
  });

  test('해수욕장 칸 — 자리표시·0·위험한 링크는 빠지고, 모르는 원천은 항목을 만들지 않는다', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, {
      visit_guide: guide({
        provider: 'mof_beach',
        attribution: '해양수산부',
        beach: {
          characteristics: '없음',
          width_m: 0,
          length_m: 1100,
          related_site_name: '강릉 관광',
          related_site_url: 'javascript:alert(1)',
          emergency_contact: null,
        },
      }),
    });
    const panel = await openPlacePanel(page);
    await panel.getByTestId('place-info-guide-toggle').click();
    const beach = panel.getByRole('region', { name: '해수욕장 안내' });
    await expect(beach.getByTestId('place-info-visit-guide-beach-length')).toContainText('1,100m');
    await expect(beach.getByTestId('place-info-visit-guide-beach-width')).toHaveCount(0);
    await expect(beach.getByTestId('place-info-visit-guide-beach-characteristics')).toHaveCount(0);
    await expect(beach.getByTestId('place-info-visit-guide-beach-related_site')).toHaveCount(0);
    await expect(beach.locator('a[href^="javascript"]')).toHaveCount(0);

    // 모르는 원천(두루누비 등) — 출처 표시 조건을 몰라 소개·이용 안내 항목이 없다.
    mocks.card = {
      introduction: {
        provider: 'durunubi',
        attribution: '한국관광공사 두루누비',
        reference_date: null,
        overview: '걷기 코스',
        images: [],
        kogl_type: null,
        license_label: null,
        license_url: null,
      },
      visit_guide: guide({
        provider: 'durunubi',
        attribution: '한국관광공사 두루누비',
        inquiry: '1330',
      }),
    };
    const before = mocks.detailCardResponses;
    const reopened = await openPlacePanel(page);
    await expect.poll(() => mocks.detailCardResponses).toBeGreaterThan(before);
    await expect(reopened.getByTestId('place-info-maps-toggle')).toBeVisible();
    await expect(reopened.getByTestId('place-info-about-toggle')).toHaveCount(0);
    await expect(reopened.getByTestId('place-info-guide-toggle')).toHaveCount(0);
    await expect(reopened).not.toContainText('두루누비');
  });
});

test.describe('2차 원천 표시 — 모바일 웹 너비(ADR-085)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('좁은 화면(390px)에서도 해수욕장 칸·관광사진 출처가 가로로 넘치지 않는다', async ({
    page,
  }) => {
    await mockRoutes(page, {
      introduction: {
        provider: 'tourapi_photo_gallery',
        attribution: '한국관광공사 관광사진 갤러리',
        reference_date: null,
        overview: null,
        images: [photo(GALLERY, '한국관광공사 (아주 긴 이름의 사진 작가 스튜디오 공동 작업)')],
        kogl_type: 1,
        license_label: '공공누리 제1유형: 출처표시',
        license_url: KOGL1,
      },
      visit_guide: guide({
        provider: 'mof_beach',
        attribution: '해양수산부',
        beach: {
          characteristics: null,
          width_m: 60,
          length_m: 1800,
          related_site_name: null,
          related_site_url: `http://www.gn.go.kr/${'tour/'.repeat(30)}index.do`,
          emergency_contact: '경포보건지소(033-640-4531), 강릉시 해양수산과(033-660-3700)',
        },
      }),
    });
    const panel = await openPlacePanel(page, { mobile: true });
    await panel.getByTestId('place-info-about-toggle').click();
    await expect(panel.getByTestId('place-info-introduction-image-attribution')).toBeVisible();
    const overflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
    expect(await overflow()).toBeLessThanOrEqual(0);
    await panel.getByTestId('place-info-guide-toggle').click();
    const site = panel.getByTestId('place-info-visit-guide-beach-related-site-link');
    // 이름이 없으면 호스트를 링크 글자로.
    await expect(site).toContainText('www.gn.go.kr');
    await expect(panel.getByTestId('place-info-visit-guide-beach-tel')).toHaveCount(2);
    expect(await overflow()).toBeLessThanOrEqual(0);
  });
});
