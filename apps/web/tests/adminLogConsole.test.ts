import type { OpsLogQuery, OpsLogRecord } from '@kor-travel/ui/ops';
import { beforeEach, expect, it, vi } from 'vitest';

import { createOpsLogAdapter } from '@kor-travel/ui/ops';
import { fetchTimeline } from '@/lib/admin-ops';
import { createLogReader, loadTimeline } from '@/lib/admin-log-console';

const read = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-ops', () => ({
  fetchLogRecords: (params: OpsLogQuery, signal: AbortSignal) =>
    read(params.source, params.min_level, signal),
  fetchTimeline: vi.fn(),
}));
const query: OpsLogQuery = { source: 'all', minutes: 60, page_size: 1 };
const signal = new AbortController().signal;
const meta = {
  generated_at: '2026-12-14T09:00:00Z',
  duration_ms: 2,
  request_id: 'query',
  page: { page_size: 100, total: 500, next_cursor: 'other' },
};
function row(source: OpsLogRecord['source'], at: string): OpsLogRecord {
  return {
    log_id: source,
    source,
    at: '2026-12-14T' + at + 'Z',
    level: 'WARNING',
    message: '오류',
  };
}
beforeEach(() => {
  read.mockReset().mockImplementation(async (source: string) => {
    const items =
      source === 'system'
        ? [{ ...row('system', '08:47:00'), run_id: 'run-ABC', logger: 'jobs', event: 'timeout' }]
        : source === 'request'
          ? [{ ...row('request', '08:52:00'), request_id: 'trace' }]
          : [row('audit', '07:59:59')];
    return { data: { items }, meta };
  });
});

it('저장 원천만 조회하고 시간순으로 병합한다. 이전 쪽도 같은 표본을 쓴다', async () => {
  const load = createLogReader();
  const first = await load(query, signal);
  expect(first.data.items.map((r) => r.source)).toEqual(['request']);
  expect(first.meta.page?.total).toBeUndefined();
  expect(first.data.counts).toBeUndefined();
  expect(first.meta.page?.next_cursor).toBeTruthy();
  const second = await load(
    { ...query, cursor: first.meta.page?.next_cursor ?? undefined },
    signal,
  );
  expect(second.data.items.map((r) => r.source)).toEqual(['system']);
  expect(second.meta.page?.next_cursor).toBeNull();
  const back = await load({ ...query, cursor: first.data.first_cursor ?? undefined }, signal);
  expect(back.data).toEqual(first.data);
  expect(read.mock.calls.map(([source]) => source)).toEqual(['system', 'audit', 'request']);
  await load(query, signal);
  expect(read).toHaveBeenCalledTimes(6);
});

it('실행 ID가 있는 시스템 로그와 요청 ID, 로거, 이벤트, 메시지를 검색한다', async () => {
  const load = createLogReader();
  for (const q of ['run-abc', 'TIMEOUT', 'jobs', '오류']) {
    const result = await load({ ...query, source: 'run', min_level: 'WARNING', q }, signal);
    expect(result.data.items.map((r) => r.run_id)).toEqual(['run-ABC']);
  }
  expect(read).toHaveBeenCalledWith('system', 'WARNING', signal);
  expect((await load({ ...query, q: 'trace' }, signal)).data.items[0]?.source).toBe('request');
  expect((await load({ ...query, minutes: 5 }, signal)).data.items).toEqual([]);
});

it('원천 일부의 실패와 전체 실패, 접근 거절, 취소를 구별한다', async () => {
  const load = createLogReader();
  read.mockRejectedValueOnce(new Error('offline'));
  const partial = await load(query, signal);
  expect(partial.data.items[0]?.source).toBe('request');
  expect(partial.meta.sources?.[0]).toMatchObject({ name: 'system', status: 'unavailable' });
  read.mockRejectedValueOnce({ status: 403 });
  await expect(load(query, signal)).rejects.toMatchObject({ status: 403 });
  read.mockRejectedValue(new Error('offline'));
  await expect(load(query, signal)).rejects.toThrow();
  await expect(load(query, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
});

it('검색과 탭 전환에는 받은 표본을 활용하고 명시적 새로고침은 다시 조회한다', async () => {
  const load = createLogReader();
  await load(query, signal);
  await load({ ...query, q: 'timeout' }, signal);
  const run = { ...query, source: 'run' as const, minutes: 15 };
  expect((await load(run, signal)).data.items[0]?.run_id).toBe('run-ABC');
  expect(read).toHaveBeenCalledTimes(3);
  await load(run, signal);
  expect(read).toHaveBeenCalledTimes(4);
  await load(query, signal);
  expect(read).toHaveBeenCalledTimes(7);
});

it('잘못된 위치와 필터가 달라진 표본 커서를 거부한다', async () => {
  const load = createLogReader();
  await load(query, signal);
  for (const cursor of ['-1', '01', '1.5', '99', 'NaN']) {
    await expect(load({ ...query, cursor }, signal)).rejects.toThrow();
  }
  await expect(load({ ...query, q: '다른 검색', cursor: '1' }, signal)).rejects.toThrow();
});

it('가린 값으로 검색해 비공개 문자열로 행의 존재를 추측할 수 없다', async () => {
  read.mockResolvedValue({
    data: {
      items: [{ ...row('system', '08:53:00'), message: 'https://example.test/?token=hidden418' }],
    },
    meta,
  });
  const load = createLogReader();
  const filters = { ...query, source: 'system' as const };
  expect((await load({ ...filters, q: 'hidden418' }, signal)).data.items).toHaveLength(0);
  const masked = await load({ ...filters, q: 'redacted' }, signal);
  expect(masked.data.items[0]?.message).toBe('https://example.test/?token=[REDACTED]');
});

it('Map 저장 행과 PinVi 요청이 섞인 타임라인도 응답 요청 ID를 검증한다', async () => {
  const id = '12345678-1234-4567-8123-123456789abc';
  const reader = createOpsLogAdapter({ loadLogs: createLogReader(), loadTimeline });
  const request = {
    at: meta.generated_at,
    app: 'pinvi',
    kind: 'request' as const,
    ref: id,
    summary: '요청',
  };
  const items = [
    request,
    { ...request, app: 'map', ref: 'map-row' },
    { ...request, app: 'map', kind: 'call' as const, ref: 'call-id' },
  ];
  vi.mocked(fetchTimeline).mockResolvedValueOnce({ data: { request_id: id, items }, meta });
  const page = await reader.loadTimeline(id, signal);
  expect(page.data.items.map((row) => row.ref)).toEqual([id, id, 'call-id']);
  vi.mocked(fetchTimeline).mockResolvedValueOnce({ data: { request_id: 'other', items }, meta });
  await expect(reader.loadTimeline(id, signal)).rejects.toThrow();
  vi.mocked(fetchTimeline).mockResolvedValueOnce({
    data: { request_id: id, items: [{ ...request, ref: 'other' }] },
    meta,
  });
  await expect(reader.loadTimeline(id, signal)).rejects.toThrow();
});
