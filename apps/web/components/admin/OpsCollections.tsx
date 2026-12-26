'use client';

import { OPS_COLLECTIONS_LABEL, type OpsEnvelope } from '@kor-travel/ui/ops';
import { OpsCollectionsScreen, type OpsCollectionsView } from '@kor-travel/ui/ops-collections';
import { z } from 'zod';

import { AdminPage } from '@/components/admin/AdminPage';
import { PipelineAccess } from '@/components/admin/OpsPipeline';
import { readOps } from '@/lib/admin-ops';
import { COLLECTIONS_ROUTE } from '@/lib/admin-ops-menu';

const links = {
  list: COLLECTIONS_ROUTE,
  load: `${COLLECTIONS_ROUTE}/load`,
  detail: (schedule: string) => `${COLLECTIONS_ROUTE}/${encodeURIComponent(schedule)}`,
};

// 본문의 모양은 화면을 만든 공용 패키지가 정한다. 여기서는 봉투만 확인한다.
async function read<T>(
  signal: AbortSignal,
  path: string,
  params: Record<string, string> = {},
): Promise<OpsEnvelope<T>> {
  const query = new URLSearchParams(params).toString();
  const result = await readOps(path + (query ? `?${query}` : ''), z.unknown(), { signal });
  return { ...result, data: result.data as T };
}

/** 수집 일정(보기만). 주기 바꾸기와 지금 실행은 PinVi에 넣지 않으므로 `actions`를 주지 않는다. */
export function OpsCollections({ view }: { view: OpsCollectionsView }) {
  return (
    <AdminPage title={OPS_COLLECTIONS_LABEL}>
      <PipelineAccess capability="collections">
        <OpsCollectionsScreen read={read} view={view} links={links} />
      </PipelineAccess>
    </AdminPage>
  );
}
