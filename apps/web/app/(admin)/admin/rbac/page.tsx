'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { useQuery } from '@tanstack/react-query';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import type { AdminPermissionMatrixEntry } from '@pinvi/schemas';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';

const columns: AdminTableColumn<AdminPermissionMatrixEntry>[] = [
  {
    key: 'resource',
    header: '대상',
    sortable: true,
    sortValue: (row) => row.resource,
    cell: (row) => <span className="font-mono text-xs">{row.resource}</span>,
  },
  {
    key: 'action',
    header: '동작',
    sortable: true,
    sortValue: (row) => row.action,
    cell: (row) => <span className="font-mono text-xs">{row.action}</span>,
  },
  {
    key: 'route',
    header: '경로',
    cell: (row) => <span className="font-mono text-xs">{row.route}</span>,
  },
  {
    key: 'roles',
    header: '역할',
    cell: (row) => row.roles.join(', '),
  },
  {
    key: 'audit',
    header: '감사 기록',
    cell: (row) => (row.audit_required ? '필수' : '없음'),
  },
  {
    key: 'reason',
    header: '사유',
    cell: (row) => (row.access_reason_required ? '필수' : '없음'),
  },
  {
    key: 'notes',
    header: '비고',
    cell: (row) => row.notes ?? '—',
  },
];

export default function AdminRbacPage() {
  const matrixQuery = useQuery({
    queryKey: queryKeys.admin.rbacPermissionMatrix(),
    queryFn: () => adminApi(apiClient).getRbacPermissionMatrix(),
  });

  const error = matrixQuery.isError ? adminErrorText(matrixQuery.error, '조회 실패') : null;
  const matrix = matrixQuery.data ?? null;

  return (
    <AdminPage title="역할" description="역할별 관리자 권한">
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <Section title="역할">
        <div className="grid gap-2 md:grid-cols-4" data-testid="admin-rbac-roles">
          {Object.entries(matrix?.roles ?? {}).map(([role, description]) => (
            <div key={role} className="rounded-sm border border-hairline bg-canvas px-3 py-2">
              <p className="font-mono text-xs font-semibold text-ink">{role}</p>
              <p className="mt-1 text-xs text-muted">{description}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="권한 매트릭스">
        <AdminTable
          columns={columns}
          allRows
          rows={matrix?.entries ?? []}
          loading={matrixQuery.isLoading}
          rowKey={(row) => `${row.resource}:${row.action}`}
          rowTestId={(row) => `admin-rbac-row-${row.resource}-${row.action}`}
          empty="권한 매트릭스가 없습니다."
        />
      </Section>
    </AdminPage>
  );
}
