import { ApiError } from '@pinvi/api-client';
import { afterEach, expect, it, vi } from 'vitest';

import { createLogReader, readTimeline } from '@/lib/admin-log-console';
import { fetchLogs, requestHref } from '@/lib/admin-ops';
import { adminOpsSession } from '@/lib/admin-ops-session';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-api', () => ({ apiClient: { requestPayload: request } }));

const signal = new AbortController().signal;
const meta = {
  request_id: 'query',
  duration_ms: 1,
  page: { page_size: 100, next_cursor: 'signed-page' },
};

afterEach(() => {
  request.mockReset();
  vi.restoreAllMocks();
});

it('조회 권한을 숨긴 404를 부분 결과로 표시하지 않고 표본을 폐기한다', async () => {
  const denied = vi.spyOn(adminOpsSession, 'invalidate');
  const read = createLogReader();
  const query = { source: 'all', minutes: 60, page_size: 9 } as const;
  request.mockResolvedValue({ data: { items: [] }, meta });
  await read(query, signal);
  request.mockRejectedValueOnce(new ApiError('RESOURCE_NOT_FOUND', '없음', 404));
  await expect(read(query, signal)).rejects.toMatchObject({ status: 403 });
  expect(denied).toHaveBeenCalledTimes(1);
  await expect(read({ ...query, cursor: '0' }, signal)).rejects.toThrow();
});

it('표본 검색어는 서버에 보내지 않고 기록 탭의 서버 커서는 그대로 전달한다', async () => {
  request.mockResolvedValue({ data: { items: [] }, meta });
  const read = createLogReader();
  await read({ source: 'run', minutes: 15, page_size: 9, q: 'private' }, signal);
  expect(request.mock.calls[0]?.[0]).toBe('/admin/ops/logs?source=system&page_size=100');
  const page = await fetchLogs(
    { source: 'request', cursor: 'signed-previous', page_size: 100 },
    signal,
  );
  expect(request.mock.calls[1]?.[0]).toContain('cursor=signed-previous');
  expect(page.nextCursor).toBe('signed-page');
});

it('Map 딥링크에서만 연계 타임라인을 명시적으로 요청한다', async () => {
  const id = '12345678-1234-4567-8123-123456789abc';
  request.mockResolvedValue({ data: { request_id: id, items: [] }, meta });
  expect(requestHref(id, 'map')).toBe('/admin/debug/request/' + id + '?app=map');
  await readTimeline(id, signal, true);
  await readTimeline(id, signal, false);
  expect(request.mock.calls.map(([path]) => path)).toEqual([
    '/admin/ops/timeline/' + id + '?include_map=true',
    '/admin/ops/timeline/' + id,
  ]);
});
