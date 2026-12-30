import { mockTripDetailUser } from './tripUser';
import { expect, test } from './fixtures';
import { mockVisitCards, clickDayDelete, clickDayRename, choosePoiMenu } from './tripUi';

const tripId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const poiId = '44444444-4444-4444-8444-444444444444';
const companionId = '55555555-5555-4555-8555-555555555555';

const isFetch = (resourceType: string) => ['fetch', 'xhr'].includes(resourceType);

function trip() {
  return {
    trip_id: tripId,
    owner_user_id: userId,
    title: '변경 테스트 여행',
    description: null,
    region_hint: null,
    primary_region_code: null,
    primary_region_source: null,
    start_date: null,
    end_date: null,
    visibility: 'private',
    status: 'draft',
    version: 1,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  };
}

function poi() {
  return {
    poi_id: poiId,
    feature_id: 'feat-1',
    sort_order: '0100',
    title: '경복궁',
    feature: { coord: { lon: 126.977, lat: 37.5796 } },
    marker_color: 'P-09',
    marker_icon: 'museum',
    feature_resolution_state: 'found',
    user_note: null,
    planned_arrival_at: null,
    planned_departure_at: null,
    budget_amount: null,
    actual_amount: null,
    currency: 'KRW',
    user_url: null,
    rise_set: null,
    feature_link_broken_at: null,
    version: 1,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  };
}

function poiMutationResponse() {
  const item = poi();
  return {
    attachment_id: item.poi_id,
    trip_id: tripId,
    day_index: 1,
    sort_order: item.sort_order,
    feature_id: item.feature_id,
    feature_link_broken_at: item.feature_link_broken_at,
    feature_snapshot: item.feature,
    custom_marker_color: item.marker_color,
    custom_marker_icon: item.marker_icon,
    planned_arrival_at: item.planned_arrival_at,
    planned_departure_at: item.planned_departure_at,
    user_note: item.user_note,
    budget_amount: item.budget_amount,
    actual_amount: item.actual_amount,
    currency: item.currency,
    user_url: item.user_url,
    rise_set: item.rise_set,
    version: 2,
    created_at: item.created_at,
    updated_at: item.updated_at,
  };
}

function day(pois: ReturnType<typeof poi>[]) {
  return {
    day_index: 1,
    date: null,
    title: '1일차',
    weather_cards: {},
    weather_by_feature_id: {},
    pois,
  };
}

function companion() {
  return {
    companion_id: companionId,
    trip_id: tripId,
    user_id: null,
    invited_email: 'friend@example.com',
    invited_nickname: null,
    role: 'editor',
    invited_at: '2026-06-01T09:00:00+09:00',
    joined_at: null,
    created_at: '2026-06-01T09:00:00+09:00',
    updated_at: '2026-06-01T09:00:00+09:00',
  };
}

async function commonRoutes(page: import('@playwright/test').Page) {
  await mockVisitCards(page);
  await mockTripDetailUser(page, userId);
  await page.route(/.*\/trips\/[0-9a-f-]{36}\/comments(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });
  await page.route(/.*\/trips\/[0-9a-f-]{36}\/attachments$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });
}

test('동반자를 초대하고 대기 중인 메일을 재발급한다', async ({ page }) => {
  let invited = false;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/members$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    invited = true;
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ data: companion() }),
    });
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          trip: trip(),
          days: [day([poi()])],
          companions: invited ? [companion()] : [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await expect(page.getByRole('heading', { name: '변경 테스트 여행' })).toBeVisible();

  await page.getByRole('tab', { name: /동행/ }).click();
  await page.getByLabel('이메일').fill('friend@example.com');
  await page.getByRole('button', { name: '초대' }).click();

  await expect(page.getByTestId('companion-list')).toContainText('friend@example.com');
  let reissued = 0;
  await page.route(`**/trips/${tripId}/members/${companionId}/reissue`, async (route, request) => {
    expect(request.method()).toBe('POST');
    reissued++;
    await route.fulfill({ status: 204 });
  });
  await page.getByRole('button', { name: '초대 메일 재발급' }).click();
  await expect(page.getByText(/초대 메일을 재발급했습니다/)).toBeVisible();
  expect(reissued).toBe(1);
});

test('POI를 삭제하면 장소 목록에서 제거된다', async ({ page }) => {
  let deleted = false;
  let requests = 0;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/pois\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() === 'DELETE') {
      requests += 1;
      await new Promise((resolve) => setTimeout(resolve, 800));
      deleted = true;
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fallback();
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          trip: trip(),
          days: [day(deleted ? [] : [poi()])],
          companions: [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await expect(page.getByTestId('trip-poi-list')).toContainText('경복궁');

  await choosePoiMenu(page, '장소 삭제');
  // 고르기만 해서는 지워지지 않는다. 이름을 보고 확인해야 지운다.
  await expect(page.getByTestId('poi-delete-confirm')).toContainText('경복궁');
  await expect(page.getByTestId('trip-poi-list')).toContainText('경복궁');
  const confirm = page.getByTestId('poi-delete-confirm-confirm');
  await confirm.click();
  // 늦은 응답을 기다리는 동안 다시 눌러도 한 번만 보내고, 초점은 단추에 남는다.
  await expect(confirm).toHaveAttribute('aria-disabled', 'true');
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');

  await expect(page.getByTestId('trip-poi-list')).toHaveCount(0);
  expect(requests).toBe(1);
  await expect(page.getByText('등록된 장소가 없습니다')).toHaveCount(0);
});

test('POI 마커 편집기를 열고 저장하면 닫힌다', async ({ page }) => {
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/pois\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() === 'PATCH') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: poiMutationResponse() }),
      });
      return;
    }
    await route.fallback();
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          trip: trip(),
          days: [day([poi()])],
          companions: [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await choosePoiMenu(page, '장소 편집');

  const editor = page.getByTestId('poi-editor');
  await expect(editor).toBeVisible();

  // FormField/FormTextArea로 label↔input이 연결됐는지(접근성) 확인.
  await expect(editor.getByLabel('메모')).toBeVisible();
  await expect(editor.getByLabel('링크')).toBeVisible();
  // 예산은 링크 아래 접힌 항목이다(기본 접힘) — 펼치면 label이 연결된 입력이 보인다.
  await expect(editor.getByLabel('예산')).toHaveCount(0);
  await editor.getByRole('button', { name: '예산·실제 비용', exact: true }).click();
  await expect(editor.getByLabel('예산')).toBeVisible();

  await editor.getByRole('button', { name: '저장' }).click();
  await expect(editor).toBeHidden();
});

test('POI가 있는 일자 삭제는 확인 후 force로 함께 삭제된다 (F2)', async ({ page }) => {
  let forceDeleted = false;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() === 'DELETE') {
      if (request.url().includes('force=true')) {
        forceDeleted = true;
        await route.fulfill({ status: 204, body: '' });
      } else {
        // POI가 있는 일자는 force 없이는 409 DAY_HAS_POIS. 실제 API의 error envelope 셰입
        // ({error:{code,message,details}})을 그대로 써서 ErrorEnvelopeSchema 파싱 경로를 검증한다.
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'DAY_HAS_POIS', message: 'POI가 있습니다.', details: { poi_count: 1 } },
          }),
        });
      }
      return;
    }
    await route.fallback();
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          trip: trip(),
          days: forceDeleted ? [] : [day([poi()])],
          companions: [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await clickDayDelete(page); // ⋯ day menu → 일자 삭제

  // 확인 다이얼로그가 POI 개수를 경고한다.
  const confirm = page.getByTestId('day-delete-confirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('POI 1곳');

  // 확인하면 force 삭제되어 일자가 사라진다.
  await page.getByTestId('day-delete-confirm-confirm').click();
  await expect(page.getByTestId('trip-day-menu')).toHaveCount(0);
});

test('일자 설정에서 색을 고르면 marker_color가 PATCH된다 (F6)', async ({ page }) => {
  let patchedColor: string | null | undefined;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON() as { marker_color?: string | null };
      patchedColor = body.marker_color;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            trip_id: tripId,
            day_index: 1,
            date: null,
            title: '1일차',
            note: null,
            marker_color: patchedColor ?? null,
            version: 2,
            created_at: '2026-06-01T09:00:00+09:00',
            updated_at: '2026-06-01T09:05:00+09:00',
          },
        }),
      });
      return;
    }
    await route.fallback();
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          trip: trip(),
          days: [day([poi()])],
          companions: [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  const picker = page.getByTestId('trip-day-color-picker');
  const colors = picker.locator('[data-testid^="trip-day-color-P-"]');
  await expect(colors).toHaveCount(16);
  // 생성한 색표의 순서·이름·실제 배경을 살피고, 여러 번 바꿔도 마지막 선택만 저장한다.
  await expect(colors.first()).toHaveAccessibleName('빨강 색');
  await expect(colors.last()).toHaveAccessibleName('청색 색');
  await expect(colors.last()).toHaveCSS('background-color', 'rgb(3, 155, 229)');
  await colors.last().click();
  await expect(colors.last()).toHaveAttribute('aria-pressed', 'true');
  await picker.getByRole('button', { name: '기본 색' }).click();
  await expect(colors.last()).toHaveAttribute('aria-pressed', 'false');
  const green = picker.getByRole('button', { name: '초록 색' });
  await green.click();
  await expect(green).toHaveCSS('background-color', 'rgb(67, 160, 71)');
  await expect(picker.getByRole('button', { pressed: true })).toHaveAccessibleName('초록 색');
  expect(patchedColor).toBeUndefined();
  await page.getByTestId('trip-day-title-dialog').getByRole('button', { name: '저장' }).click();

  await expect.poll(() => patchedColor).toBe('P-05');
});

test('기간 있는 여행 + 날짜 없는 일자에서 색만 저장하면 날짜 강제 없이 PATCH된다 (T-307)', async ({
  page,
}) => {
  // 파생 effective_date(ADR-055)를 쓰는 일자는 명시 날짜가 비어 있어도 색/이름만 저장할 수 있어야 한다.
  // 이전에는 dayDateUpdateValidation이 무조건 실행돼 "여행 기간이 있는 경우 일자 날짜가 필요합니다"로 막혔다.
  let patchedColor: string | null | undefined;
  let patchIncludedDate = false;
  await commonRoutes(page);

  await page.route(/.*\/trips\/[0-9a-f-]{36}\/days\/1(\?.*)?$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON() as { marker_color?: string | null; date?: string | null };
      patchedColor = body.marker_color;
      patchIncludedDate = 'date' in body;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            trip_id: tripId,
            day_index: 1,
            date: null,
            title: '1일차',
            note: null,
            marker_color: patchedColor ?? null,
            version: 2,
            created_at: '2026-06-01T09:00:00+09:00',
            updated_at: '2026-06-01T09:05:00+09:00',
          },
        }),
      });
      return;
    }
    await route.fallback();
  });

  await page.route(/.*\/trips\/[0-9a-f-]{36}$/, async (route, request) => {
    if (!isFetch(request.resourceType())) return route.fallback();
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          // 여행에 기간이 있고, 일자에는 명시 날짜가 없다(파생 date).
          trip: { ...trip(), start_date: '2026-07-01', end_date: '2026-07-03' },
          days: [day([poi()])],
          companions: [],
          share_links: [],
          broken_feature_count: 0,
        },
      }),
    });
  });

  await page.goto(`/trips/${tripId}`);
  await clickDayRename(page); // ⋯ day menu → 일자 편집
  await expect(page.getByTestId('trip-day-color-picker')).toBeVisible();
  await page.getByTestId('trip-day-color-P-05').click();
  await page.getByTestId('trip-day-title-dialog').getByRole('button', { name: '저장' }).click();

  // 색만 PATCH되고(날짜 미포함), "날짜 필요" 오류로 막히지 않는다.
  await expect.poll(() => patchedColor).toBe('P-05');
  expect(patchIncludedDate).toBe(false);
});
