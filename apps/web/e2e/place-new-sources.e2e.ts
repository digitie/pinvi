import { expect, test, type Locator, type Page } from './fixtures';
import { openMobileTripPanel } from './tripUi';

/*
 * Map 2차 원천의 장소 안내 표시(ADR-085) 브라우저 회귀.
 *
 * - 관광사진(Map #1584): 원천 안내가 없는 장소(`tourapi_photo_gallery`)와 국가유산 장소 뒤에 붙은 사진 — 사진마다
 *   공공누리 제1유형 출처표시('저작물명'(작성자: …) · 출처: 한국관광공사, 출처 누리집 링크 · 유형 링크), 소개문 출처는 따로.
 * - 이미지 호스트: 한국관광공사 이미지 서버(`tong.visitkorea.or.kr` 정확 일치) https만 그린다. 다른 호스트·http·
 *   백슬래시·포트가 든 사진은 화면이 요청조차 하지 않는다 — mocked network fence가 처리되지 않은 외부 요청을 실패로
 *   잡는다.
 * - 고캠핑(Map #1585): "현재 휴장" 배지(+ 기준일) — 여행 패널 요약·지도 마커 팝업·지도 상세 카드.
 * - 해양수산부 해수욕장(Map #1583): 이용 안내의 "해수욕장 안내" 칸 — 폭·길이(m)·특징·관련 사이트(새 창 + 목적지
 *   호스트)·비상연락처(tel). 칸이 모두 비면 칸도 이용 안내도 없다.
 * - 모르는 원천은 출처 표시 조건을 몰라 항목을 만들지 않는다. 320·390px에서 가로로 넘치지 않는다.
 * - 지도 마커 팝업·지도 상세 카드는 실지도 canvas가 있어야 마커를 누를 수 있어 `test:e2e:map-canvas`(이름 접두어
 *   "2차 원천 지도")에서만 돈다.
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
const TOURAPI_IMAGE = 'https://tong.visitkorea.or.kr/cms/resource/01/1_image2_1.jpg';
const KOGL1 = 'https://www.kogl.or.kr/info/licenseType1.do';
const PHOTO_SITE = 'https://phoko.visitkorea.or.kr/';
const TOUR_SITE = 'https://korean.visitkorea.or.kr/';
/** 1×1 PNG — 원천 이미지 서버로 실제 요청이 나가지 않게 대신 답한다. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

/** 서버 `SourceImage` 모양 — 관광사진은 저작물명(갤러리 제목)·작성자(촬영자)·출처 기관. */
function photo(url: string, over: Record<string, unknown> = {}) {
  return {
    url,
    alt: '근정전',
    title: '근정전',
    author: '김지호',
    attribution: '한국관광공사',
    kogl_type: 1,
    no_derivatives: false,
    license_label: '공공누리 제1유형: 출처표시',
    license_url: KOGL1,
    ...over,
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

const BEACH = {
  characteristics: '모래',
  width_m: 60,
  length_m: 1800,
  related_site_name: '강릉 관광',
  related_site_url: 'http://www.gn.go.kr/tour',
  emergency_contact: '경포보건지소(033-640-4531)',
};

const GALLERY_INTRO = {
  provider: 'tourapi_photo_gallery',
  attribution: '한국관광공사 관광사진 갤러리',
  reference_date: null,
  overview: null,
  images: [
    photo(GALLERY),
    photo(GALLERY_2, { title: '경회루', alt: '경회루', author: '라이브스튜디오' }),
  ],
  kogl_type: 1,
  license_label: '공공누리 제1유형: 출처표시',
  license_url: KOGL1,
};

/** 고캠핑 휴장 캠핑장 카드(배지 기준일 = Map이 기록한 날). */
const CAMPING_CARD = {
  category_label: '캠핑장',
  operating_status: 'temporarily_closed',
  operating_status_as_of: '2026-11-21',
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
};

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

/** 탐색 지도 기본 중심(서울시청) 근처 — 진입하자마자 화면 안. */
const EXPLORE_FEATURE = {
  feature_id: 'feat-new-source-map',
  kind: 'place',
  name: '솔바람 캠핑장',
  coord: { lon: 126.978, lat: 37.5665 },
  category: '03060000',
  category_label: '캠핑장',
  marker_color: 'P-06',
  marker_icon: 'campsite',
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
  await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => TRIP_VIEW);
  return mocks;
}

async function openPlacePanel(page: Page, { mobile = false } = {}): Promise<Locator> {
  await page.goto(`/trips/${tripId}`);
  // 모바일 웹은 목록이 아래 시트다 — 2026-12-12부터 열린 채로 시작하므로 닫혀 있을 때만 연다(목록에서 장소를
  // 고르면 시트가 닫히고 장소 정보 패널이 뜬다).
  if (mobile) await openMobileTripPanel(page);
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

/**
 * 사진 1장의 공공누리 제1유형 출처표시 — '저작물명'(작성자: …) · 출처: 한국관광공사, 출처 누리집(새 창) · 유형 링크
 * (ADR-085). 누리집 링크는 원 출처 페이지이고 원본 파일 링크가 아니다. 좁은 마커 팝업(`compact`)은 기관명 자체가
 * 누리집 링크이고 누리집 이름은 링크의 툴팁·낭독 이름이다.
 */
async function expectCredit(
  scope: Locator,
  prefix: string,
  work: string | null,
  site: string,
  compact = false,
) {
  const siteName = site === PHOTO_SITE ? '포토코리아' : '대한민국 구석구석';
  if (work) await expect(scope.getByTestId(`${prefix}-image-work`)).toHaveText(work);
  else await expect(scope.getByTestId(`${prefix}-image-work`)).toHaveCount(0);
  const siteLink = scope.getByTestId(`${prefix}-image-source-site`);
  if (compact) {
    await expect(scope.getByTestId(`${prefix}-image-attribution`)).toContainText(
      '출처: 한국관광공사',
    );
    await expect(siteLink).toHaveAttribute('title', siteName);
    // Chromium은 sr-only(절대 위치) 덧붙임 앞에 공백을 넣는다.
    await expect(siteLink).toHaveAccessibleName(
      new RegExp(`^한국관광공사 ?\\(${siteName}, 새 창\\)$`),
    );
  } else {
    await expect(scope.getByTestId(`${prefix}-image-attribution`)).toContainText(
      `출처: 한국관광공사, ${siteName}`,
    );
  }
  await expectNewTabLink(siteLink, site);
  const license = scope.getByTestId(`${prefix}-license`);
  await expectNewTabLink(license, KOGL1);
  await expect(license).toHaveAttribute('data-kogl-type', '1');
}

const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('2차 원천 표시 — 여행 장소 정보 패널(ADR-085)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('관광사진만 있는 장소 — 사진마다 저작물명·작성자·출처 누리집·공공누리, 블록 아래 출처 줄은 없다', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, { introduction: { ...GALLERY_INTRO, images_omitted: 3 } });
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
    await expectCredit(first, 'place-info-introduction', "'근정전'(작성자: 김지호)", PHOTO_SITE);
    await expectCredit(
      figures.nth(1),
      'place-info-introduction',
      "'경회루'(작성자: 라이브스튜디오)",
      PHOTO_SITE,
    );
    // 10장 상한으로 싣지 못한 사진이 있음을 알린다.
    await expect(about.getByTestId('place-info-introduction-more-images')).toHaveText(
      '사진 3장 더 있음',
    );
    // 소개문이 없으니 블록 아래 출처 줄도 없다(관광사진 갤러리 이름만 덩그러니 남지 않게).
    await expect(about.getByTestId('place-info-introduction-attribution')).toHaveCount(0);
    expect(mocks.imageRequests).toContain(new URL(GALLERY).pathname);
  });

  test('국가유산 장소 뒤의 관광사진 — 다른 호스트·http·백슬래시·포트·다른 기관 사진은 요청조차 않고, 소개문 출처는 따로', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, {
      introduction: {
        provider: 'krheritage',
        attribution: '국가유산청, www.khs.go.kr',
        reference_date: null,
        overview: '조선 왕조의 법궁이다.',
        images: [
          // 화면도 한 번 더 거른다(서버 검증과 이중) — 정확한 호스트의 https만, 포트·백슬래시 없이.
          photo('https://evil.example/a.jpg'),
          photo('http://tong.visitkorea.or.kr/cms2/website/63/1.jpg'),
          photo('https://evil.example\\.visitkorea.or.kr/cms2/website/63/2.jpg'),
          photo('https://tong.visitkorea.or.kr:8443/cms2/website/63/3.jpg'),
          photo('https://korean.visitkorea.or.kr/cms2/website/63/4.jpg'),
          // 출처 기관이 한국관광공사가 아니거나 없으면 누구의 사진인지 몰라 그리지 않는다.
          photo(GALLERY_2, { attribution: '국가유산청' }),
          photo(`${GALLERY_2}?n`, { attribution: null }),
          photo(GALLERY),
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
    await expectCredit(figure, 'place-info-introduction', "'근정전'(작성자: 김지호)", PHOTO_SITE);
    // 소개문 출처는 사진 밖 블록 아래 — 국가유산청이 사진의 출처로 읽히지 않는다.
    await expect(about.getByTestId('place-info-introduction-attribution')).toHaveText(
      '출처: 국가유산청, www.khs.go.kr',
    );
    await expect(figure).not.toContainText('국가유산청');
    expect(mocks.imageRequests).toEqual([new URL(GALLERY).pathname]);
  });

  test('TourAPI 사진 — 이름 없는 사진은 저작물명을 지어내지 않고, 출처 누리집은 대한민국 구석구석', async ({
    page,
  }) => {
    await mockRoutes(page, {
      introduction: {
        provider: 'tourapi',
        attribution: '한국관광공사',
        reference_date: null,
        overview: '궁궐이다.',
        images: [photo(TOURAPI_IMAGE, { title: null, author: null, alt: '경복궁 대표 사진' })],
        kogl_type: 1,
        license_label: '공공누리 제1유형: 출처표시',
        license_url: KOGL1,
      },
    });
    const panel = await openPlacePanel(page);
    await panel.getByTestId('place-info-about-toggle').click();
    const figure = panel.getByTestId('place-info-introduction-figure');
    await expectCredit(figure, 'place-info-introduction', null, TOUR_SITE);
  });

  test('고캠핑 휴장 — 요약에 "현재 휴장" 배지와 기준일, 이용 안내 휴무 줄은 원문·출처는 한국관광공사 고캠핑', async ({
    page,
  }) => {
    await mockRoutes(page, CAMPING_CARD);
    const panel = await openPlacePanel(page);
    const badge = panel.getByTestId('place-info-summary').getByTestId('place-info-closed');
    await expect(badge).toContainText('현재 휴장');
    await expect(badge.getByTestId('place-info-closed-as-of')).toHaveText('· 2026-11-21 기준');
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

  test('해양수산부 해수욕장 — 폭·길이(m)·특징·관련 사이트(새 창·목적지 호스트)·비상연락처(tel), 제목은 h3', async ({
    page,
  }) => {
    await mockRoutes(page, {
      category_label: '해수욕장',
      visit_guide: guide({ provider: 'mof_beach', attribution: '해양수산부', beach: BEACH }),
    });
    const panel = await openPlacePanel(page);
    // 소개문·사진이 없는 해수욕장은 소개 항목이 없고 이용 안내 항목만 있다.
    await expect(panel.getByTestId('place-info-about-toggle')).toHaveCount(0);
    await panel.getByTestId('place-info-guide-toggle').click();
    const section = panel.getByRole('region', { name: '이용 안내' });
    // 패널 제목(h2 장소 이름) 바로 아래 단계 — h4로 건너뛰지 않는다(리뷰 D1). 같은 이름의 영역도 따로 없다.
    await expect(section.getByRole('heading', { level: 3, name: '해수욕장 안내' })).toBeVisible();
    await expect(panel.getByRole('heading', { level: 4 })).toHaveCount(0);
    await expect(panel.getByRole('region', { name: '해수욕장 안내' })).toHaveCount(0);
    const beach = section.getByTestId('place-info-visit-guide-beach');
    await expect(beach.getByTestId('place-info-visit-guide-beach-characteristics')).toContainText(
      '모래',
    );
    await expect(beach.getByTestId('place-info-visit-guide-beach-width')).toContainText('60m');
    await expect(beach.getByTestId('place-info-visit-guide-beach-length')).toContainText('1,800m');
    const site = beach.getByTestId('place-info-visit-guide-beach-related-site-link');
    await expectNewTabLink(site, 'http://www.gn.go.kr/tour');
    await expect(site).toContainText('강릉 관광');
    await expect(beach.getByTestId('place-info-visit-guide-beach-related-site-host')).toHaveText(
      '(www.gn.go.kr)',
    );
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

  test('해수욕장 칸 — 자리표시·0·위험한 링크는 빠지고, 칸이 모두 비면 이용 안내도 없다, 모르는 원천은 항목이 없다', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, {
      visit_guide: guide({
        provider: 'mof_beach',
        attribution: '해양수산부',
        beach: {
          characteristics: '해당사항 없음',
          width_m: 0,
          length_m: 1100,
          related_site_name: '강릉 관광',
          related_site_url: 'javascript:alert(1)',
          emergency_contact: '1999 2000',
        },
      }),
    });
    const panel = await openPlacePanel(page);
    await panel.getByTestId('place-info-guide-toggle').click();
    const beach = panel.getByTestId('place-info-visit-guide-beach');
    await expect(beach.getByTestId('place-info-visit-guide-beach-length')).toContainText('1,100m');
    await expect(beach.getByTestId('place-info-visit-guide-beach-width')).toHaveCount(0);
    await expect(beach.getByTestId('place-info-visit-guide-beach-characteristics')).toHaveCount(0);
    await expect(beach.getByTestId('place-info-visit-guide-beach-related_site')).toHaveCount(0);
    await expect(beach.locator('a[href^="javascript"]')).toHaveCount(0);
    // 전화번호 꼴이 아닌 숫자열은 원문 그대로(전화 링크 없음).
    await expect(beach.getByTestId('place-info-visit-guide-beach-emergency_contact')).toContainText(
      '1999 2000',
    );
    await expect(beach.getByTestId('place-info-visit-guide-beach-tel')).toHaveCount(0);

    const cases: { name: string; card: Record<string, unknown> }[] = [
      {
        name: '해수욕장 칸이 모두 빔',
        card: {
          visit_guide: guide({
            provider: 'mof_beach',
            attribution: '해양수산부',
            beach: {
              characteristics: '없음',
              width_m: 0,
              length_m: null,
              related_site_name: '없음',
              related_site_url: '없음',
              emergency_contact: '정보 없음',
            },
          }),
        },
      },
      {
        name: '모르는 원천(두루누비)',
        card: {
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
        },
      },
    ];
    for (const item of cases) {
      await test.step(item.name, async () => {
        mocks.card = item.card;
        const before = mocks.detailCardResponses;
        const reopened = await openPlacePanel(page);
        await expect.poll(() => mocks.detailCardResponses).toBeGreaterThan(before);
        await expect(reopened.getByTestId('place-info-maps-toggle')).toBeVisible();
        await expect(reopened.getByTestId('place-info-about-toggle')).toHaveCount(0);
        await expect(reopened.getByTestId('place-info-guide-toggle')).toHaveCount(0);
        await expect(reopened).not.toContainText('두루누비');
        await expect(reopened).not.toContainText('해수욕장 안내');
      });
    }
  });
});

test.describe('2차 원천 표시 — 모바일 웹 너비(ADR-085)', () => {
  for (const width of [320, 390]) {
    test.describe(`${width}px`, () => {
      test.use({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });

      test(`좁은 화면(${width}px)에서도 휴장 배지·관광사진 출처표시·해수욕장 칸이 가로로 넘치지 않는다`, async ({
        page,
      }) => {
        await mockRoutes(page, {
          ...CAMPING_CARD,
          introduction: {
            ...GALLERY_INTRO,
            images: [
              photo(GALLERY, {
                title: '아주 긴 이름의 관광사진 갤러리 제목 — 봄날의 궁궐과 연못 풍경',
                author: '아주 긴 이름의 사진 작가 스튜디오 공동 작업',
              }),
            ],
          },
          visit_guide: guide({
            provider: 'mof_beach',
            attribution: '해양수산부',
            beach: {
              ...BEACH,
              related_site_name: null,
              related_site_url: `http://www.gn.go.kr/${'tour/'.repeat(30)}index.do`,
              emergency_contact: '경포보건지소(033-640-4531), 강릉시 해양수산과(033-660-3700)',
            },
          }),
        });
        const panel = await openPlacePanel(page, { mobile: true });
        await expect(panel.getByTestId('place-info-closed')).toBeVisible();
        await panel.getByTestId('place-info-about-toggle').click();
        await expect(panel.getByTestId('place-info-introduction-image-work')).toBeVisible();
        await expect(panel.getByTestId('place-info-introduction-image-source-site')).toBeVisible();
        expect(await noHorizontalOverflow(page)).toBeLessThanOrEqual(0);
        await panel.getByTestId('place-info-guide-toggle').click();
        const site = panel.getByTestId('place-info-visit-guide-beach-related-site-link');
        // 이름이 없으면 호스트를 링크 글자로(호스트 표시는 따로 붙이지 않는다).
        await expect(site).toContainText('www.gn.go.kr');
        await expect(
          panel.getByTestId('place-info-visit-guide-beach-related-site-host'),
        ).toHaveCount(0);
        await expect(panel.getByTestId('place-info-visit-guide-beach-tel')).toHaveCount(2);
        expect(await noHorizontalOverflow(page)).toBeLessThanOrEqual(0);
      });
    });
  }
});

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

/** 탐색 지도에서 장소 마커를 눌러 팝업을 연다. */
async function openExplorePopup(page: Page): Promise<Locator> {
  await page.goto('/map');
  canvasOnly();
  const marker = page.locator(
    `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
  );
  await expect(marker).toBeVisible({ timeout: 20_000 });
  await marker.click();
  const popup = page.getByTestId('feature-map-popup');
  await expect(popup).toBeVisible();
  return popup;
}

test.describe('2차 원천 지도 — 마커 팝업·지도 상세 카드(ADR-085)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const ID = 'feature-detail-card-body';

  test('2차 원천 지도 — 휴장 캠핑장 팝업과 상세 카드에 "현재 휴장" 배지·기준일, 휴무 원문·출처', async ({
    page,
  }) => {
    await mockRoutes(page, CAMPING_CARD);
    const popup = await openExplorePopup(page);
    const popupBadge = popup.getByTestId('feature-popup-closed');
    await expect(popupBadge).toContainText('현재 휴장');
    await expect(popup.getByTestId('feature-popup-closed-as-of')).toHaveText('· 2026-11-21 기준');
    await popup.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toBeVisible();
    const badge = sheet.getByTestId(`${ID}-closed`);
    await expect(badge).toContainText('현재 휴장');
    await expect(sheet.getByTestId(`${ID}-closed-as-of`)).toHaveText('· 2026-11-21 기준');
    // 분류는 상세 제목 아래에 한 번만 표시하고 휴장 배지는 본문에 남긴다.
    await expect(sheet).toHaveAccessibleDescription('캠핑장');
    await expect(sheet.getByText('캠핑장', { exact: true })).toBeVisible();
    await expect(sheet.getByTestId(`${ID}-category`)).toHaveCount(0);
    await expect(sheet.getByTestId(`${ID}-visit-guide-rest_days`)).toContainText('현재 휴장');
    await expect(sheet.getByTestId(`${ID}-visit-guide-attribution`)).toContainText(
      '출처: 한국관광공사 고캠핑',
    );
  });

  test('2차 원천 지도 — 국가유산 장소의 관광사진 팝업·상세 카드에 출처표시(저작물명·작성자·누리집), 소개문 출처는 따로', async ({
    page,
  }) => {
    await mockRoutes(page, {
      introduction: {
        provider: 'krheritage',
        attribution: '국가유산청, www.khs.go.kr',
        reference_date: null,
        overview: '조선 왕조의 법궁이다.',
        images: [photo(GALLERY)],
        kogl_type: 1,
        license_label: '공공누리 제1유형: 출처표시',
        license_url: KOGL1,
      },
    });
    const popup = await openExplorePopup(page);
    await expect(popup.getByTestId('feature-popup-thumbnail')).toHaveAttribute('src', GALLERY);
    await popup.getByTestId('feature-popup-info').click();
    const info = page.getByTestId('feature-popup-info-dialog');
    await expectCredit(info, 'feature-popup', "'근정전'(작성자: 김지호)", PHOTO_SITE, true);
    // 소개문 출처(국가유산청)는 사진 곁이 아니라 소개문 아래에 따로.
    await expect(info.getByTestId('feature-popup-attribution')).not.toContainText('국가유산청');
    await expect(info.getByTestId('feature-popup-overview-attribution')).toHaveText(
      '출처: 국가유산청, www.khs.go.kr',
    );
    await page.getByTestId('feature-popup-info-dialog-close').click();
    await expect(popup.getByTestId('feature-popup-closed')).toHaveCount(0);
    await popup.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toBeVisible();
    const figure = sheet.getByTestId(`${ID}-introduction-figure`);
    await expectCredit(figure, `${ID}-introduction`, "'근정전'(작성자: 김지호)", PHOTO_SITE);
    await expect(sheet.getByTestId(`${ID}-introduction-attribution`)).toHaveText(
      '출처: 국가유산청, www.khs.go.kr',
    );
  });

  test('2차 원천 지도 — 해수욕장 상세 카드는 "이용 안내"(h3) 아래 "해수욕장 안내"(h4) 칸', async ({
    page,
  }) => {
    await mockRoutes(page, {
      category_label: '해수욕장',
      visit_guide: guide({ provider: 'mof_beach', attribution: '해양수산부', beach: BEACH }),
    });
    const popup = await openExplorePopup(page);
    await popup.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    const section = sheet.getByRole('region', { name: '이용 안내' });
    await expect(section.getByRole('heading', { level: 3, name: '이용 안내' })).toBeVisible();
    await expect(section.getByRole('heading', { level: 4, name: '해수욕장 안내' })).toBeVisible();
    await expect(section.getByTestId(`${ID}-visit-guide-beach-length`)).toContainText('1,800m');
    await expect(section.getByTestId(`${ID}-visit-guide-beach-tel`)).toHaveAttribute(
      'href',
      'tel:0336404531',
    );
  });
});
