/**
 * WX — 예보 범위 밖 날짜와 날씨 새로고침 API(2026-11-16 소유자 요청 15).
 * Cases: WX-045.
 * Facts:
 *  - apps/api/app/api/v1/trip_weather.py — POST /trips/{id}/days/{n}/weather/refresh, 같은 feature 60초 쿨다운.
 *  - 여행 상세에는 새로고침 단추가 없다(2027-01-01). 범위 밖 날짜는 장소 줄의 날씨 자리를 비운다. 안내 문구는 공유
 *    화면에만 있어 WX-003이 보고, API 계약은 여기서 직접 부른다.
 */
import { expect, test } from '@playwright/test';
import { apiBaseURL, createTrip, loginAsUser, searchAndAddPlace, shot } from '../../helpers/live';
import {
  D,
  annotate,
  beyondForecast,
  dayOf,
  expectRowWeather,
  loadTripView,
  onMobile,
  openDay,
  poiRow,
  reloadTripView,
  useTripCleanup,
  wxTitle,
} from '../../helpers/weather';

test.describe('weather · 새로고침', () => {
  test.setTimeout(180_000);
  test.skip(onMobile, '데스크톱 전용');
  const trips = useTripCleanup();

  test('WX-045 예보 범위 밖은 장소 줄 날씨가 비고, refresh API는 200·같은 장소 60초 쿨다운', async ({
    page,
  }) => {
    await loginAsUser(page);
    const { id } = await createTrip(page, { title: wxTitle('WX-045'), start: D(30), end: D(30) });
    trips.track(id);
    await loadTripView(page, id);
    const name = await searchAndAddPlace(page, 1, '고씨굴', (t) => t.includes('고씨'));
    const view = await reloadTripView(page, id);
    const day1 = dayOf(view, 1);
    const poi = day1.pois[0]!;
    const res = day1.weather_by_feature_id[poi.feature_id!];
    annotate(`resolution=${JSON.stringify(res)}`);
    expect(beyondForecast(res, day1.effective_date!), 'no_data.forecast_until').toBeTruthy();
    const row = poiRow(await openDay(page, 1), name);
    expect(await expectRowWeather(row, res, day1.effective_date!)).toBe('empty');
    await shot(page, 'WX-045', 'beyond-forecast');

    const api = await apiBaseURL(page);
    const url = `${api}/trips/${id}/days/1/weather/refresh`;
    const first = await page.context().request.post(url, { data: { poi_id: poi.poi_id } });
    expect(first.status()).toBe(200);
    const body = (await first.json()) as { data: Record<string, number | null> };
    annotate(`refresh#1 ${JSON.stringify(body.data)}`);
    expect((body.data.refreshed ?? 0) + (body.data.cooldown ?? 0) + (body.data.no_data ?? 0)).toBe(
      1,
    );
    const again = (await (
      await page.context().request.post(url, { data: { poi_id: poi.poi_id } })
    ).json()) as {
      data: { cooldown: number; retry_after_seconds: number | null };
    };
    expect(again.data.cooldown).toBe(1);
    expect(again.data.retry_after_seconds).toBeGreaterThan(0);
  });
});
