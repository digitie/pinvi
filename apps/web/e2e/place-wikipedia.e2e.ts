import { expect, test, type Locator, type Page } from './fixtures';

/*
 * 장소 상세 위키백과 소개(ADR-082 · Map ADR-131·133) 브라우저 회귀.
 *
 * - 여행 장소 정보 패널(`PlaceInfoPanel`): 원천 소개문이 있으면 소개와 합치지 않는 별도 아이콘 항목 `위키백과`,
 *   없으면 `소개` 항목 안. 접기/펼치기·출처(보여 준 판)·라이선스·"전체 읽기" 링크.
 * - 꺼진 상태: 서버 kill switch `PINVI_WIKIPEDIA_ENABLED=false`면 서버가 `introduction_supplements`를 비운다(서버
 *   시험 `test_wikipedia_supplement.py`·`test_feature_detail_card_api.py`가 env 경로를 고정한다). 이 mocked suite는
 *   PinVi API를 `page.route`로 대신하므로 그 결과(빈 목록·필드 없음)를 응답으로 재현해 화면에 칸이 없음을 본다.
 * - 지도 상세 시트(`FeatureDetailCardBody`): 실지도 canvas가 있어야 마커를 누를 수 있어 `test:e2e:map-canvas`
 *   (이름 접두어 "위키백과 상세 시트")에서만 돈다.
 *
 * 외부 링크(위키백과·Creative Commons)는 누르지 않고 속성만 본다 — mocked network fence가 외부 요청을 막는다.
 */

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);
const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';
const POI_FEATURE_ID = 'feat-sungnyemun';

const ARTICLE = 'https://ko.wikipedia.org/wiki/%EC%88%AD%EB%A1%80%EB%AC%B8';
const REVISION = 'https://ko.wikipedia.org/w/index.php?oldid=38000000';
const LICENSE = 'https://creativecommons.org/licenses/by-sa/4.0/deed.ko';
const ATTRIBUTION = "위키백과 '숭례문' 문서 도입부 발췌(평문) · CC BY-SA 4.0";
const EXCERPT_LABEL = '위키백과 · 도입부 발췌';
const SOURCE_OVERVIEW = '숭례문은 조선 한양도성의 정문으로, 국가유산청 설명문이다.';
const SHORT_TEXT = '숭례문은 서울 중구에 있는 조선 시대 한양도성의 정문이다.';
const LONG_TEXT = [
  '숭례문(崇禮門)은 조선 시대 한양도성의 정문으로, 남쪽에 있다고 해서 남대문(南大門)이라고도 부른다.',
  '1396년(태조 5년)에 처음 세웠고 1448년(세종 30년)에 고쳐 지었다.',
  '2008년 2월 10일 화재로 누각 일부가 무너졌고, 2013년 5월 4일 복구를 마쳐 다시 공개되었다.',
  '서울에 남아 있는 목조 건물 가운데 가장 오래된 것으로 꼽힌다.',
].join('\n');

function wiki(over: Record<string, unknown> = {}) {
  return {
    source: 'wikipedia',
    title: '숭례문',
    description: SHORT_TEXT,
    truncated: false,
    attribution: ATTRIBUTION,
    source_url: ARTICLE,
    revision_url: REVISION,
    license_kind: 'cc_by_sa_4_0',
    license_label: 'CC BY-SA 4.0',
    license_url: LICENSE,
    ...over,
  };
}

function sourceIntroduction(overview: string | null) {
  return {
    provider: 'krheritage',
    attribution: '국가유산청, www.khs.go.kr',
    reference_date: null,
    overview,
    images: [],
    kogl_type: null,
    license_label: null,
    license_url: null,
  };
}

const POI = {
  poi_id: poiId,
  feature_id: POI_FEATURE_ID,
  sort_order: '0100',
  title: '숭례문',
  feature: { coord: { lon: 126.9753, lat: 37.5599 } },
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
    title: '서울 도성 한 바퀴',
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
  feature_id: 'feat-sungnyemun-map',
  kind: 'place',
  name: '숭례문',
  coord: { lon: 126.978, lat: 37.5665 },
  category: '문화재',
  category_label: '문화재',
  marker_color: 'P-02',
  marker_icon: 'attraction',
};

/** detail-card 응답의 place 카드 — 테스트마다 소개·보조 소개를 바꿔 끼운다. */
type CardOverrides = Record<string, unknown>;

interface Mocks {
  /** detail-card 응답에 덧씌울 값. 바꾸면 다음 요청부터 반영된다(새로고침과 함께 쓴다). */
  card: CardOverrides;
  /** detail-card 응답 횟수 — "응답을 받은 뒤에도 칸이 없다"를 확인할 때 기다린다. */
  detailCardResponses: number;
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

async function mockRoutes(page: Page, card: CardOverrides): Promise<Mocks> {
  const mocks: Mocks = { card, detailCardResponses: 0 };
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
      name: '숭례문',
      category_label: '문화재',
      address_line: '서울 중구 세종대로 40',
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

async function openPlacePanel(page: Page): Promise<Locator> {
  await page.goto(`/trips/${tripId}`);
  await page.getByRole('button', { name: /숭례문/ }).first().click();
  const panel = page.getByTestId('place-info-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** 패널 항목 버튼의 data-testid 순서. */
async function toggleOrder(panel: Locator): Promise<(string | null)[]> {
  const toggles = panel.getByTestId('place-info-sections').getByRole('button');
  return toggles.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')));
}

/** 새 창 외부 링크(target=_blank, rel=noopener noreferrer)인지. */
async function expectNewTabLink(link: Locator, href: string) {
  await expect(link).toHaveAttribute('href', href);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
}

/** 위키백과 블록의 출처·라이선스 표시(CC BY-SA 4.0 의무) — 출처는 보여 준 판, 글자는 Map 문구 그대로. */
async function expectAttribution(block: Locator, testId: string) {
  const source = block.getByTestId(`${testId}-source`);
  await expectNewTabLink(source, REVISION);
  await expect(source).toContainText(ATTRIBUTION);
  const license = block.getByTestId(`${testId}-license`);
  await expectNewTabLink(license, LICENSE);
  await expect(license).toContainText('CC BY-SA 4.0 라이선스');
  // 공공누리 표시가 아니다.
  await expect(block).not.toContainText('공공누리');
}

test.describe('위키백과 소개 — 여행 장소 정보 패널(ADR-082)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('원천 소개문이 있으면 소개와 합치지 않는 별도 아이콘 항목 — 펼침·접기, 출처(보여 준 판)·라이선스·전체 읽기', async ({
    page,
  }) => {
    await mockRoutes(page, {
      introduction: sourceIntroduction(SOURCE_OVERVIEW),
      introduction_supplements: [wiki({ description: LONG_TEXT, truncated: true })],
    });
    const panel = await openPlacePanel(page);
    const toggle = panel.getByTestId('place-info-wikipedia-toggle');
    await expect(toggle).toBeVisible();

    // 순서: 고정 항목 뒤 소개 → 위키백과 → 지도 앱.
    expect(await toggleOrder(panel)).toEqual([
      'place-info-weather-toggle',
      'place-info-hours-toggle',
      'place-info-memo-toggle',
      'place-info-links-toggle',
      'place-info-about-toggle',
      'place-info-wikipedia-toggle',
      'place-info-maps-toggle',
    ]);
    // 다른 항목과 같은 아이콘 전용 규칙(#820) — 이름은 aria-label·title, 글자 없음, 44px 표적.
    await expect(toggle).toHaveAccessibleName('위키백과');
    await expect(toggle).toHaveAttribute('title', '위키백과');
    await expect(toggle).toHaveText('');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const box = (await toggle.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);

    // 소개 항목은 원천 소개 그대로 — 위키백과 글이 섞이지 않는다.
    await panel.getByTestId('place-info-about-toggle').click();
    const about = panel.getByRole('region', { name: '소개' });
    await expect(about.getByTestId('place-info-introduction-overview')).toHaveText(SOURCE_OVERVIEW);
    await expect(about).not.toContainText('남대문');
    await expect(about.getByRole('heading', { name: EXCERPT_LABEL })).toHaveCount(0);

    // 위키백과 항목을 펼친다(소개는 접힌다 — 한 번에 하나).
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByTestId('place-info-about-toggle')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    const section = panel.getByRole('region', { name: '위키백과' });
    await expect(section).toBeVisible();
    await expect(section.getByRole('heading', { level: 3, name: EXCERPT_LABEL })).toBeVisible();
    await expect(section).not.toContainText(SOURCE_OVERVIEW);

    // 긴 도입부는 4줄로 접혀 있다가 펼치고 다시 접는다.
    const text = section.getByTestId('place-info-wiki-text');
    const more = section.getByTestId('place-info-wiki-toggle');
    await expect(more).toHaveText('소개 더 보기');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(more).toHaveAttribute('aria-controls', (await text.getAttribute('id'))!);
    const lineClamp = () =>
      text.evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-line-clamp'));
    await expect.poll(lineClamp).toBe('4');
    const clampedHeight = (await text.boundingBox())!.height;
    await more.click();
    await expect(more).toHaveText('소개 접기');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(lineClamp).not.toBe('4');
    expect((await text.boundingBox())!.height).toBeGreaterThan(clampedHeight);
    await expect(text).toContainText('가장 오래된 것으로 꼽힌다.');
    await more.click();
    await expect(more).toHaveText('소개 더 보기');
    await expect(more).toHaveAttribute('aria-expanded', 'false');

    // 출처 = 보여 준 판(`?oldid=`), 잘린 본문의 "전체 읽기"만 문서 최신판.
    await expectAttribution(section, 'place-info-wiki');
    const readMore = section.getByTestId('place-info-wiki-read-more');
    await expectNewTabLink(readMore, ARTICLE);
    await expect(readMore).toContainText('위키백과에서 전체 읽기');

    // 위키백과 항목 버튼을 다시 누르면 닫힌다.
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(section).toHaveCount(0);
  });

  test('원천 소개문이 없으면 위키백과가 소개 항목 안(소개 자리)에 — 별도 위키백과 항목은 없다', async ({
    page,
  }) => {
    await mockRoutes(page, {
      introduction: null,
      introduction_supplements: [wiki()],
    });
    const panel = await openPlacePanel(page);
    const about = panel.getByTestId('place-info-about-toggle');
    await expect(about).toBeVisible();
    await expect(panel.getByTestId('place-info-wikipedia-toggle')).toHaveCount(0);
    expect(await toggleOrder(panel)).toEqual([
      'place-info-weather-toggle',
      'place-info-hours-toggle',
      'place-info-memo-toggle',
      'place-info-links-toggle',
      'place-info-about-toggle',
      'place-info-maps-toggle',
    ]);

    await about.click();
    const region = panel.getByRole('region', { name: '소개' });
    await expect(region.getByRole('heading', { level: 3, name: EXCERPT_LABEL })).toBeVisible();
    await expect(region.getByTestId('place-info-wiki-text')).toHaveText(SHORT_TEXT);
    await expectAttribution(region, 'place-info-wiki');
    // 짧고 잘리지 않은 본문 — 접기 버튼·"전체 읽기" 없음.
    await expect(region.getByTestId('place-info-wiki-toggle')).toHaveCount(0);
    await expect(region.getByTestId('place-info-wiki-read-more')).toHaveCount(0);
    // 원천 소개 블록은 없다(위키백과만).
    await expect(region.getByTestId('place-info-introduction')).toHaveCount(0);
  });

  test('꺼진 상태(PINVI_WIKIPEDIA_ENABLED=false → 서버가 목록을 비움)·옛 서버(필드 없음)·판 링크가 어긋난 값이면 위키백과 항목·칸이 없다', async ({
    page,
  }) => {
    const mocks = await mockRoutes(page, {
      introduction: sourceIntroduction(SOURCE_OVERVIEW),
      introduction_supplements: [],
    });
    const cases: { name: string; card: CardOverrides; aboutItem: boolean }[] = [
      {
        name: '꺼짐 — 원천 소개 있음',
        card: { introduction: sourceIntroduction(SOURCE_OVERVIEW), introduction_supplements: [] },
        aboutItem: true,
      },
      {
        name: '꺼짐 — 원천 소개 없음',
        card: { introduction: null, introduction_supplements: [] },
        aboutItem: false,
      },
      // 옛 서버(이 필드를 모르는 배포)는 키 자체가 없다.
      { name: '필드 없음', card: { introduction: null }, aboutItem: false },
      // 화면도 한 번 더 거른다(fail-closed) — 판 영구 링크가 아니면 출처를 걸 수 없어 칸을 만들지 않는다.
      {
        name: '판 링크 아님',
        card: { introduction: null, introduction_supplements: [wiki({ revision_url: ARTICLE })] },
        aboutItem: false,
      },
    ];
    for (const item of cases) {
      await test.step(item.name, async () => {
        mocks.card = item.card;
        const before = mocks.detailCardResponses;
        const panel = await openPlacePanel(page);
        // 응답을 받은 뒤에도 생기지 않는지 본다(늦게 나타나는 회귀).
        await expect.poll(() => mocks.detailCardResponses).toBeGreaterThan(before);
        await expect(panel.getByTestId('place-info-maps-toggle')).toBeVisible();
        if (item.aboutItem) {
          await expect(panel.getByTestId('place-info-about-toggle')).toBeVisible();
          await panel.getByTestId('place-info-about-toggle').click();
          await expect(panel.getByTestId('place-info-introduction-overview')).toHaveText(
            SOURCE_OVERVIEW,
          );
        } else {
          await expect(panel.getByTestId('place-info-about-toggle')).toHaveCount(0);
        }
        await expect(panel.getByTestId('place-info-wikipedia-toggle')).toHaveCount(0);
        await expect(panel.getByTestId('place-info-wiki')).toHaveCount(0);
        await expect(panel.getByRole('heading', { name: EXCERPT_LABEL })).toHaveCount(0);
        await expect(panel).not.toContainText('위키백과');
      });
    }
  });
});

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
  return sheet;
}

test.describe('위키백과 상세 시트 — 지도 상세 카드(ADR-082)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const ID = 'feature-detail-card-body';

  test('위키백과 상세 시트 — 원천 소개문이 있으면 이용 안내 뒤 별도 "위키백과" 구역(합치지 않음)', async ({
    page,
  }) => {
    await mockRoutes(page, {
      introduction: sourceIntroduction(SOURCE_OVERVIEW),
      introduction_supplements: [wiki({ description: LONG_TEXT, truncated: true })],
    });
    const sheet = await openExploreDetailSheet(page);
    await expect(sheet.getByTestId(`${ID}-introduction-overview`)).toHaveText(SOURCE_OVERVIEW);
    await expect(sheet.getByTestId(`${ID}-introduction-overview`)).not.toContainText('남대문');
    const section = sheet.getByRole('region', { name: '위키백과' });
    await expect(section).toHaveAttribute('data-testid', `${ID}-wikipedia-section`);
    await expect(section.getByRole('heading', { level: 3, name: EXCERPT_LABEL })).toBeVisible();
    // 원천 소개 뒤(주소 아래)에 온다.
    const sourceBox = (await sheet.getByTestId(`${ID}-introduction-overview`).boundingBox())!;
    expect((await section.boundingBox())!.y).toBeGreaterThan(sourceBox.y);
    const more = section.getByTestId(`${ID}-wikipedia-toggle`);
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toHaveText('소개 접기');
    await expectAttribution(section, `${ID}-wikipedia`);
    await expectNewTabLink(section.getByTestId(`${ID}-wikipedia-read-more`), ARTICLE);
  });

  test('위키백과 상세 시트 — 원천 소개문이 없으면 위키백과가 소개 자리(주소 앞)에 온다', async ({
    page,
  }) => {
    await mockRoutes(page, { introduction: null, introduction_supplements: [wiki()] });
    const sheet = await openExploreDetailSheet(page);
    const block = sheet.getByTestId(`${ID}-wikipedia`);
    await expect(block).toBeVisible();
    await expect(sheet.getByTestId(`${ID}-wikipedia-section`)).toHaveCount(0);
    await expect(block.getByRole('heading', { level: 3, name: EXCERPT_LABEL })).toBeVisible();
    const address = (await sheet.getByTestId(`${ID}-address`).boundingBox())!;
    expect((await block.boundingBox())!.y).toBeLessThan(address.y);
    await expectAttribution(block, `${ID}-wikipedia`);
  });
});
