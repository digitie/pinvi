'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/admin/ui/alert-dialog';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { FormField } from '@/components/forms/FormField';
import { FormSelect } from '@/components/forms/FormSelect';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import type { McpToken } from '@pinvi/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  IssuedMcpToken,
  SettingsSection,
  MCP_EXPIRY_OPTIONS as EXPIRY_OPTIONS,
  mcpExpiresAt,
  mcpTokenStatus as tokenStatus,
} from '@kor-travel/ui/settings';
import { KeyRound, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';

type IssueFieldErrors = { userId?: string; reason?: string };

export default function AdminMcpTokensPage(...args: Parameters<typeof useAdminMcpTokensPageModel>) {
  const viewModel = useAdminMcpTokensPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminMcpTokensPageView0 viewModel={viewModel} />;
  return null;
}

function useAdminMcpTokensPageModel() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<'active' | 'expired' | 'revoked' | ''>('active');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [userId, setUserId] = useState('');
  const [name, setName] = useState('관리자 대리 발급');
  const [expiry, setExpiry] = useState<(typeof EXPIRY_OPTIONS)[number]['value']>('30');
  const [reason, setReason] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [issued, setIssued] = useState<string | null>(null);
  const [issueErrors, setIssueErrors] = useState<IssueFieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const userIdRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLInputElement>(null);
  const [pendingRevoke, setPendingRevoke] = useState<McpToken | null>(null);
  const revokeReturnRef = useRef<HTMLElement | null>(null);
  const revokeReasonRef = useRef<HTMLInputElement>(null);

  const sort = useServerSort('mcpTokens', { key: 'created_at', order: 'desc' });

  const tokensQuery = useQuery({
    queryKey: queryKeys.admin.mcpTokens({
      status: statusFilter,
      q: submittedQuery,
      limit: 100,
      ...sort.params,
    }),
    queryFn: () =>
      adminApi(apiClient).listMcpTokens({
        status: statusFilter || undefined,
        q: submittedQuery.trim() || undefined,
        limit: 100,
        ...sort.params,
      }),
  });

  const issueMutation = useMutation({
    gcTime: 0,
    mutationFn: async (body: {
      user_id: string;
      name: string;
      expires_at: string | null;
      access_reason: string;
    }) => {
      const { token } = await adminApi(apiClient).issueMcpToken(body);
      setIssued(token);
    },
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.mcpTokensAll() });
    },
    onError: (err) => {
      setActionError(adminErrorText(err, '발급 실패'));
    },
  });

  const revokeMutation = useMutation({
    mutationFn: ({ tokenId, access_reason }: { tokenId: string; access_reason: string }) =>
      adminApi(apiClient).revokeMcpToken(tokenId, { access_reason }),
    onSuccess: async () => {
      setIssued(null);
      setActionError(null);
      // 회수한 줄은 사라지거나 단추가 꺼지므로 초점은 사유 칸으로 돌려준다.
      revokeReturnRef.current = revokeReasonRef.current;
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin.mcpTokensAll() });
    },
    onError: (err) => {
      setActionError(adminErrorText(err, '회수 실패'));
    },
    onSettled: () => setPendingRevoke(null),
  });

  const listError = tokensQuery.isError ? adminErrorText(tokensQuery.error, '조회 실패') : null;
  const error = actionError ?? listError;

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(query);
  };

  const onIssue = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: IssueFieldErrors = {};
    if (!userId.trim()) nextErrors.userId = '대상 사용자 ID를 입력하세요.';
    if (!reason.trim()) nextErrors.reason = '발급 사유를 입력하세요.';
    setIssueErrors(nextErrors);
    if (nextErrors.userId) {
      userIdRef.current?.focus();
      return;
    }
    if (nextErrors.reason) {
      reasonRef.current?.focus();
      return;
    }
    setActionError(null);
    const expires_at = mcpExpiresAt(expiry);
    setIssued(null);
    issueMutation.mutate({
      user_id: userId,
      name,
      expires_at,
      access_reason: reason,
    });
  };

  const onRevoke = useCallback(
    (token: McpToken, trigger: HTMLElement) => {
      if (!revokeReason.trim()) {
        setActionError('회수 사유를 입력하세요.');
        revokeReasonRef.current?.focus();
        return;
      }
      setActionError(null);
      revokeReturnRef.current = trigger;
      setPendingRevoke(token);
    },
    [revokeReason],
  );

  const columns = useMemo<AdminTableColumn<McpToken>[]>(
    () => [
      {
        key: 'user_id',
        header: '사용자',
        cell: (t) => <span className="font-mono text-xs">{t.user_id ?? '—'}</span>,
      },
      {
        key: 'name',
        header: '이름',
        sortable: true,
        cell: (t) => t.name,
      },
      {
        key: 'masked',
        header: '토큰',
        cell: (t) => <span className="font-mono">{t.masked_token}</span>,
      },
      {
        key: 'status',
        header: '상태',
        sortable: true,
        cell: (t) => tokenStatus(t),
      },
      {
        key: 'scopes',
        header: '권한 범위',
        cell: (t) => t.scopes.join(', ') || '—',
      },
      {
        key: 'expires',
        header: '만료',
        sortable: true,
        sortKey: 'expires_at',
        cell: (t) => (t.expires_at ? new Date(t.expires_at).toLocaleString('ko-KR') : '무기한'),
      },
      {
        key: 'last_used',
        header: '마지막 사용',
        sortable: true,
        sortKey: 'last_used_at',
        cell: (t) => (t.last_used_at ? new Date(t.last_used_at).toLocaleString('ko-KR') : '—'),
      },
      {
        key: 'actions',
        header: '',
        width: '64px',
        cell: (t) => (
          <button
            type="button"
            title="회수"
            aria-label={`${t.name} 토큰 회수`}
            disabled={Boolean(t.revoked_at)}
            onClick={(event) => onRevoke(t, event.currentTarget)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-hairline text-error-text disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        ),
      },
    ],
    [onRevoke],
  );

  const dismissIssued = () => setIssued(null);

  return {
    renderBranch: 'render0' as const,
    columns,
    sort,
    error,
    expiry,
    issueErrors,
    issueMutation,
    issued,
    name,
    dismissIssued,
    onIssue,
    onSearch,
    query,
    reason,
    reasonRef,
    revokeReason,
    revokeReasonRef,
    revokeReturnRef,
    revokeMutation,
    pendingRevoke,
    setPendingRevoke,
    setExpiry,
    setName,
    setQuery,
    setReason,
    setRevokeReason,
    setStatusFilter,
    setUserId,
    statusFilter,
    tokensQuery,
    userId,
    userIdRef,
  };
}

type AdminMcpTokensPageView0Model = Extract<
  ReturnType<typeof useAdminMcpTokensPageModel>,
  { renderBranch: 'render0' }
>;
function AdminMcpTokensPageView0({ viewModel }: { viewModel: AdminMcpTokensPageView0Model }) {
  const {
    columns,
    sort,
    error,
    issued,
    dismissIssued,
    onSearch,
    query,
    revokeReason,
    revokeReasonRef,
    setQuery,
    setRevokeReason,
    setStatusFilter,
    statusFilter,
    tokensQuery,
  } = viewModel;
  return (
    <AdminSettingsPage section="mcp" title="MCP 토큰" description="외부 도구가 쓰는 읽기 전용 토큰">
      {/*
        T-356 필터 툴바 전환 — `FormField`/`FormSelect`/수제 제출 버튼을
        `FilterField` + `Input`/`NativeSelect` + `FilterActions`로 바꿨다. 라벨 문구(`검색`/`상태`),
        버튼 문구(`조회`), `id`, `data-testid`, placeholder는 그대로다
        (`admin-live-matrix.live.ts`가 `admin-mcp-search`·`admin-mcp-status`·`조회` 버튼을 잡는다).
        상태 select는 전환 전과 똑같이 **form 밖**에 둔다 — 안으로 넣으면 select 위 Enter가
        검색을 제출하게 돼 동작이 바뀌고, 상태는 제출 없이 즉시 적용되는 필터다.
      */}
      <FilterBar>
        <form onSubmit={onSearch} className="flex min-w-0 flex-wrap items-end gap-x-3 gap-y-2">
          <FilterField className="w-64" htmlFor="admin-mcp-search" label="검색">
            <Input
              id="admin-mcp-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="이름 또는 token_id"
              data-testid="admin-mcp-search"
            />
          </FilterField>
          <FilterActions>
            <Button type="submit" variant="outline">
              조회
            </Button>
          </FilterActions>
        </form>
        <FilterField htmlFor="admin-mcp-status" label="상태">
          <NativeSelect
            id="admin-mcp-status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            data-testid="admin-mcp-status"
          >
            <NativeSelectOption value="">전체</NativeSelectOption>
            <NativeSelectOption value="active">활성</NativeSelectOption>
            <NativeSelectOption value="expired">만료됨</NativeSelectOption>
            <NativeSelectOption value="revoked">폐기됨</NativeSelectOption>
          </NativeSelect>
        </FilterField>
      </FilterBar>

      {error && (
        <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <AdminMcpTokensPageSection0_0 viewModel={viewModel} />

      {issued && (
        <SettingsSection title="발급 원문">
          <IssuedMcpToken value={issued} onDismiss={dismissIssued} testId="admin-mcp-issued" />
        </SettingsSection>
      )}

      <SettingsSection title="회수 사유">
        <FormField
          ref={revokeReasonRef}
          id="admin-mcp-revoke-reason"
          label="회수 사유"
          type="text"
          value={revokeReason}
          onChange={(event) => setRevokeReason(event.target.value)}
          placeholder="토큰 유출 의심"
          data-testid="admin-mcp-revoke-reason"
        />
      </SettingsSection>

      <SettingsSection title="토큰 목록">
        <AdminTable
          columns={columns}
          serverSort={sort.serverSort}
          rows={tokensQuery.data ?? []}
          loading={tokensQuery.isLoading}
          rowKey={(t) => t.token_id}
          rowTestId={(t) => `admin-mcp-row-${t.token_id ?? t.user_id}`}
        />
      </SettingsSection>

      <RevokeConfirm viewModel={viewModel} />
    </AdminSettingsPage>
  );
}

function RevokeConfirm({ viewModel }: { viewModel: AdminMcpTokensPageView0Model }) {
  const { pendingRevoke, revokeMutation, revokeReason, revokeReturnRef, setPendingRevoke } =
    viewModel;
  const cancelRef = useRef<HTMLButtonElement>(null);
  if (pendingRevoke == null) return null;
  const busy = revokeMutation.isPending;
  return (
    <AlertDialog open onOpenChange={(open) => !open && !busy && setPendingRevoke(null)}>
      <AlertDialogContent
        data-testid="admin-mcp-revoke-confirm"
        initialFocus={cancelRef}
        finalFocus={revokeReturnRef}
      >
        <AlertDialogTitle>이 토큰을 회수할까요?</AlertDialogTitle>
        <AlertDialogDescription>
          이 토큰을 쓰는 도구는 바로 연결이 끊깁니다. 되돌릴 수 없으며, 다시 쓰려면 새 토큰을
          발급해야 합니다.
        </AlertDialogDescription>
        <p className="mt-4 rounded-sm bg-surface-soft px-3 py-2 text-sm text-body wrap-anywhere">
          {pendingRevoke.name} · 사유: {revokeReason.trim()}
        </p>
        <AlertDialogFooter>
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => setPendingRevoke(null)}
          >
            취소
          </Button>
          <Button
            type="button"
            variant="destructive-solid"
            loading={busy}
            onClick={() =>
              revokeMutation.mutate({
                tokenId: pendingRevoke.token_id,
                access_reason: revokeReason,
              })
            }
            data-testid="admin-mcp-revoke-confirm-confirm"
          >
            토큰 회수
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AdminMcpTokensPageSection0_0({ viewModel }: { viewModel: AdminMcpTokensPageView0Model }) {
  const {
    expiry,
    issueErrors,
    issueMutation,
    name,
    onIssue,
    reason,
    reasonRef,
    setExpiry,
    setName,
    setReason,
    setUserId,
    userId,
    userIdRef,
  } = viewModel;
  return (
    <SettingsSection title="대리 발급">
      <form
        onSubmit={onIssue}
        className="grid items-start gap-3 lg:grid-cols-[1.2fr_1fr_120px_1.2fr_auto]"
      >
        <FormField
          ref={userIdRef}
          id="admin-mcp-user"
          label="대상 사용자 ID"
          type="text"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
          placeholder="user_id"
          error={issueErrors.userId}
          data-testid="admin-mcp-user"
        />
        <FormField
          id="admin-mcp-name"
          label="토큰 이름"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={1}
          maxLength={120}
          data-testid="admin-mcp-name"
        />
        <FormSelect
          id="admin-mcp-expiry"
          label="만료"
          value={expiry}
          onChange={(event) =>
            setExpiry(event.target.value as (typeof EXPIRY_OPTIONS)[number]['value'])
          }
        >
          {EXPIRY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FormSelect>
        <FormField
          ref={reasonRef}
          id="admin-mcp-reason"
          label="발급 사유"
          type="text"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="발급 사유"
          error={issueErrors.reason}
          data-testid="admin-mcp-reason"
        />
        <button
          type="submit"
          {...pendingProps(issueMutation.isPending)}
          className="mt-7 inline-flex h-9 items-center justify-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-4 text-sm font-semibold text-on-primary disabled:opacity-50 aria-disabled:cursor-wait"
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          {issueMutation.isPending ? '발급 중…' : '발급'}
        </button>
      </form>
    </SettingsSection>
  );
}
