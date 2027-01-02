import { expect, test, type Locator, type Page } from './fixtures';
import { json, mockRoutes, POI, tripId, TRIP_VIEW } from './placeFixtures';
import { mockTripUser } from './tripUser';

/* 내 차(현대자동차 블루링크) — 모두 가짜 응답이다. */

const NOW = new Date('2026-07-01T09:00:00+09:00');
const AT = '2026-07-01T08:12:00+09:00';
const carId = '88888888-8888-4888-8888-888888888881';
const otherId = '88888888-8888-4888-8888-888888888882';
const OFF = {
  low_fuel: false,
  tire_pressure: false,
  lamp: false,
  smart_key_battery: false,
  washer_fluid: false,
  brake_oil: false,
  engine_oil: false,
  incomplete: false,
};
const EV = {
  vehicle_id: carId,
  name: '시험 전기차',
  kind: 'ev',
  is_primary: true,
  fuel_type: null,
  range: { km: 312, at: AT },
  odometer: { km: 12_480, at: AT },
  battery: { percent: 74, at: AT },
  charging: { state: 'unplugged', at: AT },
  warnings: OFF,
  unread: [] as string[],
  not_registered: false,
};
const GAS = {
  ...EV,
  vehicle_id: otherId,
  name: '시험 휘발유차',
  kind: 'gas',
  is_primary: false,
  fuel_type: 'gasoline',
  range: { km: 430, at: AT },
  battery: null,
  charging: null,
  warnings: { ...OFF, washer_fluid: true },
};
type Car = Omit<
  typeof EV,
  'fuel_type' | 'range' | 'odometer' | 'battery' | 'charging' | 'warnings'
> & {
  fuel_type: string | null;
  range: typeof EV.range | null;
  odometer: typeof EV.odometer | null;
  battery: typeof EV.battery | null;
  charging: typeof EV.charging | null;
  warnings: Record<string, boolean | null>;
};
interface State {
  state: 'not_connected' | 'active' | 'expired';
  problem: null | 'unavailable' | 'refused' | 'consent';
  read_at: string | null;
  reading: boolean;
  cars: Car[];
}
const active = (...cars: Car[]): State => ({
  state: 'active',
  problem: null,
  read_at: AT,
  reading: false,
  cars,
});
const NONE: State = {
  state: 'not_connected',
  problem: null,
  read_at: null,
  reading: false,
  cars: [],
};

const WIDTHS = [
  { name: '390', width: 390, height: 844 },
  { name: '1440', width: 1440, height: 900 },
];
/** 다른 탭에 다녀온 것처럼 알린다. */
const comeBack = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
const above = (page: Page) =>
  page.evaluate(() => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0);

/** 허용한 계정으로 바꾼다. 뒤에 건 경로가 먼저 답한다. */
const large = (page: Page) => page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
/** 단추가 상자(없으면 화면)의 좌우를 벗어나지 않는다. */
async function inside(page: Page, button: Locator, box?: Locator) {
  await expect(button).toBeVisible();
  const outer = (await box?.boundingBox()) ?? { x: 0, width: page.viewportSize()!.width };
  const inner = (await button.boundingBox())!;
  expect(inner.x).toBeGreaterThanOrEqual(outer.x);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
}

async function allow(page: Page, over: Record<string, unknown> = {}) {
  await page.route('**/auth/me', async (route) =>
    route.fulfill({
      json: {
        data: {
          user_id: '22222222-2222-4222-8222-222222222222',
          email: 'sample@example.com',
          nickname: '시험 사용자',
          avatar_url: null,
          status: 'active',
          roles: ['user'],
          email_verified_at: '2026-06-01T09:00:00+09:00',
          has_password: true,
          my_car: true,
          ...over,
        },
      },
    }),
  );
}

/** 내 차 API. 부른 순서를 `calls`에 남긴다. */
async function mockCar(page: Page, initial: State) {
  /** `fail`에 넣은 상태 코드를 차례로 먼저 준다. */
  const box = {
    state: initial,
    calls: [] as string[],
    fail: [] as number[],
    revoked: true,
    /** 다음 한 번의 답을 이 약속이 끝날 때까지 미룬다. */
    hold: null as Promise<void> | null,
  };
  await allow(page);
  await page.route(
    (url) => url.port === '12801' && url.pathname.startsWith('/users/me/car'),
    async (route, request) => {
      const path = new URL(request.url()).pathname.replace('/users/me/car', '');
      box.calls.push(`${request.method()} ${path}`);
      const status = box.fail.shift();
      const answer = box.state;
      const { hold } = box;
      if (hold) {
        box.hold = null;
        await hold;
        return route.fulfill({ json: { data: answer } });
      }
      if (status)
        return route.fulfill({
          status,
          json: { error: { code: 'FAILED', message: '방금 읽었습니다.' } },
        });
      const body = request.postDataJSON() as Record<string, unknown> | null;
      if (request.method() === 'DELETE') {
        box.state = NONE;
        return route.fulfill({ json: { data: { revoked: box.revoked } } });
      }
      if (path === '/connect') {
        return route.fulfill({
          json: { data: { authorize_url: new URL('/legal/privacy', page.url()).href } },
        });
      }
      if (path === '/complete') {
        if (body?.connect !== 'once')
          return route.fulfill({
            status: 409,
            json: { error: { code: 'CAR_LINK_EXPIRED', message: '연결 시간이 지났습니다.' } },
          });
        box.state = active(EV);
        return route.fulfill({
          json: { data: { ...box.state, previous_revoked: box.revoked } },
        });
      }
      if (request.method() === 'PATCH') {
        const id = path.split('/').at(-1);
        box.state = {
          ...box.state,
          cars: box.state.cars.map((car) => ({
            ...car,
            ...(body?.is_primary ? { is_primary: car.vehicle_id === id } : {}),
            ...('fuel_type' in (body ?? {}) && car.vehicle_id === id
              ? { fuel_type: body!.fuel_type as string | null }
              : {}),
          })),
        };
      }
      return route.fulfill({ json: { data: box.state } });
    },
  );
  return box;
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await json(page, /.*\/auth\/refresh$/, () => ({}));
});

test('허용하지 않은 계정에는 메뉴도 화면도 없고 내 차 API를 부르지 않는다', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/users/me/car')) calls.push(request.url());
  });
  await mockRoutes(page);
  await json(page, /.*\/trips(\?.*)?$/, () => []);
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  await page.goto('/settings');
  await expect(page.locator('main a[href="/settings/dsr"]').first()).toBeVisible();
  await expect(page.locator('a[href="/settings/car"]')).toHaveCount(0);
  await page.goto('/settings/car');
  await expect(page.getByTestId('not-found-page')).toBeVisible();
  await expect(page.getByText('내 차')).toHaveCount(0);
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByText('벨라스테이춘천').first()).toBeVisible();
  await expect(page.getByTestId('trip-day-car')).toHaveCount(0);
  expect(calls).toEqual([]);
});

test('계정을 한 번 읽지 못해도 새로고침 없이 메뉴가 나온다', async ({ page }) => {
  await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
  await allow(page);
  let failed = false;
  await page.route('**/auth/me', async (route) => {
    if (failed) return route.fallback();
    failed = true;
    await route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/settings');
  await expect(page.locator('main a[href="/settings/car"]').first()).toBeVisible({
    timeout: 15_000,
  });
});

for (const { name, ...viewport } of WIDTHS) {
  test.describe(`내 차 ${name}`, () => {
    test.use({ viewport });

    test('연결하고 돌아오면 차가 보이고, 쓴 값은 주소와 기록에 남지 않는다', async ({ page }) => {
      const box = await mockCar(page, NONE);
      await json(page, /.*\/auth\/oauth\/providers$/, () => ({ providers: [] }));
      await page.goto('/settings');
      await page.locator('main a[href="/settings/car"]').first().click();
      await expect(page.getByRole('heading', { name: '내 차', exact: true })).toBeVisible();
      await expect(page.getByText('차의 위치와 운행 기록')).toBeVisible();
      await page.getByRole('button', { name: '현대자동차 계정으로 연결' }).click();
      await expect(page).toHaveURL(/\/legal\/privacy$/);

      await page.goto('/settings/car?connect=once');
      await expect(page.getByText('312km')).toBeVisible();
      await expect(page.getByText('주행 가능 거리, 오늘 08:12 기준')).toBeVisible();
      await expect(page).toHaveURL(/\/settings\/car$/);
      await page.reload();
      await expect(page.getByText('312km')).toBeVisible();
      expect(box.calls.filter((call) => call === 'POST /complete')).toHaveLength(1);
    });

    test('연결을 취소하거나 시간이 지나면 까닭을 적고 처음 화면을 보인다', async ({ page }) => {
      await mockCar(page, NONE);
      for (const [query, text] of [
        ['connect_error=denied', '연결을 취소했습니다.'],
        ['connect_error=expired', '연결 시간이 지났습니다.'],
        ['connect=used', '연결 시간이 지났습니다.'],
      ] as const) {
        await page.goto(`/settings/car?${query}`);
        await expect(page.getByTestId('car-error')).toContainText(text);
        await expect(page.getByTestId('car-intro')).toBeVisible();
        await expect(page).toHaveURL(/\/settings\/car$/);
      }
    });

    test('대표 차와 기름 종류를 바꾸고 다시 읽는다', async ({ page }) => {
      const box = await mockCar(page, active(EV, GAS));
      await page.goto('/settings/car');
      const ev = page.getByRole('article', { name: '시험 전기차' });
      const gas = page.getByRole('article', { name: '시험 휘발유차' });
      await expect(ev.getByText('대표 차', { exact: true })).toBeVisible();
      await expect(ev.getByText('74%')).toBeVisible();
      await expect(gas.getByText('워셔액')).toBeVisible();
      await gas.getByLabel('시험 휘발유차 기름 종류').selectOption('diesel');
      await expect(gas.getByLabel('시험 휘발유차 기름 종류')).toHaveValue('diesel');
      await gas.getByRole('button', { name: '시험 휘발유차 대표 차로' }).click();
      await expect(gas.getByText('대표 차', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: '다시 읽기' }).click();
      await expect(page.getByText('다시 읽었습니다.')).toBeVisible();
      expect(box.calls.filter((call) => call === 'POST /refresh')).toHaveLength(1);

      // 다른 기기에서 방금 읽었으면 그 값을 가져온다.
      box.state = active({ ...EV, range: { km: 298, at: AT } });
      box.fail = [429];
      await page.getByRole('button', { name: '다시 읽기' }).click();
      await expect(page.getByTestId('car-error')).toContainText('방금 읽었습니다.');
      await expect(page.getByText('298km')).toBeVisible();
    });

    test('차 목록을 받은 적이 없으면 차가 없다고 하지 않는다', async ({ page }) => {
      const box = await mockCar(page, { ...active(), read_at: null });
      await page.goto('/settings/car');
      await expect(page.getByText('차 정보를 아직 읽지 못했습니다.')).toBeVisible();
      await expect(page.getByText('블루링크에 등록한 차가 없습니다.')).toHaveCount(0);
      box.state = active();
      await page.reload();
      await expect(page.getByText('블루링크에 등록한 차가 없습니다.')).toBeVisible();
    });

    test('배터리와 충전의 시각이 거리와 다르면 각각 적는다', async ({ page }) => {
      await mockCar(
        page,
        active({
          ...EV,
          battery: { percent: 74, at: '2026-06-30T19:40:00+09:00' },
          charging: { state: 'charging', at: '2026-07-01T08:40:00+09:00' },
          warnings: { ...OFF, washer_fluid: true, incomplete: true },
        }),
      );
      await page.goto('/settings/car');
      await expect(page.getByText('배터리, 어제 19:40 기준')).toBeVisible();
      await expect(page.getByText('충전, 오늘 08:40 기준')).toBeVisible();
      await expect(page.getByText('워셔액 부족, 일부 확인 안 됨')).toBeVisible();
    });

    test('다른 탭에서 계정을 바꾸고 돌아오면 앞 사람의 차를 지운다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      await page.goto('/settings/car');
      await expect(page.getByText('312km')).toBeVisible();
      await comeBack(page);
      await expect(page.getByText('312km')).toBeVisible();

      await allow(page, { user_id: '22222222-2222-4222-8222-222222222223' });
      box.state = NONE;
      await comeBack(page);
      await expect(page.getByTestId('car-intro')).toBeVisible();
      await expect(page.getByText('312km')).toHaveCount(0);

      await allow(page, { my_car: undefined });
      await comeBack(page);
      await expect(page.getByTestId('not-found-page')).toBeVisible();
    });

    test('동작하다 더는 허용하지 않는다고 하면 없는 화면이 된다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      await page.goto('/settings/car');
      await expect(page.getByText('312km')).toBeVisible();
      await allow(page, { my_car: undefined });
      box.fail = [404];
      await page.getByRole('button', { name: '다시 읽기' }).click();
      await expect(page.getByTestId('not-found-page')).toBeVisible();
      await expect(page.getByText('312km')).toHaveCount(0);
    });

    test('값이 없으면 없다고, 경고등이 안 오면 확인 안 됨이라고 적는다', async ({ page }) => {
      const unknown = {
        ...Object.fromEntries(Object.keys(OFF).map((key) => [key, null])),
        incomplete: false,
      };
      await mockCar(page, active({ ...GAS, is_primary: true, range: null, warnings: unknown }));
      await page.goto('/settings/car');
      await expect(page.getByText('주행 가능 거리 없음')).toBeVisible();
      await expect(page.getByText('확인 안 됨')).toBeVisible();
      await expect(page.getByText('12,480km')).toBeVisible();
    });

    test('차 정보 제공에 동의하지 않았으면 차 없이 동의가 필요하다고 적는다', async ({ page }) => {
      const box = await mockCar(page, { ...active(), problem: 'consent' });
      await page.goto('/settings/car');
      await expect(page.getByText('차 정보 제공에 동의한 뒤 다시 읽어 주세요.')).toBeVisible();
      await expect(page.getByTestId('car-card')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '연결 끊기' })).toBeVisible();
      box.state = active(EV);
      await page.getByRole('button', { name: '다시 읽기' }).click();
      await expect(page.getByText('312km')).toBeVisible();
    });

    test('계정을 바꾼 뒤 늦게 온 답은 버린다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      await page.goto('/settings/car');
      await expect(page.getByText('312km')).toBeVisible();
      let release = () => {};
      box.state = active({ ...EV, range: { km: 77, at: AT } });
      box.hold = new Promise((done) => (release = done));
      await page.getByRole('button', { name: '다시 읽기' }).click();
      await expect.poll(() => box.calls.at(-1)).toBe('POST /refresh');

      await allow(page, { user_id: '22222222-2222-4222-8222-222222222223' });
      box.state = NONE;
      await comeBack(page);
      await expect(page.getByTestId('car-intro')).toBeVisible();
      const late = page.waitForResponse(/\/users\/me\/car\/refresh$/);
      release();
      await (await late).finished();
      await expect(page.getByTestId('car-intro')).toBeVisible();
      await expect(page.getByText('77km')).toHaveCount(0);
      await expect(page.getByText('다시 읽었습니다.')).toHaveCount(0);
    });

    test('계정을 바꾼 뒤 늦게 온 첫 읽기도 앞 사람의 차를 띄우지 않는다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      let release = () => {};
      box.hold = new Promise((done) => (release = done));
      await page.goto('/settings/car');
      await expect.poll(() => box.calls).toEqual(['GET ']);
      await allow(page, { user_id: '22222222-2222-4222-8222-222222222223' });
      box.state = NONE;
      const late = page.waitForResponse(/\/users\/me\/car$/);
      await comeBack(page);
      await expect(page.getByTestId('car-intro')).toBeVisible();
      release();
      await (await late).finished();
      await expect(page.getByTestId('car-intro')).toBeVisible();
      await expect(page.getByText('312km')).toHaveCount(0);
    });

    test('다른 탭이 읽는 중이면 그렇다고 적고, 끝나면 새 값을 보인다', async ({ page }) => {
      const box = await mockCar(page, { ...active(EV), reading: true });
      await page.goto('/settings/car');
      await expect(page.getByText('새 값을 읽는 중입니다.')).toBeVisible();
      box.state = active({ ...EV, range: { km: 298, at: AT } });
      await expect(page.getByText('298km')).toBeVisible();
      await expect(page.getByText('새 값을 읽는 중입니다.')).toHaveCount(0);
    });

    test('못 읽은 값이 있으면 없다고도, 다시 읽었다고도 하지 않는다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      await page.goto('/settings/car');
      await expect(page.getByText('312km')).toBeVisible();
      box.state = active({ ...EV, range: null, battery: null, unread: ['battery', 'range'] });
      await page.getByRole('button', { name: '다시 읽기' }).click();
      await expect(page.getByText('주행 가능 거리를 읽지 못했습니다')).toBeVisible();
      await expect(page.getByText('읽지 못했습니다', { exact: true })).toBeVisible();
      await expect(page.getByText('읽지 못한 값이 있습니다.')).toBeVisible();
      await expect(page.getByText('주행 가능 거리 없음')).toHaveCount(0);
      await expect(page.getByText('다시 읽었습니다.')).toHaveCount(0);
    });

    test('콘솔에 등록하지 않은 차는 등록하라고 알린다', async ({ page }) => {
      const unread = ['battery', 'charging', 'odometer', 'range'];
      const empty = { range: null, odometer: null, battery: null, charging: null };
      await mockCar(page, active({ ...EV, ...empty, unread, not_registered: true }, GAS));
      await page.goto('/settings/car');
      await expect(page.getByText('콘솔에 등록하지 않은 차입니다')).toBeVisible();
      await expect(page.getByText('이 차를 등록한 뒤 다시 읽어 주세요.')).toBeVisible();
      await expect(page.getByText('잠시 뒤 다시 읽어 주세요.')).toHaveCount(0);
      await expect(page.getByText('430km')).toBeVisible();
    });

    test('현대자동차 쪽을 끊지 못했으면 그렇다고 알린다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      box.revoked = false;
      await page.goto('/settings/car');
      await page.getByRole('button', { name: '연결 끊기' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: '연결 끊기' }).click();
      await expect(page.getByTestId('car-intro')).toBeVisible();
      await expect(page.getByText('끊지 못해 남아 있을 수 있습니다.')).toBeVisible();

      // 다시 연결할 때 앞 연결을 끊지 못한 것도 알린다. 닫힌 창이 기록을 되돌리는 중에 옮기면 이동이 취소된다.
      await expect.poll(() => above(page)).toBe(0);
      await page.goto('/settings/car?connect=once');
      await expect(page.getByText('차를 연결했습니다. 앞에 쓰던 연결은')).toBeVisible();
    });

    test('글자를 200%로 키워도 단추가 화면 안에 있다', async ({ page }) => {
      await mockCar(page, active(EV, GAS));
      await page.goto('/settings/car');
      await large(page);
      for (const label of ['다시 읽기', '연결 끊기'])
        await inside(page, page.getByRole('button', { name: label }));
    });

    test('만료되면 다시 연결하게 한다', async ({ page }) => {
      await mockCar(page, { ...active(EV), state: 'expired' });
      await page.goto('/settings/car');
      await expect(page.getByTestId('car-expired')).toBeVisible();
      await expect(page.getByTestId('car-card')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '다시 읽기' })).toHaveCount(0);
      await page.getByRole('button', { name: '다시 연결' }).click();
      await expect(page).toHaveURL(/\/legal\/privacy$/);
    });

    test('연결 끊기 확인 창은 뒤로 가기로 창만 닫히고, 끊으면 처음 화면이다', async ({ page }) => {
      const box = await mockCar(page, active(EV));
      await page.goto('/legal/terms');
      await page.goto('/settings/car');
      await page.getByRole('button', { name: '연결 끊기' }).click();
      const ask = page.getByRole('heading', { name: '연결을 끊을까요?' });
      await expect(ask).toBeVisible();
      await expect.poll(() => above(page)).toBe(1);
      await page.goBack();
      await expect(ask).toHaveCount(0);
      await expect(page.getByTestId('car-card')).toBeVisible();
      expect(box.calls).not.toContain('DELETE ');
      await page.getByRole('button', { name: '연결 끊기' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: '연결 끊기' }).click();
      await expect(page.getByTestId('car-intro')).toBeVisible();
      await expect(page.getByText('연결을 끊고 차 정보를 지웠습니다.')).toBeVisible();
      await expect.poll(() => above(page)).toBe(0);
      await page.goBack();
      await expect(page).toHaveURL(/\/legal\/terms$/);
    });
  });

  test.describe(`여행 일정의 차 카드 ${name}`, () => {
    test.use({ viewport });

    const far = {
      ...POI,
      poi_id: '44444444-4444-4444-8444-444444444446',
      sort_order: '0150',
      title: '먼 장소',
      feature: {
        coord: { lon: 126.4, lat: 33.45 },
        category: '관광지',
        address: { road: '제주특별자치도 제주시 예시로 1' },
      },
    };
    async function openTrip(page: Page, car: Car, fail: number[] = []) {
      await mockRoutes(page);
      await mockTripUser(page);
      await json(page, /.*\/trips(\?.*)?$/, () => []);
      await json(page, /.*\/trips\/[0-9a-f-]{36}$/, () => ({
        ...TRIP_VIEW,
        days: TRIP_VIEW.days.map((day) =>
          day.day_index === 1 ? { ...day, pois: [...day.pois, far] } : day,
        ),
      }));
      await json(page, /.*\/transport\/status$/, () => ({
        enabled: true,
        layers: [{ layer: 'fuel_station', available: true }],
      }));
      await json(page, /.*\/transport\/markers-near(\?.*)?$/, () => ({
        layers: [{ layer: 'fuel_station', status: 'ok', items: [], truncated: false }],
        radius_m: { fuel_station: 10_000 },
      }));
      const box = await mockCar(page, active(car));
      box.fail = fail;
      await page.goto('/legal/terms');
      await page.goto(`/trips/${tripId}`);
      return box;
    }

    test('당일과 전날인 날에만 보이고 넉넉하면 단추가 없다', async ({ page }) => {
      const box = await openTrip(page, { ...EV, range: { km: 1900, at: AT } });
      const cards = page.getByTestId('trip-day-car');
      await expect(cards).toHaveCount(2);
      await expect(cards.first()).toContainText('주행 가능 1,900km');
      await expect(cards.first()).toContainText('오늘 08:12 기준');
      await expect(cards.first()).toContainText('이날 장소 사이 직선거리');
      await expect(cards.last()).toContainText('오늘과 내일 장소 사이 직선거리');
      await expect(cards.getByRole('button')).toHaveCount(0);
      expect(box.calls).toEqual(['GET ']);

      // 탭으로 돌아왔을 때 읽지 못해도 카드는 그대로다. 날이 바뀌면 다시 읽는다.
      box.fail = [503];
      box.state = active({ ...EV, range: { km: 1800, at: AT } });
      await comeBack(page);
      await expect.poll(() => box.calls.length).toBeGreaterThan(1);
      await expect(cards).toHaveCount(2);
      await expect(cards.first()).toContainText('주행 가능 1,800km', { timeout: 15_000 });
      box.calls.length = 0;
      box.state = active({ ...EV, range: { km: 1700, at: AT } });
      await page.clock.setFixedTime(new Date('2026-07-02T00:10:00+09:00'));
      await comeBack(page);
      await expect(cards.first()).toContainText('주행 가능 1,700km');

      // 그 사이 다른 사람이 로그인했으면 지운다.
      await allow(page, { user_id: '22222222-2222-4222-8222-222222222223' });
      await comeBack(page);
      await expect(cards).toHaveCount(0);
      box.calls.length = 0;
      await page.clock.setFixedTime(new Date('2026-06-29T09:00:00+09:00'));
      await page.reload();
      await expect(page.getByText('벨라스테이춘천').first()).toBeVisible();
      await expect(cards).toHaveCount(0);
      expect(box.calls).toEqual([]);
    });

    test('계정을 바꾼 뒤 늦게 온 읽기는 앞 사람의 카드를 띄우지 않는다', async ({ page }) => {
      const box = await openTrip(page, { ...EV, range: { km: 1900, at: AT } });
      const cards = page.getByTestId('trip-day-car');
      await expect(cards).toHaveCount(2);
      let release = () => {};
      box.hold = new Promise((done) => (release = done));
      await comeBack(page);
      await expect.poll(() => box.calls.length).toBe(2);
      await allow(page, { user_id: '22222222-2222-4222-8222-222222222223' });
      await comeBack(page);
      await expect(cards).toHaveCount(0);
      release();
      await page.evaluate(() => new Promise((done) => setTimeout(done, 500)));
      await expect(cards).toHaveCount(0);
    });

    test('처음 읽기가 한 번 실패해도 새로고침 없이 카드가 나온다', async ({ page }) => {
      const box = await openTrip(page, EV, [503]);
      await expect(page.getByTestId('trip-day-car').first()).toBeVisible({ timeout: 15_000 });
      expect(box.calls).toEqual(['GET ', 'GET ']);
    });

    test('전기차가 모자라면 충전소 찾기를 그 지역으로 열고 뒤로 가기로 닫는다', async ({
      page,
    }) => {
      const asked: string[] = [];
      await openTrip(page, EV);
      await json(page, /.*\/transport\/mobility\/ev(\?.*)?$/, (url) => {
        asked.push(url.searchParams.get('q') ?? '');
        return { dataset: 'ev', items: [], collected_at: AT, has_more: false };
      });
      const card = page.getByTestId('trip-day-car').first();
      await expect(card).toContainText('도중에 충전해야 할 수 있습니다');
      await card.getByRole('button', { name: '충전소 보기' }).click();
      const search = page.getByLabel('이름 또는 주소');
      await expect(search).toHaveValue('제주특별자치도 제주시');
      await expect.poll(() => asked).toEqual(['제주특별자치도 제주시']);
      await expect.poll(() => above(page)).toBe(1);
      await page.goBack();
      await expect(search).toHaveCount(0);
      await expect(card).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    });

    test('글자를 200%로 키워도 카드의 단추가 카드 안에 있다', async ({ page }) => {
      await openTrip(page, EV);
      await large(page);
      const card = page.getByTestId('trip-day-car').first();
      await inside(page, card.getByRole('button', { name: '충전소 보기' }), card);
    });

    test('기름차가 모자라면 여행 지도에 주유소를 켠다', async ({ page }) => {
      await openTrip(page, { ...GAS, is_primary: true, range: { km: 40, at: AT } });
      const card = page.getByTestId('trip-day-car').first();
      await expect(card).toContainText('도중에 주유해야 할 수 있습니다');
      const near = page.waitForRequest(/\/transport\/markers-near/);
      await card.getByRole('button', { name: '주유소 보기' }).click();
      expect((await near).postData() ?? (await near).url()).toContain('fuel_station');
      if (name === '390') await expect(page.getByTestId('trip-detail-panel')).toBeHidden();
    });
  });
}
