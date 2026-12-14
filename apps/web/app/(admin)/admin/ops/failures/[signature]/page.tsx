'use client';

import { FailureSignatureDetail } from '@kor-travel/ui/ops';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminPage } from '@/components/admin/AdminPage';
import { PipelineAccess, usePipelineSnapshot } from '@/components/admin/OpsPipeline';
import { OPS_ROUTES } from '@/lib/admin-ops-menu';
import { failureDetailSchema, runHref, signatureSchema } from '@/lib/admin-ops-pipeline';

function parseSignature(value: string) {
  try {
    return signatureSchema.safeParse(decodeURIComponent(value)).data;
  } catch {
    return undefined;
  }
}

export default function FailurePage() {
  const signature = parseSignature(useParams<{ signature: string }>().signature);
  return (
    <AdminPage
      title="실패 알림 상세"
      actions={<Link href={OPS_ROUTES.failures}>실패 알림 목록</Link>}
    >
      {signature ? (
        <PipelineAccess capability="failures" key={signature}>
          <Detail signature={signature} />
        </PipelineAccess>
      ) : (
        <p role="alert">올바른 실패 서명이 아닙니다.</p>
      )}
    </AdminPage>
  );
}

function Detail({ signature }: { signature: string }) {
  const { query, status, actions, allowed } = usePipelineSnapshot(
    '/failures/' + encodeURIComponent(signature),
    failureDetailSchema.refine((item) => item.signature === signature),
    ['failure.signature'],
  );
  const item = query.data?.data;
  return (
    <>
      {status}
      <FailureSignatureDetail
        data={item ? { ...item, allowed_actions: allowed(item.allowed_actions, 'failure') } : null}
        actions={actions}
        snapshotVersion={query.data?.meta.request_id}
        meta={query.data?.meta}
        links={{ run: runHref }}
        loading={query.isPending}
        error={query.isError ? '실패 알림 상세를 불러오지 못했습니다.' : undefined}
        onRetry={() => void query.refetch()}
      />
    </>
  );
}
