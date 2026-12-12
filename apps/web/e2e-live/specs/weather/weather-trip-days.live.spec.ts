/**
 * WX — per-day weather text in trip detail (live, prod, no mocks).
 * Cases: WX-001..009, WX-027, WX-028, WX-029.
 * Selectors/text: PinVi main 620b6046 — TripWeatherSummary.tsx, TripDetail.tsx, TripPoiList.tsx.
 * 2026-12-12: the day weather summary + rise/set live in the day ⓘ popover (`openDayWeather`); the trip
 * detail place rows no longer render a `장소 날씨` line, so per-place resolutions are checked via the API.
 */
import { expect, test } from '@playwright/test';
import { createTrip, loginAsUser, searchAndAddPlace, shot } from '../../helpers/live';
import {
  D,
  HUMIDITY_KEY_RE,
  POP_KEY_RE,
  PROVIDER_LABELS,
  TEMP_KEY_RE,
  TEMP_RANGE,
  TEMP_UNIT_RE,
  TEXT,
  WEATHER_VIA_MAP,
  annotate,
  dayOf,
  daySection,
  expectWeatherConsistent,
  loadTripView,
  onMobile,
  metricsForDate,
  numericValues,
  openDay,
  openDayWeather,
  pageErrorGuard,
  poiRow,
  reloadTripView,
  risePending,
  tempsInUiText,
  useTripCleanup,
  weatherKind,
  wxTitle,
  type WxResolution,
  cardKeyOf,
  beyondForecast,
  BEYOND_FORECAST_RE,
} from '../../helpers/weather';

test.describe('weather · trip days', () => {
  test.setTimeout(180_000);
  test.skip(onMobile, '데스크톱 전용(모바일은 WX-010/015)');
  const trips = useTripCleanup();

  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('WX-001 오늘~모레 1일차: 현재·예보(초단기/단기) 그룹', async ({ page }) => {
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

    const section = daySection(await openDayWeather(page, 1));
    const kind = await expectWeatherConsistent(
      section,
      res,
      day1.weather_cards,
      day1.effective_date!,
    );
    expect(kind, '오늘 날짜 카드는 metric 이 있어 summary 여야 한다').toBe('summary');
    await expect(section).not.toContainText(TEXT.unavailable);
    await expect(section).toContainText(/현재|예보/);
    await expect
      .soft(section, '0일 차는 관측(현재)과 단기 예보가 모두 있어야 한다')
      .toContainText(TEXT.group.current);
    await expect.soft(section).toContainText(TEXT.group.forecast);
    await shot(page, 'WX-001', 'day1-weather');

    // D+2 (short-term window) — forecast group expected.
    const day3 = dayOf(view, 3);
    if (day3.pois.length === 0) annotate('3일차에는 장소가 없어 날씨 섹션 없음(설계상 정상)');
  });

  test('WX-002 3~10일 뒤: 중기(mid) 예보 그룹', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-002'), start: D(4), end: D(6) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    await searchAndAddPlace(page, 1, '소수서원', (t) => t.includes('소수서원'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const fid = day1.pois[0]?.feature_id;
    expect(fid, '1일차 첫 장소는 feature_id 가 있어야 한다').toBeTruthy();
    const res = day1.weather_by_feature_id[fid!];
    expect(res?.state, 'D+4 는 중기예보 범위 — found').toBe('found');

    const section = daySection(await openDayWeather(page, 1));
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
    const styles = new Set(
      metricsForDate(day1.weather_cards[cardKeyOf(res)]!, day1.effective_date!).map(
        (m) => m.forecast_style,
      ),
    );
    annotate(`D+4 forecast_styles=${[...styles].join(',')}`);
    await shot(page, 'WX-002', 'mid-forecast');
  });

  test('WX-003 10일 넘게 남은 일자: 예보 범위 안내(N일 앞까지), unavailable 아님', async ({
    page,
  }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-003'), start: D(15), end: D(16) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(['found', 'no_data'], `state=${res?.state}`).toContain(res?.state);

    const section = daySection(await openDayWeather(page, 1));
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
    await shot(page, 'WX-003', 'beyond-horizon');
  });

  test('WX-004 지난 날짜: Map 세 구간 요약(시간대별)', async ({ page }) => {
    // D-3: 보존(14일) 안쪽의 최근 지난 날짜. Map#1440의 원인은 10-28~11-01 상류 일회성 공백이었다 —
    // 고른 날짜에 상류 표본이 없으면(no_data·그 날짜 metric 0) 실패가 아니라 '상류 공백'으로 건너뛴다.
    const { id } = await createTrip(page, { title: wxTitle('WX-004'), start: D(-3), end: D(-2) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    await searchAndAddPlace(page, 1, '도산서원', (t) => t.includes('도산서원'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(res?.state, '지난 날짜도 unavailable 은 금지').not.toBe('unavailable');
    const date = day1.effective_date!;

    const section = daySection(await openDayWeather(page, 1));
    const kind = await expectWeatherConsistent(section, res, day1.weather_cards, date);
    if (WEATHER_VIA_MAP) {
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
        test.skip(
          true,
          `upstream gap: ${date}에 Map weather 표본이 없다 — 상류 공백(제품 결함 아님)`,
        );
      }
      expect(kind, 'Map 경로는 지난 일자에 daily_summaries 를 준다(§9.2)').toBe('summary');
      await expect(section).toContainText(TEXT.group.daily);
      await expect(section).toContainText(/아침|점심|저녁/);
      await expect(section).toContainText(/°C/);
    } else {
      annotate(`직접 경로(보존 2일): kind=${kind}`);
    }
    await shot(page, 'WX-004', 'past-day');
  });

  test('WX-005 같은 일자 두 지역(서울역·성산일출봉): 장소별 카드 분리(API), 날짜 날씨=첫 장소', async ({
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

    // The trip detail rows dropped the per-place `장소 날씨` line (2026-12-12) — the card split is checked
    // on the API above; the UI shows only the day summary, which follows the first POI (서울역).
    const daySec = daySection(await openDayWeather(page, 1));
    await expectWeatherConsistent(daySec, r1, day1.weather_cards, day1.effective_date!);
    await shot(page, 'WX-005', 'two-regions');
  });

  test('WX-006 바다(성산일출봉): 기온·습도·강수확률 범위', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-006'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    await searchAndAddPlace(page, 1, '성산일출봉', (t) => t.includes('성산일출봉'));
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

    const uiTemps = tempsInUiText(await daySection(await openDayWeather(page, 1)).innerText());
    for (const t of uiTemps) {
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
    const section = daySection(await openDayWeather(page, 1));
    await expectWeatherConsistent(section, res, day1.weather_cards, day1.effective_date!);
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
    await expectWeatherConsistent(
      daySection(await openDayWeather(page, 1)),
      res,
      day1.weather_cards,
      day1.effective_date!,
    );
    annotate(`울릉 state=${res?.state}`);
    await shot(page, 'WX-008', 'island');
  });

  test('WX-009 출처(provider) 라벨 표시', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-009'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    await searchAndAddPlace(page, 1, '안동하회마을', (t) => t.includes('하회'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const res = day1.weather_by_feature_id[day1.pois[0]!.feature_id!];
    expect(res?.state).toBe('found');
    const section = daySection(await openDayWeather(page, 1));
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
    await shot(page, 'WX-009', 'providers');
  });

  test('WX-027 장소 전부 삭제 → 날짜 날씨 섹션 제거, 일출·일몰 pending_coord', async ({ page }) => {
    const { id } = await createTrip(page, { title: wxTitle('WX-027'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
    await reloadTripView(page, id);
    await expect(daySection(await openDayWeather(page, 1))).toBeVisible();
    await page.keyboard.press('Escape'); // close the day ⓘ popover

    page.once('dialog', (d) => d.accept());
    const row = poiRow(await openDay(page, 1), name);
    await row.getByRole('button', { name: '장소 삭제' }).click();
    await expect(row).toHaveCount(0);
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    expect(day1.pois.length).toBe(0);
    const dayInfo = await openDayWeather(page, 1);
    await expect(daySection(dayInfo)).toHaveCount(0);
    const pending = risePending(dayInfo);
    await expect(pending).toBeVisible();
    await expect(pending).toHaveAttribute('data-rise-set-status', 'pending_coord');
    await expect(pending).toHaveText(TEXT.risePending.pending_coord);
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
    for (const dayIndex of [1, 5, 7]) {
      await searchAndAddPlace(page, dayIndex, '안동하회마을', (t) => t.includes('하회'));
    }
    const view = await reloadTripView(page, id);
    const states: Record<number, string | undefined> = {};
    for (const dayIndex of [1, 5, 7]) {
      const day = dayOf(view, dayIndex);
      const res: WxResolution | undefined = day.weather_by_feature_id[day.pois[0]!.feature_id!];
      states[dayIndex] = res?.state;
      expect(res?.state, `${dayIndex}일차`).not.toBe('unavailable');
      const kind = await expectWeatherConsistent(
        daySection(await openDayWeather(page, dayIndex)),
        res,
        day.weather_cards,
        day.effective_date!,
      );
      await page.keyboard.press('Escape'); // close this day's ⓘ before the next one
      if (dayIndex === 1) expect.soft(kind, 'D+7 은 중기예보 범위').toBe('summary');
      if (dayIndex >= 5) {
        expect(kind).toBe('status');
        // 예보 범위 밖 — 전용 안내(결정 3). expectWeatherConsistent 가 문구·새로고침 없음까지 본다.
        expect(
          beyondForecast(res, day.effective_date!),
          `${dayIndex}일차 forecast_until`,
        ).toBeTruthy();
      }
    }
    annotate(`states=${JSON.stringify(states)}`);
    await shot(page, 'WX-028', 'day7-cap');
  });

  test('WX-029 접근성: aria-label 섹션, 아이콘 aria-hidden', async ({ page }) => {
    const errors = pageErrorGuard(page);
    const { id } = await createTrip(page, { title: wxTitle('WX-029'), start: D(0), end: D(1) });
    trips.track(id);
    await page.goto(`/trips/${id}`);
    const name = await searchAndAddPlace(page, 1, '안동하회마을', (t) => t.includes('하회'));
    const view = await loadTripView(page, id);
    const day1 = dayOf(view, 1);
    await expect(poiRow(await openDay(page, 1), name)).toBeVisible();
    // day summary + rise/set are in the day ⓘ popover; place rows have no `장소 날씨` line any more
    const dayInfo = await openDayWeather(page, 1);
    const section = daySection(dayInfo);
    await expect(section).toBeVisible();
    expect(await section.evaluate((el) => el.tagName)).toBe('SECTION');
    const svgs = section.locator('svg');
    const n = await svgs.count();
    for (let i = 0; i < n; i += 1) await expect(svgs.nth(i)).toHaveAttribute('aria-hidden', 'true');
    const rise = dayInfo
      .getByTestId('trip-day-rise-set')
      .or(dayInfo.getByTestId('trip-day-rise-set-pending'));
    await expect(rise.first()).toBeVisible();
    const riseSvgs = rise.first().locator('svg');
    for (let i = 0; i < (await riseSvgs.count()); i += 1)
      await expect(riseSvgs.nth(i)).toHaveAttribute('aria-hidden', 'true');
    expect(errors(), 'pageerror 없음').toEqual([]);
    annotate(
      `day1 states=${Object.values(day1.weather_by_feature_id)
        .map((r) => r.state)
        .join(',')}`,
    );
    await shot(page, 'WX-029', 'a11y');
  });
});
