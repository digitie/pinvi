/**
 * WX — 일출·일몰 즉시 계산(2026-11-16 소유자 요청 18)과 일자 요일·공휴일(요청 17).
 * Cases: WX-040 (장소 추가 직후 장소 줄 일출·일몰), TRIP-071 (요일·공휴일·주말 강조).
 * Facts:
 *  - apps/api/app/services/sun_times.py — astral 계산, 분 반올림, status success|pending_date|pending_coord|failed.
 *  - apps/api/app/services/trip_view_builder.py — day rise_set = 일자 POI centroid, poi rise_set = POI 좌표.
 *  - apps/web/components/trips/TripDayHeader.tsx — trip-day-date[data-day-tone], trip-day-weekday; 2026-12-12부터
 *    일자 머리글은 연도 없는 날짜(`12월 25일 (금)`)이고 토·일·공휴일 모두 빨강(text-error-text).
 *  - apps/web/components/sky/SunTimes.tsx — 여행 상세는 장소 줄마다 그 장소의 일출·일몰(trip-poi-sun)을 좌표로 계산해
 *    보인다(2027-01-01). 일자 일출·일몰(trip-day-rise-set)은 공유 보기에만 있다.
 *  - 공휴일 이름은 날짜 줄의 'n일차' 옆 trip-day-holiday(' · 이름')에 있고, 탭 이름에도 붙는다.
 *  - 공휴일 이름은 PinVi ETL kasi_special_days_job(KASI 특일, is_holiday)이 채운 행이다.
 */
import { expect, test } from '@playwright/test';
import { createTrip, dayTab, loginAsUser, searchAndAddPlace, shot } from '../../helpers/live';
import { clockDiffMin, hhmmToMin, noaaSunTimesKst } from '../../helpers/sun';
import {
  annotate,
  dayOf,
  loadTripView,
  onMobile,
  openDay,
  parseRiseSet,
  poiCoord,
  poiRow,
  reloadTripView,
  rowSun,
  useTripCleanup,
  wxTitle,
  D,
} from '../../helpers/weather';

test.describe('일출·일몰 즉시 계산 · 요일', () => {
  test.setTimeout(180_000);
  test.skip(onMobile, '데스크톱 전용');
  const trips = useTripCleanup();

  test('WX-040 장소를 추가하면 장소 줄에 일출·일몰이 보인다(ETL 대기 없음)', async ({ page }) => {
    await loginAsUser(page);
    const { id } = await createTrip(page, { title: wxTitle('WX-040'), start: D(1), end: D(1) });
    trips.track(id);
    await loadTripView(page, id);
    const name = await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
    await expect(rowSun(poiRow(await openDay(page, 1), name)), '새로고침 없이').toBeVisible();
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    expect(day1.rise_set?.status, 'day rise_set').toBe('success');
    // 0109: 달 출몰도 astral — 값이 있으면 그 날짜(KST)의 사건이고, 하루에 둘 다 없는 날은 없다.
    const kstDate = (iso: string) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(iso));
    const moon = [day1.rise_set?.moonrise_at, day1.rise_set?.moonset_at].filter(
      (v): v is string => typeof v === 'string',
    );
    expect(moon.length, '월출·월몰 중 하나 이상').toBeGreaterThan(0);
    for (const value of moon) expect(kstDate(value)).toBe(day1.effective_date);
    const sun = rowSun(poiRow(await openDay(page, 1), name));
    await expect(sun).toBeVisible();

    const poi = day1.pois[0]!;
    expect(poi.rise_set?.status, 'poi rise_set').toBe('success');
    const coord = poiCoord(poi);
    expect(coord, '장소 좌표').not.toBeNull();
    const noaa = noaaSunTimesKst(coord!.lat, coord!.lon, day1.effective_date!)!;
    const ui = parseRiseSet(await sun.innerText());
    annotate(`UI ${ui.sunrise}/${ui.sunset} NOAA ${noaa.sunrise}/${noaa.sunset}`);
    expect(clockDiffMin(hhmmToMin(ui.sunrise!)!, noaa.sunriseMin)).toBeLessThanOrEqual(3);
    expect(clockDiffMin(hhmmToMin(ui.sunset!)!, noaa.sunsetMin)).toBeLessThanOrEqual(3);
    await shot(page, 'WX-040', 'sun-immediate');
  });

  test('TRIP-071 일자 목록에 요일, 토요일·일요일·공휴일 빨강 강조와 공휴일 이름', async ({ page }) => {
    await loginAsUser(page);
    // 2026-12-25(금, 기독탄신일) · 26(토) · 27(일) · 28(월)
    const { id } = await createTrip(page, { title: wxTitle('TRIP-071'), start: '2026-12-25', end: '2026-12-28' });
    trips.track(id);
    const view = await loadTripView(page, id);
    const expected: Record<number, { weekday: string; tone: string | null }> = {
      1: { weekday: '(금)', tone: 'holiday' },
      2: { weekday: '(토)', tone: 'saturday' },
      3: { weekday: '(일)', tone: 'holiday' },
      4: { weekday: '(월)', tone: null },
    };
    for (const [index, want] of Object.entries(expected)) {
      const article = dayTab(page, `${index}일차`).locator('xpath=ancestor::article[1]');
      const date = article.getByTestId('trip-day-date').first();
      await expect(date.getByTestId('trip-day-weekday')).toHaveText(want.weekday);
      // 머리글 날짜는 연도 없이 `12월 25일 (금)`, 토·일·공휴일은 날짜 전체가 빨강(2026-12-12)
      await expect(date).toContainText(`12월 ${24 + Number(index)}일`);
      if (want.tone) {
        await expect(date).toHaveAttribute('data-day-tone', want.tone);
        await expect(date).toHaveClass(/text-error-text/);
      } else {
        await expect(date).not.toHaveAttribute('data-day-tone');
        await expect(date).not.toHaveClass(/text-error-text/);
      }
    }
    const day1 = dayOf(view, 1);
    const names = day1.holidays?.map((h) => h.name) ?? [];
    annotate(`12-25 holidays=${JSON.stringify(names)}`);
    expect(names.length, 'KASI 특일(기독탄신일)이 적재돼 있어야 한다').toBeGreaterThan(0);
    // 특일 이름은 날짜 줄의 'n일차' 옆에 있고, 탭 이름에도 붙는다. 평일에는 없다.
    await expect(dayTab(page, '1일차').getByTestId('trip-day-holiday')).toContainText(`· ${names[0]!}`);
    await expect(dayTab(page, '1일차')).toHaveAccessibleName(new RegExp(`1일차 .*${names[0]!}`));
    await expect(dayTab(page, '4일차').getByTestId('trip-day-holiday')).toHaveCount(0);
    await shot(page, 'TRIP-071', 'weekday-holiday');
  });
});
