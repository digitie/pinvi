/**
 * Shared utilities for the weather (WX) live specs.
 * UI text/selectors cite PinVi main 620b6046:
 *  - apps/web/components/trips/TripWeatherSummary.tsx (status texts, group labels, testids)
 *  - apps/web/components/trips/TripDayHeader.tsx (rise/set testids + #615 pending wording)
 *  - apps/web/components/trips/TripDetail.tsx (day tab role=tab, aria-label `<날짜> ${n}일차[ <공휴일 이름>]`)
 *  - apps/web/components/trips/TripPoiList.tsx (trip-poi-list). Since 2027-01-01 the trip detail has no day
 *    weather button: each place row shows `day-weather` / `day-weather-empty` (DayWeatherMark.tsx) and its own
 *    sunrise/sunset `trip-poi-sun` (SunTimes.tsx, computed from the coordinate). The `장소 날씨` text summary
 *    and `trip-day-rise-set` render only in the shared read-only view — use `withSharedView` for those.
 *  - packages/schemas/src/trip.ts (TripViewDay/weather schema)
 */
import { expect, test, type Browser, type Locator, type Page, type Response } from '@playwright/test';
import {
  apiBaseURL,
  createShareLink,
  dayTab,
  deleteAllE2eTrips,
  deleteTrip,
  e2ePrefix,
  openPanel,
  openSharedInFreshContext,
  requireEnv,
  waitForRequest,
} from './live';

const displayFormatter1 = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export const TEXT = {
  noData: '이 날짜의 날씨 정보가 없습니다.',
  unavailable: '날씨 서비스를 일시적으로 사용할 수 없습니다.',
  retired: '장소 상태가 종료되어 날씨를 확인할 수 없습니다.',
  suppressed: '비공개 장소는 날씨를 확인할 수 없습니다.',
  missing: '장소 정보를 찾을 수 없어 날씨를 확인할 수 없습니다.',
  /** Place weather line — shared read-only view only (not in trip detail rows). */
  poiLabel: '장소 날씨',
  group: { current: '현재', forecast: '예보', dust: '미세먼지', daily: '시간대별' },
  risePendingReadOnly: { pending_fetch: '일출·일몰 준비 중', other: '일출·일몰 정보 없음' },
  sharedHeader: '공유된 여행 · 읽기 전용',
} as const;

export const STATUS_TEXT: Record<string, string> = {
  no_data: TEXT.noData,
  unavailable: TEXT.unavailable,
  retired: TEXT.retired,
  suppressed: TEXT.suppressed,
  missing: TEXT.missing,
};

export const TRIP_VIEW_BUDGET_MS = Number(process.env.PINVI_E2E_TRIP_VIEW_BUDGET_MS ?? '6000');
export const SEED_SUN_TRIP_TITLE = process.env.PINVI_E2E_SEED_SUN_TRIP ?? '[e2e-seed] weather-sun';

export const TEMP_RANGE = { min: -30, max: 45 } as const;
export const TEMP_KEY_RE = /^(T1H|TMP|TMN|TMX|T3H|TEMP|FEELS_LIKE|SLOT_TEMP_(MIN|MAX|AVG))$/i;
export const TEMP_UNIT_RE = /deg_c|℃|°C/i;
export const HUMIDITY_KEY_RE = /^(REH|HUMIDITY|SLOT_HUMIDITY_AVG)$/i;
export const POP_KEY_RE = /^(POP|PRECIP_PROB)$/i;
export const PROVIDER_LABELS = [
  '기상청',
  '환경공단',
  '국립해양조사원',
  '산림청',
  '한국도로공사',
  'OpenWeatherMap',
  'WeatherAPI',
  'Open-Meteo',
  'wttr.in',
];

// ───────────────────────────── dates (KST) ─────────────────────────────
const KST_DATE = displayFormatter1;

export function kstToday(): string {
  return KST_DATE.format(new Date()); // en-CA → YYYY-MM-DD
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const D = (offset: number) => addDays(kstToday(), offset);

export function wxTitle(id: string): string {
  return `${e2ePrefix} ${id} ${Date.now().toString(36)}`;
}

// ───────────────────────────── trip view JSON ─────────────────────────────
export interface WxMetric {
  metric_key: string;
  metric_name?: string | null;
  forecast_style: string;
  value_number?: number | null;
  value_text?: string | null;
  unit?: string | null;
  provider?: string | null;
  severity?: string | null;
  effective_at?: string | null;
  valid_at?: string | null;
  observed_at?: string | null;
  valid_from?: string | null;
  timeline_bucket?: string | null;
}
export interface WxCard {
  asof: string;
  latest_at: string | null;
  is_stale: boolean;
  source_styles: string[];
  metrics: WxMetric[];
}
export type WxResolution =
  | { state: 'found'; card_key: string }
  | { state: string; forecast_until?: string | null };

/** 예보 범위 밖 날짜의 전용 안내(2026-11-17 결정 3) — `TripWeatherSummary` `forecastHorizonMessage`. */
export const BEYOND_FORECAST_RE = /^예보는 (\d+)일 앞\((\d+)월 (\d+)일\)까지만 제공됩니다\.$|^예보는 오늘까지만 제공됩니다\.$/;

/** no_data가 예보 범위 밖이라서인지(API가 forecast_until을 실었고 그 날짜가 그 뒤인지). */
export function beyondForecast(res: WxResolution | undefined, isoDate: string): string | null {
  const until = res && 'forecast_until' in res ? (res.forecast_until ?? null) : null;
  return until && isoDate > until ? until : null;
}

/** `card_key` of a `found` resolution; throws with the actual state otherwise (contract invariant). */
export function cardKeyOf(res: WxResolution | undefined): string {
  if (!res || !('card_key' in res) || res.state !== 'found') {
    throw new Error(`weather resolution 이 found 가 아니다: ${res?.state ?? 'undefined'}`);
  }
  return res.card_key;
}
export interface WxPoi {
  poi_id: string;
  feature_id: string | null;
  title: string | null;
  feature: Record<string, unknown>;
  created_at: string;
  rise_set: { status: string } | null;
}
export interface WxDay {
  day_index: number;
  date: string | null;
  effective_date: string | null;
  rise_set: {
    status: string;
    sunrise_at: string | null;
    sunset_at: string | null;
    moonrise_at?: string | null;
    moonset_at?: string | null;
    locdate?: string | null;
  } | null;
  rise_set_reference: string | null;
  holidays?: { date: string; name: string; dataset: string }[];
  weather_cards: Record<string, WxCard>;
  weather_by_feature_id: Record<string, WxResolution>;
  pois: WxPoi[];
}
export interface WxTripView {
  trip: { trip_id: string; title: string; start_date: string | null; end_date: string | null };
  days: WxDay[];
}

export function tripViewPattern(tripId: string): RegExp {
  return new RegExp(`/trips/${tripId}(\\?|$)`);
}

async function unwrap(page: Page, tripId: string, resPromise: Promise<Response>) {
  const res = await resPromise;
  expect(res.status(), 'GET /trips/{id} 는 200 이어야 한다').toBe(200);
  let body: ({ data?: WxTripView } & WxTripView) | null = null;
  try {
    // A body discarded by a reload can hang instead of throwing (168 s on 2026-11-03) — cap the wait.
    body = (await Promise.race([
      res.json(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('response body timeout')), 10_000),
      ),
    ])) as { data?: WxTripView } & WxTripView;
  } catch {
    // The page navigated/reloaded after this response (body discarded) — read the same trip view
    // with the page's cookies instead. Same endpoint, same data; only the timing differs.
    const api = await apiBaseURL(page);
    const again = await page.context().request.get(`${api}/trips/${tripId}`);
    expect(again.status(), 'GET /trips/{id} (re-read)').toBe(200);
    body = (await again.json()) as { data?: WxTripView } & WxTripView;
  }
  return (body.data ?? body) as WxTripView;
}

/** Navigate to /trips/{id} and capture the trip view JSON the page itself requested (no route mocks). */
export async function loadTripView(page: Page, tripId: string): Promise<WxTripView> {
  const pending = waitForRequest(page, tripViewPattern(tripId));
  await page.goto(`/trips/${tripId}`);
  return unwrap(page, tripId, pending);
}

export async function reloadTripView(page: Page, tripId: string): Promise<WxTripView> {
  const pending = waitForRequest(page, tripViewPattern(tripId));
  await page.reload();
  return unwrap(page, tripId, pending);
}

export function dayOf(view: WxTripView, dayIndex: number): WxDay {
  const day = view.days.find((d) => d.day_index === dayIndex);
  if (!day) throw new Error(`trip view 에 ${dayIndex}일차가 없다`);
  return day;
}

export function poiCoord(poi: WxPoi): { lon: number; lat: number } | null {
  const f = poi.feature as Record<string, unknown>;
  const coord = (f.coord ?? f.coordinate ?? f.location) as Record<string, unknown> | undefined;
  const pick = (o: Record<string, unknown> | undefined) => {
    if (!o) return null;
    const lon = Number(o.lon ?? o.longitude);
    const lat = Number(o.lat ?? o.latitude);
    return Number.isFinite(lon) && Number.isFinite(lat) ? { lon, lat } : null;
  };
  return pick(coord) ?? pick(f);
}

export function poiName(poi: WxPoi): string {
  const f = poi.feature as Record<string, unknown>;
  return String(poi.title ?? f.name ?? f.title ?? '장소');
}

export function metricsForDate(card: WxCard, isoDate: string): WxMetric[] {
  const fmt = displayFormatter1;
  return card.metrics.filter((m) => {
    const inst = m.effective_at ?? m.valid_at ?? m.observed_at ?? m.valid_from ?? null;
    if (!inst) return false;
    const t = new Date(inst);
    return !Number.isNaN(t.getTime()) && fmt.format(t) === isoDate;
  });
}

export function numericValues(metrics: WxMetric[], keyRe: RegExp, unitRe?: RegExp): number[] {
  return metrics
    .filter(
      (m) =>
        typeof m.value_number === 'number' &&
        (keyRe.test(m.metric_key) || (unitRe != null && unitRe.test(m.unit ?? ''))),
    )
    .map((m) => m.value_number as number);
}

// ───────────────────────────── UI locators ─────────────────────────────
/** Click the day tab and return the surrounding <article> (TripDetail day row; the active body renders inside it). */
export async function openDay(page: Page, dayIndex: number): Promise<Locator> {
  await openPanel(page); // mobile: day tabs live in the drawer
  const tab = dayTab(page, `${dayIndex}일차`);
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  return tab.locator('xpath=ancestor::article[1]');
}

/** Shared (read-only) view: tabs are plain buttons role=tab with text `${n}일차`; the header is a sibling, not inside an article. */
export async function openSharedDay(page: Page, dayIndex: number): Promise<void> {
  const tab = page.getByRole('tab', { name: `${dayIndex}일차` });
  await expect(tab).toBeVisible();
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

export const poiRow = (scope: Locator | Page, name: string) =>
  scope.getByTestId('trip-poi-list').locator('li').filter({ hasText: name }).first();
export const poiSection = (row: Locator) => row.getByLabel(TEXT.poiLabel).first();
/** The row's own sunrise/sunset in the trip detail (absent without a coordinate or a date). */
export const rowSun = (row: Locator) => row.getByTestId('trip-poi-sun');

/**
 * The trip detail place row's weather mark ↔ API resolution. Past days and anything but `found` keep the slot
 * empty; a `found` card may still lack a value for that day, so `found` allows both.
 */
export async function expectRowWeather(
  row: Locator,
  resolution: WxResolution | undefined,
  isoDate: string,
): Promise<'mark' | 'empty'> {
  expect(resolution, 'weather_by_feature_id 에 이 feature 가 있어야 한다').toBeTruthy();
  const mark = row.getByTestId('day-weather');
  const empty = row.getByTestId('day-weather-empty');
  await expect(row).toBeVisible();
  if (resolution!.state !== 'found' || isoDate < kstToday()) {
    await expect(empty, `${resolution!.state} ${isoDate} 는 날씨 자리를 비운다`).toHaveCount(1);
    await expect(mark).toHaveCount(0);
    return 'empty';
  }
  await expect(mark.or(empty)).toHaveCount(1);
  if ((await mark.count()) === 0) return 'empty';
  // 오늘은 지금 기온 `3°`, 앞날은 그날 최고/최저 `8°/-1°`. 값이 없는 쪽은 `-`다.
  const temp = /(?:-?\d+°|-)/.source;
  await expect(mark).toHaveAccessibleName(
    isoDate === kstToday()
      ? new RegExp(`^지금 .+${temp}$`)
      : new RegExp(`^그날 예보 .+${temp}/${temp}$`),
  );
  return 'mark';
}

/** `3°` / `8°/-1°` of a row's weather mark → numbers. */
export async function rowTemps(row: Locator): Promise<number[]> {
  const text = await row.getByTestId('day-weather').innerText();
  return [...text.matchAll(/(-?\d+)°/g)].map((m) => Number(m[1]));
}

/**
 * Creates a view-only link on the open trip detail page and runs `body` on the shared page in a cookie-less
 * context. The text weather summary lives only there. The URL holds a token: specs that use this run with
 * `test.use({ trace: 'off' })`.
 */
export async function withSharedView(
  page: Page,
  browser: Browser,
  tripId: string,
  body: (shared: Page) => Promise<void>,
): Promise<void> {
  const link = await createShareLink(page, { visibility: 'view_only' });
  const fresh = await openSharedInFreshContext(browser, tripId, link.token);
  try {
    expect(fresh.apiStatus, 'shared trip view').toBe(200);
    await body(fresh.page);
  } finally {
    await fresh.context.close();
  }
}

export type WeatherKind = 'summary' | 'status';
export async function weatherKind(section: Locator): Promise<WeatherKind> {
  await expect(section).toBeVisible();
  const id = await section.getAttribute('data-testid');
  if (id === 'trip-weather-summary') return 'summary';
  if (id === 'trip-weather-status') return 'status';
  throw new Error(`알 수 없는 weather 섹션 testid: ${id}`);
}

/** Shared view `장소 날씨` ↔ JSON consistency for one (day, feature). Never asserts exact values — only state→text mapping. */
export async function expectWeatherConsistent(
  section: Locator,
  resolution: WxResolution | undefined,
  cards: Record<string, WxCard>,
  isoDate: string,
): Promise<WeatherKind> {
  expect(resolution, 'weather_by_feature_id 에 이 feature 가 있어야 한다').toBeTruthy();
  const kind = await weatherKind(section);
  if (resolution!.state === 'found') {
    const card = cards[cardKeyOf(resolution)];
    expect(card, 'found 는 참조하는 card 가 있어야 한다(계약 불변식)').toBeTruthy();
    if (kind === 'status') {
      await expect(section).toContainText(TEXT.noData);
      expect(
        metricsForDate(card!, isoDate).length,
        '카드에 그 날짜 metric 이 없을 때만 no_data 문구',
      ).toBe(0);
    } else {
      await expect(section).toContainText(/현재|예보|미세먼지|시간대별/);
    }
  } else if (beyondForecast(resolution, isoDate)) {
    expect(kind, '예보 범위 밖 no_data 는 status 섹션').toBe('status');
    await expect(section).toHaveAttribute('data-weather-reason', 'beyond_forecast');
    await expect(section.locator('p').first()).toHaveText(BEYOND_FORECAST_RE);
  } else {
    expect(kind, `${resolution!.state} 는 status 섹션`).toBe('status');
    await expect(section).toContainText(STATUS_TEXT[resolution!.state] ?? '');
  }
  return kind;
}

export function parseRiseSet(text: string): {
  sunrise: string | null;
  sunset: string | null;
  reference: string | null;
} {
  const sunrise = /일출\s*(\d{1,2}:\d{2})/.exec(text)?.[1] ?? null;
  const sunset = /일몰\s*(\d{1,2}:\d{2})/.exec(text)?.[1] ?? null;
  const rest = text
    .replace(/일출\s*\d{1,2}:\d{2}|일몰\s*\d{1,2}:\d{2}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const reference = /^(.*?)\s*기준$/.exec(rest)?.[1]?.trim() || null;
  return { sunrise, sunset, reference };
}

// ───────────────────────────── lifecycle ─────────────────────────────
export function pageErrorGuard(page: Page): () => string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err?.message ?? err)));
  return () => errors;
}

/** Per-file registry: trips created in a test are deleted in afterEach (also on failure). */
export function useTripCleanup() {
  const created: string[] = [];
  test.afterEach(async ({ page }, testInfo) => {
    const ids = created.splice(0);
    let failed = false;
    for (const id of ids) {
      try {
        await deleteTrip(page, id);
      } catch (err) {
        failed = true;
        testInfo.annotations.push({
          type: 'cleanup',
          description: `deleteTrip(${id}) 실패: ${String(err)}`,
        });
      }
    }
    if (failed) {
      // Last-resort sweep of '[e2e]' trips only (helpers contract) — never touches other data.
      const n = await deleteAllE2eTrips(page).catch(() => -1);
      testInfo.annotations.push({ type: 'cleanup', description: `deleteAllE2eTrips → ${n}` });
    }
  });
  return {
    track(id: string) {
      created.push(id);
      return id;
    },
  };
}

/**
 * For `test.skip(onMobile, …)` / `test.skip(onDesktop, …)` — fixture-based so the condition is
 * safe at collection time too (the `mobile` project sets `isMobile: true`).
 */
export const onMobile = ({ isMobile }: { isMobile: boolean }) => isMobile;
export const onDesktop = ({ isMobile }: { isMobile: boolean }) => !isMobile;

export function annotate(description: string) {
  test.info().annotations.push({ type: 'wx', description });
}

export { requireEnv };
