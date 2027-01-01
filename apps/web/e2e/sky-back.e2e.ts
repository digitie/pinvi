import { renderedMap, waitForCamera } from '../e2e-live/helpers/mapCamera';
import { expect, test, type Page } from './fixtures';
import { EXPLORE_FEATURE, json, mockRoutes, tripId } from './placeFixtures';
import { mockLocationConsent, mockSkyTrip, turnPhone } from './skyFixtures';
import { openDayInfo } from './tripUi';

/*
 * 해·달 화면의 모든 상태에서 뒤로 가기, X, Escape, 아래로 밀기, 앞으로 가기, 새로 고침을 본다.
 * 표는 docs/design/back-navigation.md PW-77~PW-87이다.
 */
const WIDTHS = [
  {
    name: '390',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ['geolocation', 'accelerometer', 'gyroscope', 'magnetometer'],
  },
  { name: '1440', viewport: { width: 1440, height: 900 }, permissions: ['geolocation'] },
];

const above = (page: Page) =>
  page.evaluate(() => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0);
const panel = (page: Page) => page.getByTestId('sky-panel');
const button = (page: Page, name: string | RegExp) => panel(page).getByRole('button', { name });
const shown = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });

async function camera(page: Page) {
  const map = await renderedMap(page);
  await waitForCamera(map);
  return map.evaluate((m) => {
    const { lng, lat } = m.getCenter();
    return [lng, lat, m.getZoom()] as const;
  });
}
/** 처음 자리 잡기가 끝난 지도. 뒤늦게 온 자료로 한 번 더 맞추기도 한다. */
async function settled(page: Page) {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = (await camera(page)).map((value) => value.toFixed(4)).join();
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [700], timeout: 20_000 },
    )
    .toBe(true);
  return camera(page);
}
const returnsTo = async (page: Page, before: readonly [number, number, number]) => {
  const near = before.map((value, i) => expect.closeTo(value, i === 2 ? 1 : 3));
  await expect.poll(() => camera(page), { timeout: 20_000 }).toEqual(near);
};

const back = (page: Page) => page.goBack();
const x = (page: Page) => page.getByTestId('sky-close').click();
const escape = (page: Page) => page.keyboard.press('Escape');
async function swipeDown(page: Page) {
  const box = (await panel(page).boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y == null ? [] : [{ x: 60, y }],
    });
  const from = box.y + 24;
  await touch('touchStart', from);
  for (let i = 1; i <= 10; i += 1) {
    await touch('touchMove', from + i * 33);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
}

/** 앞 페이지로 둘 여행 목록 */
async function openTrips(page: Page) {
  await json(page, /.*\/trips(\?.*)?$/, () => []);
  await mockLocationConsent(page);
  await page.goto('/trips');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
/** 앞 페이지가 있는 여행 화면 */
async function openTrip(page: Page) {
  await mockSkyTrip(page);
  await openTrips(page);
  await page.goto(`/trips/${tripId}`);
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-poi-press]').filter({ visible: true }).first()).toBeVisible();
}
async function openPlace(page: Page) {
  await page.locator('[data-poi-press]').filter({ visible: true }).first().click();
  const row = shown(page, 'trip-poi-rise-set');
  await row.scrollIntoViewIfNeeded();
  return row;
}
async function openSky(page: Page) {
  await openTrip(page);
  const row = await openPlace(page);
  const before = await settled(page);
  await expect.poll(() => above(page)).toBe(1);
  await row.click();
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => above(page)).toBe(2);
  return { row, before };
}

test.describe('해·달 화면의 뒤로 가기', () => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');
  test.setTimeout(90_000);

  for (const { name, ...use } of WIDTHS) {
    test.describe(name, () => {
      test.use({ ...use, geolocation: { latitude: 37.75, longitude: 128.9 } });
      const mobile = name === '390';
      const closes = {
        '뒤로 가기': back,
        X: x,
        Escape: escape,
        ...(mobile && { 밀기: swipeDown }),
      };

      /** 같은 화면의 보기만 바꾸는 것. 기록하지 않으므로 어느 것 뒤에도 한 번에 닫힌다. */
      const views: Record<string, (page: Page) => Promise<unknown>> = {
        '달로 바꿈': (page) => page.getByTestId('sky-body').click(),
        '날짜를 옮김': async (page) => {
          await button(page, '다음 날').click();
          await button(page, '전날').click();
          await button(page, '전날').click();
          await button(page, '지금').click();
        },
        '달력으로 날짜를 고름': (page) => panel(page).getByLabel('날짜 고르기').fill('2027-08-14'),
        '시각을 끌고 고름': async (page) => {
          await panel(page).getByRole('slider').fill('1200');
          await button(page, /^일몰/).click();
        },
        '한 해 범위를 켬': (page) => button(page, '한 해 범위').click(),
        '시간대 표를 폄': (page) => button(page, '시간대 모두 보기').click(),
        '지도를 끌고 돌림': async (page) => {
          const map = await renderedMap(page);
          await map.evaluate((m) => void m.jumpTo({ center: [129.1, 37.7], zoom: 12 }));
        },
      };
      if (mobile) {
        views['보는 방향을 켬'] = async (page) => {
          const toggle = page.getByTestId('sky-heading-toggle');
          await toggle.click();
          // 권한을 확인한 뒤에 듣기 시작한다. 그 전에 보낸 값은 받지 못한다.
          await expect(toggle).toHaveAttribute('aria-pressed', 'true');
          await turnPhone(page, 90);
          await expect(page.getByTestId('sky-turn')).toBeVisible();
        };
        views['센서 안내가 뜸'] = async (page) => {
          await page.getByTestId('sky-heading-toggle').click();
          await expect(panel(page).getByText(/방향을 아직 읽지 못했습니다/)).toBeVisible();
        };
      }
      for (const [state, prepare] of Object.entries(views)) {
        test(`${state} 뒤에도 한 번에 닫히고 상세, 지도, 초점이 열기 전으로 돌아간다`, async ({
          page,
        }) => {
          const { row, before } = await openSky(page);
          for (const [how, close] of Object.entries(closes)) {
            await test.step(how, async () => {
              if (!(await panel(page).isVisible())) await row.click();
              if (await page.getByTestId('sky-heading-toggle').isVisible()) {
                const toggle = page.getByTestId('sky-heading-toggle');
                if ((await toggle.getAttribute('aria-pressed')) === 'true') await toggle.click();
              }
              await prepare(page);
              await expect.poll(() => above(page)).toBe(2);
              await close(page);
              await expect(panel(page)).toHaveCount(0);
              await expect(row).toBeVisible();
              await expect(row).toBeFocused();
              await expect.poll(() => above(page)).toBe(1);
              await returnsTo(page, before);
            });
          }
        });
      }

      test('닫은 화면은 앞으로 가기로 되살아나지 않고, 상세까지 닫으면 앞 페이지로 나간다', async ({
        page,
      }) => {
        const { row, before } = await openSky(page);
        await back(page);
        await expect(panel(page)).toHaveCount(0);
        await page.goForward({ waitUntil: 'commit', timeout: 1_000 }).catch(() => undefined);
        await expect(panel(page)).toHaveCount(0);
        await expect(row).toBeVisible();
        await returnsTo(page, before);
        await expect.poll(() => above(page)).toBe(1);
        await back(page);
        await expect(page.getByTestId('place-info-panel')).toHaveCount(0);
        await expect.poll(() => above(page)).toBe(0);
        await back(page);
        await expect(page).toHaveURL(/\/trips$/);
      });

      test('연 채 새로 고치면 여행이 처음 모습으로 열리고 한 번에 나간다', async ({ page }) => {
        await openSky(page);
        await page.reload();
        await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
        await expect(panel(page)).toHaveCount(0);
        await expect(page.getByTestId('place-info-panel')).toHaveCount(0);
        await expect.poll(() => above(page)).toBe(0);
        await back(page);
        await expect(page).toHaveURL(/\/trips$/);
      });

      test('지도 종류 메뉴는 메뉴만 닫힌다', async ({ page }) => {
        const { before } = await openSky(page);
        const menu = page.getByRole('dialog', { name: '지도 종류' });
        for (const close of [back, escape]) {
          await page.getByRole('button', { name: '지도 종류' }).click();
          await expect(menu).toBeVisible();
          await expect.poll(() => above(page)).toBe(3);
          await close(page);
          await expect(menu).toHaveCount(0);
          await expect(panel(page)).toBeVisible();
          await expect.poll(() => above(page)).toBe(2);
        }
        await back(page);
        await expect(panel(page)).toHaveCount(0);
        await returnsTo(page, before);
      });

      test('일자 팝업에서 열면 어떻게 닫아도 그 일자와 지도로 돌아온다', async ({ page }) => {
        await openTrip(page);
        const before = await settled(page);
        for (const close of Object.values(closes)) {
          await (await openDayInfo(page)).getByTestId('trip-day-rise-set').click();
          await expect(panel(page)).toBeVisible();
          // 사라지는 팝업이 남아 있으면 바로 누른 Escape를 가로챈다.
          expect(await page.getByTestId('trip-day-info-popover').count()).toBe(0);
          await expect.poll(() => above(page)).toBe(1);
          await close(page);
          await expect(panel(page)).toHaveCount(0);
          await expect(page.getByTestId('trip-day-info-popover')).toHaveCount(0);
          await expect(page.getByTestId('trip-day-info').first()).toBeFocused();
          await returnsTo(page, before);
          await expect.poll(() => above(page)).toBe(0);
        }
        await back(page);
        await expect(page).toHaveURL(/\/trips$/);
      });

      test('탐색 지도의 장소에서 열면 상세, 미리보기, 처음 지도 순서로 돌아간다', async ({
        page,
        context,
      }) => {
        // 권한이 있으면 탐색 지도는 내 위치에서 열린다.
        await context.setGeolocation({ latitude: 37.5665, longitude: 126.978 });
        await mockRoutes(page);
        await openTrips(page);
        await page.goto('/map');
        const marker = page.locator(
          `.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
        );
        await expect(marker).toBeVisible({ timeout: 20_000 });
        const first = await settled(page);
        await marker.click();
        const detail = page.getByRole('button', { name: '상세보기' });
        await expect(detail).toBeVisible();
        await detail.click();
        const row = page.getByTestId('feature-rise-set');
        await expect(row).toBeVisible();
        const before = await settled(page);
        for (const close of Object.values(closes)) {
          await row.click();
          await expect(panel(page)).toBeVisible();
          await expect.poll(() => above(page)).toBe(3);
          await close(page);
          await expect(panel(page)).toHaveCount(0);
          await expect(row).toBeFocused();
          await returnsTo(page, before);
          await expect.poll(() => above(page)).toBe(2);
        }
        await back(page);
        await expect(page.getByTestId('feature-map-popup')).toBeVisible();
        await expect.poll(() => above(page)).toBe(1);
        await back(page);
        await expect(page.getByTestId('feature-map-popup')).toHaveCount(0);
        await returnsTo(page, first);
        await expect.poll(() => above(page)).toBe(0);
        await back(page);
        await expect(page).toHaveURL(/\/trips$/);
      });

      if (mobile) {
        test('크게 펼친 화면은 뒤로 가기와 Escape에 먼저 줄고, X는 바로 닫는다', async ({
          page,
        }) => {
          const { row, before } = await openSky(page);
          for (const close of [back, escape]) {
            if (!(await panel(page).isVisible())) await row.click();
            await page.getByRole('button', { name: '상세 크게 보기' }).click();
            await expect(panel(page)).toHaveAttribute('data-expanded', 'true');
            await expect.poll(() => above(page)).toBe(3);
            await close(page);
            await expect(panel(page)).toHaveAttribute('data-expanded', 'false');
            await expect.poll(() => above(page)).toBe(2);
            await close(page);
            await expect(panel(page)).toHaveCount(0);
            await returnsTo(page, before);
          }
          await row.click();
          await page.getByRole('button', { name: '상세 크게 보기' }).click();
          await expect.poll(() => above(page)).toBe(3);
          await x(page);
          await expect(panel(page)).toHaveCount(0);
          await expect(row).toBeVisible();
          await returnsTo(page, before);
          await expect.poll(() => above(page)).toBe(1);
        });
      } else {
        test('연 채 내 위치로 옮기면 뒤로 가기가 지도를 먼저 되돌리고, X는 한 번에 닫는다', async ({
          page,
        }) => {
          const { row, before } = await openSky(page);
          for (const close of [back, x]) {
            if (!(await panel(page).isVisible())) await row.click();
            await expect.poll(() => above(page)).toBe(2);
            const place = await settled(page);
            await page.getByTestId('map-my-location').click();
            await expect.poll(() => above(page), { timeout: 20_000 }).toBe(3);
            await close(page);
            if (close === back) {
              await returnsTo(page, place);
              await expect(panel(page)).toBeVisible();
              await back(page);
            }
            await expect(panel(page)).toHaveCount(0);
            await returnsTo(page, before);
            await expect.poll(() => above(page)).toBe(1);
          }
        });

        test('연 채 옆 일정에서 다른 장소를 고르면 해·달 화면은 닫히고 그 장소가 열린다', async ({
          page,
        }) => {
          await openTrip(page);
          const first = await settled(page);
          await (await openPlace(page)).click();
          await expect(panel(page)).toBeVisible();
          await page.locator('[data-poi-press]').filter({ hasText: '안목해변' }).click();
          await expect(panel(page)).toHaveCount(0);
          await expect(page.getByTestId('place-info-panel')).toContainText('안목해변');
          const map = await renderedMap(page);
          await expect
            .poll(() => map.evaluate((m) => Math.abs(m.getCenter().lng - 128.947) < 0.05))
            .toBe(true);
          await expect.poll(() => above(page)).toBe(1);
          await back(page);
          await expect(page.getByTestId('place-info-panel')).toHaveCount(0);
          await returnsTo(page, first);
        });

        test('연 채 옆 일정의 날씨 팝업에서 다시 열면 그 줄의 장소로 바뀌고 한 번에 닫힌다', async ({
          page,
        }) => {
          const { before } = await openSky(page);
          await button(page, '다음 날').click();
          await page.getByRole('button', { name: '2일차 날씨·일출일몰', exact: true }).click();
          await shown(page, 'trip-day-rise-set').click();
          await expect(panel(page)).toHaveAccessibleName('해 방향, 안목해변');
          await expect(page.getByTestId('sky-date')).toHaveText('1월 17일 (일)2일차');
          await expect.poll(() => above(page)).toBe(2);
          await back(page);
          await expect(panel(page)).toHaveCount(0);
          await expect(page.getByTestId('place-info-panel')).toBeVisible();
          await returnsTo(page, before);
        });
      }
    });
  }

  test.describe('보는 방향 권한을 막은 휴대폰', () => {
    test.use({ ...WIDTHS[0]!, permissions: [] });
    test('안내가 떠 있어도 한 번에 닫힌다', async ({ page }) => {
      const { row, before } = await openSky(page);
      await page.getByTestId('sky-heading-toggle').click();
      await expect(panel(page).getByText(/방향 센서 권한이 꺼져/)).toBeVisible();
      await expect.poll(() => above(page)).toBe(2);
      await back(page);
      await expect(panel(page)).toHaveCount(0);
      await expect(row).toBeFocused();
      await returnsTo(page, before);
    });
  });
});
