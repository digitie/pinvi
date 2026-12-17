import { expect, test } from './fixtures';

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

const jobId = '11111111-1111-4111-8111-111111111111';
const projectedJobId = '22222222-2222-4222-8222-222222222222';
const cancellationId = '33333333-3333-4333-8333-333333333333';

const importJob = {
  job_id: jobId,
  kind: 'import_job',
  status: 'running',
  progress: 1,
  projected_job_id: projectedJobId,
  projected_job_kind: 'provider_import',
  projected_job_status: 'running',
  projected_job_progress: 1,
  projected_job_load_batch_id: null,
  projected_job_parent_job_id: null,
  cancellation: null,
  payload: { provider: 'kma' },
  status_url: `/v1/ops/pipeline/executions/import_job/${jobId}`,
  current_stage: 'normalize',
  error_message: null,
  created_at: '2026-06-12T00:00:00+09:00',
  started_at: '2026-06-12T00:01:00+09:00',
  finished_at: null,
  links: {},
};

const cancellationOverlayJobs = [
  ['55555555-5555-4555-8555-555555555555', 'in_progress'],
  ['66666666-6666-4666-8666-666666666666', 'retryable'],
  ['88888888-8888-4888-8888-888888888888', 'failed'],
  ['99999999-9999-4999-8999-999999999999', 'completed'],
].map(([overlayJobId, status], index) => ({
  ...importJob,
  job_id: overlayJobId,
  projected_job_id: overlayJobId,
  cancellation: {
    cancellation_id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${index}`,
    status,
    requested_at: '2026-06-12T00:02:00+09:00',
    requested_by: 'service:pinvi',
    reason: 'overlay fixture',
    retryable: status === 'retryable',
    unresolved_member_count: status === 'retryable' ? 1 : 0,
  },
}));

const provider = {
  provider_dataset_id: 41,
  provider: 'kma',
  dataset_key: 'special_days',
  sync_scope: 'dataset_wide',
  operation_key: 'kma_special_days_refresh',
  status: 'healthy',
  last_success_at: '2026-06-12T00:00:00+09:00',
  last_failure_at: null,
  consecutive_failures: 0,
  eligible_after: '2026-06-13T03:30:00+09:00',
  schedule_next_scheduled_at: '2026-06-14T03:30:00+09:00',
  links: {},
  refresh_policy: { enabled: true },
};

const providerSiblingOperation = {
  ...provider,
  operation_key: 'kma_special_days_backfill',
};

const providerLiteralNoneOperation = {
  ...provider,
  operation_key: 'none',
};

const providerScopeRollup = {
  ...provider,
  operation_key: null,
};

const etlSummary = {
  generated_at: '2026-06-12T00:03:00+09:00',
  kor_travel_map: {
    status: 'ok',
    dagster_status: 'ok',
    checked_at: '2026-06-12T00:00:00+09:00',
    repository_count: null,
    job_count: null,
    asset_count: null,
    schedule_count: 2,
    sensor_count: 0,
    run_counts: { STARTED: 1 },
    dagster_errors: [],
    operations_by_status: { queued: 0, running: 1, done: 9, failed: 0, cancelled: 0 },
    active_operations: 1,
    failed_operations_24h: 0,
    recent_runs: [
      {
        run_id: 'run-1',
        status: 'STARTED',
        job_name: 'kma_special_days_job',
        start_time: 1781190000,
        end_time: null,
        update_time: 1781190010,
        tags: {},
      },
    ],
    features_total: null,
    source_records_total: null,
    provider_dataset_count: 1,
    provider_failure_count: 0,
    recent_import_jobs: [importJob],
    errors: [],
  },
};

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/auth/me',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: adminUser }),
      });
    },
  );
});

test('ETL 페이지가 Pinvi 공용 카탈로그·운영 요약 패널과 upstream import job을 표시한다', async ({
  page,
}) => {
  const seenJobUrls: string[] = [];
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/pinvi/etl-summary',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: etlSummary }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      seenJobUrls.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [importJob],
            page_size: 50,
            next_cursor: null,
          },
        }),
      });
    },
  );

  const meta = { request_id: 'fixture', duration_ms: 1, generated_at: etlSummary.generated_at };
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/capabilities',
    (route) =>
      route.fulfill({
        json: {
          data: { capabilities: ['overview', 'dagster', 'panels'], actions: [], topics: [] },
          meta,
        },
      }),
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/overview',
    (route) => route.fulfill({ json: { data: { provided: [] }, meta } }),
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/dagster/catalog',
    (route) =>
      route.fulfill({
        json: {
          data: {
            locations: [
              {
                name: 'pinvi.etl.definitions',
                load_status: 'LOADED',
                updated_at: etlSummary.generated_at,
                asset_count: 4,
                assets_stale: null,
                error_code: null,
                schedule_count: 4,
                sensor_count: 0,
                dagster_version: '1.13.24',
                missing: [{ kind: 'job', name: 'pinvi_pii_retention_job' }],
                jobs: [
                  {
                    job_key: 'pinvi.etl.definitions:pinvi_outbox_watch_job',
                    name: 'pinvi_outbox_watch_job',
                    last_runs: [],
                    next_run_at: null,
                    open_signatures: 0,
                    schedule_names: ['pinvi_outbox_watch_schedule'],
                    stats_7d: { runs: 0, success_rate: null, avg_ms: null, p95_ms: null },
                    registered: true,
                  },
                  {
                    job_key: 'pinvi.etl.definitions:pinvi_adhoc_job',
                    name: 'pinvi_adhoc_job',
                    last_runs: [],
                    next_run_at: null,
                    open_signatures: 0,
                    schedule_names: [],
                    stats_7d: { runs: 0, success_rate: null, avg_ms: null, p95_ms: null },
                    registered: false,
                  },
                ],
              },
            ],
          },
          meta,
        },
      }),
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/dagster/schedules',
    (route) =>
      route.fulfill({
        json: {
          data: {
            items: [
              {
                name: 'pinvi_outbox_watch_schedule',
                kind: 'schedule',
                code_location: 'pinvi.etl.definitions',
                repository: '__repository__',
                job_key: 'pinvi.etl.definitions:pinvi_outbox_watch_job',
                default_status: 'RUNNING',
                status: 'RUNNING',
                timezone: 'Asia/Seoul',
                cron: '*/15 * * * *',
                last_tick: null,
                next_tick_at: null,
                src_ver: '1',
                flags: { overdue: false, override: false },
                holds: [],
                allowed_actions: [],
              },
            ],
          },
          meta,
        },
      }),
  );

  const metric = (key: string, label: string, value: number | null, tone?: string) => ({
    key,
    label,
    value,
    unit: null,
    tone: tone ?? null,
  });
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/ops/panels',
    (route) =>
      route.fulfill({
        json: {
          data: {
            items: [
              {
                key: 'email_outbox',
                label: 'Email outbox',
                state: 'warning',
                checked_at: etlSummary.generated_at,
                metrics: [
                  metric('pending_backoff', 'backoff', 1),
                  metric('stuck_pending', 'stuck', 1, 'warning'),
                ],
                notes: ['stuck 기준 15분 · 최대 5회 · template 통계 24시간'],
                details: { template_stats: [{ template: 'verify_email', failure_rate: 0.3333 }] },
              },
              {
                key: 'telegram_outbox',
                label: 'Telegram outbox',
                state: 'ok',
                checked_at: etlSummary.generated_at,
                metrics: [metric('stuck_pending', 'stuck', 0)],
                notes: [],
                details: null,
              },
              {
                key: 'pii_retention',
                label: 'PII retention',
                state: 'ok',
                checked_at: etlSummary.generated_at,
                metrics: [metric('total_candidates', 'candidates', 10, 'info')],
                notes: ['dry-run · 사용자 30일 · 세션 30일'],
                details: null,
              },
              {
                key: 'audit_retention',
                label: 'Audit retention',
                state: 'unknown',
                checked_at: etlSummary.generated_at,
                metrics: [],
                notes: ['요약을 계산하지 못했습니다.'],
                details: null,
              },
              {
                key: 'location_log_archive',
                label: 'Location log archive',
                state: 'ok',
                checked_at: etlSummary.generated_at,
                metrics: [metric('pending_outbox_before_cutoff', 'pending outbox(cutoff 전)', 0)],
                notes: ['chain bridge 일치 · tail — · head —'],
                details: { purpose_stats: [{ purpose: 'nearby_attractions', total: 1 }] },
              },
            ],
          },
          meta: {
            ...meta,
            sources: [
              {
                name: 'panel:audit_retention',
                status: 'unavailable',
                checked_at: etlSummary.generated_at,
                reason: 'QUERY_FAILED',
              },
            ],
          },
        },
      }),
  );

  await page.goto('/admin/etl');
  await expect(page.getByRole('heading', { name: 'ETL' })).toBeVisible();
  const catalog = page.locator('[data-slot=dagster-catalog]');
  await expect(catalog).toContainText('pinvi.etl.definitions');
  await expect(catalog).toContainText('pinvi_outbox_watch_job');
  // 정적 등록부 대조(parity G9): 등록부 밖 live job 배지, 적재되지 않은 등록부 정의, Dagster 버전.
  await expect(catalog.locator('[data-slot=dagster-catalog-version]')).toContainText('1.13.24');
  await expect(catalog.locator('[data-slot=dagster-catalog-missing]')).toContainText(
    'pinvi_pii_retention_job',
  );
  await expect(catalog.locator('[data-slot=dagster-catalog-unregistered]')).toHaveCount(1);
  await expect(page.locator('[data-slot=schedule-board]')).toContainText(
    'pinvi_outbox_watch_schedule',
  );
  const panels = page.getByTestId('admin-etl-status-panels');
  const email = panels.locator('[data-slot=ops-status-panel][data-key=email_outbox]');
  await expect(email).toHaveAttribute('data-state', 'warning');
  await expect(
    email.locator('[data-slot=ops-status-panel-metric][data-key=stuck_pending]'),
  ).toHaveText('1');
  await expect(
    panels.locator('[data-slot=ops-status-panel][data-key=pii_retention]'),
  ).toContainText('10');
  await expect(
    panels.locator('[data-slot=ops-status-panel][data-key=audit_retention]'),
  ).toContainText('요약을 계산하지 못했습니다.');
  await expect(
    panels.locator('[data-slot=ops-status-panel][data-key=location_log_archive]'),
  ).toContainText('chain bridge 일치');
  await expect(page.getByTestId('admin-etl-kmap-dagster-status')).toContainText('정상');
  await expect(page.getByTestId('admin-etl-kmap-features')).toContainText('—');
  await expect(page.getByTestId('admin-etl-kmap-source-records')).toContainText('—');
  await expect(page.getByTestId('admin-etl-kmap-repositories')).toContainText('—');
  await expect(page.getByTestId('admin-etl-kmap-jobs')).toContainText('—');
  await expect(page.getByTestId('admin-etl-kmap-assets')).toContainText('—');
  await expect(page.getByTestId(`admin-etl-import-row-${jobId}`)).toBeVisible();
  await expect(page.getByTestId(`admin-etl-import-row-${jobId}`)).toContainText('1%');

  await page.getByTestId('admin-etl-import-status-filter').selectOption('failed');
  await expect(page.getByTestId(`admin-etl-import-row-${jobId}`)).toBeVisible();
  const lastUrl = new URL(seenJobUrls[seenJobUrls.length - 1]!);
  expect(lastUrl.searchParams.get('status')).toBe('failed');
});

test('Provider sync 페이지가 provider key와 job status 필터를 proxy query로 보낸다', async ({
  page,
}) => {
  const seenProviderUrls: string[] = [];
  const seenJobUrls: string[] = [];
  const seenCancelBodies: unknown[] = [];
  let reconciliationCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      seenProviderUrls.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [
              provider,
              providerSiblingOperation,
              providerLiteralNoneOperation,
              providerScopeRollup,
            ],
            total: 4,
            schedule_source_status: 'unavailable',
            schedule_source_errors: ['Dagster GraphQL unavailable'],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      seenJobUrls.push(route.request().url());
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [importJob, ...cancellationOverlayJobs],
            page_size: 50,
            next_cursor: null,
          },
        }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      seenCancelBodies.push(route.request().postDataJSON());
      await route.fulfill({
        status: 503,
        headers: {
          'Retry-After': '7',
          'Access-Control-Expose-Headers': 'Retry-After',
        },
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN',
            message: 'kor_travel_map import job cancel 서비스가 일시적으로 사용 불가합니다.',
            details: {
              status: 'in_progress',
              retryable: false,
              unresolved_member_count: 1,
              warnings: ['응답 유실로 취소 결과를 재조회해야 합니다.'],
            },
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      reconciliationCalls += 1;
      const status = reconciliationCalls === 1 ? 'in_progress' : 'retryable';
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            cancellation: {
              cancellation_id: cancellationId,
              status,
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'duplicate run',
              retryable: status === 'retryable',
              unresolved_member_count: 1,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await expect(page.getByRole('heading', { name: 'Provider sync' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '재호출 가능' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '다음 예약' })).toBeVisible();
  await expect(
    page.getByTestId('admin-provider-row-41-dataset_wide-op-value-kma_special_days_refresh'),
  ).toBeVisible();
  await expect(
    page.getByTestId('admin-provider-row-41-dataset_wide-op-value-kma_special_days_backfill'),
  ).toContainText('kma_special_days_backfill');
  await expect(page.getByTestId('admin-provider-row-41-dataset_wide-op-value-none')).toContainText(
    'none',
  );
  await expect(page.getByTestId('admin-provider-row-41-dataset_wide-op-null')).toContainText(
    'scope rollup',
  );
  await expect(page.getByTestId('admin-provider-schedule-source-warning')).toContainText(
    'Dagster GraphQL unavailable',
  );
  await expect(page.getByTestId(`admin-provider-job-row-${jobId}`)).toBeVisible();
  await expect(page.getByTestId(`admin-provider-job-row-${jobId}`)).toContainText('1%');
  await expect(
    page.getByTestId('admin-provider-job-cancel-55555555-5555-4555-8555-555555555555'),
  ).toBeDisabled();
  await expect(
    page.getByTestId('admin-provider-job-cancel-55555555-5555-4555-8555-555555555555'),
  ).toContainText('취소 진행 중');
  await expect(
    page.getByTestId('admin-provider-job-cancel-66666666-6666-4666-8666-666666666666'),
  ).toBeEnabled();
  await expect(
    page.getByTestId('admin-provider-job-cancel-66666666-6666-4666-8666-666666666666'),
  ).toContainText('취소 재시도');
  await expect(
    page.getByTestId('admin-provider-job-cancel-88888888-8888-4888-8888-888888888888'),
  ).toBeDisabled();
  await expect(
    page.getByTestId('admin-provider-job-cancel-99999999-9999-4999-8999-999999999999'),
  ).toBeDisabled();

  await page.getByTestId('admin-provider-sync-key').fill('kma');
  await page.getByTestId('admin-provider-sync-submit').click();
  await page.getByTestId('admin-provider-sync-job-status').selectOption('failed');
  await expect(
    page.getByTestId('admin-provider-row-41-dataset_wide-op-value-kma_special_days_refresh'),
  ).toBeVisible();

  const providerUrl = new URL(seenProviderUrls[seenProviderUrls.length - 1]!);
  const jobUrl = new URL(seenJobUrls[seenJobUrls.length - 1]!);
  expect(providerUrl.searchParams.get('key')).toBe('kma');
  expect(jobUrl.searchParams.get('status')).toBe('failed');

  await page.getByTestId('admin-provider-sync-job-status').selectOption('running');
  const providerCallsBeforeCancel = seenProviderUrls.length;
  const jobCallsBeforeCancel = seenJobUrls.length;
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toBeVisible();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('운영자가 중복 실행을 확인함');
  await page.getByTestId('admin-provider-job-cancel-map-reason').fill('duplicate run');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect(page.getByTestId('admin-provider-cancel-warning')).toContainText(
    'HTTP 503 · PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN',
  );
  await expect(page.getByTestId('admin-provider-cancel-warning')).toContainText('7초 후 조회 가능');
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeEnabled({
    timeout: 5_000,
  });
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText('취소 재시도');
  expect(reconciliationCalls).toBeGreaterThanOrEqual(2);
  expect(seenProviderUrls.length).toBeGreaterThan(providerCallsBeforeCancel);
  expect(seenJobUrls.length).toBeGreaterThan(jobCallsBeforeCancel);
  expect(seenCancelBodies).toEqual([
    {
      access_reason: '운영자가 중복 실행을 확인함',
      kor_travel_map_reason: 'duplicate run',
    },
  ]);
});

test('취소 422 거절은 polling과 행 잠금 없이 입력을 보존하고 재시도할 수 있다', async ({
  page,
}) => {
  let cancelCalls = 0;
  let detailCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      if (cancelCalls === 1) {
        await route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 'VALIDATION_ERROR',
              message: '취소 사유 형식이 올바르지 않습니다.',
            },
          }),
        });
        return;
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            requested_job_id: jobId,
            root_kind: 'import_job',
            root_id: jobId,
            cancellation_id: cancellationId,
            status: 'completed',
            requested_at: '2026-06-12T00:03:00+09:00',
            requested_by: 'service:pinvi',
            reason: '검증 오류 수정 후 재시도',
            retryable: false,
            unresolved_member_count: 0,
            warnings: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      detailCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            status: 'cancelled',
            cancellation: {
              cancellation_id: cancellationId,
              status: 'completed',
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: '검증 오류 수정 후 재시도',
              retryable: false,
              unresolved_member_count: 0,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  const reasonInput = page.getByTestId('admin-provider-job-cancel-reason');
  const mapReasonInput = page.getByTestId('admin-provider-job-cancel-map-reason');
  await expect(reasonInput).toHaveAttribute('maxlength', '500');
  await expect(mapReasonInput).toHaveAttribute('maxlength', '500');
  await reasonInput.fill('가'.repeat(500));
  await expect(page.getByTestId('admin-provider-job-cancel-reason-count')).toHaveText('500/500');
  await page.getByTestId('admin-provider-job-cancel-submit').click();

  await expect(page.getByTestId('admin-provider-sync-error')).toContainText(
    'HTTP 422 · VALIDATION_ERROR',
  );
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toBeVisible();
  await expect(reasonInput).toHaveValue('가'.repeat(500));
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeEnabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText('취소');
  await expect(page.getByTestId('admin-provider-cancel-warning')).toHaveCount(0);
  await page.waitForTimeout(2_200);
  expect(detailCalls).toBe(0);

  await reasonInput.fill('검증 오류 수정 후 재시도');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toHaveCount(0);
  await expect.poll(() => detailCalls).toBeGreaterThanOrEqual(1);
  expect(cancelCalls).toBe(2);
});

test('정확한 execution-not-found 404는 polling 없이 입력을 보존하고 재시도할 수 있다', async ({
  page,
}) => {
  let cancelCalls = 0;
  let detailCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'PIPELINE_EXECUTION_NOT_FOUND',
            message: '취소할 pipeline execution을 찾을 수 없습니다.',
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      detailCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: importJob }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  const reasonInput = page.getByTestId('admin-provider-job-cancel-reason');
  await reasonInput.fill('삭제된 execution 확인');
  await page.getByTestId('admin-provider-job-cancel-submit').click();

  await expect(page.getByTestId('admin-provider-sync-error')).toContainText(
    'HTTP 404 · PIPELINE_EXECUTION_NOT_FOUND',
  );
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toBeVisible();
  await expect(reasonInput).toHaveValue('삭제된 execution 확인');
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeEnabled();
  await expect(page.getByTestId('admin-provider-cancel-warning')).toHaveCount(0);
  await page.waitForTimeout(2_200);
  expect(detailCalls).toBe(0);

  await reasonInput.fill('목록 갱신 전 재확인');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect.poll(() => cancelCalls).toBe(2);
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toBeVisible();
  expect(detailCalls).toBe(0);
});

test('code가 다른 일반 404는 결과 미확정으로 잠그고 reconciliation한다', async ({ page }) => {
  let cancelCalls = 0;
  let detailCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'ROUTE_NOT_FOUND',
            message: '요청 경로를 찾을 수 없습니다.',
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      detailCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            cancellation: {
              cancellation_id: cancellationId,
              status: 'in_progress',
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'route drift outcome check',
              retryable: false,
              unresolved_member_count: 1,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('일반 404 결과 확인');
  await page.getByTestId('admin-provider-job-cancel-submit').click();

  await expect(page.getByTestId('admin-provider-cancel-warning')).toContainText(
    'HTTP 404 · ROUTE_NOT_FOUND',
  );
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toHaveCount(0);
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  expect(cancelCalls).toBe(1);
  await expect.poll(() => detailCalls).toBeGreaterThanOrEqual(2);
});

test('operator는 Provider 상태를 조회하지만 import job 취소 capability를 보지 못한다', async ({
  page,
}) => {
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/auth/me',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: { ...adminUser, roles: ['user', 'operator'], email: 'operator@example.com' },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await expect(page.getByTestId(`admin-provider-job-row-${jobId}`)).toBeVisible();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toHaveCount(0);
  await expect(page.getByTestId('admin-provider-job-cancel-panel')).toHaveCount(0);
});

test('취소 성공 뒤 stale 목록이 running이어도 fresh 상세 확인 전 guard를 해제하지 않는다', async ({
  page,
}) => {
  let providerCalls = 0;
  let listCalls = 0;
  let detailCalls = 0;
  let cancelCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      providerCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      listCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            requested_job_id: jobId,
            root_kind: 'import_job',
            root_id: jobId,
            cancellation_id: cancellationId,
            status: 'completed',
            requested_at: '2026-06-12T00:03:00+09:00',
            requested_by: 'service:pinvi',
            reason: 'duplicate run',
            retryable: false,
            unresolved_member_count: 0,
            warnings: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      detailCalls += 1;
      const completed = detailCalls >= 2;
      if (completed) await new Promise((resolve) => setTimeout(resolve, 500));
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            status: completed ? 'cancelled' : 'running',
            cancellation: completed
              ? {
                  cancellation_id: cancellationId,
                  status: 'completed',
                  requested_at: '2026-06-12T00:03:00+09:00',
                  requested_by: 'service:pinvi',
                  reason: 'duplicate run',
                  retryable: false,
                  unresolved_member_count: 0,
                }
              : null,
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('성공 응답 뒤 stale window 검증');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText('취소 완료');
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  expect(cancelCalls).toBe(1);
  expect(detailCalls).toBeGreaterThanOrEqual(2);
  expect(providerCalls).toBeGreaterThanOrEqual(2);
  expect(listCalls).toBeGreaterThanOrEqual(2);
});

test('브라우저 응답 유실은 blind retry 없이 detail/list/grid reconciliation을 잠근다', async ({
  page,
}) => {
  let providerCalls = 0;
  let listCalls = 0;
  let detailCalls = 0;
  let cancelCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      providerCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      listCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      await route.abort('failed');
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      detailCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            cancellation: {
              cancellation_id: cancellationId,
              status: 'in_progress',
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'transport lost',
              retryable: false,
              unresolved_member_count: 1,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('응답 유실 blind retry 방지');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect(page.getByTestId('admin-provider-cancel-warning')).toContainText(
    '취소 요청 응답을 확인하지 못했습니다',
  );
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  expect(cancelCalls).toBe(1);
  await expect.poll(() => detailCalls).toBeGreaterThanOrEqual(2);
  expect(providerCalls).toBeGreaterThanOrEqual(2);
  expect(listCalls).toBeGreaterThanOrEqual(2);
});

test('Pinvi 감사 실패 500도 terminal로 오인하지 않고 reconciliation을 잠근다', async ({ page }) => {
  let providerCalls = 0;
  let listCalls = 0;
  let detailCalls = 0;
  let cancelCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      providerCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      listCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ data: { items: [importJob], page_size: 50, next_cursor: null } }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: '취소 결과 감사 기록을 완료하지 못했습니다.',
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      detailCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            cancellation: {
              cancellation_id: cancellationId,
              status: 'in_progress',
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'audit result lost',
              retryable: false,
              unresolved_member_count: 1,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('감사 실패 뒤 blind retry 방지');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect(page.getByTestId('admin-provider-cancel-warning')).toContainText(
    'HTTP 500 · INTERNAL_ERROR',
  );
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  expect(cancelCalls).toBe(1);
  await expect.poll(() => detailCalls).toBeGreaterThanOrEqual(2);
  expect(providerCalls).toBeGreaterThanOrEqual(2);
  expect(listCalls).toBeGreaterThanOrEqual(2);
});

test('취소 reconciliation은 해당 job 행만 잠근다', async ({ page }) => {
  const otherJobId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const otherJob = {
    ...importJob,
    job_id: otherJobId,
    projected_job_id: otherJobId,
    status_url: `/v1/ops/pipeline/executions/import_job/${otherJobId}`,
  };
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: { items: [importJob, otherJob], page_size: 50, next_cursor: null },
        }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}/cancel`,
    async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN',
            message: '취소 결과를 확인해야 합니다.',
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${jobId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...importJob,
            cancellation: {
              cancellation_id: cancellationId,
              status: 'in_progress',
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'row-local guard',
              retryable: false,
              unresolved_member_count: 1,
            },
          },
        }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' &&
      url.pathname === `/admin/provider-sync/import-jobs/${otherJobId}/cancel`,
    async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN',
            message: '두 번째 취소 결과도 확인해야 합니다.',
          },
        }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${otherJobId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...otherJob,
            cancellation: {
              cancellation_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
              status: 'retryable',
              requested_at: '2026-06-12T00:04:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'second row guard',
              retryable: true,
              unresolved_member_count: 1,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await page.getByTestId(`admin-provider-job-cancel-${jobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('행 단위 잠금 검증');
  await page.getByTestId('admin-provider-job-cancel-submit').click();

  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  await expect(page.getByTestId(`admin-provider-job-cancel-${otherJobId}`)).toBeEnabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${otherJobId}`)).toContainText('취소');

  await page.getByTestId(`admin-provider-job-cancel-${otherJobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('두 번째 행 잠금 검증');
  await page.getByTestId('admin-provider-job-cancel-submit').click();

  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  await expect(page.getByTestId(`admin-provider-job-cancel-${otherJobId}`)).toBeEnabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${otherJobId}`)).toContainText(
    '취소 재시도',
  );
  const firstMessage = page.locator(`[data-reconciliation-job-id="${jobId}"]`);
  const secondMessage = page.locator(`[data-reconciliation-job-id="${otherJobId}"]`);
  await expect(firstMessage).not.toContainText('retryable 상태가 확인되어');
  await expect(secondMessage).toContainText('retryable 상태가 확인되어');
});

test('job status 전환 placeholder에서는 stale 행 취소를 잠근다', async ({ page }) => {
  let releaseFailedStatus: (() => void) | undefined;
  const failedStatusGate = new Promise<void>((resolve) => {
    releaseFailedStatus = resolve;
  });
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      const status = new URL(route.request().url()).searchParams.get('status');
      if (status === 'failed') await failedStatusGate;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: status === 'failed' ? [] : [importJob],
            page_size: 50,
            next_cursor: null,
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeEnabled();
  await page.getByTestId('admin-provider-sync-job-status').selectOption('failed');
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toBeDisabled();
  await expect(page.getByTestId(`admin-provider-job-cancel-${jobId}`)).toContainText(
    '상태 확인 중',
  );
  releaseFailedStatus?.();
  await expect(page.getByTestId(`admin-provider-job-row-${jobId}`)).not.toBeVisible();
});

test('cursor 페이지네이션으로 50개 이후 job도 조회하고 취소한다', async ({ page }) => {
  const lateJobId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const firstPageJobs = Array.from({ length: 50 }, (_, index) => {
    const id = `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
    return {
      ...importJob,
      job_id: id,
      projected_job_id: id,
      status_url: `/v1/ops/pipeline/executions/import_job/${id}`,
    };
  });
  const lateJob = {
    ...importJob,
    job_id: lateJobId,
    projected_job_id: lateJobId,
    status_url: `/v1/ops/pipeline/executions/import_job/${lateJobId}`,
  };
  const seenCursors: Array<string | null> = [];
  let releaseSecondPage: (() => void) | undefined;
  const secondPageGate = new Promise<void>((resolve) => {
    releaseSecondPage = resolve;
  });
  let cancelCalls = 0;
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync',
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: [provider],
            total: 1,
            schedule_source_status: 'ok',
            schedule_source_errors: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) => url.port === '12801' && url.pathname === '/admin/provider-sync/import-jobs',
    async (route) => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor');
      seenCursors.push(cursor);
      if (cursor === 'cursor-2') await secondPageGate;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            items: cursor === 'cursor-2' ? [lateJob] : firstPageJobs,
            page_size: 50,
            next_cursor: cursor === 'cursor-2' ? null : 'cursor-2',
          },
        }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' &&
      url.pathname === `/admin/provider-sync/import-jobs/${lateJobId}/cancel`,
    async (route) => {
      cancelCalls += 1;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            requested_job_id: lateJobId,
            root_kind: 'import_job',
            root_id: lateJobId,
            cancellation_id: cancellationId,
            status: 'completed',
            requested_at: '2026-06-12T00:03:00+09:00',
            requested_by: 'service:pinvi',
            reason: 'late page cancel',
            retryable: false,
            unresolved_member_count: 0,
            warnings: [],
          },
        }),
      });
    },
  );
  await page.route(
    (url) =>
      url.port === '12801' && url.pathname === `/admin/provider-sync/import-jobs/${lateJobId}`,
    async (route) => {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ...lateJob,
            status: 'cancelled',
            cancellation: {
              cancellation_id: cancellationId,
              status: 'completed',
              requested_at: '2026-06-12T00:03:00+09:00',
              requested_by: 'service:pinvi',
              reason: 'late page cancel',
              retryable: false,
              unresolved_member_count: 0,
            },
          },
        }),
      });
    },
  );

  await page.goto('/admin/provider-sync');
  await expect(page.getByTestId('admin-provider-jobs-page')).toContainText('1 페이지');
  await page.getByTestId('admin-provider-jobs-next').click();
  await expect(page.getByTestId('admin-provider-jobs-next')).toBeDisabled();
  await expect(page.getByTestId('admin-provider-jobs-prev')).toBeDisabled();
  await expect(
    page.getByTestId(`admin-provider-job-cancel-${firstPageJobs[0]!.job_id}`),
  ).toBeDisabled();
  releaseSecondPage?.();
  await expect(page.getByTestId('admin-provider-jobs-page')).toContainText('2 페이지');
  await expect(page.getByTestId(`admin-provider-job-row-${lateJobId}`)).toBeVisible();
  expect(seenCursors.filter((cursor) => cursor === 'cursor-2')).toHaveLength(1);

  await page.getByTestId(`admin-provider-job-cancel-${lateJobId}`).click();
  await page.getByTestId('admin-provider-job-cancel-reason').fill('50개 이후 job 취소 검증');
  await page.getByTestId('admin-provider-job-cancel-submit').click();
  await expect(page.getByTestId('admin-provider-sync-mutation-notice')).toContainText(lateJobId);
  expect(cancelCalls).toBe(1);

  await page.getByTestId('admin-provider-jobs-prev').click();
  await expect(page.getByTestId('admin-provider-jobs-page')).toContainText('1 페이지');
});
