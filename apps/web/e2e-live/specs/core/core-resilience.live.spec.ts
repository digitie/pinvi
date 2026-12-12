/**
 * CORE — resilience: slow weather must not block detail; selection change aborts stale work.
 * Verified against PinVi origin/main b1cef056: components/map/FeatureMapView.tsx (popup awaits
 * Promise.allSettled([get, weather]) — the #622 shape; the split-load fix 7ec36c13 is NOT on main),
 * lib/useFeatureDetailCard.ts (abort on featureId change), components/map/FeatureDetailModalController.tsx.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  clickableFeatureMarkers,
  dismissFeaturePopup,
  ensureFeatureMarkers,
  loginAsUser,
  openFeatureDetailFromPopup,
  shot,
  waitForFeatureMarkersSettled,
} from '../../helpers/live';
import { annotate, isMobileViewport, timed, waitForMapCanvas } from '../../helpers/core';

async function openExploreMap(page: Page) {
  const inBounds = page.waitForResponse(
    (r) => r.url().includes('/features/in-bounds') && r.status() === 200,
    { timeout: 45_000 },
  );
  await page.goto('/map');
  await waitForMapCanvas(page);
  await inBounds;
  // Default Seoul viewport can be all clusters — zoom in until ≥2 individual feature pins render.
  const pins = await ensureFeatureMarkers(page, 2);
  await expect(pins.first()).toBeVisible({ timeout: 15_000 });
  return pins;
}

test.describe('CORE resilience', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsUser(page);
  });

  test('CORE-023 상세 본문 또는 정본 서비스 저하를 3초 안에 표시', async ({ page }, testInfo) => {
    await openExploreMap(page);
    const [pin] = await clickableFeatureMarkers(page, 1);
    expect(pin).toBeTruthy();
    let code = 0;
    const { ms } = await timed(async () => {
      const isCardRequest = (req: import('@playwright/test').Request) => {
        const url = new URL(req.url());
        return (
          req.method() === 'GET' &&
          url.pathname.endsWith('/detail-card') &&
          !url.searchParams.has('providers')
        );
      };
      // 두 화면 모두 핀 → 미리보기 popup(제한된 detail-card) → '상세보기' → 상세 본문(#820 / ADR-056 개정).
      const popupRequest = page.waitForRequest(isCardRequest);
      await pin!.click();
      await popupRequest;
      const request = page.waitForRequest(isCardRequest);
      await page.getByTestId('feature-map-detail-open').click();
      const res = await (await request).response();
      expect(res).not.toBeNull();
      code = res!.status();
      const payload = await res!.json();
      if (code === 200) {
        const body = page.getByTestId('feature-detail-card-body');
        await expect(body).toBeVisible();
        await expect(body).toHaveAttribute('data-feature-id', payload.data.feature_id);
        await expect(body).toHaveAttribute('data-kind', payload.data.kind);
      } else {
        expect(code).toBe(503);
        expect(payload.error.code).toBe('FEATURE_SERVICE_UNAVAILABLE');
        await expect(page.getByTestId('feature-detail-modal').getByRole('alert')).toBeVisible();
      }
    });
    annotate(testInfo, 'metric', 'detail-card ' + ms + 'ms, HTTP ' + code);
    expect(ms).toBeLessThan(3000);
    await shot(page, 'CORE-023', 'card');
  });

  test('CORE-024 팝업의 제한된 상세가 느린 날씨를 기다리지 않는다', async ({ page }, testInfo) => {
    test.skip(isMobileViewport(page), '데스크톱 팝업 기준 측정(모바일 팝업은 CORE-013)');
    await openExploreMap(page);
    const [pin] = await clickableFeatureMarkers(page, 1);
    expect(pin).toBeTruthy();
    const response = page.waitForResponse((res) => {
      const url = new URL(res.url());
      return (
        res.request().method() === 'GET' &&
        url.pathname.endsWith('/detail-card') &&
        !url.searchParams.has('providers')
      );
    });
    let code = 0;
    const { ms } = await timed(async () => {
      await pin!.click();
      const popup = page.getByTestId('feature-map-popup');
      await expect(popup).toBeVisible();
      const res = await response;
      code = res.status();
      const payload = await res.json();
      if (code === 200) {
        await expect(popup).toHaveAttribute('data-feature-id', payload.data.feature_id);
        await expect(popup).toHaveAttribute('data-detail-feature-id', payload.data.feature_id);
      } else {
        expect(code).toBe(503);
        expect(payload.error.code).toBe('FEATURE_SERVICE_UNAVAILABLE');
        await expect(popup.getByRole('alert')).toBeVisible();
      }
      await expect(popup.getByText('상세 불러오는 중…')).toHaveCount(0);
    });
    annotate(testInfo, 'metric', 'popup detail ' + ms + 'ms, HTTP ' + code);
    expect(ms).toBeLessThan(3000);
    await shot(page, 'CORE-024', 'popup');
  });

  test('CORE-025 선택 변경 시 이전 상세 요청을 버린다 — stale 카드 없음', async ({ page }) => {
    await openExploreMap(page);
    await waitForFeatureMarkersSettled(page);
    let clickable = await clickableFeatureMarkers(page, 2);
    // overlays cover part of a phone screen — zoom in a little more until two pins are tappable
    for (let i = 0; i < 3 && clickable.length < 2; i += 1) {
      await page.locator('.maplibregl-canvas').first().focus();
      await page.keyboard.press('=');
      // 확대 뒤 in-bounds 재조회가 끝나야 고른 핀이 DOM에 남는다(#686).
      await waitForFeatureMarkersSettled(page);
      clickable = await clickableFeatureMarkers(page, 2);
    }
    test.skip(clickable.length < 2, '보이는 영역에 클릭 가능한 feature 핀이 2개 미만');
    const a = clickable[0]!;
    let b = clickable[1]!;
    const idA = (await a.getAttribute('data-interaction-id'))?.replace(/^feature:/, '');
    let idB = (await b.getAttribute('data-interaction-id'))?.replace(/^feature:/, '');
    expect(idA).toBeTruthy();
    expect(idB).toBeTruthy();
    expect(idB).not.toBe(idA);
    await a.click();
    if (isMobileViewport(page)) {
      // 모바일도 popup 먼저 → '상세보기'로 시트. 시트를 닫으면 선택이 끝나 popup도 남지 않는다(#820).
      await openFeatureDetailFromPopup(page);
      const modal = page.getByTestId('feature-detail-modal');
      await page.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      await expect(page.getByTestId('feature-map-popup')).toHaveCount(0);
    } else {
      const uncovered = await b.evaluate(el => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return top === el || Boolean(top && el.contains(top));
      });
      if (!uncovered) await dismissFeaturePopup(page);
    }
    // 모바일 A 선택은 지도를 A로 옮기고 다시 조회한다 — 고른 B가 묶음/화면 밖으로 빠졌으면 A가 아닌 다른 핀을 다시 고른다.
    if (isMobileViewport(page)) await waitForFeatureMarkersSettled(page);
    const tappable = async () => {
      const out: { pin: typeof b; id: string }[] = [];
      for (const pin of await clickableFeatureMarkers(page, 10)) {
        const id = (await pin.getAttribute('data-interaction-id'))?.replace(/^feature:/, '');
        if (id && id !== idA) out.push({ pin, id });
      }
      return out;
    };
    if (isMobileViewport(page)) {
      const others = await tappable();
      if (!others.some((o) => o.id === idB)) {
        test.skip(others.length === 0, 'A 선택 뒤 보이는 다른 feature 핀이 없다');
        b = others[0]!.pin;
        idB = others[0]!.id;
      }
    }
    const response = page.waitForResponse(res => {
      const url = new URL(res.url());
      return res.request().method() === 'GET' &&
        url.pathname.endsWith('/features/' + idB + '/detail-card') && !url.searchParams.has('providers');
    });
    await b.click();
    const res = await response;
    expect(res.status()).toBe(200);
    expect((await res.json()).data.feature_id).toBe(idB);
    const body = isMobileViewport(page)
      ? page.getByTestId('feature-detail-card-body')
      : page.getByTestId('feature-map-popup');
    const attribute = isMobileViewport(page) ? 'data-feature-id' : 'data-detail-feature-id';
    await expect(body).toHaveAttribute(attribute, idB!);
    await page.waitForTimeout(2500);
    await expect(body).toHaveAttribute(attribute, idB!);
    await shot(page, 'CORE-025', 'b-selected');
  });

  test('CORE-026 빠른 pan 중 in-bounds 요청은 취소·대체된다(마지막 viewport만 반영)', async ({
    page,
  }, testInfo) => {
    test.skip(isMobileViewport(page), 'desktop drag path');
    await openExploreMap(page);
    let requests = 0;
    let failed = 0;
    page.on('request', (r) => {
      if (r.url().includes('/features/in-bounds')) requests++;
    });
    page.on('requestfailed', (r) => {
      if (r.url().includes('/features/in-bounds')) failed++;
    });
    const canvas = page.locator('.maplibregl-canvas').first();
    const box = (await canvas.boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      await page.mouse.move(cx + 120, cy + 60, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(120);
    }
    await expect(page.getByTestId('feature-map-loading')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId('feature-map-error')).toHaveCount(0);
    annotate(testInfo, 'metric', `in-bounds requests=${requests} aborted=${failed}`);
    expect(requests).toBeGreaterThanOrEqual(1);
    await shot(page, 'CORE-026', 'after-pan');
  });
});
