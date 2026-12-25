'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import type { AdminAuditEntry, AdminChainVerify } from '@pinvi/schemas';
import { SettingsSection } from '@kor-travel/ui/settings';
import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { AdminAuthEvents } from '@/components/admin/AdminAuthEvents';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { pendingProps } from '@kor-travel/ui/pending';

const columns: AdminTableColumn<AdminAuditEntry>[] = [
  {
    key: 'log_id',
    header: '#',
    sortable: true,
    width: '80px',
    cell: (r) => r.log_id,
  },
  {
    key: 'action',
    header: '동작',
    sortable: true,
    cell: (r) => r.action,
  },
  {
    key: 'resource',
    header: '대상',
    cell: (r) => `${r.resource_type}/${r.resource_id ?? '—'}`,
  },
  { key: 'reason', header: '사유', cell: (r) => r.access_reason ?? '—' },
  {
    key: 'hash',
    header: '해시 앞 8자',
    cell: (r) => (
      <span className="font-mono text-xs" title={r.content_hash}>
        {r.content_hash.slice(0, 8)}
      </span>
    ),
  },
  {
    key: 'occurred_at',
    header: '발생',
    sortable: true,
    cell: (r) => new Date(r.occurred_at).toLocaleString('ko-KR'),
  },
];

export default function AdminAuditPage() {
  const sort = useServerSort('audit', { key: 'log_id', order: 'desc' });
  const [verify, setVerify] = useState<AdminChainVerify | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const auditQuery = useQuery({
    queryKey: queryKeys.admin.audit({ limit: 100, ...sort.params }),
    queryFn: () => adminApi(apiClient).listAudit(100, sort.params),
  });

  const rows = auditQuery.data ?? [];
  const listError = auditQuery.isError ? adminErrorText(auditQuery.error, '조회 실패') : null;
  const error = verifyError ?? listError;

  const onVerify = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await adminApi(apiClient).verifyChain();
      setVerify(res);
    } catch (err) {
      setVerifyError(adminErrorText(err, '검증 실패'));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <AdminSettingsPage
      section="audit"
      title="로그인·관리자 감사"
      description="읽기 전용 감사 기록(SHA-256으로 이어 적음). 검증은 개인정보 보호책임자만 할 수 있습니다."
      actions={
        <>
          <Link
            href="/admin/audit/location"
            className="rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm font-semibold text-ink"
          >
            위치 감사
          </Link>
          <button
            type="button"
            onClick={onVerify}
            {...pendingProps(verifying)}
            className="rounded-sm border border-primary px-3 py-2 text-sm text-primary disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid="admin-audit-verify"
          >
            {verifying ? '검증 중…' : '이어짐 검증'}
          </button>
        </>
      }
    >
      {verify && (
        <SettingsSection title="이어짐 검증 결과">
          <p
            className={
              verify.valid ? 'text-sm text-success-text' : 'text-sm font-bold text-error-text'
            }
            data-testid="admin-audit-verify-result"
          >
            {verify.valid
              ? `OK — ${verify.rows_checked}건 검증 완료`
              : `BROKEN — log_id ${verify.broken_at} 에서 이어짐이 끊김 (${verify.rows_checked}건 검사)`}
          </p>
        </SettingsSection>
      )}

      {error && (
        <p className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <SettingsSection title="관리자 활동">
        <AdminTable
          columns={columns}
          serverSort={sort.serverSort}
          rows={rows}
          loading={auditQuery.isLoading}
          rowKey={(r) => String(r.log_id)}
          rowTestId={(r) => `admin-audit-row-${r.log_id}`}
          virtualized
          maxHeight="70dvh"
        />
      </SettingsSection>

      <SettingsSection title="관리자 로그인">
        <AdminAuthEvents />
      </SettingsSection>
    </AdminSettingsPage>
  );
}
