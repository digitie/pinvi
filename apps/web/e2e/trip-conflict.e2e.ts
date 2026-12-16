import { expect, test, type Page } from './fixtures';
import { mockVisitCards, openTripMenu } from './tripUi';

const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

function tripResponse(title: string, version: number) {
  return {
    trip_id: tripId,
    owner_user_id: userId,
    title,
    description: null,
    region_hint: '서울',
    primary_region_code: null,
    primary_region_source: null,
    start_date: null,
    end_date: null,
    visibility: 'private',
    status: 'draft',
    version,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  };
}

function poiResponse(note: string | null, version: number) {
  return {
    poi_id: poiId,
    feature_id: 'feat-1',
    sort_order: '0100',
    title: '경복궁',
    feature: { coord: { lon: 126.977, lat: 37.5796 } },
    marker_color: 'P-09',
    marker_icon: 'museum',
    feature_resolution_state: 'found',
    user_note: note,
    planned_arrival_at: null,
    planned_departure_at: null,
    budget_amount: null,
    actual_amount: null,
    currency: 'KRW',
    user_url: null,
    rise_set: null,
    feature_link_broken_at: null,
    version,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  };
}

function tripView(title: string, tripVersion: number, note: string | null, poiVersion: number) {
  return {
    trip: tripResponse(title, tripVersion),
    days: [
      {
        day_index: 1,
        date: null,
        title: '1일차',
        weather_cards: {},
        weather_by_feature_id: {},
        pois: [poiResponse(note, poiVersion)],
      },
    ],
    companions: [],
    share_links: [],
    broken_feature_count: 0,
  };
}

async function commonRoutes(page: Page) {
  await mockVisitCards(page);
  await page.route(/.*\/auth\/me$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: { user_id: userId } }),
    });
  });
  await page.route(/.*\/trips\/[0-9a-f-]{36}\/comments(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });
  await page.route(/.*\/trips\/[0-9a-f-]{36}\/attachments.*$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });
}

function conflictBody() {
  return {
    error: {
      code: 'VERSION_CONFLICT',
      message: '동시 편집 충돌 — 다시 불러와 주세요.',
    },
  };
}

test('여행 정보 409 충돌에서 내 값 전체를 최신 version으로 다시 저장한다', async ({ page }) => {
  let patchCount = 0;
  let serverChanged = false;
  let clientWon = false;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (request.method() === 'PATCH') {
      patchCount += 1;
      if (patchCount === 1) {
        expect(request.headers()['if-match']).toBe('1');
        serverChanged = true;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify(conflictBody()),
        });
        return;
      }
      expect(request.headers()['if-match']).toBe('2');
      expect(await request.postDataJSON()).toMatchObject({ title: '내 제목' });
      clientWon = true;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: tripResponse('내 제목', 3) }),
      });
      return;
    }
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: clientWon
          ? tripView('내 제목', 3, null, 1)
          : serverChanged
            ? tripView('서버 제목', 2, null, 1)
            : tripView('원래 제목', 1, null, 1),
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await (await openTripMenu(page)).getByTestId('trip-edit').click(); // ⋯ 여행 메뉴 → 여행 편집
  await page.getByLabel('제목').fill('내 제목');
  await page.getByTestId('trip-edit-save').click();

  const dialog = page.getByTestId('conflict-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('서버 제목');
  await expect(dialog).toContainText('내 제목');

  await page.getByTestId('conflict-use-mine').click();

  await expect(page.getByRole('heading', { name: '내 제목' })).toBeVisible();
  expect(patchCount).toBe(2);
});

test('편집 다이얼로그 위에 뜬 충돌 다이얼로그에 키보드로 도달할 수 있다', async ({ page }) => {
  // 중첩 모달 회귀 방지 — 아래(편집) 다이얼로그의 focus trap이 위(충돌) 다이얼로그를
  // 가두면 키보드 사용자는 충돌을 해결할 수 없다(T-315 리뷰 P1).
  await commonRoutes(page);
  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (request.method() === 'PATCH') {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify(conflictBody()),
      });
      return;
    }
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: tripView('서버 제목', 2, null, 1) }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await (await openTripMenu(page)).getByTestId('trip-edit').click(); // ⋯ 여행 메뉴 → 여행 편집
  await page.getByLabel('제목').fill('내 제목');
  await page.getByTestId('trip-edit-save').click();
  await expect(page.getByTestId('conflict-dialog')).toBeVisible();
  // 패널에 둔 초기 포커스에서도 역방향 진입이 마지막 액션으로 순환해야 한다.
  await expect(page.getByTestId('conflict-dialog')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('conflict-apply-selected')).toBeFocused();

  const insideConflict = () =>
    page.evaluate(() => {
      const conflict = document.querySelector('[data-testid="conflict-dialog"]');
      return Boolean(
        conflict && document.activeElement && conflict.contains(document.activeElement),
      );
    });

  let reached = false;
  for (let i = 0; i < 20 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = await insideConflict();
  }
  expect(reached).toBe(true);

  // 도달만이 아니라 **가둬져 있어야** 한다 — 양방향으로 돌려 포커스가 밖으로 새지 않는지 본다.
  let escaped = 0;
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    if (!(await insideConflict())) escaped += 1;
  }
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Shift+Tab');
    if (!(await insideConflict())) escaped += 1;
  }
  expect(escaped).toBe(0);

  // Escape는 최상단(충돌)만 닫고 아래 편집 다이얼로그는 남는다.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('conflict-dialog')).toHaveCount(0);
  await expect(page.getByTestId('trip-edit-dialog')).toBeVisible();
});

test('저장 중에는 실수 닫기만 잠기고, 명시적 닫기는 요청을 취소한다', async ({ page }) => {
  // busy 동안 Escape·backdrop은 잠긴다(실수 이탈 방지). 명시적 닫기(×)는 **in-flight 요청을
  // 취소하며** 열려 있다 — 취소 없이 닫으면 늦은 응답이 닫은 다이얼로그를 되살리거나 비멱등
  // 요청이 중복된다(T-315 2차 리뷰). 취소와 함께 주는 탈출구가 T-316 요청 수명 계약 ⑤다.
  await commonRoutes(page);
  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (request.method() === 'PATCH') {
      // 응답을 주지 않는다 — 정지한 네트워크.
      return;
    }
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: tripView('원래 제목', 1, null, 1) }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await (await openTripMenu(page)).getByTestId('trip-edit').click(); // ⋯ 여행 메뉴 → 여행 편집
  await page.getByLabel('제목').fill('내 제목');
  await page.getByTestId('trip-edit-save').click();

  // 실수 경로는 잠긴다.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('trip-edit-dialog')).toBeVisible();
  await page.getByTestId('trip-edit-dialog-backdrop').click({ position: { x: 5, y: 5 } });
  await expect(page.getByTestId('trip-edit-dialog')).toBeVisible();

  // 저장 버튼이 disabled 되어도 포커스는 다이얼로그 안에 남아야 한다(격납 가드).
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const panel = document.querySelector('[data-testid="trip-edit-dialog"]');
        return Boolean(panel && document.activeElement && panel.contains(document.activeElement));
      }),
    )
    .toBe(true);

  // 명시적 닫기는 살아 있고, 누르면 진행 중 요청을 취소하며 닫힌다.
  const close = page.getByTestId('trip-edit-dialog-close');
  await expect(close).toBeEnabled();
  await expect(close).toHaveAttribute('aria-label', '취소하고 닫기');
  await close.click();
  await expect(page.getByTestId('trip-edit-dialog')).toHaveCount(0);
});

test('POI 409 충돌에서 내 메모를 최신 version으로 다시 저장한다', async ({ page }) => {
  let patchCount = 0;
  let serverChanged = false;
  let clientWon = false;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/pois\/[0-9a-f-]{36}$/, async (route, request) => {
    if (request.method() !== 'PATCH') return route.fallback();
    patchCount += 1;
    if (patchCount === 1) {
      expect(request.headers()['if-match']).toBe('1');
      serverChanged = true;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify(conflictBody()),
      });
      return;
    }
    expect(request.headers()['if-match']).toBe('2');
    expect(await request.postDataJSON()).toMatchObject({ user_note: '내 메모' });
    clientWon = true;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: { ...poiResponse('내 메모', 3), attachment_id: poiId, trip_id: tripId, day_index: 1 },
      }),
    });
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: clientWon
          ? tripView('POI 충돌 여행', 1, '내 메모', 3)
          : serverChanged
            ? tripView('POI 충돌 여행', 1, '서버 메모', 2)
            : tripView('POI 충돌 여행', 1, null, 1),
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await page.getByRole('button', { name: '마커 편집' }).click();
  const editor = page.getByTestId('poi-editor');
  await editor.getByLabel('메모').fill('내 메모');
  await editor.getByRole('button', { name: '저장' }).click();

  const dialog = page.getByTestId('conflict-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('서버 메모');
  await expect(dialog).toContainText('내 메모');

  await page.getByTestId('conflict-use-mine').click();

  await expect(page.getByTestId('trip-poi-list')).toContainText('내 메모');
  expect(patchCount).toBe(2);
});
