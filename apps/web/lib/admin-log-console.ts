import { redactText } from '@kor-travel/ui/ops';
import type {
  OpsLogConsoleProps,
  OpsLogQuery,
  OpsLogRecord,
  OpsSourceStatus,
} from '@kor-travel/ui/ops';

import { fetchLogRecords, fetchTimeline } from '@/lib/admin-ops';

export const loadTimeline: OpsLogConsoleProps['loadTimeline'] = (id, signal) =>
  readTimeline(id, signal, false);

export async function readTimeline(id: string, signal: AbortSignal, includeMap: boolean) {
  const { data, meta } = await fetchTimeline(id, signal, includeMap);
  // Map 연계 요청은 자동 병합된다. Map의 요청 행 ref만 저장 행 ID에서 요청 ID로 바꾼다.
  const items = data.items.map((item) =>
    item.kind === 'request' && item.app === 'map' ? { ...item, ref: data.request_id } : item,
  );
  return { data: { ...data, items }, meta };
}

type StoredSource = Exclude<OpsLogRecord['source'], 'run'>;
const stored: StoredSource[] = ['system', 'audit', 'request'];
const sampleSize = 100;

function readSource(
  source: StoredSource,
  min_level: OpsLogQuery['min_level'],
  signal: AbortSignal,
) {
  const filters = { source, min_level, page_size: sampleSize };
  return fetchLogRecords(filters, signal);
}

function matches(row: OpsLogRecord, term: string) {
  return (
    !term ||
    [row.message, row.logger, row.event, row.request_id, row.run_id].some((field) =>
      field?.toLowerCase().includes(term),
    )
  );
}

// 각 원천의 최신 표본을 한 번 병합한다. 원천별 서버 커서는 서로 교환할 수 없다.
async function sample(query: OpsLogQuery, signal: AbortSignal) {
  const sources: StoredSource[] =
    query.source === 'all' ? stored : [query.source === 'run' ? 'system' : query.source];
  const responses = await Promise.allSettled(
    sources.map((source) => readSource(source, query.min_level, signal)),
  );
  signal.throwIfAborted();
  const rows: OpsLogRecord[] = [];
  const statuses: OpsSourceStatus[] = [];
  let meta;
  for (const [index, result] of responses.entries()) {
    const name = sources[index]!;
    if (result.status === 'rejected') {
      const error = result.reason;
      if (error?.status === 401 || error?.status === 403) throw error;
      statuses.push({ name, status: 'unavailable', checked_at: new Date().toISOString() });
      continue;
    }
    const page = result.value;
    meta ??= page.meta;
    statuses.push(...(page.meta.sources ?? []));
    for (const row of page.data.items) {
      if (row.source !== name) continue;
      rows.push({
        ...row,
        message: redactText(row.message),
        logger: row.logger && redactText(row.logger),
        event: row.event && redactText(row.event),
      });
    }
  }
  if (!meta) throw new Error('로그 원천 조회 실패');
  rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return {
    rows,
    sources,
    minLevel: query.min_level,
    received: Date.now(),
    meta: { ...meta, sources: statuses },
  };
}

function selected(row: OpsLogRecord, source: OpsLogQuery['source']) {
  // 실행 탭은 실행 ID가 기록된 시스템 로그의 부분집합이다. 전체에서는 중복하지 않는다.
  if (source === 'run') return row.source === 'system' && Boolean(row.run_id);
  return source === 'all' || row.source === source;
}

// 사용자별로 마운트한 화면 안에서만 표본을 유지한다. 입력 중 원천 셋을 매번 다시
// 요청하면 조회 한도에 닿으므로 30초 동안 받은 범위 안의 검색·기간 변경은 로컬로 처리한다.
export function createLogReader(): OpsLogConsoleProps['loadLogs'] {
  let snapshot: Awaited<ReturnType<typeof sample>> | undefined;
  let previous = '';
  return async (query, signal) => {
    signal.throwIfAborted();
    const key = JSON.stringify([
      query.source,
      query.minutes,
      query.min_level,
      query.q,
      query.page_size,
    ]);
    if (!query.cursor) {
      const needs = query.source === 'run' ? 'system' : query.source;
      const refresh = key === previous;
      if (
        !snapshot ||
        refresh ||
        Date.now() - snapshot.received >= 30_000 ||
        snapshot.minLevel !== query.min_level ||
        snapshot.meta.sources.some((s) => s.status !== 'ok') ||
        (snapshot.sources.length !== stored.length && snapshot.sources[0] !== needs)
      ) {
        snapshot = undefined;
        const fresh = await sample(query, signal);
        signal.throwIfAborted();
        snapshot = fresh;
      }
      previous = key;
    }
    if (!snapshot || previous !== key) throw new Error('로그 조회 기준이 변경됐습니다.');
    const { rows, meta, received } = snapshot;
    const term = query.q?.trim().toLowerCase() ?? '';
    const since =
      (meta.generated_at ? Date.parse(meta.generated_at) : received) - query.minutes * 60_000;
    const items = rows.filter(
      (row) => selected(row, query.source) && Date.parse(row.at) >= since && matches(row, term),
    );
    const start = Number(query.cursor ?? 0);
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      (query.cursor != null && String(start) !== query.cursor) ||
      start % query.page_size !== 0 ||
      (start > 0 && start >= items.length)
    ) {
      throw new Error('로그 조회 위치가 올바르지 않습니다.');
    }
    const end = start + query.page_size;
    return {
      data: { items: items.slice(start, end), first_cursor: '0' },
      meta: {
        ...meta,
        page: {
          page_size: query.page_size,
          next_cursor: end < items.length ? String(end) : null,
        },
      },
    };
  };
}
