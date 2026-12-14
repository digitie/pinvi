import { createOpsSampleLogReader, type OpsLogConsoleProps } from '@kor-travel/ui/ops';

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

export function createLogReader(): OpsLogConsoleProps['loadLogs'] {
  // 검색 입력마다 원천 세 곳을 다시 읽으면 관리자 조회 한도에 닿는다.
  return createOpsSampleLogReader(fetchLogRecords, { reuseMs: 30_000 });
}
