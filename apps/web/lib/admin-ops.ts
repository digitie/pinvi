import {
  OPS_LOG_LEVELS,
  OPS_LOG_SOURCES,
  createOpsActionAdapter,
  type OpsActionHandlers,
  type OpsActionHistoryPage,
  type OpsActionHistoryQuery,
  type OpsActionRecord,
  type OpsActionResolve,
  type OpsActionRunResponse,
  type OpsLivePollData,
  type OpsMeta,
  type OpsPage,
} from '@kor-travel/ui/ops';
import { ApiError } from '@pinvi/api-client';
import { z } from 'zod';
import { apiClient } from '@/lib/admin-api';
import { adminOpsSession } from '@/lib/admin-ops-session';

// RBAC는 관리자 권한 회수를 404로 숨긴다. 일반 리소스 누락과 구분한다.
export function opsFailure(error: unknown, signal?: AbortSignal | null): never {
  signal?.throwIfAborted();
  if (error instanceof ApiError) {
    const concealed = error.status === 404 && error.code === 'RESOURCE_NOT_FOUND';
    if (concealed || error.status === 401 || error.status === 403) adminOpsSession.invalidate();
    if (concealed)
      throw new ApiError(
        'SCOPE_DENIED',
        '운영 콘솔 접근 권한을 확인하세요.',
        403,
        undefined,
        undefined,
        error.requestId,
      );
  }
  throw error;
}

const root = '/admin/ops';
const text = z.string().nullish();
const count = z.number().nullish();
const level = z.enum(OPS_LOG_LEVELS);
const source = z.object({
  name: z.string(),
  checked_at: z.string(),
  status: z.enum(['ok', 'stale', 'unavailable']),
  reason: text,
});
const meta = z.object({
  request_id: z.string(),
  duration_ms: z.number(),
  generated_at: text,
  ledger_id: text,
  live_cursor: text,
  page: z.object({ page_size: z.number(), next_cursor: text, total: count }).nullish(),
  sources: z.array(source).nullish(),
});

export function readOps<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}) {
  return apiClient
    .requestPayload(root + path, init, z.object({ data: schema, meta }))
    .catch((error) => opsFailure(error, init.signal));
}

function page<T>(items: T[], meta: OpsMeta): OpsPage<T> {
  return {
    items,
    nextCursor: meta.page?.next_cursor,
    sources: meta.sources,
    liveCursor: meta.live_cursor,
    ledgerId: meta.ledger_id,
  };
}

function queryString(values: Record<string, string | number | null | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value != null && value !== '') params.set(key, String(value));
  }
  return '?' + params.toString();
}

const log = z.object({
  log_id: z.string(),
  at: z.string(),
  source: z.enum(OPS_LOG_SOURCES),
  level,
  message: z.string(),
  app: text,
  actor: text,
  event: text,
  logger: text,
  request_id: text,
  run_id: text,
  detail: z.record(z.string(), z.unknown()).nullish(),
});
const outboundCall = z.object({
  call_id: z.string(),
  target: z.string(),
  url: z.string(),
  method: z.string(),
  started_at: z.string(),
  ended_at: z.string(),
  duration_ms: z.number(),
  attempt: z.number().optional(),
  direction: z.enum(['outbound', 'inbound']).optional(),
  bytes_in: count,
  error_class: text,
  operation: text,
  request_id: text,
  result_code: text,
  run_id: text,
  status: count,
  step_key: text,
});
const inboundRequest = z.object({
  request_log_id: z.string(),
  request_id: z.string(),
  at: z.string(),
  route: z.string(),
  method: z.string(),
  status: z.number(),
  duration_ms: z.number(),
  actor: text,
  bytes_out: count,
  client: text,
  error_code: text,
});
const outbound = z.object({
  window_from: z.string(),
  window_to: z.string(),
  targets: z.array(
    z.object({
      target: z.string(),
      calls: z.number(),
      errors: z.number(),
      p95_ms: count,
      last_call_at: text,
      quota_exhausted: z.boolean().optional(),
      quota: z
        .object({
          used: z.number(),
          limit: z.number(),
          resets_at: text,
        })
        .nullish(),
    }),
  ),
});
const timeline = z.object({
  request_id: z.string(),
  items: z.array(
    z.object({
      at: z.string(),
      app: z.string(),
      kind: z.enum(['request', 'call', 'log', 'action', 'run_event']),
      level: level.nullish(),
      ref: z.string(),
      summary: z.string(),
    }),
  ),
});

type Filters = Record<string, string | number | null | undefined>;
// Map 공용 `{ops}` 로그·인바운드 요청은 PinVi BFF `{ops}/map/*`가 모양 그대로 중계한다(ops-console-parity §2.5).
type OpsApp = 'map';
const appPrefix = (app?: OpsApp) => (app === 'map' ? '/map' : '');

export const fetchLogRecords = async (filters: Filters, signal: AbortSignal, app?: OpsApp) => {
  return readOps(
    appPrefix(app) + '/logs' + queryString(filters),
    z.object({ items: z.array(log) }),
    {
      signal,
    },
  );
};

export const fetchLogs = async (filters: Filters, signal: AbortSignal, app?: OpsApp) => {
  const { data, meta } = await fetchLogRecords(filters, signal, app);
  return page(data.items, meta);
};

export const fetchCalls = async (
  filters: Record<string, string | number | null | undefined>,
  signal: AbortSignal,
) => {
  const { data, meta } = await readOps(
    '/calls/outbound/list' + queryString(filters),
    z.array(outboundCall),
    { signal },
  );
  return page(data, meta);
};

export const fetchInbound = async (filters: Filters, signal: AbortSignal, app?: OpsApp) => {
  const { data, meta } = await readOps(
    appPrefix(app) + '/calls/inbound' + queryString(filters),
    z.object({ items: z.array(inboundRequest) }),
    { signal },
  );
  return page(data.items, meta);
};

export const fetchOutbound = async (signal: AbortSignal) => {
  const { data, meta } = await readOps('/calls/outbound', outbound, { signal });
  return { data, sources: meta.sources };
};

export const fetchTimeline = (requestId: string, signal: AbortSignal, includeMap: boolean) =>
  readOps(
    '/timeline/' + encodeURIComponent(requestId) + (includeMap ? '?include_map=true' : ''),
    timeline,
    { signal },
  );

export const requestHref = (requestId: string, app?: 'map') =>
  '/admin/debug/request/' + encodeURIComponent(requestId) + (app === 'map' ? '?app=map' : '');

const apiOrigin = process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801';
export const opsLiveUrl = new URL(apiOrigin + root + '/live').href.replace(/^http/, 'ws');

export async function getOpsTicket(signal?: AbortSignal) {
  const data = await apiClient
    .request(root + '/live/ticket', {
      signal,
      method: 'POST',
      schema: z.object({ ticket: z.string() }),
    })
    .catch((error) => opsFailure(error, signal));
  return data.ticket;
}

export const pollOps = (subs: string, signal?: AbortSignal) =>
  apiClient
    .request(root + '/live/events' + queryString({ subs }), {
      signal,
      schema: z.custom<OpsLivePollData>((value) => value != null && typeof value === 'object'),
    })
    .catch((error) => opsFailure(error, signal));

const actionResult = z.enum(['accepted', 'unchanged', 'blocked', 'unknown', 'rejected']);
const action = z.object({
  result: actionResult,
  reason_code: text,
  effect: z.record(z.string(), z.unknown()).nullish(),
});

const actions = createOpsActionAdapter({
  failureTargetKind: 'signature',
  async request(path, init) {
    // ApiClient가 인증·세션 갱신과 JSON Content-Type을 맡는다. 대소문자가 다른 중복 헤더를 피한다.
    const headers = new Headers(init.headers);
    headers.delete('content-type');
    try {
      const envelope = await readOps(path, action, {
        ...init,
        headers: Object.fromEntries(headers),
      });
      return Response.json(envelope);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status < 400 || error.status >= 500) throw error;
      const result = actionResult.safeParse(error.details?.result);
      // 409는 result가 없어도 공용 어댑터가 처리 중과 확정 차단을 구분한다.
      if (!result.success && error.status !== 409) throw error;
      return Response.json({ code: error.code, result: result.data }, { status: error.status });
    }
  },
});

// requestPayload는 성공 상태 번호를 보존하지 않으므로 변환용 Response의 200을 노출하지 않는다.
function pinviOutcome(response: OpsActionRunResponse) {
  const { httpStatus, ...outcome } = response;
  return httpStatus === 200 ? outcome : response;
}

export const opsActions: OpsActionHandlers = {
  run: (request) => actions.run(request).then(pinviOutcome),
  checkStatus: (id) => actions.checkStatus(id).then(pinviOutcome),
};

// 결과 미상 동작의 운영자 확정(`POST {ops}/actions/{id}/resolve`)과 대상별 감사 이력(`GET {ops}/actions?target_kind=&target_id=`).
// 공용 `ActionHistory`에 그대로 준다(common ops-console-parity §3.1).
export const opsResolveAction: OpsActionResolve = (actionId, body) =>
  actions.resolve(actionId, body).then(pinviOutcome);

const historyRecord = z.custom<OpsActionRecord>(
  (value) =>
    value != null &&
    typeof value === 'object' &&
    typeof Reflect.get(value, 'action_id') === 'string' &&
    typeof Reflect.get(value, 'action') === 'string',
);

export async function fetchActionHistory(
  query: OpsActionHistoryQuery,
  signal?: AbortSignal,
): Promise<OpsActionHistoryPage> {
  const params: Record<string, string | number | null | undefined> = {
    target_kind: query.targetKind,
    target_id: query.targetId,
    page_size: query.pageSize,
    cursor: query.cursor,
  };
  const { data, meta } = await readOps(
    '/actions' + queryString(params),
    z.object({ items: z.array(historyRecord) }),
    { signal },
  );
  return { items: data.items, nextCursor: meta.page?.next_cursor ?? null, meta };
}
