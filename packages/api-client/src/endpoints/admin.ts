import {
  AdminActionRequestSchema,
  AdminAvatarApplyRequestSchema,
  AdminAvatarDeleteRequestSchema,
  AdminAvatarSettingsSchema,
  AdminAvatarSettingsUpdateRequestSchema,
  AdminApiCallEntrySchema,
  AdminAuditEntrySchema,
  AdminBackupRestoreRequestSchema,
  AdminBackupRestoreRunSchema,
  AdminBackupSnapshotRequestSchema,
  AdminBackupSnapshotSchema,
  AdminChainVerifySchema,
  AdminCategoryMappingItemSchema,
  AdminCategoryMappingRollbackRequestSchema,
  AdminCategoryMappingUpdateRequestSchema,
  AdminCategoryMappingsResponseSchema,
  AdminEmailEntrySchema,
  AdminEtlSummarySchema,
  AdminFeatureDetailSchema,
  AdminFeatureOverridesResponseSchema,
  AdminFeaturePagedResponseSchema,
  AdminFeatureSourcesResponseSchema,
  AdminFeatureWeatherValuesResponseSchema,
  AdminFileStorageSettingsSchema,
  AdminFileStorageSettingsUpdateRequestSchema,
  AdminUserFileQuotaUpdateRequestSchema,
  AdminUserLifecycleConfirmRequestSchema,
  AdminUserLifecycleRequestSchema,
  AdminUserRoleMutationRequestSchema,
  AdminUserSessionsResponseSchema,
  AdminFeatureSortOrderSchema,
  AdminFeatureLifecycleStateSchema,
  AdminFeaturePublicationStateSchema,
  AdminFeatureQualityStateSchema,
  AdminFeatureSortSchema,
  AdminFeatureRequestApproveSchema,
  AdminFeatureRequestPagedResponseSchema,
  AdminFeatureRequestRejectSchema,
  AdminFeatureRequestReconcileSchema,
  AdminFeatureRequestReconcileResultSchema,
  AdminFeatureRequestResultSchema,
  AdminFeatureReferenceReconciliationDetailSchema,
  AdminFeatureReferenceReconciliationPagedResponseSchema,
  AdminMcpTokenIssueRequestSchema,
  AdminLocationAuditEntrySchema,
  AdminDayCopyRequestSchema,
  AdminDayDeleteRequestSchema,
  AdminDayMoveRequestSchema,
  AdminDedupDecisionRequestSchema,
  AdminDedupDecisionResponseSchema,
  AdminDedupReviewPagedResponseSchema,
  AdminDevSafetyActionResultSchema,
  AdminDsrCompleteRequestSchema,
  AdminDsrIdentityCheckRequestSchema,
  AdminDsrProcessRequestSchema,
  AdminDsrRejectRequestSchema,
  AdminDsrRequestListResponseSchema,
  AdminDsrRequestRecordSchema,
  AdminContentModerationActionRequestSchema,
  AdminContentReportListResponseSchema,
  AdminContentReportRecordSchema,
  AdminEmailDeliverabilitySchema,
  AdminOperationImpactSchema,
  AdminOperationResultSchema,
  AdminResetRunRequestSchema,
  AdminResetStatusResponseSchema,
  AdminRateLimitAbuseSummarySchema,
  AdminRateLimitOverrideCreateRequestSchema,
  AdminRateLimitOverrideRecordSchema,
  AdminRateLimitOverrideRollbackRequestSchema,
  AdminRetentionApproveRequestSchema,
  AdminRetentionRevokeRequestSchema,
  AdminRetentionDryRunRequestSchema,
  AdminRetentionExecuteRequestSchema,
  StorageRetentionStatusSchema,
  StorageRetentionExecuteSchema,
  StorageRetentionResultSchema,
  AdminRetentionRunListResponseSchema,
  AdminRetentionRunSchema,
  AdminRetentionSummarySchema,
  AdminSeedScenarioListResponseSchema,
  AdminSeedScenarioRunRequestSchema,
  AdminSecurityIncidentCloseRequestSchema,
  AdminSecurityIncidentCreateRequestSchema,
  AdminSecurityIncidentDecisionRequestSchema,
  AdminSecurityIncidentListResponseSchema,
  AdminSecurityIncidentNotifyRequestSchema,
  AdminSecurityIncidentRecordSchema,
  AdminSecurityIncidentReportRequestSchema,
  AdminSecurityIncidentTriageRequestSchema,
  AdminConsistencyReportsResponseSchema,
  AdminDebugLogStreamStatusSchema,
  AdminIntegrityIssueActionRequestSchema,
  AdminIntegrityIssueActionResponseSchema,
  AdminPagedResponseSchema,
  AdminPoiCopyRequestSchema,
  AdminPoiCreateRequestSchema,
  AdminPoiDeleteRequestSchema,
  AdminPoiDetailSchema,
  AdminPoiLinkStatusRequestSchema,
  AdminPoiMoveRequestSchema,
  AdminPoiPagedResponseSchema,
  AdminProviderImportJobCancelRequestSchema,
  AdminProviderImportJobCancellationResultSchema,
  AdminProviderImportJobRecordSchema,
  AdminProviderImportJobsResponseSchema,
  AdminProviderSyncResponseSchema,
  AdminRequestTimelineResponseSchema,
  AdminIntegrityIssuesResponseSchema,
  AdminPermissionMatrixResponseSchema,
  AdminStatsOverviewSchema,
  AdminSystemSummarySchema,
  AdminSystemDetailSchema,
  AdminTripCopyRequestSchema,
  AdminTripCreateRequestSchema,
  AdminTripDeleteRequestSchema,
  AdminTripDetailSchema,
  AdminTripMoveRequestSchema,
  AdminTripPagedResponseSchema,
  AdminTripStatusRequestSchema,
  AdminUserDetailSchema,
  AdminUpstreamApiCallLogsResponseSchema,
  AdminUpstreamSystemLogsResponseSchema,
  AttachmentCreateSchema,
  AttachmentResponseSchema,
  AvatarUploadUrlRequestSchema,
  DownloadUrlResponseSchema,
  McpTokenRevokeRequestSchema,
  McpTokenIssueResponseSchema,
  McpTokenSchema,
  KorTravelMapCurationCollectionImportRequestSchema,
  KorTravelMapCurationCollectionImportResponseSchema,
  KorTravelMapCurationCutoverBackfillRequestSchema,
  KorTravelMapCurationCutoverBackfillResponseSchema,
  KorTravelMapCurationCutoverLegacyPreflightResponseSchema,
  NoticePlanCreateSchema,
  NoticePlanResponseSchema,
  NoticePlanUpdateSchema,
  NoticePoiCreateSchema,
  NoticePoiReorderRequestSchema,
  NoticePoiResponseSchema,
  NoticePoiUpdateSchema,
  UploadUrlResponseSchema,
  AttachmentLibraryPageSchema,
} from '@pinvi/schemas';
import { z } from 'zod';
import type { ApiClient } from '../client';

/**
 * Map 3축 cutover(`1f2bdc3a`) 이후 upstream이 받는 필터만 노출한다. legacy
 * `status`/`provider`/`datasetKey`는 Map에 없어 조용히 버려졌으므로 제거했다.
 */
export interface AdminFeatureListParams {
  q?: string;
  kind?: string[];
  category?: string[];
  lifecycleState?: z.infer<typeof AdminFeatureLifecycleStateSchema>[];
  publicationState?: z.infer<typeof AdminFeaturePublicationStateSchema>[];
  qualityState?: z.infer<typeof AdminFeatureQualityStateSchema>[];
  providerDatasetId?: number;
  hasCoord?: boolean;
  hasIssue?: boolean;
  issueType?: string[];
  updatedFrom?: string;
  updatedTo?: string;
  includeEnded?: boolean;
  pageSize?: number;
  cursor?: string;
  sort?: z.infer<typeof AdminFeatureSortSchema>;
  order?: z.infer<typeof AdminFeatureSortOrderSchema>;
}

export interface AdminProviderSyncListParams {
  key?: string;
}

export interface AdminProviderImportJobListParams {
  status?: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  loadBatchId?: string;
  parentJobId?: string;
  pageSize?: number;
  cursor?: string;
}

export type AdminProviderImportJobCancelBody = z.infer<
  typeof AdminProviderImportJobCancelRequestSchema
>;

export interface AdminDedupReviewListParams {
  q?: string;
  status?: string[];
  provider?: string[];
  datasetKey?: string[];
  kind?: string[];
  category?: string[];
  minScore?: number;
  maxScore?: number;
  pageSize?: number;
  cursor?: string;
}

export interface AdminCategoryMappingListParams {
  q?: string;
  includeCounts?: boolean;
  activeOnly?: boolean;
}

export interface AdminNoticePlanListParams {
  q?: string;
  category?: string;
  isPublished?: boolean;
  limit?: number;
}

export type AdminCategoryMappingUpdateBody = z.infer<
  typeof AdminCategoryMappingUpdateRequestSchema
>;
export type AdminCategoryMappingRollbackBody = z.infer<
  typeof AdminCategoryMappingRollbackRequestSchema
>;
export type AdminNoticePlanCreateBody = z.infer<typeof NoticePlanCreateSchema>;
export type AdminNoticePlanUpdateBody = z.infer<typeof NoticePlanUpdateSchema>;
export type AdminKorTravelMapCurationCollectionImportBody = z.infer<
  typeof KorTravelMapCurationCollectionImportRequestSchema
>;
export type AdminKorTravelMapCurationCutoverBackfillBody = z.infer<
  typeof KorTravelMapCurationCutoverBackfillRequestSchema
>;
export type AdminNoticePoiCreateBody = z.infer<typeof NoticePoiCreateSchema>;
export type AdminNoticePoiUpdateBody = z.infer<typeof NoticePoiUpdateSchema>;
export type AdminNoticePoiReorderBody = z.infer<typeof NoticePoiReorderRequestSchema>;
export type AdminNoticeAttachmentCreateBody = z.infer<typeof AttachmentCreateSchema>;

export type AdminSeedScenarioRunBody = z.infer<typeof AdminSeedScenarioRunRequestSchema>;

export type AdminResetRunBody = z.infer<typeof AdminResetRunRequestSchema>;

export type AdminRetentionDryRunBody = z.infer<typeof AdminRetentionDryRunRequestSchema>;
export type AdminRetentionApproveRequest = z.infer<typeof AdminRetentionApproveRequestSchema>;
export type AdminRetentionRevokeRequest = z.infer<typeof AdminRetentionRevokeRequestSchema>;

export type AdminRetentionExecuteBody = z.infer<typeof AdminRetentionExecuteRequestSchema>;

export interface AdminRateLimitAbuseParams {
  limitName?: string;
  pageSize?: number;
}

export type AdminRateLimitOverrideCreateBody = z.infer<
  typeof AdminRateLimitOverrideCreateRequestSchema
>;
export type AdminRateLimitOverrideRollbackBody = z.infer<
  typeof AdminRateLimitOverrideRollbackRequestSchema
>;

export interface AdminSecurityIncidentListParams {
  status?: 'detected' | 'triage' | 'notification_decision' | 'reported' | 'closed';
  severity?: 'low' | 'medium' | 'high' | 'critical';
  overdue?: 'cpo_review' | 'external_report';
  pageSize?: number;
}

export type AdminSecurityIncidentCreateBody = z.infer<
  typeof AdminSecurityIncidentCreateRequestSchema
>;
export type AdminSecurityIncidentTriageBody = z.infer<
  typeof AdminSecurityIncidentTriageRequestSchema
>;
export type AdminSecurityIncidentDecisionBody = z.infer<
  typeof AdminSecurityIncidentDecisionRequestSchema
>;
export type AdminSecurityIncidentNotifyBody = z.infer<
  typeof AdminSecurityIncidentNotifyRequestSchema
>;
export type AdminSecurityIncidentReportBody = z.infer<
  typeof AdminSecurityIncidentReportRequestSchema
>;
export type AdminSecurityIncidentCloseBody = z.infer<
  typeof AdminSecurityIncidentCloseRequestSchema
>;

export interface AdminDsrRequestListParams {
  status?: 'received' | 'identity_check' | 'processing' | 'completed' | 'rejected' | 'withdrawn';
  requestType?: 'access' | 'correction' | 'delete' | 'suspend';
  overdue?: boolean;
  pageSize?: number;
}

export type AdminDsrIdentityCheckBody = z.infer<typeof AdminDsrIdentityCheckRequestSchema>;
export type AdminDsrProcessBody = z.infer<typeof AdminDsrProcessRequestSchema>;
export type AdminDsrCompleteBody = z.infer<typeof AdminDsrCompleteRequestSchema>;
export type AdminDsrRejectBody = z.infer<typeof AdminDsrRejectRequestSchema>;

export interface AdminContentReportListParams {
  status?:
    'received' | 'reviewing' | 'hidden' | 'taken_down' | 'rejected' | 'appealed' | 'restored';
  targetType?: 'trip' | 'comment' | 'attachment' | 'share_link';
  pageSize?: number;
}

export type AdminContentModerationActionBody = z.infer<
  typeof AdminContentModerationActionRequestSchema
>;

export interface AdminIntegrityIssueListParams {
  source?: 'all' | 'kor_travel_map' | 'pinvi_app';
  status?: 'open' | 'acknowledged' | 'resolved' | 'ignored';
  severity?: 'info' | 'warning' | 'error' | 'critical';
  violationType?: string;
  provider?: string;
  datasetKey?: string;
  featureId?: string;
  pageSize?: number;
  cursor?: string;
}

export interface AdminConsistencyReportListParams {
  severityMax?: 'OK' | 'WARN' | 'ERROR';
  pageSize?: number;
  cursor?: string;
}

export type AdminIntegrityIssueActionBody = z.infer<typeof AdminIntegrityIssueActionRequestSchema>;

export interface AdminSystemLogListParams {
  level?: 'debug' | 'info' | 'warning' | 'error' | 'critical';
  source?: string;
  q?: string;
  requestId?: string;
  pageSize?: number;
  cursor?: string;
}

export interface AdminUpstreamApiCallLogListParams {
  method?: string;
  minStatus?: number;
  path?: string;
  requestId?: string;
  pageSize?: number;
  cursor?: string;
}

export interface AdminFileListParams {
  page?: number;
  limit?: number;
  q?: string;
  scope?: 'trip' | 'day' | 'poi' | 'curated_plan' | 'curated_poi';
  userId?: string;
  tripId?: string;
}

function appendValues(qs: URLSearchParams, key: string, values: string[] | undefined) {
  for (const value of values ?? []) {
    if (value) qs.append(key, value);
  }
}

/** `docs/api/admin.md` Sprint 3 범위. */
/**
 * 클라이언트 시간 예산을 **끄는** 호출(T-316 요청 수명 계약 ④).
 *
 * 서버가 자체 예산으로 끝을 보장하는 동기 대량 작업들이다 — 클라이언트가 먼저 끊으면
 * (a) 성공한 작업을 실패로 표시하고 (b) 재시도가 두 번째 실행을 부른다. 서버 예산은
 * `pinvi_backup_timeout_seconds`(900s)·`pinvi_restore_timeout_seconds`(3600s) 등 env로 조정되므로
 * 클라이언트에 숫자를 복제하지 않고 아예 끈다.
 */
const NO_CLIENT_DEADLINE = 0;

export const adminApi = (client: ApiClient) => ({
  getStatsOverview: () =>
    client.request('/admin/stats/overview', {
      method: 'GET',
      schema: AdminStatsOverviewSchema,
    }),

  getSystemSummary: () =>
    client.request('/admin/system/summary', {
      method: 'GET',
      schema: AdminSystemSummarySchema,
    }),

  getSystemDetail: () =>
    client.request('/admin/system/detail', {
      method: 'GET',
      schema: AdminSystemDetailSchema,
    }),

  getEtlSummary: (options: { signal?: AbortSignal } = {}) =>
    client.request('/admin/etl/summary', {
      signal: options.signal,
      method: 'GET',
      schema: AdminEtlSummarySchema,
    }),

  listProviderSync: (params: AdminProviderSyncListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.key) qs.set('key', params.key);
    const path = `/admin/provider-sync${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminProviderSyncResponseSchema,
    });
  },

  listProviderImportJobs: (params: AdminProviderImportJobListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.loadBatchId) qs.set('load_batch_id', params.loadBatchId);
    if (params.parentJobId) qs.set('parent_job_id', params.parentJobId);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    const path = `/admin/provider-sync/import-jobs${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminProviderImportJobsResponseSchema,
    });
  },

  getProviderImportJob: (jobId: string) =>
    client.request(`/admin/provider-sync/import-jobs/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      schema: AdminProviderImportJobRecordSchema,
    }),

  cancelProviderImportJob: (jobId: string, body: AdminProviderImportJobCancelBody) =>
    client.request(`/admin/provider-sync/import-jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify(body),
      schema: AdminProviderImportJobCancellationResultSchema,
    }),

  listDedupReviews: (params: AdminDedupReviewListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    appendValues(qs, 'status', params.status);
    appendValues(qs, 'provider', params.provider);
    appendValues(qs, 'dataset_key', params.datasetKey);
    appendValues(qs, 'kind', params.kind);
    appendValues(qs, 'category', params.category);
    if (params.minScore !== undefined) qs.set('min_score', String(params.minScore));
    if (params.maxScore !== undefined) qs.set('max_score', String(params.maxScore));
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    const path = `/admin/dedup-review${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminDedupReviewPagedResponseSchema,
    });
  },

  decideDedupReview: (reviewId: string, body: z.infer<typeof AdminDedupDecisionRequestSchema>) =>
    client.request(`/admin/dedup-review/${encodeURIComponent(reviewId)}/verdict`, {
      method: 'POST',
      body: JSON.stringify(AdminDedupDecisionRequestSchema.parse(body)),
      schema: AdminDedupDecisionResponseSchema,
    }),

  listCategoryMappings: (params: AdminCategoryMappingListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.includeCounts !== undefined) qs.set('include_counts', String(params.includeCounts));
    if (params.activeOnly !== undefined) qs.set('active_only', String(params.activeOnly));
    const path = `/admin/category-mappings${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminCategoryMappingsResponseSchema,
    });
  },

  updateCategoryMapping: (categoryKey: string, body: AdminCategoryMappingUpdateBody) =>
    client.request(`/admin/category-mappings/${encodeURIComponent(categoryKey)}`, {
      method: 'PATCH',
      body: JSON.stringify(AdminCategoryMappingUpdateRequestSchema.parse(body)),
      schema: AdminCategoryMappingItemSchema,
    }),

  rollbackCategoryMapping: (categoryKey: string, body: AdminCategoryMappingRollbackBody) =>
    client.request(`/admin/category-mappings/${encodeURIComponent(categoryKey)}`, {
      method: 'DELETE',
      body: JSON.stringify(AdminCategoryMappingRollbackRequestSchema.parse(body)),
      schema: AdminCategoryMappingItemSchema,
    }),

  listNoticePlans: (params: AdminNoticePlanListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category) qs.set('category', params.category);
    if (params.isPublished !== undefined) qs.set('is_published', String(params.isPublished));
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/notice-plans${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: z.array(NoticePlanResponseSchema),
    });
  },

  importKorTravelMapCurationCollection: (
    body: AdminKorTravelMapCurationCollectionImportBody,
    idempotencyKey: string,
  ) =>
    client.request('/admin/notice-plans/imports/kor-travel-map-curation-collections', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(KorTravelMapCurationCollectionImportRequestSchema.parse(body)),
      schema: KorTravelMapCurationCollectionImportResponseSchema,
      // upstream snapshot fetch를 동기로 기다린다(재시도×restart로 45초 이상 가능).
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  getKorTravelMapCurationCutoverLegacyPreflight: () =>
    client.request('/admin/notice-plans/curation-cutover/legacy-preflight', {
      method: 'GET',
      schema: KorTravelMapCurationCutoverLegacyPreflightResponseSchema,
    }),

  backfillKorTravelMapCurationCutover: (
    body: AdminKorTravelMapCurationCutoverBackfillBody,
    idempotencyKey: string,
  ) =>
    client.request('/admin/notice-plans/curation-cutover/backfills', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(KorTravelMapCurationCutoverBackfillRequestSchema.parse(body)),
      schema: KorTravelMapCurationCutoverBackfillResponseSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  createNoticePlan: (body: AdminNoticePlanCreateBody) =>
    client.request('/admin/notice-plans', {
      method: 'POST',
      body: JSON.stringify(NoticePlanCreateSchema.parse(body)),
      schema: NoticePlanResponseSchema,
    }),

  getNoticePlan: (planId: string) =>
    client.request(`/admin/notice-plans/${encodeURIComponent(planId)}`, {
      method: 'GET',
      schema: NoticePlanResponseSchema,
    }),

  updateNoticePlan: (planId: string, body: AdminNoticePlanUpdateBody, version?: number) =>
    client.request(`/admin/notice-plans/${encodeURIComponent(planId)}`, {
      method: 'PATCH',
      headers: version ? { 'If-Match': String(version) } : undefined,
      body: JSON.stringify(NoticePlanUpdateSchema.parse(body)),
      schema: NoticePlanResponseSchema,
    }),

  deleteNoticePlan: (planId: string, version?: number) =>
    client.requestNoContent(`/admin/notice-plans/${encodeURIComponent(planId)}`, {
      method: 'DELETE',
      headers: version ? { 'If-Match': String(version) } : undefined,
    }),

  createNoticePoi: (planId: string, body: AdminNoticePoiCreateBody) =>
    client.request(`/admin/notice-plans/${encodeURIComponent(planId)}/pois`, {
      method: 'POST',
      body: JSON.stringify(NoticePoiCreateSchema.parse(body)),
      schema: NoticePoiResponseSchema,
    }),

  updateNoticePoi: (
    planId: string,
    poiId: string,
    body: AdminNoticePoiUpdateBody,
    version?: number,
  ) =>
    client.request(
      `/admin/notice-plans/${encodeURIComponent(planId)}/pois/${encodeURIComponent(poiId)}`,
      {
        method: 'PATCH',
        headers: version ? { 'If-Match': String(version) } : undefined,
        body: JSON.stringify(NoticePoiUpdateSchema.parse(body)),
        schema: NoticePoiResponseSchema,
      },
    ),

  deleteNoticePoi: (planId: string, poiId: string, version?: number) =>
    client.requestNoContent(
      `/admin/notice-plans/${encodeURIComponent(planId)}/pois/${encodeURIComponent(poiId)}`,
      {
        method: 'DELETE',
        headers: version ? { 'If-Match': String(version) } : undefined,
      },
    ),

  reorderNoticePois: (planId: string, body: AdminNoticePoiReorderBody) =>
    client.request(`/admin/notice-plans/${encodeURIComponent(planId)}/pois/reorder`, {
      method: 'POST',
      body: JSON.stringify(NoticePoiReorderRequestSchema.parse(body)),
      schema: z.array(NoticePoiResponseSchema),
    }),

  listNoticePlanAttachments: (planId: string) =>
    client.request(`/admin/notice-plans/${encodeURIComponent(planId)}/attachments`, {
      method: 'GET',
      schema: z.array(AttachmentResponseSchema),
    }),

  createNoticePlanAttachment: (planId: string, body: AdminNoticeAttachmentCreateBody) =>
    client.request(`/admin/notice-plans/${encodeURIComponent(planId)}/attachments`, {
      method: 'POST',
      body: JSON.stringify(AttachmentCreateSchema.parse(body)),
      schema: AttachmentResponseSchema,
    }),

  deleteNoticePlanAttachment: (planId: string, attachmentId: string) =>
    client.requestNoContent(
      `/admin/notice-plans/${encodeURIComponent(planId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { method: 'DELETE' },
    ),

  listNoticePoiAttachments: (planId: string, poiId: string) =>
    client.request(
      `/admin/notice-plans/${encodeURIComponent(planId)}/pois/${encodeURIComponent(poiId)}/attachments`,
      {
        method: 'GET',
        schema: z.array(AttachmentResponseSchema),
      },
    ),

  createNoticePoiAttachment: (
    planId: string,
    poiId: string,
    body: AdminNoticeAttachmentCreateBody,
  ) =>
    client.request(
      `/admin/notice-plans/${encodeURIComponent(planId)}/pois/${encodeURIComponent(poiId)}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(AttachmentCreateSchema.parse(body)),
        schema: AttachmentResponseSchema,
      },
    ),

  deleteNoticePoiAttachment: (planId: string, poiId: string, attachmentId: string) =>
    client.requestNoContent(
      `/admin/notice-plans/${encodeURIComponent(planId)}/pois/${encodeURIComponent(poiId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { method: 'DELETE' },
    ),

  listSeedScenarios: () =>
    client.request('/admin/seed/scenarios', {
      method: 'GET',
      schema: AdminSeedScenarioListResponseSchema,
    }),

  runSeedScenario: (scenarioKey: string, body: AdminSeedScenarioRunBody) =>
    client.request(`/admin/seed/scenarios/${encodeURIComponent(scenarioKey)}`, {
      method: 'POST',
      body: JSON.stringify(AdminSeedScenarioRunRequestSchema.parse(body)),
      schema: AdminDevSafetyActionResultSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  getResetStatus: () =>
    client.request('/admin/reset/status', {
      method: 'GET',
      schema: AdminResetStatusResponseSchema,
    }),

  runReset: (body: AdminResetRunBody) =>
    client.request('/admin/reset', {
      method: 'POST',
      body: JSON.stringify(AdminResetRunRequestSchema.parse(body)),
      schema: AdminDevSafetyActionResultSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  getRetentionSummary: () =>
    client.request('/admin/retention/summary', {
      method: 'GET',
      schema: AdminRetentionSummarySchema,
    }),

  listRetentionRuns: (pageSize = 20) => {
    const qs = new URLSearchParams();
    qs.set('page_size', String(pageSize));
    return client.request(`/admin/retention/runs?${qs.toString()}`, {
      method: 'GET',
      schema: AdminRetentionRunListResponseSchema,
    });
  },

  createRetentionDryRun: (body: AdminRetentionDryRunBody) =>
    client.request('/admin/retention/dry-run', {
      method: 'POST',
      body: JSON.stringify(AdminRetentionDryRunRequestSchema.parse(body)),
      schema: AdminRetentionRunSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  approveScheduledRetention: (runId: string, body: AdminRetentionApproveRequest) =>
    client.request(`/admin/retention/runs/${encodeURIComponent(runId)}/approve`, {
      method: 'POST',
      body: JSON.stringify(AdminRetentionApproveRequestSchema.parse(body)),
      schema: AdminRetentionRunSchema,
    }),

  revokeScheduledRetention: (runId: string, body: AdminRetentionRevokeRequest) =>
    client.request(`/admin/retention/runs/${encodeURIComponent(runId)}/revoke`, {
      method: 'POST',
      body: JSON.stringify(AdminRetentionRevokeRequestSchema.parse(body)),
      schema: z.object({ revoked: z.number().int() }),
    }),

  getStorageRetention: () =>
    client.request('/admin/storage-retention', { schema: StorageRetentionStatusSchema }),
  executeStorageRetention: (body: z.infer<typeof StorageRetentionExecuteSchema>) =>
    client.request('/admin/storage-retention/execute', {
      method: 'POST',
      body: JSON.stringify(StorageRetentionExecuteSchema.parse(body)),
      schema: StorageRetentionResultSchema,
      timeoutMs: 180_000,
    }),

  executeRetention: (body: AdminRetentionExecuteBody) =>
    client.request('/admin/retention/execute', {
      method: 'POST',
      body: JSON.stringify(AdminRetentionExecuteRequestSchema.parse(body)),
      schema: AdminRetentionRunSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  getRateLimitAbuseSummary: (params: AdminRateLimitAbuseParams = {}) => {
    const qs = new URLSearchParams();
    if (params.limitName) qs.set('limit_name', params.limitName);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    const path = `/admin/abuse${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminRateLimitAbuseSummarySchema,
    });
  },

  createRateLimitOverride: (body: AdminRateLimitOverrideCreateBody) =>
    client.request('/admin/abuse/overrides', {
      method: 'POST',
      body: JSON.stringify(AdminRateLimitOverrideCreateRequestSchema.parse(body)),
      schema: AdminRateLimitOverrideRecordSchema,
    }),

  rollbackRateLimitOverride: (overrideId: string, body: AdminRateLimitOverrideRollbackBody) =>
    client.request(`/admin/abuse/overrides/${encodeURIComponent(overrideId)}/rollback`, {
      method: 'POST',
      body: JSON.stringify(AdminRateLimitOverrideRollbackRequestSchema.parse(body)),
      schema: AdminRateLimitOverrideRecordSchema,
    }),

  listSecurityIncidents: (params: AdminSecurityIncidentListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.severity) qs.set('severity', params.severity);
    if (params.overdue) qs.set('overdue', params.overdue);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    const path = `/admin/incidents${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminSecurityIncidentListResponseSchema,
    });
  },

  createSecurityIncident: (body: AdminSecurityIncidentCreateBody) =>
    client.request('/admin/incidents', {
      method: 'POST',
      body: JSON.stringify(AdminSecurityIncidentCreateRequestSchema.parse(body)),
      schema: AdminSecurityIncidentRecordSchema,
    }),

  triageSecurityIncident: (incidentId: string, body: AdminSecurityIncidentTriageBody) =>
    client.request(`/admin/incidents/${encodeURIComponent(incidentId)}/triage`, {
      method: 'POST',
      body: JSON.stringify(AdminSecurityIncidentTriageRequestSchema.parse(body)),
      schema: AdminSecurityIncidentRecordSchema,
    }),

  decideSecurityIncidentNotification: (
    incidentId: string,
    body: AdminSecurityIncidentDecisionBody,
  ) =>
    client.request(`/admin/incidents/${encodeURIComponent(incidentId)}/notification-decision`, {
      method: 'POST',
      body: JSON.stringify(AdminSecurityIncidentDecisionRequestSchema.parse(body)),
      schema: AdminSecurityIncidentRecordSchema,
    }),

  notifySecurityIncidentSubjects: (incidentId: string, body: AdminSecurityIncidentNotifyBody) =>
    client.request(`/admin/incidents/${encodeURIComponent(incidentId)}/notify`, {
      method: 'POST',
      body: JSON.stringify(AdminSecurityIncidentNotifyRequestSchema.parse(body)),
      schema: AdminSecurityIncidentRecordSchema,
    }),

  reportSecurityIncidentExternal: (incidentId: string, body: AdminSecurityIncidentReportBody) =>
    client.request(`/admin/incidents/${encodeURIComponent(incidentId)}/report`, {
      method: 'POST',
      body: JSON.stringify(AdminSecurityIncidentReportRequestSchema.parse(body)),
      schema: AdminSecurityIncidentRecordSchema,
    }),

  closeSecurityIncident: (incidentId: string, body: AdminSecurityIncidentCloseBody) =>
    client.request(`/admin/incidents/${encodeURIComponent(incidentId)}/close`, {
      method: 'POST',
      body: JSON.stringify(AdminSecurityIncidentCloseRequestSchema.parse(body)),
      schema: AdminSecurityIncidentRecordSchema,
    }),

  listDsrRequests: (params: AdminDsrRequestListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.requestType) qs.set('request_type', params.requestType);
    if (params.overdue !== undefined) qs.set('overdue', String(params.overdue));
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    const path = `/admin/dsr${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminDsrRequestListResponseSchema,
    });
  },

  identityCheckDsrRequest: (requestId: string, body: AdminDsrIdentityCheckBody) =>
    client.request(`/admin/dsr/${encodeURIComponent(requestId)}/identity-check`, {
      method: 'POST',
      body: JSON.stringify(AdminDsrIdentityCheckRequestSchema.parse(body)),
      schema: AdminDsrRequestRecordSchema,
    }),

  processDsrRequest: (requestId: string, body: AdminDsrProcessBody) =>
    client.request(`/admin/dsr/${encodeURIComponent(requestId)}/process`, {
      method: 'POST',
      body: JSON.stringify(AdminDsrProcessRequestSchema.parse(body)),
      schema: AdminDsrRequestRecordSchema,
    }),

  completeDsrRequest: (requestId: string, body: AdminDsrCompleteBody) =>
    client.request(`/admin/dsr/${encodeURIComponent(requestId)}/complete`, {
      method: 'POST',
      body: JSON.stringify(AdminDsrCompleteRequestSchema.parse(body)),
      schema: AdminDsrRequestRecordSchema,
    }),

  rejectDsrRequest: (requestId: string, body: AdminDsrRejectBody) =>
    client.request(`/admin/dsr/${encodeURIComponent(requestId)}/reject`, {
      method: 'POST',
      body: JSON.stringify(AdminDsrRejectRequestSchema.parse(body)),
      schema: AdminDsrRequestRecordSchema,
    }),

  listContentReports: (params: AdminContentReportListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.targetType) qs.set('target_type', params.targetType);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    const path = `/admin/moderation/reports${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminContentReportListResponseSchema,
    });
  },

  reviewContentReport: (reportId: string, body: AdminContentModerationActionBody) =>
    client.request(`/admin/moderation/reports/${encodeURIComponent(reportId)}/review`, {
      method: 'POST',
      body: JSON.stringify(AdminContentModerationActionRequestSchema.parse(body)),
      schema: AdminContentReportRecordSchema,
    }),

  hideContentReport: (reportId: string, body: AdminContentModerationActionBody) =>
    client.request(`/admin/moderation/reports/${encodeURIComponent(reportId)}/hide`, {
      method: 'POST',
      body: JSON.stringify(AdminContentModerationActionRequestSchema.parse(body)),
      schema: AdminContentReportRecordSchema,
    }),

  takedownContentReport: (reportId: string, body: AdminContentModerationActionBody) =>
    client.request(`/admin/moderation/reports/${encodeURIComponent(reportId)}/takedown`, {
      method: 'POST',
      body: JSON.stringify(AdminContentModerationActionRequestSchema.parse(body)),
      schema: AdminContentReportRecordSchema,
    }),

  restoreContentReport: (reportId: string, body: AdminContentModerationActionBody) =>
    client.request(`/admin/moderation/reports/${encodeURIComponent(reportId)}/restore`, {
      method: 'POST',
      body: JSON.stringify(AdminContentModerationActionRequestSchema.parse(body)),
      schema: AdminContentReportRecordSchema,
    }),

  rejectContentReport: (reportId: string, body: AdminContentModerationActionBody) =>
    client.request(`/admin/moderation/reports/${encodeURIComponent(reportId)}/reject`, {
      method: 'POST',
      body: JSON.stringify(AdminContentModerationActionRequestSchema.parse(body)),
      schema: AdminContentReportRecordSchema,
    }),

  listIntegrityIssues: (params: AdminIntegrityIssueListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.source) qs.set('source', params.source);
    if (params.status) qs.set('status', params.status);
    if (params.severity) qs.set('severity', params.severity);
    if (params.violationType) qs.set('violation_type', params.violationType);
    if (params.provider) qs.set('provider', params.provider);
    if (params.datasetKey) qs.set('dataset_key', params.datasetKey);
    if (params.featureId) qs.set('feature_id', params.featureId);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    const path = `/admin/integrity/issues${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminIntegrityIssuesResponseSchema,
    });
  },

  actionIntegrityIssue: (issueId: string, body: AdminIntegrityIssueActionBody) =>
    client.request(`/admin/integrity/issues/${encodeURIComponent(issueId)}/action`, {
      method: 'POST',
      body: JSON.stringify(AdminIntegrityIssueActionRequestSchema.parse(body)),
      schema: AdminIntegrityIssueActionResponseSchema,
    }),

  listConsistencyReports: (params: AdminConsistencyReportListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.severityMax) qs.set('severity_max', params.severityMax);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    const path = `/admin/integrity/reports${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminConsistencyReportsResponseSchema,
    });
  },

  listUpstreamSystemLogs: (params: AdminSystemLogListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.level) qs.set('level', params.level);
    if (params.source) qs.set('source', params.source);
    if (params.q) qs.set('q', params.q);
    if (params.requestId) qs.set('request_id', params.requestId);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    const path = `/admin/debug/logs/system${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminUpstreamSystemLogsResponseSchema,
    });
  },

  listUpstreamApiCallLogs: (params: AdminUpstreamApiCallLogListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.method) qs.set('method', params.method);
    if (params.minStatus !== undefined) qs.set('min_status', String(params.minStatus));
    if (params.path) qs.set('path', params.path);
    if (params.requestId) qs.set('request_id', params.requestId);
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    const path = `/admin/debug/logs/api-calls${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminUpstreamApiCallLogsResponseSchema,
    });
  },

  getDebugLogStreamStatus: () =>
    client.request('/admin/debug/logs/stream/status', {
      method: 'GET',
      schema: AdminDebugLogStreamStatusSchema,
    }),

  getRequestTimeline: (requestId: string) =>
    client.request(`/admin/debug/request/${encodeURIComponent(requestId)}`, {
      method: 'GET',
      schema: AdminRequestTimelineResponseSchema,
    }),

  getAvatarSettings: () =>
    client.request('/admin/settings/avatar', {
      method: 'GET',
      schema: AdminAvatarSettingsSchema,
    }),

  updateAvatarSettings: (body: z.infer<typeof AdminAvatarSettingsUpdateRequestSchema>) =>
    client.request('/admin/settings/avatar', {
      method: 'PUT',
      body: JSON.stringify(AdminAvatarSettingsUpdateRequestSchema.parse(body)),
      schema: AdminAvatarSettingsSchema,
    }),

  getFileSettings: () =>
    client.request('/admin/settings/files', {
      method: 'GET',
      schema: AdminFileStorageSettingsSchema,
    }),

  updateFileSettings: (body: z.infer<typeof AdminFileStorageSettingsUpdateRequestSchema>) =>
    client.request('/admin/settings/files', {
      method: 'PUT',
      body: JSON.stringify(AdminFileStorageSettingsUpdateRequestSchema.parse(body)),
      schema: AdminFileStorageSettingsSchema,
    }),

  listFiles: (params: AdminFileListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.q) qs.set('q', params.q);
    if (params.scope) qs.set('scope', params.scope);
    if (params.userId) qs.set('user_id', params.userId);
    if (params.tripId) qs.set('trip_id', params.tripId);
    return client.request(`/admin/files${qs.toString() ? `?${qs.toString()}` : ''}`, {
      method: 'GET',
      schema: AttachmentLibraryPageSchema,
    });
  },

  fileDownloadUrl: (attachmentId: string) =>
    client.request(`/admin/files/${attachmentId}/download-url`, {
      method: 'GET',
      schema: DownloadUrlResponseSchema,
    }),

  deleteFile: (attachmentId: string, body: z.infer<typeof AdminActionRequestSchema>) =>
    client.requestNoContent(`/admin/files/${attachmentId}`, {
      method: 'DELETE',
      body: JSON.stringify(AdminActionRequestSchema.parse(body)),
    }),

  /** kor-travel-map admin feature 목록 proxy (T-209, read-only). */
  listFeatures: (params: AdminFeatureListParams = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    appendValues(qs, 'kind', params.kind);
    appendValues(qs, 'category', params.category);
    appendValues(qs, 'lifecycle_state', params.lifecycleState);
    appendValues(qs, 'publication_state', params.publicationState);
    appendValues(qs, 'quality_state', params.qualityState);
    appendValues(qs, 'issue_type', params.issueType);
    if (params.providerDatasetId !== undefined)
      qs.set('provider_dataset_id', String(params.providerDatasetId));
    if (params.hasCoord !== undefined) qs.set('has_coord', String(params.hasCoord));
    if (params.hasIssue !== undefined) qs.set('has_issue', String(params.hasIssue));
    if (params.updatedFrom) qs.set('updated_from', params.updatedFrom);
    if (params.updatedTo) qs.set('updated_to', params.updatedTo);
    if (params.includeEnded !== undefined) qs.set('include_ended', String(params.includeEnded));
    if (params.pageSize) qs.set('page_size', String(params.pageSize));
    if (params.cursor) qs.set('cursor', params.cursor);
    if (params.sort) qs.set('sort', params.sort);
    if (params.order) qs.set('order', params.order);
    const path = `/admin/features${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminFeaturePagedResponseSchema,
    });
  },

  getFeature: (featureId: string) =>
    client.request(`/admin/features/${encodeURIComponent(featureId)}`, {
      method: 'GET',
      schema: AdminFeatureDetailSchema,
    }),

  getFeatureSources: (featureId: string) =>
    client.request(`/admin/features/${encodeURIComponent(featureId)}/sources`, {
      method: 'GET',
      schema: AdminFeatureSourcesResponseSchema,
    }),

  getFeatureOverrides: (featureId: string) =>
    client.request(`/admin/features/${encodeURIComponent(featureId)}/overrides`, {
      method: 'GET',
      schema: AdminFeatureOverridesResponseSchema,
    }),

  getFeatureWeatherValues: (featureId: string) =>
    client.request(`/admin/features/${encodeURIComponent(featureId)}/weather-values`, {
      method: 'GET',
      schema: AdminFeatureWeatherValuesResponseSchema,
    }),

  /** 사용자 feature 제안 검토 큐 (T-179). */
  listFeatureRequests: (params: { status?: string; page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/feature-requests${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminFeatureRequestPagedResponseSchema,
    });
  },

  approveFeatureRequest: (
    requestId: string,
    body: z.infer<typeof AdminFeatureRequestApproveSchema>,
    options: { dryRun?: boolean } = {},
  ) =>
    client.request(
      `/admin/feature-requests/${requestId}/approve${options.dryRun ? '?dry_run=true' : ''}`,
      {
        method: 'POST',
        body: JSON.stringify(AdminFeatureRequestApproveSchema.parse(body)),
        schema: AdminFeatureRequestResultSchema,
      },
    ),

  reconcileFeatureRequestCommand: (
    requestId: string,
    body: z.infer<typeof AdminFeatureRequestReconcileSchema>,
  ) =>
    client.request(
      `/admin/feature-requests/${encodeURIComponent(requestId)}/reconcile-map-command`,
      {
        method: 'POST',
        body: JSON.stringify(AdminFeatureRequestReconcileSchema.parse(body)),
        schema: AdminFeatureRequestReconcileResultSchema,
      },
    ),

  rejectFeatureRequest: (
    requestId: string,
    body: z.infer<typeof AdminFeatureRequestRejectSchema>,
  ) =>
    client.request(`/admin/feature-requests/${requestId}/reject`, {
      method: 'POST',
      body: JSON.stringify(AdminFeatureRequestRejectSchema.parse(body)),
      schema: AdminFeatureRequestResultSchema,
    }),

  deleteFeatureRequest: (
    requestId: string,
    body: z.infer<typeof AdminFeatureRequestRejectSchema>,
  ) =>
    client.requestNoContent(`/admin/feature-requests/${encodeURIComponent(requestId)}`, {
      method: 'DELETE',
      body: JSON.stringify(AdminFeatureRequestRejectSchema.parse(body)),
    }),

  /** M05 Map Feature 참조 조정의 PinVi append-only local evidence. */
  listFeatureReferenceReconciliations: (
    params: { status?: 'blocked' | 'applied' | 'all'; page?: number; limit?: number } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/feature-reference-reconciliations${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminFeatureReferenceReconciliationPagedResponseSchema,
    });
  },

  getFeatureReferenceReconciliation: (eventId: string) =>
    client.request(`/admin/feature-reference-reconciliations/${encodeURIComponent(eventId)}`, {
      method: 'GET',
      schema: AdminFeatureReferenceReconciliationDetailSchema,
    }),

  listUsers: (params: { page?: number; limit?: number; status?: string; q?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.status) qs.set('status_filter', params.status);
    if (params.q) qs.set('q', params.q);
    const path = `/admin/users${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminPagedResponseSchema,
    });
  },

  getUser: (userId: string) =>
    client.request(`/admin/users/${userId}`, {
      method: 'GET',
      schema: AdminUserDetailSchema,
    }),

  getRbacPermissionMatrix: () =>
    client.request('/admin/rbac/permission-matrix', {
      method: 'GET',
      schema: AdminPermissionMatrixResponseSchema,
    }),

  revealUserPii: (userId: string, body: z.infer<typeof AdminActionRequestSchema>) =>
    client.request(`/admin/users/${userId}/reveal-pii`, {
      method: 'POST',
      body: JSON.stringify(AdminActionRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  forceVerify: (userId: string, body: z.infer<typeof AdminActionRequestSchema>) =>
    client.request(`/admin/users/${userId}/force-verify`, {
      method: 'POST',
      body: JSON.stringify(AdminActionRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  disableUser: (userId: string, body: z.infer<typeof AdminActionRequestSchema>) =>
    client.request(`/admin/users/${userId}/disable`, {
      method: 'POST',
      body: JSON.stringify(AdminActionRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  listUserSessions: (userId: string) =>
    client.request(`/admin/users/${userId}/sessions`, {
      method: 'GET',
      schema: AdminUserSessionsResponseSchema,
    }),

  revokeUserSession: (
    userId: string,
    sessionId: string,
    body: z.infer<typeof AdminUserLifecycleRequestSchema>,
  ) =>
    client.request(`/admin/users/${userId}/sessions/${sessionId}/revoke`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  revokeAllUserSessions: (userId: string, body: z.infer<typeof AdminUserLifecycleRequestSchema>) =>
    client.request(`/admin/users/${userId}/sessions/revoke-all`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  resendUserVerification: (userId: string, body: z.infer<typeof AdminUserLifecycleRequestSchema>) =>
    client.request(`/admin/users/${userId}/lifecycle/resend-verify`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  forcePasswordReset: (userId: string, body: z.infer<typeof AdminUserLifecycleRequestSchema>) =>
    client.request(`/admin/users/${userId}/lifecycle/force-password-reset`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  reactivateUser: (userId: string, body: z.infer<typeof AdminUserLifecycleRequestSchema>) =>
    client.request(`/admin/users/${userId}/lifecycle/reactivate`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  scheduleUserDelete: (
    userId: string,
    body: z.infer<typeof AdminUserLifecycleConfirmRequestSchema>,
  ) =>
    client.request(`/admin/users/${userId}/lifecycle/delete`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleConfirmRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  anonymizeUser: (userId: string, body: z.infer<typeof AdminUserLifecycleConfirmRequestSchema>) =>
    client.request(`/admin/users/${userId}/lifecycle/anonymize`, {
      method: 'POST',
      body: JSON.stringify(AdminUserLifecycleConfirmRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
      // 기본 예산을 유지한다 — 확인 다이얼로그가 busy 동안 잠기므로 예산까지 끄면 응답이 멈출 때
      // 새로고침 말고는 화면을 풀 수 없다(T-316 리뷰 P2). 서버는 요청 스코프 안에서 끝낸다.
    }),

  grantUserRole: (userId: string, body: z.infer<typeof AdminUserRoleMutationRequestSchema>) =>
    client.request(`/admin/users/${userId}/roles/grant`, {
      method: 'POST',
      body: JSON.stringify(AdminUserRoleMutationRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  revokeUserRole: (userId: string, body: z.infer<typeof AdminUserRoleMutationRequestSchema>) =>
    client.request(`/admin/users/${userId}/roles/revoke`, {
      method: 'POST',
      body: JSON.stringify(AdminUserRoleMutationRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  createUserAvatarUploadUrl: (userId: string, body: z.infer<typeof AvatarUploadUrlRequestSchema>) =>
    client.request(`/admin/users/${userId}/avatar/upload-url`, {
      method: 'POST',
      body: JSON.stringify(AvatarUploadUrlRequestSchema.parse(body)),
      schema: UploadUrlResponseSchema,
    }),

  updateUserAvatar: (userId: string, body: z.infer<typeof AdminAvatarApplyRequestSchema>) =>
    client.request(`/admin/users/${userId}/avatar`, {
      method: 'PUT',
      body: JSON.stringify(AdminAvatarApplyRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  getUserAvatarDownloadUrl: (userId: string) =>
    client.request(`/admin/users/${userId}/avatar/download-url`, {
      method: 'GET',
      schema: DownloadUrlResponseSchema,
    }),

  deleteUserAvatar: (userId: string, body: z.infer<typeof AdminAvatarDeleteRequestSchema>) =>
    client.request(`/admin/users/${userId}/avatar`, {
      method: 'DELETE',
      body: JSON.stringify(AdminAvatarDeleteRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  updateUserFileQuota: (
    userId: string,
    body: z.infer<typeof AdminUserFileQuotaUpdateRequestSchema>,
  ) =>
    client.request(`/admin/users/${userId}/file-quota`, {
      method: 'PUT',
      body: JSON.stringify(AdminUserFileQuotaUpdateRequestSchema.parse(body)),
      schema: AdminUserDetailSchema,
    }),

  listTrips: (
    params: {
      page?: number;
      limit?: number;
      status?: string;
      visibility?: string;
      ownerUserId?: string;
      q?: string;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.status) qs.set('status_filter', params.status);
    if (params.visibility) qs.set('visibility_filter', params.visibility);
    if (params.ownerUserId) qs.set('owner_user_id', params.ownerUserId);
    if (params.q) qs.set('q', params.q);
    const path = `/admin/trips${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminTripPagedResponseSchema,
    });
  },

  getTrip: (tripId: string) =>
    client.request(`/admin/trips/${tripId}`, {
      method: 'GET',
      schema: AdminTripDetailSchema,
    }),

  createTrip: (body: z.infer<typeof AdminTripCreateRequestSchema>) =>
    client.request('/admin/trips', {
      method: 'POST',
      body: JSON.stringify(AdminTripCreateRequestSchema.parse(body)),
      schema: AdminTripDetailSchema,
    }),

  updateTripStatus: (tripId: string, body: z.infer<typeof AdminTripStatusRequestSchema>) =>
    client.request(`/admin/trips/${tripId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(AdminTripStatusRequestSchema.parse(body)),
      schema: AdminTripDetailSchema,
    }),

  getTripOperationImpact: (tripId: string) =>
    client.request(`/admin/trips/${tripId}/operation-impact`, {
      method: 'GET',
      schema: AdminOperationImpactSchema,
    }),

  copyTrip: (tripId: string, body: z.infer<typeof AdminTripCopyRequestSchema>) =>
    client.request(`/admin/trips/${tripId}/copy`, {
      method: 'POST',
      body: JSON.stringify(AdminTripCopyRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  moveTrip: (tripId: string, body: z.infer<typeof AdminTripMoveRequestSchema>) =>
    client.request(`/admin/trips/${tripId}/move`, {
      method: 'POST',
      body: JSON.stringify(AdminTripMoveRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  deleteTrip: (tripId: string, body: z.infer<typeof AdminTripDeleteRequestSchema>) =>
    client.request(`/admin/trips/${tripId}`, {
      method: 'DELETE',
      body: JSON.stringify(AdminTripDeleteRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  getDayOperationImpact: (tripId: string, dayIndex: number) =>
    client.request(`/admin/trips/${tripId}/days/${dayIndex}/operation-impact`, {
      method: 'GET',
      schema: AdminOperationImpactSchema,
    }),

  copyTripDay: (
    tripId: string,
    dayIndex: number,
    body: z.infer<typeof AdminDayCopyRequestSchema>,
  ) =>
    client.request(`/admin/trips/${tripId}/days/${dayIndex}/copy`, {
      method: 'POST',
      body: JSON.stringify(AdminDayCopyRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  moveTripDay: (
    tripId: string,
    dayIndex: number,
    body: z.infer<typeof AdminDayMoveRequestSchema>,
  ) =>
    client.request(`/admin/trips/${tripId}/days/${dayIndex}/move`, {
      method: 'POST',
      body: JSON.stringify(AdminDayMoveRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  deleteTripDay: (
    tripId: string,
    dayIndex: number,
    body: z.infer<typeof AdminDayDeleteRequestSchema>,
  ) =>
    client.request(`/admin/trips/${tripId}/days/${dayIndex}`, {
      method: 'DELETE',
      body: JSON.stringify(AdminDayDeleteRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  listPois: (
    params: {
      page?: number;
      limit?: number;
      tripId?: string;
      hasBrokenLink?: boolean;
      q?: string;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.tripId) qs.set('trip_id', params.tripId);
    if (params.hasBrokenLink !== undefined) {
      qs.set('has_broken_link', String(params.hasBrokenLink));
    }
    if (params.q) qs.set('q', params.q);
    const path = `/admin/pois${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: AdminPoiPagedResponseSchema,
    });
  },

  getPoi: (poiId: string) =>
    client.request(`/admin/pois/${poiId}`, {
      method: 'GET',
      schema: AdminPoiDetailSchema,
    }),

  createPoi: (body: z.infer<typeof AdminPoiCreateRequestSchema>) =>
    client.request('/admin/pois', {
      method: 'POST',
      body: JSON.stringify(AdminPoiCreateRequestSchema.parse(body)),
      schema: AdminPoiDetailSchema,
    }),

  updatePoiLinkStatus: (poiId: string, body: z.infer<typeof AdminPoiLinkStatusRequestSchema>) =>
    client.request(`/admin/pois/${poiId}/link-status`, {
      method: 'PATCH',
      body: JSON.stringify(AdminPoiLinkStatusRequestSchema.parse(body)),
      schema: AdminPoiDetailSchema,
    }),

  getPoiOperationImpact: (poiId: string) =>
    client.request(`/admin/pois/${poiId}/operation-impact`, {
      method: 'GET',
      schema: AdminOperationImpactSchema,
    }),

  copyPoi: (poiId: string, body: z.infer<typeof AdminPoiCopyRequestSchema>) =>
    client.request(`/admin/pois/${poiId}/copy`, {
      method: 'POST',
      body: JSON.stringify(AdminPoiCopyRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  movePoi: (poiId: string, body: z.infer<typeof AdminPoiMoveRequestSchema>) =>
    client.request(`/admin/pois/${poiId}/move`, {
      method: 'POST',
      body: JSON.stringify(AdminPoiMoveRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  deletePoi: (poiId: string, body: z.infer<typeof AdminPoiDeleteRequestSchema>) =>
    client.request(`/admin/pois/${poiId}`, {
      method: 'DELETE',
      body: JSON.stringify(AdminPoiDeleteRequestSchema.parse(body)),
      schema: AdminOperationResultSchema,
    }),

  listAudit: (limit = 50) =>
    client.request(`/admin/audit?limit=${limit}`, {
      method: 'GET',
      schema: z.array(AdminAuditEntrySchema),
    }),

  verifyChain: () =>
    client.request('/admin/audit/verify-chain', {
      method: 'GET',
      // 감사 체인 전체를 재계산한다 — 행 수에 비례해 느려지고 보존 정책상 행은 줄지 않는다.
      schema: AdminChainVerifySchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  listLocationAudit: (
    params: {
      userId?: string;
      from?: string;
      to?: string;
      limit?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.userId) qs.set('user_id', params.userId);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/audit/location${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: z.array(AdminLocationAuditEntrySchema),
    });
  },

  listApiCalls: (
    params: {
      provider?: string;
      statusCode?: number;
      errorClass?: string;
      limit?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.provider) qs.set('provider', params.provider);
    if (params.statusCode !== undefined) qs.set('status_code', String(params.statusCode));
    if (params.errorClass) qs.set('error_class', params.errorClass);
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/api-calls${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: z.array(AdminApiCallEntrySchema),
    });
  },

  listEmails: (params: { status?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status_filter', params.status);
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/emails${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: z.array(AdminEmailEntrySchema),
    });
  },

  getEmailDeliverability: () =>
    client.request('/admin/emails/deliverability', {
      method: 'GET',
      schema: AdminEmailDeliverabilitySchema,
    }),

  resendEmail: (emailId: string) =>
    client.request(`/admin/emails/${emailId}/resend`, {
      method: 'POST',
      schema: AdminEmailEntrySchema,
    }),

  listBackupSnapshots: (limit = 50) =>
    client.request(`/admin/backup/snapshots?limit=${limit}`, {
      method: 'GET',
      schema: z.array(AdminBackupSnapshotSchema),
    }),

  createBackupSnapshot: (body: z.infer<typeof AdminBackupSnapshotRequestSchema>) =>
    client.request('/admin/backup/snapshot', {
      method: 'POST',
      body: JSON.stringify(AdminBackupSnapshotRequestSchema.parse(body)),
      schema: AdminBackupSnapshotSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  restoreBackupHotswap: (body: z.infer<typeof AdminBackupRestoreRequestSchema>) =>
    client.request('/admin/backup/restore-hotswap', {
      method: 'POST',
      body: JSON.stringify(AdminBackupRestoreRequestSchema.parse(body)),
      schema: AdminBackupRestoreRunSchema,
      timeoutMs: NO_CLIENT_DEADLINE,
    }),

  listMcpTokens: (
    params: {
      userId?: string;
      status?: 'active' | 'expired' | 'revoked';
      q?: string;
      limit?: number;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.userId) qs.set('user_id', params.userId);
    if (params.status) qs.set('status', params.status);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', String(params.limit));
    const path = `/admin/mcp-tokens${qs.toString() ? `?${qs.toString()}` : ''}`;
    return client.request(path, {
      method: 'GET',
      schema: z.array(McpTokenSchema),
    });
  },

  issueMcpToken: (body: z.input<typeof AdminMcpTokenIssueRequestSchema>) =>
    client.request('/admin/mcp-tokens', {
      method: 'POST',
      body: JSON.stringify(AdminMcpTokenIssueRequestSchema.parse(body)),
      schema: McpTokenIssueResponseSchema,
    }),

  revokeMcpToken: (tokenId: string, body: z.infer<typeof McpTokenRevokeRequestSchema>) =>
    client.request(`/admin/mcp-tokens/${tokenId}/revoke`, {
      method: 'POST',
      body: JSON.stringify(McpTokenRevokeRequestSchema.parse(body)),
      schema: McpTokenSchema,
    }),
});
