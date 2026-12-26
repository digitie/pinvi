import { expect, test } from './fixtures';
import { expectNoticeClear, cutBasemap, NOTICE_VIEWPORTS } from './basemap-notice';

test('지도 shell이 kor-travel-map feature 조회 없이 렌더링된다', async ({ page }) => {
  const requests: string[] = [];

  page.on('request', (request) => {
    requests.push(request.url());
  });

  await page.goto('/trips/map-shell');

  await expect(page.getByRole('heading', { name: '지도' })).toBeVisible();
  await expect(page.getByTestId('trip-map-shell')).toBeVisible();

  const fallback = page.getByTestId('vworld-map-fallback');
  const canvas = page.locator('.maplibregl-canvas').first();
  const renderedMapState = fallback.or(canvas);

  await expect(renderedMapState).toBeVisible();

  if (process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS === '1') {
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(300);
    expect(box?.height ?? 0).toBeGreaterThan(300);
    await expect(fallback).toHaveCount(0);
  } else if (await fallback.isVisible()) {
    // 공용 지도 안내(common ui map-engine MapStatusOverlay) — 키 없음 코드
    await expect(fallback).toHaveAttribute('data-fallback-reason', 'missing-api-key');
    await expect(fallback).toContainText('지도 키가 설정되지 않았습니다');
  } else {
    await expect(canvas).toBeVisible();
  }

  expect(requests.some((url) => url.includes('/features/in-bounds'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

for (const viewport of NOTICE_VIEWPORTS) {
  test(`바탕지도 중단 안내는 지도 shell에서 가리거나 가려지지 않는다 ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await cutBasemap(page);
    await page.goto('/trips/map-shell');
    await expectNoticeClear(page, '[data-testid="trip-map-shell"]', 'shell');
  });
}
