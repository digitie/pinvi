/**
 * TanStack Query key factory — invalidate 일관성 위해 단일 위치.
 * `docs/architecture/frontend.md` §4.3.
 */

import type { AdminFeatureListParams, AdminRateLimitAbuseParams } from './endpoints/admin';
import type { AdminSortParams } from './endpoints/admin-sorts';

export const queryKeys = {
  auth: {
    me: () => ['auth', 'me'] as const,
    providers: () => ['auth', 'oauth-providers'] as const,
  },
  health: {
    base: () => ['health'] as const,
    db: () => ['health', 'db'] as const,
  },
  trips: {
    all: () => ['trips'] as const,
    list: (params: { bucket?: string }) => ['trips', 'list', params] as const,
    detail: (tripId: string) => ['trips', 'detail', tripId] as const,
    comments: (tripId: string) => ['trips', 'comments', tripId] as const,
  },
  noticePlans: {
    all: () => ['notice-plans'] as const,
    list: (params: { category?: string; page?: number }) =>
      ['notice-plans', 'list', params] as const,
    detail: (planId: string) => ['notice-plans', 'detail', planId] as const,
  },
  features: {
    inBounds: (params: {
      bounds: string;
      zoom: number;
      kinds: string[];
      categoryGroups?: string[];
      includeGeometry?: boolean;
    }) => ['features', 'in-bounds', params] as const,
    detail: (featureId: string) => ['features', 'detail', featureId] as const,
    weather: (featureId: string) => ['features', 'weather', featureId] as const,
  },
  public: {
    beaches: (params: { sido_code?: string; sigungu_code?: string; q?: string; cursor?: string }) =>
      ['public', 'beaches', params] as const,
    beach: (featureId: string) => ['public', 'beach', featureId] as const,
    beachMarkers: (params: { bbox?: string; sido_code?: string; sigungu_code?: string }) =>
      ['public', 'beach-markers', params] as const,
    festivalsMonthly: (params: { year?: number; month?: number; cursor?: string }) =>
      ['public', 'festivals-monthly', params] as const,
    festival: (featureId: string) => ['public', 'festival', featureId] as const,
    festivalMarkers: (params: { year?: number; month?: number; bbox?: string }) =>
      ['public', 'festival-markers', params] as const,
  },
  admin: {
    all: () => ['admin'] as const,
    me: () => ['admin', 'me'] as const,
    stats: () => ['admin', 'stats', 'overview'] as const,
    etlSummary: () => ['admin', 'etl', 'summary'] as const,
    providerSync: (params: { key?: string }) => ['admin', 'provider-sync', params] as const,
    providerSyncAll: () => ['admin', 'provider-sync'] as const,
    providerImportJobs: (
      params: {
        status?: string;
        loadBatchId?: string;
        parentJobId?: string;
        pageSize?: number;
        cursor?: string;
      } & AdminSortParams<'providerImportJobs'>,
    ) => ['admin', 'provider-import-jobs', params] as const,
    providerImportJobsAll: () => ['admin', 'provider-import-jobs'] as const,
    providerImportJob: (jobId: string) => ['admin', 'provider-import-job', jobId] as const,
    dedupReviews: (
      params: {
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
      } & AdminSortParams<'dedupReviews'>,
    ) => ['admin', 'dedup-reviews', params] as const,
    dedupReviewsAll: () => ['admin', 'dedup-reviews'] as const,
    categoryMappings: (params: { q?: string; includeCounts?: boolean; activeOnly?: boolean }) =>
      ['admin', 'category-mappings', params] as const,
    noticePlans: (
      params: {
        q?: string;
        category?: string;
        isPublished?: boolean;
        limit?: number;
      } & AdminSortParams<'noticePlans'>,
    ) => ['admin', 'notice-plans', params] as const,
    noticePlansAll: () => ['admin', 'notice-plans'] as const,
    noticePlan: (planId: string) => ['admin', 'notice-plan', planId] as const,
    noticePlanAttachments: (planId: string) =>
      ['admin', 'notice-plan', planId, 'attachments'] as const,
    noticePoiAttachments: (planId: string, poiId: string) =>
      ['admin', 'notice-plan', planId, 'poi', poiId, 'attachments'] as const,
    integrityIssues: (
      params: {
        source?: string;
        status?: string;
        severity?: string;
        violationType?: string;
        provider?: string;
        datasetKey?: string;
        featureId?: string;
        pageSize?: number;
        cursor?: string;
      } & AdminSortParams<'integrityIssues'>,
    ) => ['admin', 'integrity-issues', params] as const,
    integrityIssuesAll: () => ['admin', 'integrity-issues'] as const,
    securityIncidents: (
      params: {
        status?: string;
        severity?: string;
        overdue?: string;
        pageSize?: number;
      } & AdminSortParams<'securityIncidents'>,
    ) => ['admin', 'security-incidents', params] as const,
    securityIncidentsAll: () => ['admin', 'security-incidents'] as const,
    dsrRequests: (
      params: {
        status?: string;
        requestType?: string;
        overdue?: boolean;
        pageSize?: number;
      } & AdminSortParams<'dsrRequests'>,
    ) => ['admin', 'dsr-requests', params] as const,
    dsrRequestsAll: () => ['admin', 'dsr-requests'] as const,
    contentReports: (
      params: {
        status?: string;
        targetType?: string;
        pageSize?: number;
      } & AdminSortParams<'contentReports'>,
    ) => ['admin', 'content-reports', params] as const,
    contentReportsAll: () => ['admin', 'content-reports'] as const,
    retentionSummary: () => ['admin', 'retention', 'summary'] as const,
    retentionRuns: (params: { pageSize?: number } & AdminSortParams<'retentionRuns'> = {}) =>
      ['admin', 'retention', 'runs', params] as const,
    retentionAll: () => ['admin', 'retention'] as const,
    rateLimitAbuse: (params: AdminRateLimitAbuseParams = {}) =>
      ['admin', 'rate-limit-abuse', params] as const,
    rateLimitAbuseAll: () => ['admin', 'rate-limit-abuse'] as const,
    consistencyReports: (
      params: {
        severityMax?: string;
        pageSize?: number;
        cursor?: string;
      } & AdminSortParams<'consistencyReports'>,
    ) => ['admin', 'consistency-reports', params] as const,
    upstreamSystemLogs: (params: {
      level?: string;
      source?: string;
      q?: string;
      requestId?: string;
      pageSize?: number;
      cursor?: string;
    }) => ['admin', 'upstream-system-logs', params] as const,
    upstreamApiCallLogs: (params: {
      method?: string;
      minStatus?: number;
      path?: string;
      requestId?: string;
      pageSize?: number;
      cursor?: string;
    }) => ['admin', 'upstream-api-call-logs', params] as const,
    debugLogStreamStatus: () => ['admin', 'debug-log-stream-status'] as const,
    users: (params: { page?: number; status?: string; q?: string } & AdminSortParams<'users'>) =>
      ['admin', 'users', params] as const,
    user: (userId: string) => ['admin', 'user', userId] as const,
    userSessions: (userId: string) => ['admin', 'user', userId, 'sessions'] as const,
    rbacPermissionMatrix: () => ['admin', 'rbac', 'permission-matrix'] as const,
    trips: (
      params: {
        page?: number;
        status?: string;
        visibility?: string;
        ownerUserId?: string;
        q?: string;
      } & AdminSortParams<'trips'>,
    ) => ['admin', 'trips', params] as const,
    trip: (tripId: string) => ['admin', 'trip', tripId] as const,
    pois: (
      params: {
        page?: number;
        tripId?: string;
        hasBrokenLink?: boolean;
        placeKind?: string;
        aiStatus?: string;
        confidence?: number;
        q?: string;
      } & AdminSortParams<'pois'>,
    ) => ['admin', 'pois', params] as const,
    poi: (poiId: string) => ['admin', 'poi', poiId] as const,
    // 요청 파라미터 타입을 그대로 재사용한다 — key와 request가 갈라지면 캐시가
    // 조용히 어긋난다(3축 cutover 때 이 목록만 legacy `status`/`provider`/`datasetKey`로
    // 남아 있었다). `import type`이라 런타임 의존은 생기지 않는다.
    features: (params: AdminFeatureListParams) => ['admin', 'features', params] as const,
    feature: (featureId: string) => ['admin', 'feature', featureId] as const,
    featureSources: (featureId: string) => ['admin', 'feature', featureId, 'sources'] as const,
    featureOverrides: (featureId: string) => ['admin', 'feature', featureId, 'overrides'] as const,
    featureWeatherValues: (featureId: string) =>
      ['admin', 'feature', featureId, 'weather-values'] as const,
    featureRequests: (
      params: { status?: string; page?: number } & AdminSortParams<'featureRequests'>,
    ) => ['admin', 'feature-requests', params] as const,
    // list-prefix 키 — mutation 후 invalidate 일관성용(파라미터 무관 전체 무효화).
    featureRequestsAll: () => ['admin', 'feature-requests'] as const,
    featureReferenceReconciliations: (
      params: {
        status?: 'blocked' | 'applied' | 'all';
        page?: number;
      } & AdminSortParams<'featureReferenceReconciliations'>,
    ) => ['admin', 'feature-reference-reconciliations', params] as const,
    featureReferenceReconciliationsAll: () =>
      ['admin', 'feature-reference-reconciliations'] as const,
    featureReferenceReconciliation: (eventId: string) =>
      ['admin', 'feature-reference-reconciliation', eventId] as const,
    emails: (params: { status?: string; limit?: number } & AdminSortParams<'emails'>) =>
      ['admin', 'emails', params] as const,
    emailDeliverability: () => ['admin', 'emails', 'deliverability'] as const,
    emailsAll: () => ['admin', 'emails'] as const,
    audit: (params: { limit?: number } & AdminSortParams<'audit'>) =>
      ['admin', 'audit', params] as const,
    authEvents: () => ['admin', 'auth-events'] as const,
    auditAll: () => ['admin', 'audit'] as const,
    locationAudit: (
      params: {
        userId?: string;
        from?: string;
        to?: string;
        limit?: number;
      } & AdminSortParams<'locationAudit'>,
    ) => ['admin', 'location-audit', params] as const,
    apiCalls: (params: {
      provider?: string;
      statusCode?: number;
      errorClass?: string;
      limit?: number;
    }) => ['admin', 'api-calls', params] as const,
    mcpTokens: (
      params: {
        userId?: string;
        status?: string;
        q?: string;
        limit?: number;
      } & AdminSortParams<'mcpTokens'>,
    ) => ['admin', 'mcp-tokens', params] as const,
    mcpTokensAll: () => ['admin', 'mcp-tokens'] as const,
    backupSnapshots: (params: { limit?: number } = {}) =>
      ['admin', 'backup', 'snapshots', params] as const,
    backupRecords: (params: { limit?: number } = {}) =>
      ['admin', 'backup', 'records', params] as const,
    seedScenarios: () => ['admin', 'seed', 'scenarios'] as const,
    resetStatus: () => ['admin', 'reset', 'status'] as const,
  },
} as const;

export interface TripRealtimeInvalidationEvent {
  type: string;
  trip_id?: string;
  payload?: Record<string, unknown>;
}

export type PinviQueryKey = readonly unknown[];

const TRIP_DETAIL_REALTIME_EVENTS = new Set([
  'trip.updated',
  // Backend broadcasts `trip.copied` from POST /trips/{id}/copy; without it a viewer of a
  // trip that receives copied content never live-refreshes (T-289).
  'trip.copied',
  // NOTE: `trip.deleted` is not yet emitted by the backend (no broadcaster). Kept as a
  // forward-compatible mapping; broadcasting it is a backend follow-up.
  'trip.deleted',
  'trip.member_changed',
  'day.created',
  'day.updated',
  'day.deleted',
  'poi.created',
  'poi.updated',
  'poi.deleted',
  'poi.moved',
  'poi.reordered',
]);

const TRIP_COMMENT_REALTIME_EVENTS = new Set(['comment.created', 'comment.deleted']);

function tripIdForRealtimeEvent(
  event: TripRealtimeInvalidationEvent,
  fallbackTripId?: string,
): string | null {
  if (typeof event.trip_id === 'string' && event.trip_id.length > 0) return event.trip_id;
  if (fallbackTripId && fallbackTripId.length > 0) return fallbackTripId;
  return null;
}

export function tripRealtimeInvalidationKeys(
  event: TripRealtimeInvalidationEvent,
  fallbackTripId?: string,
): PinviQueryKey[] {
  const tripId = tripIdForRealtimeEvent(event, fallbackTripId);

  if (TRIP_COMMENT_REALTIME_EVENTS.has(event.type)) {
    return tripId ? [queryKeys.trips.comments(tripId)] : [];
  }

  if (TRIP_DETAIL_REALTIME_EVENTS.has(event.type)) {
    const keys: PinviQueryKey[] = [queryKeys.trips.all()];
    if (tripId) keys.push(queryKeys.trips.detail(tripId));
    return keys;
  }

  return [];
}
