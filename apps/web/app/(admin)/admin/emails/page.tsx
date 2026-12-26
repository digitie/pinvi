'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage, Section } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { tableLoad } from '@/lib/admin/table-load';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterBar, FilterField } from '@/components/admin/filter-bar';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import { adminApi, queryKeys } from '@pinvi/api-client';
import type { AdminEmailDeliverability, AdminEmailEntry } from '@pinvi/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { codeLabel } from '@/lib/admin/code-label';

const displayFormatter1 = new Intl.NumberFormat('ko-KR');

const STATUSES = [
  { value: '', label: '전체' },
  { value: 'pending', label: '대기' },
  { value: 'sent', label: '전송' },
  { value: 'delivered', label: '도달' },
  { value: 'delivery_delayed', label: '지연' },
  { value: 'bounced', label: '반송' },
  { value: 'complained', label: '신고' },
  { value: 'suppressed', label: '차단' },
  { value: 'failed', label: '실패' },
];

function formatMetric(value: number | null | undefined) {
  return displayFormatter1.format(value ?? 0);
}

function statusClass(status: AdminEmailDeliverability['status']) {
  if (status === 'ok') return 'bg-success-bg text-success-text';
  if (status === 'degraded') return 'bg-error-bg text-error-text';
  return 'bg-surface-soft text-muted';
}

function checkClass(status: 'ok' | 'warn' | 'error' | 'unknown') {
  if (status === 'ok') return 'bg-success-bg text-success-text';
  if (status === 'error') return 'bg-error-bg text-error-text';
  return 'bg-surface-soft text-muted';
}

function MetricBox({
  label,
  value,
  testId,
}: {
  label: string;
  value: number | string | null | undefined;
  testId?: string;
}) {
  return (
    <div className="rounded-sm border border-hairline bg-canvas p-3" data-testid={testId}>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 truncate text-lg font-semibold text-ink">
        {typeof value === 'number' ? formatMetric(value) : (value ?? '-')}
      </div>
    </div>
  );
}

export default function AdminEmailsPage(...args: Parameters<typeof useAdminEmailsPageModel>) {
  const viewModel = useAdminEmailsPageModel(...args);
  if (viewModel.renderBranch === 'render0') return <AdminEmailsPageView0 viewModel={viewModel} />;
  return null;
}

function queueError(query: { isError: boolean; error: unknown }, fallback: string) {
  if (!query.isError) return null;
  return adminErrorText(query.error, fallback);
}

function useAdminEmailsPageModel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const sort = useServerSort('emails', { key: 'scheduled_at', order: 'desc' });

  const emailsQuery = useQuery({
    queryKey: queryKeys.admin.emails({ status: statusFilter, limit: 100, ...sort.params }),
    queryFn: () =>
      adminApi(apiClient).listEmails({
        status: statusFilter || undefined,
        limit: 100,
        ...sort.params,
      }),
  });

  const deliverabilityQuery = useQuery({
    queryKey: queryKeys.admin.emailDeliverability(),
    queryFn: () => adminApi(apiClient).getEmailDeliverability(),
  });

  const resendMutation = useMutation({
    mutationFn: (emailId: string) => adminApi(apiClient).resendEmail(emailId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.admin.emailsAll() }),
  });

  const error =
    queueError(deliverabilityQuery, '발송 상태를 불러오지 못했습니다.') ??
    queueError(resendMutation, '재발송 실패');

  const resendingId = resendMutation.isPending ? resendMutation.variables : null;
  const deliverability = deliverabilityQuery.data ?? null;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.admin.emailsAll() });
  };

  const columns: AdminTableColumn<AdminEmailEntry>[] = [
    {
      key: 'to_email',
      header: '수신자',
      sortable: true,
      cell: (r) => <span className="font-mono text-xs">{r.to_email}</span>,
    },
    {
      key: 'template',
      header: '템플릿',
      sortable: true,
      cell: (r) => r.template,
    },
    {
      key: 'status',
      header: '상태',
      sortable: true,
      cell: (r) => STATUSES.find(({ value }) => value === r.status)?.label ?? codeLabel(r.status),
    },
    {
      key: 'attempts',
      header: '시도',
      sortable: true,
      cell: (r) => r.attempts,
    },
    {
      key: 'bounce',
      header: '반송',
      cell: (r) => r.bounce_type ?? '—',
    },
    {
      key: 'scheduled',
      header: '예약',
      sortable: true,
      sortKey: 'scheduled_at',
      cell: (r) => new Date(r.scheduled_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
    },
    {
      key: 'action',
      header: '재발송',
      cell: (r) => (
        <button
          type="button"
          {...pendingProps(resendingId === r.email_id)}
          onClick={(e) => {
            e.stopPropagation();
            resendMutation.mutate(r.email_id);
          }}
          className="rounded-sm border border-primary px-2 py-1 text-xs text-primary disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid={`admin-email-resend-${r.email_id}`}
        >
          {resendingId === r.email_id ? '…' : '재발송'}
        </button>
      ),
    },
  ];

  return {
    renderBranch: 'render0' as const,
    columns,
    sort,
    deliverability,
    emailsQuery,
    error,
    refresh,
    resendMutation,
    setStatusFilter,
    statusFilter,
  };
}

type AdminEmailsPageView0Model = Extract<
  ReturnType<typeof useAdminEmailsPageModel>,
  { renderBranch: 'render0' }
>;
function AdminEmailsPageView0({ viewModel }: { viewModel: AdminEmailsPageView0Model }) {
  const {
    sort,
    columns,
    emailsQuery,
    error,
    refresh,
    resendMutation,
    setStatusFilter,
    statusFilter,
  } = viewModel;
  return (
    <AdminPage
      title="이메일 발송"
      description="메일 대기열과 발송 상태"
      actions={
        <button
          type="button"
          onClick={refresh}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
          data-testid="admin-emails-refresh"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          새로고침
        </button>
      }
    >
      <AdminEmailsPageSection0_0 viewModel={viewModel} />

      <FilterBar>
        <FilterField htmlFor="admin-emails-status-filter" label="상태">
          <NativeSelect
            id="admin-emails-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              // 목록 컨텍스트가 바뀌면 이전 재발송 실패 배너를 정리(원래 reload-시-에러초기화 동작 복원).
              resendMutation.reset();
            }}
            data-testid="admin-emails-status-filter"
          >
            {STATUSES.map((s) => (
              <NativeSelectOption key={s.value} value={s.value}>
                {s.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterBar>

      {error && (
        <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <AdminTable
        columns={columns}
        serverSort={sort.serverSort}
        rows={emailsQuery.data ?? []}
        {...tableLoad(emailsQuery, '메일 목록을 불러오지 못했습니다')}
        rowKey={(r) => r.email_id}
        rowTestId={(r) => `admin-emails-row-${r.email_id}`}
      />
    </AdminPage>
  );
}

function AdminEmailsPageSection0_0({ viewModel }: { viewModel: AdminEmailsPageView0Model }) {
  const { deliverability } = viewModel;
  return (
    <Section title="메일 전달 상태">
      <div className="grid gap-3 text-sm lg:grid-cols-4" data-testid="admin-email-deliverability">
        <MetricBox
          label="상태"
          value={deliverability && codeLabel(deliverability.status)}
          testId="admin-email-deliverability-status"
        />
        <MetricBox label="보내는 도메인" value={deliverability?.domain.from_domain} />
        <MetricBox
          label="도메인"
          value={deliverability?.domain.domain_status ?? deliverability?.domain.error_class}
          testId="admin-email-domain-status"
        />
        <MetricBox
          label="발송 제외 주소"
          value={deliverability?.suppression.active_suppressions}
          testId="admin-email-suppression-count"
        />
      </div>

      <div className="mt-3 grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-sm border border-hairline p-3">
          <div className="mb-2 flex items-center gap-2 font-semibold text-ink">
            {deliverability?.status === 'ok' ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            )}
            <span
              className={`rounded-sm px-2 py-1 text-xs ${statusClass(deliverability?.status ?? 'unknown')}`}
            >
              {deliverability ? codeLabel(deliverability.status) : '—'}
            </span>
          </div>
          <div className="grid gap-1 text-xs text-muted">
            <div>발송 API {deliverability?.resend_api_configured ? '설정됨' : '없음'}</div>
            <div>화면 출력 모드 {deliverability?.console_mode ? '켬' : '끔'}</div>
            <div>발송 권한 {deliverability?.domain.sending_capability ?? '-'}</div>
          </div>
        </div>

        <div className="rounded-sm border border-hairline p-3">
          <div className="mb-2 text-sm font-semibold text-ink">Webhook</div>
          <div className="grid gap-1 text-xs text-muted">
            <div>서명 확인 {deliverability?.webhook.signature_configured ? '설정됨' : '없음'}</div>
            <div>서명 없는 요청 {deliverability?.webhook.unsigned_allowed ? '허용' : '막음'}</div>
            <div>반송 {formatMetric(deliverability?.webhook.recent_events['email.bounced'])}</div>
          </div>
        </div>

        <div className="rounded-sm border border-hairline p-3">
          <div className="mb-2 text-sm font-semibold text-ink">대기열</div>
          <div className="grid grid-cols-2 gap-1 text-xs text-muted">
            <div>대기 {formatMetric(deliverability?.queue.pending)}</div>
            <div>실패 {formatMetric(deliverability?.queue.failed)}</div>
            <div>지연 {formatMetric(deliverability?.queue.delivery_delayed)}</div>
            <div>발송 제외 {formatMetric(deliverability?.queue.suppressed)}</div>
          </div>
        </div>

        <div className="rounded-sm border border-hairline p-3">
          <div className="mb-2 text-sm font-semibold text-ink">점검</div>
          <div className="flex flex-wrap gap-1" data-testid="admin-email-checks">
            {(deliverability?.checks ?? []).map((check) => (
              <span
                key={check.key}
                className={`rounded-sm px-2 py-1 text-xs ${checkClass(check.status)}`}
                title={check.message ?? undefined}
              >
                {check.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}
