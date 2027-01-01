import { renderedMap, waitForCamera } from '../e2e-live/helpers/mapCamera';
import { expect, test, type Page } from './fixtures';
import { EXPLORE_FEATURE, json, mockRoutes, tripId } from './placeFixtures';
import { mockLocationConsent, mockSkyTrip, SKY_POI, turnPhone } from './skyFixtures';
import { openDayInfo } from './tripUi';

/* 해·달 화면과 보는 방향(docs/design/sky-view.md). 뒤로 가기는 back-navigation.md의 PW-77~PW-87다. */
const WIDTHS = [
  { name: '390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: '1440', viewport: { width: 1440, height: 900 } },
];

const above = (page: Page) =>
  page.evaluate(() => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0);
const panel = (page: Page) => page.getByTestId('sky-panel');
const overlay = (page: Page) => page.getByTestId('sky-overlay');
const reading = (page: Page) => page.getByTestId('sky-reading');
const button = (page: Page, name: string | RegExp) => panel(page).getByRole('button', { name });

async function camera(page: Page) {
  const map = await renderedMap(page);
  await waitForCamera(map);
  return map.evaluate((m) => {
    const { lng, lat } = m.getCenter();
    return [lng, lat, m.getZoom()].map((value) => Number(value.toFixed(3)));
  });
}
const returnsTo = (page: Page, before: number[]) =>
  expect.poll(() => camera(page), { timeout: 20_000 }).toEqual(before);

async function openTrip(page: Page, mobile: boolean) {
  await mockSkyTrip(page);
  await page.goto(`/trips/${tripId}`);
  await expect(page.locator('.maplibregl-canvas').first()).toBeVisible({ timeout: 20_000 });
  if (mobile) await expect(page.getByTestId('trip-detail-panel')).toBeVisible();
}
/** 일정 목록에서 장소 상세를 연다. */
async function openPlace(page: Page) {
  await page.locator('[data-poi-press]').filter({ visible: true }).first().click();
  const row = page.getByTestId('trip-poi-rise-set').filter({ visible: true });
  await expect(row).toHaveAccessibleName(/일출 07:38.*일몰 17:29.*해·달 방향/);
  await row.scrollIntoViewIfNeeded();
  return row;
}

test.describe('해·달 화면', () => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

  for (const { name, ...use } of WIDTHS) {
    test.describe(name, () => {
      test.use(use);
      const mobile = name === '390';

      test('장소 상세에서 열고 한 번에 닫으면 상세와 지도가 그대로다', async ({ page }) => {
        await openTrip(page, mobile);
        const row = await openPlace(page);
        const before = await camera(page);
        const steps = await above(page);
        const closes = {
          back: () => page.goBack(),
          x: () => page.getByTestId('sky-close').click(),
          escape: () => page.keyboard.press('Escape'),
        };
        for (const close of Object.values(closes)) {
          await row.click();
          await expect(panel(page)).toBeVisible();
          await expect.poll(() => above(page)).toBe(steps + 1);
          // 도착 예정 시각으로 열린다.
          await expect(reading(page)).toContainText('07:20');
          await expect(overlay(page)).toHaveAccessibleName(
            /1월 16일 \(토\) 07:20.*남동쪽에서 뜹니다.*남서쪽으로 집니다/,
          );
          // 아래의 상세와 표식은 가려지고 누를 수도 없다.
          await expect(page.getByTestId('place-info-panel')).toBeHidden();
          await close();
          await expect(panel(page)).toHaveCount(0);
          await expect(overlay(page)).toHaveCount(0);
          await expect(row).toBeVisible();
          await expect(row).toBeFocused();
          await expect.poll(() => above(page)).toBe(steps);
          await returnsTo(page, before);
        }
      });

      test('단추를 하나씩 누르면 시각과 그림이 바뀐다', async ({ page }) => {
        await openTrip(page, mobile);
        await (await openPlace(page)).click();
        await expect(reading(page)).toContainText('해 뜨기 18분 전');
        await expect(page.getByTestId('sky-now')).toHaveCount(0);

        await button(page, /^일출 07:38/).click();
        await expect(reading(page)).toContainText('아침 황금 시간해는 남동쪽, 방위 116°, 고도 0°');
        await expect(page.getByTestId('sky-now')).toHaveCount(1);
        await expect(button(page, /^일출 07:38/)).toHaveAttribute('aria-pressed', 'true');
        await button(page, /^남중/).click();
        await expect(reading(page)).toContainText('12:33');
        await button(page, /^황금 시간/).click();
        await expect(reading(page)).toContainText('16:50저녁 황금 시간');
        await button(page, /^일몰/).click();
        await expect(reading(page)).toContainText('17:29');
        await page.getByTestId('sky-arrival').click();
        await expect(reading(page)).toContainText('07:20');
        await expect(page.getByTestId('sky-arrival')).toContainText('일출 18분 전에 도착');

        const slider = panel(page).getByRole('slider', { name: '시각' });
        await slider.fill('1260');
        await expect(reading(page)).toContainText('21:00밤해가 진 지 3시간 31분 뒤');
        await slider.press('ArrowRight');
        await expect(slider).toHaveAttribute('aria-valuetext', /^21:01, 밤/);

        await expect(page.getByTestId('sky-year')).toHaveCount(0);
        await button(page, '한 해 범위').click();
        await expect(page.getByTestId('sky-year')).toHaveCount(1);
        await button(page, '시간대 모두 보기').click();
        await expect(page.getByTestId('sky-table').getByRole('button')).toHaveCount(7);
        await page.getByTestId('sky-table').getByRole('button', { name: /^낮/ }).click();
        await expect(reading(page)).toContainText('08:17');
        await button(page, '시간대 접기').click();
        await expect(page.getByTestId('sky-table')).toHaveCount(0);

        await button(page, '다음 날').click();
        await expect(page.getByTestId('sky-date')).toHaveText('1월 17일 (일)2일차');
        await expect(page.getByTestId('sky-arrival')).toHaveCount(0);
        await button(page, '전날').click();
        await panel(page).getByLabel('날짜 고르기').fill('2027-08-14');
        await expect(page.getByTestId('sky-date')).toHaveText(/8월 14일 \(토\)$/);
        await expect(button(page, /^일출 05:38/)).toBeVisible();

        // 지도를 돌려도 그림이 방위를 따른다.
        const map = await renderedMap(page);
        await map.evaluate((m) => void m.jumpTo({ bearing: 90 }));
        await expect(overlay(page)).toHaveAttribute('data-bearing', '90');
      });

      test('화면을 늦게 받아도 그동안 장소 상세가 보인다', async ({ page }) => {
        await openTrip(page, mobile);
        await renderedMap(page);
        let waiting: (() => void)[] | null = [];
        await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
          if (waiting) await new Promise<void>((resolve) => waiting?.push(resolve));
          await route.fallback();
        });
        const detail = page.getByTestId('place-info-panel');
        await (await openPlace(page)).click();
        await expect.poll(() => waiting?.length).toBeGreaterThan(0);
        await expect(panel(page)).toHaveCount(0);
        await expect(detail).toBeVisible();
        const held = waiting;
        waiting = null;
        held.forEach((go) => go());
        await expect(panel(page)).toBeVisible();
        await page.goBack();
        await expect(panel(page)).toHaveCount(0);
        await expect(detail).toBeVisible();
      });

      if (!mobile) {
        test('화면을 받는 동안 다른 장소를 고르면 앞 장소로 열리지 않는다', async ({ page }) => {
          await openTrip(page, mobile);
          await renderedMap(page);
          let waiting: (() => void)[] | null = [];
          await page.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
            if (waiting) await new Promise<void>((resolve) => waiting?.push(resolve));
            await route.fallback();
          });
          const row = await openPlace(page);
          await row.click();
          await expect.poll(() => waiting?.length).toBeGreaterThan(0);
          await page.locator('[data-poi-press]').filter({ hasText: '안목해변' }).click();
          const detail = page.getByTestId('place-info-panel');
          await expect(detail).toContainText('안목해변');
          const held = waiting;
          waiting = null;
          held.forEach((go) => go());
          // 늦게 열리는 화면이 있으면 이 사이에 열린다.
          await page.waitForTimeout(1_500);
          await expect(panel(page)).toHaveCount(0);
          await row.click();
          await expect(panel(page)).toHaveAccessibleName('해 방향, 안목해변');
        });
      }

      test('화면을 받지 못하면 그 자리에서 알리고 다시 누르면 열린다', async ({ page }) => {
        await openTrip(page, mobile);
        await renderedMap(page);
        const blocked = (url: URL) => /\/_next\/static\/chunks\/.*\.js$/.test(url.pathname);
        await page.route(blocked, (route) => route.abort());
        const row = await openPlace(page);
        await row.click();
        await expect(page.getByTestId('sky-load-failed')).toBeVisible();
        await expect(page.getByTestId('place-info-panel')).toBeVisible();
        await expect(page.locator('.maplibregl-canvas').first()).toBeVisible();
        await expect.poll(() => above(page)).toBe(1);
        await page.unroute(blocked);
        await row.click();
        await expect(panel(page)).toBeVisible();
        await page.goBack();
        await expect(panel(page)).toHaveCount(0);
        await expect(page.getByTestId('sky-load-failed')).toHaveCount(0);
      });

      test('날짜를 자판으로 쓰는 동안 그림은 앞의 날짜에 머문다', async ({ page }) => {
        await openTrip(page, mobile);
        await (await openPlace(page)).click();
        const input = panel(page).getByLabel('날짜 고르기');
        const shownDate = page.getByTestId('sky-date');
        await expect(input).toHaveAttribute('max', '2099-12-31');
        // 브라우저가 정한 칸 순서(월, 일, 연)대로 쓴다.
        await input.focus();
        await page.keyboard.type('0814');
        await expect(shownDate).toContainText('8월 14일');
        await page.keyboard.type('202');
        await expect(shownDate).toHaveText(/^8월 14일 \(토\)/);
        await page.keyboard.type('8');
        await expect(shownDate).toHaveText('2028년 8월 14일 (월)');
        await expect(input).toHaveValue('2028-08-14');
        // 범위 밖은 받지 않고, 떠나면 앞의 날짜로 돌아간다.
        await input.fill('2150-08-14');
        await expect(shownDate).toHaveText('2028년 8월 14일 (월)');
        await input.blur();
        await expect(input).toHaveValue('2028-08-14');
        await input.fill('2099-12-31');
        await expect(button(page, '다음 날')).toBeDisabled();
      });

      test('시각 막대를 움직이는 동안에는 위의 글을 또 읽지 않는다', async ({ page }) => {
        await openTrip(page, mobile);
        await (await openPlace(page)).click();
        await expect(reading(page)).toHaveAttribute('aria-live', 'polite');
        await panel(page).getByRole('slider', { name: '시각' }).press('ArrowRight');
        await expect(reading(page)).toHaveAttribute('aria-live', 'off');
        await button(page, /^일몰/).click();
        await expect(reading(page)).toHaveAttribute('aria-live', 'polite');
      });

      test('한 해 범위의 날짜 글자는 해와 방향선, 시각에 가리지 않는다', async ({ page }) => {
        await openTrip(page, mobile);
        await (await openPlace(page)).click();
        await button(page, '한 해 범위').click();
        const dates = overlay(page).getByTestId('sky-year-date');
        for (const date of ['2027-01-16', '2027-04-20', '2027-06-21', '2027-08-14', '2027-12-22'])
          for (const minute of [540, 750, 1000]) {
            await panel(page).getByLabel('날짜 고르기').fill(date);
            await panel(page).getByRole('slider', { name: '시각' }).fill(String(minute));
            await expect(dates, `${date} ${minute}`).toHaveCount(2);
            const covered = await overlay(page).evaluate((svg) => {
              const box = (node: Element) => node.getBoundingClientRect();
              const middle = (node: Element) => {
                const { x, y, width, height } = box(node);
                return [x + width / 2, y + height / 2] as const;
              };
              const sun = svg.querySelector('[data-testid=sky-now]');
              const marks = [...svg.querySelectorAll('rect'), ...(sun ? [sun] : [])].map(box);
              if (sun) {
                const [x, y] = middle(sun);
                const [px, py] = middle(svg.querySelector('circle[fill="#e00b41"]') as Element);
                for (let i = 0; i <= 60; i++)
                  marks.push(new DOMRect(px + ((x - px) * i) / 60, py + ((y - py) * i) / 60, 0, 0));
              }
              return [...svg.querySelectorAll('[data-testid=sky-year-date]')].flatMap((node) => {
                const label = box(node);
                return marks.some(
                  (mark) =>
                    mark.left < label.right &&
                    label.left < mark.right &&
                    mark.top < label.bottom &&
                    label.top < mark.bottom,
                )
                  ? [node.textContent]
                  : [];
              });
            });
            expect(covered, `${date} ${minute}`).toEqual([]);
          }
      });

      test('달로 바꾸면 달의 모양과 시각이 나온다', async ({ page }) => {
        await openTrip(page, mobile);
        await (await openPlace(page)).click();
        await page.getByTestId('sky-body').click();
        await expect(panel(page)).toHaveAccessibleName('달 방향, 정동진');
        const moon = page.getByTestId('sky-moon');
        await expect(moon).toContainText('상현달');
        await expect(moon).toContainText(/밝은 면\d+%월령\d+\.\d일거리3\d\d,\d{3}km/);
        await expect(moon).toContainText('다음 보름1월 22일 (금) 21:17');
        // 이름이 길어도 정보는 달 그림의 옆에 온다.
        await panel(page).getByRole('slider', { name: '시각' }).fill('1200');
        await expect(moon).toContainText('차오르는 달');
        const [picture, facts] = await Promise.all(
          ['svg', 'dl'].map((part) => moon.locator(part).first().boundingBox()),
        );
        expect(facts!.x).toBeGreaterThan(picture!.x + picture!.width);
        await expect(button(page, '한 해 범위')).toHaveCount(0);
        // 월몰이 자정을 넘기는 날
        await expect(moon).toContainText(/이날 뜬 달은 다음 날 \d\d:\d\d에 집니다/);
        await page.getByTestId('sky-body').click();
        await expect(panel(page)).toHaveAccessibleName('해 방향, 정동진');
      });

      test('누르는 자리는 48px이고 글자 200%에서도 옆으로 넘치지 않는다', async ({ page }) => {
        await openTrip(page, mobile);
        await (await openPlace(page)).click();
        await button(page, '시간대 모두 보기').click();
        for (const scale of ['100%', '200%']) {
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size;
          }, scale);
          const small = await panel(page).evaluate((node) =>
            [...node.querySelectorAll<HTMLElement>('button:not([data-slot=detail-sheet-handle])')]
              .map((item) => ({ name: item.textContent, box: item.getBoundingClientRect() }))
              .filter(({ box }) => box.height < 47.5 || box.width < 47.5)
              .map(({ name: text, box }) => [text, box.width, box.height]),
          );
          expect(small).toEqual([]);
          const over = await panel(page).evaluate((node) => {
            const body = node.querySelector('[data-slot=detail-sheet-body]')!;
            return body.scrollWidth - body.clientWidth;
          });
          expect(over).toBeLessThanOrEqual(0);
        }
      });

      test('일자 팝업에서 열면 닫은 뒤 그 일자로 돌아온다', async ({ page }) => {
        await openTrip(page, mobile);
        const info = await openDayInfo(page);
        const row = info.getByTestId('trip-day-rise-set');
        await expect(row).toContainText('정동진 기준');
        await row.click();
        await expect(panel(page)).toBeVisible();
        await expect(info).toHaveCount(0);
        if (mobile) await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
        await expect(overlay(page)).toBeVisible();
        await page.goBack();
        await expect(panel(page)).toHaveCount(0);
        await expect(page.getByTestId('trip-detail-panel')).toBeVisible();
        await expect(page.getByTestId('trip-day-info').first()).toBeFocused();
      });

      test('일정에 없는 장소의 상세에서도 오늘의 해를 본다', async ({ page }) => {
        await mockRoutes(page);
        await page.goto('/map');
        const marker = page.locator(
          `.explore-map-marker[data-interaction-id="feature:${EXPLORE_FEATURE.feature_id}"]`,
        );
        await expect(marker).toBeVisible({ timeout: 20_000 });
        await camera(page);
        await marker.click();
        await page.getByRole('button', { name: '상세보기' }).click();
        const row = page.getByTestId('feature-rise-set');
        await expect(row).toContainText('오늘');
        await row.click();
        await expect(panel(page)).toBeVisible();
        await expect(marker).toBeHidden();
        await page.goBack();
        await expect(panel(page)).toHaveCount(0);
        await expect(page.getByTestId('feature-detail-modal')).toBeVisible();
        await page.goBack();
        await expect(page.getByTestId('feature-map-popup')).toBeVisible();
      });
    });
  }

  test.describe('보는 방향', () => {
    test.use({
      ...WIDTHS[0]!,
      // 크롬도 방향 센서에 이 권한을 쓴다.
      permissions: ['geolocation', 'accelerometer', 'gyroscope', 'magnetometer'],
      geolocation: { latitude: SKY_POI.feature.coord.lat, longitude: SKY_POI.feature.coord.lon },
    });

    test('해·달 화면에서 켜면 해까지 도는 각도를 알린다', async ({ page }) => {
      // 지도를 여러 번 연다.
      test.setTimeout(90_000);
      await mockLocationConsent(page);
      await page.addInitScript(() => {
        const live = new Set<unknown>();
        const sensor = /^deviceorientation/;
        const { addEventListener: add, removeEventListener: remove } = window;
        window.addEventListener = function (this: Window, ...args: Parameters<typeof add>) {
          if (sensor.test(args[0])) live.add(args[0]);
          return add.apply(this, args);
        };
        window.removeEventListener = function (this: Window, ...args: Parameters<typeof remove>) {
          if (sensor.test(args[0])) live.delete(args[0]);
          return remove.apply(this, args);
        };
        Object.assign(window, { liveSensors: () => live.size });
      });
      const sensors = () =>
        page.evaluate(() => (window as unknown as { liveSensors: () => number }).liveSensors());
      await openTrip(page, true);
      await (await openPlace(page)).click();
      await button(page, /^일출 07:38/).click();
      const toggle = page.getByTestId('sky-heading-toggle');
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      expect(await sensors()).toBe(0);

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      expect(await sensors()).toBe(2);
      // 해의 방위 116°. 나침반은 자북 기준이라 편각(약 -8.7°)만큼 뺀 값이 진북 기준이다.
      await turnPhone(page, 92.7);
      await expect(page.getByTestId('sky-turn')).toHaveText(/^해까지 오른쪽으로 3[23]°$/);
      await expect(page.getByTestId('sky-heading')).toHaveAttribute('transform', /^rotate\(8[34]/);

      await expect(page.getByTestId('sky-at-place')).toBeVisible();

      // 화면이 가려지면 멈추고, 돌아오면 다시 듣는다.
      const hide = (hidden: boolean) =>
        page.evaluate((value) => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
          document.dispatchEvent(new Event('visibilitychange'));
        }, hidden);
      await hide(true);
      expect(await sensors()).toBe(0);
      await hide(false);
      expect(await sensors()).toBe(2);

      await page.goBack();
      await expect(panel(page)).toHaveCount(0);
      expect(await sensors()).toBe(0);
      // 켠 값은 남지만 내 위치가 없어 지도에 그릴 것이 없으므로 꺼진 모습이다.
      const heading = page.getByTestId('map-heading');
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      await page.reload();
      await expect(heading).toHaveAttribute('aria-pressed', 'false', { timeout: 20_000 });
      // 한 번 누르면 위치를 찾아 바로 그린다.
      await expect(page.getByTestId('heading-cone')).toHaveCount(0);
      await page.getByTestId('trip-view-switch').click();
      await heading.click();
      await expect(heading).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
      await expect(page.getByTestId('heading-cone')).toHaveCount(1);
      // 켠 값은 기기에 남아, 내 위치를 다시 찾으면 함께 켜진다.
      await page.reload();
      await page.getByTestId('trip-view-switch').click();
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      await page.getByTestId('map-my-location').click();
      await expect(heading).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
      await expect(page.getByTestId('heading-cone')).toHaveCount(1);
      await heading.click();
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('heading-cone')).toHaveCount(0);
    });

    test('탐색 지도에서 새로 고쳐 저절로 잡은 위치에도 부채꼴과 단추가 함께 켜지고 꺼진다', async ({
      page,
    }) => {
      await mockRoutes(page);
      await mockLocationConsent(page);
      await page.goto('/map');
      const heading = page.getByTestId('map-heading');
      const cone = page.getByTestId('heading-cone');
      // 들어오며 잡은 위치가 있으면 따로 찾지 않고 그 점에 그린다.
      await expect(page.getByTestId('map-center-state')).toHaveAttribute('data-resolved', 'true', {
        timeout: 20_000,
      });
      await heading.click();
      await expect(heading).toHaveAttribute('aria-pressed', 'true');
      await expect(cone).toHaveCount(1);
      await page.reload();
      await expect(cone).toHaveCount(1, { timeout: 20_000 });
      await expect(heading).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('map-my-location')).toHaveAttribute('data-follow-mode', 'off');
      await heading.click();
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      await expect(cone).toHaveCount(0);
    });

    test('위치 동의를 취소하면 켠 값을 남기지 않는다', async ({ page }) => {
      await json(page, /.*\/users\/me\/consents$/, () => []);
      await openTrip(page, true);
      await page.getByTestId('trip-view-switch').click();
      const heading = page.getByTestId('map-heading');
      const stored = () => page.evaluate(() => localStorage.getItem('pinvi.map.heading.v1'));
      await heading.click();
      const consent = page.getByTestId('location-consent-dialog');
      await consent.getByRole('button', { name: '취소' }).click();
      await expect(consent).toHaveCount(0);
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      expect(await stored()).toBe('off');
    });

    test('위치를 찾지 못하면 켠 값을 남기지 않아 내 위치만 눌러서는 켜지지 않는다', async ({
      page,
      context,
    }) => {
      const sensors = ['accelerometer', 'gyroscope', 'magnetometer'];
      await context.clearPermissions();
      await context.grantPermissions(sensors);
      await mockLocationConsent(page);
      await openTrip(page, true);
      await page.getByTestId('trip-view-switch').click();
      const heading = page.getByTestId('map-heading');
      await heading.click();
      await expect(page.getByTestId('my-location-error')).toContainText('위치 권한이 거부');
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      await context.grantPermissions([...sensors, 'geolocation']);
      await page.getByTestId('map-my-location').click();
      await expect(page.getByTestId('map-my-location')).toHaveAttribute(
        'data-follow-ready',
        'true',
        { timeout: 20_000 },
      );
      await expect(heading).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByTestId('heading-cone')).toHaveCount(0);
    });

    test('내 위치가 장소 둘레에 보이면 그 점에, 멀면 장소에 방향을 그린다', async ({
      page,
      context,
    }) => {
      await mockLocationConsent(page);
      await openTrip(page, true);
      const row = await openPlace(page);
      await page.getByTestId('map-my-location').click();
      await expect(page.getByTestId('map-my-location')).toHaveAttribute(
        'data-follow-ready',
        'true',
        {
          timeout: 20_000,
        },
      );
      await row.click();
      const toggle = page.getByTestId('sky-heading-toggle');
      await toggle.click();
      // 권한을 확인한 뒤에 듣기 시작한다. 그 전에 보낸 값은 받지 못한다.
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await turnPhone(page, 92.7);
      await expect(page.getByTestId('sky-turn')).toBeVisible();
      await expect(page.getByTestId('heading-cone')).toBeVisible();
      await expect(page.getByTestId('sky-heading')).toHaveCount(0);
      await expect(page.getByTestId('sky-at-place')).toHaveCount(0);

      await context.setGeolocation({ latitude: 37.75, longitude: 128.9 });
      await expect(page.getByTestId('sky-at-place')).toBeVisible();
      await turnPhone(page, 92.7);
      await expect(page.getByTestId('sky-heading')).toBeVisible();
      await expect(page.locator('.pinvi-heading-cone')).toBeHidden();
    });

    test('센서가 답하지 않으면 까닭을 알린다', async ({ page }) => {
      await openTrip(page, true);
      await (await openPlace(page)).click();
      await page.getByTestId('sky-heading-toggle').click();
      await expect(panel(page).getByText(/방향을 아직 읽지 못했습니다/)).toBeVisible();
    });
  });

  test.describe('보는 방향 권한', () => {
    test.use({ ...WIDTHS[0]!, permissions: [] });
    test('막혀 있으면 단추는 그대로 두고 까닭을 알린다', async ({ page }) => {
      await openTrip(page, true);
      await (await openPlace(page)).click();
      const toggle = page.getByTestId('sky-heading-toggle');
      await toggle.click();
      await expect(panel(page).getByText(/방향 센서 권한이 꺼져 있습니다/)).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    });
  });

  test('나침반이 없는 PC에는 보는 방향 단추가 없다', async ({ page }) => {
    await openTrip(page, false);
    await expect(page.getByTestId('map-my-location')).toBeVisible();
    await expect(page.getByTestId('map-heading')).toHaveCount(0);
    await (await openPlace(page)).click();
    await expect(page.getByTestId('sky-heading-toggle')).toHaveCount(0);
  });
});
