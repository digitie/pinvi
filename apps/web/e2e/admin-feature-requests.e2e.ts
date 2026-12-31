import { expect, test, type Locator, type Page } from './fixtures';
import { adminPath, mockAdminSession } from './admin-session';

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

const requestId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const summary = {
  request_id: requestId,
  requester_user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  requester_email_masked:
    'really-long-feature-request-reviewer-email-mask***@example-travel-domain.test',
  type: 'new_place',
  kind: 'place',
  name: '새 카페',
  coord: { lon: 129.0, lat: 35.0 },
  categories: ['카페'],
  note: '좋은 곳',
  target_feature_id: null,
  status: 'pending',
  kor_travel_map_ref: null,
  reviewed_by_admin_id: null,
  created_at: '2026-06-11T10:00:00+09:00',
  resolved_at: null,
};

const correctionRequestId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const correctionSummary = {
  ...summary,
  request_id: correctionRequestId,
  type: 'correction',
  target_feature_id: '01900000-0000-7000-8000-000000000001',
  name: '수정 전 장소',
};

const mappedRequestId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const mappedSummary = {
  ...summary,
  request_id: mappedRequestId,
  name: 'Map 큐 전달 장소',
  status: 'approved',
  kor_travel_map_ref: {
    request_id: '01900000-0000-7000-8000-000000000009',
    state: 'pending',
    review_mode: 'feature_request_queue',
    action: 'submit',
  },
  reviewed_by_admin_id: adminUser.user_id,
  resolved_at: '2026-06-11T10:05:00+09:00',
};

async function expectNoRootHorizontalScroll(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const initialX = window.scrollX;
        const initialY = window.scrollY;
        window.scrollTo(1, initialY);
        const rootScrollable = window.scrollX > 0;
        window.scrollTo(initialX, initialY);
        return { rootScrollable };
      }),
    )
    .toEqual({ rootScrollable: false });
}

async function expectTouchTarget(locator: Locator, label: string) {
  const box = await locator.boundingBox();
  expect(box, `${label} bounding box`).not.toBeNull();
  expect(Math.round(box!.width), `${label} width`).toBeGreaterThanOrEqual(44);
  expect(Math.round(box!.height), `${label} height`).toBeGreaterThanOrEqual(44);
}

test.beforeEach(async ({ page }) => {
  await mockAdminSession(page, adminUser);
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [summary, correctionSummary, mappedSummary],
            total: 3,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );
});

test('Admin이 신규 장소를 승인하면 저장된 payload를 Map 요청 큐에 제출한다', async ({ page }) => {
  let approveBody: Record<string, unknown> | null = null;
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${requestId}/approve`,
    async (route) => {
      approveBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            request_id: requestId,
            status: 'approved',
            kor_travel_map_ref: {
              request_id: requestId,
              state: 'pending',
              review_mode: 'feature_request_queue',
              action: 'submit',
            },
            reviewed_by_admin_id: adminUser.user_id,
            resolved_at: '2026-06-11T10:05:00+09:00',
          },
        }),
      });
    },
  );

  await page.goto('/admin/feature-requests');
  await expect(page.getByRole('heading', { name: 'Feature 제안' })).toBeVisible();
  await expect(
    page
      .getByTestId(`admin-fr-row-${requestId}`)
      .getByRole('cell', { name: '새 카페', exact: true }),
  ).toBeVisible();

  await page.getByTestId(`admin-fr-review-${requestId}`).click();
  await expect(page.getByTestId('admin-fr-review-dialog')).toBeVisible();
  await expect(page.getByTestId('admin-fr-review-panel')).toBeVisible();
  await expect(page.getByTestId('admin-fr-reason')).toBeFocused();

  await expect(page.getByTestId('admin-fr-queue-payload-notice')).toBeVisible();
  await expect(page.getByTestId('admin-fr-category')).toHaveCount(0);
  await expect(page.getByTestId('admin-fr-marker-color')).toHaveCount(0);
  await expect(page.getByTestId('admin-fr-marker-icon')).toHaveCount(0);
  await page.getByTestId('admin-fr-reason').fill('실재 확인 완료');
  await page.getByTestId('admin-fr-approve').click();

  await expect(page.getByTestId('admin-fr-notice')).toBeVisible();
  await expect(page.getByTestId('admin-fr-notice')).toBeFocused();
  expect(approveBody).toEqual({ access_reason: '실재 확인 완료' });
});

test('신규 장소는 카테고리/마커 없이도 저장된 요청을 제출할 수 있다', async ({ page }) => {
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${requestId}/approve`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            request_id: requestId,
            status: 'approved',
            kor_travel_map_ref: { request_id: requestId, state: 'pending' },
            reviewed_by_admin_id: adminUser.user_id,
            resolved_at: '2026-06-11T10:05:00+09:00',
          },
        }),
      });
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${requestId}`).click();
  await page.getByTestId('admin-fr-reason').fill('사유만 입력');
  await page.getByTestId('admin-fr-approve').click();
  await expect(page.getByTestId('admin-fr-notice')).toBeVisible();
  await expect(page.getByTestId('admin-fr-notice')).toBeFocused();
});

test('Admin이 정보 수정 승인에 명시한 변경 필드를 전달한다', async ({ page }) => {
  let approveBody: Record<string, unknown> | null = null;
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${correctionRequestId}/approve`,
    async (route) => {
      approveBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            request_id: correctionRequestId,
            status: 'added',
            kor_travel_map_ref: { feature_id: '01900000-0000-7000-8000-000000000001' },
            reviewed_by_admin_id: adminUser.user_id,
            resolved_at: '2026-06-11T10:05:00+09:00',
          },
        }),
      });
    },
  );

  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
  await page.getByTestId('admin-fr-name').fill('수정 후 장소');
  await page.getByTestId('admin-fr-category').fill('01070100');
  await page.getByTestId('admin-fr-reason').fill('현장 재확인');
  await page.getByTestId('admin-fr-approve').click();

  await expect(page.getByTestId('admin-fr-notice')).toBeVisible();
  await expect(page.getByTestId('admin-fr-notice')).toBeFocused();
  expect(approveBody).toMatchObject({
    access_reason: '현장 재확인',
    name: '수정 후 장소',
    category: '01070100',
  });
});

test('거절은 확인 단계를 거친 뒤 사유만 전달한다', async ({ page }) => {
  let rejectBody: Record<string, unknown> | null = null;
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${requestId}/reject`,
    async (route) => {
      rejectBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            request_id: requestId,
            status: 'rejected',
            kor_travel_map_ref: null,
            reviewed_by_admin_id: adminUser.user_id,
            resolved_at: '2026-06-11T10:05:00+09:00',
          },
        }),
      });
    },
  );

  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${requestId}`).click();
  await page.getByTestId('admin-fr-reason').fill('중복 제보');
  const rejectButton = page.getByTestId('admin-fr-reject');
  await rejectButton.click();

  await expect(page.getByTestId('admin-fr-reject-confirm')).toBeVisible();
  await expect(page.getByTestId('admin-fr-reject-confirmation')).toBeVisible();
  await expect(page.getByTestId('admin-fr-reject-reason-preview')).toContainText('중복 제보');
  await expect(page.getByTestId('admin-fr-reject-confirm-cancel')).toBeFocused();
  expect(rejectBody).toBeNull();

  await page.getByTestId('admin-fr-reject-confirm-cancel').click();
  await expect(rejectButton).toBeFocused();

  await rejectButton.click();
  await page.getByTestId('admin-fr-reject-confirm-confirm').click();
  await expect(page.getByTestId('admin-fr-notice')).toBeVisible();
  await expect(page.getByTestId('admin-fr-notice')).toBeFocused();
  expect(rejectBody).toEqual({ access_reason: '중복 제보' });
});

test('검토 dialog를 breakpoint 변경 뒤 닫아도 보이는 검토 버튼으로 포커스를 되돌린다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 820 });
  await page.goto('/admin/feature-requests');
  const desktopTrigger = page.getByTestId(`admin-fr-review-${requestId}`);
  const mobileTrigger = page.getByTestId(`admin-fr-mobile-review-${requestId}`);
  await desktopTrigger.click();
  await expect(page.getByTestId('admin-fr-reason')).toBeFocused();

  await page.setViewportSize({ width: 375, height: 820 });
  await expect(desktopTrigger).toBeHidden();
  await expect(mobileTrigger).toBeVisible();
  await page.getByTestId('admin-fr-review-dialog-close').click();

  await expect(mobileTrigger).toBeFocused();
});

test('Map 전달 참조를 구조화해 보여준다', async ({ page }) => {
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${mappedRequestId}`).click();

  const mapRef = page.getByTestId('admin-fr-kor_travel_map-ref');
  await expect(mapRef).toContainText('Map 전달 상태');
  await expect(mapRef).toContainText('요청 번호');
  await expect(mapRef).toContainText('Map Feature 요청 큐 ID');
  await expect(mapRef).toContainText('01900000-0000-7000-8000-000000000009');
  const jsonSummary = page.getByTestId('admin-fr-map-ref-json-summary');
  await expectTouchTarget(jsonSummary, 'JSON summary');
  await jsonSummary.focus();
  await expect(jsonSummary).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(mapRef.locator('pre')).toBeVisible();
});

test('목록 오류는 복구 버튼으로 다시 조회할 수 있다', async ({ page }) => {
  let failList = true;
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      if (failList) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ detail: '일시 오류' }),
        });
        return;
      }

      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [summary],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );

  await page.goto('/admin/feature-requests');

  await expect(page.getByTestId('admin-table-error')).toBeVisible();
  await expectTouchTarget(page.getByTestId('admin-table-retry'), 'retry');
  failList = false;
  await page.getByTestId('admin-table-retry').click();

  await expect(
    page
      .getByTestId(`admin-fr-row-${requestId}`)
      .getByRole('cell', { name: '새 카페', exact: true }),
  ).toBeVisible();
});

for (const width of [320, 375, 414, 768]) {
  test(`Feature 제안 검토 화면은 ${width}px에서 overflow 없이 44px 검토 타깃을 유지한다`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto('/admin/feature-requests');

    await expectNoRootHorizontalScroll(page);
    await expectTouchTarget(page.getByTestId('admin-fr-status-filter'), 'status filter');
    await expectTouchTarget(page.getByTestId('admin-fr-prev-page'), 'previous page');
    await expectTouchTarget(page.getByTestId('admin-fr-next-page'), 'next page');

    const trigger =
      width < 768
        ? page.getByTestId(`admin-fr-mobile-review-${requestId}`)
        : page.getByTestId(`admin-fr-review-${requestId}`);

    if (width < 768) {
      await expect(page.getByTestId('admin-mobile-cards')).toBeVisible();
      await expect(page.getByTestId(`admin-fr-mobile-card-${requestId}`)).toContainText(
        'really-long-feature-request-reviewer-email-mask',
      );
    } else {
      await expect(page.getByTestId('admin-table-scroll')).toBeVisible();
      await trigger.scrollIntoViewIfNeeded();
    }

    await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(trigger).toHaveAttribute('aria-label', '새 카페 신규 장소 제안 검토 열기');
    await expectTouchTarget(trigger, 'review trigger');
    if (width < 768) {
      await expect(trigger).toBeInViewport({ ratio: 1 });
    }
    await trigger.click();

    await expect(page.getByTestId('admin-fr-review-dialog')).toBeVisible();
    await expect(page.getByTestId('admin-fr-reason')).toBeFocused();
    await expectNoRootHorizontalScroll(page);

    await page.getByTestId('admin-fr-review-dialog-close').click();
    await expect(trigger).toBeFocused();
    await expectNoRootHorizontalScroll(page);
  });
}

test('형식 검증은 제안을 승인하거나 모달을 닫지 않는다', async ({ page }) => {
  const calls: string[] = [];
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${requestId}/approve`,
    async (route) => {
      const url = new URL(route.request().url());
      calls.push(url.search);
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: { request_id: requestId, status: 'pending', dry_run: true },
        }),
      });
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${requestId}`).click();
  await page.getByTestId('admin-fr-reason').fill('형식만 검증');
  await page.getByTestId('admin-fr-dry-run').click();
  await expect(page.getByTestId('admin-fr-dry-run-notice')).toContainText(
    'Map 전송과 상태 변경은 수행하지 않았습니다',
  );
  await expect(page.getByTestId('admin-fr-review-dialog')).toBeVisible();
  expect(calls).toEqual(['?dry_run=true']);
});

test('완료 제안 삭제는 사유·확인과 실패 후 재시도를 제공한다', async ({ page }) => {
  let removed = false;
  let attempts = 0;
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: removed ? [] : [{ ...summary, status: 'rejected' }],
            total: removed ? 0 : 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${requestId}`,
    async (route) => {
      expect(route.request().method()).toBe('DELETE');
      expect(route.request().postDataJSON()).toEqual({ access_reason: '완료 이력 정리' });
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'TEMPORARY_FAILURE', message: '잠시 후 다시 정리하세요.' },
          }),
        });
      } else {
        removed = true;
        await route.fulfill({ status: 204 });
      }
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${requestId}`).click();
  await page.getByTestId('admin-fr-delete').click();
  await expect(page.getByTestId('admin-fr-reason')).toBeFocused();
  await page.getByTestId('admin-fr-reason').fill('완료 이력 정리');
  await page.getByTestId('admin-fr-delete').click();
  await expect(page.getByRole('alertdialog').getByRole('button', { name: '취소' })).toBeFocused();
  await page.getByTestId('admin-fr-delete-confirm').click();
  await expect(page.getByTestId('admin-fr-panel-error')).toContainText('잠시 후 다시 정리하세요');
  await expect(page.getByTestId('admin-fr-reason')).toHaveValue('완료 이력 정리');
  await page.getByTestId('admin-fr-delete').click();
  await page.getByTestId('admin-fr-delete-confirm').click();
  await expect(page.getByTestId('admin-fr-review-dialog')).toHaveCount(0);
  await expect(page.getByTestId(`admin-fr-row-${requestId}`)).toHaveCount(0);
  expect(attempts).toBe(2);
});

test('결과 미확정 직접 명령은 원래 입력을 잠가 재생한다', async ({ page }) => {
  const input = {
    access_reason: '원래 검수 사유',
    name: '확정할 이름',
    kor_travel_map_reason: '원천 확인',
  };
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [
              {
                ...correctionSummary,
                kor_travel_map_ref: {
                  dispatch: {
                    input,
                    actor: 'pinvi-admin',
                    command_key: correctionRequestId,
                    expected_revision: '"7"',
                    type: 'correction',
                    feature_id: correctionSummary.target_feature_id,
                  },
                },
              },
            ],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );
  let submitted: unknown = null;
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${correctionRequestId}/approve`,
    async (route) => {
      submitted = route.request().postDataJSON();
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            request_id: correctionRequestId,
            status: 'added',
          },
        }),
      });
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
  await expect(page.getByTestId('admin-fr-name')).toHaveValue('확정할 이름');
  await expect(page.getByTestId('admin-fr-name')).toBeDisabled();
  await expect(page.getByTestId('admin-fr-reason')).toHaveValue('원래 검수 사유');
  await expect(page.getByTestId('admin-fr-reason')).toHaveAttribute('readonly');
  await expect(page.getByTestId('admin-fr-reject')).toBeDisabled();
  await expect(page.getByTestId('admin-fr-approve')).toHaveText('기존 명령 재시도');
  await page.getByTestId('admin-fr-approve').click();
  await expect(page.getByTestId('admin-fr-review-dialog')).toHaveCount(0);
  expect(submitted).toEqual({ ...input, expected_command_key: correctionRequestId });
});

test('Map 명령 409 충돌 뒤 저장된 입력으로 화면을 맞추고 그 입력으로만 재시도한다', async ({
  page,
}) => {
  // 서버는 Map 409 충돌에서 저장된 명령을 지우지 않는다 — 화면에서 고친 값으로 재시도하면
  // MAP_COMMAND_PENDING 으로 영구히 막히므로, 재조회한 저장 입력으로 잠그고 그대로 보낸다.
  const stored = { access_reason: '저장된 검수 사유', name: '저장된 이름' };
  let dispatchStored = false;
  const submissions: unknown[] = [];
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [
              {
                ...correctionSummary,
                kor_travel_map_ref: dispatchStored
                  ? {
                      dispatch: {
                        input: stored,
                        actor: 'pinvi-admin',
                        command_key: correctionRequestId,
                      },
                    }
                  : null,
              },
            ],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${correctionRequestId}/approve`,
    async (route) => {
      submissions.push(route.request().postDataJSON());
      if (submissions.length === 1) {
        dispatchStored = true;
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'MAP_COMMAND_CONFLICT', message: 'Map 명령이 충돌했습니다.' },
          }),
        });
        return;
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { request_id: correctionRequestId, status: 'added' } }),
      });
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
  await page.getByTestId('admin-fr-name').fill(stored.name);
  await page.getByTestId('admin-fr-reason').fill(stored.access_reason);
  await page.getByTestId('admin-fr-approve').click();
  await expect(page.getByTestId('admin-fr-panel-error')).toBeVisible();
  await expect(page.getByTestId('admin-fr-approve')).toHaveText('기존 명령 재시도');
  await expect(page.getByTestId('admin-fr-name')).toHaveValue(stored.name);
  await expect(page.getByTestId('admin-fr-name')).toBeDisabled();
  await expect(page.getByTestId('admin-fr-reason')).toHaveAttribute('readonly');
  await page.getByTestId('admin-fr-approve').click();
  await expect(page.getByTestId('admin-fr-review-dialog')).toHaveCount(0);
  expect(submissions).toEqual([
    { ...stored, expected_command_key: correctionRequestId },
    { ...stored, expected_command_key: correctionRequestId },
  ]);
});

for (const failure of ['timeout', 'bad-response'] as const) {
  test(`직접 명령 ${failure} 뒤에도 입력 잠금·재조회·재열기를 유지한다`, async ({ page }) => {
    if (failure === 'timeout') await page.clock.install();
    let listRequests = 0;
    let uncertain = false;
    let finishPending: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
      finishPending = resolve;
    });
    const input = { access_reason: '원래 검수', name: '원래 수정 이름' };
    await page.route(
      (url) => adminPath(url) === '/admin/feature-requests',
      async (route) => {
        listRequests += 1;
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              items: [
                {
                  ...correctionSummary,
                  kor_travel_map_ref: uncertain ? { dispatch: { input } } : null,
                },
              ],
              total: 1,
              page: 1,
              limit: 50,
            },
          }),
        });
      },
    );
    await page.route(
      (url) => adminPath(url) === `/admin/feature-requests/${correctionRequestId}/approve`,
      async (route) => {
        uncertain = true;
        if (failure === 'timeout') await pending;
        await route.fulfill({
          contentType: 'application/json',
          body: JSON.stringify({ data: { invalid: true } }),
        });
      },
    );
    try {
      await page.goto('/admin/feature-requests');
      await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
      await page.getByTestId('admin-fr-name').fill(input.name);
      await page.getByTestId('admin-fr-reason').fill(input.access_reason);
      const before = listRequests;
      await page.getByTestId('admin-fr-approve').click();
      if (failure === 'timeout') {
        await expect.poll(() => uncertain).toBe(true);
        await page.clock.fastForward(31_000);
      }
      await expect(page.getByTestId('admin-fr-panel-error')).toBeVisible();
      await expect(page.getByTestId('admin-fr-name')).toBeDisabled();
      await expect(page.getByTestId('admin-fr-reason')).toHaveAttribute('readonly');
      await expect(page.getByTestId('admin-fr-reject')).toBeDisabled();
      await expect.poll(() => listRequests).toBeGreaterThan(before);
      await page.getByTestId('admin-fr-review-dialog-close').click();
      await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
      await expect(page.getByTestId('admin-fr-name')).toHaveValue(input.name);
      await expect(page.getByTestId('admin-fr-name')).toBeDisabled();
      await expect(page.getByTestId('admin-fr-reason')).toHaveValue(input.access_reason);
    } finally {
      finishPending?.();
    }
  });
}

test('직접 처리 제안은 해당 Feature 상세 선택 링크를 제공한다', async ({ page }) => {
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [
              {
                ...correctionSummary,
                status: 'added',
                kor_travel_map_ref: { feature_id: 'f_place_1', review_mode: 'direct' },
              },
            ],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
  await expect(page.getByRole('link', { name: 'Feature 수정·감사 보기' })).toHaveAttribute(
    'href',
    '/admin/features?feature_id=f_place_1',
  );
});

test('전송 전 잘못된 마커 입력은 편집 가능하게 남기고 수정 후 승인한다', async ({ page }) => {
  let sent = 0;
  let lists = 0;
  await page.route(
    (url) => adminPath(url) === '/admin/feature-requests',
    async (route) => {
      lists += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [correctionSummary],
            total: 1,
            page: 1,
            limit: 50,
          },
        }),
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === `/admin/feature-requests/${correctionRequestId}/approve`,
    async (route) => {
      sent += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            request_id: correctionRequestId,
            status: 'added',
          },
        }),
      });
    },
  );
  await page.goto('/admin/feature-requests');
  await page.getByTestId(`admin-fr-review-${correctionRequestId}`).click();
  await page.getByTestId('admin-fr-name').fill('새 이름');
  await page.getByTestId('admin-fr-reason').fill('확인');
  await page.getByTestId('admin-fr-marker-color').fill('P-99');
  const before = lists;
  await page.getByTestId('admin-fr-approve').click();
  await expect(page.getByTestId('admin-fr-panel-error')).toContainText('P-01부터 P-16');
  await expect(page.getByTestId('admin-fr-marker-color')).toBeEnabled();
  await expect(page.getByTestId('admin-fr-reason')).not.toHaveAttribute('readonly');
  await expect(page.getByTestId('admin-fr-reject')).toBeEnabled();
  expect(sent).toBe(0);
  expect(lists).toBe(before);
  await page.getByTestId('admin-fr-marker-color').fill('P-07');
  await page.getByTestId('admin-fr-approve').click();
  await expect(page.getByTestId('admin-fr-review-dialog')).toHaveCount(0);
  expect(sent).toBe(1);
});

// 이용자 화면과 함께 쓰는 단추다. 이용자 화면의 모양을 바꿔도 여기는 그대로여야 한다.
test('쪽 넘김 단추는 관리 화면의 테두리 모양과 크기를 지킨다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/feature-requests');
  const prev = page.getByTestId('admin-fr-prev-page');
  await expect(prev).toBeDisabled();
  const look = () =>
    prev.evaluate((el) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return {
        border: `${style.borderTopWidth} ${style.borderTopColor}`,
        background: style.backgroundColor,
        radius: style.borderTopLeftRadius,
        size: [Math.round(box.width), Math.round(box.height)],
      };
    });
  await expect.poll(look).toEqual({
    border: '1px rgb(221, 221, 221)',
    background: 'rgb(255, 255, 255)',
    radius: '6px',
    size: [68, 44],
  });
  // 목록이 한 쪽뿐이라 잠겨 있다. 풀린 단추의 마우스와 누름 모양은 잠금만 풀어 잰다.
  await prev.evaluate((el: HTMLButtonElement) => (el.disabled = false));
  await prev.hover();
  await expect.poll(async () => (await look()).background).toBe('rgb(247, 247, 247)');
  expect((await look()).border).toBe('1px rgb(34, 34, 34)');
});
