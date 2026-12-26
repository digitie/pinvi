/**
 * 관리 목록에서 고를 수 있는 정렬 — 서버의 허용 목록(`apps/api/app/services/admin_sorts.py`)과 같다.
 * 여기 없는 이름을 보내면 서버가 422로 거절한다. 두 목록이 같은지는 `adminSorts.test.ts`가 명세로 확인한다.
 */
export const ADMIN_SORTS = {
  users: ['email', 'nickname', 'status', 'created_at'],
  trips: ['title', 'status', 'visibility', 'updated_at'],
  pois: ['feature_label', 'trip_title', 'day_index', 'sort_order', 'updated_at'],
  files: ['original_filename', 'created_at'],
  featureRequests: ['type', 'name', 'status', 'created_at'],
  featureReferenceReconciliations: ['event_sequence', 'status', 'observed_at'],
  noticePlans: ['title', 'category', 'is_published', 'updated_at'],
  emails: ['to_email', 'template', 'status', 'attempts', 'scheduled_at'],
  audit: ['log_id', 'action', 'occurred_at'],
  locationAudit: ['log_id', 'purpose', 'endpoint', 'occurred_at'],
  mcpTokens: ['name', 'status', 'expires_at', 'last_used_at', 'created_at'],
  dsrRequests: ['created_at', 'requester', 'request_type', 'status', 'due_at'],
  securityIncidents: [
    'detected_at',
    'severity',
    'status',
    'affected_user_count',
    'external_report_due_at',
  ],
  contentReports: ['target_type', 'reason_code', 'status', 'created_at'],
  retentionRuns: ['created_at', 'mode', 'status'],
  rateLimitBuckets: ['bucket', 'limit_name', 'count', 'remaining', 'expires_at'],
  rateLimitSuspicious: ['limit_name', 'count'],
  rateLimitOverrides: ['identity_label', 'limit_name', 'action', 'status', 'expires_at'],
  // 아래 넷은 PinVi 서버가 Map에 그대로 넘긴다.
  dedupReviews: [
    'total_score',
    'distance_m',
    'status',
    'feature_a_name',
    'feature_b_name',
    'created_at',
  ],
  integrityIssues: ['detected_at', 'severity', 'status', 'violation_type'],
  consistencyReports: ['started_at', 'finished_at', 'severity_max', 'case_count'],
  providerImportJobs: ['created_at', 'finished_at', 'status', 'progress', 'current_stage'],
} as const;

export type AdminSortList = keyof typeof ADMIN_SORTS;
export type AdminSortKey<L extends AdminSortList> = (typeof ADMIN_SORTS)[L][number];
export type AdminSortOrder = 'asc' | 'desc';

/** 정렬 질의. 비우면 서버의 기본 차례다. */
export interface AdminSortParams<L extends AdminSortList> {
  sort?: AdminSortKey<L>;
  order?: AdminSortOrder;
}

export function appendSort(
  qs: URLSearchParams,
  params: { sort?: string; order?: AdminSortOrder } | undefined,
  prefix = '',
) {
  if (!params?.sort) return;
  qs.set(`${prefix}sort`, params.sort);
  qs.set(`${prefix}order`, params.order ?? 'asc');
}
