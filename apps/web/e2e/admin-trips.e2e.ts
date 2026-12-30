import { expectDialogBodyFits } from './dialog-body-geometry';
import { expect, test } from './fixtures';
import { expectNoticeClear, cutBasemap, NOTICE_VIEWPORTS } from './basemap-notice';
import { adminPath, mockAdminSession } from './admin-session';
import type {
  AdminOperationImpact,
  AdminOperationResult,
  AdminTripDetail,
  AdminTripSummary,
  AdminUserSummary,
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

const tripId = '88888888-8888-4888-8888-888888888888';
const ownerUserId = '99999999-9999-4999-8999-999999999999';
const companionUserId = '66666666-6666-4666-8666-666666666666';
const poiId = '55555555-5555-4555-8555-555555555555';
const createdTripId = '44444444-4444-4444-8444-444444444444';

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
  poi_count: 3,
  companion_count: 1,
  share_link_count: 1,
  created_at: '2026-06-06T10:00:00+09:00',
  updated_at: '2026-06-06T11:00:00+09:00',
};

const ownerSummary: AdminUserSummary = {
  user_id: ownerUserId,
  email_masked: 'o***@example.com',
  nickname: '소유자',
  status: 'active',
  roles: ['user'],
  email_verified_at: '2026-06-01T09:00:00+09:00',
  created_at: '2026-06-01T09:00:00+09:00',
};

test.beforeEach(async ({ page }) => {
  await mockAdminSession(page, adminUser);
});

test('Admin 여행 목록이 검색어와 필터를 API에 전달한다', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await page.route(
    (url) => adminPath(url) === '/admin/trips',
    async (route) => {
      requests.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [tripSummary],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );

  await page.goto('/admin/trips');
  await expect(page.getByRole('heading', { name: '여행' })).toBeVisible();
  await expect(page.getByText('부산 가족 여행')).toBeVisible();

  await page.getByTestId('admin-trips-search').fill('busan');
  await page.getByTestId('admin-trips-search-submit').click();
  await expect.poll(() => requests.some((url) => url.includes('q=busan'))).toBe(true);

  await page.getByTestId('admin-trips-status-filter').selectOption('planned');
  await page.getByTestId('admin-trips-visibility-filter').selectOption('private');
  await expect
    .poll(() =>
      requests.some(
        (url) =>
          url.includes('q=busan') &&
          url.includes('status_filter=planned') &&
          url.includes('visibility_filter=private'),
      ),
    )
    .toBe(true);

  expect(requests.some((url) => url.includes('/features/'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('Admin 여행 목록에서 여행계획을 직접 생성한다', async ({ page }) => {
  let createBody: Record<string, unknown> | null = null;
  const createdTrip: AdminTripDetail = {
    ...tripSummary,
    trip_id: createdTripId,
    title: '운영자 생성 여행',
    region_hint: '강릉',
    primary_region_code: '42150',
    start_date: '2026-08-01',
    end_date: '2026-08-03',
    visibility: 'unlisted',
    status: 'planned',
    description: '고객 요청 대행 생성',
    companions: [],
    days: [],
    pois: [],
    attachments: [],
    share_links: [],
    recent_audit: [
      {
        log_id: 30,
        actor_user_id: adminUser.user_id,
        action: 'trip.create',
        resource_type: 'trip',
        resource_id: createdTripId,
        access_reason: '고객센터 요청 대행',
        target_pii_fields: null,
        prev_hash: '0'.repeat(64),
        content_hash: '2'.repeat(64),
        occurred_at: '2026-06-06T12:00:00+09:00',
      },
    ],
  };

  await page.route(
    (url) => adminPath(url) === '/admin/users',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [ownerSummary],
            total: 1,
            page: 1,
            limit: 8,
          },
        }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === '/admin/trips',
    async (route) => {
      if (route.request().method() === 'POST') {
        createBody = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ data: createdTrip }),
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
    (url) => adminPath(url) === `/admin/trips/${createdTripId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: createdTrip }),
      });
    },
  );

  await page.goto('/admin/trips');
  await page.getByTestId('admin-trip-create-open').click();
  await expect(page.getByTestId('admin-trip-create-dialog')).toBeVisible();

  await page.getByTestId('admin-trip-owner-search').fill('owner');
  await page.getByTestId('admin-trip-owner-search-submit').click();
  await page.getByTestId(`admin-trip-owner-result-${ownerUserId}`).click();
  await expect(page.getByTestId('admin-trip-owner-selected')).toContainText(ownerUserId);

  await page.getByTestId('admin-trip-create-title').fill('운영자 생성 여행');
  await page.getByTestId('admin-trip-create-region').fill('강릉');
  await page.getByTestId('admin-trip-create-region-code').fill('42150');
  await page.getByTestId('admin-trip-create-visibility').selectOption('unlisted');
  await page.getByTestId('admin-trip-create-status').selectOption('planned');
  await page.getByTestId('admin-trip-create-start').fill('2026-08-01');
  await page.getByTestId('admin-trip-create-end').fill('2026-08-03');
  await page.getByTestId('admin-trip-create-description').fill('고객 요청 대행 생성');
  await page.getByTestId('admin-trip-create-reason').fill('고객센터 요청 대행');
  await page.getByTestId('admin-trip-create-submit').click();

  await expect(page).toHaveURL(new RegExp(`/admin/trips/${createdTripId}$`));
  expect(createBody).toMatchObject({
    owner_user_id: ownerUserId,
    title: '운영자 생성 여행',
    region_hint: '강릉',
    primary_region_code: '42150',
    start_date: '2026-08-01',
    end_date: '2026-08-03',
    visibility: 'unlisted',
    status: 'planned',
    access_reason: '고객센터 요청 대행',
  });
});

const tripDetail: AdminTripDetail = {
  ...tripSummary,
  description: '운영자가 확인할 여행 상세',
  companions: [
    {
      companion_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      user_id: null,
      invited_email_masked: 'f***@example.com',
      invited_nickname: '친구',
      role: 'editor',
      invited_at: '2026-06-06T10:00:00+09:00',
      joined_at: null,
    },
    {
      companion_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      user_id: companionUserId,
      invited_email_masked: 'j***@example.com',
      invited_nickname: '가입 동반자',
      role: 'viewer',
      invited_at: '2026-06-06T09:00:00+09:00',
      joined_at: '2026-06-06T12:00:00+09:00',
    },
  ],
  days: [
    {
      day_index: 1,
      date: '2026-07-01',
      title: '1일차',
      note: null,
      poi_count: 1,
      created_at: '2026-06-06T10:00:00+09:00',
      updated_at: '2026-06-06T11:00:00+09:00',
    },
    {
      day_index: 2,
      date: '2026-07-02',
      title: '2일차',
      note: null,
      poi_count: 0,
      created_at: '2026-06-06T10:00:00+09:00',
      updated_at: '2026-06-06T11:00:00+09:00',
    },
  ],
  pois: [
    {
      attachment_id: poiId,
      day_index: 1,
      day_date: '2026-07-01',
      day_title: '1일차',
      sort_order: 'a0',
      feature_id: 'feature-place-1',
      feature_label: '해운대',
      feature_snapshot: {
        name: '해운대',
        coord: { lon: 129.1604, lat: 35.1587 },
        marker_color: 'P-07',
        marker_icon: 'swimming',
        category: '해수욕장',
        address: { road: '부산 해운대구 해운대해변로' },
      },
      lon: 129.1604,
      lat: 35.1587,
      address_label: '부산 해운대구 해운대해변로',
      added_by_user_id: ownerUserId,
      added_by_email_masked: 'o***@example.com',
      feature_link_broken_at: null,
      custom_marker_color: 'P-08',
      custom_marker_icon: 'marker',
      planned_arrival_at: '2026-07-01T10:00:00+09:00',
      planned_departure_at: '2026-07-01T11:00:00+09:00',
      user_note: '오전 산책',
      budget_amount: '12000.00',
      actual_amount: null,
      currency: 'KRW',
      user_url: 'https://example.com/poi',
      version: 1,
      created_at: '2026-06-06T10:00:00+09:00',
      updated_at: '2026-06-06T11:00:00+09:00',
    },
  ],
  attachments: [],
  share_links: [
    {
      share_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      visibility: 'view_only',
      expires_at: '2026-07-01T10:00:00+09:00',
      revoked_at: null,
      last_used_at: null,
      created_at: '2026-06-06T10:00:00+09:00',
    },
  ],
  recent_audit: [],
};

test('Admin 여행 상세가 상태 변경 audit을 표시한다', async ({ page }) => {
  const requests: string[] = [];
  let patchReason: string | null = null;
  let currentTrip: AdminTripDetail = {
    ...tripDetail,
    attachments: [
      {
        attachment_id: '33333333-3333-4333-8333-333333333333',
        trip_id: tripId,
        trip_day_index: 1,
        trip_poi_id: null,
        curated_plan_id: null,
        curated_poi_id: null,
        notice_plan_id: null,
        notice_poi_id: null,
        source_attachment_id: null,
        bucket: 'pinvi-media',
        storage_key: `user-uploads/trip_day_attachment/${ownerUserId}/ticket.jpg`,
        original_filename: '첫날 입장권.jpg',
        content_type: 'image/jpeg',
        byte_size: 1_572_864,
        public_url: null,
        role: 'image',
        description: null,
        sort_order: 0,
        created_at: '2026-06-06T10:00:00+09:00',
        updated_at: '2026-06-06T10:00:00+09:00',
        target_scope: 'day',
        uploaded_by_user_id: ownerUserId,
      },
    ],
  };

  page.on('request', (request) => requests.push(request.url()));

  await page.route(
    (url) => adminPath(url) === `/admin/trips/${tripId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: currentTrip }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === `/admin/trips/${tripId}/status`,
    async (route) => {
      const body = route.request().postDataJSON() as {
        status: 'archived';
        access_reason: string;
      };
      patchReason = body.access_reason;
      currentTrip = {
        ...currentTrip,
        status: body.status,
        version: 2,
        recent_audit: [
          {
            log_id: 20,
            actor_user_id: adminUser.user_id,
            action: 'trip.update_status',
            resource_type: 'trip',
            resource_id: tripId,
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
        body: JSON.stringify({ data: currentTrip }),
      });
    },
  );

  await page.goto(`/admin/trips/${tripId}`);

  await expect(page.getByRole('heading', { name: '부산 가족 여행' })).toBeVisible();
  await expect(page.getByTestId('admin-nav--admin-trips')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('admin-nav--admin')).not.toHaveAttribute('aria-current', 'page');
  const rail = page.locator('[data-slot="admin-shell-rail"]');
  await expect(rail).not.toHaveAttribute('data-collapsed', 'true');
  await page.locator('[data-slot="admin-shell-collapse"]').click();
  await expect(rail).toHaveAttribute('data-collapsed', 'true');
  await page.locator('[data-slot="admin-shell-collapse"]').click();
  await expect(rail).not.toHaveAttribute('data-collapsed', 'true');
  await expect(page.getByRole('link', { name: 'o***@example.com' })).toHaveAttribute(
    'href',
    `/admin/users/${ownerUserId}`,
  );
  await expect(page.getByTestId('admin-trip-companions')).toContainText('f***@example.com');
  await expect(page.getByTestId('admin-trip-companions')).toContainText('미가입 초대');
  await expect(page.getByRole('link', { name: 'j***@example.com' })).toHaveAttribute(
    'href',
    `/admin/users/${companionUserId}`,
  );
  await expect(page.getByTestId('admin-trip-days')).toContainText('2026. 7. 1.');
  await expect(page.getByTestId('admin-trip-pois')).toContainText('해운대');
  await expect(page.getByTestId('admin-trip-share-links')).toContainText('view_only');

  await page.getByTestId(`admin-trip-poi-row-${poiId}`).click();
  await expect(page.getByTestId('admin-trip-poi-dialog')).toBeVisible();
  await expect(page.getByTestId('admin-trip-poi-dialog')).toContainText(
    '부산 해운대구 해운대해변로',
  );
  await expect(page.getByTestId('admin-trip-poi-map')).toBeVisible();
  await expect(page.getByTestId('admin-trip-poi-map-marker-style')).toHaveAttribute(
    'data-marker-color',
    'P-08',
  );
  await expect(page.getByTestId('admin-trip-poi-map-marker-style')).toHaveAttribute(
    'data-marker-icon',
    'marker',
  );
  await expect(page.getByTestId('admin-trip-poi-map-marker-style')).toHaveAttribute(
    'data-marker-source',
    'custom',
  );
  await expect(page.getByTestId('admin-trip-poi-resolved-marker')).toContainText(
    '표시 P-08 / marker · custom',
  );
  await expect(page.getByTestId('admin-trip-poi-detail-link')).toHaveAttribute(
    'href',
    `/admin/pois/${poiId}`,
  );
  await page.getByRole('button', { name: '닫기' }).click();
  await expect(page.getByTestId('admin-trip-poi-dialog')).toBeHidden();

  const ticket = page
    .getByTestId('admin-trip-files')
    .getByRole('row')
    .filter({ hasText: '첫날 입장권.jpg' });
  await expect(ticket).toContainText('1일차');
  await expect(ticket).toContainText('image/jpeg · 1.5 MiB');
  await page.getByTestId('admin-trip-status-select').selectOption('archived');
  await page.getByTestId('admin-trip-status-save').click();
  await page.getByTestId('admin-trip-action-reason').fill('운영 정책 위반 처리');
  await page.getByTestId('admin-trip-action-confirm').click();

  await expect(page.getByTestId('admin-trip-audit-list')).toContainText('trip.update_status');
  await expect(ticket).toContainText('image/jpeg · 1.5 MiB');
  expect(patchReason).toBe('운영 정책 위반 처리');
  expect(requests.some((url) => url.includes('/features/'))).toBe(false);
  expect(requests.some((url) => url.includes('12701'))).toBe(false);
});

test('Admin 여행 상세에서 날짜 이동 운영 작업을 실행한다', async ({ page }) => {
  let moveBody: Record<string, unknown> | null = null;
  let currentTrip: AdminTripDetail = {
    ...tripSummary,
    description: '운영자가 확인할 여행 상세',
    companions: [],
    days: [
      {
        day_index: 1,
        date: '2026-07-01',
        title: '1일차',
        note: null,
        poi_count: 1,
        created_at: '2026-06-06T10:00:00+09:00',
        updated_at: '2026-06-06T11:00:00+09:00',
      },
      {
        day_index: 2,
        date: '2026-07-02',
        title: '2일차',
        note: null,
        poi_count: 0,
        created_at: '2026-06-06T10:00:00+09:00',
        updated_at: '2026-06-06T11:00:00+09:00',
      },
    ],
    pois: [],
    attachments: [],
    share_links: [],
    recent_audit: [],
  };
  const dayImpact: AdminOperationImpact = {
    target_type: 'day',
    target_id: null,
    trip_id: tripId,
    day_index: 1,
    counts: { pois: 1, attachments: 2, comments: 1 },
    policy_options: {
      poi_policy: [
        { value: 'move', label: '대상 여행/날짜로 이동', allowed: true, reason: null },
        { value: 'delete', label: '함께 삭제', allowed: true, reason: null },
        {
          value: 'orphan',
          label: '연결 없이 남기기',
          allowed: false,
          reason: '장소와 파일은 날짜에 속해야 합니다.',
        },
      ],
    },
    warnings: [],
  };
  const moveResult: AdminOperationResult = {
    target_type: 'day',
    action: 'move',
    source_trip_id: tripId,
    target_trip_id: tripId,
    target_id: null,
    day_index: 3,
    affected: { days: 1, pois: 1, attachments: 2, comments: 1 },
  };

  await page.route(
    (url) => adminPath(url) === `/admin/trips/${tripId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: currentTrip }),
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
    (url) => adminPath(url) === `/admin/trips/${tripId}/days/1/operation-impact`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: dayImpact }),
      });
    },
  );

  await page.route(
    (url) => adminPath(url) === `/admin/trips/${tripId}/days/1/move`,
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
      currentTrip = {
        ...currentTrip,
        days: currentTrip.days.filter((day) => day.day_index !== 1),
        recent_audit: [
          {
            log_id: 50,
            actor_user_id: adminUser.user_id,
            action: 'trip_day.move',
            resource_type: 'trip_day',
            resource_id: `${tripId}:1`,
            access_reason: '일정 통합',
            target_pii_fields: null,
            prev_hash: '0'.repeat(64),
            content_hash: '3'.repeat(64),
            occurred_at: '2026-06-06T13:00:00+09:00',
          },
        ],
      };
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: moveResult }),
      });
    },
  );

  await page.goto(`/admin/trips/${tripId}`);
  await page.getByTestId('admin-day-move-open').click();
  await expect(page.getByTestId('admin-trip-operation-dialog')).toBeVisible();
  await expect(page.getByTestId('admin-operation-impact')).toContainText(
    '장소와 파일은 날짜에 속해야 합니다.',
  );
  await expect(page.getByTestId('admin-operation-impact')).not.toContainText(/[a-z]{3,}/);
  // 닫기는 제목 오른쪽에 있다.
  const operationDialog = page.getByTestId('admin-trip-operation-dialog');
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

  await page.getByTestId('admin-operation-target-search').fill('부산');
  await page.getByTestId('admin-operation-target-trip').selectOption(tripId);
  await page.getByTestId('admin-operation-target-day').fill('3');
  await page.getByTestId('admin-operation-move-policy').selectOption('move');
  await page.getByTestId('admin-trip-operation-reason').fill('일정 통합');
  await page.getByTestId('admin-trip-operation-confirm').click();
  // 실패도 내용을 내리지 않고 단추 바로 위에서 보인다.
  await expect(page.getByTestId('admin-trip-operation-error')).toContainText('req-move');
  await expectNotCovered(page.getByTestId('admin-trip-operation-error'));
  await page.getByTestId('admin-trip-operation-confirm').click();

  await expect(page.getByTestId('admin-trip-operation-result')).toContainText('이동 완료');
  await expectNotCovered(page.getByTestId('admin-trip-operation-result'));
  await expect(page.getByTestId('admin-trip-audit-list')).toContainText('trip_day.move');
  expect(moveBody).toMatchObject({
    target_trip_id: tripId,
    target_day_index: 3,
    poi_policy: 'move',
    attachment_policy: 'move',
    comment_policy: 'move',
    access_reason: '일정 통합',
  });
});

// 여행계획 생성 Dialog도 POI 생성 Dialog와 같은 구성이라 같은 이유로 좁은 화면에서 본문이 넘쳤다
// (본문 grid 암시적 auto 칸 + 폭 없는 date 입력·select, 320에서 16rem 검색 칸 > 본문 안쪽 224px).
// 같은 수정(grid-cols-1, 입력·선택 w-full·min-w-0, 검색 칸 16rem 기준 접힘, 결과·선택 줄 줄바꿈)을 지킨다.
const longOwner: AdminUserSummary = {
  ...ownerSummary,
  user_id: '13131313-1313-4313-8313-131313131313',
  nickname: '띄어쓰기없이아주길게이어지는운영대상닉네임'.repeat(2),
  email_masked: 'very-long-owner-mailbox-name***@example-company-domain.co.kr',
};
for (const viewport of [
  { name: 'mobile-320', width: 320, height: 640 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'pc-1280', width: 1280, height: 900 },
]) {
  test(`Admin 여행계획 생성 Dialog 본문은 가로로 넘치지 않는다(${viewport.name})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.route(
      (url) => adminPath(url) === '/admin/users',
      async (route) => {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            data: { items: [ownerSummary, longOwner], total: 2, page: 1, limit: 8 },
          }),
        });
      },
    );
    await page.route(
      (url) => adminPath(url) === '/admin/trips',
      async (route) => {
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { items: [], total: 0, page: 1, limit: 50 } }),
        });
      },
    );

    await page.goto('/admin/trips');
    await page.getByTestId('admin-trip-create-open').click();
    const dialog = page.getByTestId('admin-trip-create-dialog');
    await expect(dialog).toBeVisible();
    await page.getByTestId('admin-trip-owner-search').fill('owner');
    await page.getByTestId('admin-trip-owner-search-submit').click();
    await page.getByTestId(`admin-trip-owner-result-${longOwner.user_id}`).click();
    await expect(page.getByTestId('admin-trip-owner-selected')).toContainText(longOwner.user_id);

    const rows = await expectDialogBodyFits(dialog, 'admin-trip-create-body', [
      'admin-trip-owner-search',
      'admin-trip-owner-results',
      `admin-trip-owner-result-${ownerUserId}`,
      `admin-trip-owner-result-${longOwner.user_id}`,
      'admin-trip-owner-selected',
      'admin-trip-create-start',
      'admin-trip-create-visibility',
      'admin-trip-create-submit',
    ]);
    expect(rows).toEqual({
      searchSameRow: viewport.width >= 768,
      fieldsSameRow: viewport.width >= 768,
    });
  });
}

for (const viewport of NOTICE_VIEWPORTS) {
  test(`바탕지도 중단 안내는 관리자 장소 지도에서 가리거나 가려지지 않는다 ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await cutBasemap(page);
    await page.route(
      (url) => adminPath(url) === `/admin/trips/${tripId}`,
      (route) =>
        route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: tripDetail }),
        }),
    );
    await page.goto(`/admin/trips/${tripId}`);
    await page.getByTestId(`admin-trip-poi-row-${poiId}`).click();
    const map = page.getByTestId('admin-trip-poi-map');
    await map.scrollIntoViewIfNeeded();
    // 작은 지도는 타일이 몇 장뿐이라 중단으로 판정되지 않는다. 확대해 타일을 더 부른다.
    await expect(async () => {
      if (!(await page.locator('[data-slot="basemap-notice"]').isVisible()))
        await map.locator('.maplibregl-ctrl-zoom-in').click();
      await expect(page.locator('[data-slot="basemap-notice"]')).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 30_000 });
    await expectNoticeClear(page, '[data-testid="admin-trip-poi-dialog"]', '관리자', {
      scroll: true,
    });
  });
}

for (const viewport of NOTICE_VIEWPORTS) {
  test(`관리자 장소 지도의 이름 창은 지도 안에서 선택 단추와 핀을 가리지 않는다 ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    test.skip(
      process.env.PINVI_E2E_EXPECT_VWORLD_CANVAS !== '1',
      'VWorld canvas 검증 환경에서 실행',
    );
    await page.setViewportSize(viewport);
    let label = '';
    await page.route(
      (url) => adminPath(url) === `/admin/trips/${tripId}`,
      (route) => {
        const pois = [{ ...tripDetail.pois[0]!, feature_label: label }];
        return route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { ...tripDetail, pois } }),
        });
      },
    );
    // 이름이 짧으면 창이 낮아 핀 위로, 길면 핀 아래로 가려 한다. 둘 다 본다.
    for (const [name, value] of [
      ['짧은', '가짜 장소'],
      ['긴', '이름이 아주 긴 가짜 장소 '.repeat(4).trim()],
    ] as const) {
      label = value;
      await page.goto(`/admin/trips/${tripId}`);
      await page.getByTestId(`admin-trip-poi-row-${poiId}`).click();
      const map = page.getByTestId('admin-trip-poi-map');
      await map.scrollIntoViewIfNeeded();
      const popup = map.locator('.maplibregl-popup-content');
      await expect(popup).toBeVisible({ timeout: 30_000 });
      if (process.env.CAP) {
        const { width, height } = viewport;
        await page.screenshot({
          path: `${process.env.CAP}/관리자-${name}이름-${width}x${height}.png`,
        });
      }
      const [box, picker, pin, frame] = (await Promise.all(
        [
          popup,
          map.locator('[data-slot="basemap-picker"]'),
          map.locator('.maplibregl-marker'),
          map,
        ].map((el) => el.boundingBox()),
      )) as { x: number; y: number; width: number; height: number }[];
      const apart = (a: typeof box, b: typeof box) =>
        a!.x + a!.width <= b!.x + 1 ||
        b!.x + b!.width <= a!.x + 1 ||
        a!.y + a!.height <= b!.y + 1 ||
        b!.y + b!.height <= a!.y + 1;
      const seen = JSON.stringify({ box, picker, pin, frame });
      expect(apart(box, picker), `${name} 이름 창과 선택 단추: ${seen}`).toBe(true);
      expect(apart(box, pin), `${name} 이름 창과 핀: ${seen}`).toBe(true);
      expect(apart(pin, picker), `${name} 핀과 선택 단추: ${seen}`).toBe(true);
      // 창의 안쪽 여백은 좌우가 같다. 긴 JSON이 칸을 밀어 넓히지 않는다.
      const dialog = page.getByTestId('admin-trip-poi-dialog');
      expect(
        await dialog.evaluate((el) => {
          const outer = el.getBoundingClientRect();
          return ['admin-trip-poi-map', 'admin-trip-poi-snapshot'].filter((id) => {
            const inner = el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
            return outer.right - inner.right < inner.left - outer.left - 1;
          });
        }),
        '오른쪽 여백이 좁은 상자',
      ).toEqual([]);
      expect(box!.y).toBeGreaterThanOrEqual(frame!.y);
      expect(box!.y + box!.height).toBeLessThanOrEqual(frame!.y + frame!.height);
    }
  });
}
