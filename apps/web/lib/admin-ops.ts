import {
  OPS_LOG_LEVELS,
  OPS_LOG_SOURCES,
  type OpsActionHandlers,
  type OpsLivePollData,
  type OpsMeta,
  type OpsPage,
} from '@kor-travel/ui/ops';
import { ApiError } from '@pinvi/api-client';
import { z } from 'zod';
import { apiClient } from '@/lib/api';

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
  return apiClient.requestPayload(root + path, init, z.object({ data: schema, meta }));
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

function query(values: Record<string, string | number | null | undefined>) {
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

export const fetchLogRecords = async (
  filters: Record<string, string | number | null | undefined>,
  signal: AbortSignal,
) => {
  return readOps('/logs' + query(filters), z.object({ items: z.array(log) }), { signal });
};

export const fetchLogs = async (
  filters: Record<string, string | number | null | undefined>,
  signal: AbortSignal,
) => {
  const { data, meta } = await fetchLogRecords(filters, signal);
  return page(data.items, meta);
};

export const fetchCalls = async (
  filters: Record<string, string | number | null | undefined>,
  signal: AbortSignal,
) => {
  const { data, meta } = await readOps(
    '/calls/outbound/list' + query(filters),
    z.array(outboundCall),
    { signal },
  );
  return page(data, meta);
};

export const fetchInbound = async (
  filters: Record<string, string | number | null | undefined>,
  signal: AbortSignal,
) => {
  const { data, meta } = await readOps(
    '/calls/inbound' + query(filters),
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

export async function getOpsTicket() {
  const data = await apiClient.request(root + '/live/ticket', {
    method: 'POST',
    schema: z.object({ ticket: z.string() }),
  });
  return data.ticket;
}

export const pollOps = (subs: string) =>
  apiClient.request(root + '/live/events' + query({ subs }), {
    schema: z.custom<OpsLivePollData>((value) => value != null && typeof value === 'object'),
  });

const actionResult = z.enum(['accepted', 'unchanged', 'blocked', 'unknown', 'rejected']);
const action = z.object({
  result: actionResult,
  reason_code: text,
  effect: z.record(z.string(), z.unknown()).nullish(),
});

async function actionResponse(path: string, init?: RequestInit) {
  try {
    const { data } = await readOps(path, action, init);
    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      const result = actionResult.safeParse(error.details?.result);
      if (result.success) {
        return { result: result.data, reason_code: error.code, httpStatus: error.status };
      }
    }
    throw error;
  }
}

export const opsActions: OpsActionHandlers = {
  run: ({ actionId, ...body }) =>
    actionResponse('/actions', {
      method: 'POST',
      headers: { 'Idempotency-Key': actionId },
      body: JSON.stringify(body),
    }),
  checkStatus: (id) => actionResponse('/actions/' + encodeURIComponent(id)),
};
