/**
 * SRCH-057..059 — 공항·지하철역·여객선터미널 장소 상세(ADR-086). PinVi 서버가 kor-travel-transport service export를 직접 읽는다.
 * Read-only on prod. UI: components/map/TransportPlaceInsights.tsx → AirportInsights(AirportFlights·AirportParking·
 * ParkingPattern) / StationTimetables / FerryTimetables. testid 접두어 `feature-detail-card-body-airport-*`·`-station-*`.
 *
 * transport 설정(Manager 배선 PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL·_SERVICE_TOKEN)이 없거나 Map 상세에 transport_ref가 아직
 * 없으면(주간·월간 적재 전) 카드 플래그가 false다 — 그때는 "칸도 요청도 없음"만 확인하고 나머지는 skip한다.
 */
import { expect, test, type Page, type Response } from '@playwright/test';
import { loginAsUser, shot } from '../../helpers/live';
import { gotoExplore, modal, searchPickOpenDetail } from '../../helpers/search';

const ID = 'feature-detail-card-body';

interface TransportCard {
  transport_ref?: {
    kind: string;
    iata_code?: string;
    lines?: { identity_key: string; source: string; timetable_supported?: boolean }[];
  } | null;
  airport_insights_available?: boolean;
  station_timetable_available?: boolean;
  ferry_timetable_available?: boolean;
}

interface NeighborsBody {
  data?: { routes?: { previous: { status: string }; next: { status: string } }[] };
}

const isPath = (re: RegExp) => (res: Response) => re.test(new URL(res.url()).pathname);

/** 응답 본문을 다 받은 때(ms). */
async function arrivedAt(res: Response): Promise<number> {
  await res.finished();
  const { startTime, responseEnd } = res.request().timing();
  return startTime + responseEnd;
}

/** 상세 시트를 연 뒤 공항·역 요청 경로를 모은다(시트를 열기 전에 듣기 시작한다). */
function recordTransportCalls(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (/\/transport\/(airports\/iata|rail-stations|ferry-ports)\//.test(url.pathname))
      seen.push(url.pathname + url.search);
  });
  return seen;
}

test.describe('SRCH 교통 장소 상세', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
    await gotoExplore(page);
  });

  test('SRCH-057 김포국제공항 — 오늘 운항·주차장 현황·평소 대비', async ({ page }, ti) => {
    const seen = recordTransportCalls(page);
    const flightsPromise = page
      .waitForResponse(isPath(/\/transport\/airports\/iata\/[A-Z]{3}\/flights$/), {
        timeout: 45_000,
      })
      .catch(() => null);
    const parkingPromise = page
      .waitForResponse(isPath(/\/transport\/airports\/iata\/[A-Z]{3}\/parking$/), {
        timeout: 45_000,
      })
      .catch(() => null);
    const { card } = await searchPickOpenDetail(
      page,
      '김포국제공항',
      (r) => r.source === 'feature' && r.name === '김포국제공항',
    );
    const transport = card as unknown as TransportCard;
    ti.annotations.push({
      type: 'data',
      description: `transport_ref=${JSON.stringify(transport.transport_ref ?? null)} available=${String(transport.airport_insights_available)}`,
    });
    if (transport.airport_insights_available !== true) {
      // 꺼진 배포·적재 전: 칸도 요청도 없다.
      await page.waitForTimeout(1_500);
      await expect(modal.body(page).getByTestId(`${ID}-airport-flights`)).toHaveCount(0);
      expect(seen, 'no airport requests when the flag is off').toEqual([]);
      test.skip(
        true,
        'airport_insights_available=false — transport 배선·Map transport_ref 적재 후 의미가 있다',
      );
      return;
    }
    expect(transport.transport_ref?.kind).toBe('airport');
    expect(transport.transport_ref?.iata_code).toBe('GMP');

    const flights = await flightsPromise;
    expect(flights, 'flights response').not.toBeNull();
    const flightsSection = modal.body(page).getByTestId(`${ID}-airport-flights`);
    if (flights!.status() === 200) {
      await expect(flightsSection).toHaveAttribute('data-state', 'ok');
      const rows = flightsSection.getByTestId(`${ID}-airport-flights-flight`);
      const empty = flightsSection.getByTestId(`${ID}-airport-flights-empty`);
      await expect(rows.first().or(empty)).toBeVisible();
      expect(await rows.count()).toBeLessThanOrEqual(10);
      await flightsSection.getByTestId(`${ID}-airport-flights-direction-arrival`).click();
      await expect(
        flightsSection.getByTestId(`${ID}-airport-flights-direction-arrival`),
      ).toHaveAttribute('aria-pressed', 'true');
    } else {
      expect([404, 503]).toContain(flights!.status());
      if (flights!.status() === 503)
        await expect(flightsSection.getByTestId(`${ID}-airport-flights-error`)).toBeVisible();
      else await expect(flightsSection).toHaveCount(0);
    }

    const parking = await parkingPromise;
    expect(parking, 'parking response').not.toBeNull();
    const parkingSection = modal.body(page).getByTestId(`${ID}-airport-parking`);
    if (parking!.status() === 200) {
      const body = (await parking!.json()) as {
        data: { lots: unknown[]; weekday_hour_available: boolean };
      };
      await expect(parkingSection.getByTestId(`${ID}-airport-parking-lot`)).toHaveCount(
        body.data.lots.length,
      );
      await expect(
        parkingSection.getByTestId(`${ID}-airport-parking-lot-spaces`).first(),
      ).toContainText(/여유 [\d,]+ \/ 전체 [\d,]+면/);
      await expect(parkingSection.getByTestId(`${ID}-airport-parking-pattern`)).toHaveCount(
        body.data.weekday_hour_available ? 1 : 0,
      );
    } else {
      expect([404, 503]).toContain(parking!.status());
    }
    // 오늘 한 번씩 — 방향 전환은 다시 부르지 않는다.
    expect(seen.filter((p) => p.endsWith('/flights'))).toHaveLength(1);
    expect(seen.filter((p) => p.endsWith('/parking'))).toHaveLength(1);
    await shot(page, 'SRCH-057', 'airport-detail');
  });

  test('SRCH-058 서울역 — 일반철도 노선은 부르지 않고 도시철도 노선별 시간표', async ({
    page,
  }, ti) => {
    const seen = recordTransportCalls(page);
    const detailPromise = page
      .waitForResponse(isPath(/\/transport\/rail-stations\/detail$/), { timeout: 45_000 })
      .catch(() => null);
    const timetablePromise = page
      .waitForResponse(isPath(/\/transport\/rail-stations\/timetable$/), { timeout: 45_000 })
      .catch(() => null);
    /** 부른 노선 수. 시간표는 1분마다 같은 노선을 다시 부르므로 요청 수로 세지 않는다. */
    const timetableLines = () =>
      new Set(seen.filter((p) => p.includes('/rail-stations/timetable'))).size;
    const { card } = await searchPickOpenDetail(
      page,
      '서울역',
      (r) => r.source === 'feature' && r.name === '서울역',
    );
    const transport = card as unknown as TransportCard;
    const lines =
      transport.transport_ref?.kind === 'rail_station' ? (transport.transport_ref.lines ?? []) : [];
    ti.annotations.push({
      type: 'data',
      description: `lines=${lines.map((l) => `${l.identity_key}:${String(l.timetable_supported)}`).join(', ')}`,
    });
    if (transport.station_timetable_available !== true) {
      await page.waitForTimeout(1_500);
      expect(seen).toEqual([]);
      test.skip(
        true,
        'station_timetable_available=false — transport 배선·Map transport_ref 적재 후 의미가 있다',
      );
      return;
    }
    const supported = lines.filter((l) => l.timetable_supported).slice(0, 8);
    await expect.poll(timetableLines, { timeout: 20_000 }).toBe(1);
    // 고른 노선 하나만 읽는다. 일반철도·KTX 키는 부르지 않는다.
    expect(seen.some((p) => decodeURIComponent(p).includes('kric_general_portal:'))).toBe(false);
    const station = modal.body(page).getByTestId(`${ID}-station`);
    const group = station.getByTestId(`${ID}-station-group`).first();
    const groupOrNotice = group
      .or(station.getByTestId(`${ID}-station-notice`))
      .or(station.getByTestId(`${ID}-station-error`));
    await expect(groupOrNotice).toBeVisible({ timeout: 20_000 });
    if (await group.isVisible()) {
      await expect(station.getByTestId(`${ID}-station-meta`)).toContainText('실시간 아님');
    }
    // 앞뒤 역 — 응답이 확인한 이웃만 보인다. 하나도 없거나 503·응답 없음이면 줄이 없고 시간표는 그대로다.
    const detailResponse = await detailPromise;
    const detail = detailResponse?.ok()
      ? ((await detailResponse.json().catch(() => null)) as NeighborsBody | null)
      : null;
    const known = (detail?.data?.routes ?? [])
      .flatMap((route) => [route.previous, route.next])
      .filter((side) => side.status === 'known').length;
    ti.annotations.push({
      type: 'data',
      description: `neighbors status=${detailResponse?.status() ?? '없음'} known=${known}`,
    });
    const band = station.getByTestId(`${ID}-station-neighbors`);
    if (known === 0) {
      await expect(band).toHaveCount(0);
    } else {
      // 시간표보다 0.5초 넘게 늦게 오면 카드를 밀지 않으려고 넣지 않는다(노선을 다시 골라야 보인다).
      const lateBy =
        (await arrivedAt(detailResponse!)) - (await arrivedAt((await timetablePromise)!));
      ti.annotations.push({
        type: 'data',
        description: `neighbors late by ${Math.round(lateBy)}ms`,
      });
      if (lateBy <= 400) await expect(band).toHaveCount(1);
    }
    expect(seen.filter((p) => p.includes('/rail-stations/detail'))).toHaveLength(1);
    const lineButtons = station.getByRole('group', { name: '노선' }).getByRole('button');
    if (supported.length > 1) {
      await expect(lineButtons).toHaveCount(supported.length);
      await lineButtons.nth(1).click();
      await expect.poll(timetableLines).toBe(2);
    }
    await shot(page, 'SRCH-058', 'station-detail');
  });

  test('SRCH-059 여객선터미널 — 다음 배와 전체 시간표의 다른 날', async ({ page }, ti) => {
    const seen = recordTransportCalls(page);
    const { card } = await searchPickOpenDetail(
      page,
      '여객선터미널',
      (r) => r.source === 'feature' && r.name.includes('여객선'),
    );
    const transport = card as unknown as TransportCard;
    ti.annotations.push({
      type: 'data',
      description: `ref=${transport.transport_ref?.kind ?? '없음'} available=${String(transport.ferry_timetable_available)}`,
    });
    if (transport.ferry_timetable_available !== true) {
      await page.waitForTimeout(1_500);
      expect(seen).toEqual([]);
      test.skip(true, 'ferry_timetable_available=false — transport 배선 뒤 의미가 있다');
      return;
    }
    const ferry = modal.body(page).getByTestId(`${ID}-ferry`);
    await expect(ferry).toHaveAttribute('data-state', /^(ok|unavailable|error)$/, {
      timeout: 20_000,
    });
    expect(seen).toHaveLength(1);
    // 계획 시간표라 실제 운항이나 결항을 말하지 않는다.
    await expect(ferry).not.toContainText(/운항 중|결항됨/);
    if ((await ferry.getAttribute('data-state')) !== 'ok') {
      await expect(ferry).toContainText('시간표를 받지 못했어요.');
      return;
    }
    await modal.body(page).getByTestId(`${ID}-ferry-toggle`).click();
    const full = modal.body(page).getByTestId(`${ID}-ferry-full`);
    const days = full.getByRole('group', { name: '날짜' }).getByRole('button');
    await expect(days).toHaveCount(7);
    await days.last().click();
    await expect.poll(() => seen.length, { timeout: 20_000 }).toBe(2);
    await expect(full).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
    await expect(
      full
        .getByRole('list', { name: '배 시간표' })
        .or(full.getByText(/^이날|시간표를 받지 못했어요/)),
    ).toBeVisible();
    await shot(page, 'SRCH-059', 'ferry-detail');
  });
});
