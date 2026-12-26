/**
 * NEAR — transport detail dialog on the explore map: fuel station (prices, history), highway
 * incident; namespace separation (ADR-076 D7); switching and closing. 휴게소·공항은 2026-11-16 지도에서
 * 뺐다(NEAR-006·NEAR-009 blocked).
 *
 * UI reference (PinVi main b1cef056): apps/web/components/map/TransportDetailDialog.tsx wraps
 * FeatureDetailModal with testId "transport-detail" → `transport-detail-body|loading|error|footer`,
 * `transport-detail-freshness`, `transport-fuel-prices`, `transport-price-history-open`,
 * `transport-price-history`, `transport-price-history-unavailable`. ADR-086(transport export 직접)이 켜진 배포는
 * `fuel-grade-rings`·`fuel-product-grade`·`fuel-distribution-open|dialog`·`fuel-trend-section|chart`.
 */
import { expect, test, type Page } from '@playwright/test';
import { dismissFeaturePopup, loginAsUser, shot, waitForRequest } from '../../helpers/live';
import {
  DEFAULT_EXPLORE_ZOOM,
  FRESHNESS_RE,
  DISTRIBUTION_RE,
  HISTORY_RE,
  LAYER_PATH,
  TREND_RE,
  clickTransportMarker,
  closeDetail,
  detailBody,
  detailDialog,
  detailError,
  detailFooter,
  incidentList,
  incidentToggle,
  markersBody,
  searchAndFly,
  toggleExpectingRequest,
  waitForControls,
  zoomBy,
} from '../../helpers/nearby';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const SOURCE_CAPTION = '출처: 한국석유공사·한국도로공사·한국공항공사(kor-travel-transport 경유)';

/**
 * 검색으로 '서울역'(zoom 15)에 간 뒤, 고른 장소의 선택 popup을 사용자가 하듯 닫는다. popup은 날씨 줄이 늦게
 * 붙으며 위로 자라는데, 폭 390 화면에서는 그 사이 레이어 체크박스를 덮어 체크가 막힌다(2026-11-17 mobile
 * NEAR-005: `maplibregl-popup-content … intercepts pointer events`, 같은 순서의 NEAR-004는 통과).
 */
async function openComparisonIfEmbedded(page: Page) {
  const summary = page.getByText('주변 가격 비교와 최근 30일 유가', { exact: true });
  // 원본과 별도인 비교·추이 부분은 공개 링크가 있을 때만 접혀 있다.
  await expect(summary.or(page.getByTestId('fuel-comparison-error')).or(
    page.getByTestId('fuel-comparison-unavailable')).or(page.getByTestId('fuel-grade-rings')).or(
    page.getByTestId('fuel-comparison-not-priced')).or(page.getByTestId('transport-price-history-open')
  ).filter({visible:true}).first()).toBeVisible();
  if (await summary.isVisible()) {
    const frame=page.locator('iframe[title$="Fuel 상세"]');
    await expect(frame).toHaveAttribute('src', /[?&]station=[1-9][0-9]*$/);
    await expect(frame.contentFrame().getByText('주유소 상세', {exact:true}).first()).toBeVisible();
    await summary.click();
  }
}

async function flyToSeoulStation(page: Page): Promise<void> {
  await searchAndFly(page, '서울역');
  await dismissFeaturePopup(page);
}

test.describe('NEAR transport detail dialog', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('NEAR-004 주유소 marker → dialog with product prices, brand/extras, freshness and source caption', async ({ page }) => {
    await page.goto('/map');
    await waitForControls(page);
    await flyToSeoulStation(page); // zoom 15 — individual (unclustered) markers
    const res = await toggleExpectingRequest(page, 'fuel_station', (q) => q.zoom === 15 && q.layers.includes('fuel_station'));
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    test.skip(fuel.status !== 'ok' || fuel.items.length === 0, `fuel layer ${fuel.status}/${fuel.reason ?? ''} around 서울역`);
    const detail = waitForRequest(page, new RegExp(`/transport/${LAYER_PATH.fuel_station}/[^/?]+(\\?|$)`));
    const title = await clickTransportMarker(page, 'fuel_station');
    expect((await detail).ok()).toBe(true);
    await expect(detailBody(page)).toBeVisible();
    await expect(detailError(page)).toHaveCount(0);
    await expect(detailDialog(page)).toContainText(title);
    await expect(detailDialog(page)).toContainText('주유소');
    await openComparisonIfEmbedded(page);
    const prices = page.getByTestId('transport-fuel-prices');
    await expect(prices).toBeVisible();
    const priceText = (await prices.textContent()) ?? '';
    // Either sold-product rows ("휘발유 1,650원/L") or the explicit empty state. Unsold products never render.
    expect(/원\/L/.test(priceText) || priceText.includes('등록된 유효 유가가 없습니다')).toBe(true);
    expect(priceText).not.toContain('판매 안 함');
    await expect(detailFooter(page).getByTestId('transport-detail-freshness')).toContainText(FRESHNESS_RE);
    await expect(detailFooter(page)).toContainText(SOURCE_CAPTION);
    await expect(detailDialog(page).getByRole('button', { name: '일정에 추가' })).toHaveCount(0);
    await expect(detailDialog(page).getByRole('button', { name: '상세보기' })).toHaveCount(0);
    await shot(page, 'NEAR-004', 'fuel-detail');
    await closeDetail(page);
  });

  test('NEAR-005 최근 30일 유가 그래프 — 꺼져 있으면 예전 가격 추이 보기 표 또는 비오류 unavailable 안내', async ({ page }) => {
    await page.goto('/map');
    await waitForControls(page);
    await flyToSeoulStation(page);
    const res = await toggleExpectingRequest(page, 'fuel_station', (q) => q.zoom === 15);
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    test.skip(fuel.status !== 'ok' || fuel.items.length === 0, 'no fuel stations to open');
    const detailRes = waitForRequest(page, new RegExp(`/transport/${LAYER_PATH.fuel_station}/[^/?]+(\\?|$)`));
    const trendReq = waitForRequest(page, TREND_RE, 20_000).catch(() => null);
    await clickTransportMarker(page, 'fuel_station');
    await expect(detailBody(page)).toBeVisible();
    // ADR-086: 서버가 상세 응답에 가격 비교 사용 가능 여부를 싣는다 — 꺼진 배포는 탐색 요청 없이 예전 시트.
    const enabled =
      ((await (await detailRes).json()) as { data: { fuel_insights_available?: boolean } }).data
        .fuel_insights_available === true;
    const tres = enabled ? await trendReq : null;
    const disabled = !enabled || tres === null;
    if (!disabled) {
      // ADR-086: transport service export 직접 — "최근 30일 유가" 그래프(또는 비오류 안내). 예전 버튼은 없다.
      await openComparisonIfEmbedded(page);
      const section = page.getByTestId('fuel-trend-section');
      await expect(section).toBeVisible();
      await expect(section).toContainText('최근 30일 유가');
      await expect(page.getByTestId('transport-price-history-open')).toHaveCount(0);
      if (tres!.ok()) {
        await expect(
          section.getByTestId('fuel-trend-chart').or(section.getByTestId('fuel-trend-empty')),
        ).toBeVisible();
      } else {
        expect([404, 503]).toContain(tres!.status());
        await expect(
          section.getByTestId('fuel-trend-unavailable').or(section.getByTestId('fuel-trend-error')),
        ).toBeVisible();
      }
      await shot(page, 'NEAR-005', 'price-trend');
      await closeDetail(page);
      return;
    }
    // 자연키 없음 — 예전 시트 그대로: 상태 ID 기반 가격 추이 보기.
    const open = page.getByTestId('transport-price-history-open');
    await expect(open).toBeVisible();
    const history = waitForRequest(page, HISTORY_RE);
    await open.click();
    const hres = await history;
    expect(new URL(hres.url()).searchParams.get('days')).toBe('30');
    expect(hres.ok(), 'history is 200 (unavailable is not an error per docs/api/transport.md)').toBe(true);
    const body = (await hres.json()) as { data: { status: 'available' | 'unavailable'; reason: string | null; items: { price: number | null }[] } };
    // 판매한 날(가격 > 0)이 없는 추이는 "표시할 판매 가격이 없습니다"로 따로 보인다(미판매 점은 그리지 않는다).
    const sold = body.data.items.filter((p) => typeof p.price === 'number' && p.price > 0);
    if (body.data.status === 'available' && body.data.items.length > 0 && sold.length === 0) {
      await expect(page.getByTestId('transport-price-history-empty')).toBeVisible();
    } else if (body.data.status === 'available' && body.data.items.length > 0) {
      const table = page.getByTestId('transport-price-history');
      await expect(table).toBeVisible();
      await expect(table).toContainText(/원/);
    } else {
      const note = page.getByTestId('transport-price-history-unavailable');
      await expect(note).toBeVisible();
      await expect(note).toHaveAttribute('data-reason', body.data.reason ?? '');
      await expect(note).toContainText(/(잠시 후 다시 시도해 주세요|아직 제공되지 않습니다)/);
    }
    await expect(page.getByText('가격 추이를 불러오지 못했습니다.')).toHaveCount(0);
    await shot(page, 'NEAR-005', 'price-history');
    await closeDetail(page);
  });

  test('NEAR-045 주유소 가격 비교 — 등급 배지·링 넷·시군구 가격 분포 대화상자(ADR-086)', async ({ page }) => {
    await page.goto('/map');
    await waitForControls(page);
    await flyToSeoulStation(page);
    const res = await toggleExpectingRequest(page, 'fuel_station', (q) => q.zoom === 15);
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    test.skip(fuel.status !== 'ok' || fuel.items.length === 0, 'no fuel stations to open');
    const distReq = waitForRequest(page, DISTRIBUTION_RE, 40_000).catch(() => null);
    await clickTransportMarker(page, 'fuel_station');
    const dres = await distReq;
    test.skip(dres === null, 'no natural_key on the fuel detail (Transport 응답) — price-distribution not requested');
    const dbody = (await dres!.json()) as {
      error?: { code?: string };
      data?: { distribution: { sigungu_name: string | null; station: { price: number | null; comparisons: unknown[] } | null } };
    };
    test.skip(dres!.status() === 404 && dbody.error?.code === 'TRANSPORT_EXPORT_DISABLED', 'transport export not configured on this deployment');
    await expect(page.getByTestId('transport-price-history-open')).toHaveCount(0);
    if (!dres!.ok()) {
      // 404 FUEL_STATION_COMPARISON_UNAVAILABLE 또는 503 — 조용한 안내/다시 시도, 시트 오류 아님.
      await expect(page.getByTestId('fuel-comparison-unavailable').or(page.getByTestId('fuel-comparison-error'))).toBeVisible();
      await expect(detailError(page)).toHaveCount(0);
      return;
    }
    const station = dbody.data!.distribution.station;
    test.skip(!station || station.price == null || station.comparisons.length === 0, 'station not priced for the default product');
    await openComparisonIfEmbedded(page);
    const rings = page.getByTestId('fuel-grade-rings');
    await expect(rings.getByRole('listitem')).toHaveCount(1 + station!.comparisons.length);
    // 차이가 0원이면 "평균과 같음"(앞에 "평균"을 겹쳐 쓰지 않는다).
    await expect(rings).toContainText(/(평균 [+-][\d,]+원|평균과 같음)/);
    await expect(rings).not.toContainText('평균 평균');
    await expect(page.getByTestId('fuel-product-grade').first()).toBeVisible();
    const open = page.getByTestId('fuel-distribution-open');
    await expect(open).toContainText('가격 분포');
    await open.click();
    const dialog = page.getByTestId('fuel-distribution-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('가격 분포');
    await expect(
      dialog.getByTestId('fuel-distribution-histogram').or(dialog.getByTestId('fuel-distribution-insufficient')),
    ).toBeVisible();
    await shot(page, 'NEAR-045', 'fuel-distribution');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    await closeDetail(page);
  });

  test('NEAR-008 incident row → detail with type/status/route/occurred rows, freshness, closes cleanly', async ({ page }) => {
    await page.goto('/map');
    await waitForControls(page);
    await zoomBy(page, -(DEFAULT_EXPLORE_ZOOM - 7));
    const res = await toggleExpectingRequest(page, 'highway_incident');
    const inc = (await markersBody(res)).layers.find((l) => l.layer === 'highway_incident')!;
    test.skip(inc.status !== 'ok' || inc.items.length === 0, 'no active highway incidents right now');
    // 2026-11-30(#821): 탐색 지도 돌발 목록은 접혀 있다가 '교통 돌발' 줄(▾)로 편다.
    await incidentToggle(page).click();
    await expect(incidentList(page)).toBeVisible();
    const first = incidentList(page).getByRole('button').first();
    const rowText = (await first.textContent()) ?? '';
    const detail = waitForRequest(page, new RegExp(`/transport/${LAYER_PATH.highway_incident}/`));
    await first.click();
    const dres = await detail;
    expect(dres.ok()).toBe(true);
    const item = ((await dres.json()) as { data: { item: Record<string, unknown> } }).data.item;
    await expect(detailDialog(page)).toBeVisible();
    await expect(detailDialog(page)).toContainText('교통 돌발');
    expect(rowText).toContain(String(item.title));
    const body = detailBody(page);
    // 2026-11-27 transport식 순서: 노선 배지 → "유형 · 처리 상태" → 내용 → 위치·발생 행.
    if (item.route_name || item.route_no) await expect(body.getByTestId('transport-incident-route')).toBeVisible();
    for (const key of ['incident_type', 'process_status'] as const) {
      if (item[key]) await expect(body.getByTestId('transport-incident-status')).toContainText(String(item[key]));
    }
    if (item.message) await expect(body.getByTestId('transport-incident-message')).toBeVisible();
    for (const [key, label] of [
      ['point_name', '위치'],
      ['occurred_at', '발생'],
    ] as const) {
      if (item[key]) await expect(body.locator('dt', { hasText: label }).first()).toBeVisible();
    }
    await expect(detailFooter(page).getByTestId('transport-detail-freshness')).toContainText(FRESHNESS_RE);
    await shot(page, 'NEAR-008', 'incident-detail');
    await closeDetail(page);
    await expect(incidentList(page)).toBeVisible();
  });

  // NEAR-006(휴게소 상세)·NEAR-009(공항 상세)는 2026-11-16 두 레이어를 지도에서 빼며 blocked로 돌렸다.

  test('NEAR-017 transport dialog has no POI linkage (no 일정에 추가 / 상세보기 / feature link) — ADR-076 D7', async ({ page }) => {
    await page.goto('/map');
    await waitForControls(page);
    await flyToSeoulStation(page); // zoom 15 — individual (unclustered) fuel markers
    const res = await toggleExpectingRequest(page, 'fuel_station', (q) => q.zoom === 15 && q.layers.includes('fuel_station'));
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    test.skip(fuel.status !== 'ok' || fuel.items.length === 0, 'no fuel stations to open');
    await clickTransportMarker(page, 'fuel_station');
    const dialog = detailDialog(page);
    await expect(dialog.getByRole('button', { name: '일정에 추가' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: '상세보기' })).toHaveCount(0);
    await expect(dialog.getByTestId('feature-detail-card-body')).toHaveCount(0);
    await expect(dialog.getByRole('link', { name: /카카오|네이버/ })).toHaveCount(0);
    // The feature detail modal (Map PG UUID namespace) must not have been opened by a transport id.
    await expect(page.getByTestId('feature-detail-modal')).toHaveCount(0);
    await closeDetail(page);
  });

  test('NEAR-018 opening another marker swaps the dialog content; Escape closes and markers remain', async ({ page }) => {
    await page.goto('/map');
    await waitForControls(page);
    await flyToSeoulStation(page);
    const res = await toggleExpectingRequest(page, 'fuel_station', (q) => q.zoom === 15 && q.layers.includes('fuel_station'));
    const fuel = (await markersBody(res)).layers.find((l) => l.layer === 'fuel_station')!;
    test.skip(fuel.status !== 'ok' || fuel.items.length < 2, 'need two fuel stations around 서울역');
    const first = await clickTransportMarker(page, 'fuel_station');
    await expect(detailDialog(page)).toContainText(first);
    await closeDetail(page);
    let second: string | null = null;
    try {
      second = await clickTransportMarker(page, 'fuel_station', [], [first]);
    } catch {
      second = null;
    }
    test.skip(second == null, 'data: no second individually rendered fuel station on screen');
    await expect(detailDialog(page)).toContainText(second!);
    await expect(detailDialog(page)).not.toContainText(first);
    await closeDetail(page);
    await expect(page.locator('[data-testid="transport-marker"][data-layer="fuel_station"]').first()).toBeAttached();
  });
});
