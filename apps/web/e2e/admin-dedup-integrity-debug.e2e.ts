import {
  expectCallTimeline,
  expectInboundCall,
  expectLogControls,
  expectMobileLogDetail,
} from '@kor-travel/ui/ops-browser-test';
import { expect, test, type Page } from './fixtures';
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

const dedupReview = {
  review_id: 'review-1',
  status: 'pending',
  total_score: 91.4,
  name_score: 94,
  spatial_score: 88,
  category_score: 92,
  distance_m: 32.7,
  feature_a: {
    feature_id: 'feature-a',
    name: '서울타워',
    kind: 'place',
    category: 'tourism',
    lon: 126.9882,
    lat: 37.5512,
    provider: 'visitkorea',
    dataset_key: 'attractions',
  },
  feature_b: {
    feature_id: 'feature-b',
    name: '남산서울타워',
    kind: 'place',
    category: 'tourism',
    lon: 126.9881,
    lat: 37.5513,
    provider: 'kma',
    dataset_key: 'poi_weather',
  },
  decision_reason: null,
  reviewed_at: null,
  reviewed_by: null,
  created_at: '2026-06-12T00:00:00+09:00',
};

const integrityIssue = {
  issue_id: 'issue-1',
  source: 'kor_travel_map',
  violation_type: 'missing_geometry',
  severity: 'critical',
  message: '좌표가 비어 있습니다.',
  payload: { field: 'coord_4326' },
  status: 'open',
  detected_at: '2026-06-12T00:01:00+09:00',
  provider: 'visitkorea',
  dataset_key: 'attractions',
  feature_id: 'feature-a',
  source_record_key: 'visitkorea:1',
  resolved_at: null,
};

const appIntegrityIssue = {
  issue_id: 'pinvi-app-issue-1',
  source: 'pinvi_app',
  violation_type: 'broken_poi_feature_link',
  severity: 'warning',
  message: '여행 POI의 feature 링크가 끊어진 상태입니다.',
  payload: { trip_id: 'trip-1', day_index: 1 },
  status: 'open',
  detected_at: '2026-06-12T00:01:30+09:00',
  provider: null,
  dataset_key: null,
  feature_id: 'feature-pinvi',
  source_record_key: 'trip_day_pois:poi-1',
  resolved_at: null,
};

const consistencyReport = {
  report_id: 'report-1',
  batch_id: 'batch-1',
  started_at: '2026-06-12T00:00:00+09:00',
  finished_at: '2026-06-12T00:05:00+09:00',
  severity_max: 'ERROR',
  cases: [{ name: 'geometry_not_null', failed: 1 }],
  summary: { failed: 1 },
};

// Map 공용 `{ops}` 모양(`OpsLogRecord`) — PinVi BFF `{ops}/map/logs`가 그대로 중계한다.
const systemLog = {
  log_id: 'sys-1',
  source: 'system',
  level: 'ERROR',
  at: '2026-06-12T00:02:00+09:00',
  app: 'map',
  logger: 'provider',
  event: 'upstream.failure',
  message: 'provider timeout',
  detail: { provider: 'visitkorea' },
  request_id: 'req-1',
};

const timelineRequestId = '11111111-2222-4333-8444-555555555555';
// Map 공용 `{ops}` 모양(`OpsInboundRequestRecord`). 경로 query·fragment와 actor는 공용 reader가 버린다.
const apiCallLog = {
  request_log_id: 'api-1',
  request_id: timelineRequestId,
  at: '2026-06-12T00:02:01+09:00',
  method: 'GET',
  route: '/v1/features/search?key=private-query#private-fragment',
  actor: 'private-actor',
  body: 'private-body',
  status: 503,
  duration_ms: 742,
  error_code: 'UPSTREAM_TIMEOUT',
};

const requestTimeline = {
  request_id: timelineRequestId,
  items: [
    {
      app: 'pinvi',
      kind: 'call',
      ref: 'c_1',
      at: '2026-06-12T00:02:00+09:00',
      summary: 'kor_travel_map API call',
    },
  ],
};
const opsMeta = { request_id: 'fixture', duration_ms: 1 };

test.beforeEach(async ({ page }) => {
  await mockAdminSession(page, adminUser);
});

test('Dedup review 페이지가 후보 행과 필터 query를 표시한다', async ({ page }) => {
  const seenUrls: string[] = [];
  let decisionBody: Record<string, unknown> | null = null;
  await page.route(
    (url) => adminPath(url) === '/admin/dedup-review',
    async (route) => {
      seenUrls.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [dedupReview],
            page_size: 50,
            next_cursor: null,
          },
        }),
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === '/admin/dedup-review/review-1/verdict',
    async (route) => {
      decisionBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            review_id: 'review-1',
            decision: 'merged',
            changed: true,
            master_feature_id: 'feature-a',
            loser_feature_id: 'feature-b',
            merge_id: 'merge-1',
            source_links_moved: 2,
            source_links_dropped: 0,
          },
        }),
      });
    },
  );

  await page.goto('/admin/dedup-review');
  await expect(page.getByRole('heading', { name: '중복 검토' })).toBeVisible();
  await expect(page.getByTestId('admin-dedup-row-review-1')).toBeVisible();
  await page.getByTestId('admin-dedup-row-review-1').click();

  await page.getByTestId('admin-dedup-access-reason').fill('중복 후보 병합');
  await page.getByTestId('admin-dedup-map-reason').fill('동일 장소 확인');
  await page.getByTestId('admin-dedup-submit-verdict').click();
  await expect(page.getByTestId('admin-dedup-mutation-notice')).toContainText('병합');
  expect(decisionBody).toEqual({
    decision: 'merged',
    access_reason: '중복 후보 병합',
    kor_travel_map_reason: '동일 장소 확인',
    master_feature_id: 'feature-a',
  });

  await page.getByTestId('admin-dedup-search').fill('seoul');
  await page.getByTestId('admin-dedup-min-score').fill('85');
  await page.getByTestId('admin-dedup-submit').click();
  await page.getByTestId('admin-dedup-status').selectOption('accepted');
  await expect(page.getByTestId('admin-dedup-row-review-1')).toBeVisible();

  const lastUrl = new URL(seenUrls[seenUrls.length - 1]!);
  expect(lastUrl.searchParams.get('q')).toBe('seoul');
  expect(lastUrl.searchParams.get('min_score')).toBe('85');
  expect(lastUrl.searchParams.getAll('status')).toContain('accepted');

  const allResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      adminPath(url) === '/admin/dedup-review' && url.searchParams.getAll('status').length === 5
    );
  });
  await page.getByTestId('admin-dedup-status').selectOption('all');
  const allUrl = new URL((await allResponse).url());
  expect(allUrl.searchParams.getAll('status')).toEqual([
    'pending',
    'accepted',
    'rejected',
    'merged',
    'ignored',
  ]);
});

test('정합성 페이지가 issue/report와 각각의 필터 query를 표시한다', async ({ page }) => {
  const seenIssueUrls: string[] = [];
  const seenReportUrls: string[] = [];
  let actionBody: Record<string, unknown> | null = null;
  const nextIntegrityIssue = {
    ...integrityIssue,
    issue_id: 'issue-2',
    message: '두 번째 정합성 issue입니다.',
    source_record_key: 'visitkorea:2',
  };
  await page.route(
    (url) => adminPath(url) === '/admin/provider-sync',
    (route) =>
      route.fulfill({
        json: {
          data: {
            // 데이터 묶음이 여럿이어도 제공처는 한 번만 나온다. visitkorea는 받기를 그만둬 문제에만 있다.
            items: ['python-mois-api', 'python-kma-api', 'python-mois-api'].map(
              (provider, index) => ({
                provider_dataset_id: index + 1,
                provider,
                dataset_key: `dataset-${index}`,
                sync_scope: 'default',
                operation_key: null,
                status: 'ok',
              }),
            ),
            total: 3,
            schedule_source_status: 'ok',
          },
        },
      }),
  );
  await page.route(
    (url) => adminPath(url) === '/admin/integrity/issues',
    async (route) => {
      seenIssueUrls.push(route.request().url());
      const requestUrl = new URL(route.request().url());
      const item =
        requestUrl.searchParams.get('source') === 'pinvi_app'
          ? appIntegrityIssue
          : requestUrl.searchParams.get('cursor')
            ? nextIntegrityIssue
            : integrityIssue;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [item],
            page_size: 50,
            next_cursor:
              requestUrl.searchParams.get('source') === 'pinvi_app' ||
              requestUrl.searchParams.get('cursor')
                ? null
                : 'cursor-2',
          },
        }),
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === '/admin/integrity/reports',
    async (route) => {
      seenReportUrls.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [consistencyReport],
            page_size: 50,
            next_cursor: null,
          },
        }),
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === '/admin/integrity/issues/issue-1/action',
    async (route) => {
      actionBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            action: 'resolve',
            issue: {
              ...integrityIssue,
              status: 'resolved',
              resolved_at: '2026-06-12T00:03:00+09:00',
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/integrity');
  await expect(page.getByRole('heading', { name: '정합성' })).toBeVisible();
  await expect(page.getByTestId('admin-integrity-issue-row-issue-1')).toBeVisible();
  await expect(page.getByTestId('admin-integrity-report-row-report-1')).toBeVisible();

  await page.getByTestId('admin-integrity-action-resolve-issue-1').click();
  await expect(page.getByTestId('admin-integrity-action-dialog')).toBeVisible();
  await expect(page.getByTestId('admin-integrity-action-access-reason')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('admin-integrity-action-dialog')).toHaveCount(0);

  await page.getByTestId('admin-integrity-action-resolve-issue-1').click();
  await expect(page.getByTestId('admin-integrity-action-dialog')).toBeVisible();
  const overlay = page.locator('[data-slot="dialog-overlay"][data-state="open"]');
  await expect(overlay).toHaveCount(1);
  await overlay.click({ position: { x: 2, y: 2 } });
  await expect(page.getByTestId('admin-integrity-action-dialog')).toHaveCount(0);

  await page.getByTestId('admin-integrity-action-resolve-issue-1').click();
  await expect(page.getByTestId('admin-integrity-action-dialog')).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('admin-integrity-action-close')).toBeFocused();
  await page.getByTestId('admin-integrity-action-access-reason').fill('원천 데이터 확인');
  await page.getByTestId('admin-integrity-action-map-reason').fill('source verified');
  await page.getByTestId('admin-integrity-action-submit').click();
  await expect(page.getByTestId('admin-integrity-action-notice')).toContainText('해결');
  expect(actionBody).toEqual({
    action: 'resolve',
    access_reason: '원천 데이터 확인',
    kor_travel_map_reason: 'source verified',
  });

  await page.getByTestId('admin-integrity-issues-next').click();
  await expect(page.getByTestId('admin-integrity-issue-row-issue-2')).toBeVisible();
  const nextIssueUrl = new URL(seenIssueUrls[seenIssueUrls.length - 1]!);
  expect(nextIssueUrl.searchParams.get('cursor')).toBe('cursor-2');
  await page.getByTestId('admin-integrity-issues-first').click();
  await expect(page.getByTestId('admin-integrity-issue-row-issue-1')).toBeVisible();

  await page.getByTestId('admin-integrity-status').selectOption('acknowledged');
  await page.getByTestId('admin-integrity-severity').selectOption('critical');
  await expect(page.getByTestId('admin-integrity-provider').locator('option')).toHaveText([
    '제공처 전체',
    'python-kma-api',
    'python-mois-api',
    'visitkorea',
  ]);
  await page.getByTestId('admin-integrity-provider').selectOption('visitkorea');
  await page.getByTestId('admin-integrity-report-severity').selectOption('ERROR');
  await expect(page.getByTestId('admin-integrity-issue-row-issue-1')).toBeVisible();
  await expect(page.getByTestId('admin-integrity-report-row-report-1')).toBeVisible();

  const issueUrl = new URL(seenIssueUrls[seenIssueUrls.length - 1]!);
  const reportUrl = new URL(seenReportUrls[seenReportUrls.length - 1]!);
  expect(issueUrl.searchParams.get('status')).toBe('acknowledged');
  expect(issueUrl.searchParams.get('severity')).toBe('critical');
  expect(issueUrl.searchParams.get('provider')).toBe('visitkorea');
  expect(issueUrl.searchParams.get('source')).toBe('all');
  expect(reportUrl.searchParams.get('severity_max')).toBe('ERROR');

  await page.getByTestId('admin-integrity-provider').selectOption('');
  await page.getByTestId('admin-integrity-severity').selectOption('all');
  await page.getByTestId('admin-integrity-source').selectOption('pinvi_app');
  await expect(page.getByTestId('admin-integrity-issue-row-pinvi-app-issue-1')).toBeVisible();
  await expect(page.getByTestId('admin-integrity-issue-row-pinvi-app-issue-1')).toContainText(
    'read-only',
  );
  await expect(page.getByTestId('admin-integrity-action-resolve-pinvi-app-issue-1')).toHaveCount(0);
  const appIssueUrl = new URL(seenIssueUrls[seenIssueUrls.length - 1]!);
  expect(appIssueUrl.searchParams.get('source')).toBe('pinvi_app');
});

async function mockMapRequests(page: Page) {
  const seenApiUrls: string[] = [];
  await page.route(
    (url) => adminPath(url) === '/admin/ops/logs',
    (route) => route.fulfill({ json: { data: { items: [] }, meta: opsMeta } }),
  );
  await page.route(
    (url) => adminPath(url) === '/admin/ops/map/logs',
    (route) =>
      route.fulfill({
        json: {
          data: { items: [systemLog] },
          meta: opsMeta,
        },
      }),
  );
  await page.route(
    (url) => adminPath(url) === '/admin/ops/map/calls/inbound',
    (route) => {
      seenApiUrls.push(route.request().url());
      return route.fulfill({
        json: {
          data: { items: [apiCallLog] },
          meta: opsMeta,
        },
      });
    },
  );
  await page.route(
    (url) => adminPath(url) === `/admin/ops/timeline/${timelineRequestId}`,
    (route) => {
      expect(new URL(route.request().url()).searchParams.get('include_map')).toBe('true');
      return route.fulfill({ json: { data: requestTimeline, meta: opsMeta } });
    },
  );

  return seenApiUrls;
}

for (const width of [320, 390, 1440]) {
  test('Map 인바운드 요청 JSON과 같은 요청의 타임라인 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockMapRequests(page);
    await page.goto('/admin/debug/logs');
    await page.getByRole('tab', { name: 'Map', exact: true }).click();
    const href = '/admin/debug/request/' + timelineRequestId + '?app=map';
    const link = await expectInboundCall(page, {
      requestId: timelineRequestId,
      href,
      expected: '/v1/features/search',
      forbidden: /private-(query|fragment|actor|body)/,
    });
    await expectCallTimeline(page, link, href, 'kor_travel_map API call');
  });
}

test('디버그 로그에서 Map 요청을 필터링하고 요청 타임라인을 연다', async ({ page }) => {
  const seenApiUrls = await mockMapRequests(page);
  await page.goto('/admin/debug/logs');
  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await expect(page.getByText(systemLog.message)).toBeVisible();
  // logger 정확 필터는 없다 — 공용 검색어(`q`)가 Map 쪽에서 logger도 찾는다.
  await expect(page.getByLabel('로거')).toHaveCount(0);
  await page.getByLabel('최소 수준').selectOption('WARNING');
  const combined = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      adminPath(url) === '/admin/ops/map/logs' &&
      url.searchParams.get('q') === 'provider' &&
      url.searchParams.get('min_level') === 'WARNING' &&
      !url.searchParams.has('source')
    );
  });
  await page.getByLabel('검색', { exact: true }).fill('provider');
  expect((await combined).ok()).toBe(true);
  await page.getByLabel('메서드', { exact: true }).fill('POST');
  await page.getByLabel('경로', { exact: true }).fill('/v1/features');
  await expect
    .poll(() =>
      seenApiUrls.some((entry) => {
        const query = new URL(entry).searchParams;
        return query.get('method') === 'POST' && query.get('route') === '/v1/features';
      }),
    )
    .toBe(true);

  await page.getByLabel('요청 번호').fill(timelineRequestId);
  await page.getByRole('button', { name: '타임라인 보기' }).click();
  await expect(page.getByRole('heading', { name: '요청 타임라인' })).toBeVisible();
  await expect(page.getByText('kor_travel_map API call')).toBeVisible();
});

test('Dedup 조회 오류를 빈 큐와 구분하고 재시도로 복구한다', async ({ page }) => {
  let unavailable = true;
  await page.route(
    (url) => adminPath(url) === '/admin/dedup-review',
    async (route) => {
      if (unavailable) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'FEATURE_SERVICE_UNAVAILABLE',
              message: 'Map 중복 검토 조회 권한을 확인할 수 없습니다.',
            },
          }),
        });
        return;
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: { items: [dedupReview], page_size: 50, next_cursor: null },
        }),
      });
    },
  );
  await page.goto('/admin/dedup-review');
  await expect(
    page.getByRole('alert').filter({ hasText: '목록을 불러오지 못했습니다' }),
  ).toBeVisible();
  await expect(page.getByText('중복 후보가 없습니다.', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('admin-dedup-detail')).not.toContainText('review-1');
  await expect(page.getByText('0행', { exact: true })).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: '다시 시도', exact: true }).click();
  await expect(page.getByTestId('admin-dedup-row-review-1')).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: '목록을 불러오지 못했습니다' }),
  ).toHaveCount(0);
});

test('Dedup 재조회가 실패하면 이전 후보의 판정 UI를 숨긴다', async ({ page }) => {
  let unavailable = false;
  await page.route(
    (url) => adminPath(url) === '/admin/dedup-review',
    async (route) => {
      await route.fulfill({
        status: unavailable ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(
          unavailable
            ? { error: { code: 'FEATURE_SERVICE_UNAVAILABLE', message: '중복 검토 조회 실패' } }
            : { data: { items: [dedupReview], page_size: 50, next_cursor: null } },
        ),
      });
    },
  );
  await page.goto('/admin/dedup-review');
  await page.getByTestId('admin-dedup-row-review-1').click();
  await expect(page.getByTestId('admin-dedup-decision')).toBeVisible();
  unavailable = true;
  await page.getByTestId('admin-dedup-refresh').click();
  await expect(
    page.getByRole('alert').filter({ hasText: '목록을 불러오지 못했습니다' }),
  ).toBeVisible();
  await expect(page.getByTestId('admin-dedup-decision')).toHaveCount(0);
  await expect(page.getByTestId('admin-dedup-row-review-1')).toHaveCount(0);
  await expect(page.getByText('0행', { exact: true })).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: '다시 시도', exact: true }).click();
  await expect(page.getByTestId('admin-dedup-row-review-1')).toBeVisible();
});

test('Dedup 필터 요청 중 이전 후보를 판정할 수 없다', async ({ page }) => {
  let release: () => void = () => {};
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let verdictCalls = 0;
  await page.route(
    (url) => adminPath(url) === '/admin/dedup-review/review-1/verdict',
    async (route) => {
      verdictCalls++;
      await route.abort();
    },
  );
  await page.route(
    (url) => adminPath(url) === '/admin/dedup-review',
    async (route) => {
      const rejected = new URL(route.request().url()).searchParams.get('status') === 'rejected';
      if (rejected) await delayed;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: rejected ? [] : [dedupReview],
            page_size: 50,
            next_cursor: null,
          },
        }),
      });
    },
  );
  try {
    await page.goto('/admin/dedup-review');
    await page.getByTestId('admin-dedup-row-review-1').click();
    await page.getByTestId('admin-dedup-access-reason').fill('검토 사유');
    await expect(page.getByTestId('admin-dedup-submit-verdict')).toBeEnabled();
    await page.getByTestId('admin-dedup-status').selectOption('rejected');
    await expect(page.getByTestId('admin-dedup-submit-verdict')).toHaveCount(0);
    await expect(page.getByTestId('admin-dedup-row-review-1')).toHaveCount(0);
    await expect(page.getByText('불러오는 중…', { exact: true })).toBeAttached();
    expect(verdictCalls).toBe(0);
  } finally {
    release();
  }
  await expect(page.getByText('중복 후보가 없습니다.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('admin-dedup-submit-verdict')).toHaveCount(0);
});

test('공용 실시간 보기는 시스템 원천 하나만 열고 권한 거부 시 닫는다', async ({ page }) => {
  const sources: string[] = [];
  await page.route(
    (url) => adminPath(url) === '/admin/ops/logs',
    (route) => {
      const source = new URL(route.request().url()).searchParams.get('source')!;
      sources.push(source);
      return route.fulfill({
        json: {
          data: { items: [] },
          meta: { ...opsMeta, live_cursor: '10', ledger_id: 'ledger' },
        },
      });
    },
  );
  await page.route('**/admin/ops/live/ticket', (route) =>
    route.fulfill({
      status: 404,
      json: { error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found.' } },
    }),
  );
  await page.goto('/admin/debug/logs');
  await expect(page.getByRole('region', { name: '로그 목록' })).toHaveAttribute(
    'aria-busy',
    'false',
  );
  await expectLogControls(page);
  expect(sources.sort()).toEqual(['audit', 'request', 'system']);
  sources.length = 0;
  await page.getByRole('button', { name: '실시간 로그 보기' }).click();
  await expect(page.getByRole('alert').filter({ hasText: '세션 또는 권한' })).toBeVisible();
  expect(sources).toEqual(['system']);
  await expect(page.locator('[data-slot="ops-log-explorer"]')).toHaveCount(0);
});

test('모바일 로그 검색 후 Enter로 상세를 열고 뒤로 가기와 Escape로 같은 행에 돌아온다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const entry = {
    ...systemLog,
    app: 'pinvi',
    at: new Date().toISOString(),
    request_id: timelineRequestId,
  };
  await page.route(
    (url) => adminPath(url) === '/admin/ops/logs',
    (route) => {
      const source = new URL(route.request().url()).searchParams.get('source');
      const items =
        source === 'system' ? [entry, { ...entry, log_id: 'sys-2', message: 'other' }] : [];
      return route.fulfill({ json: { data: { items }, meta: opsMeta } });
    },
  );
  await page.route(
    (url) => adminPath(url) === '/admin/ops/timeline/' + timelineRequestId,
    (route) => route.fulfill({ json: { data: requestTimeline, meta: opsMeta } }),
  );
  await page.goto('/admin/debug/logs');
  const rows = page.locator('[data-slot="ops-log-row"]');
  await expect(rows).toHaveCount(2);
  await expectLogControls(page);
  await page.getByRole('textbox', { name: '로그 검색' }).fill('timeout');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(entry.message);
  await rows.press('Enter');
  const detail = await expectMobileLogDetail(page);
  await expect(detail.getByText('kor_travel_map API call')).toBeVisible();
  // 화면을 새로 연 뒤 처음 연 상세부터 뒤로 가기로 닫힌다.
  await page.goBack();
  await expect(detail).toBeHidden();
  await expect(rows).toBeFocused();
  await expect(page).toHaveURL(/\/admin\/debug\/logs/);
  await rows.press('Enter');
  await expect(detail).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await expect(rows).toBeFocused();
});
