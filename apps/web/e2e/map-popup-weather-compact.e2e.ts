import {
  tripId,
  poiId,
  DATE,
  POI,
  TRIP_VIEW,
  MAP_FEATURE,
  EXPLORE_FEATURE,
  OVERVIEW,
  detailCard,
  featureWeather,
  json,
  featureIdOf,
  mockRoutes,
} from './placeFixtures';
import { renderedMap, waitForCamera } from '../e2e-live/helpers/mapCamera';
import { expect, test, type Locator, type Page } from './fixtures';
import {
  closeMobileTripPanel,
  openDayMenu,
  openMobileTripPanel,
  openTripMenu,
  choosePoiMenu,
} from './tripUi';

/*
 * 2026-11-29 소유자 요청 — 화면 개선 4건의 브라우저 회귀(PR "날씨·팝업 컴팩트").
 *  1. 장소 정보 항목 버튼은 아이콘만(이름·툴팁·펼침 상태 유지)
 *  2. 일출·일몰은 장소마다 적고 일자 날씨 단추는 두지 않는다(2027-01-01)
 *  3. 예보는 핵심만 한두 줄, 출처는 아이콘 팝업(출처·갱신 시각·오래된 정보)
 *  4. 지도 마커 팝업 = 상세 미리보기, "상세보기"는 전체 상세 시트, "일정에 추가"는 컴팩트 버튼
 * 이름 접두어 "컴팩트 팝업·날씨"는 `test:e2e:map-canvas` grep이 잡는다(4는 실지도 canvas가 있어야 돈다).
 */

const canvasOnly = () =>
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

/** 팝업 상자 크기(px) — PR 본문 전/후 표의 근거(annotation). */
async function recordPopupSize(
  page: Page,
  name: string,
): Promise<{ width: number; height: number }> {
  const box = (await page.locator('.maplibregl-popup-content').first().boundingBox())!;
  const size = { width: Math.round(box.width), height: Math.round(box.height) };
  test
    .info()
    .annotations.push({ type: 'popup-size', description: `${name} ${size.width}x${size.height}` });
  return size;
}

test.describe('컴팩트 팝업·날씨 — 일정', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('일정에는 방문 시간·링크·접힌 메모를 보이고 장소별 예보 줄은 숨긴다', async ({ page }) => {
    await mockRoutes(page);
    await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
      ...TRIP_VIEW,
      days: TRIP_VIEW.days.map((day) => ({
        ...day,
        pois: day.pois.map((poi) => ({
          ...poi,
          user_note: '입구에서 만나기\n예약 확인\n돌아오는 길에 사진 찍기',
          user_url: 'https://example.org/hotel',
        })),
      })),
    }));
    await page.goto(`/trips/${tripId}`);
    const plan = page.getByTestId('trip-layer-list');
    await expect(plan.getByTestId('trip-weather-summary')).toHaveCount(0);
    const visit = plan.getByTestId('trip-visit-info').first();
    await expect(visit.getByTestId('trip-visit-hours')).toHaveText('운영시간 09:00~19:00');
    await expect(visit.getByRole('link', { name: /추가 정보/ })).toHaveAttribute(
      'href',
      'https://example.org/hotel',
    );
    const note = visit.getByTestId('trip-visit-note');
    const overflow = () => visit.evaluate((node) => node.scrollWidth - node.clientWidth);
    const folded = (await note.boundingBox())!;
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await note.getByRole('button', { name: '메모 펼치기' }).click();
    expect((await note.boundingBox())!.height).toBeGreaterThan(folded.height);
    await expect.poll(overflow).toBeLessThanOrEqual(1);
    await note.getByRole('button', { name: '메모 접기' }).click();
  });

  for (const width of [390, 1440]) {
    test(`컴팩트 팝업·날씨 — 일출·일몰은 장소마다, 공휴일 이름은 n일차 옆에 적는다 (${width}px)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const [first, second] = [TRIP_VIEW.days[0]!, TRIP_VIEW.days[1]!];
      const far = { ...POI, poi_id: second.pois[0]!.poi_id, title: '목포자연사박물관' };
      await mockRoutes(page);
      await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
        ...TRIP_VIEW,
        days: [
          {
            ...first,
            holidays: [{ date: DATE, name: '대체공휴일(가상의날)', dataset: 'holidays' }],
            pois: [
              POI,
              { ...far, sort_order: '0200', feature: { coord: { lon: 126.42, lat: 34.793 } } },
            ],
          },
          {
            ...second,
            pois: [{ ...POI, poi_id: '44444444-4444-4444-8444-444444444446', feature: {} }],
          },
        ],
      }));
      await page.goto(`/trips/${tripId}`);
      const days = page.getByTestId('trip-day-row');
      const sun = days.first().getByTestId('trip-poi-sun');
      await expect(sun).toHaveCount(2);
      for (const line of await sun.all())
        await expect(line).toHaveText(/^일출 05:\d\d일몰 19:\d\d$/);
      // 장소마다 제 좌표로 계산한다.
      expect(await sun.first().textContent()).not.toBe(await sun.last().textContent());
      // 좌표가 없는 장소에는 적지 않는다.
      await expect(days.last().getByTestId('trip-poi-list')).toBeVisible();
      await expect(days.last().getByTestId('trip-poi-sun')).toHaveCount(0);
      await expect(days.first().getByTestId('trip-day-holiday')).toHaveText(
        '· 대체공휴일(가상의날)',
      );
      // 긴 이름도 줄을 바꿔 모두 보인다.
      const clipped = await days
        .first()
        .getByTestId('trip-day-holiday')
        .evaluate(({ parentElement: box }) => box!.scrollWidth - box!.clientWidth);
      expect(clipped).toBeLessThanOrEqual(0);
      await expect(days.first().getByRole('tab')).toHaveAccessibleName(
        /1일차 대체공휴일\(가상의날\)$/,
      );
      await expect(days.last().getByTestId('trip-day-holiday')).toHaveCount(0);
      // 일자 날씨 단추는 두지 않는다. 날씨는 장소마다 있다.
      await expect(page.getByRole('button', { name: /날씨·일출일몰/ })).toHaveCount(0);
      // 글자를 눌러도 장소가 열리거나 줄이 넘치지 않는다.
      const list = days.first().getByTestId('trip-poi-list');
      expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('컴팩트 팝업·날씨 — 공유 일정의 예보는 핵심만, 출처는 아이콘 팝업(그룹 갱신 시각·오래된 정보)', async ({
    page,
  }) => {
    await mockRoutes(page);
    await json(page, /.*\/trips\/[0-9a-f-]{36}\/shared\/[^/]+$/, () => ({
      visibility: 'view_only',
      trip: TRIP_VIEW.trip,
      days: TRIP_VIEW.days,
      broken_feature_count: 0,
    }));
    await page.goto(`/shared/${tripId}/share-token`);
    const day = page.getByRole('region', { name: '장소 날씨' });
    const group = day.getByTestId('trip-weather-group');
    await expect(group).toContainText('흐림');
    // 출처·부가 지표는 본문에 없다.
    await expect(day).not.toContainText('OpenWeatherMap');
    await expect(day.getByText('습도 78%')).toBeHidden();
    // 360px 목록에서 핵심 지표는 두 줄까지다(24px 줄 — 출처 아이콘·+N 버튼 높이).
    expect((await group.boundingBox())!.height).toBeLessThanOrEqual(54);

    await group.getByRole('button', { name: /나머지 지표 3개 더 보기/ }).click();
    await expect(day.getByText('습도 78%')).toBeVisible();

    // 키보드로 출처 팝업을 연다 — 누를 것이 없어 팝업 자체가 초점을 받는다.
    const info = group.getByTestId('trip-weather-source-trigger');
    await expect(info).toHaveAttribute('data-stale', 'true');
    await info.focus();
    await page.keyboard.press('Enter');
    const popover = page.getByTestId('trip-weather-source-popover');
    await expect(popover).toBeVisible();
    await expect(popover).toBeFocused();
    await expect(popover.getByTestId('trip-weather-source-providers')).toHaveText(
      /기상청.*OpenWeatherMap|OpenWeatherMap.*기상청/,
    );
    // 그룹 값들의 발표 시각(카드 최신 시각 11:00이 아니다).
    await expect(popover.getByTestId('trip-weather-source-updated')).toHaveText('7.1 05:00');
    await expect(popover.getByTestId('trip-weather-source-stale')).toContainText(
      '오래된 정보 포함',
    );
    const box = (await popover.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(260);
    expect(box.x).toBeGreaterThanOrEqual(15);
    await page.keyboard.press('Escape');
    await expect(info).toBeFocused();
  });

  test('컴팩트 팝업·날씨 — 장소 정보는 접지 않고 보이고, 길찾기만 눌러서 펼친다', async ({
    page,
  }) => {
    await mockRoutes(page);
    await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
      ...TRIP_VIEW,
      days: TRIP_VIEW.days.map((day) => ({
        ...day,
        pois: day.pois.map((poi) => ({ ...poi, user_note: '입구에서 만나기' })),
      })),
    }));
    await json(page, /.*\/pois\/[0-9a-f-]{36}\/weather$/, () => featureWeather('feat-bella'));
    await page.goto(`/trips/${tripId}`);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    await expect(panel).toBeVisible();
    await expect(panel.getByTestId('place-info-memo')).toContainText('입구에서 만나기');
    // 담긴 장소의 단추는 일정 목록에서 그 줄을 보여 준다(2026-12-24).
    await expect(panel.getByTestId('place-show-in-plan')).toHaveText(/일정에서 보기$/);
    const maps = panel.getByTestId('place-info-maps-toggle');
    for (const target of [maps, panel.getByTestId('weather-badge')]) {
      const size = (await target.boundingBox())!;
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
    await expect(maps).toHaveAttribute('aria-expanded', 'false');
    await maps.click();
    await expect(maps).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByTestId('place-info-maps')).toBeVisible();
    // 키보드 포커스 표시(focus-visible outline).
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(maps).toBeFocused();
    expect(await maps.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  });

  test('장소를 여닫고 날씨 버튼을 눌러도 상세 예보는 한 번만 읽고 특보는 남는다', async ({
    page,
  }) => {
    await mockRoutes(page);
    await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
      ...TRIP_VIEW,
      weather_detail_available: true,
    }));
    const requests: string[] = [];
    const alert = {
      metric_key: 'ALERT',
      forecast_style: 'advisory',
      provider: 'python-kma-api',
      value_text: '건조주의보',
    };
    const hourly = Array.from({ length: 24 }, (_, hour) => ({
      metric_key: 'TMP',
      forecast_style: 'short',
      provider: 'python-kma-api',
      valid_at: new Date(Math.ceil(Date.now() / 3_600_000 + hour) * 3_600_000).toISOString(),
      value_number: 6,
      unit: 'deg_c',
    }));
    await json(page, /.*\/pois\/[0-9a-f-]{36}\/weather(\/detail)?$/, (url) => {
      if (url.pathname.endsWith('/detail')) requests.push(url.pathname);
      const card = featureWeather('feat-bella');
      return { ...card, metrics: [...card.metrics, ...hourly, alert] };
    });
    await page.goto(`/trips/${tripId}`);
    const row = page.getByRole('button', { name: /벨라스테이춘천/ }).first();
    const panel = page.getByTestId('place-info-panel');
    for (let round = 0; round < 2; round += 1) {
      await row.click();
      await expect(panel.getByTestId('place-info-alert')).toContainText('건조주의보');
      // 읽는 이름에 보이는 기온이 그대로 든다.
      await expect(panel.getByTestId('weather-badge')).toHaveAccessibleName(
        /^현재 \S+ -?\d+° (최고 -?\d+° 최저 -?\d+° )?기상 특보 1건 — 날씨 예보 보기$/,
      );
      await panel.getByTestId('weather-badge').click();
      const weather = panel.getByRole('region', { name: '날씨·예보' });
      await expect(weather).toBeFocused();
      await expect(weather.getByTestId('weather-alerts')).toBeInViewport();
      // 시간별 줄은 초점을 받아 화살표로 넘긴다.
      const strip = weather.getByRole('region', { name: '시간별 예보' });
      await strip.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
      await expect.poll(() => requests.length).toBe(1);
      await expect(page.getByTestId('weather-forecast-popup')).toHaveCount(0);
      await expect(weather.getByRole('button', { name: '날씨 닫기' })).toHaveCount(0);
      await page.goBack();
      await expect(panel.getByTestId('weather-badge')).toBeFocused();
      await expect(panel.getByTestId('place-info-title')).toBeInViewport({ ratio: 1 });
      await panel.getByTestId('place-info-close').click();
      await expect(panel).toHaveCount(0);
    }
    expect(requests).toHaveLength(1);
  });

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
  ]) {
    test(`사진만 가로로 넘기고 이용 안내와 보강 정보 아이콘은 고정한다 (${viewport.width})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await mockRoutes(page);
      await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, (url) => {
        const card = detailCard(featureIdOf(url));
        const image = card.introduction.images[0]!;
        return {
          ...card,
          introduction: {
            ...card.introduction,
            images: [image, { ...image, url: image.url.replace('1.png', '2.png') }],
          },
        };
      });
      await json(page, /.*\/ai-info$/, () => ({
        status: 'ready',
        refreshing: false,
        refreshable: [],
        data: {
          category: 'general',
          checked_at: '2026-12-27T00:00:00Z',
          confidence: 4,
          visit: { parking: '건물 뒤 공영주차장', source_ids: ['s'] },
          sources: [{ id: 's', title: '시설 안내', url: 'https://example.org/guide' }],
        },
      }));
      await page.goto(`/trips/${tripId}`);
      await page
        .getByRole('button', { name: /벨라스테이춘천/ })
        .first()
        .click();
      const body = page.getByTestId('place-info-scroll');
      const gallery = body.getByTestId('place-info-introduction-gallery');
      await expect(gallery).toBeAttached();
      const guide = body.getByRole('region', { name: '이용 안내' });
      await expect(guide.getByText('건물 뒤 공영주차장')).toBeAttached();
      await expect(body.getByText(/AI 추가 정보|AI 신뢰도/)).toHaveCount(0);
      const info = body.getByRole('button', { name: 'AI 보강 정보' });
      await info.click();
      const popup = page.getByRole('dialog', { name: 'AI 보강 정보' });
      await expect(popup.getByText('AI 신뢰도 4/5')).toBeVisible();
      await expect(popup.getByText('26.12.27 확인')).toBeVisible();
      await popup.getByRole('button', { name: '출처 보기' }).click();
      await expect(popup.getByRole('link', { name: /시설 안내/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(popup).toHaveCount(0);
      await expect(info).toBeVisible();
      await gallery.evaluate((el) => (el.scrollLeft = el.scrollWidth));
      await expect.poll(() => gallery.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
      expect(
        await body.evaluate((el) => {
          el.scrollLeft = el.scrollWidth;
          return Math.max(el.scrollLeft, el.scrollWidth - el.clientWidth);
        }),
      ).toBeLessThanOrEqual(1);
    });
    // 상세 안의 sr-only 글자가 스크롤 상자를 벗어나 화면 틀을 넘치게 하면, 버튼을 누를 때 화면 전체가 위로 밀린다.
    test(`긴 장소 정보가 상세 밖의 화면 틀을 넘치게 하지 않는다 (${viewport.width})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await mockRoutes(page);
      await page.goto(`/trips/${tripId}`);
      await page
        .getByRole('button', { name: /벨라스테이춘천/ })
        .first()
        .click();
      const panel = page.getByTestId('place-info-panel');
      await expect(panel.getByTestId('weather-empty')).toBeAttached();
      await panel.getByTestId('place-info-introduction-image').scrollIntoViewIfNeeded();
      const outside = await page.getByTestId('place-info-scroll').evaluate((el) => {
        const overflowing: string[] = [];
        for (let node = el.parentElement; node; node = node.parentElement) {
          const hidden = node.scrollHeight - node.clientHeight;
          if (hidden > 1 || node.scrollTop > 0) {
            overflowing.push(`${node.tagName} ${node.className} +${hidden} @${node.scrollTop}`);
          }
        }
        return { inner: el.scrollHeight - el.clientHeight, overflowing };
      });
      // 전제: 상세 내용이 실제로 상세보다 길다.
      expect(outside.inner).toBeGreaterThan(100);
      expect(outside.overflowing).toEqual([]);
    });
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1024, height: 768 },
  ]) {
    test(`글자를 200%로 키워도 상세의 이름과 노선, 날씨가 가려지지 않는다 (${viewport.width})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await mockRoutes(page);
      const name = '동대문역사문화공원역';
      const key = '서울교통공사|2호선|205|동대문역사문화공원';
      await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, (url) => ({
        ...detailCard(featureIdOf(url)),
        name,
        category_label: '지하철역',
        station_timetable_available: true,
        transport_ref: {
          kind: 'rail_station',
          anchor_identity_key: key,
          lines: [
            {
              identity_key: key,
              source: 'kric_public_file',
              operator_name: '서울교통공사',
              line_name: '2호선',
              timetable_supported: true,
            },
          ],
        },
      }));
      await page.route(/.*\/transport\/rail-stations\/.*/, (route) =>
        route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'x', message: 'x', details: {} } }),
        }),
      );
      await json(page, /.*\/pois\/[0-9a-f-]{36}\/weather$/, () => featureWeather('feat-bella'));
      await page.goto(`/trips/${tripId}`);
      await page
        .getByRole('button', { name: /벨라스테이춘천/ })
        .first()
        .click();
      const panel = page.getByTestId('place-info-panel');
      const title = panel.getByTestId('place-info-title');
      const parts = [
        title,
        panel.getByTestId('station-line-mark'),
        panel.getByTestId('weather-badge'),
        panel.getByTestId('place-info-close'),
      ];
      for (const part of parts) await expect(part).toBeVisible();
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const frame = (await panel.boundingBox())!;
      const boxes = [];
      for (const part of parts) {
        const hidden = await part.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(hidden).toBeLessThanOrEqual(1);
        const box = (await part.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(frame.x);
        expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
        boxes.push(box);
      }
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1)) {
          const apart =
            a.x + a.width <= b.x + 1 ||
            b.x + b.width <= a.x + 1 ||
            a.y + a.height <= b.y + 1 ||
            b.y + b.height <= a.y + 1;
          expect(apart).toBe(true);
        }
    });
  }

  test('휴대전화에서 글자를 200%로 키워도 위쪽 여행 제목을 읽을 수 있다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    const title = page.getByTestId('trip-top-panel').getByRole('heading', { level: 1 });
    await expect(title).toHaveText('춘천 1박 2일');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    // 제목이 잘리지 않고, 제목 자리는 다섯 글자 너비보다 넓다(제목 요소의 너비는 글자 길이만큼이라 자리를 잰다).
    const { room, hidden } = await title.evaluate((el) => ({
      room: el.parentElement!.clientWidth / parseFloat(getComputedStyle(el).fontSize),
      hidden: el.scrollWidth - el.clientWidth,
    }));
    expect(room).toBeGreaterThanOrEqual(5);
    expect(hidden).toBeLessThanOrEqual(0);
    // 아이콘이 버튼 가운데에 있다.
    const button = page.getByTestId('trip-actions-menu');
    const [outer, icon] = [
      (await button.boundingBox())!,
      (await button.locator('svg').boundingBox())!,
    ];
    expect(outer.width).toBe(48);
    expect(Math.abs(icon.x + icon.width / 2 - (outer.x + outer.width / 2))).toBeLessThan(1);
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1024, height: 768 },
  ]) {
    test(`글자를 200%로 키워도 일자의 날짜와 버튼이 겹치지 않는다 (${viewport.width})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await mockRoutes(page);
      await page.goto(`/trips/${tripId}`);
      const row = page.getByTestId('trip-day-row').first();
      const controls = row.getByTestId('trip-day-controls');
      await expect(controls).toBeVisible();
      // 버튼의 상자가 아니라 글자가 차지한 자리를 잰다. 겹칠 때는 글자가 줄어든 상자 밖으로 넘친다.
      const gap = async () => {
        const text = await row
          .getByRole('tab')
          .first()
          .evaluate((el) => {
            const rects = [...el.querySelectorAll('span')].map((s) => s.getBoundingClientRect());
            return {
              right: Math.max(...rects.map((r) => r.right)),
              bottom: Math.max(...rects.map((r) => r.bottom)),
            };
          });
        const button = (await controls.boundingBox())!;
        return {
          right: text.right,
          beside: button.x - text.right,
          below: button.y - text.bottom,
        };
      };
      // 100%에서는 한 줄이다.
      const before = await gap();
      expect(before.beside).toBeGreaterThanOrEqual(-1);
      expect(before.below).toBeLessThan(0);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const after = await gap();
      expect(Math.max(after.beside, after.below)).toBeGreaterThanOrEqual(-1);
      // 'n일차'와 메뉴 버튼이 일자 칸 밖으로 나가지 않는다.
      const frame = (await row.boundingBox())!;
      const right = frame.x + frame.width + 1;
      expect(after.right).toBeLessThanOrEqual(right);
      const box = (await controls.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(right);
    });
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1024, height: 768 },
  ]) {
    test(`글자를 200%로 키워도 일정의 장소 번호와 이름, 날씨, 버튼이 겹치지 않는다 (${viewport.width})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await mockRoutes(page);
      await json(page, /.*\/pois\/[0-9a-f-]{36}\/weather$/, () => featureWeather('feat-bella'));
      await page.clock.setSystemTime(new Date(`${DATE}T00:00:00+09:00`).getTime() - 6 * 3600e3);
      await page.goto(`/trips/${tripId}`);
      const row = page.getByTestId('trip-poi-list').first().getByRole('listitem').first();
      const name = row.locator('button[aria-current]');
      const parts = [
        name.locator('[aria-hidden="true"]').first(),
        name.getByText('벨라스테이춘천'),
        row.getByTestId('day-weather'),
        row.getByTestId('trip-poi-menu'),
        row.getByText(/^일출 /),
        row.getByText(/^일몰 /),
      ];
      for (const part of parts) await expect(part).toBeVisible();
      const layout = async () => {
        const frame = (await row.boundingBox())!;
        const boxes = [];
        for (const part of parts) boxes.push((await part.boundingBox())!);
        for (const [i, a] of boxes.entries()) {
          expect(a.width).toBeGreaterThan(10);
          expect(a.x + a.width).toBeLessThanOrEqual(frame.x + frame.width);
          for (const b of boxes.slice(i + 1))
            expect(
              a.x + a.width <= b.x + 1 ||
                b.x + b.width <= a.x + 1 ||
                a.y + a.height <= b.y + 1 ||
                b.y + b.height <= a.y + 1,
            ).toBe(true);
        }
        return { nameBottom: boxes[1]!.y + boxes[1]!.height, weatherTop: boxes[2]!.y };
      };
      // 100%에서는 한 줄이다.
      const before = await layout();
      expect(before.weatherTop).toBeLessThan(before.nameBottom);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const after = await layout();
      expect(after.weatherTop).toBeGreaterThanOrEqual(after.nameBottom - 1);
    });
  }

  test('PC에서도 글자를 200%로 키우면 내보내기가 내려가 여행 제목이 보인다', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    const title = page.getByTestId('trip-top-panel').getByRole('heading', { level: 1 });
    const button = page.getByTestId('trip-export-open');
    const top = async () => (await button.boundingBox())!.y - (await title.boundingBox())!.y;
    // 100%에서는 한 줄이다.
    expect(await top()).toBeLessThan(10);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const room = await title.evaluate(
      (el) => el.clientWidth / parseFloat(getComputedStyle(el).fontSize),
    );
    expect(room).toBeGreaterThanOrEqual(3);
    expect(await top()).toBeGreaterThan(40);
  });
});

test.describe('컴팩트 팝업·날씨 — 지도 팝업', () => {
  test('컴팩트 팝업·날씨 — 브라우저가 화면을 강제로 어둡게 해도 마커 숫자와 이름이 읽힌다', async ({
    page,
  }) => {
    canvasOnly();
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setAutoDarkModeOverride', { enabled: true });
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    const marker = page.locator('.maplibregl-marker.trip-map-marker').first();
    await expect(marker).toBeVisible();
    // 계산된 색은 강제 전환 전 값이라 그린 화면의 점을 읽는다. 어두운 글자·흰 테두리가 함께 있어야 한다.
    for (const part of [
      marker.getByTestId('trip-stop-number'),
      marker.getByText('벨라스테이춘천', { exact: true }),
    ]) {
      const png = (await part.screenshot()).toString('base64');
      const [darkest, lightest] = await page.evaluate(async (source) => {
        const image = new Image();
        image.src = `data:image/png;base64,${source}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        const light = Array.from({ length: data.length / 4 }, (_, i) =>
          Math.round((data[i * 4]! + data[i * 4 + 1]! + data[i * 4 + 2]!) / 3),
        );
        return [Math.min(...light), Math.max(...light)];
      }, png);
      expect(darkest).toBeLessThan(80);
      expect(lightest).toBeGreaterThan(220);
    }
  });

  test('컴팩트 팝업·날씨 — 휴대전화에서 장소 상세를 열어도 그 위의 지도가 비지 않는다', async ({
    page,
  }) => {
    canvasOnly();
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRoutes(page);
    // 지도와 흰 바탕을 가르도록 타일을 초록 한 색으로 준다.
    await page.route(/api\.vworld\.kr\/req\/wmts/, (route) =>
      route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOwWRAFAAJSATfQrk7zAAAAAElFTkSuQmCC',
          'base64',
        ),
      }),
    );
    await page.goto(`/trips/${tripId}`);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    await expect(panel.getByTestId('weather-empty')).toBeAttached();
    const chips = (await page.getByTestId('map-filter-chips').boundingBox())!;
    const top = Math.ceil(chips.y + chips.height);
    const bottom = Math.floor((await panel.boundingBox())!.y);
    expect(bottom - top).toBeGreaterThan(40);
    // 잘라 찍으면 화면을 다시 그려 빈 곳이 사라지므로 화면 전체를 찍은 뒤 그 띠만 읽는다.
    const mapShare = async () => {
      const png = (await page.screenshot({ scale: 'css' })).toString('base64');
      return page.evaluate(
        async ([source, y, height]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${source}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          const { data } = context.getImageData(0, y, canvas.width, height);
          let green = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 1]! - data[i]! > 60) green += 1;
          }
          return green / (data.length / 4);
        },
        [png, top, bottom - top] as const,
      );
    };
    // 마커와 버튼이 조금 가린다.
    await expect.poll(mapShare).toBeGreaterThan(0.6);
  });

  test('컴팩트 팝업·날씨 — 탐색 지도 팝업은 작은 상세 미리보기, 상세보기는 전체 상세 시트를 연다', async ({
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
    await expect(popup.getByRole('img', { name: /^현재 기온 6°C, 비/ })).toBeVisible();
    await expect(popup.getByTestId('feature-popup-thumbnail')).toHaveCSS('object-fit', 'contain');
    await expect(popup.getByTestId('feature-popup-attribution')).toHaveCount(0);
    await expect(popup.getByTestId('feature-popup-summary')).toHaveCSS('-webkit-line-clamp', '2');
    await popup.getByTestId('feature-popup-summary').click();
    const info = page.getByTestId('feature-popup-info-dialog');
    const caption = info.getByTestId('feature-popup-attribution');
    // 좁은 팝업은 기관명 자체가 출처 누리집 링크다(ADR-085 — 원본 파일 링크가 아니다).
    await expect(caption).toContainText('출처: 한국관광공사');
    await expect(caption).toContainText('공공누리 제1유형: 출처표시');
    await expect(info.getByTestId('feature-popup-image-source-site')).toHaveAttribute(
      'href',
      'https://korean.visitkorea.or.kr/',
    );
    // 공공누리 유형 링크는 사진마다, 잘리지 않는다(말줄임·넘침 없음).
    await expect(info.getByTestId('feature-popup-license')).toHaveAttribute(
      'href',
      'https://www.kogl.or.kr/info/licenseType1.do',
    );
    expect(await caption.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(caption).not.toHaveCSS('text-overflow', 'ellipsis');
    await expect(info.getByTestId('feature-popup-overview')).toHaveText(OVERVIEW);
    await page.getByTestId('feature-popup-info-dialog-close').click();
    await expect(info).toBeHidden();
    const size = await recordPopupSize(page, 'desktop-explore');
    expect(size.width).toBeLessThanOrEqual(272);
    expect(size.height).toBeLessThanOrEqual(352);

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
    await marker.hover();
    await expect(marker).toHaveAccessibleName(MAP_FEATURE.name);
    await expect(marker).toContainText(MAP_FEATURE.name);
    await marker.click();
    const card = page.getByTestId('trip-map-popup-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText(MAP_FEATURE.name);
    await marker.dispatchEvent('mouseenter');
    await expect(marker).toHaveAccessibleName(MAP_FEATURE.name);
    await expect(marker).not.toContainText(MAP_FEATURE.name);
    await expect(card).toHaveAttribute('data-loaded', 'true');
    await expect(card.getByTestId('feature-popup-address')).toContainText('강원 춘천시 중앙로 12');
    await expect(card.getByRole('img', { name: /^현재 기온 6°C/ })).toBeVisible();
    const add = card.getByRole('button', { name: '일정에 추가' });
    await expect(add).toHaveAccessibleName('일정에 추가');
    const detail = card.getByTestId('trip-map-detail-open');
    await expect(detail).toBeVisible();
    // 지도 이동 중 두 버튼의 위치를 같은 프레임에서 읽는다.
    const boxes = await add.evaluate(
      (button, other) => {
        const a = button.getBoundingClientRect();
        const b = other.getBoundingClientRect();
        return { dy: Math.abs(a.y - b.y), addWidth: a.width, detailWidth: b.width };
      },
      await detail.elementHandle(),
    );
    expect(boxes.dy).toBeLessThan(2);
    expect(boxes.addWidth).toBe(48);
    expect(boxes.detailWidth).toBeGreaterThanOrEqual(44);
    await expect(detail).toHaveText('상세보기');
    const size = await recordPopupSize(page, 'desktop-trip');
    expect(size.width).toBeLessThanOrEqual(272);
    expect(size.height).toBeLessThanOrEqual(352);
    await card.getByTestId('trip-map-detail-open').click();
    await expect(page.getByTestId('feature-detail-modal')).toBeVisible();
  });

  test('컴팩트 팝업·날씨 — 390px 모바일 탭은 팝업이 먼저, 상세보기 → 시트, 바깥 탭은 닫기·드래그는 유지', async ({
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
    // ADR-056 개정(2026-11-30): 모바일도 시트 직행이 아니라 작은 팝업이 먼저.
    const popup = page.getByTestId('feature-map-popup');
    await expect(popup).toBeVisible();
    await expect(page.getByTestId('feature-detail-modal')).toHaveCount(0);
    await expect(popup.getByTestId('feature-popup-address')).toBeVisible();
    await popup.getByTestId('feature-popup-info').click();
    const info = page.getByTestId('feature-popup-info-dialog');
    const license = info.getByTestId('feature-popup-license');
    await expect(license).toHaveText(/공공누리 제1유형: 출처표시/);
    const box = (await popup.boundingBox())!;
    const licenseBox = (await license.boundingBox())!;
    expect(licenseBox.x + licenseBox.width).toBeLessThanOrEqual(390);
    await page.getByTestId('feature-popup-info-dialog-close').click();
    await expect(info).toBeHidden();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const size = await recordPopupSize(page, 'mobile-explore');
    expect(size.width).toBeLessThanOrEqual(272);
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(
      390,
    );

    // 상세보기 → 시트, 시트가 열리면 팝업은 내려간다.
    await popup.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toBeVisible();
    await expect(popup).toHaveCount(0);
    // 시트를 닫으면 열기 직전의 팝업으로 돌아온다(2027-01-01).
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(popup).toBeVisible();

    // 바깥(지도 빈 곳) 탭 → 닫힘.
    const mapBox = (await page.getByTestId('feature-map').boundingBox())!;
    await page.mouse.click(mapBox.x + 40, mapBox.y + mapBox.height - 140);
    await expect(popup).toHaveCount(0);

    // 다시 탭 → 팝업, 지도를 끌어도 같은 미리보기 유지.
    await marker.click();
    await expect(popup).toBeVisible();
    await page.mouse.move(mapBox.x + 200, mapBox.y + mapBox.height - 200);
    await page.mouse.down();
    await page.mouse.move(mapBox.x + 120, mapBox.y + mapBox.height - 260, { steps: 8 });
    await page.mouse.up();
    await expect(popup).toBeVisible();
    await marker.getByTestId('circle-place-marker-dot').click();
    await expect(popup).toBeVisible();
    await expect(sheet).toHaveCount(0);
  });

  test('컴팩트 팝업·날씨 — 390px 모바일 여행 지도도 탭하면 팝업이 먼저, 상세보기로 시트', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockRoutes(page);
    await page.goto(`/trips/${tripId}`);
    canvasOnly();
    // 모바일 첫 화면은 펼친 일정 목록이라(2026-12-12) 지도를 보려면 시트를 닫는다.
    await closeMobileTripPanel(page);
    const marker = page.locator('.maplibregl-marker.trip-map-feature-marker').first();
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.hover();
    await expect(marker).toHaveAccessibleName(MAP_FEATURE.name);
    await expect(marker).not.toContainText(MAP_FEATURE.name);
    await marker.click();
    const card = page.getByTestId('trip-map-popup-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText(MAP_FEATURE.name);
    await marker.dispatchEvent('mouseenter');
    await expect(marker).toHaveAccessibleName(MAP_FEATURE.name);
    await expect(marker).not.toContainText(MAP_FEATURE.name);
    await expect(page.getByTestId('feature-detail-modal')).toHaveCount(0);
    await recordPopupSize(page, 'mobile-trip');
    await card.getByTestId('trip-map-detail-open').click();
    await expect(page.getByTestId('feature-detail-modal')).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('feature-detail-modal')).toHaveCount(0);
    // 열기 직전의 팝업으로 돌아온다(2027-01-01).
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
  });
});

/** 방문 기록에 남은 창이 없는지까지 본다. 앞 화면은 여행 목록이다. */
async function enterTrip(page: Page) {
  await json(page, /.*\/trips(\?.*)?$/, () => []);
  await page.goto('/trips');
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByRole('button', { name: /벨라스테이춘천/ }).first()).toBeVisible();
}

/**
 * 방문 기록에 열린 창 수만큼만 남을 때까지 기다린다. 공용 back-dismiss는 닫힌 창의 방문 기록을 조금 뒤에 지운다.
 * `goBack()`은 지금 자리를 읽고 옮기는 일을 나눠 하므로, 그 사이에 기록이 지워지면 제자리에 남거나 더 뒤로 간다.
 */
async function settled(page: Page, open: number) {
  await expect
    .poll(() =>
      page.evaluate(
        () => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0,
      ),
    )
    .toBe(open);
}

/** 창을 닫은 뒤의 뒤로 가기. 남은 창이 `open`개가 된 뒤에 부른다. */
async function backAfterClose(page: Page, open: number) {
  await settled(page, open);
  await page.goBack();
}

test.describe('컴팩트 팝업·날씨 — 뒤로 가기', () => {
  const detailCardWithPhone = { ...detailCard('feat-bella'), name: '벨라스테이춘천' };
  test.beforeEach(async ({ page }) => {
    await mockRoutes(page);
    // 다른 날의 같은 장소가 마커를 덮지 않게 하루만 둔다.
    await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
      ...TRIP_VIEW,
      days: TRIP_VIEW.days.slice(0, 1),
    }));
    await json(page, /.*\/pois\/[0-9a-f-]{36}\/place-details$/, () => ({
      poi_id: poiId,
      status: 'ready',
      opening_hours: [],
      closed_days: null,
      phone: '033-123-4567',
      website: null,
      sources: { phone: 'tourapi' },
      fetched_at: `${DATE}T05:00:00+09:00`,
      refresh_available_at: null,
    }));
    await json(page, /.*\/features\/feat-bella\/detail-card(\?.*)?$/, () => detailCardWithPhone);
    await json(page, /.*\/pois\/[0-9a-f-]{36}\/weather(\/detail)?$/, () =>
      featureWeather('feat-bella'),
    );
  });

  test('컴팩트 팝업·날씨 — 휴대전화의 뒤로 가기는 날씨, 상세, 일정 순서로 하나씩 닫는다', async ({
    page,
  }) => {
    canvasOnly();
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    await closeMobileTripPanel(page);
    await page.locator('.maplibregl-marker.trip-map-marker').first().click();
    const card = page.getByTestId('trip-map-popup-card');
    await expect(card).toBeVisible();
    const map = await renderedMap(page);
    const camera = async () => {
      await waitForCamera(map);
      return map.evaluate((m) => ({ zoom: m.getZoom(), ...m.getCenter() }));
    };
    const before = await camera();
    await card.getByTestId('trip-map-detail-open').click();
    const panel = page.getByTestId('place-info-panel');
    await expect(panel).toHaveAttribute('data-expanded', 'false');
    const peek = (await panel.boundingBox())!;
    await waitForCamera(map);
    // 고른 장소는 상세 위로 보이는 지도에 있다.
    const pin = (await page.locator('.maplibregl-marker.trip-map-marker').first().boundingBox())!;
    expect(pin.y + pin.height).toBeLessThan(peek.y);

    await panel.getByTestId('weather-badge').click();
    await expect(panel).toHaveAttribute('data-expanded', 'true');
    await expect(panel.getByRole('region', { name: '날씨·예보' })).toBeFocused();
    await expect(panel.getByTestId('place-info-weather')).toBeInViewport();

    await page.goBack();
    await expect(panel).toHaveAttribute('data-expanded', 'false');
    await expect(panel.getByTestId('weather-badge')).toBeFocused();
    await expect(panel.getByTestId('place-info-title')).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => Math.abs((await panel.boundingBox())!.height - peek.height))
      .toBeLessThanOrEqual(1);

    await page.goBack();
    // 상세를 연 팝업과 그때 보던 지도로 돌아온다(2027-01-01).
    await expect(panel).toHaveCount(0);
    await expect(card).toBeVisible();
    const after = await camera();
    expect(after.zoom).toBeCloseTo(before.zoom, 3);
    expect(after.lng).toBeCloseTo(before.lng, 4);
    expect(after.lat).toBeCloseTo(before.lat, 4);

    await page.goBack();
    await expect(card).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    await page.goBack();
    await expect(page).toHaveURL(/\/trips$/);
  });

  for (const width of [390, 1440]) {
    test(`컴팩트 팝업·날씨 — 여행의 역에서 옆 역으로 갔다가 돌아온다 (${width}px)`, async ({
      page,
    }) => {
      canvasOnly();
      await page.setViewportSize({ width, height: 844 });
      const line = (id: string) => ({
        identity_key: `서울교통공사|1호선||${id}`,
        source: 'kric_public_file',
        operator_name: '서울교통공사',
        line_name: '1호선',
        timetable_supported: true,
      });
      await json(page, /.*\/features\/[^/]+\/detail-card(\?.*)?$/, (url) => ({
        ...detailCard(featureIdOf(url)),
        name: featureIdOf(url) === 'feat-bella' ? '벨라스테이춘천' : '옆역',
        station_timetable_available: true,
        transport_ref: {
          kind: 'rail_station',
          anchor_identity_key: line(featureIdOf(url)).identity_key,
          lines: [line(featureIdOf(url))],
        },
      }));
      await json(page, /.*\/transport\/rail-stations\/timetable\?.*$/, (url) => ({
        identity_key: url.searchParams.get('identity_key'),
        station_name: '벨라',
        line_name: '1호선',
        service_date: DATE,
        basis: 'calendar',
        status: 'not_collected',
        collection_status: 'not_collected',
        stale: false,
        collected_at: null,
        source_name: 'KRIC',
        next_departures_available: false,
        groups: [],
      }));
      await json(page, /.*\/transport\/rail-stations\/detail\?.*$/, (url) => ({
        identity_key: url.searchParams.get('identity_key'),
        station_name: '벨라',
        status: 'stored',
        stale: false,
        collected_at: `${DATE}T05:00:00+09:00`,
        source_name: 'KRIC',
        routes: [
          {
            route_code: '1',
            route_name: '1호선',
            previous: { status: 'list_end', stops: [] },
            next: {
              status: 'known',
              stops: [
                {
                  station_name: '옆역',
                  identity_key: '서울교통공사|1호선||옆역',
                  place: { feature_id: 'feat-next', coord: MAP_FEATURE.coord },
                },
              ],
            },
          },
        ],
        amenities: [],
      }));
      await enterTrip(page);
      if (width === 390) await closeMobileTripPanel(page);
      const marker = page.locator('.maplibregl-marker.trip-map-marker').first();
      await marker.click();
      await page.getByTestId('trip-map-detail-open').click();
      const panel = page.getByTestId('place-info-panel');
      await panel.getByRole('button', { name: '옆역 상세 보기' }).click();
      await expect(panel.getByRole('heading', { level: 2 })).toHaveText('옆역');
      // 여행에 없는 역이라 저장 표시가 없다.
      await expect(panel.getByText('저장', { exact: true })).toHaveCount(0);
      await page.goBack();
      await expect(panel.getByTestId('place-info-title')).toHaveText('벨라스테이춘천');
      await expect(marker).toBeInViewport({ ratio: 1 });
      await page.goBack();
      await expect(panel).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    });
  }

  test('컴팩트 팝업·날씨 — 휴대전화 상세는 요약에서 전체로 펴지고 되돌아온다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    await expect(panel).toHaveAttribute('data-expanded', 'false');
    // 손잡이는 얇게 보이지만 누르는 자리는 44px이다.
    const handle = panel.locator('[data-slot="detail-sheet-handle"]');
    const box = (await handle.boundingBox())!;
    // 닫기와 날씨 단추는 위 끝까지 자기 자리다.
    for (const id of ['place-info-close', 'weather-badge']) {
      const button = panel.getByTestId(id);
      await expect(button).toBeVisible();
      expect(
        await button.evaluate((el) => {
          const { left, width, top } = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(left + width / 2, top + 1));
        }),
      ).toBe(true);
    }
    await page.mouse.click(box.x + box.width / 2, box.y + 40);
    await expect(panel).toHaveAttribute('data-expanded', 'true');
    // 전체 높이의 닫기 단추는 상세를 바로 닫고 방문 기록을 남기지 않는다.
    await panel.getByTestId('place-info-close').click();
    await expect(panel).toHaveCount(0);
    await backAfterClose(page, 0);
    await expect(page).toHaveURL(/\/trips$/);
  });

  for (const [name, leave] of [
    ['닫기 단추', (page: Page) => page.getByTestId('place-info-close').click()],
    ['Escape', (page: Page) => page.keyboard.press('Escape')],
    ['뒤로 가기', (page: Page) => page.goBack()],
  ] as const) {
    test(`날씨 위치에서는 요약으로 먼저 돌아간다 (${name})`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 700 });
      await enterTrip(page);
      const panel = page.getByTestId('place-info-panel');
      await page
        .getByRole('button', { name: /벨라스테이춘천/ })
        .first()
        .click();
      await expect(panel).toHaveAttribute('data-docked', 'true');
      await panel.getByTestId('weather-badge').click();
      await expect(panel.getByRole('region', { name: '날씨·예보' })).toBeFocused();
      // 날씨로 옮겨 간 뒤에 닫는다.
      const scroll = panel.getByTestId('place-info-scroll');
      await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await leave(page);
      await expect(panel.getByTestId('weather-badge')).toBeFocused();
      await expect(panel.getByTestId('place-info-title')).toBeInViewport({ ratio: 1 });
      await leave(page);
      await expect(panel).toHaveCount(0);
      await backAfterClose(page, 0);
      await expect(page).toHaveURL(/\/trips$/);
    });
  }

  for (const [name, leave] of [
    ['닫기 단추', (page: Page) => page.getByTestId('place-info-close').click()],
    ['Escape', (page: Page) => page.keyboard.press('Escape')],
    ['뒤로 가기', (page: Page) => page.goBack()],
  ] as const) {
    test(`내용이 짧아 옮겨 간 것이 없으면 날씨를 눌러도 한 번에 닫힌다 (${name})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 1080 });
      await json(page, /.*\/features\/feat-bella\/detail-card(\?.*)?$/, () => ({
        ...detailCardWithPhone,
        introduction: null,
        visit_guide: null,
      }));
      await enterTrip(page);
      const panel = page.getByTestId('place-info-panel');
      await page
        .getByRole('button', { name: /벨라스테이춘천/ })
        .first()
        .click();
      await panel.getByTestId('weather-badge').click();
      await expect(panel.getByRole('region', { name: '날씨·예보' })).toBeFocused();
      await expect(panel.getByTestId('place-info-weather')).toBeInViewport();
      // 이 시험의 전제 — 넘치는 내용이 없다.
      const over = await panel
        .getByTestId('place-info-scroll')
        .evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(over).toBeLessThanOrEqual(1);
      await leave(page);
      await expect(panel).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
      await backAfterClose(page, 0);
      await expect(page).toHaveURL(/\/trips$/);
    });
  }

  test('휴대전화에서 누른 날씨는 PC 폭으로 넓혀도 옮겨 간 것이 없으면 Escape 한 번에 닫힌다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await json(page, /.*\/features\/feat-bella\/detail-card(\?.*)?$/, () => ({
      ...detailCardWithPhone,
      introduction: null,
      visit_guide: null,
    }));
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    await panel.getByTestId('weather-badge').click();
    await expect(panel).toHaveAttribute('data-expanded', 'true');
    await page.setViewportSize({ width: 1440, height: 1080 });
    await expect(panel).toHaveAttribute('data-docked', 'true');
    const scroll = panel.getByTestId('place-info-scroll');
    await expect
      .poll(() => scroll.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test('손으로 한 번에 맨 위까지 올리면 날씨 위치가 끝나 닫기 단추가 바로 닫는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    const scroll = panel.getByTestId('place-info-scroll');
    await panel.getByTestId('weather-badge').click();
    await expect(panel.getByTestId('place-info-weather')).toBeInViewport();
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    // scroll 이벤트가 한 번만 나는 이동(Home 키, 큰 휠).
    await scroll.evaluate((el) => {
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
      el.scrollTo({ top: 0, behavior: 'instant' });
    });
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBe(0);
    await panel.getByTestId('place-info-close').click();
    await expect(panel).toHaveCount(0);
  });

  test('손으로 옮긴 뒤 날씨를 다시 누르면 그 뒤에 밀려나도 날씨를 보인다', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 700 });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    const scroll = panel.getByTestId('place-info-scroll');
    const badge = panel.getByTestId('weather-badge');
    await badge.click();
    await expect(panel.getByTestId('place-info-weather')).toBeInViewport();
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(40);
    await scroll.hover();
    const before = await scroll.evaluate((el) => el.scrollTop);
    await page.mouse.wheel(0, -40);
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeLessThan(before);
    await badge.click();
    // 날씨가 이름 바로 아래이거나, 더 내려갈 곳이 없다.
    const atWeather = () =>
      scroll.evaluate((el) => {
        const section = el.querySelector('[aria-label="날씨·예보"]')!;
        const gap = section.getBoundingClientRect().top - el.getBoundingClientRect().top;
        return Math.abs(gap) <= 1 || el.scrollHeight - el.clientHeight - el.scrollTop <= 1;
      });
    await expect.poll(atWeather).toBe(true);
    await scroll.evaluate((el) => {
      el.style.overflowAnchor = 'none';
      const late = document.createElement('div');
      late.style.height = '300px';
      el.firstElementChild!.prepend(late);
    });
    await expect.poll(atWeather).toBe(true);
  });

  test('내용이 오기 전에 휠과 키를 써도 늦게 온 내용이 날씨를 밀어내지 않는다', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 700 });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/.*\/features\/feat-bella\/detail-card(\?.*)?$/, async (route) => {
      await held;
      await route.fallback();
    });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    const scroll = panel.getByTestId('place-info-scroll');
    await panel.getByTestId('weather-badge').click();
    const forecast = panel.getByTestId('place-info-weather');
    await expect(forecast).toBeInViewport();
    expect(await scroll.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await scroll.hover();
    await page.mouse.wheel(0, 200);
    await page.keyboard.press('ArrowDown');
    release();
    await expect(panel.getByTestId('place-info-introduction-image')).toBeAttached();
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(forecast).toBeInViewport();
    // 직접 올린 뒤에는 그 자리를 둔다.
    await page.mouse.wheel(0, -2000);
    await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('전화를 눌러도 장소 상세는 열려 있다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const panel = page.getByTestId('place-info-panel');
    const phone = panel.locator('a[href^="tel:"]').first();
    await expect(phone).toBeVisible();
    // 시험 컴퓨터의 전화 앱은 열지 않는다. 앱의 처리는 그대로 지난다.
    await page.evaluate(() =>
      window.addEventListener('click', (event) => {
        if ((event.target as Element).closest('a[href^="tel:"]')) event.preventDefault();
      }),
    );
    await phone.click();
    await expect(panel).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
  });

  test('쓰던 내용이 있는 창은 어떻게 닫아도 버릴지 먼저 묻는다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    const open = async () => {
      await (await openTripMenu(page)).getByTestId('trip-edit').click();
      const form = page.getByTestId('trip-edit-dialog');
      await expect(form).toBeVisible();
      // 닫히는 중인 메뉴를 다음에 열린 것으로 보지 않게 한다.
      await expect(page.getByTestId('trip-actions')).toHaveCount(0);
      return form;
    };
    const ask = page.getByTestId('discard-confirm');
    // 브라우저가 스스로 묻는 창이 뜨면 실패 원인을 알 수 있게 남긴다.
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => {
      dialogs.push(`${dialog.type()}: ${dialog.message()}`);
      void dialog.accept();
    });
    const form = await open();
    const title = form.getByLabel('제목');

    // 바꾼 것이 없으면 묻지 않는다.
    await backAfterClose(page, 1);
    await expect(form).toHaveCount(0);

    await open();
    await title.fill('바꾼 제목');
    for (const leave of [
      () => backAfterClose(page, 1),
      () => page.keyboard.press('Escape'),
      () => form.getByRole('button', { name: '닫기' }).click(),
    ]) {
      await settled(page, 1);
      await leave();
      await expect(ask).toBeVisible();
      await ask.getByRole('button', { name: '계속 쓰기' }).click();
      await expect(ask).toHaveCount(0);
      await expect(title).toHaveValue('바꾼 제목');
    }
    await backAfterClose(page, 1);
    await expect(ask).toBeVisible();
    // 확인 창에서 뒤로 가면 계속 쓴다.
    await backAfterClose(page, 1);
    await expect(ask).toHaveCount(0);
    await expect(title).toHaveValue('바꾼 제목');
    await backAfterClose(page, 1);
    await ask.getByRole('button', { name: '버리기' }).click();
    await expect(form).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    await backAfterClose(page, 0);
    await expect(page).toHaveURL(/\/trips$/);
    expect(dialogs).toEqual([]);
  });

  test('휴대전화에서 일정을 열면 상세가 닫히고 뒤로 가기가 헛돌지 않는다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    const detail = page.getByTestId('place-info-panel');
    await expect(detail).toBeVisible();
    await openMobileTripPanel(page);
    await expect(detail).toHaveCount(0);
    await expect(page.getByTestId('trip-panel-sheet-header')).toBeInViewport({ ratio: 1 });
    // 목록에서 연 상세라 보던 목록으로 돌아온 것이다(2026-12-24). 뒤로 한 번에 나간다.
    await backAfterClose(page, 0);
    await expect(page).toHaveURL(/\/trips$/);
  });

  test('상세를 연 채 휴대전화 폭으로 줄이면 상세만 남는다', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await enterTrip(page);
    await page
      .getByRole('button', { name: /벨라스테이춘천/ })
      .first()
      .click();
    await expect(page.getByTestId('place-info-panel')).toHaveAttribute('data-docked', 'true');
    const canvas = process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS === '1';
    // 고른 곳으로 가는 이동이 끝난 뒤에 줄인다. 이동 중이면 그 이동이 알아서 가운데로 데려간다.
    if (canvas) await waitForCamera(await renderedMap(page));
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
    await expect(page.getByTestId('place-info-panel')).toBeVisible();
    // 고른 장소는 시트 위 지도에 남는다.
    const marker = page.locator('.maplibregl-marker.trip-map-marker').first();
    if (canvas) {
      await expect
        .poll(async () => {
          const at = await marker.boundingBox();
          const sheet = await page.getByTestId('place-info-panel').boundingBox();
          return (
            at != null && sheet != null && at.x > 0 && at.x < 390 && at.y + at.height < sheet.y
          );
        })
        .toBe(true);
    }
    await page.goBack();
    await expect(page.getByTestId('place-info-panel')).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
  });

  for (const { name, viewport, hide, show } of [
    {
      name: '휴대전화',
      viewport: { width: 390, height: 844 },
      hide: '지도 보기',
      show: '일정 목록 보기',
    },
    {
      name: 'PC',
      viewport: { width: 1440, height: 900 },
      hide: '패널 접기',
      show: '패널 열기',
    },
  ]) {
    test(`일정 패널을 닫으면 장소 편집도 닫고, 쓰던 내용이 있으면 먼저 묻는다 (${name})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await enterTrip(page);
      const editor = page.getByTestId('poi-editor');
      const ask = page.getByTestId('discard-confirm');
      const edit = async () => {
        await choosePoiMenu(page, '장소 편집');
        await expect(editor).toBeVisible();
      };
      const button = (label: string) => page.getByRole('button', { name: label, exact: true });

      // 바꾼 것이 없으면 함께 닫힌다.
      await edit();
      await button(hide).click();
      await button(show).click();
      await expect(editor).toHaveCount(0);

      await edit();
      await editor.getByLabel('메모').fill('쓰던 메모');
      for (const leave of [
        () => button(hide).click(),
        () => page.getByRole('link', { name: '여행 목록' }).first().click(),
        () => page.getByRole('tab', { name: /댓글/ }).click(),
        () => editor.getByRole('button', { name: '취소' }).click(),
        // 휴대전화에서는 다시 연 일정 패널도 뒤로 가기로 닫히는 창이다.
        () => backAfterClose(page, name === '휴대전화' ? 2 : 1),
      ]) {
        await leave();
        await expect(ask).toBeVisible();
        await ask.getByRole('button', { name: '계속 쓰기' }).click();
        await expect(ask).toHaveCount(0);
        await expect(editor.getByLabel('메모')).toHaveValue('쓰던 메모');
      }
      await button(hide).click();
      await ask.getByRole('button', { name: '버리기' }).click();
      await expect(button(show)).toBeVisible();
      await expect(editor).toHaveCount(0);
      // 숨은 편집기가 뒤로 가기를 한 번 가져가지 않는다.
      await backAfterClose(page, 0);
      await expect(page).toHaveURL(/\/trips$/);
    });
  }

  test('편집 중에 여행 목록으로 가면 버린다고 한 뒤에만 옮긴다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    await choosePoiMenu(page, '장소 편집');
    await page.getByTestId('poi-editor').getByLabel('메모').fill('쓰던 메모');
    await page.getByRole('link', { name: '여행 목록' }).first().click();
    await page.getByTestId('discard-confirm').getByRole('button', { name: '버리기' }).click();
    await expect(page).toHaveURL(/\/trips$/);
    // 뒤로 가도 나온 여행이 다시 열리지 않는다(2026-12-24). 목록이 첫 화면이라 빈 화면으로 나간다.
    await page.goBack();
    await expect(page).toHaveURL('about:blank');
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 700 },
  ]) {
    test(`상세 내용이 늦게 와도 누른 날씨가 보이고, 두 번 눌러도 한 번에 돌아온다 (${viewport.width})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(/.*\/features\/feat-bella\/detail-card(\?.*)?$/, async (route) => {
        await held;
        await route.fallback();
      });
      await enterTrip(page);
      await page
        .getByRole('button', { name: /벨라스테이춘천/ })
        .first()
        .click();
      const panel = page.getByTestId('place-info-panel');
      const badge = panel.getByTestId('weather-badge');
      await badge.click();
      await badge.click();
      const forecast = panel.getByTestId('place-info-weather');
      await expect(forecast).toBeInViewport();
      release();
      await expect(panel.getByTestId('place-info-introduction-image')).toBeAttached();
      await expect(forecast).toBeInViewport();
      // 내용이 넘치는 높이에서는 날씨가 이름 바로 아래까지 올라온다.
      const scroll = panel.getByTestId('place-info-scroll');
      await expect
        .poll(() =>
          scroll.evaluate(
            (el, mobile) => el.scrollTop > 0 || (mobile && el.scrollHeight - el.clientHeight <= 1),
            viewport.width === 390,
          ),
        )
        .toBe(true);
      await page.goBack();
      await expect(badge).toBeFocused();
      if (viewport.width === 390) await expect(panel).toHaveAttribute('data-expanded', 'false');
      await expect(panel.getByTestId('place-info-title')).toBeInViewport({ ratio: 1 });
      await page.goBack();
      await expect(panel).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    });
  }

  test('휴대전화의 메뉴와 직접 연 일정은 뒤로 가기로 닫는다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterTrip(page);
    const menu = await openDayMenu(page);
    await page.goBack();
    await expect(menu).toHaveCount(0);
    await closeMobileTripPanel(page);
    await openMobileTripPanel(page);
    await backAfterClose(page, 1);
    await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    await backAfterClose(page, 0);
    await expect(page).toHaveURL(/\/trips$/);
  });

  test('컴팩트 팝업·날씨 — 탐색 지도 상세는 한 번에 하나만 열리고 고른 장소가 가려지지 않는다', async ({
    page,
  }) => {
    canvasOnly();
    await page.setViewportSize({ width: 1440, height: 900 });
    let weatherReads = 0;
    page.on('request', (request) => {
      if (/\/features\/[^/]+\/weather/.test(request.url())) weatherReads += 1;
    });
    await page.goto('/map');
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.click();
    await page.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toHaveAttribute('data-docked', 'true');
    // 화면을 새로 연 뒤 처음 연 상세다.
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await page.getByTestId('feature-map-detail-open').click();
    const box = (await sheet.boundingBox())!;
    await expect
      .poll(async () => (await marker.boundingBox())!.x)
      .toBeGreaterThan(box.x + box.width);
    // 상세는 검색 줄 아래에 열리고 검색 줄은 움직이지 않는다.
    const search = (await page.getByRole('search', { name: '지도 검색' }).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(search.y + search.height + 8);
    // 칩은 지도에 보일 것만 바꾼다. 연 상세와 그 날씨는 남고 다시 읽지 않는다.
    const weather = sheet.getByTestId('feature-detail-weather');
    await expect(weather).toBeAttached();
    const read = weatherReads;
    await page.getByTestId('map-kind-chip-event').click();
    await expect(page.getByTestId('map-kind-chip-event')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('feature-map-popup')).toHaveCount(0);
    await expect(weather).toBeAttached();
    await expect(sheet.getByTestId('weather-badge')).toBeVisible();
    expect(weatherReads).toBe(read);
    expect(read).toBe(1);
    await page.getByTestId('map-kind-chip-all').click();
    // 상세를 연 채 지도의 다른 곳을 고르면 앞의 상세가 닫힌다.
    await marker.click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('feature-map-popup')).toBeVisible();
    await backAfterClose(page, 1);
    await expect(page.getByTestId('feature-map-popup')).toHaveCount(0);
    await expect(page).toHaveURL(/\/map$/);
  });

  test('컴팩트 팝업·날씨 — 상세를 연 채 확대해도 고른 장소가 남은 지도에 있다', async ({
    page,
  }) => {
    canvasOnly();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/map');
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.click();
    await page.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    const card = (await sheet.boundingBox())!;
    const dot = marker.getByTestId('circle-place-marker-dot');
    const settled = async () => {
      let last = '';
      await expect
        .poll(async () => {
          const now = JSON.stringify(await dot.boundingBox());
          const same = now === last;
          last = now;
          return same;
        })
        .toBe(true);
      return (await dot.boundingBox())!;
    };
    // 카드를 뺀 부분의 가운데로 끌어 놓고 확대한다.
    const from = await settled();
    const middle = (card.x + card.width + 1440) / 2;
    await page.mouse.move(700, 640);
    await page.mouse.down();
    await page.mouse.move(700 + middle - from.x, 640 + 480 - from.y, { steps: 8 });
    await page.mouse.up();
    const dragged = await settled();
    // 손으로 옮긴 뒤에는 상세가 지도를 되돌리지 않는다.
    expect(Math.abs(dragged.x - middle)).toBeLessThan(40);
    for (let i = 0; i < 3; i += 1) {
      await page.getByTestId('map-zoom-in').click();
      await settled();
    }
    const zoomed = await settled();
    expect(zoomed.x).toBeGreaterThan(card.x + card.width);
    expect(zoomed.x + zoomed.width).toBeLessThan(1440);
    expect(zoomed.y).toBeGreaterThan(64);
    expect(zoomed.y + zoomed.height).toBeLessThan(900);

    // 카드 밑으로 들어간 표식에 키보드 초점이 가면 카드 밖으로 나온다.
    await page.mouse.move(1000, 760);
    await page.mouse.down();
    await page.mouse.move(1000 - (zoomed.x - 200), 760, { steps: 8 });
    await page.mouse.up();
    expect((await settled()).x).toBeLessThan(card.x + card.width);
    await page.keyboard.press('Tab');
    await marker.focus();
    await expect
      .poll(async () => (await dot.boundingBox())!.x)
      .toBeGreaterThan(card.x + card.width);
    // 출처는 상세를 열어도 보인다.
    await expect(page.locator('.maplibregl-ctrl-attrib')).toBeInViewport({ ratio: 0.99 });
  });

  test('컴팩트 팝업·날씨 — 눕힌 휴대전화에는 옆 패널과 확대 단추를 두지 않는다', async ({
    page,
  }) => {
    canvasOnly();
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto('/map');
    await expect(page.getByTestId('map-my-location')).toBeVisible();
    await expect(page.getByTestId('map-zoom-in')).toHaveCount(0);
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20_000 });
    await marker.click();
    await page.getByTestId('feature-map-detail-open').click();
    const sheet = page.getByTestId('feature-detail-modal');
    await expect(sheet).toHaveAttribute('data-docked', 'false');
    const box = (await sheet.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(640);
    expect(Math.abs(box.x + box.width / 2 - 667 / 2)).toBeLessThan(2);
    // 고른 표식과 지도 출처가 칩 줄과 상세 사이에 보인다.
    const chips = (await page.getByTestId('map-filter-chips').boundingBox())!;
    const dot = marker.getByTestId('circle-place-marker-dot');
    await expect
      .poll(async () => {
        const at = (await dot.boundingBox())!;
        return at.y >= chips.y + chips.height - 8 && at.y + at.height <= box.y;
      })
      .toBe(true);
    const info = page.locator('.maplibregl-ctrl-attrib-button');
    await expect
      .poll(async () => {
        const at = (await info.boundingBox())!;
        return at.y + at.height <= box.y;
      })
      .toBe(true);
  });

  test('목록에서 같은 장소를 거듭 눌러도 뒤로 가기 한 번에 상세가 닫힌다', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await enterTrip(page);
    const row = page.getByRole('button', { name: /벨라스테이춘천/ }).first();
    const panel = page.getByTestId('place-info-panel');
    for (let i = 0; i < 3; i += 1) {
      await row.click();
      await expect(panel).toHaveCount(1);
    }
    await backAfterClose(page, 1);
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
  });
});

/** 캔버스에 직접 닿는 지점을 고른다. 카드나 마커를 누르고 이동으로 오인하지 않는다. */
async function canvasPoint(page: Page, dx = 0, dy = 0) {
  return page.evaluate(
    ({ dx, dy }) => {
      const canvas = document.querySelector('.maplibregl-canvas')!;
      const rect = canvas.getBoundingClientRect();
      for (let y = rect.bottom - 96; y > rect.top; y -= 24) {
        for (let x = rect.left + 20; x < rect.right; x += 24) {
          if (x + dx < rect.left + 8 || x + dx > rect.right - 8 || y + dy < rect.top + 8) continue;
          // 현재 위치와 레이어 버튼까지 손가락 반경에 들지 않는 빈 캔버스를 탭한다.
          const offsets = [-16, 0, 16];
          if (
            offsets.every((a) =>
              offsets.every((b) => document.elementFromPoint(x + a, y + b) === canvas),
            )
          )
            return { x, y };
        }
      }
      throw new Error('탭할 빈 지도 영역이 없습니다.');
    },
    { dx, dy },
  );
}

async function touchPan(page: Page, dx: number, dy: number) {
  const { x, y } = await canvasPoint(page, dx, dy);
  const session = await page.context().newCDPSession(page);
  try {
    for (let i = 0; i <= 12; i++) {
      await session.send('Input.dispatchTouchEvent', {
        type: i ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }],
      });
    }
    // 관성 이동을 없애도록 손가락을 멈춘 다음 뗀다.
    await page.waitForTimeout(180);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await session.detach();
  }
}

async function previewActions(page: Page, prefix: string) {
  const card = page.getByTestId(prefix + '-popup-card');
  await expect(card).toBeInViewport({ ratio: 0.99 });
  for (const id of ['-popup-close', '-detail-open']) {
    const action = card.getByTestId(prefix + id);
    await expect(action).toBeInViewport({ ratio: 0.99 });
    await expect
      .poll(() =>
        action.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      )
      .toBe(true);
  }
}

async function markerCenter(dot: import('@playwright/test').Locator) {
  return dot.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  });
}

async function moveMarker(
  page: Page,
  dot: import('@playwright/test').Locator,
  x: number,
  y: number,
) {
  await expect(dot).toBeVisible({ timeout: 20000 });
  const start = await markerCenter(dot);
  await panMapBy(page, start.x - x, start.y - y);
  await expect
    .poll(async () => {
      const at = await markerCenter(dot);
      return Math.max(Math.abs(at.x - x), Math.abs(at.y - y));
    })
    .toBeLessThanOrEqual(1);
}

async function stationaryMarker(dot: import('@playwright/test').Locator) {
  // 선택 효과의 배율이 바뀌는 원 내부 대신 MapLibre가 옮기는 부모의 좌표를 연속 프레임에서 확인한다.
  return dot.evaluate(async (el) => {
    const marker = el.closest('.maplibregl-marker')!;
    const start = marker.getBoundingClientRect();
    for (let i = 0; i < 8; i++) {
      await new Promise(requestAnimationFrame);
      const r = marker.getBoundingClientRect();
      if (Math.abs(start.x - r.x) > 0.5 || Math.abs(start.y - r.y) > 0.5) return null;
    }
    return { x: start.x, y: start.y };
  });
}

test.describe('컴팩트 팝업·날씨 — 작은 여행 지도', () => {
  test.beforeEach(async ({ page }) => {
    canvasOnly();
    await mockRoutes(page);
    await json(page, /.*\/features\/feat-bella\/detail-card(\?.*)?$/, () => ({
      ...detailCard('feat-bella'),
      name: '숙박 원본 이름',
      category_label: '숙박',
      introduction: {
        ...detailCard('feat-bella').introduction,
        images: [],
        overview: '춘천 여행 첫날 숙소입니다. 체크인 시간과 주차 안내를 확인하세요.',
      },
    }));
  });
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

  test('저장 장소를 끌어도 동작을 유지하고 패널 재개방은 선택을 닫는다', async ({
    page,
  }, testInfo) => {
    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page);
    const dot = page.locator('.trip-map-marker').getByTestId('circle-place-marker-dot').last();
    await moveMarker(page, dot, 112, 360);
    await dot.tap();
    const card = page.getByTestId('trip-map-popup-card');
    await expect(card).toHaveAttribute('data-loaded', 'true');
    await expect(card).toContainText(POI.title);
    await touchPan(page, 48, -48);
    await expect.poll(async () => (await markerCenter(dot)).y).toBeCloseTo(312, -1);
    await previewActions(page, 'trip-map');
    await page.screenshot({ path: testInfo.outputPath('trip-pan-320x568.png') });
    await dot.tap();
    await previewActions(page, 'trip-map');
    await page.getByRole('button', { name: '일정 목록 보기', exact: true }).tap();
    await expect(card).toHaveCount(0);
    await closeMobileTripPanel(page);
    await expect(card).toHaveCount(0);
    await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
    await dot.tap();
    await expect(card).toBeVisible();
    await page.getByTestId('trip-map-detail-open').tap();
    await expect(page.getByTestId('place-info-panel')).toBeVisible();
  });

  test('열린 패널 위 주변 마커가 패널을 닫고 다시 열면 미리보기가 사라진다', async ({ page }) => {
    await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
      items: [{ ...MAP_FEATURE, coord: { lon: 127.7315, lat: 37.881 } }],
      clusters: [],
      cluster_unit: 'individual',
      zoom: 15,
      bbox: { lng_min: 127.7, lat_min: 37.8, lng_max: 127.8, lat_max: 37.9 },
    }));
    await page.goto(`/trips/${tripId}`);
    const panel = page.getByTestId('trip-detail-panel');
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: '패널 줄이기' }).tap();
    const marker = page.locator('.trip-map-feature-marker').first();
    const dot = marker.getByTestId('circle-place-marker-dot');
    await moveMarker(page, dot, 125, 230);
    await dot.tap();
    await expect(panel).toBeHidden();
    await expect(page.getByTestId('trip-map-popup-card')).toContainText(MAP_FEATURE.name);
    await expect(marker).toHaveAccessibleName(MAP_FEATURE.name);
    await expect(marker).not.toContainText(MAP_FEATURE.name);
    await previewActions(page, 'trip-map');
    await page.getByRole('button', { name: '일정 목록 보기', exact: true }).tap();
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('trip-map-popup-card')).toHaveCount(0);
    await closeMobileTripPanel(page);
    await expect(page.getByTestId('trip-map-popup-card')).toHaveCount(0);
  });

  test('지도 이동이 끝나고 늦게 붙은 안내와 겹치지 않는다', async ({ page }) => {
    await page.goto(`/trips/${tripId}`);
    await closeMobileTripPanel(page);
    const dot = page.locator('.trip-map-marker').getByTestId('circle-place-marker-dot').last();
    await moveMarker(page, dot, 150, 220);
    await dot.tap();
    const card = page.getByTestId('trip-map-popup-card');
    await expect(card).toHaveAttribute('data-loaded', 'true');
    await previewActions(page, 'trip-map');
    const bounds = (await card.boundingBox())!;
    const surface = page.getByTestId('trip-map-surface');
    await surface.evaluate((el, top) => {
      const message = document.createElement('button');
      message.dataset.mapOverlay = '';
      message.textContent = '다시 불러오기';
      message.style.cssText = `position:absolute;left:0;right:0;top:${top - el.getBoundingClientRect().top}px;height:40px;z-index:10`;
      el.append(message);
    }, bounds.y);
    const retry = surface.getByRole('button', { name: '다시 불러오기' });
    await expect
      .poll(async () => overlaps((await card.boundingBox())!, (await retry.boundingBox())!))
      .toBe(false);
    await retry.tap({ trial: true });
    await previewActions(page, 'trip-map');
    await page.getByTestId('trip-map-popup-close').tap();
    await expect(card).toHaveCount(0);
  });

  // 지도 단추가 오른쪽 아래에 있어, 옆에 기본 폭이 들어가지 않는 자리에서는 좁은 카드를 쓴다.
  for (const { width, x, y, cardWidth } of [
    { width: 640, x: 320, y: 188, cardWidth: 272 },
    { width: 640, x: 290, y: 198, cardWidth: 240 },
    { width: 568, x: 284, y: 204, cardWidth: 240 },
  ]) {
    test(`${width}×320 가로 화면에서 마커 (${x}, ${y}) 옆에 열고 재탭한 뒤 상세보기를 누른다`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 320 });
      await page.goto(`/trips/${tripId}`);
      await closeMobileTripPanel(page);
      const dot = page.locator('.trip-map-marker').getByTestId('circle-place-marker-dot').last();
      await moveMarker(page, dot, x, y);
      await dot.tap();
      const card = page.getByTestId('trip-map-popup-card');
      await expect(card).toHaveAttribute('data-loaded', 'true');
      await previewActions(page, 'trip-map');
      const position = await markerCenter(dot);
      expect(position.y).toBe(y);
      const before = await stationaryMarker(dot);
      expect(before).not.toBeNull();
      const box = (await card.boundingBox())!;
      expect(box.width).toBe(cardWidth);
      expect(box.x + box.width <= position.x - 24 || box.x >= position.x + 24).toBe(true);
      await dot.tap();
      await previewActions(page, 'trip-map');
      expect(await stationaryMarker(dot)).toEqual(before);
      await page.screenshot({
        path: testInfo.outputPath(`trip-landscape-${width}x320-${x}-${y}.png`),
      });
      await page.getByTestId('trip-map-detail-open').tap();
      await expect(page.getByTestId('place-info-panel')).toBeVisible();
    });
  }
});

test.describe('컴팩트 팝업·날씨 — 실제 터치 이동', () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  for (const trip of [false, true]) {
    test(`${trip ? '저장 여행' : '탐색'} 마커 재탭은 이동한 지도를 유지하고 닫기와 상세보기가 보인다`, async ({
      page,
    }) => {
      canvasOnly();
      await mockRoutes(page);
      await page.goto(trip ? `/trips/${tripId}` : '/map');
      if (trip) await closeMobileTripPanel(page);
      const prefix = trip ? 'trip-map' : 'feature-map';
      const dot = page
        .locator(
          trip
            ? '.maplibregl-marker.trip-map-marker'
            : `.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
        )
        .getByTestId('circle-place-marker-dot')
        .last();
      const card = page.getByTestId(prefix + '-popup-card');
      const close = card.getByTestId(prefix + '-popup-close');

      await dot.tap({ timeout: 20000 });
      await expect(card).toHaveAttribute('data-loaded', 'true');
      // 원의 선택 애니메이션이 바꾼 반 픽셀과 실제 카메라 이동을 구분한다.
      const start = await stationaryMarker(dot);
      if (!start) throw new Error('이동 전 마커가 정지하지 않았습니다.');
      const dx = start.x > 140 ? -88 : 88;
      await touchPan(page, dx, -64);
      const moved = await stationaryMarker(dot);
      if (!moved) throw new Error('이동 후 마커가 정지하지 않았습니다.');
      expect(moved.x - start.x).toBeCloseTo(dx, -1);
      expect(moved.y - start.y).toBeCloseTo(-64, -1);
      await expect(card).toBeInViewport({ ratio: 0.99 });
      // MapLibre는 이동 중의 소수 픽셀을 moveend에서 반올림한다. 재탭이 실제로
      // 지도를 움직였는지는 마커 DOM의 반 픽셀 차이가 아닌 카메라로 확인한다.
      const map = await renderedMap(page);
      const camera = async () => {
        await waitForCamera(map);
        return map.evaluate((m) => {
          const { lng, lat } = m.getCenter();
          return { lng, lat, zoom: m.getZoom() };
        });
      };
      const beforeTap = await camera();
      await dot.tap();
      const afterTap = await stationaryMarker(dot);
      if (!afterTap) throw new Error('재탭 후 마커가 정지하지 않았습니다.');
      expect(await camera()).toEqual(beforeTap);
      expect(Math.abs(afterTap.x - moved.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(afterTap.y - moved.y)).toBeLessThanOrEqual(0.5);
      await map.dispose();
      await expect(card).toBeInViewport({ ratio: 0.99 });
      await expect(
        page.getByTestId(trip ? 'place-info-panel' : 'feature-detail-modal'),
      ).toHaveCount(0);
      const bounds = (await card.boundingBox())!;
      expect((await overlayBoxes(page)).some((box) => overlaps(bounds, box))).toBe(false);
      await previewActions(page, prefix);
      for (const fraction of [0.5, 1]) {
        await card.evaluate((el, f) => {
          el.scrollTop = (el.scrollHeight - el.clientHeight) * f;
        }, fraction);
        await previewActions(page, prefix);
      }
      await close.tap();
      await expect(card).toHaveCount(0);
      await dot.tap();
      await expect(card).toBeVisible();
      // 로딩 카드가 상세 정보로 커지면 미리 고른 빈 좌표를 덮을 수 있다.
      await expect(card).toHaveAttribute('data-loaded', 'true');
      await previewActions(page, prefix);
      const blank = await canvasPoint(page);
      await page.touchscreen.tap(blank.x, blank.y);
      await expect(card).toHaveCount(0);
      await dot.tap();
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute('data-loaded', 'true');
      await previewActions(page, prefix);
      await touchPan(page, dx * 2, -32);
      await expect(dot).not.toBeInViewport();
      await previewActions(page, prefix);
      await close.tap();
      await expect(card).toHaveCount(0);
    });
  }
});

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

/** 지도 인스턴스를 React fiber에서 찾아 애니메이션 없이 옮긴다(map-explore.e2e.ts와 같은 방법). */
async function panMapBy(page: Page, dx: number, dy: number) {
  await page.evaluate(
    ({ x, y }) => {
      const element = document.querySelector('.maplibregl-map');
      type Fiber = {
        memoizedProps?: {
          value?: {
            getSnapshot?: () => { map?: { panBy: (o: [number, number], a: object) => void } };
          };
        };
        return?: Fiber;
      };
      const record = element as unknown as Record<string, unknown>;
      const key = Object.keys(record).find((name) => name.startsWith('__reactFiber'));
      let fiber = key ? (record[key] as Fiber | undefined) : undefined;
      while (fiber) {
        const map = fiber.memoizedProps?.value?.getSnapshot?.()?.map;
        if (map) {
          map.panBy([x, y], { animate: false });
          return;
        }
        fiber = fiber.return;
      }
      throw new Error('map instance not found');
    },
    { x: dx, y: dy },
  );
}

/** 보이는 지도 오버레이(#821: 검색 줄·칩 줄·상태 문구·상태 카드 각각 `data-map-overlay`) 상자들. */
async function overlayBoxes(page: Page): Promise<Box[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-map-overlay]')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })),
  );
}

for (const viewport of [
  { width: 1440, height: 900, mobile: false },
  { width: 1024, height: 768, mobile: false },
  { width: 390, height: 844, mobile: true },
  { width: 375, height: 820, mobile: true },
]) {
  test(`컴팩트 팝업·날씨 — 축소 팝업은 검색 줄·칩 줄·상태 오버레이를 덮지 않게 비켜 선다 (${viewport.width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await mockRoutes(page);
    await page.goto('/map');
    canvasOnly();
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20_000 });
    const chips = page.getByTestId('map-filter-chips');
    await expect(chips).toBeVisible();
    // 장소를 칩 줄 바로 아래로 옮긴다 — 그 위로 자라는 팝업은 칩 줄·검색 줄을 덮게 된다.
    const dot = marker.getByTestId('circle-place-marker-dot');
    const chipsBox = (await chips.boundingBox())!;
    const dotBox = (await dot.boundingBox())!;
    const target = {
      x: Math.min(chipsBox.x + 120, viewport.width / 2),
      y: chipsBox.y + chipsBox.height + 24,
    };
    await panMapBy(
      page,
      dotBox.x + dotBox.width / 2 - target.x,
      dotBox.y + dotBox.height / 2 - target.y,
    );
    await expect
      .poll(async () => {
        const b = (await dot.boundingBox())!;
        return Math.round(b.y + b.height / 2 - target.y);
      })
      .toBe(0);

    await dot.click();
    // 모바일도 시트 직행이 아니라 팝업이 먼저(ADR-056 개정).
    const popup = page.locator('.maplibregl-popup');
    await expect(popup).toBeVisible();
    await expect(page.getByTestId('feature-detail-modal')).toHaveCount(0);
    await expect(page.getByTestId('feature-map-popup-card')).toHaveAttribute('data-loaded', 'true');
    // 팝업이 어떤 오버레이와도 겹치지 않을 때까지 지도가 비켜 선다.
    await expect
      .poll(
        async () => {
          const box = (await popup.boundingBox())!;
          return (
            box.x < 0 ||
            box.x + box.width > viewport.width ||
            (await overlayBoxes(page)).some((overlay) => overlaps(box, overlay))
          );
        },
        { timeout: 5_000 },
      )
      .toBe(false);
    const box = (await popup.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    // 칩은 맨 위 요소다 — 팝업에 가리지 않고 눌린다. 추천여행지를 포함한 칩 14개는 데스크톱 줄(46rem)에서도 가로로
    // 스크롤되고 축제·행사 칩은 처음에 줄 밖(스크롤 영역에 잘림)이다 — 잘린 칩의 가운데 점은 줄 아래 지도라 "가려짐"으로 잘못
    // 잡힌다. 사용자처럼 칩 줄 안에서 보이게 옮긴 뒤 잰다(칩 줄 상자는 그대로라 팝업 비킴과 무관하다).
    const chip = page.getByTestId('map-kind-chip-event');
    await chip.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    const covered = await chip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      // 그래도 화면 밖이면(390px에서 줄이 화면 폭보다 넓을 때) 볼 대상이 아니다.
      if (r.right > window.innerWidth || r.left < 0) return false;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !(top && el.contains(top));
    });
    expect(covered).toBe(false);
    if (viewport.mobile) {
      // 모바일 흐름: 상세보기 → 시트, 팝업은 내려간다.
      await page.getByTestId('feature-map-detail-open').click();
      await expect(page.getByTestId('feature-detail-modal')).toBeVisible();
      await expect(popup).toHaveCount(0);
    }
  });
}

async function swipeDetail(page: Page, panel: Locator, delta: number) {
  const xy = await panel.boundingBox();
  if (!xy) throw new Error('상세 패널이 보이지 않습니다');
  const x = Math.round(xy.x + xy.width / 2),
    y = Math.round(xy.y + 25);
  const s = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number) =>
    s.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y: at }],
    });
  try {
    await send('touchStart', y);
    for (let j = 1; j <= 12; j++) {
      await send('touchMove', Math.round(y + (delta * j) / 12));
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    }
    await send('touchEnd', 0);
  } finally {
    await s.detach();
  }
}

test.describe('컴팩트 팝업·날씨 — 비회원 모바일 탐색 지도', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('상세를 밀거나 Escape로 닫으면 상세를 연 팝업으로, 팝업을 닫으면 표식으로 초점이 돌아온다', async ({
    page,
  }) => {
    canvasOnly();
    await mockRoutes(page);
    await page.route(/\/auth\/(refresh|me)(\?.*)?$/, (route) =>
      route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: '비회원' } } }),
    );
    await page.goto('/map');
    const marker = page.locator(
      `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
    );
    await expect(marker).toBeVisible({ timeout: 20000 });
    await marker.tap();
    const opener = page.getByTestId('feature-map-detail-open');
    await expect(opener).toBeInViewport();
    await opener.tap();
    const panel = page.getByTestId('feature-detail-modal');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('heading').first()).toBeVisible();
    const h = await panel.evaluate((e) => e.getBoundingClientRect().height);
    await swipeDetail(page, panel, -220);
    await expect
      .poll(() => panel.evaluate((e) => e.getBoundingClientRect().height))
      .toBeGreaterThan(h + 75);
    await expect(panel).toHaveAttribute('data-expanded', 'true');
    await panel.evaluate(async (e) => {
      await Promise.allSettled(e.getAnimations().map((a) => a.finished));
    });
    await swipeDetail(page, panel, 330);
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(opener).toHaveCount(0);
    await expect(marker).toBeFocused();
  });
});
