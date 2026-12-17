import { z } from 'zod';
import { Iso8601Schema, NonNegativeDecimalStringSchema } from './common';
import { FeatureIdSchema, WeatherMetricSchema } from './feature';
import {
  ContentModerationActionRequestSchema,
  ContentReportListResponseSchema,
  ContentReportRecordSchema,
  ContentReportStatusSchema,
  ContentReportTargetTypeSchema,
} from './moderation';
import { AttachmentLibraryItemSchema, AvatarApplyRequestSchema } from './storage';
import { TripPrimaryRegionSourceSchema, TripStatusSchema, TripVisibilitySchema } from './trip';

const AdminJsonObjectSchema = z.record(z.string(), z.unknown());

/** `docs/api/admin.md` §6.4 — 목록 응답은 PII 마스킹. */
export const AdminUserSummarySchema = z.object({
  user_id: z.string().uuid(),
  email_masked: z.string(),
  nickname: z.string().nullable(),
  status: z.enum([
    'pending_verification',
    'pending_profile',
    'active',
    'disabled',
    'pending_delete',
    'deleted',
  ]),
  roles: z.array(z.enum(['user', 'admin', 'operator', 'cpo'])),
  email_verified_at: Iso8601Schema.nullable(),
  created_at: Iso8601Schema,
});
export type AdminUserSummary = z.infer<typeof AdminUserSummarySchema>;

export const AdminRoleSchema = z.enum(['user', 'admin', 'operator', 'cpo']);
export type AdminRole = z.infer<typeof AdminRoleSchema>;

export const MutableAdminRoleSchema = z.enum(['admin', 'operator', 'cpo']);
export type MutableAdminRole = z.infer<typeof MutableAdminRoleSchema>;

/** admin_audit_log 항목 — chain hash + occurred_at. */
export const AdminAuditEntrySchema = z.object({
  log_id: z.number().int(),
  actor_user_id: z.string().uuid(),
  action: z.string(),
  resource_type: z.string(),
  resource_id: z.string().nullable(),
  access_reason: z.string().nullable(),
  target_pii_fields: z.array(z.string()).nullable(),
  prev_hash: z.string(),
  content_hash: z.string(),
  occurred_at: Iso8601Schema,
});
export type AdminAuditEntry = z.infer<typeof AdminAuditEntrySchema>;

/** location_access_log CPO 조회 — 좌표는 4자리 mask. */
export const AdminLocationAuditEntrySchema = z.object({
  log_id: z.number().int(),
  user_id: z.string().uuid(),
  occurred_at: Iso8601Schema,
  endpoint: z.string(),
  purpose: z.string(),
  lat_masked: z.string().nullable(),
  lng_masked: z.string().nullable(),
  request_id: z.string().uuid(),
  ip_hash: z.string(),
  prev_hash: z.string(),
  content_hash: z.string(),
});
export type AdminLocationAuditEntry = z.infer<typeof AdminLocationAuditEntrySchema>;

/** app.api_call_log read-only 행. */
export const AdminApiCallEntrySchema = z.object({
  /** `ops_console.ops_call_log.call_id`(`c_<hex>`, common ops console §4.8). */
  log_id: z.string(),
  provider: z.string(),
  endpoint: z.string(),
  status_code: z.number().int().nullable(),
  latency_ms: z.number().int().nullable(),
  error_class: z.string().nullable(),
  error_message: z.string().nullable(),
  /** UUID v4/v7 또는 ULID(openapi M4.1). */
  request_id: z.string().nullable(),
  occurred_at: Iso8601Schema,
});
export type AdminApiCallEntry = z.infer<typeof AdminApiCallEntrySchema>;

/** `/admin/stats/overview` — Pinvi app-owned 지표. */
export const AdminStatsSeriesBucketSchema = z.object({
  bucket_start: Iso8601Schema,
  users_created: z.number().int().default(0),
  trips_created: z.number().int().default(0),
  api_calls: z.number().int().default(0),
  api_failures: z.number().int().default(0),
});
export type AdminStatsSeriesBucket = z.infer<typeof AdminStatsSeriesBucketSchema>;

export const AdminStatsLoadSnapshotSchema = z.object({
  cpu_count: z.number().int().nullable().default(null),
  load_1m: z.number().nullable().default(null),
  load_5m: z.number().nullable().default(null),
  load_15m: z.number().nullable().default(null),
});
export type AdminStatsLoadSnapshot = z.infer<typeof AdminStatsLoadSnapshotSchema>;

export const AdminStatsCapacitySnapshotSchema = z.object({
  attachments_total_bytes: z.number().int().default(0),
  attachments_count: z.number().int().default(0),
  trip_attachment_quota_bytes: z.number().int().nullable().default(null),
  user_attachment_quota_bytes: z.number().int().nullable().default(null),
  attachment_max_upload_bytes: z.number().int().nullable().default(null),
  avatar_max_upload_bytes: z.number().int().nullable().default(null),
  users_with_quota_override: z.number().int().default(0),
  disk_total_bytes: z.number().int().nullable().default(null),
  disk_used_bytes: z.number().int().nullable().default(null),
  disk_free_bytes: z.number().int().nullable().default(null),
});
export type AdminStatsCapacitySnapshot = z.infer<typeof AdminStatsCapacitySnapshotSchema>;

export const AdminStatsOverviewSchema = z.object({
  generated_at: Iso8601Schema,
  users_total: z.number().int(),
  users_24h: z.number().int(),
  users_pending_verification: z.number().int(),
  trips_total: z.number().int(),
  trips_active: z.number().int(),
  pois_total: z.number().int(),
  email_queue_pending: z.number().int(),
  api_calls_24h: z.number().int(),
  api_calls_failed_24h: z.number().int(),
  api_failure_rate_pct: z.number(),
  api_latency_p95_ms: z.number().int().nullable().default(null),
  features_by_kind: z.record(z.string(), z.number().int()).default({}),
  etl_last_24h: z
    .object({
      success: z.number().int(),
      failed: z.number().int(),
    })
    .default({ success: 0, failed: 0 }),
  series_24h: z.array(AdminStatsSeriesBucketSchema).default([]),
  load: AdminStatsLoadSnapshotSchema.default({
    cpu_count: null,
    load_1m: null,
    load_5m: null,
    load_15m: null,
  }),
  capacity: AdminStatsCapacitySnapshotSchema.default({
    attachments_total_bytes: 0,
    attachments_count: 0,
    trip_attachment_quota_bytes: null,
    user_attachment_quota_bytes: null,
    attachment_max_upload_bytes: null,
    avatar_max_upload_bytes: null,
    users_with_quota_override: 0,
    disk_total_bytes: null,
    disk_used_bytes: null,
    disk_free_bytes: null,
  }),
});
export type AdminStatsOverview = z.infer<typeof AdminStatsOverviewSchema>;

export const AdminSystemStatusSchema = z.enum(['ok', 'degraded', 'down', 'unknown']);
export type AdminSystemStatus = z.infer<typeof AdminSystemStatusSchema>;

export const AdminSystemServiceStatusSchema = z.object({
  key: z.string(),
  label: z.string(),
  status: AdminSystemStatusSchema,
  message: z.string().nullable().default(null),
  latency_ms: z.number().int().nullable().default(null),
});
export type AdminSystemServiceStatus = z.infer<typeof AdminSystemServiceStatusSchema>;

export const AdminSystemSummarySchema = z.object({
  generated_at: Iso8601Schema,
  services: z.array(AdminSystemServiceStatusSchema),
});
export type AdminSystemSummary = z.infer<typeof AdminSystemSummarySchema>;

export const AdminDockerContainerStatusSchema = z.object({
  container_id: z.string(),
  name: z.string(),
  image: z.string(),
  state: z.string(),
  status: z.string(),
  health: z.string().nullable().default(null),
  compose_project: z.string().nullable().default(null),
  compose_service: z.string().nullable().default(null),
});
export type AdminDockerContainerStatus = z.infer<typeof AdminDockerContainerStatusSchema>;

export const AdminSystemDetailSchema = z.object({
  generated_at: Iso8601Schema,
  dependencies: z.array(AdminSystemServiceStatusSchema),
  docker: AdminSystemServiceStatusSchema,
  containers: z.array(AdminDockerContainerStatusSchema).default([]),
});
export type AdminSystemDetail = z.infer<typeof AdminSystemDetailSchema>;

export const AdminEtlDefinitionAssetSchema = z.object({
  key: z.string(),
  group_name: z.string().nullable().default(null),
  description: z.string().nullable().default(null),
});
export type AdminEtlDefinitionAsset = z.infer<typeof AdminEtlDefinitionAssetSchema>;

export const AdminEtlDefinitionJobSchema = z.object({
  name: z.string(),
  trigger: z.string(),
  description: z.string().nullable().default(null),
  asset_keys: z.array(z.string()).default([]),
});
export type AdminEtlDefinitionJob = z.infer<typeof AdminEtlDefinitionJobSchema>;

export const AdminEtlDefinitionScheduleSchema = z.object({
  name: z.string(),
  job_name: z.string(),
  cron_schedule: z.string(),
  execution_timezone: z.string().nullable().default(null),
  status: z.string().default('configured'),
});
export type AdminEtlDefinitionSchedule = z.infer<typeof AdminEtlDefinitionScheduleSchema>;

export const AdminEtlDefinitionSensorSchema = z.object({
  name: z.string(),
  job_name: z.string().nullable().default(null),
  status: z.string().default('configured'),
});
export type AdminEtlDefinitionSensor = z.infer<typeof AdminEtlDefinitionSensorSchema>;

export const AdminEmailOutboxTemplateSummarySchema = z.object({
  template: z.string(),
  total: z.number().int().default(0),
  pending: z.number().int().default(0),
  sent: z.number().int().default(0),
  delivered: z.number().int().default(0),
  delivery_delayed: z.number().int().default(0),
  failed: z.number().int().default(0),
  bounced: z.number().int().default(0),
  complained: z.number().int().default(0),
  suppressed: z.number().int().default(0),
  failure_count: z.number().int().default(0),
  failure_rate: z.number().default(0),
});
export type AdminEmailOutboxTemplateSummary = z.infer<typeof AdminEmailOutboxTemplateSummarySchema>;

export const AdminEmailOutboxSummarySchema = z.object({
  total: z.number().int().default(0),
  pending_total: z.number().int().default(0),
  pending_due: z.number().int().default(0),
  pending_backoff: z.number().int().default(0),
  stuck_pending: z.number().int().default(0),
  failed: z.number().int().default(0),
  bounced: z.number().int().default(0),
  complained: z.number().int().default(0),
  suppressed: z.number().int().default(0),
  delivery_delayed: z.number().int().default(0),
  retry_exhausted: z.number().int().default(0),
  oldest_pending_scheduled_at: Iso8601Schema.nullable().default(null),
  stuck_threshold_minutes: z.number().int(),
  max_attempts: z.number().int(),
  template_window_hours: z.number().int(),
  template_stats: z.array(AdminEmailOutboxTemplateSummarySchema).default([]),
});
export type AdminEmailOutboxSummary = z.infer<typeof AdminEmailOutboxSummarySchema>;

export const AdminEmailDeliverabilityCheckSchema = z.object({
  key: z.string(),
  label: z.string(),
  status: z.enum(['ok', 'warn', 'error', 'unknown']),
  message: z.string().nullable().default(null),
});
export type AdminEmailDeliverabilityCheck = z.infer<typeof AdminEmailDeliverabilityCheckSchema>;

export const AdminEmailDeliverabilityDomainSchema = z.object({
  from_email: z.string(),
  from_domain: z.string().nullable().default(null),
  domain_status: z.string().nullable().default(null),
  sending_capability: z.string().nullable().default(null),
  domain_matched: z.boolean().nullable().default(null),
  domains_checked: z.number().int().default(0),
  error_class: z.string().nullable().default(null),
});
export type AdminEmailDeliverabilityDomain = z.infer<typeof AdminEmailDeliverabilityDomainSchema>;

export const AdminEmailDeliverabilityWebhookSchema = z.object({
  signature_configured: z.boolean(),
  unsigned_allowed: z.boolean(),
  latest_processed_at: Iso8601Schema.nullable().default(null),
  recent_events: z.record(z.string(), z.number().int()).default({}),
});
export type AdminEmailDeliverabilityWebhook = z.infer<typeof AdminEmailDeliverabilityWebhookSchema>;

export const AdminEmailDeliverabilitySuppressionSchema = z.object({
  active_suppressions: z.number().int().default(0),
  released_suppressions: z.number().int().default(0),
  users_by_email_status: z.record(z.string(), z.number().int()).default({}),
});
export type AdminEmailDeliverabilitySuppression = z.infer<
  typeof AdminEmailDeliverabilitySuppressionSchema
>;

export const AdminEmailDeliverabilityQueueSchema = z.object({
  pending: z.number().int().default(0),
  sent: z.number().int().default(0),
  delivered: z.number().int().default(0),
  delivery_delayed: z.number().int().default(0),
  bounced: z.number().int().default(0),
  complained: z.number().int().default(0),
  suppressed: z.number().int().default(0),
  failed: z.number().int().default(0),
});
export type AdminEmailDeliverabilityQueue = z.infer<typeof AdminEmailDeliverabilityQueueSchema>;

export const AdminEmailDeliverabilitySchema = z.object({
  generated_at: Iso8601Schema,
  status: z.enum(['ok', 'degraded', 'unknown']),
  resend_api_configured: z.boolean(),
  console_mode: z.boolean(),
  domain: AdminEmailDeliverabilityDomainSchema,
  webhook: AdminEmailDeliverabilityWebhookSchema,
  suppression: AdminEmailDeliverabilitySuppressionSchema,
  queue: AdminEmailDeliverabilityQueueSchema,
  checks: z.array(AdminEmailDeliverabilityCheckSchema).default([]),
});
export type AdminEmailDeliverability = z.infer<typeof AdminEmailDeliverabilitySchema>;

export const AdminTelegramOutboxCategorySummarySchema = z.object({
  category: z.string(),
  total: z.number().int().default(0),
  pending: z.number().int().default(0),
  sent: z.number().int().default(0),
  skipped: z.number().int().default(0),
  failed: z.number().int().default(0),
  retry_exhausted: z.number().int().default(0),
  retry_exhausted_rate: z.number().default(0),
});
export type AdminTelegramOutboxCategorySummary = z.infer<
  typeof AdminTelegramOutboxCategorySummarySchema
>;

export const AdminTelegramOutboxSummarySchema = z.object({
  total: z.number().int().default(0),
  pending_total: z.number().int().default(0),
  pending_due: z.number().int().default(0),
  pending_backoff: z.number().int().default(0),
  stuck_pending: z.number().int().default(0),
  sent: z.number().int().default(0),
  skipped: z.number().int().default(0),
  failed: z.number().int().default(0),
  retry_exhausted: z.number().int().default(0),
  oldest_pending_scheduled_at: Iso8601Schema.nullable().default(null),
  stuck_threshold_minutes: z.number().int(),
  max_attempts: z.number().int(),
  category_window_hours: z.number().int(),
  category_stats: z.array(AdminTelegramOutboxCategorySummarySchema).default([]),
});
export type AdminTelegramOutboxSummary = z.infer<typeof AdminTelegramOutboxSummarySchema>;

export const AdminPiiRetentionSummarySchema = z.object({
  dry_run: z.boolean().default(true),
  generated_at: Iso8601Schema,
  user_pii_cutoff: Iso8601Schema,
  session_cutoff: Iso8601Schema,
  user_pii_grace_days: z.number().int(),
  session_grace_days: z.number().int(),
  total_candidates: z.number().int().default(0),
  deleted_user_pii_candidates: z.number().int().default(0),
  deleted_user_oauth_identity_candidates: z.number().int().default(0),
  excluded_privileged_deleted_users: z.number().int().default(0),
  expired_signup_verifications: z.number().int().default(0),
  expired_password_reset_tokens: z.number().int().default(0),
  old_revoked_sessions: z.number().int().default(0),
  old_expired_sessions: z.number().int().default(0),
  expired_oauth_login_states: z.number().int().default(0),
  expired_mobile_oauth_exchanges: z.number().int().default(0),
});
export type AdminPiiRetentionSummary = z.infer<typeof AdminPiiRetentionSummarySchema>;

export const AdminAuditRetentionSummarySchema = z.object({
  dry_run: z.boolean().default(true),
  generated_at: Iso8601Schema,
  audit_cutoff: Iso8601Schema,
  audit_retention_days: z.number().int(),
  policy: z.literal('append_only_cold_storage').default('append_only_cold_storage'),
  admin_audit_pii_over_retention: z.number().int().default(0),
});
export type AdminAuditRetentionSummary = z.infer<typeof AdminAuditRetentionSummarySchema>;

export const AdminLocationLogArchivePurposeSummarySchema = z.object({
  purpose: z.string(),
  total: z.number().int().default(0),
});
export type AdminLocationLogArchivePurposeSummary = z.infer<
  typeof AdminLocationLogArchivePurposeSummarySchema
>;

export const AdminLocationLogArchiveSummarySchema = z.object({
  dry_run: z.boolean().default(true),
  generated_at: Iso8601Schema,
  archive_cutoff: Iso8601Schema,
  location_retention_months: z.number().int(),
  total_candidates: z.number().int().default(0),
  oldest_candidate_at: Iso8601Schema.nullable().default(null),
  newest_candidate_at: Iso8601Schema.nullable().default(null),
  archive_tail_log_id: z.number().int().nullable().default(null),
  active_head_log_id: z.number().int().nullable().default(null),
  active_rows_after_cutoff: z.number().int().default(0),
  chain_bridge_required: z.boolean().default(false),
  bridge_anchor_matches: z.boolean().nullable().default(null),
  pending_outbox_total: z.number().int().default(0),
  pending_outbox_before_cutoff: z.number().int().default(0),
  archive_blocked_by_pending_outbox: z.boolean().default(false),
  oldest_pending_outbox_at: Iso8601Schema.nullable().default(null),
  purpose_stats: z.array(AdminLocationLogArchivePurposeSummarySchema).default([]),
});
export type AdminLocationLogArchiveSummary = z.infer<typeof AdminLocationLogArchiveSummarySchema>;

export const AdminRetentionRunStatusSchema = z.enum([
  'dry_run',
  'approved',
  'revoked',
  'executing',
  'completed',
  'failed',
  'rolled_back',
]);
export type AdminRetentionRunStatus = z.infer<typeof AdminRetentionRunStatusSchema>;

// ADR-083 — 탈퇴 회원 콘텐츠·메일 발송·동의/권리 요청 기록·위치 확인자료 아카이브의 파기 후보 수.
export const AdminRecordRetentionSummarySchema = z.object({
  dry_run: z.boolean().default(true),
  generated_at: Iso8601Schema,
  email_cutoff: Iso8601Schema,
  consent_cutoff: Iso8601Schema,
  dsr_cutoff: Iso8601Schema,
  location_purge_cutoff: Iso8601Schema,
  email_retention_days: z.number().int(),
  consent_retention_months: z.number().int(),
  dsr_retention_months: z.number().int(),
  location_purge_months: z.number().int(),
  total_candidates: z.number().int().default(0),
  withdrawn_users: z.number().int().default(0),
  withdrawn_users_not_yet_anonymized: z.number().int().default(0),
  withdrawn_trips_to_inactive_heir: z.number().int().default(0),
  withdrawn_trips_held: z.number().int().default(0),
  withdrawn_trash_attachments: z.number().int().default(0),
  withdrawn_shared_pois_kept: z.number().int().default(0),
  withdrawn_shared_attachments_kept: z.number().int().default(0),
  withdrawn_share_links: z.number().int().default(0),
  withdrawn_trips_to_transfer: z.number().int().default(0),
  withdrawn_trips_to_trash: z.number().int().default(0),
  withdrawn_memberships: z.number().int().default(0),
  withdrawn_comments: z.number().int().default(0),
  withdrawn_telegram_targets: z.number().int().default(0),
  withdrawn_mcp_tokens: z.number().int().default(0),
  expired_email_queue: z.number().int().default(0),
  email_token_payloads: z.number().int().default(0),
  expired_consent_events: z.number().int().default(0),
  expired_user_consents: z.number().int().default(0),
  expired_dsr_requests: z.number().int().default(0),
  expired_location_archive: z.number().int().default(0),
});
export type AdminRecordRetentionSummary = z.infer<typeof AdminRecordRetentionSummarySchema>;

export const AdminRetentionRunSchema = z.object({
  run_id: z.string().uuid(),
  mode: z.enum(['dry_run', 'execute']),
  scope: z.enum(['all', 'pii', 'location']),
  status: AdminRetentionRunStatusSchema,
  candidate_snapshot: AdminJsonObjectSchema.default({}),
  result: AdminJsonObjectSchema.default({}),
  kill_switch_enabled: z.boolean().default(false),
  access_reason: z.string(),
  // 예약 자동 파기(ADR-083)는 관리자가 없다 — trigger='schedule'이면 null이고 schedule_date(KST)가 있다.
  actor_user_id: z.string().uuid().nullable().default(null),
  trigger: z.enum(['admin', 'schedule']).default('admin'),
  schedule_date: z.string().nullable().default(null),
  // 예약 dry-run 영수증의 관리자 승인(ADR-083) — 승인 24시간 뒤부터 예약 실행이 실제로 지운다.
  approved_by_user_id: z.string().uuid().nullable().default(null),
  approved_at: Iso8601Schema.nullable().default(null),
  approval_revoked_at: Iso8601Schema.nullable().default(null),
  approval_revoked_reason: z.string().nullable().default(null),
  approval_revoked_by_user_id: z.string().uuid().nullable().default(null),
  error_message: z.string().nullable().default(null),
  started_at: Iso8601Schema.nullable().default(null),
  completed_at: Iso8601Schema.nullable().default(null),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminRetentionRun = z.infer<typeof AdminRetentionRunSchema>;

export const AdminRetentionSummarySchema = z.object({
  generated_at: Iso8601Schema,
  execute_enabled: z.boolean(),
  confirm_phrase: z.string(),
  pii_retention: AdminPiiRetentionSummarySchema,
  audit_retention: AdminAuditRetentionSummarySchema,
  location_log_archive: AdminLocationLogArchiveSummarySchema,
  record_retention: AdminRecordRetentionSummarySchema.nullable().default(null),
  auto_execute_enabled: z.boolean().default(false),
  schedule_approved_at: Iso8601Schema.nullable().default(null),
  latest_runs: z.array(AdminRetentionRunSchema).default([]),
});
export type AdminRetentionSummary = z.infer<typeof AdminRetentionSummarySchema>;

export const AdminRetentionApproveRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminRetentionApproveRequest = z.infer<typeof AdminRetentionApproveRequestSchema>;

export const AdminRetentionRevokeRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminRetentionRevokeRequest = z.infer<typeof AdminRetentionRevokeRequestSchema>;

export const AdminRetentionDryRunRequestSchema = z.object({
  scope: z.enum(['all', 'pii', 'location']).default('all'),
  access_reason: z.string().min(1).max(500),
});
export type AdminRetentionDryRunRequest = z.infer<typeof AdminRetentionDryRunRequestSchema>;

export const AdminRetentionExecuteRequestSchema = z.object({
  scope: z.enum(['all', 'pii', 'location']).default('all'),
  access_reason: z.string().min(1).max(500),
  // `<설정 확인 문구> <dry_run_id 앞 8자리>` — 24시간 안 같은 범위 dry-run을 가리켜야 실행된다(ADR-083).
  confirm_phrase: z.string().min(1).max(120),
  dry_run_id: z.string().uuid(),
});
export type AdminRetentionExecuteRequest = z.infer<typeof AdminRetentionExecuteRequestSchema>;

export const AdminRetentionRunListResponseSchema = z.object({
  items: z.array(AdminRetentionRunSchema).default([]),
  page_size: z.number().int(),
});
export type AdminRetentionRunListResponse = z.infer<typeof AdminRetentionRunListResponseSchema>;

export const AdminDagsterJobSummarySchema = z.object({
  name: z.string(),
  is_job: z.boolean().default(true),
});
export type AdminDagsterJobSummary = z.infer<typeof AdminDagsterJobSummarySchema>;

const AdminDagsterTickSummarySchema = z.object({
  status: z.string(),
  timestamp: z.number().nullable().default(null),
});

export const AdminDagsterScheduleSummarySchema = z.object({
  name: z.string(),
  job_name: z.string().nullable().default(null),
  cron_schedule: z.string().nullable().default(null),
  execution_timezone: z.string().nullable().default(null),
  status: z.string().nullable().default(null),
  last_tick: AdminDagsterTickSummarySchema.nullable().default(null),
});
export type AdminDagsterScheduleSummary = z.infer<typeof AdminDagsterScheduleSummarySchema>;

export const AdminDagsterSensorSummarySchema = z.object({
  name: z.string(),
  status: z.string().nullable().default(null),
  last_tick: AdminDagsterTickSummarySchema.nullable().default(null),
});
export type AdminDagsterSensorSummary = z.infer<typeof AdminDagsterSensorSummarySchema>;

export const AdminDagsterRepositorySummarySchema = z.object({
  name: z.string(),
  location_name: z.string().nullable().default(null),
  jobs: z.array(AdminDagsterJobSummarySchema).default([]),
  schedules: z.array(AdminDagsterScheduleSummarySchema).default([]),
  sensors: z.array(AdminDagsterSensorSummarySchema).default([]),
  asset_count: z.number().int().default(0),
  asset_groups: z.array(z.string()).default([]),
});
export type AdminDagsterRepositorySummary = z.infer<typeof AdminDagsterRepositorySummarySchema>;

export const AdminDagsterRunSummarySchema = z.object({
  run_id: z.string(),
  status: z.string(),
  job_name: z.string().nullable().default(null),
  start_time: z.number().nullable().default(null),
  end_time: z.number().nullable().default(null),
  update_time: z.number().nullable().default(null),
  tags: z.record(z.string(), z.unknown()).default({}),
});
export type AdminDagsterRunSummary = z.infer<typeof AdminDagsterRunSummarySchema>;

export const AdminPinviEtlSummarySchema = z.object({
  status: AdminSystemStatusSchema,
  message: z.string().nullable().default(null),
  latency_ms: z.number().int().nullable().default(null),
  checked_at: Iso8601Schema.nullable().default(null),
  dagster_version: z.string().nullable().default(null),
  dagster_webserver_version: z.string().nullable().default(null),
  dagster_graphql_version: z.string().nullable().default(null),
  repository_count: z.number().int().nullable().default(null),
  job_count: z.number().int().nullable().default(null),
  asset_count: z.number().int().nullable().default(null),
  schedule_count: z.number().int().nullable().default(null),
  sensor_count: z.number().int().nullable().default(null),
  repositories: z.array(AdminDagsterRepositorySummarySchema).default([]),
  recent_runs: z.array(AdminDagsterRunSummarySchema).default([]),
  assets: z.array(AdminEtlDefinitionAssetSchema).default([]),
  jobs: z.array(AdminEtlDefinitionJobSchema).default([]),
  schedules: z.array(AdminEtlDefinitionScheduleSchema).default([]),
  sensors: z.array(AdminEtlDefinitionSensorSchema).default([]),
  email_outbox: AdminEmailOutboxSummarySchema.nullable().default(null),
  telegram_outbox: AdminTelegramOutboxSummarySchema.nullable().default(null),
  pii_retention: AdminPiiRetentionSummarySchema.nullable().default(null),
  audit_retention: AdminAuditRetentionSummarySchema.nullable().default(null),
  location_log_archive: AdminLocationLogArchiveSummarySchema.nullable().default(null),
});
export type AdminPinviEtlSummary = z.infer<typeof AdminPinviEtlSummarySchema>;

const AdminProviderLinkSchema = z.object({
  rel: z.string(),
  href: z.string(),
  label: z.string().nullable().default(null),
});
const AdminProviderLinksSchema = z.union([AdminJsonObjectSchema, z.array(AdminProviderLinkSchema)]);

export const AdminOperationStateSchema = z.enum([
  'queued',
  'running',
  'done',
  'failed',
  'cancelled',
]);
export type AdminOperationState = z.infer<typeof AdminOperationStateSchema>;

export const AdminProviderCancellationSummarySchema = z.object({
  cancellation_id: z.string().uuid(),
  status: z.enum(['in_progress', 'retryable', 'completed', 'failed']),
  requested_at: Iso8601Schema,
  requested_by: z.string(),
  reason: z.string().nullable().default(null),
  retryable: z.boolean(),
  unresolved_member_count: z.number().int().nonnegative(),
});
export type AdminProviderCancellationSummary = z.infer<
  typeof AdminProviderCancellationSummarySchema
>;

export const AdminProviderImportJobRecordSchema = z.object({
  job_id: z.string().uuid(),
  kind: z.literal('import_job'),
  status: AdminOperationStateSchema,
  progress: z.number().int().min(0).max(100).nullable().default(null),
  projected_job_id: z.string().uuid(),
  projected_job_kind: z.string(),
  projected_job_status: AdminOperationStateSchema,
  projected_job_progress: z.number().int().min(0).max(100),
  projected_job_load_batch_id: z.string().uuid().nullable().default(null),
  projected_job_parent_job_id: z.string().uuid().nullable().default(null),
  cancellation: AdminProviderCancellationSummarySchema.nullable().default(null),
  payload: AdminJsonObjectSchema.default({}),
  status_url: z.string().nullable().default(null),
  current_stage: z.string().nullable().default(null),
  error_message: z.string().nullable().default(null),
  created_at: Iso8601Schema,
  started_at: Iso8601Schema.nullable().default(null),
  finished_at: Iso8601Schema.nullable().default(null),
  links: AdminProviderLinksSchema.default([]),
});
export type AdminProviderImportJobRecord = z.infer<typeof AdminProviderImportJobRecordSchema>;

export const AdminProviderImportJobsResponseSchema = z.object({
  items: z.array(AdminProviderImportJobRecordSchema).default([]),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
});
export type AdminProviderImportJobsResponse = z.infer<typeof AdminProviderImportJobsResponseSchema>;

export const AdminProviderImportJobCancelRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  kor_travel_map_reason: z.string().min(1).max(500).optional(),
});
export type AdminProviderImportJobCancelRequest = z.infer<
  typeof AdminProviderImportJobCancelRequestSchema
>;

export const AdminProviderImportJobCancellationResultSchema = z.object({
  requested_job_id: z.string().uuid(),
  root_kind: z.enum(['import_job', 'update_request']),
  root_id: z.string().uuid(),
  cancellation_id: z.string().uuid(),
  status: z.enum(['in_progress', 'retryable', 'completed', 'failed']),
  requested_at: Iso8601Schema,
  requested_by: z.string(),
  reason: z.string().nullable().default(null),
  retryable: z.boolean(),
  unresolved_member_count: z.number().int().nonnegative(),
  warnings: z.array(z.string()).default([]),
});
export type AdminProviderImportJobCancellationResult = z.infer<
  typeof AdminProviderImportJobCancellationResultSchema
>;

export const AdminProviderDatasetSummarySchema = z.object({
  provider_dataset_id: z.number().int().positive(),
  provider: z.string(),
  dataset_key: z.string(),
  sync_scope: z.string(),
  operation_key: z.string().nullable(),
  status: z.string(),
  last_success_at: Iso8601Schema.nullable().default(null),
  last_failure_at: Iso8601Schema.nullable().default(null),
  consecutive_failures: z.number().int().default(0),
  eligible_after: Iso8601Schema.nullable().default(null),
  schedule_next_scheduled_at: Iso8601Schema.nullable().default(null),
  links: AdminProviderLinksSchema.default([]),
  refresh_policy: AdminJsonObjectSchema.nullable().default(null),
});
export type AdminProviderDatasetSummary = z.infer<typeof AdminProviderDatasetSummarySchema>;

export const AdminProviderSyncResponseSchema = z.object({
  items: z.array(AdminProviderDatasetSummarySchema).default([]),
  total: z.number().int(),
  schedule_source_status: z.enum(['ok', 'unavailable', 'error']),
  schedule_source_errors: z.array(z.string()).default([]),
});
export type AdminProviderSyncResponse = z.infer<typeof AdminProviderSyncResponseSchema>;

export const AdminKorTravelMapEtlSummarySchema = z.object({
  status: AdminSystemStatusSchema,
  dagster_status: z.string(),
  checked_at: Iso8601Schema.nullable().default(null),
  repository_count: z.number().int().nullable().default(null),
  job_count: z.number().int().nullable().default(null),
  asset_count: z.number().int().nullable().default(null),
  schedule_count: z.number().int().nullable().default(null),
  sensor_count: z.number().int().nullable().default(null),
  run_counts: z.record(z.string(), z.number().int()).default({}),
  dagster_errors: z.array(z.string()).default([]),
  operations_by_status: z.partialRecord(AdminOperationStateSchema, z.number().int()).default({}),
  active_operations: z.number().int().nullable().default(null),
  failed_operations_24h: z.number().int().nullable().default(null),
  recent_runs: z.array(AdminDagsterRunSummarySchema).default([]),
  features_total: z.number().int().nullable().default(null),
  source_records_total: z.number().int().nullable().default(null),
  provider_dataset_count: z.number().int().nullable().default(null),
  provider_failure_count: z.number().int().nullable().default(null),
  recent_import_jobs: z.array(AdminProviderImportJobRecordSchema).default([]),
  errors: z.array(z.string()).default([]),
});
export type AdminKorTravelMapEtlSummary = z.infer<typeof AdminKorTravelMapEtlSummarySchema>;

export const AdminEtlSummarySchema = z.object({
  generated_at: Iso8601Schema,
  pinvi: AdminPinviEtlSummarySchema,
  kor_travel_map: AdminKorTravelMapEtlSummarySchema,
});
export type AdminEtlSummary = z.infer<typeof AdminEtlSummarySchema>;

export const AdminDedupFeatureRecordSchema = z.object({
  feature_id: z.string(),
  name: z.string(),
  kind: z.string(),
  category: z.string(),
  lon: z.number().nullable().default(null),
  lat: z.number().nullable().default(null),
  provider: z.string().nullable().default(null),
  dataset_key: z.string().nullable().default(null),
});
export type AdminDedupFeatureRecord = z.infer<typeof AdminDedupFeatureRecordSchema>;

export const AdminDedupReviewRecordSchema = z.object({
  review_id: z.string(),
  status: z.string(),
  total_score: z.number(),
  name_score: z.number(),
  spatial_score: z.number(),
  category_score: z.number(),
  distance_m: z.number().nullable().default(null),
  feature_a: AdminDedupFeatureRecordSchema,
  feature_b: AdminDedupFeatureRecordSchema,
  decision_reason: z.string().nullable().default(null),
  reviewed_at: Iso8601Schema.nullable().default(null),
  reviewed_by: z.string().nullable().default(null),
  created_at: Iso8601Schema,
});
export type AdminDedupReviewRecord = z.infer<typeof AdminDedupReviewRecordSchema>;

export const AdminDedupReviewPagedResponseSchema = z.object({
  items: z.array(AdminDedupReviewRecordSchema).default([]),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
});
export type AdminDedupReviewPagedResponse = z.infer<typeof AdminDedupReviewPagedResponseSchema>;

export const AdminDedupDecisionSchema = z.enum(['accepted', 'rejected', 'merged', 'ignored']);
export type AdminDedupDecision = z.infer<typeof AdminDedupDecisionSchema>;

export const AdminDedupDecisionRequestSchema = z
  .object({
    decision: AdminDedupDecisionSchema,
    access_reason: z.string().min(1).max(500),
    kor_travel_map_reason: z.string().min(1).max(500).optional(),
    master_feature_id: z.string().min(1).max(200).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.decision === 'merged' && !value.master_feature_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['master_feature_id'],
        message: 'merged decision에는 master_feature_id가 필요합니다.',
      });
    }
  });
export type AdminDedupDecisionRequest = z.infer<typeof AdminDedupDecisionRequestSchema>;

export const AdminDedupDecisionResponseSchema = z.object({
  review_id: z.string(),
  decision: AdminDedupDecisionSchema,
  changed: z.boolean(),
  master_feature_id: z.string().nullable().default(null),
  loser_feature_id: z.string().nullable().default(null),
  merge_id: z.string().nullable().default(null),
  source_links_moved: z.number().int().nullable().default(null),
  source_links_dropped: z.number().int().nullable().default(null),
});
export type AdminDedupDecisionResponse = z.infer<typeof AdminDedupDecisionResponseSchema>;

export const AdminCategoryMappingItemSchema = z.object({
  code: z.string(),
  label: z.string(),
  upstream_label: z.string().nullable().default(null),
  parent_code: z.string().nullable().default(null),
  depth: z.number().int(),
  path: z.array(z.string()).default([]),
  maki_icon: z.string(),
  upstream_maki_icon: z.string().nullable().default(null),
  is_active: z.boolean(),
  sort_order: z.number().int(),
  tier1_code: z.string().nullable().default(null),
  tier1_name: z.string().nullable().default(null),
  tier2_code: z.string().nullable().default(null),
  tier2_name: z.string().nullable().default(null),
  tier3_code: z.string().nullable().default(null),
  tier3_name: z.string().nullable().default(null),
  tier4_code: z.string().nullable().default(null),
  tier4_name: z.string().nullable().default(null),
  db_active: z.boolean().nullable().default(null),
  db_feature_count: z.number().int().nullable().default(null),
  display_name_ko: z.string().nullable().default(null),
  marker_color: z
    .string()
    .regex(/^P-(0[1-9]|1[0-6])$/)
    .nullable()
    .default(null),
  marker_icon: z
    .string()
    .regex(/^[a-z0-9_-]{1,64}$/)
    .nullable()
    .default(null),
  effective_label: z.string(),
  effective_marker_color: z
    .string()
    .regex(/^P-(0[1-9]|1[0-6])$/)
    .nullable()
    .default(null),
  effective_maki_icon: z.string().default('marker'),
  has_override: z.boolean().default(false),
  override_updated_at: Iso8601Schema.nullable().default(null),
  override_updated_by_user_id: z.string().uuid().nullable().default(null),
});
export type AdminCategoryMappingItem = z.infer<typeof AdminCategoryMappingItemSchema>;

export const AdminCategoryMappingsResponseSchema = z.object({
  source_of_truth: z.string(),
  mode: z.literal('pinvi_override'),
  include_counts: z.boolean(),
  active_only: z.boolean(),
  total_count: z.number().int(),
  filtered_count: z.number().int(),
  active_count: z.number().int(),
  inactive_count: z.number().int(),
  db_feature_total: z.number().int().nullable().default(null),
  override_count: z.number().int().default(0),
  items: z.array(AdminCategoryMappingItemSchema).default([]),
});
export type AdminCategoryMappingsResponse = z.infer<typeof AdminCategoryMappingsResponseSchema>;

export const AdminCategoryMappingUpdateRequestSchema = z
  .object({
    display_name_ko: z.string().min(1).max(120).nullable().optional(),
    marker_color: z
      .string()
      .regex(/^P-(0[1-9]|1[0-6])$/)
      .nullable()
      .optional(),
    marker_icon: z
      .string()
      .regex(/^[a-z0-9_-]{1,64}$/)
      .nullable()
      .optional(),
    access_reason: z.string().min(1).max(500),
  })
  // 서버 pydantic `@model_validator`와 동일: 최소 1개의 override 필드가 있어야 한다.
  .refine(
    (value) =>
      value.display_name_ko !== undefined ||
      value.marker_color !== undefined ||
      value.marker_icon !== undefined,
    {
      message: '변경할 category mapping override 필드가 필요합니다.',
      path: ['display_name_ko'],
    },
  );
export type AdminCategoryMappingUpdateRequest = z.infer<
  typeof AdminCategoryMappingUpdateRequestSchema
>;

export const AdminCategoryMappingRollbackRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminCategoryMappingRollbackRequest = z.infer<
  typeof AdminCategoryMappingRollbackRequestSchema
>;

export const AdminSeedScenarioSchema = z.object({
  key: z.string(),
  title: z.string(),
  description: z.string(),
  destructive: z.boolean(),
  confirm_phrase: z.string(),
  steps: z.array(z.string()).default([]),
});
export type AdminSeedScenario = z.infer<typeof AdminSeedScenarioSchema>;

export const AdminSeedScenarioListResponseSchema = z.object({
  environment: z.string(),
  enabled: z.boolean(),
  mode: z.literal('dry_run_only'),
  scenarios: z.array(AdminSeedScenarioSchema).default([]),
});
export type AdminSeedScenarioListResponse = z.infer<typeof AdminSeedScenarioListResponseSchema>;

export const AdminSeedScenarioRunRequestSchema = z.object({
  confirm: z.string().min(1).max(120),
  access_reason: z.string().min(1).max(500),
  dry_run: z.boolean().default(true),
});
export type AdminSeedScenarioRunRequest = z.infer<typeof AdminSeedScenarioRunRequestSchema>;

export const AdminResetStatusResponseSchema = z.object({
  environment: z.string(),
  enabled: z.boolean(),
  mode: z.literal('dry_run_only'),
  confirm_phrase: z.string(),
  target_schemas: z.array(z.string()).default(['app']),
});
export type AdminResetStatusResponse = z.infer<typeof AdminResetStatusResponseSchema>;

export const AdminResetRunRequestSchema = z.object({
  confirm: z.string().min(1).max(120),
  access_reason: z.string().min(1).max(500),
  dry_run: z.boolean().default(true),
  include_seed: z.boolean().default(false),
});
export type AdminResetRunRequest = z.infer<typeof AdminResetRunRequestSchema>;

export const AdminDevSafetyActionResultSchema = z.object({
  action: z.string(),
  target: z.string(),
  status: z.literal('dry_run'),
  dry_run: z.boolean(),
  audit_log_id: z.number().int(),
  would_execute: z.array(z.string()).default([]),
  message: z.string(),
});
export type AdminDevSafetyActionResult = z.infer<typeof AdminDevSafetyActionResultSchema>;

export const AdminSecurityIncidentStatusSchema = z.enum([
  'detected',
  'triage',
  'notification_decision',
  'reported',
  'closed',
]);
export type AdminSecurityIncidentStatus = z.infer<typeof AdminSecurityIncidentStatusSchema>;

export const AdminSecurityIncidentSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export type AdminSecurityIncidentSeverity = z.infer<typeof AdminSecurityIncidentSeveritySchema>;

export const AdminSecurityIncidentRecordSchema = z.object({
  incident_id: z.string().uuid(),
  incident_type: z.string(),
  severity: AdminSecurityIncidentSeveritySchema,
  status: AdminSecurityIncidentStatusSchema,
  source: z.string().nullable().default(null),
  summary: z.string(),
  details: AdminJsonObjectSchema.default({}),
  affected_user_count: z.number().int().default(0),
  notification_required: z.boolean().default(false),
  assigned_cpo_user_id: z.string().uuid().nullable().default(null),
  request_id: z.string().uuid().nullable().default(null),
  detected_at: Iso8601Schema,
  cpo_review_due_at: Iso8601Schema,
  external_report_due_at: Iso8601Schema,
  cpo_notified_at: Iso8601Schema.nullable().default(null),
  acknowledged_at: Iso8601Schema.nullable().default(null),
  notification_decision_at: Iso8601Schema.nullable().default(null),
  notified_at: Iso8601Schema.nullable().default(null),
  kisa_reported_at: Iso8601Schema.nullable().default(null),
  resolved_at: Iso8601Schema.nullable().default(null),
  notification_payload_hash: z.string().nullable().default(null),
  external_report_receipt_ref: z.string().nullable().default(null),
  evidence_attachment_id: z.string().uuid().nullable().default(null),
  cpo_review_overdue: z.boolean().default(false),
  external_report_overdue: z.boolean().default(false),
  next_action: z.string(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminSecurityIncidentRecord = z.infer<typeof AdminSecurityIncidentRecordSchema>;

export const AdminSecurityIncidentListResponseSchema = z.object({
  items: z.array(AdminSecurityIncidentRecordSchema).default([]),
  page_size: z.number().int(),
  total: z.number().int(),
});
export type AdminSecurityIncidentListResponse = z.infer<
  typeof AdminSecurityIncidentListResponseSchema
>;

export const AdminSecurityIncidentCreateRequestSchema = z.object({
  incident_type: z.string().min(1).max(64),
  severity: AdminSecurityIncidentSeveritySchema,
  source: z.string().max(64).nullable().optional(),
  summary: z.string().min(1).max(240),
  details: AdminJsonObjectSchema.default({}),
  affected_user_count: z.number().int().min(0).default(0),
  detected_at: Iso8601Schema.nullable().optional(),
  access_reason: z.string().min(1).max(500),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminSecurityIncidentCreateRequest = z.infer<
  typeof AdminSecurityIncidentCreateRequestSchema
>;

export const AdminSecurityIncidentTriageRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminSecurityIncidentTriageRequest = z.infer<
  typeof AdminSecurityIncidentTriageRequestSchema
>;

export const AdminSecurityIncidentDecisionRequestSchema = z.object({
  notification_required: z.boolean(),
  decision_reason: z.string().min(1).max(1000),
  access_reason: z.string().min(1).max(500),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminSecurityIncidentDecisionRequest = z.infer<
  typeof AdminSecurityIncidentDecisionRequestSchema
>;

export const AdminSecurityIncidentNotifyRequestSchema = z.object({
  message: z.string().min(1).max(4000),
  access_reason: z.string().min(1).max(500),
  subject: z.string().min(1).max(255).default('Pinvi 개인정보 보호 알림'),
  recipient_email: z.string().max(320).nullable().optional(),
});
export type AdminSecurityIncidentNotifyRequest = z.infer<
  typeof AdminSecurityIncidentNotifyRequestSchema
>;

export const AdminSecurityIncidentReportRequestSchema = z.object({
  receipt_ref: z.string().min(1).max(160),
  access_reason: z.string().min(1).max(500),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminSecurityIncidentReportRequest = z.infer<
  typeof AdminSecurityIncidentReportRequestSchema
>;

export const AdminSecurityIncidentCloseRequestSchema = z.object({
  closure_note: z.string().min(1).max(1000),
  access_reason: z.string().min(1).max(500),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminSecurityIncidentCloseRequest = z.infer<
  typeof AdminSecurityIncidentCloseRequestSchema
>;

export const AdminRateLimitIdentityKindSchema = z.enum(['ip', 'ip_email', 'user', 'shared_token']);
export type AdminRateLimitIdentityKind = z.infer<typeof AdminRateLimitIdentityKindSchema>;

export const AdminRateLimitOverrideActionSchema = z.enum(['blocked', 'allowed']);
export type AdminRateLimitOverrideAction = z.infer<typeof AdminRateLimitOverrideActionSchema>;

export const AdminRateLimitBucketStatusSchema = z.enum([
  'observed',
  'blocked',
  'allowed',
  'expired',
]);
export type AdminRateLimitBucketStatus = z.infer<typeof AdminRateLimitBucketStatusSchema>;

export const AdminRateLimitOverrideStatusSchema = z.enum([
  'blocked',
  'allowed',
  'expired',
  'revoked',
]);
export type AdminRateLimitOverrideStatus = z.infer<typeof AdminRateLimitOverrideStatusSchema>;

export const AdminRateLimitPolicyRecordSchema = z.object({
  name: z.string(),
  limit_per_minute: z.number().int(),
  identity_kind: AdminRateLimitIdentityKindSchema,
});
export type AdminRateLimitPolicyRecord = z.infer<typeof AdminRateLimitPolicyRecordSchema>;

export const AdminRateLimitBackendStatusSchema = z.object({
  enabled: z.boolean(),
  configured_backend: z.string(),
  effective_backend: z.string(),
  window_seconds: z.number().int(),
  fail_open: z.boolean(),
  fail_closed: z.boolean(),
  store_status: z.enum(['ok', 'degraded', 'not_applicable']),
  store_error_class: z.string().nullable().default(null),
  store_error_message: z.string().nullable().default(null),
});
export type AdminRateLimitBackendStatus = z.infer<typeof AdminRateLimitBackendStatusSchema>;

export const AdminRateLimitOverrideRecordSchema = z.object({
  override_id: z.string().uuid(),
  limit_name: z.string(),
  bucket_hash_prefix: z.string(),
  identity_kind: AdminRateLimitIdentityKindSchema,
  identity_label: z.string(),
  action: AdminRateLimitOverrideActionSchema,
  status: AdminRateLimitOverrideStatusSchema,
  reason: z.string(),
  created_by_user_id: z.string().uuid(),
  expires_at: Iso8601Schema,
  revoked_at: Iso8601Schema.nullable().default(null),
  revoked_by_user_id: z.string().uuid().nullable().default(null),
  revoked_reason: z.string().nullable().default(null),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminRateLimitOverrideRecord = z.infer<typeof AdminRateLimitOverrideRecordSchema>;

export const AdminRateLimitBucketRecordSchema = z.object({
  bucket_hash_prefix: z.string(),
  limit_name: z.string(),
  identity_kind: AdminRateLimitIdentityKindSchema,
  count: z.number().int(),
  limit: z.number().int(),
  remaining: z.number().int(),
  rate_limited: z.boolean(),
  window_start: Iso8601Schema,
  expires_at: Iso8601Schema,
  updated_at: Iso8601Schema,
  status: AdminRateLimitBucketStatusSchema,
  active_override_id: z.string().uuid().nullable().default(null),
  active_override_action: AdminRateLimitOverrideActionSchema.nullable().default(null),
});
export type AdminRateLimitBucketRecord = z.infer<typeof AdminRateLimitBucketRecordSchema>;

export const AdminRateLimitSuspiciousActivityRecordSchema = z.object({
  signal: z.enum(['auth_low_repeated_attempt', 'shared_token_pressure', 'storage_upload_pressure']),
  bucket: AdminRateLimitBucketRecordSchema,
});
export type AdminRateLimitSuspiciousActivityRecord = z.infer<
  typeof AdminRateLimitSuspiciousActivityRecordSchema
>;

export const AdminRateLimitAbuseSummarySchema = z.object({
  generated_at: Iso8601Schema,
  backend: AdminRateLimitBackendStatusSchema,
  policies: z.array(AdminRateLimitPolicyRecordSchema).default([]),
  buckets: z.array(AdminRateLimitBucketRecordSchema).default([]),
  overrides: z.array(AdminRateLimitOverrideRecordSchema).default([]),
  suspicious: z.array(AdminRateLimitSuspiciousActivityRecordSchema).default([]),
  rate_limited_bucket_count: z.number().int().default(0),
  active_override_count: z.number().int().default(0),
  suspicious_count: z.number().int().default(0),
});
export type AdminRateLimitAbuseSummary = z.infer<typeof AdminRateLimitAbuseSummarySchema>;

export const AdminRateLimitOverrideCreateRequestSchema = z
  .object({
    limit_name: z.string().min(1).max(80),
    identity_kind: AdminRateLimitIdentityKindSchema,
    ip: z.string().min(1).max(64).nullable().optional(),
    email: z.string().min(3).max(320).nullable().optional(),
    user_id: z.string().uuid().nullable().optional(),
    shared_token: z.string().min(8).max(512).nullable().optional(),
    action: AdminRateLimitOverrideActionSchema,
    ttl_minutes: z.number().int().min(1).max(43_200),
    access_reason: z.string().min(1).max(500),
  })
  .superRefine((value, ctx) => {
    if (value.identity_kind === 'ip' && !value.ip) {
      ctx.addIssue({ code: 'custom', path: ['ip'], message: 'ip identity에는 ip가 필요합니다.' });
    }
    if (value.identity_kind === 'ip_email' && (!value.ip || !value.email)) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'ip_email identity에는 ip와 email이 필요합니다.',
      });
    }
    if (value.identity_kind === 'user' && !value.user_id) {
      ctx.addIssue({
        code: 'custom',
        path: ['user_id'],
        message: 'user identity에는 user_id가 필요합니다.',
      });
    }
    if (value.identity_kind === 'shared_token' && !value.shared_token) {
      ctx.addIssue({
        code: 'custom',
        path: ['shared_token'],
        message: 'shared_token identity에는 shared_token이 필요합니다.',
      });
    }
  });
export type AdminRateLimitOverrideCreateRequest = z.infer<
  typeof AdminRateLimitOverrideCreateRequestSchema
>;

export const AdminRateLimitOverrideRollbackRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  rollback_reason: z.string().min(1).max(500).nullable().optional(),
});
export type AdminRateLimitOverrideRollbackRequest = z.infer<
  typeof AdminRateLimitOverrideRollbackRequestSchema
>;

export const AdminDsrRequestTypeSchema = z.enum(['access', 'correction', 'delete', 'suspend']);
export type AdminDsrRequestType = z.infer<typeof AdminDsrRequestTypeSchema>;

export const AdminDsrRequestStatusSchema = z.enum([
  'received',
  'identity_check',
  'processing',
  'completed',
  'rejected',
  'withdrawn',
]);
export type AdminDsrRequestStatus = z.infer<typeof AdminDsrRequestStatusSchema>;

export const AdminDsrRequestRecordSchema = z.object({
  request_id: z.string().uuid(),
  user_id: z.string().uuid().nullable().default(null),
  request_type: AdminDsrRequestTypeSchema,
  status: AdminDsrRequestStatusSchema,
  request_summary: z.string(),
  request_details: AdminJsonObjectSchema.default({}),
  identity_proof_metadata: AdminJsonObjectSchema.default({}),
  requester_email_masked: z.string(),
  assigned_cpo_user_id: z.string().uuid().nullable().default(null),
  received_at: Iso8601Schema,
  due_at: Iso8601Schema,
  identity_verified_at: Iso8601Schema.nullable().default(null),
  processing_started_at: Iso8601Schema.nullable().default(null),
  completed_at: Iso8601Schema.nullable().default(null),
  rejected_at: Iso8601Schema.nullable().default(null),
  withdrawn_at: Iso8601Schema.nullable().default(null),
  rejection_reason: z.string().nullable().default(null),
  result_summary: z.string().nullable().default(null),
  result_notice_hash: z.string().nullable().default(null),
  result_notice_email_id: z.string().uuid().nullable().default(null),
  export_manifest: AdminJsonObjectSchema.default({}),
  partial_response: z.boolean().default(false),
  evidence_attachment_id: z.string().uuid().nullable().default(null),
  response_overdue: z.boolean().default(false),
  next_action: z.string(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminDsrRequestRecord = z.infer<typeof AdminDsrRequestRecordSchema>;

export const AdminDsrRequestListResponseSchema = z.object({
  items: z.array(AdminDsrRequestRecordSchema).default([]),
  page_size: z.number().int(),
  total: z.number().int(),
});
export type AdminDsrRequestListResponse = z.infer<typeof AdminDsrRequestListResponseSchema>;

export const AdminDsrIdentityCheckRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  identity_verified: z.boolean().default(true),
  identity_note: z.string().max(1000).nullable().optional(),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminDsrIdentityCheckRequest = z.infer<typeof AdminDsrIdentityCheckRequestSchema>;

export const AdminDsrProcessRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  processing_note: z.string().max(1000).nullable().optional(),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminDsrProcessRequest = z.infer<typeof AdminDsrProcessRequestSchema>;

export const AdminDsrCompleteRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  result_summary: z.string().min(1).max(4000),
  export_manifest: AdminJsonObjectSchema.default({}),
  partial_response: z.boolean().default(false),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminDsrCompleteRequest = z.infer<typeof AdminDsrCompleteRequestSchema>;

export const AdminDsrRejectRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
  rejection_reason: z.string().min(1).max(4000),
  evidence_attachment_id: z.string().uuid().nullable().optional(),
});
export type AdminDsrRejectRequest = z.infer<typeof AdminDsrRejectRequestSchema>;

export const AdminContentReportTargetTypeSchema = ContentReportTargetTypeSchema;
export type AdminContentReportTargetType = z.infer<typeof AdminContentReportTargetTypeSchema>;

export const AdminContentReportStatusSchema = ContentReportStatusSchema;
export type AdminContentReportStatus = z.infer<typeof AdminContentReportStatusSchema>;

export const AdminContentReportRecordSchema = ContentReportRecordSchema;
export type AdminContentReportRecord = z.infer<typeof AdminContentReportRecordSchema>;

export const AdminContentReportListResponseSchema = ContentReportListResponseSchema;
export type AdminContentReportListResponse = z.infer<typeof AdminContentReportListResponseSchema>;

export const AdminContentModerationActionRequestSchema = ContentModerationActionRequestSchema;
export type AdminContentModerationActionRequest = z.infer<
  typeof AdminContentModerationActionRequestSchema
>;

export const AdminIntegrityIssueRecordSchema = z.object({
  issue_id: z.string(),
  source: z.enum(['kor_travel_map', 'pinvi_app']).default('kor_travel_map'),
  violation_type: z.string(),
  severity: z.string(),
  message: z.string(),
  payload: AdminJsonObjectSchema.default({}),
  status: z.string(),
  detected_at: Iso8601Schema,
  provider: z.string().nullable().default(null),
  dataset_key: z.string().nullable().default(null),
  feature_id: z.string().nullable().default(null),
  source_record_key: z.string().nullable().default(null),
  resolved_at: Iso8601Schema.nullable().default(null),
});
export type AdminIntegrityIssueRecord = z.infer<typeof AdminIntegrityIssueRecordSchema>;

export const AdminIntegrityIssuesResponseSchema = z.object({
  items: z.array(AdminIntegrityIssueRecordSchema).default([]),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
});
export type AdminIntegrityIssuesResponse = z.infer<typeof AdminIntegrityIssuesResponseSchema>;

export const AdminIntegrityIssueActionSchema = z.enum(['resolve', 'ignore', 'reopen']);
export type AdminIntegrityIssueAction = z.infer<typeof AdminIntegrityIssueActionSchema>;

export const AdminIntegrityIssueActionRequestSchema = z.object({
  action: AdminIntegrityIssueActionSchema,
  access_reason: z.string().min(1).max(500),
  kor_travel_map_reason: z.string().max(500).nullable().optional(),
});
export type AdminIntegrityIssueActionRequest = z.infer<
  typeof AdminIntegrityIssueActionRequestSchema
>;

export const AdminIntegrityIssueActionResponseSchema = z.object({
  action: AdminIntegrityIssueActionSchema,
  issue: AdminIntegrityIssueRecordSchema,
});
export type AdminIntegrityIssueActionResponse = z.infer<
  typeof AdminIntegrityIssueActionResponseSchema
>;

export const AdminConsistencyReportRecordSchema = z.object({
  report_id: z.string(),
  batch_id: z.string(),
  started_at: Iso8601Schema,
  finished_at: Iso8601Schema.nullable().default(null),
  severity_max: z.string(),
  cases: z.array(AdminJsonObjectSchema).default([]),
  summary: AdminJsonObjectSchema.default({}),
});
export type AdminConsistencyReportRecord = z.infer<typeof AdminConsistencyReportRecordSchema>;

export const AdminConsistencyReportsResponseSchema = z.object({
  items: z.array(AdminConsistencyReportRecordSchema).default([]),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
});
export type AdminConsistencyReportsResponse = z.infer<typeof AdminConsistencyReportsResponseSchema>;

export const AdminUpstreamSystemLogRecordSchema = z.object({
  log_id: z.string(),
  level: z.string(),
  source: z.string(),
  event: z.string(),
  message: z.string(),
  detail: AdminJsonObjectSchema.default({}),
  request_id: z.string().nullable().default(null),
  created_at: Iso8601Schema,
});
export type AdminUpstreamSystemLogRecord = z.infer<typeof AdminUpstreamSystemLogRecordSchema>;

export const AdminUpstreamSystemLogsResponseSchema = z.object({
  items: z.array(AdminUpstreamSystemLogRecordSchema).default([]),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
});
export type AdminUpstreamSystemLogsResponse = z.infer<typeof AdminUpstreamSystemLogsResponseSchema>;

export const AdminUpstreamApiCallLogRecordSchema = z.object({
  log_id: z.string(),
  method: z.string(),
  path: z.string(),
  status_code: z.number().int(),
  duration_ms: z.number().int(),
  request_id: z.string().nullable().default(null),
  error_code: z.string().nullable().default(null),
  created_at: Iso8601Schema,
});
export type AdminUpstreamApiCallLogRecord = z.infer<typeof AdminUpstreamApiCallLogRecordSchema>;

export const AdminUpstreamApiCallLogsResponseSchema = z.object({
  items: z.array(AdminUpstreamApiCallLogRecordSchema).default([]),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
});
export type AdminUpstreamApiCallLogsResponse = z.infer<
  typeof AdminUpstreamApiCallLogsResponseSchema
>;

export const AdminDebugLogStreamStatusSchema = z.object({
  mode: z.literal('polling'),
  status: z.literal('ok'),
  poll_interval_ms: z.number().int(),
  sources: z.array(z.string()).default([]),
  loki_enabled: z.boolean().default(false),
  sse_enabled: z.boolean().default(false),
  message: z.string(),
});
export type AdminDebugLogStreamStatus = z.infer<typeof AdminDebugLogStreamStatusSchema>;

export const AdminRequestTimelineSourceSchema = z.object({
  source: z.string(),
  status: z.enum(['ok', 'degraded']),
  event_count: z.number().int().default(0),
  message: z.string().nullable().default(null),
});
export type AdminRequestTimelineSource = z.infer<typeof AdminRequestTimelineSourceSchema>;

export const AdminRequestTimelineEventSchema = z.object({
  event_id: z.string(),
  occurred_at: Iso8601Schema,
  source: z.string(),
  title: z.string(),
  status: z.string().nullable().default(null),
  duration_ms: z.number().int().nullable().default(null),
  error_code: z.string().nullable().default(null),
  detail: z.record(z.string(), z.unknown()).default({}),
});
export type AdminRequestTimelineEvent = z.infer<typeof AdminRequestTimelineEventSchema>;

export const AdminRequestTimelineResponseSchema = z.object({
  request_id: z.string().uuid(),
  generated_at: Iso8601Schema,
  status: z.enum(['ok', 'partial']),
  started_at: Iso8601Schema.nullable().default(null),
  finished_at: Iso8601Schema.nullable().default(null),
  duration_ms: z.number().int().nullable().default(null),
  sources: z.array(AdminRequestTimelineSourceSchema).default([]),
  events: z.array(AdminRequestTimelineEventSchema).default([]),
});
export type AdminRequestTimelineResponse = z.infer<typeof AdminRequestTimelineResponseSchema>;

/**
 * kor-travel-map 3축 feature state (Map `1f2bdc3a` "complete feature state cutover").
 * 합성 단일 문자열 `status`는 Map admin/user 표면에서 모두 사라졌다. 세 축은 서로
 * 독립적으로 움직이므로 파생 단일 문자열로 뭉개지 않고 축 그대로 노출한다.
 */
export const AdminFeatureLifecycleStateSchema = z.enum(['active', 'retired']);
export type AdminFeatureLifecycleState = z.infer<typeof AdminFeatureLifecycleStateSchema>;

export const AdminFeaturePublicationStateSchema = z.enum(['draft', 'published', 'suppressed']);
export type AdminFeaturePublicationState = z.infer<typeof AdminFeaturePublicationStateSchema>;

export const AdminFeatureQualityStateSchema = z.enum(['valid', 'quarantined']);
export type AdminFeatureQualityState = z.infer<typeof AdminFeatureQualityStateSchema>;

/** Map `GET /v1/admin/features`의 `sort` enum과 동일 — 3축 cutover에서 `status`가 빠졌다. */
export const AdminFeatureSortSchema = z.enum([
  'name',
  'updated_at',
  'created_at',
  'kind',
  'provider',
  'issue_count',
]);
export type AdminFeatureSort = z.infer<typeof AdminFeatureSortSchema>;

export const AdminFeatureSortOrderSchema = z.enum(['asc', 'desc']);
export type AdminFeatureSortOrder = z.infer<typeof AdminFeatureSortOrderSchema>;

const AdminFeatureJsonObjectSchema = z.record(z.string(), z.unknown());

export const AdminFeatureIssueSummarySchema = z.object({
  issue_id: z.string().nullable().default(null),
  violation_type: z.string().nullable().default(null),
  severity: z.string().nullable().default(null),
  message: z.string().nullable().default(null),
  detected_at: Iso8601Schema.nullable().default(null),
});
export type AdminFeatureIssueSummary = z.infer<typeof AdminFeatureIssueSummarySchema>;

export const AdminFeatureSummarySchema = z.object({
  feature_id: z.string(),
  kind: z.string(),
  name: z.string(),
  category: z.string(),
  lifecycle_state: AdminFeatureLifecycleStateSchema,
  publication_state: AdminFeaturePublicationStateSchema,
  quality_state: AdminFeatureQualityStateSchema,
  lon: z.number().nullable().default(null),
  lat: z.number().nullable().default(null),
  address_label: z.string().nullable().default(null),
  primary_provider: z.string().nullable().default(null),
  primary_dataset_key: z.string().nullable().default(null),
  issue_count: z.number().int().default(0),
  issues: z.array(AdminFeatureIssueSummarySchema).default([]),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminFeatureSummary = z.infer<typeof AdminFeatureSummarySchema>;

export const AdminFeaturePagedResponseSchema = z.object({
  items: z.array(AdminFeatureSummarySchema),
  page_size: z.number().int(),
  next_cursor: z.string().nullable().default(null),
  duration_ms: z.number().int().nullable().default(null),
});
export type AdminFeaturePagedResponse = z.infer<typeof AdminFeaturePagedResponseSchema>;

export const AdminFeatureDetailFeatureSchema = z.object({
  feature_id: z.string(),
  kind: z.string(),
  name: z.string(),
  category: z.string(),
  lifecycle_state: AdminFeatureLifecycleStateSchema,
  publication_state: AdminFeaturePublicationStateSchema,
  quality_state: AdminFeatureQualityStateSchema,
  lon: z.number().nullable().default(null),
  lat: z.number().nullable().default(null),
  coord_precision_digits: z.number().int().nullable().default(null),
  area_square_meters: z.number().nullable().default(null),
  address: AdminFeatureJsonObjectSchema.default({}),
  detail: AdminFeatureJsonObjectSchema.default({}),
  urls: AdminFeatureJsonObjectSchema.default({}),
  raw_refs: z.array(AdminFeatureJsonObjectSchema).default([]),
  legal_dong_code: z.string().nullable().default(null),
  road_name_code: z.string().nullable().default(null),
  road_address_management_no: z.string().nullable().default(null),
  admin_dong_code: z.string().nullable().default(null),
  sido_code: z.string().nullable().default(null),
  sigungu_code: z.string().nullable().default(null),
  marker_icon: z.string().nullable().default(null),
  marker_color: z.string().nullable().default(null),
  parent_feature_id: z.string().nullable().default(null),
  sibling_group_id: z.string().nullable().default(null),
  data_origin: z.string().nullable().default(null),
  data_version: z.number().int().nullable().default(null),
  user_change_kind: z.string().nullable().default(null),
  user_change_status: z.string().nullable().default(null),
  user_change_request_id: z.string().nullable().default(null),
  user_deleted_at: Iso8601Schema.nullable().default(null),
  user_deleted_by: z.string().nullable().default(null),
  user_change_reason: z.string().nullable().default(null),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
  deleted_at: Iso8601Schema.nullable().default(null),
});
export type AdminFeatureDetailFeature = z.infer<typeof AdminFeatureDetailFeatureSchema>;

export const AdminFeatureDetailSourceSchema = z.object({
  source_record_key: z.string(),
  provider: z.string(),
  dataset_key: z.string(),
  source_entity_type: z.string(),
  source_entity_id: z.string(),
  source_version: z.string().nullable().default(null),
  source_role: z.string(),
  match_method: z.string(),
  confidence: z.number().int(),
  // Map `AdminFeatureDetailSourceRecord`에는 없다(primary 여부는 `source_role`).
  is_primary_source: z.boolean().nullable().default(null),
  raw_name: z.string().nullable().default(null),
  raw_address: z.string().nullable().default(null),
  raw_longitude: z.number().nullable().default(null),
  raw_latitude: z.number().nullable().default(null),
  raw_payload_hash: z.string().nullable().default(null),
  raw_data: AdminFeatureJsonObjectSchema.default({}),
  fetched_at: Iso8601Schema,
  imported_at: Iso8601Schema,
  expires_at: Iso8601Schema.nullable().default(null),
  linked_at: Iso8601Schema,
});
export type AdminFeatureDetailSource = z.infer<typeof AdminFeatureDetailSourceSchema>;

export const AdminFeatureDetailIssueSchema = z.object({
  issue_id: z.string(),
  provider: z.string().nullable().default(null),
  dataset_key: z.string().nullable().default(null),
  source_record_key: z.string().nullable().default(null),
  violation_type: z.string(),
  severity: z.string(),
  message: z.string(),
  payload: AdminFeatureJsonObjectSchema.default({}),
  status: z.string(),
  detected_at: Iso8601Schema,
  resolved_at: Iso8601Schema.nullable().default(null),
});
export type AdminFeatureDetailIssue = z.infer<typeof AdminFeatureDetailIssueSchema>;

export const AdminFeatureDetailOverrideSchema = z.object({
  override_id: z.string(),
  source_record_key: z.string().nullable().default(null),
  field_path: z.string(),
  source_value: z.unknown().nullable().default(null),
  override_value: z.unknown().nullable().default(null),
  prevent_provider_reactivation: z.boolean(),
  status: z.string(),
  reason: z.string().nullable().default(null),
  created_by: z.string().nullable().default(null),
  created_at: Iso8601Schema,
});
export type AdminFeatureDetailOverride = z.infer<typeof AdminFeatureDetailOverrideSchema>;

export const AdminFeatureDetailVersionSchema = z.object({
  feature_id: z.string(),
  version: z.number().int(),
  origin: z.string(),
  change_kind: z.string(),
  payload: AdminFeatureJsonObjectSchema.default({}),
  request_id: z.string().nullable().default(null),
  created_by: z.string().nullable().default(null),
  created_at: Iso8601Schema,
});
export type AdminFeatureDetailVersion = z.infer<typeof AdminFeatureDetailVersionSchema>;

export const AdminFeatureDetailFileSchema = z.object({
  file_id: z.string(),
  file_type: z.string(),
  storage_backend: z.string(),
  bucket: z.string(),
  object_key: z.string(),
  source_url: z.string().nullable().default(null),
  public_url: z.string().nullable().default(null),
  content_type: z.string().nullable().default(null),
  byte_size: z.number().int().nullable().default(null),
  checksum_sha256: z.string().nullable().default(null),
  width: z.number().int().nullable().default(null),
  height: z.number().int().nullable().default(null),
  role: z.string(),
  display_order: z.number().int(),
  alt_text: z.string().nullable().default(null),
  provider: z.string().nullable().default(null),
  dataset_key: z.string().nullable().default(null),
  source_record_key: z.string().nullable().default(null),
  payload: AdminFeatureJsonObjectSchema.default({}),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminFeatureDetailFile = z.infer<typeof AdminFeatureDetailFileSchema>;

export const AdminFeatureDetailStateTransitionSchema = z.object({
  transition_id: z.number().int(),
  from_lifecycle_state: AdminFeatureLifecycleStateSchema.nullable().default(null),
  from_publication_state: AdminFeaturePublicationStateSchema.nullable().default(null),
  from_quality_state: AdminFeatureQualityStateSchema.nullable().default(null),
  to_lifecycle_state: AdminFeatureLifecycleStateSchema,
  to_publication_state: AdminFeaturePublicationStateSchema,
  to_quality_state: AdminFeatureQualityStateSchema,
  transition_kind: z.string(),
  reason_code: z.string(),
  principal: z.string(),
  provider_dataset_id: z.number().int().nullable().default(null),
  source_entity_key: z.string().nullable().default(null),
  source_record_key: z.string().nullable().default(null),
  causation_ref: z.string().nullable().default(null),
  occurred_at: Iso8601Schema,
  row_revision: z.number().int().min(1),
});
export type AdminFeatureDetailStateTransition = z.infer<
  typeof AdminFeatureDetailStateTransitionSchema
>;

/** Map curation view에서 Admin 상세 표시가 소비하는 안정 subset. */
export const AdminFeatureDetailCurationSchema = z.object({
  curation_item_id: z.string().uuid(),
  collection_id: z.string().uuid(),
  collection_key: z.string(),
  title: z.string(),
  edition_key: z.string(),
  theme_slug: z.string(),
  theme_name: z.string(),
  theme_group: z.string(),
  feature_id: z.string().nullable(),
  feature_name: z.string().nullable(),
  feature_kind: z.string().nullable(),
  feature_category: z.string().nullable(),
  place_name: z.string(),
  address_hint: z.string().nullable(),
  status: z.enum(['candidate', 'included', 'rejected', 'archived']),
  sort_order: z.number().int(),
  item_title: z.string().nullable(),
  item_summary: z.string().nullable(),
  curation_relation: z.enum([
    'primary_stop',
    'food_stop',
    'cafe_stop',
    'bookstore_stop',
    'nearby_option',
    'accessibility_support',
    'pet_support',
    'family_support',
    'theme_area_anchor',
  ]),
  reuse_policy: z.enum(['allowed', 'blocked', 'manual_review']),
  row_revision: z.string().regex(/^[1-9][0-9]*$/),
  updated_at: Iso8601Schema,
});
export type AdminFeatureDetailCuration = z.infer<typeof AdminFeatureDetailCurationSchema>;

export const AdminFeatureDetailSchema = z.object({
  feature: AdminFeatureDetailFeatureSchema,
  sources: z.array(AdminFeatureDetailSourceSchema).default([]),
  issues: z.array(AdminFeatureDetailIssueSchema).default([]),
  overrides: z.array(AdminFeatureDetailOverrideSchema).default([]),
  state_transitions: z.array(AdminFeatureDetailStateTransitionSchema).default([]),
  versions: z.array(AdminFeatureDetailVersionSchema).default([]),
  files: z.array(AdminFeatureDetailFileSchema).default([]),
  curations: z.array(AdminFeatureDetailCurationSchema).default([]),
});
export type AdminFeatureDetail = z.infer<typeof AdminFeatureDetailSchema>;

export const AdminFeatureSourcesResponseSchema = z.object({
  feature_id: FeatureIdSchema,
  items: z.array(AdminFeatureDetailSourceSchema).default([]),
});
export type AdminFeatureSourcesResponse = z.infer<typeof AdminFeatureSourcesResponseSchema>;

export const AdminFeatureOverridesResponseSchema = z.object({
  feature_id: FeatureIdSchema,
  items: z.array(AdminFeatureDetailOverrideSchema).default([]),
});
export type AdminFeatureOverridesResponse = z.infer<typeof AdminFeatureOverridesResponseSchema>;

/**
 * 공개 weather metric의 실제 원천 provenance. 정수 dataset registry는 없으면 null이다.
 * dataset_key는 직접 weather 원문을 보존하고 Map 상태에 없으면 명시적인 null이다.
 */
export const AdminFeatureWeatherMetricSchema = WeatherMetricSchema.extend({
  provider_dataset_id: z.number().int().nullable().default(null),
  dataset_key: z.string().nullable(),
  dataset_display_name: z.string().nullable().default(null),
  known_at: Iso8601Schema.nullable().default(null),
});
export type AdminFeatureWeatherMetric = z.infer<typeof AdminFeatureWeatherMetricSchema>;

export const AdminFeatureWeatherValuesResponseSchema = z.object({
  feature_id: FeatureIdSchema,
  asof: Iso8601Schema.nullable().default(null),
  latest_at: Iso8601Schema.nullable().default(null),
  is_stale: z.boolean().default(false),
  source_styles: z.array(z.string()).default([]),
  items: z.array(AdminFeatureWeatherMetricSchema).default([]),
});
export type AdminFeatureWeatherValuesResponse = z.infer<
  typeof AdminFeatureWeatherValuesResponseSchema
>;

/** 상세는 기본 마스킹, 사유 기반 원본 조회 시 audit 기록. */
export const AdminUserFileQuotaSchema = z.object({
  attachment_max_upload_bytes_override: z.number().int().gt(0).nullable().default(null),
  trip_attachment_quota_bytes_override: z.number().int().gt(0).nullable().default(null),
  user_attachment_quota_bytes_override: z.number().int().gt(0).nullable().default(null),
  effective_attachment_max_upload_bytes: z
    .number()
    .int()
    .gt(0)
    .default(10 * 1024 * 1024),
  effective_trip_attachment_quota_bytes: z
    .number()
    .int()
    .gt(0)
    .default(100 * 1024 * 1024),
  effective_user_attachment_quota_bytes: z
    .number()
    .int()
    .gt(0)
    .default(1024 * 1024 * 1024),
});
export type AdminUserFileQuota = z.infer<typeof AdminUserFileQuotaSchema>;

export const AdminUserDetailSchema = AdminUserSummarySchema.extend({
  email: z.string(),
  email_revealed: z.boolean(),
  email_status: z.enum(['active', 'bounced', 'complained', 'suppressed']),
  is_active: z.boolean(),
  avatar_url: z.string().nullable().default(null),
  avatar_kind: z.enum(['default', 'upload', 'external']).default('default'),
  avatar_content_type: z.string().nullable().default(null),
  avatar_byte_size: z.number().int().nullable().default(null),
  avatar_updated_at: Iso8601Schema.nullable().default(null),
  has_avatar: z.boolean().default(false),
  file_quota: AdminUserFileQuotaSchema.default({
    attachment_max_upload_bytes_override: null,
    trip_attachment_quota_bytes_override: null,
    user_attachment_quota_bytes_override: null,
    effective_attachment_max_upload_bytes: 10 * 1024 * 1024,
    effective_trip_attachment_quota_bytes: 100 * 1024 * 1024,
    effective_user_attachment_quota_bytes: 1024 * 1024 * 1024,
  }),
  recent_audit: z.array(AdminAuditEntrySchema).default([]),
});
export type AdminUserDetail = z.infer<typeof AdminUserDetailSchema>;

export const AdminUserRoleMutationRequestSchema = z.object({
  role: MutableAdminRoleSchema,
  access_reason: z.string().min(1).max(500),
});
export type AdminUserRoleMutationRequest = z.infer<typeof AdminUserRoleMutationRequestSchema>;

export const AdminUserLifecycleRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminUserLifecycleRequest = z.infer<typeof AdminUserLifecycleRequestSchema>;

export const AdminUserLifecycleConfirmRequestSchema = AdminUserLifecycleRequestSchema.extend({
  confirm: z.string().min(1).max(64),
});
export type AdminUserLifecycleConfirmRequest = z.infer<
  typeof AdminUserLifecycleConfirmRequestSchema
>;

export const AdminUserSessionRecordSchema = z.object({
  session_id: z.string().uuid(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
  expires_at: Iso8601Schema,
  revoked_at: Iso8601Schema.nullable().default(null),
  user_agent: z.string().nullable().default(null),
  ip_hash: z.string().nullable().default(null),
  is_active: z.boolean(),
  /** "로그인 유지" 계열인지 + 계열의 절대 만료(로그인 + 365일). */
  remember_me: z.boolean().default(false),
  absolute_expires_at: Iso8601Schema.nullable().default(null),
});
export type AdminUserSessionRecord = z.infer<typeof AdminUserSessionRecordSchema>;

export const AdminUserSessionsResponseSchema = z.object({
  user_id: z.string().uuid(),
  items: z.array(AdminUserSessionRecordSchema).default([]),
});
export type AdminUserSessionsResponse = z.infer<typeof AdminUserSessionsResponseSchema>;

export const AdminPermissionMatrixEntrySchema = z.object({
  resource: z.string(),
  action: z.string(),
  route: z.string(),
  roles: z.array(AdminRoleSchema),
  access_reason_required: z.boolean().default(false),
  audit_required: z.boolean().default(false),
  notes: z.string().nullable().default(null),
});
export type AdminPermissionMatrixEntry = z.infer<typeof AdminPermissionMatrixEntrySchema>;

export const AdminPermissionMatrixResponseSchema = z.object({
  roles: z.record(AdminRoleSchema, z.string()),
  entries: z.array(AdminPermissionMatrixEntrySchema).default([]),
});
export type AdminPermissionMatrixResponse = z.infer<typeof AdminPermissionMatrixResponseSchema>;

/** force-verify / disable 등 위험 액션은 사유 필수. */
export const AdminActionRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminActionRequest = z.infer<typeof AdminActionRequestSchema>;

export const AdminAvatarApplyRequestSchema = AvatarApplyRequestSchema.extend({
  access_reason: z.string().min(1).max(500),
});
export type AdminAvatarApplyRequest = z.infer<typeof AdminAvatarApplyRequestSchema>;

export const AdminAvatarDeleteRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminAvatarDeleteRequest = z.infer<typeof AdminAvatarDeleteRequestSchema>;

export const AdminAvatarSettingsSchema = z.object({
  avatar_max_upload_bytes: z.number().int().gt(0),
});
export type AdminAvatarSettings = z.infer<typeof AdminAvatarSettingsSchema>;

export const AdminAvatarSettingsUpdateRequestSchema = z.object({
  avatar_max_upload_bytes: z.number().int().gt(0).max(104_857_600),
  access_reason: z.string().min(1).max(500),
});
export type AdminAvatarSettingsUpdateRequest = z.infer<
  typeof AdminAvatarSettingsUpdateRequestSchema
>;

export const AdminFileStorageSettingsSchema = z.object({
  attachment_max_upload_bytes: z.number().int().gt(0),
  trip_attachment_quota_bytes: z.number().int().gt(0),
  user_attachment_quota_bytes: z.number().int().gt(0),
});
export type AdminFileStorageSettings = z.infer<typeof AdminFileStorageSettingsSchema>;

export const AdminFileStorageSettingsUpdateRequestSchema = z.object({
  attachment_max_upload_bytes: z.number().int().gt(0).max(1_073_741_824),
  trip_attachment_quota_bytes: z.number().int().gt(0).max(10_737_418_240),
  user_attachment_quota_bytes: z.number().int().gt(0).max(109_951_162_777_600),
  access_reason: z.string().min(1).max(500),
});
export type AdminFileStorageSettingsUpdateRequest = z.infer<
  typeof AdminFileStorageSettingsUpdateRequestSchema
>;

export const AdminUserFileQuotaUpdateRequestSchema = z.object({
  attachment_max_upload_bytes_override: z.number().int().gt(0).nullable().default(null),
  trip_attachment_quota_bytes_override: z.number().int().gt(0).nullable().default(null),
  user_attachment_quota_bytes_override: z.number().int().gt(0).nullable().default(null),
  access_reason: z.string().min(1).max(500),
});
export type AdminUserFileQuotaUpdateRequest = z.infer<typeof AdminUserFileQuotaUpdateRequestSchema>;

export const AdminPagedResponseSchema = z.object({
  items: z.array(AdminUserSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
});
export type AdminPagedResponse = z.infer<typeof AdminPagedResponseSchema>;

export const AdminTripSummarySchema = z.object({
  trip_id: z.string().uuid(),
  owner_user_id: z.string().uuid(),
  owner_email_masked: z.string(),
  title: z.string(),
  region_hint: z.string().nullable(),
  primary_region_code: z
    .string()
    .regex(/^[0-9]{2,10}$/)
    .nullable(),
  primary_region_source: TripPrimaryRegionSourceSchema.nullable(),
  start_date: z.string().date().nullable(),
  end_date: z.string().date().nullable(),
  visibility: TripVisibilitySchema,
  status: TripStatusSchema,
  version: z.number().int(),
  day_count: z.number().int(),
  poi_count: z.number().int(),
  companion_count: z.number().int(),
  share_link_count: z.number().int(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminTripSummary = z.infer<typeof AdminTripSummarySchema>;

export const AdminTripCompanionSummarySchema = z.object({
  companion_id: z.string().uuid(),
  user_id: z.string().uuid().nullable(),
  invited_email_masked: z.string().nullable(),
  invited_nickname: z.string().nullable(),
  role: z.enum(['co_owner', 'editor', 'viewer']),
  invited_at: Iso8601Schema,
  joined_at: Iso8601Schema.nullable(),
});
export type AdminTripCompanionSummary = z.infer<typeof AdminTripCompanionSummarySchema>;

export const AdminTripShareLinkSummarySchema = z.object({
  share_id: z.string().uuid(),
  visibility: z.enum(['view_only', 'comment', 'edit']),
  expires_at: Iso8601Schema.nullable(),
  revoked_at: Iso8601Schema.nullable(),
  last_used_at: Iso8601Schema.nullable(),
  created_at: Iso8601Schema,
});
export type AdminTripShareLinkSummary = z.infer<typeof AdminTripShareLinkSummarySchema>;

export const AdminTripDaySummarySchema = z.object({
  day_index: z.number().int(),
  date: z.string().date().nullable(),
  title: z.string().nullable(),
  note: z.string().nullable(),
  poi_count: z.number().int(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminTripDaySummary = z.infer<typeof AdminTripDaySummarySchema>;

export const AdminTripPoiSummarySchema = z.object({
  attachment_id: z.string().uuid(),
  day_index: z.number().int(),
  day_date: z.string().date().nullable(),
  day_title: z.string().nullable(),
  sort_order: z.string(),
  feature_id: z.string().nullable(),
  feature_label: z.string().nullable(),
  feature_snapshot: z.record(z.string(), z.unknown()),
  lon: z.number().nullable().default(null),
  lat: z.number().nullable().default(null),
  address_label: z.string().nullable().default(null),
  added_by_user_id: z.string().uuid(),
  added_by_email_masked: z.string().nullable(),
  feature_link_broken_at: Iso8601Schema.nullable(),
  custom_marker_color: z.string().nullable(),
  custom_marker_icon: z.string().nullable(),
  planned_arrival_at: Iso8601Schema.nullable(),
  planned_departure_at: Iso8601Schema.nullable(),
  user_note: z.string().nullable(),
  budget_amount: NonNegativeDecimalStringSchema.nullable(),
  actual_amount: NonNegativeDecimalStringSchema.nullable(),
  currency: z.string(),
  user_url: z.string().nullable(),
  version: z.number().int(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminTripPoiSummary = z.infer<typeof AdminTripPoiSummarySchema>;

export const AdminTripDetailSchema = AdminTripSummarySchema.extend({
  description: z.string().nullable(),
  companions: z.array(AdminTripCompanionSummarySchema).default([]),
  days: z.array(AdminTripDaySummarySchema).default([]),
  pois: z.array(AdminTripPoiSummarySchema).default([]),
  attachments: z.array(AttachmentLibraryItemSchema).default([]),
  share_links: z.array(AdminTripShareLinkSummarySchema).default([]),
  recent_audit: z.array(AdminAuditEntrySchema).default([]),
});
export type AdminTripDetail = z.infer<typeof AdminTripDetailSchema>;

export const AdminTripCreateRequestSchema = z
  .object({
    owner_user_id: z.string().uuid(),
    title: z.string().min(1).max(200),
    description: z.string().nullable().optional(),
    region_hint: z.string().max(120).nullable().optional(),
    primary_region_code: z
      .string()
      .regex(/^[0-9]{2,10}$/)
      .nullable()
      .optional(),
    start_date: z.string().date().nullable().optional(),
    end_date: z.string().date().nullable().optional(),
    visibility: TripVisibilitySchema.default('private'),
    status: TripStatusSchema.default('draft'),
    access_reason: z.string().min(1).max(500),
  })
  .superRefine((value, ctx) => {
    const hasStart = Boolean(value.start_date);
    const hasEnd = Boolean(value.end_date);
    if (hasStart !== hasEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_date'],
        message: 'start_date와 end_date는 함께 입력해야 합니다.',
      });
      return;
    }
    if (value.start_date && value.end_date && value.end_date < value.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_date'],
        message: 'end_date는 start_date 이후여야 합니다.',
      });
    }
  });
export type AdminTripCreateRequest = z.infer<typeof AdminTripCreateRequestSchema>;

export const AdminTripPagedResponseSchema = z.object({
  items: z.array(AdminTripSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
});
export type AdminTripPagedResponse = z.infer<typeof AdminTripPagedResponseSchema>;

export const AdminTripStatusRequestSchema = z.object({
  status: TripStatusSchema,
  access_reason: z.string().min(1).max(500),
});
export type AdminTripStatusRequest = z.infer<typeof AdminTripStatusRequestSchema>;

export const AdminOperationTargetSchema = z.enum(['trip', 'day', 'poi']);
export type AdminOperationTarget = z.infer<typeof AdminOperationTargetSchema>;

export const AdminOperationActionSchema = z.enum(['copy', 'move', 'delete']);
export type AdminOperationAction = z.infer<typeof AdminOperationActionSchema>;

export const AdminMoveDeletePolicySchema = z.enum(['move', 'delete', 'keep', 'orphan']);
export type AdminMoveDeletePolicy = z.infer<typeof AdminMoveDeletePolicySchema>;

export const AdminOperationPolicyOptionSchema = z.object({
  value: AdminMoveDeletePolicySchema,
  label: z.string(),
  allowed: z.boolean(),
  reason: z.string().nullable().default(null),
});
export type AdminOperationPolicyOption = z.infer<typeof AdminOperationPolicyOptionSchema>;

export const AdminOperationImpactSchema = z.object({
  target_type: AdminOperationTargetSchema,
  target_id: z.string().uuid().nullable().default(null),
  trip_id: z.string().uuid(),
  day_index: z.number().int().nullable().default(null),
  counts: z.record(z.string(), z.number().int()).default({}),
  policy_options: z.record(z.string(), z.array(AdminOperationPolicyOptionSchema)).default({}),
  warnings: z.array(z.string()).default([]),
});
export type AdminOperationImpact = z.infer<typeof AdminOperationImpactSchema>;

export const AdminOperationResultSchema = z.object({
  target_type: AdminOperationTargetSchema,
  action: AdminOperationActionSchema,
  source_trip_id: z.string().uuid(),
  target_trip_id: z.string().uuid().nullable().default(null),
  target_id: z.string().uuid().nullable().default(null),
  day_index: z.number().int().nullable().default(null),
  affected: z.record(z.string(), z.number().int()).default({}),
});
export type AdminOperationResult = z.infer<typeof AdminOperationResultSchema>;

export const AdminTripCopyRequestSchema = z.object({
  title: z.string().max(200).nullable().optional(),
  owner_user_id: z.string().uuid().nullable().optional(),
  scope: z.enum(['all', 'day', 'range']).default('all'),
  day_index: z.number().int().min(1).nullable().optional(),
  start_day_index: z.number().int().min(1).nullable().optional(),
  end_day_index: z.number().int().min(1).nullable().optional(),
  date_shift_days: z.number().int().min(-3650).max(3650).default(0),
  target_trip_id: z.string().uuid().nullable().optional(),
  access_reason: z.string().min(1).max(500),
});
export type AdminTripCopyRequest = z.infer<typeof AdminTripCopyRequestSchema>;

export const AdminTripMoveRequestSchema = z.object({
  owner_user_id: z.string().uuid(),
  access_reason: z.string().min(1).max(500),
});
export type AdminTripMoveRequest = z.infer<typeof AdminTripMoveRequestSchema>;

export const AdminTripDeleteRequestSchema = z.object({
  child_policy: z.enum(['keep', 'delete']).default('keep'),
  access_reason: z.string().min(1).max(500),
});
export type AdminTripDeleteRequest = z.infer<typeof AdminTripDeleteRequestSchema>;

export const AdminDayCopyRequestSchema = z.object({
  target_trip_id: z.string().uuid(),
  target_day_index: z.number().int().min(1),
  include_pois: z.boolean().default(true),
  include_attachments: z.boolean().default(true),
  access_reason: z.string().min(1).max(500),
});
export type AdminDayCopyRequest = z.infer<typeof AdminDayCopyRequestSchema>;

export const AdminDayMoveRequestSchema = z.object({
  target_trip_id: z.string().uuid(),
  target_day_index: z.number().int().min(1),
  poi_policy: z.enum(['move', 'delete']).default('move'),
  attachment_policy: z.enum(['move', 'delete']).default('move'),
  comment_policy: z.enum(['move', 'delete']).default('move'),
  access_reason: z.string().min(1).max(500),
});
export type AdminDayMoveRequest = z.infer<typeof AdminDayMoveRequestSchema>;

export const AdminDayDeleteRequestSchema = z.object({
  poi_policy: z.literal('delete').default('delete'),
  attachment_policy: z.literal('delete').default('delete'),
  comment_policy: z.literal('delete').default('delete'),
  access_reason: z.string().min(1).max(500),
});
export type AdminDayDeleteRequest = z.infer<typeof AdminDayDeleteRequestSchema>;

export const AdminPoiCopyRequestSchema = z.object({
  target_trip_id: z.string().uuid(),
  target_day_index: z.number().int().min(1),
  include_attachments: z.boolean().default(true),
  access_reason: z.string().min(1).max(500),
});
export type AdminPoiCopyRequest = z.infer<typeof AdminPoiCopyRequestSchema>;

export const AdminPoiMoveRequestSchema = z.object({
  target_trip_id: z.string().uuid(),
  target_day_index: z.number().int().min(1),
  attachment_policy: z.enum(['move', 'delete']).default('move'),
  comment_policy: z.enum(['move', 'delete']).default('move'),
  access_reason: z.string().min(1).max(500),
});
export type AdminPoiMoveRequest = z.infer<typeof AdminPoiMoveRequestSchema>;

export const AdminPoiDeleteRequestSchema = z.object({
  attachment_policy: z.literal('delete').default('delete'),
  comment_policy: z.literal('delete').default('delete'),
  access_reason: z.string().min(1).max(500),
});
export type AdminPoiDeleteRequest = z.infer<typeof AdminPoiDeleteRequestSchema>;

export const AdminPoiSummarySchema = z.object({
  attachment_id: z.string().uuid(),
  trip_id: z.string().uuid(),
  trip_title: z.string(),
  owner_user_id: z.string().uuid(),
  owner_email_masked: z.string(),
  day_index: z.number().int(),
  sort_order: z.string(),
  feature_id: z.string().nullable(),
  feature_label: z.string().nullable(),
  feature_link_broken_at: Iso8601Schema.nullable(),
  version: z.number().int(),
  created_at: Iso8601Schema,
  updated_at: Iso8601Schema,
});
export type AdminPoiSummary = z.infer<typeof AdminPoiSummarySchema>;

export const AdminPoiDetailSchema = AdminPoiSummarySchema.extend({
  added_by_user_id: z.string().uuid(),
  added_by_email_masked: z.string().nullable(),
  feature_snapshot: z.record(z.string(), z.unknown()),
  custom_marker_color: z.string().nullable(),
  custom_marker_icon: z.string().nullable(),
  planned_arrival_at: Iso8601Schema.nullable(),
  planned_departure_at: Iso8601Schema.nullable(),
  user_note: z.string().nullable(),
  budget_amount: NonNegativeDecimalStringSchema.nullable(),
  actual_amount: NonNegativeDecimalStringSchema.nullable(),
  currency: z.string(),
  user_url: z.string().nullable(),
  recent_audit: z.array(AdminAuditEntrySchema).default([]),
});
export type AdminPoiDetail = z.infer<typeof AdminPoiDetailSchema>;

export const AdminPoiCreateRequestSchema = z.object({
  trip_id: z.string().uuid(),
  day_index: z.number().int().min(1),
  sort_order: z.string().min(1).max(80),
  feature_id: z.string().min(1).max(200).nullable().optional(),
  feature_snapshot: z.record(z.string(), z.unknown()).default({}),
  custom_marker_color: z
    .string()
    .regex(/^P-\d{2}$/)
    .nullable()
    .optional(),
  custom_marker_icon: z.string().max(64).nullable().optional(),
  planned_arrival_at: Iso8601Schema.nullable().optional(),
  planned_departure_at: Iso8601Schema.nullable().optional(),
  user_note: z.string().nullable().optional(),
  budget_amount: z.number().nonnegative().nullable().optional(),
  actual_amount: z.number().nonnegative().nullable().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('KRW'),
  user_url: z.string().max(2000).nullable().optional(),
  access_reason: z.string().min(1).max(500),
});
export type AdminPoiCreateRequest = z.infer<typeof AdminPoiCreateRequestSchema>;

export const AdminPoiPagedResponseSchema = z.object({
  items: z.array(AdminPoiSummarySchema),
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int(),
});
export type AdminPoiPagedResponse = z.infer<typeof AdminPoiPagedResponseSchema>;

export const AdminPoiLinkStatusRequestSchema = z.object({
  broken: z.boolean(),
  access_reason: z.string().min(1).max(500),
});
export type AdminPoiLinkStatusRequest = z.infer<typeof AdminPoiLinkStatusRequestSchema>;

/** email_queue 행. */
export const AdminEmailEntrySchema = z.object({
  email_id: z.string().uuid(),
  to_email: z.string(),
  template: z.string(),
  status: z.enum([
    'pending',
    'sent',
    'delivered',
    'delivery_delayed',
    'bounced',
    'complained',
    'suppressed',
    'failed',
  ]),
  attempts: z.number().int(),
  last_error: z.string().nullable(),
  resend_id: z.string().nullable(),
  bounce_type: z.string().nullable(),
  scheduled_at: Iso8601Schema,
  sent_at: Iso8601Schema.nullable(),
});
export type AdminEmailEntry = z.infer<typeof AdminEmailEntrySchema>;

/** verify-chain 응답. */
export const AdminChainVerifySchema = z.object({
  valid: z.boolean(),
  broken_at: z.number().int().nullable(),
  rows_checked: z.number().int(),
});
export type AdminChainVerify = z.infer<typeof AdminChainVerifySchema>;

export const AdminBackupSnapshotRequestSchema = z.object({
  access_reason: z.string().min(1).max(500),
});
export type AdminBackupSnapshotRequest = z.infer<typeof AdminBackupSnapshotRequestSchema>;

export const AdminBackupSnapshotSchema = z.object({
  snapshot_id: z.string(),
  filename: z.string(),
  path: z.string(),
  size_bytes: z.number().int(),
  checksum_sha256: z.string().nullable(),
  status: z.enum(['available', 'verified']),
  created_at: Iso8601Schema,
});
export type AdminBackupSnapshot = z.infer<typeof AdminBackupSnapshotSchema>;

/** common `BackupRecord`(kortravelcommon `db_backup.BackupRecord.to_json()`) — `GET /admin/backup/records`. */
export const AdminBackupRecordSchema = z.object({
  role: z.string(),
  backup_id: z.string(),
  state: z.enum(['available', 'verified', 'unreadable']),
  reason: z.string().nullable(),
  pinned: z.boolean(),
  created_at: z.string().nullable(),
  database: z.string().nullable(),
  size_bytes: z.number().int().nullable(),
  sha256: z.string().nullable(),
  schema_revision: z.string().nullable(),
  server_version: z.string().nullable(),
  source_instance: z.string().nullable(),
  retention: z.enum(['default', 'scheduled', 'pinned']).nullable(),
  labels: z.record(z.string(), z.string()),
});
export type AdminBackupRecord = z.infer<typeof AdminBackupRecordSchema>;

export const AdminBackupRestoreFindingSchema = z.object({
  code: z.string(),
  blocking: z.boolean(),
  message: z.string(),
});

/** common UI `RestorePlan` — `GET /admin/backup/restore-hotswap/plan`. 서버가 실행 요청에서 재판정한다. */
export const AdminBackupRestorePlanSchema = z.object({
  run_id: z.string(),
  backup_id: z.string(),
  database: z.string(),
  staging: z.string(),
  previous: z.string(),
  confirm_phrase: z.string(),
  plan_digest: z.string(),
  findings: z.array(AdminBackupRestoreFindingSchema),
  steps: z.array(z.enum(['preflight', 'restoring', 'validating', 'draining', 'switching'])),
  notes: z.array(z.string()),
  can_run: z.boolean(),
  current_oid: z.number().int().nullable(),
  dump_sha256: z.string().nullable(),
});
export type AdminBackupRestorePlan = z.infer<typeof AdminBackupRestorePlanSchema>;

export const AdminBackupRestoreRequestSchema = z.object({
  snapshot_id: z.string().min(1).max(200),
  access_reason: z.string().min(5).max(500),
  confirm_schema_swap: z.boolean(),
  run_id: z.string().min(1).max(64),
  plan_digest: z.string().length(64),
  confirm: z.string().min(1).max(300),
});
export type AdminBackupRestoreRequest = z.infer<typeof AdminBackupRestoreRequestSchema>;

export const AdminBackupRestorePhaseSchema = z.object({
  name: z.enum(['preparing', 'restoring', 'validating', 'draining', 'switching']),
  status: z.enum(['pending', 'running', 'success', 'failed', 'skipped']),
  message: z.string().nullable(),
});
export type AdminBackupRestorePhase = z.infer<typeof AdminBackupRestorePhaseSchema>;

export const AdminBackupRestoreRunSchema = z.object({
  restore_id: z.string(),
  snapshot_id: z.string(),
  snapshot_path: z.string(),
  restore_schema: z.string(),
  previous_schema: z.string(),
  status: z.enum(['succeeded', 'failed']),
  phases: z.array(AdminBackupRestorePhaseSchema),
  started_at: Iso8601Schema,
  completed_at: Iso8601Schema,
});
export type AdminBackupRestoreRun = z.infer<typeof AdminBackupRestoreRunSchema>;
