// 휴대폰 여행 화면(2026-12-24 소유자 요청) — 끌기, 밀기, 시트 높이, 뒤로 가기, 날씨, 동선 비교.
// 여행, 장소, 날짜는 모두 지어낸 것이다. 뒤로 가기 표는 docs/execplan/pinvi-screen-requests.md에 있다.
import { expect, test, type Page } from './fixtures';
import { choosePoiMenu, openDayMenu, openTripMenu } from './tripUi';

const NOW = Date.parse('2027-03-06T10:20:00+09:00'); // 둘째 날
const T = '2027-01-10T09:00:00+09:00';
const tripId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const guestId = '33333333-3333-4333-8333-333333333333';
const pid = (n: number) => `44444444-4444-4444-8444-4444444444${String(n).padStart(2, '0')}`;

const place = (n: number, title: string, lon: number, lat: number, files = 0) => ({
  poi_id: pid(n),
  feature_id: `feat-${n}`,
  sort_order: String(n * 100).padStart(6, '0'),
  title,
  feature: { coord: { lon, lat }, category: '관광지' },
  marker_color: 'P-10',
  marker_icon: 'marker',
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
  attachment_count: files,
  version: 1,
  created_at: T,
  updated_at: T,
});
type Place = ReturnType<typeof place>;

const metric = (metric_key: string, value_number: number, extra: object) => ({
  metric_key,
  metric_name: null,
  provider: 'python-kma-api',
  value_number,
  value_text: null,
  unit: null,
  ...extra,
});
const nowcast = { forecast_style: 'nowcast', observed_at: '2027-03-06T10:00:00+09:00' };
const forecastAt = (date: string, hour: string) => ({
  forecast_style: 'short',
  timeline_bucket: 'forecast',
  valid_at: `${date}T${hour}:00:00+09:00`,
  issued_at: '2027-03-06T05:00:00+09:00',
});
const card = (date: string) => ({
  asof: `${date}T00:00:00+09:00`,
  latest_at: '2027-03-06T10:00:00+09:00',
  is_stale: false,
  source_styles: ['short'],
  metrics:
    date === '2027-03-06'
      ? [metric('T1H', 11, nowcast), metric('PTY', 0, nowcast), metric('SKY', 1, nowcast)]
      : [
          metric('SKY', 1, forecastAt(date, '12')),
          metric('PTY', 0, forecastAt(date, '12')),
          metric('TMX', 14, forecastAt(date, '15')),
          metric('TMN', 4, forecastAt(date, '06')),
        ],
});

const day = (index: number, date: string, pois: Place[]) => ({
  day_index: index,
  date,
  effective_date: date,
  title: `${index}일차`,
  note: null,
  version: 1,
  holidays: [],
  weather_cards: { card: card(date) },
  weather_by_feature_id: Object.fromEntries(
    pois.map((poi) => [`poi:${poi.poi_id}`, { state: 'found', card_key: 'card' }]),
  ),
  pois,
});

const trip = () => ({
  trip: {
    trip_id: tripId,
    owner_user_id: ownerId,
    title: '봄맞이 가상 여행',
    description: null,
    region_hint: '가상 지역',
    primary_region_code: null,
    primary_region_source: 'manual',
    start_date: '2027-03-05',
    end_date: '2027-03-08',
    visibility: 'private',
    status: 'planned',
    version: 1,
    created_at: T,
    updated_at: T,
  },
  days: [
    day(1, '2027-03-05', [place(1, '구름다리 휴게정원', 127.6, 36.62)]),
    day(2, '2027-03-06', [
      place(2, '달빛마루 전망대', 127.7, 36.7),
      place(3, '푸른언덕 수목원 온실 카페 본관', 127.74, 36.66, 2),
      place(4, '소담책방', 127.78, 36.69),
      place(5, '별빛골 한옥 스테이', 127.8, 36.64),
    ]),
    day(3, '2027-03-07', [
      place(6, '은모래 강변 산책로', 127.88, 36.6),
      place(7, '솔바람 숲속 도서관', 127.92, 36.63),
      place(8, '바람개비 언덕', 127.95, 36.61),
      place(9, '하늘연못 전망 카페', 127.97, 36.62),
    ]),
    day(4, '2027-03-08', [place(10, '노을빛 찻집', 127.98, 36.58)]),
  ],
  companions: [
    {
      companion_id: '55555555-5555-4555-8555-555555555555',
      trip_id: tripId,
      user_id: guestId,
      invited_email: null,
      invited_nickname: '보기 동행',
      role: 'viewer',
      invited_at: T,
      joined_at: T,
      created_at: T,
      updated_at: T,
    },
  ],
  share_links: [],
  broken_feature_count: 0,
});
type Trip = ReturnType<typeof trip>;

const rawPoi = (poi: Place, dayIndex: number) => ({
  attachment_id: poi.poi_id,
  trip_id: tripId,
  day_index: dayIndex,
  sort_order: poi.sort_order,
  feature_id: poi.feature_id,
  feature_link_broken_at: null,
  feature_snapshot: { name: poi.title, coord: poi.feature.coord },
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
  version: poi.version,
  created_at: T,
  updated_at: T,
});
const attachment = (n: number, poiId: string) => ({
  attachment_id: `66666666-6666-4666-8666-6666666666${10 + n}`,
  trip_id: tripId,
  trip_poi_id: poiId,
  source_attachment_id: null,
  bucket: 'pinvi-media',
  storage_key: `user-uploads/sample-${n}.pdf`,
  original_filename: `예약 확인서 ${n}.pdf`,
  content_type: 'application/pdf',
  byte_size: 2048,
  public_url: null,
  role: 'document',
  description: null,
  sort_order: n,
  created_at: T,
  updated_at: T,
});

/** 화면이 부르는 API를 한곳에서 답한다. 옮기기와 동선 저장은 여행에 그대로 반영한다. */
async function mockApi(page: Page, userId = ownerId) {
  const state = {
    view: trip(),
    moves: [] as { poiId: string; body: Record<string, unknown> }[],
    optimize: [] as Record<string, unknown>[],
    gets: [] as string[],
    deletes: [] as string[],
    deleteVersions: [] as (string | undefined)[],
    moveVersions: [] as (string | undefined)[],
    failDelete: false,
    denyTrip: false,
    failTrip: false,
  };
  await page.clock.setSystemTime(NOW);
  await page.route(
    (url) => url.hostname === 'pinvi-api.e2e.invalid',
    async (route, request) => {
      const { pathname: path } = new URL(request.url());
      const method = request.method();
      const ok = (data: unknown, status = 200) => route.fulfill({ status, json: { data } });
      if (method === 'GET') state.gets.push(path);
      let m: RegExpExecArray | null;
      if (method === 'DELETE') {
        state.deletes.push(path);
        const version = request.headers()['if-match'];
        state.deleteVersions.push(version);
        const target = /\/trips\/([0-9a-f-]{36})\/pois\/([0-9a-f-]{36})$/.exec(path);
        if (!target || target[1] !== tripId) return route.fulfill({ status: 404 });
        const visit = state.view.days
          .flatMap((day) => day.pois)
          .find((poi) => poi.poi_id === target[2]);
        if (!visit) return route.fulfill({ status: 404 });
        if (version !== String(visit.version))
          return route.fulfill({
            status: 409,
            json: { error: { code: 'VERSION_CONFLICT', message: '방문 정보가 바뀌었습니다.' } },
          });
        if (state.failDelete)
          return route.fulfill({
            status: 409,
            json: { error: { code: 'CONFLICT', message: '장소를 삭제하지 못했습니다.' } },
          });
        for (const day of state.view.days) {
          day.pois = day.pois.filter((poi) => poi.poi_id !== target[2]);
        }
        return route.fulfill({ status: 204 });
      }
      if (/\/auth\/(refresh|me)$/.test(path))
        return ok({
          user_id: userId,
          email: 'sample@example.com',
          nickname: '시험 사용자',
          avatar_url: null,
          status: 'active',
          roles: ['user'],
          email_verified_at: T,
          has_password: true,
        });
      if (/\/trips\/[0-9a-f-]{36}$/.test(path)) {
        if (state.denyTrip) return route.fulfill({ status: 403 });
        return state.failTrip ? route.abort('connectionfailed') : ok(state.view);
      }
      if ((m = /\/pois\/([0-9a-f-]{36})\/move$/.exec(path))) {
        const body = request.postDataJSON() as { day_index: number; before_poi_id: string | null };
        state.moves.push({ poiId: m[1]!, body });
        const version = request.headers()['if-match'];
        state.moveVersions.push(version);
        const view = structuredClone(state.view) as Trip;
        const from = view.days.find((d) => d.pois.some((poi) => poi.poi_id === m![1]))!;
        const [poi] = from.pois.splice(
          from.pois.findIndex((item) => item.poi_id === m![1]),
          1,
        );
        if (version !== String(poi!.version))
          return route.fulfill({
            status: 409,
            json: { error: { code: 'VERSION_CONFLICT', message: '방문 정보가 바뀌었습니다.' } },
          });
        const to = view.days.find((d) => d.day_index === body.day_index)!.pois;
        const at = body.before_poi_id
          ? to.findIndex((item) => item.poi_id === body.before_poi_id)
          : to.length;
        to.splice(at, 0, { ...poi!, version: poi!.version + 1 });
        state.view = view;
        return ok({
          poi: rawPoi(poi!, body.day_index),
          from_day_index: from.day_index,
          changed: [],
        });
      }
      if ((m = /\/days\/(\d+)\/optimize$/.exec(path))) {
        const body = request.postDataJSON() as Record<string, unknown>;
        state.optimize.push(body);
        const view = structuredClone(state.view) as Trip;
        const target = view.days.find((d) => d.day_index === Number(m![1]))!;
        const [first, second, third, ...rest] = target.pois;
        const before = 21_000;
        target.pois = [first!, third!, second!, ...rest];
        if (body.persist) state.view = view;
        return ok({
          trip_id: tripId,
          day_index: target.day_index,
          ordered_poi_ids: target.pois.map((poi) => poi.poi_id),
          moves: [],
          distance_meters: 15_000,
          previous_distance_meters: before,
          warnings: [],
        });
      }
      if (method === 'POST' && /\/trips\/[0-9a-f-]{36}\/pois$/.test(path)) {
        const poi = place(11, NEW_PLACE.name, NEW_PLACE.coord.lon, NEW_PLACE.coord.lat);
        const { day_index } = request.postDataJSON() as { day_index: number };
        const view = structuredClone(state.view) as Trip;
        view.days.find((d) => d.day_index === day_index)!.pois.push(poi);
        state.view = view;
        return ok(rawPoi(poi, day_index), 201);
      }
      if ((m = /\/pois\/([0-9a-f-]{36})\/attachments$/.exec(path)))
        return ok(m[1] === pid(3) ? [attachment(1, pid(3)), attachment(2, pid(3))] : []);
      if ((m = /\/pois\/([0-9a-f-]{36})\/weather$/.exec(path)))
        return ok({ feature_id: `poi:${m[1]}`, ...card('2027-03-06') });
      if ((m = /\/pois\/([0-9a-f-]{36})\/place-details$/.exec(path)))
        return ok({
          poi_id: m[1],
          status: 'ready',
          opening_hours: ['매일 09:00~18:00'],
          closed_days: null,
          phone: null,
          website: null,
          sources: {},
          fetched_at: null,
          refresh_available_at: null,
        });
      if ((m = /\/features\/([^/]+)\/detail-card$/.exec(path)))
        return ok({
          kind: 'place',
          feature_id: m[1],
          name: m[1] === NEW_PLACE.feature_id ? NEW_PLACE.name : m[1],
          introduction: null,
          visit_guide: null,
        });
      if (/\/features\/in-bounds$/.test(path))
        return ok({
          items: [NEW_PLACE],
          clusters: [],
          cluster_unit: 'individual',
          zoom: 12,
          bbox: { lng_min: 127, lat_min: 36, lng_max: 128, lat_max: 37 },
        });
      if (/\/features\/[^/]+\/weather$/.test(path))
        return ok({ feature_id: 'x', asof: null, latest_at: null, is_stale: false, metrics: [] });
      if (/map-recommendations$/.test(path))
        return ok({ selected: [], active: false, account_id: userId });
      if (/transport\/status$/.test(path)) return ok({ enabled: false, layers: [] });
      return ok([]);
    },
  );
  return state;
}
const NEW_PLACE = {
  feature_id: 'feat-new',
  name: '물안개 전망 데크',
  kind: 'place',
  category: '관광지',
  coord: { lon: 127.755, lat: 36.72 },
  marker_color: 'P-08',
  marker_icon: 'marker',
};

/** 여행 목록 → 여행 화면. 뒤로 가기의 "이전 페이지"는 여행 목록이다. */
async function enter(page: Page) {
  await page.goto('/trips');
  await page.goto(`/trips/${tripId}`);
  await expect(page.locator(`[data-poi-row="${pid(4)}"]`)).toBeVisible();
}

const list = (page: Page) => page.getByTestId('trip-detail-panel');
const scroller = (page: Page) => page.getByTestId('trip-detail-panel-scroll');
const detail = (page: Page) => page.getByTestId('place-info-panel');
const poiRow = (page: Page, n: number) => page.locator(`[data-poi-row="${pid(n)}"]`);
const openPlace = (page: Page, n: number) => poiRow(page, n).locator('button[aria-current]').tap();
const names = (page: Page, dayIndex: number) =>
  page
    .locator(`[data-testid="trip-day-row"][data-day-index="${dayIndex}"]`)
    .getByTestId('trip-poi-name')
    .allTextContents();
const isSelected = (page: Page, n: number) =>
  expect(poiRow(page, n).locator('button[aria-current]')).toHaveAttribute('aria-current', 'true');

/** 닫힌 창의 기록이 빠질 때까지 기다린 뒤 뒤로 간다. `open`은 지금 열린 창의 수다. */
async function back(page: Page, open: number) {
  await expect
    .poll(() =>
      page.evaluate(
        () => (history.state as { ktBack?: { above: number } } | null)?.ktBack?.above ?? 0,
      ),
    )
    .toBe(open);
  await page.goBack({ waitUntil: 'commit' }).catch(() => undefined);
}
const expectLeft = (page: Page) => expect(page).toHaveURL(/\/trips$/);
async function expectList(page: Page) {
  await expect(detail(page)).toHaveCount(0);
  await expect(list(page)).toBeVisible();
}
async function expectMapOnly(page: Page) {
  await expect(detail(page)).toHaveCount(0);
  await expect(list(page)).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
}

/** 진짜 손가락 입력(CDP). */
async function finger(page: Page) {
  const session = await page.context().newCDPSession(page);
  let at = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: (typeof at)[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const down = (x: number, y: number) => ((at = { x, y }), send('touchStart', [at]));
  const move = async (x: number, y: number, steps = 10) => {
    const from = at;
    for (let i = 1; i <= steps; i += 1) {
      at = { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps };
      await send('touchMove', [at]);
      await page.waitForTimeout(16);
    }
  };
  const up = () => send('touchEnd', []);
  const swipe = async (x: number, from: number, to: number, hold = 0) => {
    await down(x, from);
    await move(x, to);
    if (hold) await page.waitForTimeout(hold);
    await up();
  };
  return { down, move, up, swipe };
}
async function middle(page: Page, n: number, part = '[data-poi-drag-handle]') {
  const box = (await poiRow(page, n).locator(part).first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, height: box.height, w: box.width };
}
async function pickUp(page: Page, n: number, part?: string) {
  const touch = await finger(page);
  const from = await middle(page, n, part);
  await touch.down(from.x, from.y);
  await expect(page.getByTestId('poi-drag-layer')).toBeVisible();
  return { ...touch, from };
}
/** 시트가 다 움직여 멈춘 높이. */
async function height(page: Page, target = list(page)) {
  let last = -1;
  await expect
    .poll(async () => {
      const now = Math.round((await target.boundingBox())?.height ?? 0);
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  return last;
}

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test.describe('여행 목록 — 손가락으로 끌기', () => {
  test('손잡이를 끌어 같은 날짜 안에서 순서를 바꾼다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    const grip = await middle(page, 2);
    // 잡히는 자리는 44×44px이다(보이는 상자 왼쪽 12px, 오른쪽 8px, 위아래 10px까지).
    const corners = [grip.x - 23, grip.x + 19].flatMap((x) =>
      [grip.y - 21, grip.y + 21].map((y) => [x, y]),
    );
    const caught = await page.evaluate(
      (points) =>
        points.map(
          ([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('[data-poi-drag-handle]'),
        ),
      corners,
    );
    expect(caught).toEqual([true, true, true, true]);
    const touch = await pickUp(page, 2);
    const over = await middle(page, 4);
    await touch.move(touch.from.x, over.y + 14);
    await expect(page.getByTestId('poi-drag-message')).toContainText('3번째');
    await expect(poiRow(page, 5)).toHaveAttribute('data-drop-indicator', 'before');
    await touch.up();
    await expect
      .poll(() => state.moves)
      .toEqual([{ poiId: pid(2), body: { day_index: 2, before_poi_id: pid(5) } }]);
    await expect
      .poll(() => names(page, 2))
      .toEqual([
        '푸른언덕 수목원 온실 카페 본관',
        '소담책방',
        '달빛마루 전망대',
        '별빛골 한옥 스테이',
      ]);
    await expect(detail(page)).toHaveCount(0); // 놓은 손가락이 장소를 누른 것이 되지 않는다
  });

  test('이름을 길게 눌러 고르지 않은 날짜로 옮기고, 뒤로 가기는 이전 페이지다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    await enter(page);
    // 놓을 자리가 화면 끝이면 저절로 스크롤해 자리가 바뀐다. 가운데로 올려 두고 끈다.
    await scroller(page).evaluate((el) => (el.scrollTop = 200));
    const touch = await pickUp(page, 5, '[data-testid=trip-poi-name]');
    const over = await middle(page, 6);
    await touch.move(touch.from.x, over.y - 12);
    await expect(page.locator('[data-testid="trip-day-row"][data-day-index="3"]')).toHaveAttribute(
      'data-drop-target',
      'true',
    );
    await expect(page.getByTestId('poi-drag-message')).toContainText('3월 7일');
    await touch.up();
    await expect
      .poll(() => state.moves)
      .toEqual([{ poiId: pid(5), body: { day_index: 3, before_poi_id: pid(6) } }]);
    await expect.poll(async () => (await names(page, 3))[0]).toBe('별빛골 한옥 스테이');
    await expect(page.getByRole('tab', { name: /3일차$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('[data-day-selected="true"]')).toHaveAttribute('data-day-index', '3');
    await back(page, 0);
    await expectLeft(page);
  });

  test('시트 밖에 놓거나 끄는 중에 뒤로 가면 옮기지 않는다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    let touch = await pickUp(page, 4);
    await touch.move(touch.from.x, 40);
    await touch.up();
    await expect(page.getByTestId('poi-drag-layer')).toHaveCount(0);

    touch = await pickUp(page, 4);
    await touch.move(touch.from.x, touch.from.y + 60);
    await back(page, 1);
    await expect(page.getByTestId('poi-drag-layer')).toHaveCount(0);
    await touch.up();
    await expectList(page);
    expect(state.moves).toEqual([]);
    await back(page, 0);
    await expectLeft(page);
  });

  test('화면 끝에서는 저절로 스크롤하고, 그냥 밀면 끌지 않고 스크롤한다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const top = () => scroller(page).evaluate((el) => el.scrollTop);
    const touch = await pickUp(page, 4);
    await touch.move(touch.from.x, 820);
    await expect.poll(top).toBeGreaterThan(40);
    await touch.move(touch.from.x, 40);
    await touch.up();
    await scroller(page).evaluate((el) => (el.scrollTop = 0));
    const name = await middle(page, 5, '[data-testid=trip-poi-name]');
    await touch.swipe(name.x, name.y, name.y - 200);
    await expect(page.getByTestId('poi-drag-layer')).toHaveCount(0);
    await expect.poll(top).toBeGreaterThan(40);
  });

  test('끌지 않고도 ⋯와 키보드로 순서와 날짜를 바꾼다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    await choosePoiMenu(page, '아래로', poiRow(page, 2));
    await expect
      .poll(() => state.moves.at(-1))
      .toEqual({ poiId: pid(2), body: { day_index: 2, before_poi_id: pid(4) } });
    await expect.poll(async () => (await names(page, 2))[1]).toBe('달빛마루 전망대');

    await choosePoiMenu(page, '다른 날짜로', poiRow(page, 2));
    await page.getByRole('button', { name: '4일차로' }).tap();
    await expect
      .poll(() => state.moves.at(-1))
      .toEqual({ poiId: pid(2), body: { day_index: 4, before_poi_id: null } });
    await expect.poll(async () => (await names(page, 4)).at(-1)).toBe('달빛마루 전망대');

    // 고르지 않은 날짜의 장소도 같다.
    const button = poiRow(page, 7).locator('button[aria-current]');
    await button.focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expect
      .poll(() => state.moves.at(-1))
      .toEqual({ poiId: pid(7), body: { day_index: 3, before_poi_id: pid(6) } });
    await expect(button).toBeFocused();
  });
});

test.describe('여행 목록 — 시트 높이와 밀기', () => {
  test('날짜를 골라도 사용자가 정한 높이를 지킨다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const expand = page.getByTestId('trip-panel-expand');
    const full = await height(page);
    for (const n of [2, 3, 1]) await page.getByRole('tab', { name: new RegExp(`${n}일차$`) }).tap();
    expect(await height(page)).toBe(full);
    await expand.tap();
    await expect(expand).toHaveAccessibleName('패널 펼치기');
    const half = await height(page);
    expect(half).toBeLessThan(full - 200);
    await page.getByRole('tab', { name: /2일차$/ }).tap();
    expect(await height(page)).toBe(half);
    // 닫았다 다시 열어도 같은 높이다.
    await page.getByTestId('trip-view-switch').tap();
    await expect(list(page)).toBeHidden();
    await page.getByTestId('trip-view-switch').tap();
    expect(await height(page)).toBe(half);
  });

  test('위로 밀면 펼치고, 아래로 밀면 닫고, 조금 밀면 제자리다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const touch = await finger(page);
    const full = await height(page);
    const head = async () => (await list(page).boundingBox())!.y + 28;
    let y = await head();
    await touch.swipe(120, y, y + 50, 200);
    expect(await height(page)).toBe(full);

    await page.getByTestId('trip-panel-expand').tap();
    expect(await height(page)).toBeLessThan(full);
    y = await head();
    await touch.swipe(120, y, y - 200);
    await expect(page.getByTestId('trip-panel-expand')).toHaveAccessibleName('패널 줄이기');
    expect(await height(page)).toBe(full);
    // 펼친 뒤 뒤로 가기는 하나도 늘지 않는다(아래 닫기까지 지나 마지막에 확인).
    y = await head();
    await touch.swipe(120, y, y + 300);
    await expectMapOnly(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('내용은 맨 위에 있을 때만 아래로 밀어 닫는다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const touch = await finger(page);
    await scroller(page).evaluate((el) => (el.scrollTop = 150));
    await touch.swipe(150, 400, 480, 200); // 멈췄다 떼어 미끄러지지 않게 한다
    await expect(list(page)).toBeVisible();
    await scroller(page).evaluate((el) => (el.scrollTop = 0));
    await touch.swipe(150, 350, 650);
    await expectMapOnly(page);
  });

  test('스크롤한 내용 위에서 위로 밀어도 보던 자리를 잃지 않는다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const touch = await finger(page);
    const full = await height(page);
    await page.getByTestId('trip-panel-expand').tap();
    const half = await height(page);
    const top = () => scroller(page).evaluate((el) => Math.round(el.scrollTop));
    await scroller(page).evaluate((el) => (el.scrollTop = 150));
    const y = (await scroller(page).boundingBox())!.y + 200;
    await touch.swipe(150, y, y - 30, 200); // 조금 밀면 제자리
    expect(await height(page)).toBe(half);
    expect(await top()).toBe(150);
    await touch.swipe(150, y, y - 120, 200); // 더 밀면 펼친다
    await expect(page.getByTestId('trip-panel-expand')).toHaveAccessibleName('패널 줄이기');
    expect(await height(page)).toBe(full);
    // 펼치면 보이는 만큼 끝까지의 거리가 줄 수 있다.
    const most = await scroller(page).evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(await top()).toBe(Math.min(150, most));
    expect(most).toBeGreaterThan(50);
  });

  test('메뉴나 창을 연 채 밀면 시트는 그대로다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const touch = await finger(page);
    await poiRow(page, 2).getByTestId('day-weather').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await touch.swipe(150, 450, 750);
    await expect(list(page)).toBeVisible();
  });
});

test.describe('여행 목록 — 뒤로 가기', () => {
  test('날짜를 여러 번 고르고 펼쳐도 뒤로 한 번에 나간다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    for (const n of [1, 2, 3]) await page.getByRole('tab', { name: new RegExp(`${n}일차$`) }).tap();
    await page.getByTestId('trip-panel-expand').tap();
    await page.getByTestId('trip-panel-expand').tap();
    await back(page, 0);
    await expectLeft(page);
  });

  test('처음 연 목록을 지도 단추로 닫으면 뒤로 한 번, 목록 단추로 열면 지도를 거친다', async ({
    page,
  }) => {
    await mockApi(page);
    await enter(page);
    await page.getByTestId('trip-view-switch').tap();
    await expectMapOnly(page);
    await page.getByRole('button', { name: '일정 목록 보기' }).tap();
    await expectList(page);
    await back(page, 1);
    await expectMapOnly(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('뒤로 가기로 닫은 목록도 다시 열면 보던 자리다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await page.getByTestId('trip-view-switch').tap();
    await page.getByTestId('trip-view-switch').tap();
    await expectList(page);
    await scroller(page).evaluate((el) => (el.scrollTop = 130));
    await back(page, 1);
    await expectMapOnly(page);
    await page.getByTestId('trip-view-switch').tap();
    await expectList(page);
    await expect.poll(() => scroller(page).evaluate((el) => Math.round(el.scrollTop))).toBe(130);
  });

  test('목록에서 연 장소는 뒤로 가기, X, 밀어 닫기 모두 보던 자리의 목록으로 돌아온다', async ({
    page,
  }) => {
    await mockApi(page);
    await enter(page);
    const full = await height(page);
    // 누를 장소가 이미 보이는 자리에서 시작한다.
    await scroller(page).evaluate((el) => (el.scrollTop = 200));
    for (const leave of [
      () => back(page, 1),
      () => page.getByTestId('place-info-close').tap(),
      async () => {
        const box = (await detail(page).boundingBox())!;
        await (await finger(page)).swipe(150, box.y + 24, box.y + 330);
      },
    ]) {
      await openPlace(page, 7);
      await expect(detail(page)).toBeVisible();
      await expect(list(page)).toBeHidden();
      await leave();
      await expectList(page);
      await isSelected(page, 7);
      expect(await height(page)).toBe(full);
      await expect.poll(() => scroller(page).evaluate((el) => Math.round(el.scrollTop))).toBe(200);
    }
    // X로 닫은 창은 앞으로 가기로 되살아나지 않는다.
    await page.goForward({ waitUntil: 'commit', timeout: 1_000 }).catch(() => undefined);
    await expectList(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('펼친 장소 상세도 한 번 밀면 닫힌다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    const half = await height(page, detail(page));
    const touch = await finger(page);
    let box = (await detail(page).boundingBox())!;
    await touch.swipe(150, box.y + 24, box.y - 200);
    await expect.poll(() => height(page, detail(page))).toBeGreaterThan(half + 100);
    box = (await detail(page).boundingBox())!;
    await touch.swipe(150, box.y + 24, box.y + 330);
    await expectList(page);
  });

  test('상세를 미는 도중 손가락 아래 내용이 사라져도 제자리로 돌아가고 뒤로 가기로 닫힌다', async ({
    page,
  }) => {
    await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    const half = await height(page, detail(page));
    // 불러온 내용으로 바뀌며 빠지는 자리를 흉내 낸다.
    await detail(page)
      .locator('[data-slot="detail-sheet-body"]')
      .evaluate((el) => {
        const spot = document.createElement('div');
        spot.id = 'leaving';
        spot.style.height = '60px';
        el.prepend(spot);
      });
    const box = (await page.locator('#leaving').boundingBox())!;
    const touch = await finger(page);
    await touch.down(150, box.y + 30);
    await touch.move(150, box.y + 60);
    await page.locator('#leaving').evaluate((el) => el.remove());
    await touch.move(150, box.y + 70);
    await page.waitForTimeout(150);
    await touch.up();
    await expect.poll(() => detail(page).evaluate((el) => el.style.transform)).toBe('');
    expect(await height(page, detail(page))).toBe(half);
    await back(page, 1);
    await expectList(page);
  });

  test('"일정에서 보기"를 되풀이해도 목록이 뜨고 뒤로 한 번에 나간다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    for (let i = 0; i < 3; i += 1) {
      await openPlace(page, 9);
      await page.getByRole('button', { name: /일정에서 보기$/ }).tap();
      await expectList(page);
      await isSelected(page, 9);
      await expect(poiRow(page, 9)).toBeInViewport();
    }
    await back(page, 0);
    await expectLeft(page);
  });

  test('장소의 날씨까지 들어가면 뒤로는 한 단계씩, X는 바로 목록이다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    const badge = detail(page).getByTestId('weather-badge').first();
    const weather = detail(page).getByTestId('place-info-weather');
    await badge.tap();
    await expect(weather).toBeVisible();
    await back(page, 3); // 상세, 펼친 높이, 날씨. 뒤로 한 번에 날씨와 높이가 함께 돌아온다.
    await expect(detail(page)).toHaveAttribute('data-expanded', 'false');
    await badge.tap();
    await expect(detail(page)).toHaveAttribute('data-expanded', 'true');
    await page.getByTestId('place-info-close').tap();
    await expectList(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('메뉴, 예보 창, 첨부, 비교 창은 뒤로 가면 그것만 닫힌다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    const row = poiRow(page, 3);
    await row.getByTestId('trip-poi-menu').tap();
    const menuItem = page.getByRole('button', { name: '다른 날짜로' });
    await expect(menuItem).toBeVisible();
    await back(page, 1);
    await expect(menuItem).toHaveCount(0);

    await row.getByTestId('day-weather').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await back(page, 1);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await choosePoiMenu(page, '파일 2개', row);
    await expect(row.getByTestId('trip-attachment-list')).toContainText('예약 확인서 1.pdf');
    await back(page, 1);
    await expect(row.getByTestId('trip-attachment-panel')).toHaveCount(0);

    await openDayMenu(page, 2);
    await page.getByTestId('trip-day-optimize-open').tap();
    await expect(page.getByTestId('trip-optimize-distance')).toBeVisible();
    await back(page, 1);
    await expect(page.getByTestId('trip-optimize-distance')).toHaveCount(0);

    await expectList(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('장소 상세에서 새로 고치면 목록이 열리고 뒤로 한 번에 나간다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    await expect(detail(page)).toBeVisible();
    await page.reload();
    await expect(poiRow(page, 4)).toBeVisible();
    await expectList(page);
    await expect(async () => {
      await page.goBack({ waitUntil: 'commit', timeout: 2_000 }).catch(() => undefined);
      expect(new URL(page.url()).pathname).toBe('/trips');
    }).toPass({ timeout: 2_500 });
  });

  test('← 단추로 여행 목록에 나간 뒤 뒤로 가도 그 여행이 다시 열리지 않는다', async ({ page }) => {
    await mockApi(page);
    await page.goto('/legal/terms');
    await enter(page);
    await openPlace(page, 4);
    await page.getByTestId('place-info-close').tap();
    await page.getByRole('link', { name: '여행 목록' }).first().tap();
    await expectLeft(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });

  test('다른 화면에서 바로 온 여행도 ← 단추로 나가면 다시 열리지 않는다', async ({ page }) => {
    await mockApi(page);
    await page.goto('/legal/terms');
    await page.goto(`/trips/${tripId}`);
    await page.getByRole('link', { name: '여행 목록' }).first().tap();
    await expectLeft(page);
    await page.goBack();
    await expect(page).toHaveURL(/\/legal\/terms$/);
  });
});

test.describe('여행 목록 — 장소 줄', () => {
  test('모든 날짜에 그날 날씨가 보이고, 창을 열 때만 그 장소를 요청한다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    await expect(poiRow(page, 1).getByTestId('day-weather-empty')).toBeAttached(); // 지난 날
    await expect(poiRow(page, 2).getByTestId('day-weather')).toContainText('11°');
    await expect(poiRow(page, 6).getByTestId('day-weather')).toContainText('14°/4°');
    await expect(poiRow(page, 10).getByTestId('day-weather')).toContainText('14°/4°');
    await expect(poiRow(page, 3).getByTestId('trip-poi-menu')).toHaveAccessibleName(/파일 2개$/);
    for (const n of [1, 2, 3]) await page.getByRole('tab', { name: new RegExp(`${n}일차$`) }).tap();
    const perPlace = () => state.gets.filter((path) => /\/pois\/.*\/(weather|attach)/.test(path));
    expect(perPlace()).toEqual([]);
    await poiRow(page, 6).getByTestId('day-weather').tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect.poll(() => perPlace().filter((path) => path.includes(pid(6))).length).toBe(1);
    expect(perPlace()).toHaveLength(1);
  });

  for (const width of [390, 360]) {
    test(`${width}px에서 이름, 제목, 장소 수, 단추가 잘리지 않는다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      await mockApi(page);
      await enter(page);
      for (let n = 1; n <= 10; n += 1) {
        const name = poiRow(page, n).getByTestId('trip-poi-name');
        const fits = await name.evaluate((el) => {
          const lines = el.clientHeight / parseFloat(getComputedStyle(el).lineHeight);
          return { cut: el.scrollHeight > el.clientHeight + 1, lines: Math.round(lines) };
        });
        expect(fits.cut).toBe(false);
        expect(fits.lines).toBeLessThanOrEqual(2);
      }
      const inside = (box: { x: number; width: number }) => {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      };
      for (const id of ['trip-panel-expand', 'trip-view-switch'])
        inside((await page.getByTestId(id).boundingBox())!);
      await page.getByTestId('trip-view-switch').tap();
      const summary = page.getByTestId('trip-header-summary');
      await expect(summary).toContainText('10곳');
      const cut = await summary.evaluate(
        (el) =>
          el.scrollWidth > el.clientWidth + 1 ||
          [...el.children].some((part) => part.scrollWidth > part.clientWidth + 1),
      );
      expect(cut).toBe(false);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    });
  }

  test('보기만 하는 동행에게는 손잡이와 편집 항목이 없고 파일만 있다', async ({ page }) => {
    await mockApi(page, guestId);
    await enter(page);
    await expect(page.getByTestId('trip-actions-menu')).toBeVisible();
    await expect(page.getByRole('tab', { name: '공유' })).toHaveCount(0);
    await expect(page.getByTestId('trip-add-day')).toHaveCount(0);
    await expect(page.getByTestId('trip-map-place-search')).toHaveCount(0);
    await expect(page.locator('[data-poi-drag-handle]')).toHaveCount(0);
    await poiRow(page, 3).getByTestId('trip-poi-menu').tap();
    await expect(page.getByRole('button', { name: '파일 2개', exact: true })).toBeVisible();
    for (const name of ['장소 편집', '위로', '아래로', '다른 날짜로', '장소 삭제'])
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await back(page, 1);
    await expect(page.getByRole('button', { name: '2일차 메뉴', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('trip-day-optimize-open')).toHaveCount(0);
  });

  test('일정에서 삭제 — 이름을 확인하고 취소하거나 이 여행의 한 항목만 지운다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    // 같은 날 첫 번째와 세 번째에 같은 원본을 같은 이름으로 담았다.
    const visits = state.view.days[1]!.pois;
    visits[0] = { ...visits[2]!, poi_id: pid(2), sort_order: visits[0]!.sort_order };
    visits[2]!.version = 7;
    await enter(page);
    await openPlace(page, 4);
    const remove = detail(page).getByRole('button', { name: '일정에서 삭제' });
    await remove.tap();
    const dialog = page.getByTestId('poi-delete-confirm');
    await expect(dialog).toContainText('2일차 · 3번째 방문 · 소담책방');
    await expect(dialog).toContainText('메모와 첨부 파일');
    await expect(dialog).toContainText('다른 여행');
    await dialog.getByRole('button', { name: '취소' }).tap();
    await expect(remove).toBeVisible();
    expect(state.deletes).toEqual([]);
    await remove.tap();
    await dialog.getByRole('button', { name: '일정에서 삭제' }).tap();
    await expectList(page);
    await expect(poiRow(page, 4)).toHaveCount(0);
    await expect(poiRow(page, 2)).toContainText('소담책방');
    expect(state.deleteVersions).toEqual(['7']);
    expect(state.deletes).toEqual([
      expect.stringMatching(new RegExp(`/trips/${tripId}/pois/${pid(4)}$`)),
    ]);
    await back(page, 0);
    await expectLeft(page);
  });

  test('일정에서 삭제 — 참여한 편집자는 실패를 확인창에서 보고 다시 시도한다', async ({ page }) => {
    const state = await mockApi(page, guestId);
    state.view.companions[0]!.role = 'editor';
    state.failDelete = true;
    await enter(page);
    await openPlace(page, 2);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    const dialog = page.getByTestId('poi-delete-confirm');
    const confirm = dialog.getByRole('button', { name: '일정에서 삭제' });
    await confirm.tap();
    await expect(dialog.getByRole('alert')).toContainText('장소를 삭제하지 못했습니다.');
    await expect(detail(page)).toBeVisible();
    await expect(confirm).toBeEnabled();
    state.failDelete = false;
    await confirm.tap();
    await expectList(page);
    await expect(poiRow(page, 2)).toHaveCount(0);
    expect(state.deletes).toHaveLength(2);
  });

  test('일정에서 삭제 — 버전 충돌은 최신 순번과 이름을 보고 다시 확인해야 지운다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    const dialog = page.getByTestId('poi-delete-confirm');
    const confirm = dialog.getByRole('button', { name: '일정에서 삭제' });
    const visits = state.view.days[1]!.pois;
    const changed = visits.splice(2, 1)[0]!;
    visits.unshift({ ...changed, version: 8, title: '소담책방 본점', sort_order: '000001' });
    await confirm.tap();
    await expect(dialog).toContainText('2일차 · 1번째 방문 · 소담책방 본점');
    await expect(dialog.getByRole('alert')).toContainText('다시 확인');
    expect(state.deleteVersions).toEqual(['1']);
    await confirm.tap();
    await expectList(page);
    await expect(poiRow(page, 4)).toHaveCount(0);
    expect(state.deleteVersions).toEqual(['1', '8']);
  });

  test('일정에서 삭제 — 삭제와 조회가 모두 실패하면 오류를 유지하고 조회부터 재시도한다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    await enter(page);
    await openPlace(page, 2);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    state.failDelete = state.failTrip = true;
    const dialog = page.getByTestId('poi-delete-confirm');
    await dialog.getByRole('button', { name: '일정에서 삭제' }).tap();
    await expect(dialog.getByRole('alert')).toContainText('장소를 삭제하지 못했습니다.');
    await expect(dialog).toContainText('최신 일정을 불러오지 못했습니다.');
    await expect(detail(page)).toBeVisible();
    state.failTrip = state.failDelete = false;
    await dialog.getByRole('button', { name: '일정 다시 불러오기' }).tap();
    await expect(dialog).toContainText('최신 일정을 불러왔습니다.');
    expect(state.deletes).toHaveLength(1);
    await dialog.getByRole('button', { name: '일정에서 삭제' }).tap();
    await expectList(page);
    await expect(poiRow(page, 2)).toHaveCount(0);
    expect(state.deletes).toHaveLength(2);
  });

  test('일정에서 삭제 — 삭제 성공 뒤 조회가 끊겨도 방문과 첨부는 사라지고 조회만 재시도한다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    await enter(page);
    const row = poiRow(page, 3);
    await choosePoiMenu(page, '파일 2개', row);
    await expect(row.getByTestId('trip-attachment-list')).toContainText('예약 확인서 1.pdf');
    const dayLoads = () => state.gets.filter((path) => path.endsWith('/days/2/attachments')).length;
    const before = dayLoads();
    await openPlace(page, 3);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    state.failTrip = true;
    await page.getByTestId('poi-delete-confirm-confirm').tap();
    await expectList(page);
    await expect(row).toHaveCount(0);
    await expect(page.getByText('예약 확인서 1.pdf')).toHaveCount(0);
    await expect.poll(dayLoads).toBeGreaterThan(before);
    const warning = page.getByTestId('poi-delete-reload');
    await expect(warning).toContainText('일정에서 삭제했습니다.');
    state.failTrip = false;
    state.view.days[1]!.pois[0]!.title = '다시 받은 전망대';
    await warning.getByRole('button', { name: '다시 시도' }).tap();
    await expect(warning).toHaveCount(0);
    await expect(poiRow(page, 2)).toContainText('다시 받은 전망대');
    expect(state.deletes).toHaveLength(1);
  });

  test('일정에서 삭제 — 재조회가 접근을 거부하면 기존 일정도 가린다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    state.denyTrip = true;
    await page.getByTestId('poi-delete-confirm-confirm').tap();
    await expect(page.getByTestId('trip-detail-error')).toBeVisible();
    await expect(page.getByTestId('trip-detail-shell')).toHaveCount(0);
  });

  test('일정에서 삭제 — 보기 동행의 상세에는 삭제 단추가 없다', async ({ page }) => {
    await mockApi(page, guestId);
    await enter(page);
    await openPlace(page, 4);
    await expect(detail(page).getByTestId('place-show-in-plan')).toBeVisible();
    await expect(detail(page).getByRole('button', { name: '일정에서 삭제' })).toHaveCount(0);
  });

  test('10분이 지나 돌아오면 다시 받고, 실패해도 보던 화면을 둔다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    const loads = () => state.gets.filter((path) => path.endsWith(`/trips/${tripId}`)).length;
    const comeBack = () =>
      page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const before = loads();
    await comeBack();
    await page.clock.setSystemTime(NOW + 11 * 60_000);
    await choosePoiMenu(page, '장소 편집', poiRow(page, 2));
    await expect(page.getByTestId('poi-editor')).toBeVisible();
    await comeBack(); // 편집 중에는 받지 않는다
    expect(loads()).toBe(before);
    await page.getByTestId('poi-editor').getByRole('button', { name: '취소' }).tap();
    await expect(page.getByTestId('poi-editor')).toHaveCount(0);
    state.failTrip = true;
    // 돌아올 때 두 신호가 함께 온다. 한 번만 받고, 실패해도 보던 화면이다.
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
    });
    await expect.poll(loads).toBe(before + 1);
    await expect(page.getByTestId('trip-detail-error')).toHaveCount(0);
    await expect(poiRow(page, 2)).toBeVisible();
    state.failTrip = false;
    await comeBack();
    await expect.poll(loads).toBe(before + 2);
  });
});

test.describe('여행 목록 — 편집 중에 들어온 동행의 수정', () => {
  /** 10분 뒤 돌아와 여행을 다시 받는데 응답이 늦다. 그 사이 동행의 수정이 담긴 응답을 `release`로 보낸다. */
  async function comeBackSlowly(page: Page, state: Awaited<ReturnType<typeof mockApi>>) {
    const view = structuredClone(state.view) as Trip;
    view.trip = { ...view.trip, version: 2, title: '동행이 고친 제목' };
    const target = view.days[1]!.pois[0]! as { version: number; user_note: string | null };
    Object.assign(target, { version: 2, user_note: '동행이 고친 메모' });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const patches: { ifMatch: string | undefined; body: unknown }[] = [];
    let asked = 0;
    await page.route(/\/trips\/[0-9a-f-]{36}(\/pois\/[0-9a-f-]{36})?$/, async (route, request) => {
      if (request.method() === 'DELETE') return route.fallback();
      if (request.method() === 'PATCH') {
        patches.push({ ifMatch: request.headers()['if-match'], body: request.postDataJSON() });
        return route.fulfill({
          status: 409,
          json: { error: { code: 'VERSION_CONFLICT', message: '충돌' } },
        });
      }
      if (new URL(request.url()).hostname !== 'pinvi-api.e2e.invalid') return route.fallback();
      asked += 1;
      if (asked === 1) await gate;
      return route.fulfill({ json: { data: view } });
    });
    await page.clock.setSystemTime(NOW + 11 * 60_000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => asked).toBe(1);
    return { release, patches };
  }

  test('일정에서 삭제 — 확인 중 동행이 장소를 고치면 이전 확인은 무효다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    const { release } = await comeBackSlowly(page, state);
    await openPlace(page, 2);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    await expect(page.getByTestId('poi-delete-confirm')).toBeVisible();
    release();
    await expect(page.getByTestId('poi-delete-confirm')).toHaveCount(0);
    await expect(detail(page)).toContainText('동행이 고친 메모');
    expect(state.deletes).toEqual([]);
  });

  test('일정에서 삭제 — 확인 중 편집 권한이 사라지면 확인창과 단추가 닫힌다', async ({ page }) => {
    const state = await mockApi(page, guestId);
    state.view.companions[0]!.role = 'editor';
    await enter(page);
    state.view.companions[0]!.role = 'viewer';
    const { release } = await comeBackSlowly(page, state);
    await openPlace(page, 4);
    const remove = detail(page).getByRole('button', { name: '일정에서 삭제' });
    await remove.tap();
    await expect(page.getByTestId('poi-delete-confirm')).toBeVisible();
    release();
    await expect(page.getByTestId('poi-delete-confirm')).toHaveCount(0);
    await expect(detail(page)).toBeVisible();
    await expect(remove).toHaveCount(0);
    expect(state.deletes).toEqual([]);
  });

  test('장소: 연 때의 version으로 저장해 충돌 창이 뜬다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    const { release, patches } = await comeBackSlowly(page, state);
    await choosePoiMenu(page, '장소 편집', poiRow(page, 2));
    const editor = page.getByTestId('poi-editor');
    await editor.getByLabel('링크').fill('https://example.com/');
    release();
    await expect(page.getByRole('heading', { name: '동행이 고친 제목' })).toBeVisible();
    await editor.getByRole('button', { name: '저장' }).tap();
    await expect(page.getByTestId('conflict-dialog')).toContainText('동행이 고친 메모');
    expect(patches.map((item) => item.ifMatch)).toEqual(['1']);
  });

  test('여행 정보: 연 때의 version으로 저장해 충돌 창이 뜬다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    const { release, patches } = await comeBackSlowly(page, state);
    await (await openTripMenu(page)).getByTestId('trip-edit').tap();
    const dialog = page.getByTestId('trip-edit-dialog');
    await dialog.getByLabel('지역').fill('다른 가상 지역');
    release();
    await expect(page.getByText('동행이 고친 제목').first()).toBeAttached();
    await page.getByTestId('trip-edit-save').tap();
    await expect(page.getByTestId('conflict-dialog')).toContainText('동행이 고친 제목');
    expect(patches.map((item) => item.ifMatch)).toEqual(['1']);
  });
});

test.describe('여행 목록 — 동선 최적화', () => {
  test('저장하다 끊기면 창 안에서 알리고 순서는 그대로 두며, 다시 시도할 수 있다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    await enter(page);
    const order = await names(page, 2);
    await openDayMenu(page, 2);
    await page.getByTestId('trip-day-optimize-open').tap();
    await expect(page.getByTestId('trip-optimize-distance')).toBeVisible();
    state.failTrip = true;
    const cut = /\/optimize$/;
    await page.route(cut, (route) => route.abort('connectionfailed'));
    await page.getByRole('button', { name: '이 순서로 바꾸기' }).tap();
    const dialog = page.getByTestId('trip-optimize-dialog');
    await expect(dialog.getByRole('alert')).toContainText('확인하지 못했어요');
    await expect(page.getByTestId('trip-detail-error')).toHaveCount(0);
    expect(await names(page, 2)).toEqual(order);
    state.failTrip = false;
    await page.unroute(cut);
    await dialog.getByRole('button', { name: '다시 시도' }).tap();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => names(page, 2)).toEqual([order[0], order[2], order[1], order[3]]);
  });

  test('⋯에서 열어 새 순서와 전 자리를 보고 바꾼다. 첫 장소는 그대로다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    const order = await names(page, 2);
    const open = async (dayIndex: number) => {
      await openDayMenu(page, dayIndex);
      await page.getByTestId('trip-day-optimize-open').tap();
    };
    await open(2);
    await expect(page.getByTestId('trip-optimize-distance')).toContainText('6.0km');
    const rows = page.getByTestId('trip-optimize-order').getByRole('listitem');
    await expect(rows.nth(0)).toContainText('달빛마루 전망대');
    await expect(rows.nth(0)).toContainText('그대로');
    await expect(rows.nth(1)).toContainText('소담책방');
    await expect(rows.nth(1)).toContainText('전 3번째');
    await page.getByRole('button', { name: '취소' }).tap();
    expect(await names(page, 2)).toEqual(order);

    await open(2);
    await page.getByRole('button', { name: '이 순서로 바꾸기' }).tap();
    await expect(page.getByTestId('trip-optimize-order')).toHaveCount(0);
    await expect.poll(() => names(page, 2)).toEqual([order[0], order[2], order[1], order[3]]);
    expect(state.optimize.at(-1)).toMatchObject({
      persist: true,
      start_poi_id: pid(2),
      base_poi_ids: [pid(2), pid(3), pid(4), pid(5)],
      expected_poi_ids: [pid(2), pid(4), pid(3), pid(5)],
    });

    // 장소가 적은 날짜에서는 쓸 수 없고 이유가 보인다.
    await openDayMenu(page, 4);
    await expect(page.getByTestId('trip-day-optimize-open')).toBeDisabled();
    await back(page, 1);
    await back(page, 0);
    await expectLeft(page);
  });
});

/** 파일 탭에서 바꾼 방문만 버전을 올린다. 여행 상세를 다시 받아야 바뀐 버전을 알 수 있다. */
async function openVisitFiles(page: Page, state: Awaited<ReturnType<typeof mockApi>>) {
  const visit = state.view.days[1]!.pois[1]!;
  const files = [attachment(1, visit.poi_id), attachment(2, visit.poi_id)];
  const added = attachment(3, visit.poi_id);
  const path = `**/trips/${tripId}/pois/${visit.poi_id}/attachments`;
  await page.route('**/storage/upload-urls', (route) =>
    route.fulfill({
      json: {
        data: {
          method: 'PUT',
          bucket: added.bucket,
          storage_key: added.storage_key,
          upload_url: 'http://127.0.0.1:9555/visit.pdf',
          headers: { 'Content-Type': added.content_type },
          expires_at: '2027-03-06T12:00:00+09:00',
          max_upload_bytes: 10485760,
          public_url: null,
        },
      },
    }),
  );
  await page.route('http://127.0.0.1:9555/visit.pdf', (route) =>
    route.fulfill({ status: 200, body: '' }),
  );
  await page.route(path, (route, request) => {
    if (request.method() === 'GET') return route.fulfill({ json: { data: files } });
    if (request.method() !== 'POST') return route.fallback();
    files.push(added);
    visit.attachment_count = files.length;
    visit.version += 1;
    return route.fulfill({ status: 201, json: { data: added } });
  });
  await page.route(`${path}/${files[0]!.attachment_id}`, (route, request) => {
    if (request.method() !== 'DELETE') return route.fallback();
    files.shift();
    visit.attachment_count = files.length;
    visit.version += 1;
    return route.fulfill({ status: 204 });
  });
  await enter(page);
  await poiRow(page, 3).locator('button[aria-current]').click();
  await expect(detail(page)).toContainText(visit.title);
  await page.getByRole('tab', { name: '파일', exact: true }).click();
  const section = page.getByRole('region', { name: '첨부' }).filter({
    has: page.getByRole('heading', { name: `${visit.title} 파일`, exact: true }),
  });
  await section.getByRole('button', { name: /목록 열기/ }).click();
  await expect(section.getByRole('listitem')).toHaveCount(2);
  return section;
}

test.describe('데스크톱 일정에서 삭제', () => {
  test.use({ viewport: { width: 1366, height: 900 }, isMobile: false, hasTouch: false });

  test('파일 탭에서 첨부하면 여행 갱신을 기다린 뒤 최신 버전으로 한 번만 삭제한다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    const section = await openVisitFiles(page, state);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) =>
        url.hostname === 'pinvi-api.e2e.invalid' && url.pathname.endsWith(`/trips/${tripId}`),
      async (route) => {
        await held;
        await route.fallback();
      },
      { times: 1 },
    );
    const remove = detail(page).getByRole('button', { name: '일정에서 삭제' });
    try {
      await section.getByTestId('attachment-input').setInputFiles({
        name: '예약 확인서 3.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.alloc(2048),
      });
      await expect(section).toContainText('예약 확인서 3.pdf');
      await page.getByRole('tab', { name: '일정', exact: true }).click();
      await expect(remove).toBeDisabled();
      await expect(poiRow(page, 3).locator('[data-poi-drag-handle]')).toHaveCount(0);
      expect(state.deletes).toEqual([]);
    } finally {
      release();
    }
    await expect(poiRow(page, 3).getByTestId('trip-poi-menu')).toHaveAccessibleName(/파일 3개/);
    await remove.click();
    await page.getByTestId('poi-delete-confirm-confirm').click();
    await expect(poiRow(page, 3)).toHaveCount(0);
    expect(state.deletes).toEqual([expect.stringMatching(new RegExp(`/pois/${pid(3)}$`))]);
    expect(state.deleteVersions).toEqual(['2']);
  });

  test('파일 탭에서 첨부 삭제 후 조회가 끊기면 조회만 다시 받고 첫 이동에 새 버전을 보낸다', async ({
    page,
  }) => {
    const state = await mockApi(page);
    const section = await openVisitFiles(page, state);
    await section
      .getByRole('listitem')
      .filter({ hasText: '예약 확인서 1.pdf' })
      .getByRole('button', { name: '삭제', exact: true })
      .click();
    state.failTrip = true;
    await page.getByTestId('trip-attachment-delete-confirm').click();
    const warning = page.getByTestId('poi-attachment-reload');
    await expect(warning).toContainText('첨부 파일을 변경했습니다.');
    await expect(section.getByRole('listitem')).toHaveCount(1);
    await expect(section).toContainText('예약 확인서 2.pdf');
    await page.getByRole('tab', { name: '일정', exact: true }).click();
    const row = poiRow(page, 3);
    await expect(row.locator('[data-poi-drag-handle]')).toHaveCount(0);
    await expect(detail(page).getByRole('button', { name: '일정에서 삭제' })).toBeDisabled();
    state.failTrip = false;
    await warning.getByRole('button', { name: '다시 시도' }).click();
    await expect(warning).toHaveCount(0);
    await expect(row.getByTestId('trip-poi-menu')).toHaveAccessibleName(/파일 1개/);
    expect(state.moves).toEqual([]);
    await choosePoiMenu(page, '아래로', row);
    await expect.poll(async () => (await names(page, 2))[2]).toBe('푸른언덕 수목원 온실 카페 본관');
    expect(state.moves).toEqual([{ poiId: pid(3), body: { day_index: 2, before_poi_id: pid(5) } }]);
    expect(state.moveVersions).toEqual(['2']);
  });

  test('행 메뉴로 다른 항목을 지워도 선택한 상세는 유지된다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await poiRow(page, 4).locator('button[aria-current]').click();
    await expect(detail(page)).toContainText('소담책방');
    await choosePoiMenu(page, '장소 삭제', poiRow(page, 2));
    await page.getByTestId('poi-delete-confirm-confirm').click();
    await expect(poiRow(page, 2)).toHaveCount(0);
    await isSelected(page, 4);
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).click();
    await expect(page.getByTestId('poi-delete-confirm')).toContainText('소담책방');
    await page.getByTestId('poi-delete-confirm-confirm').click();
    await expect(detail(page)).toHaveCount(0);
    await expect(poiRow(page, 4)).toHaveCount(0);
    await expect(page.getByTestId('trip-layer-list')).toBeFocused();
  });
});

test.describe('여행 목록 시트와 지도', () => {
  test.skip(process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1', 'VWorld canvas 검증 환경에서 실행');

  /** 목록을 닫고 지도에서 핀을 눌러 상세까지 연다. */
  async function openFromMap(page: Page, name: string) {
    await page.getByTestId('trip-view-switch').tap();
    await expect(list(page)).toBeHidden();
    const map = page.getByTestId('trip-detail-map');
    await expect(
      map.locator(
        '.maplibregl-ctrl-zoom-in, [data-testid=map-zoom-in], [data-testid=map-zoom-out]',
      ),
    ).toHaveCount(0);
    await expect(map.getByRole('button', { name: '지도 종류' })).toBeInViewport();
    await page
      .getByTestId('trip-detail-map')
      .getByRole('button', { name: new RegExp(name) })
      .first()
      .dispatchEvent('click');
    const more = page.getByTestId('trip-map-detail-open');
    await expect(more.or(detail(page))).toBeVisible();
    if (await more.isVisible()) await more.tap();
  }

  test('지도에서 연 장소는 X와 뒤로 가기 모두 지도로 돌아간다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await openFromMap(page, '소담책방');
    await expect(detail(page)).toBeVisible();
    await page.getByTestId('place-info-close').tap();
    // 미리보기에서 연 상세는 그 미리보기로 돌아온다(2027-01-01).
    const preview = page.getByTestId('trip-map-detail-open');
    await expect(preview).toBeVisible();
    await preview.tap();
    await expect(detail(page)).toBeVisible();
    await back(page, 2);
    await expect(preview).toBeVisible();
    await back(page, 1);
    await expect(preview).toHaveCount(0);
    await expectMapOnly(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('반 높이 목록 위의 지도에 시트 바탕색 띠가 남지 않는다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await page.getByTestId('trip-panel-expand').tap();
    await height(page);
    const top = (await list(page).boundingBox())!.y;
    // 분류 칩 아래부터 시트 바로 위까지 왼쪽 한 줄의 색을 본다. 시험 지도는 한 가지 색이다.
    const shot = (
      await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 843 } })
    ).toString('base64');
    const white = await page.evaluate(
      async ([data, end]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        let count = 0;
        for (let y = 180; y < Number(end) - 12; y += 1) {
          const [r, g, b] = context.getImageData(30, y, 1, 1).data;
          if (r! > 250 && g! > 250 && b! > 250) count += 1;
        }
        return count;
      },
      [shot, String(top)],
    );
    expect(white).toBe(0);
  });

  test('핀을 골라 닫힌 목록도 다시 열면 보던 자리다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await page.getByTestId('trip-panel-expand').tap(); // 반 높이라 지도가 보인다
    await height(page);
    await scroller(page).evaluate((el) => (el.scrollTop = 140));
    await page
      .getByTestId('trip-detail-map')
      .getByRole('button', { name: /소담책방/ })
      .first()
      .dispatchEvent('click');
    await expect(list(page)).toBeHidden();
    const more = page.getByTestId('trip-map-detail-open');
    await expect(more.or(detail(page))).toBeVisible();
    await page.getByTestId('trip-view-switch').tap();
    await expectList(page);
    await expect.poll(() => scroller(page).evaluate((el) => Math.round(el.scrollTop))).toBe(140);
  });

  test('목록에서 연 상세 위로 다른 핀을 길게 누르면 그 장소의 편집기가 보인다', async ({
    page,
  }) => {
    await mockApi(page);
    await enter(page);
    await openPlace(page, 10);
    await expect(detail(page)).toBeVisible();
    await page
      .getByTestId('trip-detail-map')
      .getByRole('button', { name: /소담책방/ })
      .first()
      .dispatchEvent('contextmenu');
    await expectList(page);
    await expect(poiRow(page, 4).getByTestId('poi-editor')).toBeVisible();
    await isSelected(page, 4);
    await expect(poiRow(page, 4)).toBeInViewport();
    await expect(page.getByRole('tab', { name: /2일차$/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('일정에서 삭제 — 지도에서 연 장소를 지우면 선택과 핀이 사라진다', async ({ page }) => {
    const state = await mockApi(page);
    await enter(page);
    await openFromMap(page, '소담책방');
    await detail(page).getByRole('button', { name: '일정에서 삭제' }).tap();
    await page.getByTestId('poi-delete-confirm-confirm').tap();
    await expectMapOnly(page);
    const map = page.getByTestId('trip-detail-map');
    await expect(map.getByRole('button', { name: /소담책방/ })).toHaveCount(0);
    await expect(page.getByTestId('trip-map-detail-open')).toHaveCount(0);
    expect(state.deletes).toHaveLength(1);
    await back(page, 0);
    await expectLeft(page);
  });

  test('지도 → 장소 → 일정에서 보기 → 뒤로는 지도다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await openFromMap(page, '소담책방');
    await page.getByRole('button', { name: /일정에서 보기$/ }).tap();
    await expectList(page);
    await isSelected(page, 4);
    await expect(poiRow(page, 4)).toBeInViewport();
    await back(page, 1);
    await expectMapOnly(page);
    await back(page, 0);
    await expectLeft(page);
  });

  test('담지 않은 장소를 추가하면 목록이 열려 새 장소가 보인다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await page.getByRole('tab', { name: /2일차$/ }).tap();
    await page.getByTestId('trip-view-switch').tap();
    await page
      .getByTestId('trip-detail-map')
      .getByRole('button', { name: /물안개 전망 데크/ })
      .first()
      .dispatchEvent('click');
    await page.getByRole('button', { name: '일정에 추가' }).first().tap();
    await expectList(page);
    await isSelected(page, 11);
    await expect(poiRow(page, 11)).toBeInViewport();
    await back(page, 1);
    await expectMapOnly(page);
    await back(page, 0);
    await expectLeft(page);
  });
});

// 터치가 되는 노트북은 창이 넓어지면 상세가 옆 패널로 바뀐다(휴대폰·태블릿은 폭과 관계없이 시트다).
test.describe('터치가 되는 노트북', () => {
  test.use({ isMobile: false, hasTouch: true });
  test('상세를 미는 도중 화면이 넓어져도 X로 닫힌다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await openPlace(page, 4);
    await height(page, detail(page));
    const box = (await detail(page).boundingBox())!;
    // 터치 흉내는 기기를 손가락만 쓰는 것으로 고정한다. 마우스도 쓰는 노트북이 되게 풀고, 손가락 입력은 CDP로 보낸다.
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    const touch = await finger(page);
    await touch.down(150, box.y + 24);
    await touch.move(150, box.y + 70);
    await expect(detail(page)).toHaveAttribute('data-dragging', '');
    // 미는 만큼 실제로 움직였는지 본다. 움직임이 없으면 넓어진 뒤 남을 것도 없어 시험이 아무것도 보지 못한다.
    expect(await detail(page).evaluate((el: HTMLElement) => el.style.transform)).toMatch(
      /^translateY\(\d/,
    );
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(detail(page)).toHaveAttribute('data-docked', 'true');
    await touch.up();
    await page.getByTestId('place-info-close').click();
    await expect(detail(page)).toHaveCount(0);
  });
});

test('목록에서 프로필 메뉴를 열고 닫아도 현재 여행을 유지한다', async ({ page }) => {
  await mockApi(page);
  await enter(page);
  await page.getByTestId('trip-actions-menu').tap();
  await page.getByTestId('trip-actions-profile').tap();
  const menu = page.getByRole('group', { name: '프로필 메뉴' });
  await expect(menu.getByRole('link', { name: 'Telegram 알림' })).toHaveAttribute(
    'href',
    '/settings/telegram',
  );
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(list(page)).toBeVisible();
});

test('프로필에서 여행 메뉴로 돌아오면 프로필 항목에 초점이 간다', async ({ page }) => {
  await mockApi(page);
  await enter(page);
  await page.getByTestId('trip-actions-menu').tap();
  await page.getByTestId('trip-actions-profile').tap();
  await page.getByRole('button', { name: '여행 메뉴로' }).press('Enter');
  await expect(page.getByTestId('trip-actions-profile')).toBeFocused();
});

for (const how of ['터치', '마우스']) {
  test(`프로필을 보다 점 세 개 단추로 닫으면 사라지는 동안에도 여행 메뉴로 바뀌지 않는다 (${how})`, async ({
    page,
  }) => {
    await mockApi(page);
    await enter(page);
    await page.getByTestId('trip-actions-menu').tap();
    await page.getByTestId('trip-actions-profile').tap();
    await expect(page.getByRole('button', { name: '여행 메뉴로' })).toBeVisible();
    // 사라지는 움직임을 길게 늘려 그 사이의 내용을 본다.
    await page.addStyleTag({
      content:
        '@keyframes slow-exit { to { opacity: 0.5 } } [data-state="closed"] { animation: slow-exit 5s !important }',
    });
    const menu = page.getByTestId('trip-actions-menu');
    await (how === '터치' ? menu.tap() : menu.click());
    const closing = page.locator('[role="dialog"][data-state="closed"]');
    await expect(closing).toHaveCount(1);
    await expect(closing.getByRole('button', { name: '여행 메뉴로' })).toHaveCount(1);
    await expect(page.getByTestId('trip-actions-profile')).toHaveCount(0);
  });
}

test('프로필을 보다 Escape를 누르면 여행 메뉴로 돌아오고 한 번 더 누르면 닫힌다', async ({
  page,
}) => {
  await mockApi(page);
  await enter(page);
  await page.getByTestId('trip-actions-menu').tap();
  await page.getByTestId('trip-actions-profile').tap();
  await expect(page.getByRole('button', { name: '여행 메뉴로' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('trip-actions-profile')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('trip-actions')).toHaveCount(0);
  await expect(list(page)).toBeVisible();
});

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [1100, 800],
  [1440, 900],
] as const) {
  test.describe(`여행 메뉴의 오류 ${width}px`, () => {
    const phone = width < 1024;
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    test('복사와 AI 보강이 실패해도 제목과 단추는 제자리이고 오류는 아래 줄에 보인다', async ({
      page,
    }) => {
      await mockApi(page);
      const fail = (route: import('@playwright/test').Route) =>
        route.fulfill({
          status: 500,
          json: { error: { code: 'INTERNAL', message: '잠시 뒤에 다시 시도해 주세요.' } },
        });
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(/\/pois\/ai-backfill$/, fail);
      await page.route(/\/trips\/[0-9a-f-]{36}\/copy$/, async (route) => {
        await held;
        await fail(route);
      });
      await enter(page);
      const header = page.getByTestId('trip-top-panel');
      const title = header.getByRole('heading', { level: 1 });
      const menu = header.getByTestId('trip-actions-menu');
      const places = async () => [await title.boundingBox(), await menu.boundingBox()];
      const before = await places();
      expect(before[0]!.width).toBeGreaterThan(60);
      // 휴대전화에서 목록이 열려 있으면 목록의 탭 아래에 보인다.
      const alert = (phone ? page.getByTestId('trip-detail-panel') : header).getByRole('alert');
      const expectBelow = async () => {
        await expect(alert).toBeVisible();
        expect(await places()).toEqual(before);
        const box = (await alert.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(before[1]!.y + before[1]!.height);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        const tab = (await page.getByRole('tab', { name: '일정', exact: true }).boundingBox())!;
        expect(box.y >= tab.y + tab.height - 1 || box.y + box.height <= tab.y + 1).toBe(true);
      };

      await (await openTripMenu(page)).getByRole('button', { name: '장소 AI 일괄 보강' }).click();
      await expectBelow();

      // 닫히는 중인 메뉴를 열린 것으로 보지 않게 기다린다.
      await expect(page.getByTestId('trip-actions')).toHaveCount(0);
      // 다시 열면 지난 오류는 메뉴 안으로 옮겨 가고, 닫으면 지워진다.
      const actions = await openTripMenu(page);
      await expect(alert).toHaveCount(0);
      await expect(actions.getByRole('alert')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('trip-actions')).toBeHidden();
      await expect(alert).toHaveCount(0);

      // 복사가 도는 동안 메뉴를 닫아도 실패를 알린다.
      await (await openTripMenu(page)).getByRole('button', { name: '여행 복사' }).click();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('trip-actions')).toBeHidden();
      release();
      await expectBelow();
      if (phone) {
        // 지도로 바꾸면 같은 안내가 머리글 아래로 옮겨 간다.
        await header.getByRole('button', { name: '지도 보기' }).tap();
        await expect(header.getByRole('alert')).toBeVisible();
        expect(await places()).toEqual(before);
      }
    });
  });
}

// 1024~1199px은 장소 상세가 일정 자리에 열려 일정을 덮는다.
test.describe('상세가 일정 자리에 열리는 폭', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false });
  const press = (page: Page, n: number) => poiRow(page, n).locator('button[aria-current]');

  test('"일정에서 보기"는 상세를 닫고 그 장소 줄로 간다. 1200px부터는 상세를 남긴다', async ({
    page,
  }) => {
    await mockApi(page);
    await enter(page);
    await press(page, 10).click();
    await expect(detail(page)).toBeVisible();
    await expect(press(page, 10)).toBeHidden();
    await page.getByRole('button', { name: /일정에서 보기$/ }).click();
    await expect(detail(page)).toHaveCount(0);
    await expect(poiRow(page, 10)).toBeInViewport();
    await expect(press(page, 10)).toBeFocused();

    await page.setViewportSize({ width: 1440, height: 900 });
    await press(page, 10).click();
    await page.getByRole('button', { name: /일정에서 보기$/ }).click();
    await expect(poiRow(page, 10)).toBeInViewport();
    await expect(detail(page)).toBeVisible();
  });

  test('접은 일정을 펼치면 상세가 닫히고 일정이 보인다', async ({ page }) => {
    await mockApi(page);
    await enter(page);
    await press(page, 4).click();
    await page.getByRole('button', { name: '패널 접기' }).click();
    await expect(detail(page)).toBeVisible();
    await page.getByRole('button', { name: '패널 열기' }).click();
    await expect(detail(page)).toHaveCount(0);
    await expect(press(page, 4)).toBeVisible();
  });

  test('상세가 일정을 덮은 동안의 장소 추가 실패는 지도 위에 보인다', async ({ page }) => {
    await mockApi(page);
    await page.route(/\/search(\?.*)?$/, (route) =>
      route.fulfill({
        json: { data: { results: [{ source: 'feature', ...NEW_PLACE }], degraded_sources: [] } },
      }),
    );
    await page.route(/\/trips\/[0-9a-f-]{36}\/pois$/, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 500,
            json: { error: { code: 'INTERNAL', message: '저장하지 못했습니다.' } },
          })
        : route.fallback(),
    );
    await enter(page);
    await press(page, 4).click();
    await expect(detail(page)).toBeVisible();
    const search = page.getByTestId('trip-map-place-search');
    await search.getByRole('textbox').fill('물안개');
    await search.getByTestId('map-search-result-feature').first().click();
    const shown = page.getByTestId('poi-mutation-error').filter({ visible: true });
    await expect(shown).toHaveCount(1);
    await expect(page.getByTestId('trip-detail-map').locator(shown)).toHaveCount(1);
    await page.getByTestId('place-info-close').click();
    await expect(list(page).locator(shown)).toHaveCount(1);
  });

  test('표식을 오른쪽 클릭하면 열린 상세를 닫고 편집 칸을 보인다', async ({ page }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    await mockApi(page);
    await enter(page);
    const marker = (name: RegExp) =>
      page.getByTestId('trip-detail-map').getByRole('button', { name }).first();
    const editor = poiRow(page, 4).getByTestId('poi-editor');
    const expectEditor = async () => {
      await expect(page.locator('[data-docked="true"]')).toHaveCount(0);
      await expect(editor).toBeVisible();
      await expect(poiRow(page, 4)).toBeInViewport();
      await editor.getByRole('button', { name: '취소' }).click();
      await expect(editor).toHaveCount(0);
    };
    // 상세가 없을 때
    await marker(/소담책방/).dispatchEvent('contextmenu');
    await expectEditor();
    // 일정 장소의 상세가 열려 있을 때
    await press(page, 10).click();
    await expect(detail(page)).toBeVisible();
    await marker(/소담책방/).dispatchEvent('contextmenu');
    await expectEditor();
    // 지도 장소의 상세가 열려 있을 때
    await marker(/물안개 전망 데크/).dispatchEvent('click');
    await page.getByRole('button', { name: '상세보기' }).first().click();
    await expect(page.locator('[data-docked="true"]')).toBeVisible();
    await marker(/소담책방/).dispatchEvent('contextmenu');
    await expectEditor();
  });

  test('늦게 온 장소 추가 응답이 쓰고 있는 편집 칸의 초점을 빼앗지 않는다', async ({ page }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    await mockApi(page);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/trips\/[0-9a-f-]{36}\/pois$/, async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.fallback();
    });
    await enter(page);
    const marker = (name: RegExp) =>
      page.getByTestId('trip-detail-map').getByRole('button', { name }).first();
    await marker(/물안개 전망 데크/).dispatchEvent('click');
    await page.getByRole('button', { name: '일정에 추가' }).first().click();
    await marker(/소담책방/).dispatchEvent('contextmenu');
    const memo = poiRow(page, 4).getByTestId('poi-editor').getByRole('textbox').last();
    await memo.fill('창가 ');
    const added = page.waitForResponse(
      (response) => /\/pois$/.test(response.url()) && response.request().method() === 'POST',
    );
    release();
    await added;
    await expect(list(page).getByText('물안개 전망 데크')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(memo).toBeFocused();
    await page.keyboard.type('자리');
    await expect(memo).toHaveValue('창가 자리');
  });
});

// 일정이 열린 좁은 데스크톱에서도 검색어와 분류 이름을 읽을 수 있다.
for (const [width, large] of [
  [1024, false],
  [1024, true],
  [1200, false],
  [1440, false],
] as const) {
  test.describe(`여행 지도의 검색칸과 분류 ${width}px${large ? ' 글자 200%' : ''}`, () => {
    test.use({ viewport: { width, height: 768 }, isMobile: false, hasTouch: false });
    test('키보드로 간 분류는 이름과 테두리가 다 보이고 검색어는 잘리지 않는다', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mockApi(page);
      await enter(page);
      if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const input = page.getByTestId('trip-map-place-search').getByRole('textbox');
      const room = await input.evaluate((el: HTMLInputElement) => {
        const style = getComputedStyle(el);
        const context = document.createElement('canvas').getContext('2d')!;
        context.font = style.font;
        return {
          has: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          needs: context.measureText('성수동 카페').width,
        };
      });
      expect(room.has).toBeGreaterThan(room.needs);

      const row = page.getByTestId('map-filter-chips');
      const chips = row.getByRole('button');
      const count = await chips.count();
      expect(count).toBeGreaterThan(5);
      for (const back of [false, true]) {
        await chips.nth(back ? count - 1 : 0).focus();
        for (let step = 0; step < count; step += 1) {
          // 끝까지 넘기면 그쪽 단추가 다음 그리기에서 사라지므로 잠깐 기다린다.
          const covered = () =>
            page.evaluate(() => {
              const chip = document.activeElement!;
              const line = chip.closest('[data-testid="map-filter-chips"]')!;
              const box = chip.getBoundingClientRect();
              const y = box.y + box.height / 2;
              const lineBox = line.getBoundingClientRect();
              // 흐려지는 끝(72px)과 넘기는 단추 밑이 아니어야 한다.
              const fade = 72;
              const from = lineBox.left + (line.scrollLeft > 1 ? fade : 0);
              const to =
                lineBox.right -
                (line.scrollLeft + line.clientWidth < line.scrollWidth - 1 ? fade : 0);
              const hit = [box.left + 2, box.x + box.width / 2, box.right - 2].every((x) =>
                chip.contains(document.elementFromPoint(x, y)),
              );
              return hit && box.left >= from - 2 && box.right <= to + 2
                ? null
                : `${chip.textContent} ${box.left}~${box.right} / ${from}~${to}`;
            });
          await expect.poll(covered).toBeNull();
          await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
        }
      }
    });
  });
}

for (const large of [false, true]) {
  test.describe(`낮은 창의 지도 단추와 분류${large ? ' 글자 200%' : ''}`, () => {
    test.use({ viewport: { width: 1024, height: 600 }, isMobile: false, hasTouch: false });
    test('넘기는 단추와 지도 단추가 서로 가리지 않는다', async ({ page }) => {
      await mockApi(page);
      await enter(page);
      if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const next = page.getByRole('button', { name: '다음 분류 보기' });
      await expect(next).toBeVisible();
      const a = (await next.boundingBox())!;
      for (const button of await page
        .getByTestId('map-my-location-control')
        .getByRole('button')
        .all()) {
        const b = (await button.boundingBox())!;
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart, (await button.getAttribute('aria-label')) ?? '').toBe(true);
      }
    });
  });
}

test.describe('지도 장소 오류', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false });
  test('지도 장소를 받지 못하면 "다시 불러오기"를 48px 단추로 보인다', async ({ page }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    await mockApi(page);
    await page.route(/\/features\/in-bounds(\?.*)?$/, (route) =>
      route.fulfill({
        status: 500,
        json: { error: { code: 'INTERNAL', message: '받지 못했습니다.' } },
      }),
    );
    await enter(page);
    await page.getByTestId('map-kind-chip-place').click();
    const retry = page.getByTestId('trip-map-features-error').getByRole('button');
    await expect(retry).toBeVisible({ timeout: 20_000 });
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  });
});
