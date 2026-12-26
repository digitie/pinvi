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
import { adminApi, queryKeys, type AdminRateLimitAbuseParams } from '@pinvi/api-client';
import type {
  AdminRateLimitBucketRecord,
  AdminRateLimitOverrideRecord,
  AdminRateLimitSuspiciousActivityRecord,
} from '@pinvi/schemas';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Loader2, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { codeLabel } from '@/lib/admin/code-label';

const POLICY_IDENTITY = {
  public: 'ip',
  auth_low: 'ip_email',
  login_ip: 'ip',
  oauth: 'ip',
  storage_upload_urls: 'user',
  feature_search: 'user',
  trip_exports: 'user',
  shared_trip: 'shared_token',
  authenticated_default: 'user',
} as const;

type PolicyName = keyof typeof POLICY_IDENTITY;
type IdentityKind = (typeof POLICY_IDENTITY)[PolicyName];
type OverrideAction = 'blocked' | 'allowed';

const inputClass = 'h-10 rounded-sm border border-admin-control-line px-3 text-sm focus-ring';
const textareaClass =
  'min-h-20 rounded-sm border border-admin-control-line px-3 py-2 text-sm focus-ring';

function formatDateTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('ko-KR') : '-';
}

function StatusPill({ status }: { status: string }) {
  const cls =
    status === 'ok' || status === 'allowed'
      ? 'bg-success-bg text-success-text'
      : status === 'degraded' || status === 'blocked'
        ? 'bg-error-bg text-error-text'
        : 'bg-surface-soft text-muted';
  return (
    <span className={`rounded-sm px-2 py-1 text-xs font-semibold ${cls}`}>{codeLabel(status)}</span>
  );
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
      <div className="mt-1 truncate text-lg font-semibold text-ink">{value ?? '-'}</div>
    </div>
  );
}

export default function AdminAbusePage(...args: Parameters<typeof useAdminAbusePageModel>) {
  const viewModel = useAdminAbusePageModel(...args);
  if (viewModel.renderBranch === 'render0') return <AdminAbusePageView0 viewModel={viewModel} />;
  return null;
}

function useAdminAbusePageModel() {
  const queryClient = useQueryClient();
  const [limitFilter, setLimitFilter] = useState('');
  const [limitName, setLimitName] = useState<PolicyName>('auth_low');
  const [identityKind, setIdentityKind] = useState<IdentityKind>('ip_email');
  const [ip, setIp] = useState('127.0.0.1');
  const [email, setEmail] = useState('');
  const [userId, setUserId] = useState('');
  const [sharedToken, setSharedToken] = useState('');
  const [action, setAction] = useState<OverrideAction>('blocked');
  const [ttlMinutes, setTtlMinutes] = useState('60');
  const [reason, setReason] = useState('');
  const [rollbackReason, setRollbackReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const bucketSort = useServerSort('rateLimitBuckets', { key: 'count', order: 'desc' });
  const suspiciousSort = useServerSort('rateLimitSuspicious', { key: 'count', order: 'desc' });
  const overrideSort = useServerSort('rateLimitOverrides', null);

  const params = useMemo<AdminRateLimitAbuseParams>(
    () => ({
      limitName: limitFilter || undefined,
      pageSize: 100,
      buckets: bucketSort.params,
      suspicious: suspiciousSort.params,
      overrides: overrideSort.params,
    }),
    [bucketSort.params, limitFilter, overrideSort.params, suspiciousSort.params],
  );
  const summaryQuery = useQuery({
    queryKey: queryKeys.admin.rateLimitAbuse(params),
    queryFn: () => adminApi(apiClient).getRateLimitAbuseSummary(params),
    placeholderData: keepPreviousData,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      adminApi(apiClient).createRateLimitOverride({
        limit_name: limitName,
        identity_kind: identityKind,
        ip: identityKind === 'ip' || identityKind === 'ip_email' ? ip.trim() : undefined,
        email: identityKind === 'ip_email' ? email.trim() : undefined,
        user_id: identityKind === 'user' ? userId.trim() : undefined,
        shared_token: identityKind === 'shared_token' ? sharedToken.trim() : undefined,
        action,
        ttl_minutes: Number.parseInt(ttlMinutes, 10),
        access_reason: reason.trim(),
      }),
    onSuccess: (row) => {
      setNotice(`${row.identity_label} 예외를 ${codeLabel(row.action)}(으)로 등록했습니다.`);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.rateLimitAbuseAll() });
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: (overrideId: string) =>
      adminApi(apiClient).rollbackRateLimitOverride(overrideId, {
        access_reason: rollbackReason.trim() || 'rate-limit override rollback',
        rollback_reason: rollbackReason.trim() || undefined,
      }),
    onSuccess: (row) => {
      setNotice(`${row.identity_label} 예외를 되돌렸습니다.`);
      setRollbackReason('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.rateLimitAbuseAll() });
    },
  });

  const summary = summaryQuery.data ?? null;
  const policies = summary?.policies ?? [];
  const error =
    (createMutation.isError &&
      adminErrorText(createMutation.error, '예외를 등록하지 못했습니다.')) ||
    (rollbackMutation.isError &&
      adminErrorText(rollbackMutation.error, '예외를 되돌리지 못했습니다.')) ||
    null;

  const bucketColumns: AdminTableColumn<AdminRateLimitBucketRecord>[] = [
    {
      key: 'bucket',
      header: '제한 단위',
      sortable: true,
      cell: (row) => <span className="font-mono text-xs">{row.bucket_hash_prefix}</span>,
    },
    {
      key: 'policy',
      header: '정책',
      sortable: true,
      sortKey: 'limit_name',
      cell: (row) => row.limit_name,
    },
    {
      key: 'count',
      header: '횟수',
      sortable: true,
      cell: (row) => `${row.count}/${row.limit}`,
    },
    {
      key: 'remaining',
      header: '남은 횟수',
      sortable: true,
      cell: (row) => row.remaining,
    },
    {
      key: 'status',
      header: '상태',
      cell: (row) => (
        <div className="space-y-1">
          <StatusPill status={row.status} />
          {row.status === 'observed' && row.active_override_action === 'allowed' && (
            <p className="text-xs text-muted">사용자 설정 상한 적용 · 기존 허용 우회 미적용</p>
          )}
        </div>
      ),
    },
    {
      key: 'expires',
      header: '만료',
      sortable: true,
      sortKey: 'expires_at',
      cell: (row) => formatDateTime(row.expires_at),
    },
  ];

  const suspiciousColumns: AdminTableColumn<AdminRateLimitSuspiciousActivityRecord>[] = [
    {
      key: 'signal',
      header: '신호',
      cell: (row) => row.signal,
    },
    {
      key: 'policy',
      header: '정책',
      sortable: true,
      sortKey: 'limit_name',
      cell: (row) => row.bucket.limit_name,
    },
    {
      key: 'bucket',
      header: '제한 단위',
      cell: (row) => <span className="font-mono text-xs">{row.bucket.bucket_hash_prefix}</span>,
    },
    {
      key: 'count',
      header: '횟수',
      sortable: true,
      cell: (row) => `${row.bucket.count}/${row.bucket.limit}`,
    },
    { key: 'status', header: '상태', cell: (row) => <StatusPill status={row.bucket.status} /> },
  ];

  const overrideColumns: AdminTableColumn<AdminRateLimitOverrideRecord>[] = [
    {
      key: 'identity',
      header: '대상',
      sortable: true,
      sortKey: 'identity_label',
      cell: (row) => <span className="font-mono text-xs">{row.identity_label}</span>,
    },
    {
      key: 'policy',
      header: '정책',
      sortable: true,
      sortKey: 'limit_name',
      cell: (row) => row.limit_name,
    },
    {
      key: 'action',
      header: '동작',
      sortable: true,
      cell: (row) => <StatusPill status={row.action} />,
    },
    {
      key: 'status',
      header: '상태',
      sortable: true,
      cell: (row) => codeLabel(row.status),
    },
    {
      key: 'expires',
      header: '만료',
      sortable: true,
      sortKey: 'expires_at',
      cell: (row) => formatDateTime(row.expires_at),
    },
    {
      key: 'rollback',
      header: '되돌리기',
      cell: (row) =>
        row.status === 'blocked' || row.status === 'allowed' ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              rollbackMutation.mutate(row.override_id);
            }}
            disabled={
              !(rollbackMutation.isPending && rollbackMutation.variables === row.override_id) &&
              rollbackMutation.isPending
            }
            {...pendingProps(
              rollbackMutation.isPending && rollbackMutation.variables === row.override_id,
            )}
            className="inline-flex h-8 items-center gap-1 rounded-sm border border-hairline px-2 text-xs font-semibold text-ink hover:bg-surface-soft disabled:opacity-50 aria-disabled:cursor-wait"
            data-testid={`admin-abuse-rollback-${row.override_id}`}
          >
            {rollbackMutation.isPending && rollbackMutation.variables === row.override_id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            되돌리기
          </button>
        ) : (
          '-'
        ),
    },
  ];

  const onLimitNameChange = (value: string) => {
    const next = value as PolicyName;
    setLimitName(next);
    setIdentityKind(POLICY_IDENTITY[next]);
  };

  const submitOverride = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    createMutation.mutate();
  };

  return {
    renderBranch: 'render0' as const,
    action,
    bucketColumns,
    bucketSort,
    createMutation,
    email,
    error,
    identityKind,
    ip,
    limitFilter,
    limitName,
    notice,
    onLimitNameChange,
    overrideColumns,
    overrideSort,
    policies,
    queryClient,
    reason,
    rollbackReason,
    setAction,
    setEmail,
    setIp,
    setLimitFilter,
    setReason,
    setRollbackReason,
    setSharedToken,
    setTtlMinutes,
    setUserId,
    sharedToken,
    submitOverride,
    summary,
    summaryQuery,
    suspiciousColumns,
    suspiciousSort,
    ttlMinutes,
    userId,
  };
}

type AdminAbusePageView0Model = Extract<
  ReturnType<typeof useAdminAbusePageModel>,
  { renderBranch: 'render0' }
>;
function AdminAbusePageView0({ viewModel }: { viewModel: AdminAbusePageView0Model }) {
  const {
    error,
    notice,
    overrideColumns,
    overrideSort,
    queryClient,
    summary,
    summaryQuery,
    suspiciousColumns,
    suspiciousSort,
  } = viewModel;
  const hasLists = summary !== null || !summaryQuery.isError;
  return (
    <AdminPage
      title="어뷰징"
      description="요청 제한 상태와 차단·허용 예외"
      actions={
        <button
          type="button"
          onClick={() =>
            queryClient.invalidateQueries({ queryKey: queryKeys.admin.rateLimitAbuseAll() })
          }
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-hairline px-3 text-sm font-semibold text-ink hover:bg-surface-soft"
          data-testid="admin-abuse-refresh"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          새로고침
        </button>
      }
    >
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}
      {notice && (
        <p
          className="rounded-sm bg-success-bg p-3 text-sm text-success-text"
          data-testid="admin-abuse-notice"
        >
          {notice}
        </p>
      )}

      <Section title="상태">
        <div
          className="grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-5"
          data-testid="admin-abuse-status"
        >
          <MetricBox label="저장 방식" value={summary?.backend.effective_backend} />
          <MetricBox
            label="저장소"
            value={summary && codeLabel(summary.backend.store_status)}
            testId="admin-abuse-store-status"
          />
          <MetricBox
            label="장애 때 차단"
            value={summary ? (summary.backend.fail_closed ? '예' : '아니요') : undefined}
          />
          <MetricBox label="제한에 걸린 단위" value={summary?.rate_limited_bucket_count} />
          <MetricBox label="적용 중인 예외" value={summary?.active_override_count} />
        </div>
        {summary?.backend.store_status === 'degraded' && (
          <p className="mt-3 rounded-sm bg-error-bg p-3 text-sm text-error-text">
            {summary.backend.store_error_class}: {summary.backend.store_error_message}
          </p>
        )}
      </Section>

      <AdminAbusePageSection0_0 viewModel={viewModel} />

      <AdminAbusePageSection0_1 viewModel={viewModel} />

      {/* 세 표는 조회 하나를 나눠 쓴다. 실패는 위의 제한 단위에서 한 번만 알린다. */}
      {hasLists && (
        <>
          <Section title="의심 신호">
            <AdminTable
              columns={suspiciousColumns}
              serverSort={suspiciousSort.serverSort}
              rows={summary?.suspicious ?? []}
              received
              loading={summaryQuery.isLoading}
              updating={summaryQuery.isPlaceholderData}
              rowKey={(row) => `${row.signal}:${row.bucket.bucket_hash_prefix}`}
              rowTestId={(row) => `admin-abuse-suspicious-${row.signal}`}
              empty="의심 신호가 없습니다."
            />
          </Section>

          <Section title="예외">
            <AdminTable
              columns={overrideColumns}
              serverSort={overrideSort.serverSort}
              rows={summary?.overrides ?? []}
              received
              loading={summaryQuery.isLoading}
              updating={summaryQuery.isPlaceholderData}
              rowKey={(row) => row.override_id}
              rowTestId={(row) => `admin-abuse-override-${row.override_id}`}
              empty="예외가 없습니다."
            />
          </Section>
        </>
      )}
    </AdminPage>
  );
}

function AdminAbusePageSection0_0({ viewModel }: { viewModel: AdminAbusePageView0Model }) {
  const {
    action,
    createMutation,
    email,
    identityKind,
    ip,
    limitName,
    onLimitNameChange,
    policies,
    reason,
    rollbackReason,
    setAction,
    setEmail,
    setIp,
    setReason,
    setRollbackReason,
    setSharedToken,
    setTtlMinutes,
    setUserId,
    sharedToken,
    submitOverride,
    ttlMinutes,
    userId,
  } = viewModel;
  return (
    <Section title="예외 추가">
      <form className="grid grid-cols-1 gap-3 lg:grid-cols-6" onSubmit={submitOverride}>
        <select
          value={limitName}
          onChange={(event) => onLimitNameChange(event.target.value)}
          className={inputClass}
          aria-label="정책"
          data-testid="admin-abuse-policy"
        >
          {(policies.length
            ? policies
            : Object.keys(POLICY_IDENTITY).map((name) => ({ name }))
          ).map((policy) => (
            <option key={policy.name} value={policy.name}>
              {policy.name}
            </option>
          ))}
        </select>
        <select
          value={action}
          onChange={(event) => setAction(event.target.value as OverrideAction)}
          className={inputClass}
          aria-label="동작"
          data-testid="admin-abuse-action"
        >
          <option value="blocked">차단</option>
          <option value="allowed">허용</option>
        </select>
        <input
          value={ttlMinutes}
          onChange={(event) => setTtlMinutes(event.target.value)}
          className={inputClass}
          inputMode="numeric"
          aria-label="유지 시간(분)"
          placeholder="유지 시간(분)"
          data-testid="admin-abuse-ttl"
        />
        {(identityKind === 'ip' || identityKind === 'ip_email') && (
          <input
            value={ip}
            onChange={(event) => setIp(event.target.value)}
            className={inputClass}
            aria-label="IP"
            placeholder="IP"
            data-testid="admin-abuse-ip"
          />
        )}
        {identityKind === 'ip_email' && (
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
            aria-label="이메일"
            placeholder="이메일"
            data-testid="admin-abuse-email"
          />
        )}
        {identityKind === 'user' && (
          <input
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
            className={inputClass}
            aria-label="사용자 ID"
            placeholder="사용자 ID"
            data-testid="admin-abuse-user-id"
          />
        )}
        {identityKind === 'shared_token' && (
          <input
            value={sharedToken}
            onChange={(event) => setSharedToken(event.target.value)}
            className={inputClass}
            aria-label="공유 토큰"
            placeholder="공유 토큰"
            data-testid="admin-abuse-shared-token"
          />
        )}
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={`${textareaClass} lg:col-span-4`}
          aria-label="사유"
          placeholder="사유"
          data-testid="admin-abuse-reason"
        />
        <button
          type="submit"
          {...pendingProps(createMutation.isPending)}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
          data-testid="admin-abuse-create"
        >
          {createMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : action === 'blocked' ? (
            <Ban className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          )}
          등록
        </button>
      </form>
      <div className="mt-3">
        <input
          value={rollbackReason}
          onChange={(event) => setRollbackReason(event.target.value)}
          className={`${inputClass} w-full max-w-xl`}
          aria-label="되돌리는 사유"
          placeholder="되돌리는 까닭"
          data-testid="admin-abuse-rollback-reason"
        />
      </div>
    </Section>
  );
}

function AdminAbusePageSection0_1({ viewModel }: { viewModel: AdminAbusePageView0Model }) {
  const {
    bucketColumns,
    bucketSort,
    limitFilter,
    policies,
    setLimitFilter,
    summary,
    summaryQuery,
  } = viewModel;
  return (
    <Section title="제한 단위">
      <FilterBar>
        {/* 가시 라벨이 접근성 이름을 갖게 됐으므로 중복이 되는 aria-label("Bucket policy
              filter")은 제거했다 — 저장소에서 그 문자열을 잡는 테스트는 없다(T-356). */}
        <FilterField htmlFor="admin-abuse-bucket-policy" label="정책">
          <NativeSelect
            id="admin-abuse-bucket-policy"
            value={limitFilter}
            onChange={(event) => setLimitFilter(event.target.value)}
            data-testid="admin-abuse-filter"
          >
            <NativeSelectOption value="">정책 전체</NativeSelectOption>
            {policies.map((policy) => (
              <NativeSelectOption key={policy.name} value={policy.name}>
                {policy.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
      </FilterBar>
      <AdminTable
        columns={bucketColumns}
        serverSort={bucketSort.serverSort}
        rows={summary?.buckets ?? []}
        {...tableLoad(summaryQuery, '요청 제한 정보를 불러오지 못했습니다')}
        rowKey={(row) => `${row.limit_name}:${row.bucket_hash_prefix}`}
        rowTestId={(row) => `admin-abuse-bucket-${row.limit_name}-${row.bucket_hash_prefix}`}
        empty="제한 단위가 없습니다."
      />
    </Section>
  );
}
