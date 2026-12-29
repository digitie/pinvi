import { expectDialogBodyFits } from './dialog-body-geometry';
import { expect, test, type Page } from './fixtures';
import { adminPath, mockAdminSession } from './admin-session';
import type {
  AdminOperationImpact,
  AdminOperationResult,
  AdminPoiDetail,
  AdminPoiSummary,
  AdminTripSummary,
} from '@pinvi/schemas';
import { expectControlsInside, expectNotCovered } from './controls-inside';

const adminUser = {
  user_id: '77777777-7777-4777-8777-777777777777',
  email: 'admin@example.com',
  nickname: '관리자',
  avatar_url: null,
  status: 'active',
  roles: ['user', 'admin'],
  email_verified_at: '2026-06-01T09:00:00+09:00',
  has_password: true,
  oauth_identities: [],
};

const poiId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const createdPoiId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const tripId = '88888888-8888-4888-8888-888888888888';
const ownerUserId = '99999999-9999-4999-8999-999999999999';
const addedByUserId = '66666666-6666-4666-8666-666666666666';

const poiSummary: AdminPoiSummary = {
  attachment_id: poiId,
  trip_id: tripId,
  trip_title: '부산 가족 여행',
  owner_user_id: ownerUserId,
  owner_email_masked: 'o***@example.com',
  day_index: 1,
  sort_order: 'a0',
  feature_id: 'place-haeundae',
  feature_label: '해운대 해수욕장',
  feature_link_broken_at: null,
  version: 1,
  created_at: '2026-06-06T10:00:00+09:00',
  updated_at: '2026-06-06T11:00:00+09:00',
};

const tripSummary: AdminTripSummary = {
  trip_id: tripId,
  owner_user_id: ownerUserId,
  owner_email_masked: 'o***@example.com',
  title: '부산 가족 여행',
  region_hint: '부산',
  primary_region_code: '26',
  primary_region_source: 'manual',
  start_date: '2026-07-01',
  end_date: '2026-07-03',
  visibility: 'private',
  status: 'planned',
  version: 1,
  day_count: 2,
  poi_count: 1,
  companion_count: 0,
  share_link_count: 0,
  created_at: '2026-06-06T10:00:00+09:00',
  updated_at: '2026-06-06T11:00:00+09:00',
};

test.beforeEach(async ({ page }) => {
  await mockAdminSession(page, adminUser);
});

test('Admin POI 목록이 검색어와 연결 필터를 API에 전달한다', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await page.route(
    (url) => adminPath(url) === '/admin/pois',
    async (route) => {
      requests.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [poiSummary],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );

  await page.goto('/admin/pois');
  await expect(page.getByRole('heading', { name: 'POI' })).toBeVisible();
  await expect(page.getByText('해운대 해수욕장')).toBeVisible();

  await page.getByTestId('admin-pois-search').fill('haeundae');
  await page.getByTestId('admin-pois-search-submit').click();
  await expect.poll(() => requests.some((url) => url.includes('q=haeundae'))).toBe(true);

  await page.getByTestId('admin-pois-broken-filter').selectOption('false');
  await expect
    .poll(() =>
      requests.some((url) => url.includes('q=haeundae') && url.includes('has_broken_link=false')),
    )
    .toBe(true);

  await page.getByTestId('admin-pois-broken-filter').selectOption('true');
  await expect
    .poll(() =>
      requests.some((url) => url.includes('q=haeundae') && url.includes('has_broken_link=true')),
    )
    .toBe(true);

  expect(requests.some((url) => url.includes('/features/'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('Admin POI 목록에서 POI를 직접 생성한다', async ({ page }) => {
  let createBody: Record<string, unknown> | null = null;
  const createdPoi: AdminPoiDetail = {
    attachment_id: createdPoiId,
    trip_id: tripId,
    trip_title: '부산 가족 여행',
    owner_user_id: ownerUserId,
    owner_email_masked: 'o***@example.com',
    day_index: 2,
    sort_order: 'a0',
    feature_id: 'place-gangneung',
    feature_label: '강릉 커피거리',
    feature_link_broken_at: null,
    version: 1,
    created_at: '2026-06-06T12:00:00+09:00',
    updated_at: '2026-06-06T12:00:00+09:00',
    added_by_user_id: adminUser.user_id,
    added_by_email_masked: 'a***@example.com',
    feature_snapshot: {
      name: '강릉 커피거리',
      coord: { lon: 128.95, lat: 37.77 },
      address_label: '강원 강릉시',
    },
    custom_marker_color: 'P-08',
    custom_marker_icon: 'coffee',
    planned_arrival_at: '2026-07-02T10:00:00+09:00',
    planned_departure_at: '2026-07-02T11:00:00+09:00',
    user_note: '운영자 대행 등록',
    budget_amount: '15000.00',
    actual_amount: null,
    currency: 'KRW',
    user_url: 'https://example.com/gangneung',
    recent_audit: [
      {
        log_id: 40,
        actor_user_id: adminUser.user_id,
        action: 'poi.create',
        resource_type: 'poi',
        resource_id: createdPoiId,
        access_reason: '고객센터 요청 대행',
        target_pii_fields: null,
        prev_hash: '0'.repeat(64),
        content_hash: '2'.repeat(64),
        occurred_at: '2026-06-06T12:00:00+09:00',
      },
    ],
  };

  await page.route(
    (url) => adminPath(url) === '/admin/trips',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [tripSummary],
            total: 1,
            page: 1,
            limit: 8,
          },
        }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === '/admin/pois',
    async (route) => {
      if (route.request().method() === 'POST') {
        createBody = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: createdPoi }),
        });
        return;
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [],
            total: 0,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === `/admin/pois/${createdPoiId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: createdPoi }),
      });
    },
  );

  await page.goto('/admin/pois');
  await page.getByTestId('admin-poi-create-open').click();
  await expect(page.getByTestId('admin-poi-create-dialog')).toBeVisible();

  await page.getByTestId('admin-poi-trip-search').fill('부산');
  await page.getByTestId('admin-poi-trip-search-submit').click();
  await page.getByTestId(`admin-poi-trip-result-${tripId}`).click();
  await expect(page.getByTestId('admin-poi-trip-selected')).toContainText(tripId);

  await page.getByTestId('admin-poi-create-day').fill('2');
  await page.getByTestId('admin-poi-create-sort').fill('a0');
  await page.getByTestId('admin-poi-create-feature-id').fill('place-gangneung');
  await page.getByTestId('admin-poi-create-name').fill('강릉 커피거리');
  await page.getByTestId('admin-poi-create-lon').fill('128.95');
  await page.getByTestId('admin-poi-create-lat').fill('37.77');
  await page.getByTestId('admin-poi-create-address').fill('강원 강릉시');
  await page.getByTestId('admin-poi-create-marker-color').fill('P-08');
  await page.getByTestId('admin-poi-create-marker-icon').fill('coffee');
  await page.getByTestId('admin-poi-create-arrival').fill('2026-07-02T10:00');
  await page.getByTestId('admin-poi-create-departure').fill('2026-07-02T11:00');
  await page.getByTestId('admin-poi-create-budget').fill('15000');
  await page.getByTestId('admin-poi-create-url').fill('https://example.com/gangneung');
  await page.getByTestId('admin-poi-create-note').fill('운영자 대행 등록');
  await page.getByTestId('admin-poi-create-reason').fill('고객센터 요청 대행');
  await page.getByTestId('admin-poi-create-submit').click();

  await expect(page).toHaveURL(new RegExp(`/admin/pois/${createdPoiId}$`));
  expect(createBody).not.toBeNull();
  const submittedBody = createBody as unknown as Record<string, unknown>;
  expect(submittedBody).toMatchObject({
    trip_id: tripId,
    day_index: 2,
    sort_order: 'a0',
    feature_id: 'place-gangneung',
    custom_marker_color: 'P-08',
    custom_marker_icon: 'coffee',
    planned_arrival_at: '2026-07-02T10:00:00+09:00',
    planned_departure_at: '2026-07-02T11:00:00+09:00',
    user_note: '운영자 대행 등록',
    budget_amount: 15000,
    currency: 'KRW',
    user_url: 'https://example.com/gangneung',
    access_reason: '고객센터 요청 대행',
  });
  expect(submittedBody.feature_snapshot).toMatchObject({
    name: '강릉 커피거리',
    coord: { lon: 128.95, lat: 37.77 },
    address_label: '강원 강릉시',
  });
});

test('Admin POI 상세가 연결 상태 변경 audit을 표시한다', async ({ page }) => {
  const requests: string[] = [];
  let patchReason: string | null = null;
  let currentPoi: AdminPoiDetail = {
    ...poiSummary,
    added_by_user_id: addedByUserId,
    added_by_email_masked: 'p***@example.com',
    feature_snapshot: {
      name: '해운대 해수욕장',
      category: 'beach',
    },
    custom_marker_color: '#3366ff',
    custom_marker_icon: 'beach',
    planned_arrival_at: '2026-07-01T11:00:00+09:00',
    planned_departure_at: '2026-07-01T13:00:00+09:00',
    user_note: '점심 전에 도착',
    budget_amount: '12000.00',
    actual_amount: '10000.00',
    currency: 'KRW',
    user_url: 'https://example.com/haeundae',
    recent_audit: [],
  };

  page.on('request', (request) => requests.push(request.url()));

  await page.route(
    (url) => adminPath(url) === `/admin/pois/${poiId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: currentPoi }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === `/admin/pois/${poiId}/link-status`,
    async (route) => {
      const body = route.request().postDataJSON() as {
        broken: boolean;
        access_reason: string;
      };
      patchReason = body.access_reason;
      currentPoi = {
        ...currentPoi,
        feature_link_broken_at: body.broken ? '2026-06-06T12:00:00+09:00' : null,
        version: 2,
        recent_audit: [
          {
            log_id: 30,
            actor_user_id: adminUser.user_id,
            action: 'poi.update_link_status',
            resource_type: 'poi',
            resource_id: poiId,
            access_reason: body.access_reason,
            target_pii_fields: null,
            prev_hash: '0'.repeat(64),
            content_hash: '1'.repeat(64),
            occurred_at: '2026-06-06T12:00:00+09:00',
          },
        ],
      };
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: currentPoi }),
      });
    },
  );

  await page.goto(`/admin/pois/${poiId}`);

  await expect(page.getByRole('heading', { name: '해운대 해수욕장' })).toBeVisible();
  await expect(page.getByTestId('admin-poi-info')).toContainText('p***@example.com');
  await expect(page.getByTestId('admin-poi-snapshot')).toContainText('beach');

  await page.getByTestId('admin-poi-link-status').selectOption('broken');
  await page.getByTestId('admin-poi-link-status-save').click();
  await page.getByTestId('admin-poi-action-reason').fill('feature_id 점검 결과 끊김');
  await page.getByTestId('admin-poi-action-confirm').click();

  await expect(page.getByTestId('admin-poi-audit-list')).toContainText('poi.update_link_status');
  expect(patchReason).toBe('feature_id 점검 결과 끊김');
  expect(requests.some((url) => url.includes('/features/'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('Admin POI 상세에서 POI 이동 운영 작업을 실행한다', async ({ page }) => {
  let moveBody: Record<string, unknown> | null = null;
  let currentPoi: AdminPoiDetail = {
    ...poiSummary,
    added_by_user_id: addedByUserId,
    added_by_email_masked: 'p***@example.com',
    feature_snapshot: {
      name: '해운대 해수욕장',
      category: 'beach',
    },
    custom_marker_color: 'P-08',
    custom_marker_icon: 'beach',
    planned_arrival_at: '2026-07-01T11:00:00+09:00',
    planned_departure_at: '2026-07-01T13:00:00+09:00',
    user_note: '점심 전에 도착',
    budget_amount: '12000.00',
    actual_amount: '10000.00',
    currency: 'KRW',
    user_url: 'https://example.com/haeundae',
    recent_audit: [],
  };
  const impact: AdminOperationImpact = {
    target_type: 'poi',
    target_id: poiId,
    trip_id: tripId,
    day_index: 1,
    counts: { attachments: 1, comments: 1 },
    policy_options: {
      attachment_policy: [
        { value: 'move', label: '대상 날짜로 이동', allowed: true, reason: null },
        { value: 'delete', label: '함께 삭제', allowed: true, reason: null },
        {
          value: 'orphan',
          label: '연결 없이 남기기',
          allowed: false,
          reason: '파일과 댓글은 장소에 속해야 합니다.',
        },
      ],
    },
    warnings: [],
  };
  const result: AdminOperationResult = {
    target_type: 'poi',
    action: 'move',
    source_trip_id: tripId,
    target_trip_id: tripId,
    target_id: poiId,
    day_index: 2,
    affected: { pois: 1, attachments: 1, comments: 1 },
  };

  await page.route(
    (url) => adminPath(url) === `/admin/pois/${poiId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: currentPoi }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === '/admin/trips',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: { items: [tripSummary], total: 1, page: 1, limit: 8 },
        }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === `/admin/pois/${poiId}/operation-impact`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: impact }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === `/admin/pois/${poiId}/move`,
    async (route) => {
      if (moveBody === null) {
        moveBody = {};
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'CONFLICT', message: '시험 실패', request_id: 'req-move' },
          }),
        });
        return;
      }
      moveBody = route.request().postDataJSON() as Record<string, unknown>;
      currentPoi = {
        ...currentPoi,
        day_index: 2,
        recent_audit: [
          {
            log_id: 60,
            actor_user_id: adminUser.user_id,
            action: 'poi.move',
            resource_type: 'poi',
            resource_id: poiId,
            access_reason: 'POI 일정 조정',
            target_pii_fields: null,
            prev_hash: '0'.repeat(64),
            content_hash: '4'.repeat(64),
            occurred_at: '2026-06-06T13:00:00+09:00',
          },
        ],
      };
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: result }),
      });
    },
  );

  await page.goto(`/admin/pois/${poiId}`);
  await page.getByTestId('admin-poi-move-open').click();
  await expect(page.getByTestId('admin-poi-operation-dialog')).toBeVisible();
  await expect(page.getByTestId('admin-operation-impact')).toContainText(
    '파일과 댓글은 장소에 속해야 합니다.',
  );
  await expect(page.getByTestId('admin-operation-impact')).not.toContainText(/[a-z]{3,}/);
  // 닫기는 제목 오른쪽에 있다.
  const operationDialog = page.getByTestId('admin-poi-operation-dialog');
  const title = await operationDialog.locator('[data-slot="dialog-title"]').boundingBox();
  const close = await operationDialog.getByRole('button', { name: '닫기' }).boundingBox();
  expect(close!.x).toBeGreaterThan(title!.x + title!.width);
  expect(close!.y).toBeLessThan(title!.y + title!.height);
  // 좁은 화면에서도 입력 칸이 창 밖으로 잘리지 않는다.
  await expectControlsInside(page, operationDialog);
  // 내용이 길어도 실행 단추는 스크롤하지 않고 온전히 보인다.
  await page.setViewportSize({ width: 1440, height: 640 });
  const confirm = operationDialog.locator('[data-slot="dialog-footer"] button').last();
  await expect
    .poll(() => operationDialog.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      operationDialog.evaluate((el) => {
        const footer = el.querySelector('[data-slot="dialog-footer"]')!;
        return Math.abs(el.getBoundingClientRect().bottom - footer.getBoundingClientRect().bottom);
      }),
    )
    .toBeLessThanOrEqual(1.5);

  await page.getByTestId('admin-poi-operation-target-search').fill('부산');
  await page.getByTestId('admin-poi-operation-target-trip').selectOption(tripId);
  await page.getByTestId('admin-poi-operation-target-day').fill('2');
  await page.getByTestId('admin-poi-operation-policy').selectOption('move');
  await page.getByTestId('admin-poi-operation-reason').fill('POI 일정 조정');
  await page.getByTestId('admin-poi-operation-confirm').click();
  // 실패도 내용을 내리지 않고 단추 바로 위에서 보인다.
  await expect(page.getByTestId('admin-poi-operation-error')).toContainText('req-move');
  await expectNotCovered(page.getByTestId('admin-poi-operation-error'));
  await page.getByTestId('admin-poi-operation-confirm').click();

  await expect(page.getByTestId('admin-poi-operation-result')).toContainText('이동 완료');
  await expectNotCovered(page.getByTestId('admin-poi-operation-result'));
  await expect(page.getByTestId('admin-poi-audit-list')).toContainText('poi.move');
  expect(moveBody).toMatchObject({
    target_trip_id: tripId,
    target_day_index: 2,
    attachment_policy: 'move',
    comment_policy: 'move',
    access_reason: 'POI 일정 조정',
  });
});

// 공통 ui 0.2.6 DialogTitle: 닫기 버튼을 그릴 때만 `pr-7`을 비우고, 제목은 항상 `wrap-anywhere`로
// 줄바꿈한다. PinVi 관리자 Dialog는 공통 닫기 버튼을 끄고(showCloseButton=false) 자기 "닫기" 버튼을
// 머리글에 둔다. 그래서 제목 오른쪽 여백은 0이고, 띄어쓰기 없는 긴 제목도 가로로 넘치지 않고
// 자기 칸 안에서 줄바꿈해 닫기 버튼과 겹치지 않아야 한다(Tailwind가 공통 dist의
// `wrap-anywhere`를 실제로 생성하는지도 함께 확인된다).
for (const viewport of [
  { name: 'pc', width: 1280, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test(`Admin POI 생성 Dialog 긴 제목은 닫기 버튼과 겹치지 않게 줄바꿈한다(${viewport.name} ${viewport.width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.route(
      (url) => adminPath(url) === '/admin/pois',
      async (route) => {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 50 } }),
        });
      },
    );

    await page.goto('/admin/pois');
    await page.getByTestId('admin-poi-create-open').click();
    const dialog = page.getByTestId('admin-poi-create-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-slot="dialog-close"]')).toHaveCount(0);

    const title = dialog.locator('[data-slot="dialog-title"]');
    await expect(title).toHaveText('POI 생성');
    const close = dialog.getByRole('button', { name: '닫기', exact: true });
    await expect(close).toBeVisible();

    const measure = await title.evaluate((el) => {
      const s = getComputedStyle(el);
      return { wrap: s.overflowWrap, paddingRight: s.paddingRight };
    });
    expect(measure).toEqual({ wrap: 'anywhere', paddingRight: '0px' });

    // 긴 제목이 Dialog의 가로 스크롤 폭을 늘리지 않아야 한다. 본문 가로 넘침은 아래 "본문은 가로로
    // 넘치지 않는다" 시험이 고쳤으므로 주입 전후가 같고 절대로도 넘치지 않는다.
    const scrollBefore = await dialog.evaluate((el) => el.scrollWidth);
    await title.evaluate((el) => {
      el.textContent = 'POI생성'.repeat(40);
    });
    const geometry = await page.evaluate(() => {
      const dialogEl = document.querySelector('[data-testid="admin-poi-create-dialog"]');
      const titleEl = dialogEl?.querySelector('[data-slot="dialog-title"]');
      const closeEl = [...(dialogEl?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent?.trim() === '닫기',
      );
      if (!(titleEl instanceof HTMLElement) || !closeEl || !dialogEl) return null;
      const t = titleEl.getBoundingClientRect();
      const c = closeEl.getBoundingClientRect();
      return {
        titleOverflow: titleEl.scrollWidth - titleEl.clientWidth,
        dialogScrollWidth: dialogEl.scrollWidth,
        dialogClientWidth: dialogEl.clientWidth,
        overlapsClose: !(
          t.right <= c.left ||
          c.right <= t.left ||
          t.bottom <= c.top ||
          c.bottom <= t.top
        ),
        heightPerFont: t.height / parseFloat(getComputedStyle(titleEl).fontSize),
      };
    });
    expect(geometry).not.toBeNull();
    expect(geometry!.titleOverflow).toBeLessThanOrEqual(0);
    expect(geometry!.overlapsClose).toBe(false);
    expect(geometry!.dialogScrollWidth).toBe(scrollBefore);
    expect(geometry!.dialogScrollWidth).toBeLessThanOrEqual(geometry!.dialogClientWidth);
    // 한 줄이면 높이가 글자 크기 정도(leading-none)다 — 여러 줄로 접혔는지 본다.
    expect(geometry!.heightPerFont).toBeGreaterThan(1.8);
  });
}

// POI 생성 Dialog 본문은 좁은 화면에서 가로로 넘치지 않는다. 본문 grid가 암시적 auto 칸이고 입력이
// 고유 폭(datetime-local 등)을 가져 390에서 칸이 313px로 커졌고(본문 안쪽 294px), 공통 Dialog의 auto
// 칸이 그 폭을 모달 전체로 넘겼다(Dialog scrollWidth 377 > 358). 본문 grid를 minmax(0,1fr) 칸으로,
// 입력을 w-full·min-w-0으로 두고, 여행계획 검색 칸은 16rem 기준으로 접힌다. 검색 결과(띄어쓰기 없는 긴
// 제목·긴 마스킹 이메일)와 선택 줄의 trip_id도 자기 상자 안에서 줄바꿈한다.
const longTrip: AdminTripSummary = {
  ...tripSummary,
  trip_id: '12121212-1212-4212-8212-121212121212',
  title: '띄어쓰기없이아주길게이어지는여행계획제목'.repeat(2),
  owner_email_masked: 'very-long-owner-mailbox-name***@example-company-domain.co.kr',
};
for (const viewport of [
  { name: 'mobile-320', width: 320, height: 640 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'pc-1280', width: 1280, height: 900 },
]) {
  test(`Admin POI 생성 Dialog 본문은 가로로 넘치지 않는다(${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.route(
      (url) => adminPath(url) === '/admin/trips',
      async (route) => {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            data: { items: [tripSummary, longTrip], total: 2, page: 1, limit: 8 },
          }),
        });
      },
    );
    await page.route(
      (url) => adminPath(url) === '/admin/pois',
      async (route) => {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 50 } }),
        });
      },
    );

    await page.goto('/admin/pois');
    await page.getByTestId('admin-poi-create-open').click();
    const dialog = page.getByTestId('admin-poi-create-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('admin-poi-trip-search').fill('부산');
    await page.getByTestId('admin-poi-trip-search-submit').click();
    await page.getByTestId(`admin-poi-trip-result-${longTrip.trip_id}`).click();
    await expect(page.getByTestId('admin-poi-trip-selected')).toContainText(longTrip.trip_id);

    const rows = await expectDialogBodyFits(dialog, 'admin-poi-create-body', [
      'admin-poi-trip-search',
      'admin-poi-trip-results',
      `admin-poi-trip-result-${tripId}`,
      `admin-poi-trip-result-${longTrip.trip_id}`,
      'admin-poi-trip-selected',
      'admin-poi-create-arrival',
      'admin-poi-create-submit',
    ]);
    // md 이상은 검색 칸·버튼 한 줄과 필드 두 열, 미만은 버튼이 다음 줄·필드 한 열이다(이전과 같은 배치).
    expect(rows).toEqual({
      searchSameRow: viewport.width >= 768,
      fieldsSameRow: viewport.width >= 768,
    });
  });
}

test('장소 구분·보강·신뢰도 필터와 선택한 POI의 검토 경로를 유지한다', async ({ page }) => {
  const requests: URL[] = [];
  await page.route(
    (url) => adminPath(url) === '/admin/pois',
    async (route) => {
      requests.push(new URL(route.request().url()));
      await route.fulfill({
        json: {
          data: {
            items: [
              {
                ...poiSummary,
                research: {
                  kind: 'map',
                  status: 'ready',
                  confidence: 2,
                  category: '해안·섬',
                  proposed: '관광',
                  reason: '주소가 일치하지 않습니다.',
                  checked_at: '2026-12-29',
                  sources: [{ title: '관광 안내', url: 'https://example.org/place' }],
                  source_count: 1,
                  has_record: true,
                },
              },
            ],
            total: 1,
            page: 1,
            limit: 50,
            can_manage_questions: true,
          },
        },
      });
    },
  );
  await page.goto('/admin/pois');
  await page.locator('#placeKind').selectOption('map');
  await page.locator('#aiStatus').selectOption('ready');
  await page.locator('#confidence').selectOption('2');
  await expect
    .poll(() =>
      requests.some(
        ({ searchParams: s }) =>
          s.get('confidence') === '2' &&
          s.get('place_kind') === 'map' &&
          s.get('ai_status') === 'ready',
      ),
    )
    .toBe(true);
  await page.getByText('해운대 해수욕장', { exact: true }).first().click();
  const panel = page.getByRole('complementary', { name: 'POI 요약' });
  await expect(panel).toContainText('주소가 일치하지 않습니다.');
  await expect(panel.getByText('보강 결과 보기')).toHaveAttribute(
    'href',
    '/admin/ai-places?poi=' + poiId,
  );
  await panel.getByText('출처 1건').click();
  await expect(panel.getByRole('link', { name: '관광 안내' })).toBeVisible();
  await expect(panel.getByText('관광 안내')).toHaveAttribute('href', 'https://example.org/place');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByLabel('요약 닫기').click();
  await expect(panel).toHaveCount(0);
});

const mapResearch = {
  kind: 'map',
  status: 'ready',
  confidence: 4,
  category: '해안·섬',
  proposed: null,
  reason: null,
  checked_at: '2026-12-29',
  sources: [],
  source_count: 0,
  address: '부산 예시로 3',
  has_record: true,
} satisfies NonNullable<AdminPoiSummary['research']>;

async function openSummary(page: Page, poi: AdminPoiSummary) {
  await page.route(
    (url) => adminPath(url) === '/admin/pois',
    (route) =>
      route.fulfill({
        json: {
          data: { items: [poi], total: 1, page: 1, limit: 50, can_manage_questions: false },
        },
      }),
  );
  await page.goto('/admin/pois');
  await page
    .getByTestId('admin-pois-row-' + poiId)
    .getByRole('button', { name: /해운대 해수욕장/ })
    .click();
  const panel = page.getByRole('complementary', { name: 'POI 요약' });
  await expect(panel).toBeVisible();
  return panel;
}

test('개인 핀은 자동 제외와 동의를 안내하고 보강 기록 없이 검토 화면을 열지 않는다', async ({
  page,
}) => {
  const panel = await openSummary(page, {
    ...poiSummary,
    feature_id: null,
    research: {
      ...mapResearch,
      kind: 'private',
      status: 'excluded',
      has_record: false,
      confidence: null,
      category: null,
      checked_at: null,
    },
  });
  await expect(panel.getByText('자동 제외')).toBeVisible();
  await expect(panel.getByText(/작성자가 직접 동의/)).toBeVisible();
  await expect(panel.getByRole('link', { name: '보강 결과 보기' })).toHaveCount(0);
  await expect(panel.getByRole('link', { name: '연결 확인' })).toHaveAttribute(
    'href',
    '/admin/pois/' + poiId,
  );
  await expect(page.getByRole('button', { name: '분류별 질문 관리' })).toHaveCount(0);
});

test('요약에서 출처를 펼치면 유효한 HTTPS 링크만 새 창에서 열 수 있다', async ({ page }) => {
  const sources = [
    { title: '공식 안내', url: 'https://example.org/info' },
    { title: '일반 연결', url: 'http://example.org/old' },
    { title: '계정 포함', url: 'https://guest@example.org/private' },
    { title: '잘못된 주소', url: '잘못된 주소' },
  ];
  const panel = await openSummary(page, {
    ...poiSummary,
    research: { ...mapResearch, sources, source_count: sources.length },
  });
  await panel.getByText('출처 4건').click();
  const links = panel.locator('details').getByRole('link');
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAccessibleName('공식 안내');
  await expect(links).toHaveAttribute('target', '_blank');
  await expect(links).toHaveAttribute('rel', 'noopener noreferrer');
});

test('연결 끊김 POI에서 전체 열로 전환하면 요약을 닫고 상세와 여행 링크를 제공한다', async ({
  page,
}) => {
  const panel = await openSummary(page, {
    ...poiSummary,
    feature_link_broken_at: '2026-12-28T01:00:00Z',
    research: mapResearch,
  });
  await expect(panel.getByText('끊김')).toBeVisible();
  await page.getByRole('button', { name: '전체 열 보기' }).click();
  await expect(panel).toHaveCount(0);
  const row = page.getByTestId('admin-pois-row-' + poiId);
  await expect(row.getByRole('link', { name: poiSummary.feature_label! })).toHaveAttribute(
    'href',
    '/admin/pois/' + poiId,
  );
  await expect(row.getByRole('link', { name: poiSummary.trip_title })).toHaveAttribute(
    'href',
    '/admin/trips/' + tripId,
  );
  await expect(row).toContainText('끊김');
  await page.getByRole('button', { name: '요약 보기' }).click();
  await expect(row.getByRole('button', { name: /해운대 해수욕장/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('POI에서 연 보강 결과는 해당 첨부로 한정하고 전체 보기에서 제한을 해제한다', async ({
  page,
}) => {
  const panel = await openSummary(page, { ...poiSummary, research: mapResearch });
  await page.route(
    (url) => adminPath(url) === '/admin/ai-places',
    (route) => {
      const id = new URL(route.request().url()).searchParams.get('poi_id');
      const item = {
        feature_id: poiSummary.feature_id,
        name: poiSummary.feature_label,
        address: mapResearch.address,
        revision: 2,
        status: 'ready',
        hidden: false,
        history: [],
        data: { confidence: 4 },
        candidate: null,
        updated_at: poiSummary.updated_at,
        next_auto_at: null,
        error: null,
        allowed_actions: ['hide'],
      };
      const items =
        id === poiId ? [item] : [{ ...item, name: '바다공원', feature_id: 'park' }, item];
      return route.fulfill({ json: { data: { items, total: items.length } } });
    },
  );
  await panel.getByRole('link', { name: '보강 결과 보기' }).click();
  await expect(page.getByRole('heading', { name: '해운대 해수욕장' })).toBeVisible();
  await expect(page.getByText('총 1곳')).toBeVisible();
  await page.getByRole('button', { name: /선택한 POI만 표시 중/ }).click();
  await expect(page.getByRole('heading', { name: '바다공원' })).toBeVisible();
  await expect(page.getByText('총 2곳')).toBeVisible();
  await expect(page.getByRole('button', { name: /선택한 POI만 표시 중/ })).toHaveCount(0);
});

test('POI 생성에서 좌표 한쪽 누락과 숫자 오류를 서버 전송 전에 차단한다', async ({ page }) => {
  let writes = 0;
  await page.route(
    (url) => adminPath(url) === '/admin/pois',
    (route) => {
      if (route.request().method() === 'POST') writes++;
      return route.fulfill({ json: { data: { items: [], total: 0, page: 1, limit: 50 } } });
    },
  );
  await page.route(
    (url) => adminPath(url) === '/admin/trips',
    (route) =>
      route.fulfill({ json: { data: { items: [tripSummary], total: 1, page: 1, limit: 8 } } }),
  );
  await page.goto('/admin/pois');
  await page.getByTestId('admin-poi-create-open').click();
  await page.getByTestId('admin-poi-trip-search').fill('부산');
  await page.getByTestId('admin-poi-trip-search-submit').click();
  await page.getByTestId('admin-poi-trip-result-' + tripId).click();
  await page.getByTestId('admin-poi-create-name').fill('해변 입구');
  await page.getByTestId('admin-poi-create-reason').fill('동선 확인');
  await page.getByTestId('admin-poi-create-lon').fill('129.1');
  const submit = page.getByTestId('admin-poi-create-submit');
  const error = page.getByTestId('admin-poi-create-error');
  await submit.click();
  await expect(error).toHaveText('좌표는 lon과 lat을 함께 입력하세요.');
  await page.getByTestId('admin-poi-create-lat').fill('북위');
  await submit.click();
  await expect(error).toHaveText('좌표는 숫자로 입력하세요.');
  await expect(page.getByTestId('admin-poi-trip-selected')).toContainText(tripId);
  expect(writes).toBe(0);
});
