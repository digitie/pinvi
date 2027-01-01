import { renderedMap, waitForCamera } from '../e2e-live/helpers/mapCamera';
import { expect, test, type Page } from './fixtures';
import { EXPLORE_FEATURE, json, mockRoutes, tripId, TRIP_VIEW } from './placeFixtures';
import { openTripMenu } from './tripUi';

/*
 * 뒤로 가기 원칙(2027-01-01) — 앱이 지도를 옮기면 보던 자리로 돌아올 수 있고, 지도 위에 연 것은 하나씩 닫힌다.
 * 화면의 입력과 메뉴는 `back-forms.e2e.ts`가 본다.
 */
const shots = process.env.PINVI_E2E_SHOTS;
const WIDTHS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
];

const above = (page: Page) =>
  page.evaluate(() => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0);
async function back(page: Page, open: number) {
  await expect.poll(() => above(page)).toBe(open);
  await page.goBack();
}
const chip = (page: Page) => page.getByTestId('map-trail-back');
const popup = (page: Page) => page.getByTestId('feature-map-popup');

async function camera(page: Page) {
  const map = await renderedMap(page);
  await waitForCamera(map);
  return map.evaluate((m) => {
    const { lng, lat } = m.getCenter();
    return [lng, lat, m.getZoom()] as const;
  });
}
type Camera = Awaited<ReturnType<typeof camera>>;
const same = (a: Camera, b: Camera) =>
  Math.abs(a[0] - b[0]) < 0.002 && Math.abs(a[1] - b[1]) < 0.002 && Math.abs(a[2] - b[2]) < 0.05;
const returnsTo = (page: Page, before: Camera) =>
  expect.poll(async () => same(await camera(page), before), { timeout: 20_000 }).toBe(true);
const leaves = (page: Page, before: Camera) =>
  expect.poll(async () => same(await camera(page), before), { timeout: 20_000 }).toBe(false);
/** 손으로 지도를 끈다. 팝업과 단추에 가려지지 않은 자리를 찾아 잡는다. */
async function drag(page: Page) {
  const spot = await page.evaluate(() => {
    const canvas = document.querySelector('.maplibregl-canvas')!;
    const box = canvas.getBoundingClientRect();
    const free = (x: number, y: number) => document.elementFromPoint(x, y) === canvas;
    for (let y = box.bottom - 60; y > box.top + 90; y -= 20) {
      for (let x = box.left + 110; x < box.right - 20; x += 20) {
        if (free(x, y) && free(x - 5, y - 5)) return { x, y };
      }
    }
    throw new Error('지도를 끌 자리가 없다');
  });
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x - 90, spot.y - 60, { steps: 8 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  // 팝업 위에서 놓으면 지도는 다음 마우스 움직임에 끌기를 끝낸다.
  await page.mouse.move(spot.x, spot.y);
}

const FAR = {
  source: 'feature',
  name: '늘푸른약국',
  coord: { lon: 127.7335, lat: 37.8815 },
  feature_id: 'feat-pharmacy',
  category: '약국',
  category_label: '약국',
  marker_color: 'P-05',
  marker_icon: 'pharmacy',
};

async function openExplore(page: Page, prepare?: () => Promise<void>, shown = marker(page)) {
  await mockRoutes(page);
  await json(page, /.*:\d+\/search\?.*$/, () => ({
    results: [FAR],
    degraded_sources: [],
  }));
  await prepare?.();
  await page.goto('/legal/terms');
  await page.goto('/map');
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(shown).toBeVisible({ timeout: 20_000 });
  await camera(page);
}
const marker = (page: Page) =>
  page.locator(
    `.maplibregl-marker.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
  );
const search = (page: Page) =>
  page.getByTestId('map-search').getByRole('textbox', { name: '장소·주소 검색' });
const result = (page: Page) => page.getByTestId('map-search-result-feature').first();

test.describe('뒤로 가기와 지도', () => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

  for (const { name, ...viewport } of WIDTHS) {
    test.describe(name, () => {
      test.use({ viewport });

      test('묶음을 펼치면 칩이나 뒤로 가기로 보던 자리에 돌아온다', async ({ page }) => {
        const cluster = {
          cluster_key: 'c1',
          feature_count: 12,
          coord: { lon: 127.0, lat: 37.58 },
        };
        await openExplore(page);
        await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
          items: [],
          clusters: [cluster],
          cluster_unit: 'sigungu',
          zoom: 11,
          bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.9, lat_max: 37.95 },
        }));
        const map = await renderedMap(page);
        await map.evaluate((m) => void m.jumpTo({ zoom: 10.5 }));
        const bubble = page.getByRole('button', { name: /묶음.*확대/ }).first();
        await expect(bubble).toBeVisible();
        const before = await camera(page);
        await expect(chip(page)).toHaveCount(0);
        for (const leave of [() => chip(page).click(), () => back(page, 1)]) {
          await bubble.click();
          await leaves(page, before);
          await expect(chip(page)).toBeVisible();
          expect((await chip(page).boundingBox())!.height).toBeGreaterThanOrEqual(48);
          if (shots) await page.screenshot({ path: `${shots}/chip-explore-${name}.png` });
          await leave();
          await returnsTo(page, before);
          await expect(chip(page)).toHaveCount(0);
          await expect(bubble).toBeVisible();
        }
        await back(page, 0);
        await expect(page).toHaveURL(/\/legal\/terms$/);
      });

      test('검색해 고른 장소를 닫으면 고르던 목록과 지도로 돌아온다', async ({ page }) => {
        await openExplore(page);
        const before = await camera(page);
        await search(page).fill('약국');
        await result(page).click();
        await expect(popup(page)).toBeVisible();
        await leaves(page, before);
        // 위치는 팝업에 딸려 있어 칩을 따로 보이지 않는다.
        await expect(chip(page)).toHaveCount(0);
        await back(page, 2);
        await expect(popup(page)).toHaveCount(0);
        await returnsTo(page, before);
        await expect(result(page)).toBeVisible();
        // 결과 목록만 접히고 검색어는 남는다.
        await back(page, 1);
        await expect(result(page)).toHaveCount(0);
        await expect(search(page)).toHaveValue('약국');
        await back(page, 0);
        await expect(page).toHaveURL(/\/legal\/terms$/);
      });

      test('장소를 연 뒤 손으로 지도를 옮겼어도 닫으면 누르기 전으로 함께 돌아간다', async ({
        page,
      }) => {
        await openExplore(page);
        const before = await camera(page);
        for (const leave of [
          () => back(page, 1),
          () => page.keyboard.press('Escape'),
          () => popup(page).getByRole('button', { name: '닫기' }).click(),
        ]) {
          await marker(page).click();
          await expect(popup(page)).toBeVisible();
          await camera(page);
          await drag(page);
          await leaves(page, before);
          await leave();
          await expect(popup(page)).toHaveCount(0);
          await returnsTo(page, before);
          await expect(chip(page)).toHaveCount(0);
        }
      });

      test('장소를 연 채 다른 장소로 바꿔도 한 번에 닫고 첫 장소를 누르기 전으로 간다', async ({
        page,
      }) => {
        await openExplore(page);
        const before = await camera(page);
        await marker(page).click();
        await expect(popup(page)).toBeVisible();
        await search(page).fill('약국');
        await result(page).click();
        await expect(popup(page)).toContainText('늘푸른약국');
        await leaves(page, before);
        await page.keyboard.press('Escape');
        await expect(popup(page)).toHaveCount(0);
        await returnsTo(page, before);
        await expect(chip(page)).toHaveCount(0);
      });

      test('지도 메뉴는 뒤로 가기로 닫히고 "여기서 주변 보기"는 되돌릴 수 있다', async ({
        page,
      }) => {
        await openExplore(page);
        const before = await camera(page);
        const box = (await page.locator('.maplibregl-canvas').first().boundingBox())!;
        const near = page.getByRole('button', { name: '여기서 주변 보기' });
        const open = () =>
          page.mouse.click(box.x + box.width / 2 + 60, box.y + box.height * 0.6, {
            button: 'right',
          });
        for (const leave of [() => back(page, 1), () => page.keyboard.press('Escape')]) {
          await open();
          await expect(near).toBeVisible();
          await leave();
          await expect(near).toHaveCount(0);
        }
        await open();
        await near.click();
        await leaves(page, before);
        await back(page, 1);
        await returnsTo(page, before);
      });

      test('장소 팝업은 Escape로 닫히고, 다른 화면에 갔다 오면 보던 지도다', async ({ page }) => {
        await openExplore(page);
        await marker(page).click();
        await expect(popup(page)).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(popup(page)).toHaveCount(0);
        await drag(page);
        const seen = await camera(page);
        await json(page, /.*\/trips(\?.*)?$/, () => []);
        await page.getByRole('link', { name: '여행', exact: true }).first().click();
        await expect(page).toHaveURL(/\/trips$/);
        await back(page, 0);
        await expect(page).toHaveURL(/\/map$/);
        await returnsTo(page, seen);
      });

      test('여행 지도에서 고른 장소를 닫으면 보던 자리로 돌아온다', async ({ page }) => {
        await mockRoutes(page);
        await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
          ...TRIP_VIEW,
          days: TRIP_VIEW.days.map((day, i) => ({
            ...day,
            pois: day.pois.map((poi) => ({
              ...poi,
              title: i ? '둘째 장소' : poi.title,
              feature: { ...poi.feature, coord: { lon: 127.73 + i * 0.3, lat: 37.88 } },
            })),
          })),
        }));
        await page.goto('/legal/terms');
        await page.goto(`/trips/${tripId}`);
        const toMap = page.getByRole('button', { name: '지도 보기' });
        if (viewport.width === 390) await toMap.click();
        await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
        const pin = page
          .locator('.maplibregl-marker.trip-map-marker')
          .filter({ hasText: '둘째 장소' });
        await expect(pin).toBeVisible();
        const before = await camera(page);
        await pin.click();
        const more = page.getByTestId('trip-map-detail-open');
        await expect(more).toBeVisible();
        await camera(page);
        await more.click();
        const detail = page.getByTestId('place-info-panel');
        await expect(detail).toBeVisible();
        await leaves(page, before);
        await page.getByTestId('place-info-close').click();
        await expect(detail).toHaveCount(0);
        // 상세를 연 미리보기로 먼저 돌아온다.
        await expect(more).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(more).toHaveCount(0);
        await returnsTo(page, before);
        await expect(chip(page)).toHaveCount(0);
      });
    });
  }

  test('지우는 중인 확인 창 위에서 누른 Escape는 창도 아래 팝업도 닫지 않는다', async ({
    page,
  }) => {
    await mockRoutes(page);
    let finish = () => {};
    const waiting = new Promise<void>((resolve) => (finish = resolve));
    await page.route(new RegExp(`/trips/${tripId}(\\?.*)?$`), async (route, request) => {
      if (request.method() !== 'DELETE') return route.fallback();
      await waiting;
      return route.fulfill({ status: 500, json: { error: { code: 'X', message: '실패' } } });
    });
    await page.goto(`/trips/${tripId}`);
    await page.locator('.maplibregl-marker.trip-map-marker').first().click({ timeout: 20_000 });
    const more = page.getByTestId('trip-map-detail-open');
    await expect(more).toBeVisible();
    await (await openTripMenu(page)).getByRole('button', { name: '여행 삭제' }).click();
    const confirm = page.getByTestId('trip-delete-confirm');
    await confirm.click();
    await expect(confirm).toHaveAttribute('aria-busy', 'true');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(confirm).toBeVisible();
    await expect(more).toBeVisible();
    finish();
    await expect(confirm).not.toHaveAttribute('aria-busy', 'true');
    // 끝난 뒤에는 창부터 하나씩 닫힌다.
    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await expect(more).toBeVisible();
  });

  test('날씨 표식 팝업은 뒤로 가기와 Escape로 닫힌다', async ({ page }) => {
    // 지도 부품이 날씨 표식에 이름을 붙이지 않아 장소 표식이 아닌 것으로 찾는다.
    const weather = page.locator('.maplibregl-marker:not(.explore-map-marker)').first();
    await openExplore(
      page,
      async () => {
        await json(page, /.*\/weather\/markers-in-bounds(\?.*)?$/, () => ({
          items: [
            {
              location_id: 'w1',
              name: '시험 관측소',
              coord: { lon: 126.99, lat: 37.572 },
              temperature_c: 12,
              condition: 'sunny',
            },
          ],
          zoom: 15,
          bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.9, lat_max: 37.95 },
        }));
      },
      weather,
    );
    const text = page.getByText('현재 기온 12°C');
    for (const leave of [() => back(page, 1), () => page.keyboard.press('Escape')]) {
      await weather.click();
      await expect(text).toBeVisible();
      await leave();
      await expect(text).toHaveCount(0);
      await expect(page).toHaveURL(/\/map$/);
    }
  });

  test('같은 위치 목록에서 고른 장소를 닫으면 목록으로 돌아온다', async ({ page }) => {
    const pin = page.locator('.maplibregl-marker.explore-map-marker').last();
    await openExplore(
      page,
      async () => {
        await json(page, /.*\/features\/in-bounds(\?.*)?$/, () => ({
          items: ['가게 하나', '가게 둘'].map((title, i) => ({
            ...EXPLORE_FEATURE,
            feature_id: `same-${i}`,
            name: title,
          })),
          clusters: [],
          cluster_unit: 'individual',
          zoom: 15,
          bbox: { lng_min: 126.8, lat_min: 37.4, lng_max: 127.9, lat_max: 37.95 },
        }));
      },
      page.getByRole('button', { name: /2곳 묶음/ }),
    );
    const map = await renderedMap(page);
    await map.evaluate((m, center) => void m.jumpTo({ center, zoom: 18 }), [
      EXPLORE_FEATURE.coord.lon,
      EXPLORE_FEATURE.coord.lat,
    ] as [number, number]);
    await pin.click();
    const picker = page.getByTestId('same-position-picker');
    await picker.getByRole('button', { name: /가게 둘/ }).click();
    await expect(popup(page)).toBeVisible();
    await expect(picker).toHaveCount(0);
    await back(page, 2);
    await expect(popup(page)).toHaveCount(0);
    await expect(picker).toBeVisible();
    await back(page, 1);
    await expect(picker).toHaveCount(0);
    await back(page, 0);
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });

  test('추천여행지에서 바꾼 선택은 버리기 전에 묻는다', async ({ page }) => {
    await openExplore(page);
    const picker = page.getByTestId('map-recommendation-picker');
    await page.getByTestId('map-recommendations').click();
    await expect(picker).toBeVisible();
    await back(page, 1);
    await expect(picker).toHaveCount(0);
    await page.getByTestId('map-recommendations').click();
    await picker.getByRole('checkbox').first().check();
    await back(page, 1);
    await expect(page.getByTestId('discard-confirm')).toBeVisible();
    await page.getByTestId('discard-confirm').getByRole('button', { name: '계속 쓰기' }).click();
    await expect(picker.getByRole('checkbox').first()).toBeChecked();
  });

  test('주차 검색의 상세는 X와 Escape로도 목록으로 돌아간다', async ({ page }) => {
    await openExplore(page);
    await json(page, /.*\/transport\/status$/, () => ({
      enabled: true,
      layers: [{ layer: 'fuel_station', available: true, reason: null, freshness: null }],
    }));
    await json(page, /.*\/transport\/markers-in-bounds(\?.*)?$/, () => ({
      bbox: { lng_min: 126.9, lat_min: 37.4, lng_max: 127.1, lat_max: 37.6 },
      zoom: 12,
      layers: [],
    }));
    await json(page, /.*\/transport\/mobility\/parking(\?.*)?$/, () => ({
      dataset: 'parking',
      items: [
        {
          name: '시험 주차장',
          address: '서울 중구 예시로 1',
          source: '15099883',
          provider_id: '1',
          capacity: 20,
          free_minutes: 30,
          available_spaces: null,
          availability_collected_at: null,
          latitude: null,
          longitude: null,
        },
      ],
      collected_at: '2026-06-10T09:00:00Z',
      has_more: false,
    }));
    await page.reload();
    await page.getByRole('button', { name: '주차·충전 검색' }).click();
    const row = page.getByRole('button', { name: /시험 주차장/ });
    const detail = page.getByRole('button', { name: '목록으로' });
    for (const leave of [
      () => page.keyboard.press('Escape'),
      () => page.getByTestId('mobility-detail-close').click(),
      () => back(page, 2),
    ]) {
      await row.click();
      await expect(detail).toBeVisible();
      await leave();
      await expect(detail).toHaveCount(0);
      await expect(row).toBeVisible();
    }
  });

  test('여행 목록 지도에서 고른 장소는 뒤로 가기로 풀린다', async ({ page }) => {
    await mockRoutes(page);
    const trip = { ...TRIP_VIEW.trip, start_date: '2099-07-01', end_date: '2099-07-02' };
    await json(page, /.*\/trips(\?.*)?$/, () => [trip]);
    // 같은 자리의 표식이 겹치지 않게 하루만 둔다.
    await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
      ...TRIP_VIEW,
      trip,
      days: TRIP_VIEW.days.slice(0, 1),
    }));
    await page.goto('/legal/terms');
    await page.goto('/trips');
    const pin = page.getByTestId('trip-map').locator('.maplibregl-marker').first();
    await expect(pin).toBeVisible({ timeout: 20_000 });
    const before = await camera(page);
    await pin.click();
    const card = page.locator('.maplibregl-popup');
    for (const leave of [() => back(page, 1), () => page.keyboard.press('Escape')]) {
      if (!(await card.isVisible())) await pin.click();
      await expect(card).toBeVisible();
      await leave();
      await expect(card).toHaveCount(0);
      await expect(page).toHaveURL(/\/trips$/);
      await returnsTo(page, before);
    }
    await back(page, 0);
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });

  test('PC에서도 지도 종류는 뒤로 가기로 그것만 닫힌다', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openExplore(page);
    await page.getByRole('button', { name: '지도 종류' }).click();
    const menu = page.getByRole('dialog', { name: '지도 종류' });
    await expect(menu).toBeVisible();
    await back(page, 1);
    await expect(menu).toHaveCount(0);
    await expect(page).toHaveURL(/\/map$/);
  });

  test('내 위치로 옮긴 지도도 되돌리고, 되돌리면 따라가기를 멈춘다', async ({ page }) => {
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 37.6, longitude: 127.05 });
    await openExplore(
      page,
      async () => {
        await json(page, /.*\/users\/me\/consents$/, () =>
          ['lbs_tos', 'location_collection'].map((consent_type) => ({
            consent_type,
            version: 'v1.0',
            agreed_at: '2026-06-10T00:00:00Z',
            withdrawn_at: null,
          })),
        );
      },
      page.getByTestId('map-my-location'),
    );
    const button = page.getByTestId('map-my-location');
    // 권한이 있어 처음에는 앱이 내 위치로 자리를 잡는다.
    await expect
      .poll(async () => (await camera(page))[0], { timeout: 20_000 })
      .toBeCloseTo(127.05, 2);
    // 첫 자리 잡기는 남기지 않는다.
    await expect(chip(page)).toHaveCount(0);
    await drag(page);
    const before = await camera(page);
    await button.click();
    await leaves(page, before);
    await expect(chip(page)).toBeVisible();
    await camera(page);
    await chip(page).click();
    await returnsTo(page, before);
    await expect(button).toHaveAttribute('data-follow-mode', 'tracking');
  });
});
