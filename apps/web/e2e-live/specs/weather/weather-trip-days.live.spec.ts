/**
 * WX — place weather of each trip day (live, prod, no mocks).
 * Cases: WX-001..009, WX-027, WX-028, WX-029.
 * The trip detail shows one mark per place row (`day-weather`); the text summary (groups, beyond-forecast
 * notice, sources) is checked in the shared read-only view, the only screen that still renders it.
 */
import { expect, test } from '@playwright/test';
import {
  choosePoiMenu,
  createTrip,
  loginAsUser,
  searchAndAddPlace,
  shot,
} from '../../helpers/live';
import {
  D,
  HUMIDITY_KEY_RE,
  POP_KEY_RE,
  PROVIDER_LABELS,
  TEMP_KEY_RE,
  TEMP_RANGE,
  TEMP_UNIT_RE,
  TEXT,
  annotate,
  dayOf,
  expectRowWeather,
  expectWeatherConsistent,
  onMobile,
  metricsForDate,
  numericValues,
  openDay,
  openSharedDay,
  pageErrorGuard,
  poiRow,
  poiSection,
  reloadTripView,
  rowSun,
  rowTemps,
  useTripCleanup,
  weatherKind,
  withSharedView,
  wxTitle,
  type WxResolution,
  cardKeyOf,
  beyondForecast,
  BEYOND_FORECAST_RE,
} from '../../helpers/weather';

// 공유 화면을 여는 시험이 있다 — 공유 토큰이 trace에 남지 않게 기록하지 않는다.
test.use({ trace: 'off' });

test.describe('weather · trip days', () => {
  test.setTimeout(180_000);
  test.skip(onMobile, '데스크톱 전용(모바일은 WX-010/015)');
  const trips = useTripCleanup();

  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('WX-001 오늘~모레 1일차: 장소 줄의 지금 날씨, API 현재·예보', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-001'), start: D(0), end: D(2) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '안동하회마을', (t) => t.includes('하회'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const poi = day1.pois.find((p) => p.feature_id);
    expect(poi?.feature_id, '추가된 POI 에 feature_id 가 있어야 한다').toBeTruthy();
    const res = day1.weather_by_feature_id[poi!.feature_id!];
    expect(res?.state, `오늘 날씨는 found 여야 한다 (${name})`).toBe('found');

    const metrics = metricsForDate(day1.weather_cards[cardKeyOf(res)]!, day1.effective_date!);
    expect(metrics.length, '오늘 날짜 카드는 metric 이 있어야 한다').toBeGreaterThan(0);
    const isCurrent = (style: string) => /observed|nowcast|current/i.test(style);
    expect
      .soft(metrics.some((m) => isCurrent(m.forecast_style)), '오늘은 관측(현재)이 있어야 한다')
      .toBe(true);
    expect
      .soft(metrics.some((m) => !isCurrent(m.forecast_style)), '오늘은 예보도 있어야 한다')
      .toBe(true);
    const row = poiRow(await openDay(page, 1), name);
    expect(await expectRowWeather(row, res, day1.effective_date!)).toBe('mark');
    await shot(page, 'WX-001', 'day1-weather');
  });

  test('WX-002 3~10일 뒤: 중기(mid) 예보 그룹', async ({ page, browser }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-002'), start: D(4), end: D(6) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '소수서원', (t) => t.includes('소수서원'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const fid = day1.pois[0]?.feature_id;
    expect(fid, '1일차 첫 장소는 feature_id 가 있어야 한다').toBeTruthy();
    const res = day1.weather_by_feature_id[fid!];
    expect(res?.state, 'D+4 는 중기예보 범위 — found').toBe('found');

    const row = poiRow(await openDay(page, 1), name);
    expect.soft(await expectRowWeather(row, res, day1.effective_date!), 'D+4 예보').toBe('mark');
    await withSharedView(page, browser, id, async (shared) => {
      await openSharedDay(shared, 1);
      const section = poiSection(poiRow(shared, name));
      const kind = await expectWeatherConsistent(
        section,
        res,
        day1.weather_cards,
        day1.effective_date!,
      );
      expect(kind).toBe('summary');
      await expect(section).toContainText(TEXT.group.forecast);
      await expect(section).not.toContainText(TEXT.group.current);
      await expect
        .soft(
          section,
          '원천 핵심 지표가 없으면 upstream 자료 공백이며 체감온도를 기온으로 바꾸지 않는다',
        )
        .toContainText(/기온|최저|최고|하늘|강수/);
      await expect(section).not.toContainText(/FEELS_LIKE|deg_c/);
      await shot(shared, 'WX-002', 'mid-forecast');
    });
    const styles = new Set(
      metricsForDate(day1.weather_cards[cardKeyOf(res)]!, day1.effective_date!).map(
        (m) => m.forecast_style,
      ),
    );
    annotate(`D+4 forecast_styles=${[...styles].join(',')}`);
  });

  test('WX-003 10일 넘게 남은 일자: 예보 범위 안내(N일 앞까지), unavailable 아님', async ({
    page,
    browser,
  }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-003'), start: D(15), end: D(16) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(['found', 'no_data'], `state=${res?.state}`).toContain(res?.state);

    // 여행 상세는 자리만 비우고, 안내 문구는 공유 화면에 있다.
    const row = poiRow(await openDay(page, 1), name);
    await expectRowWeather(row, res, day1.effective_date!);
    await withSharedView(page, browser, id, async (shared) => {
      await openSharedDay(shared, 1);
      const section = poiSection(poiRow(shared, name));
      const kind = await expectWeatherConsistent(
        section,
        res,
        day1.weather_cards,
        day1.effective_date!,
      );
      expect(kind).toBe('status');
      // 2026-11-17 결정 3: 범위 밖 날짜는 '예보는 N일 앞(M월 D일)까지만 제공됩니다.'(N은 실제 받은 예보의 마지막 날짜).
      expect(res?.state).toBe('no_data');
      const until = beyondForecast(res, day1.effective_date!);
      expect(until, 'no_data.forecast_until').toBeTruthy();
      annotate(`forecast_until=${until}`);
      await expect(section.locator('p').first()).toHaveText(BEYOND_FORECAST_RE);
      await expect(section).not.toContainText(TEXT.noData);
      await expect(section).not.toContainText(TEXT.unavailable);
      await shot(shared, 'WX-003', 'beyond-horizon');
    });
  });

  test('WX-004 지난 날짜: Weather 세 구간 요약(시간대별)', async ({ page, browser }) => {
    // D-3: 보존(14일) 안쪽의 최근 지난 날짜. Map#1440의 원인은 10-28~11-01 상류 일회성 공백이었다 —
    // 고른 날짜에 상류 표본이 없으면(no_data·그 날짜 metric 0) 실패가 아니라 '상류 공백'으로 건너뛴다.
    const { id } = await createTrip(page, { title: wxTitle('WX-004'), start: D(-3), end: D(-2) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '도산서원', (t) => t.includes('도산서원'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(res?.state, '지난 날짜도 unavailable 은 금지').not.toBe('unavailable');
    const date = day1.effective_date!;

    // 여행 상세는 지난 날의 날씨를 보이지 않는다. 요약은 공유 화면에 있다.
    const row = poiRow(await openDay(page, 1), name);
    await expectRowWeather(row, res, date);
    await withSharedView(page, browser, id, async (shared) => {
      await openSharedDay(shared, 1);
      const section = poiSection(poiRow(shared, name));
      const kind = await expectWeatherConsistent(section, res, day1.weather_cards, date);
      {
        // status(no_data 문구)는 위 일관성 검사가 '그 날짜 metric 0건 또는 no_data 해석'일 때만 허용한다.
        // 건너뛰는 것은 '표본 없음'뿐이다: no_data, 또는 found인데 그 날짜 metric 0건(위 검사가 단언).
        // retired·suppressed·missing 같은 다른 status는 상류 공백이 아니라 아래 단언에서 실패한다.
        const upstreamGap =
          res?.state === 'no_data' ||
          (res?.state === 'found' &&
            metricsForDate(day1.weather_cards[cardKeyOf(res)]!, date).length === 0);
        if (kind === 'status' && upstreamGap) {
          // 문구·상태 일관성은 단언했다. 요약 자체는 상류 데이터가 있어야 검증할 수 있다.
          annotate(
            `upstream gap: ${date} 상류 daily_summaries 표본 없음 (state=${res?.state ?? 'none'})`,
          );
          test.skip(true, `upstream gap: ${date}에 Weather 표본이 없다 — 상류 공백(제품 결함 아님)`);
        }
        expect(kind, 'Weather는 지난 일자에 daily_summaries 를 준다(§9.2)').toBe('summary');
        await expect(section).toContainText(TEXT.group.daily);
        await expect(section).toContainText(/아침|점심|저녁/);
        await expect(section).toContainText(/°C/);
      }
      await shot(shared, 'WX-004', 'past-day');
    });
  });

  test('WX-005 같은 일자 두 지역(서울역·성산일출봉): 장소별 카드 분리(API), 줄마다 자기 날씨', async ({
    page,
  }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-005'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const seoul = await searchAndAddPlace(page, 1, '서울역', (t) => t.includes('서울역'));
    const jeju = await searchAndAddPlace(page, 1, '성산일출봉', (t) => t.includes('성산일출봉'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    expect(day1.pois.length).toBeGreaterThanOrEqual(2);
    const [p1, p2] = day1.pois;
    const r1 = day1.weather_by_feature_id[p1!.feature_id!];
    const r2 = day1.weather_by_feature_id[p2!.feature_id!];
    if (r1?.state === 'found' && r2?.state === 'found') {
      expect(cardKeyOf(r1), '서울과 제주는 다른 location').not.toBe(cardKeyOf(r2));
    } else {
      annotate(`states: ${seoul}=${r1?.state} ${jeju}=${r2?.state}`);
    }

    const article = await openDay(page, 1);
    await expectRowWeather(poiRow(article, seoul), r1, day1.effective_date!);
    await expectRowWeather(poiRow(article, jeju), r2, day1.effective_date!);
    await shot(page, 'WX-005', 'two-regions');
  });

  test('WX-006 바다(성산일출봉): 기온·습도·강수확률 범위', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-006'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '성산일출봉', (t) => t.includes('성산일출봉'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(res?.state).toBe('found');
    const card = day1.weather_cards[cardKeyOf(res)]!;
    const temps = numericValues(card.metrics, TEMP_KEY_RE, TEMP_UNIT_RE);
    const hums = numericValues(card.metrics, HUMIDITY_KEY_RE);
    const pops = numericValues(card.metrics, POP_KEY_RE);
    annotate(
      `temps=${temps.length} hum=${hums.length} pop=${pops.length} latest_at=${card.latest_at}`,
    );
    expect(temps.length, '기온 metric 이 하나는 있어야 한다').toBeGreaterThan(0);
    for (const t of temps) expect(t, 'temp °C').toBeGreaterThanOrEqual(TEMP_RANGE.min);
    for (const t of temps) expect(t, 'temp °C').toBeLessThanOrEqual(TEMP_RANGE.max);
    for (const h of hums) expect(h).toBeGreaterThanOrEqual(0);
    for (const h of hums) expect(h).toBeLessThanOrEqual(100);
    for (const p of pops) expect(p).toBeGreaterThanOrEqual(0);
    for (const p of pops) expect(p).toBeLessThanOrEqual(100);

    const row = poiRow(await openDay(page, 1), name);
    expect(await expectRowWeather(row, res, day1.effective_date!)).toBe('mark');
    for (const t of await rowTemps(row)) {
      expect(t).toBeGreaterThanOrEqual(TEMP_RANGE.min);
      expect(t).toBeLessThanOrEqual(TEMP_RANGE.max);
    }
    await shot(page, 'WX-006', 'sea-ranges');
  });

  test('WX-007 산악(설악산): found/no_data 만, 기온 범위', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-007'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '설악산', (t) => t.includes('설악산'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(['found', 'no_data'], `${name} state=${res?.state}`).toContain(res?.state);
    await expectRowWeather(poiRow(await openDay(page, 1), name), res, day1.effective_date!);
    if (res?.state === 'found') {
      const card = day1.weather_cards[cardKeyOf(res)]!;
      for (const t of numericValues(card.metrics, TEMP_KEY_RE, TEMP_UNIT_RE)) {
        expect(t).toBeGreaterThanOrEqual(TEMP_RANGE.min);
        expect(t).toBeLessThanOrEqual(TEMP_RANGE.max);
      }
      const providers = new Set(card.metrics.map((m) => m.provider).filter(Boolean));
      annotate(`설악산 providers=${[...providers].join(',')}`);
    }
    await shot(page, 'WX-007', 'mountain');
  });

  test('WX-008 섬(울릉도): found/no_data 만', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-008'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    let name: string;
    try {
      name = await searchAndAddPlace(page, 1, '울릉도', (t) => t.includes('울릉'));
    } catch (err) {
      test.skip(true, `울릉 장소 검색 실패(데이터 없음): ${String(err)}`);
      return;
    }
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(['found', 'no_data'], `${name} state=${res?.state}`).toContain(res?.state);
    await expectRowWeather(poiRow(await openDay(page, 1), name), res, day1.effective_date!);
    annotate(`울릉 state=${res?.state}`);
    await shot(page, 'WX-008', 'island');
  });

  test('WX-009 출처(provider) 라벨 표시(공유 화면)', async ({ page, browser }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-009'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '안동하회마을', (t) => t.includes('하회'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(res?.state).toBe('found');
    await withSharedView(page, browser, id, async (shared) => {
      await openSharedDay(shared, 1);
      const section = poiSection(poiRow(shared, name));
      expect(await weatherKind(section)).toBe('summary');
      // 2026-11-29: 출처는 본문 괄호 대신 그룹 옆 출처 아이콘(툴팁 "출처: …" + 팝업)에 있다.
      const sources = section.getByTestId('trip-weather-source-trigger');
      expect(await sources.count(), '그룹마다 출처 아이콘').toBeGreaterThan(0);
      const labels = await sources.evaluateAll((els) =>
        els.map((el) => el.getAttribute('title') ?? ''),
      );
      for (const label of labels) {
        expect(label).toMatch(/^출처: .+/);
        const inner = label
          .replace(/^출처: /, '')
          .replace(/ · 오래된 정보 포함$/, '')
          .split(',')
          .map((s) => s.trim());
        for (const p of inner) {
          const known = PROVIDER_LABELS.includes(p);
          if (!known) annotate(`표에 없는 provider 원문 표시: ${p}`);
        }
      }
      await shot(shared, 'WX-009', 'providers');
    });
  });

  test('WX-027 장소 전부 삭제 → 날씨·일출·일몰도 사라짐', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-027'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
    await reloadTripView(page, id);
    const row = poiRow(await openDay(page, 1), name);
    await expect(rowSun(row)).toBeVisible();
    await choosePoiMenu(page, row, '장소 삭제');
    await page.getByTestId('poi-delete-confirm-confirm').click();
    await expect(row).toHaveCount(0);
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    expect(day1.pois.length).toBe(0);
    expect(day1.weather_by_feature_id).toEqual({});
    expect(day1.rise_set?.status).toBe('pending_coord');
    const article = await openDay(page, 1);
    await expect(rowSun(article)).toHaveCount(0);
    await expect(article.getByTestId(/^day-weather/)).toHaveCount(0);
    await shot(page, 'WX-027', 'after-delete');
  });

  test('WX-028 7일(상한) 여행 D+7~D+13: 1일차(D+7) found, 5·7일차(D+11·D+13) no_data, unavailable 없음', async ({
    page,
  }) => {
    // Trips are capped at 7 days (2026-12-12) — the old 14-day D0~D13 trip is now a 422, so the window
    // starts at D+7 to keep the mid-range day and the beyond-horizon days in one trip.
    const { id } = await createTrip(page, { title: wxTitle('WX-028'), start: D(7), end: D(13) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const names: Record<number, string> = {};
    for (const dayIndex of [1, 5, 7]) {
      names[dayIndex] = await searchAndAddPlace(page, dayIndex, '안동하회마을', (t) =>
        t.includes('하회'),
      );
    }
    const view = await reloadTripView(page, id);
    const states: Record<number, string | undefined> = {};
    for (const dayIndex of [1, 5, 7]) {
      const day = dayOf(view, dayIndex);
      const res: WxResolution | undefined = day.weather_by_feature_id[day.pois[0]!.feature_id!];
      states[dayIndex] = res?.state;
      expect(res?.state, `${dayIndex}일차`).not.toBe('unavailable');
      const row = poiRow(await openDay(page, dayIndex), names[dayIndex]!);
      const kind = await expectRowWeather(row, res, day.effective_date!);
      if (dayIndex === 1) expect.soft(kind, 'D+7 은 중기예보 범위').toBe('mark');
      if (dayIndex >= 5) {
        expect(kind).toBe('empty');
        // 예보 범위 밖 — 안내 문구는 공유 화면에서 WX-003이 본다.
        expect(
          beyondForecast(res, day.effective_date!),
          `${dayIndex}일차 forecast_until`,
        ).toBeTruthy();
      }
    }
    annotate(`states=${JSON.stringify(states)}`);
    await shot(page, 'WX-028', 'day7-cap');
  });

  test('WX-029 접근성: 장소 줄 날씨 단추 이름, 아이콘 aria-hidden', async ({ page }) => {
    const errors = pageErrorGuard(page);
    const { id } = await createTrip(page, { title: wxTitle('WX-029'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '안동하회마을', (t) => t.includes('하회'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const row = poiRow(await openDay(page, 1), name);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    // 단추 이름('지금 <상태> N°')은 expectRowWeather가 본다.
    expect(await expectRowWeather(row, res, day1.effective_date!)).toBe('mark');
    await expect(rowSun(row)).toBeVisible();
    for (const [scope, count] of [
      [row.getByTestId('day-weather'), 1],
      [rowSun(row), 2],
    ] as const) {
      const svgs = scope.locator('svg');
      await expect(svgs).toHaveCount(count);
      for (let i = 0; i < count; i += 1)
        await expect(svgs.nth(i)).toHaveAttribute('aria-hidden', 'true');
    }
    expect(errors(), 'pageerror 없음').toEqual([]);
    annotate(
      `day1 states=${Object.values(day1.weather_by_feature_id)
        .map((r) => r.state)
        .join(',')}`,
    );
    await shot(page, 'WX-029', 'a11y');
  });
});
