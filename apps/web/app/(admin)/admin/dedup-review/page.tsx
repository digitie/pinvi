'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { adminApi, queryKeys, type AdminDedupReviewListParams } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import { pendingProps } from '@kor-travel/ui/pending';
import type { AdminDedupDecision, AdminDedupReviewRecord } from '@pinvi/schemas';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, GitMerge, RefreshCw, Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';

const STATUS_OPTIONS = [
  { value: 'pending', label: '대기' },
  { value: 'accepted', label: '수락' },
  { value: 'rejected', label: '거절' },
  { value: 'merged', label: '병합' },
  { value: 'ignored', label: '무시' },
  { value: 'all', label: '전체' },
] as const;

const STATUS_LABEL: Record<string, string> = {
  pending: '대기',
  accepted: '수락',
  rejected: '거절',
  merged: '병합',
  ignored: '무시',
};

const DECISION_OPTIONS = [
  { value: 'merged', label: '병합' },
  { value: 'accepted', label: '수락' },
  { value: 'rejected', label: '거절' },
  { value: 'ignored', label: '무시' },
] as const;

const inputClass = 'rounded-sm border border-admin-control-line px-2 py-1 text-sm';

function formatDateTime(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '—';
}

function score(value: number) {
  return Math.round(value).toLocaleString('ko-KR');
}

function featureLabel(item: AdminDedupReviewRecord['feature_a']) {
  return `${item.name} (${item.kind}/${item.category})`;
}

export default function AdminDedupReviewPage(
  ...args: Parameters<typeof useAdminDedupReviewPageModel>
) {
  const viewModel = useAdminDedupReviewPageModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminDedupReviewPageView0 viewModel={viewModel} />;
  return null;
}

function useAdminDedupReviewPageModel() {
  const queryClient = useQueryClient();
  const [queryInput, setQueryInput] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<(typeof STATUS_OPTIONS)[number]['value']>('pending');
  const [minScore, setMinScore] = useState('70');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prevSelectedReviewId, setPrevSelectedReviewId] = useState<string | null>(null);
  const [decision, setDecision] = useState<AdminDedupDecision>('merged');
  const [masterFeatureId, setMasterFeatureId] = useState('');
  const [accessReason, setAccessReason] = useState('');
  const [mapReason, setMapReason] = useState('');
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutationNotice, setMutationNotice] = useState<string | null>(null);

  const sort = useServerSort('dedupReviews', { key: 'total_score', order: 'desc' });

  const params = useMemo<AdminDedupReviewListParams>(
    () => ({
      q: submittedQ || undefined,
      status:
        statusFilter === 'all'
          ? STATUS_OPTIONS.filter((option) => option.value !== 'all').map((option) => option.value)
          : [statusFilter],
      minScore: minScore.trim() ? Number(minScore) : undefined,
      pageSize: 50,
      ...sort.params,
    }),
    [minScore, sort.params, statusFilter, submittedQ],
  );

  const reviewsQuery = useQuery({
    queryKey: queryKeys.admin.dedupReviews(params),
    queryFn: () => adminApi(apiClient).listDedupReviews(params),
    placeholderData: keepPreviousData,
  });

  const data =
    reviewsQuery.isError || reviewsQuery.isPlaceholderData ? null : (reviewsQuery.data ?? null);
  const selected = data?.items.find((item) => item.review_id === selectedId) ?? null;
  const selectedReviewId = selected?.review_id ?? null;
  const selectedDefaultMasterFeatureId = selected?.feature_a.feature_id ?? '';
  const error = reviewsQuery.isError
    ? adminErrorText(reviewsQuery.error, '중복 후보를 불러오지 못했습니다.')
    : null;

  if (selectedReviewId && selectedReviewId !== prevSelectedReviewId) {
    setPrevSelectedReviewId(selectedReviewId);
    setDecision('merged');
    setMasterFeatureId(selectedDefaultMasterFeatureId);
    setAccessReason('');
    setMapReason('');
    setMutationError(null);
    setMutationNotice(null);
  }

  const decisionMutation = useMutation({
    mutationFn: ({ item }: { item: AdminDedupReviewRecord }) =>
      adminApi(apiClient).decideDedupReview(item.review_id, {
        decision,
        access_reason: accessReason.trim(),
        kor_travel_map_reason: mapReason.trim() || undefined,
        master_feature_id: decision === 'merged' ? masterFeatureId : null,
      }),
    onMutate: () => {
      setMutationError(null);
      setMutationNotice(null);
    },
    onError: (error) => {
      setMutationError(adminErrorText(error, '중복 판정을 처리하지 못했습니다.'));
    },
    onSuccess: (result) => {
      setMutationNotice(`${STATUS_LABEL[result.decision] ?? result.decision} 판정을 반영했습니다.`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.dedupReviewsAll() });
      void reviewsQuery.refetch();
    },
  });

  const columns: AdminTableColumn<AdminDedupReviewRecord>[] = [
    {
      key: 'review',
      header: '검토',
      sortable: true,
      sortKey: 'created_at',
      cell: (item) => (
        <div>
          <div className="font-mono text-xs">{item.review_id}</div>
          <div className="text-xs text-muted">{formatDateTime(item.created_at)}</div>
        </div>
      ),
    },
    {
      key: 'score',
      header: '점수',
      sortable: true,
      sortKey: 'total_score',
      cell: (item) => score(item.total_score),
      align: 'right',
    },
    {
      key: 'status',
      header: '상태',
      sortable: true,
      cell: (item) => STATUS_LABEL[item.status] ?? item.status,
    },
    {
      key: 'feature_a',
      header: '장소 A',
      sortable: true,
      sortKey: 'feature_a_name',
      cell: (item) => (
        <div>
          <div>{item.feature_a.name}</div>
          <div className="font-mono text-xs text-muted">{item.feature_a.feature_id}</div>
        </div>
      ),
    },
    {
      key: 'feature_b',
      header: '장소 B',
      sortable: true,
      sortKey: 'feature_b_name',
      cell: (item) => (
        <div>
          <div>{item.feature_b.name}</div>
          <div className="font-mono text-xs text-muted">{item.feature_b.feature_id}</div>
        </div>
      ),
    },
    {
      key: 'distance',
      header: '거리',
      sortable: true,
      sortKey: 'distance_m',
      cell: (item) => (item.distance_m === null ? '—' : `${Math.round(item.distance_m)}m`),
      align: 'right',
    },
  ];

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQ(queryInput.trim());
    setSelectedId(null);
  };

  const submitDecision = () => {
    if (!selected) return;
    if (!accessReason.trim()) {
      setMutationError('운영 사유를 입력하세요.');
      return;
    }
    if (decision === 'merged' && !masterFeatureId) {
      setMutationError('남길 Feature를 선택하세요.');
      return;
    }
    decisionMutation.mutate({ item: selected });
  };

  return {
    renderBranch: 'render0' as const,
    accessReason,
    columns,
    sort,
    data,
    decision,
    decisionMutation,
    error,
    mapReason,
    masterFeatureId,
    minScore,
    mutationError,
    mutationNotice,
    onSearch,
    queryInput,
    reviewsQuery,
    selected,
    setAccessReason,
    setDecision,
    setMapReason,
    setMasterFeatureId,
    setMinScore,
    setMutationError,
    setQueryInput,
    setSelectedId,
    setStatusFilter,
    statusFilter,
    submitDecision,
  };
}

type AdminDedupReviewPageView0Model = Extract<
  ReturnType<typeof useAdminDedupReviewPageModel>,
  { renderBranch: 'render0' }
>;
function AdminDedupReviewPageView0({ viewModel }: { viewModel: AdminDedupReviewPageView0Model }) {
  const {
    data,
    minScore,
    onSearch,
    queryInput,
    reviewsQuery,
    setMinScore,
    setQueryInput,
    setSelectedId,
    setStatusFilter,
    statusFilter,
  } = viewModel;
  return (
    <AdminPage
      title="중복 검토"
      description="kor-travel-map의 중복 후보 조회"
      actions={
        <button
          type="button"
          onClick={() => void reviewsQuery.refetch()}
          className="inline-flex items-center gap-1 rounded-sm border border-hairline px-3 py-1 text-sm"
          data-testid="admin-dedup-refresh"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          갱신
        </button>
      }
    >
      <FilterBar>
        {/* 검색어(q)만 제출로 적용된다 — 상태/min score는 전환 전과 같이 즉시 반영이라
            form 밖에 둔다. */}
        <form onSubmit={onSearch} className="flex min-w-0 flex-wrap items-end gap-x-3 gap-y-2">
          <FilterField className="w-56" htmlFor="admin-dedup-search" label="검색">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <Input
                id="admin-dedup-search"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                className="pl-9"
                placeholder="Feature, 제공자…"
                data-testid="admin-dedup-search"
              />
            </div>
          </FilterField>
          <FilterActions>
            <Button type="submit" variant="outline" data-testid="admin-dedup-submit">
              조회
            </Button>
          </FilterActions>
        </form>
        <FilterField htmlFor="admin-dedup-status" label="상태">
          <NativeSelect
            id="admin-dedup-status"
            value={statusFilter}
            onChange={(event) => {
              setSelectedId(null);
              setStatusFilter(event.target.value as typeof statusFilter);
            }}
            data-testid="admin-dedup-status"
          >
            {STATUS_OPTIONS.map((item) => (
              <NativeSelectOption key={item.value} value={item.value}>
                {item.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
        <FilterField className="w-20" htmlFor="admin-dedup-min-score" label="최소 점수">
          <Input
            id="admin-dedup-min-score"
            value={minScore}
            onChange={(event) => {
              setSelectedId(null);
              setMinScore(event.target.value);
            }}
            inputMode="numeric"
            data-testid="admin-dedup-min-score"
          />
        </FilterField>
        <span className="ml-auto text-xs text-muted">
          {reviewsQuery.isError ? '조회 실패' : data ? `${data.items.length}행` : '조회 중'}
        </span>
      </FilterBar>

      <AdminDedupReviewPageSection0_0 viewModel={viewModel} />
    </AdminPage>
  );
}

function AdminDedupReviewPageSection0_0({
  viewModel,
}: {
  viewModel: AdminDedupReviewPageView0Model;
}) {
  const { columns, data, error, reviewsQuery, setSelectedId, sort } = viewModel;
  return (
    <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_28rem]">
      <AdminTable
        columns={columns}
        serverSort={sort.serverSort}
        rows={data?.items ?? []}
        loading={reviewsQuery.isLoading || reviewsQuery.isPlaceholderData}
        isError={reviewsQuery.isError}
        error={error ? { message: error } : null}
        onRetry={() => reviewsQuery.refetch()}
        rowKey={(item) => item.review_id}
        rowTestId={(item) => `admin-dedup-row-${item.review_id}`}
        onRowClick={(item) => setSelectedId(item.review_id)}
        empty="중복 후보가 없습니다."
      />
      <AdminDedupReviewPageSection0_0Part0 viewModel={viewModel} />
    </section>
  );
}

function AdminDedupReviewPageSection0_0Part0({
  viewModel,
}: {
  viewModel: AdminDedupReviewPageView0Model;
}) {
  const { selected } = viewModel;
  return (
    <section
      className="space-y-4 rounded-sm border border-hairline bg-canvas p-4 text-sm"
      data-testid="admin-dedup-detail"
    >
      {selected ? (
        <>
          <div>
            <h2 className="text-sm font-semibold text-ink">{selected.review_id}</h2>
            <p className="text-xs text-muted">
              total {score(selected.total_score)} / name {score(selected.name_score)} / spatial{' '}
              {score(selected.spatial_score)}
            </p>
          </div>
          <AdminDedupReviewPageSection0_0Part0Part0 viewModel={viewModel} />
          {selected.status === 'pending' ? (
            <AdminDedupReviewPageSection0_0Part0Part1 viewModel={viewModel} />
          ) : (
            <p className="border-t border-hairline pt-3 text-muted">
              이 후보는 이미 처리되었습니다.
            </p>
          )}
        </>
      ) : (
        <p className="text-muted">후보를 선택하면 양쪽 Feature 요약이 표시됩니다.</p>
      )}
    </section>
  );
}

function AdminDedupReviewPageSection0_0Part0Part0({
  viewModel,
}: {
  viewModel: AdminDedupReviewPageView0Model;
}) {
  const { selected } = viewModel;
  if (!selected) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
      <dt className="text-muted">A</dt>
      <dd>{featureLabel(selected.feature_a)}</dd>
      <dt className="text-muted">B</dt>
      <dd>{featureLabel(selected.feature_b)}</dd>
      <dt className="text-muted">제공처</dt>
      <dd>
        {selected.feature_a.provider ?? '—'}/{selected.feature_a.dataset_key ?? '—'} ·{' '}
        {selected.feature_b.provider ?? '—'}/{selected.feature_b.dataset_key ?? '—'}
      </dd>
      <dt className="text-muted">검토 시각</dt>
      <dd>{formatDateTime(selected.reviewed_at)}</dd>
      <dt className="text-muted">사유</dt>
      <dd>{selected.decision_reason ?? '—'}</dd>
    </dl>
  );
}

function AdminDedupReviewPageSection0_0Part0Part1({
  viewModel,
}: {
  viewModel: AdminDedupReviewPageView0Model;
}) {
  const {
    submitDecision,
    decision,
    setDecision,
    setMutationError,
    selected,
    masterFeatureId,
    setMasterFeatureId,
    accessReason,
    setAccessReason,
    mapReason,
    setMapReason,
    mutationError,
    mutationNotice,
    decisionMutation,
  } = viewModel;
  if (!selected) return null;
  return (
    <form
      className="space-y-3 border-t border-hairline pt-3"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        submitDecision();
      }}
    >
      <label className="block text-xs text-muted">
        verdict
        <select
          value={decision}
          onChange={(event) => {
            setDecision(event.target.value as AdminDedupDecision);
            setMutationError(null);
          }}
          className={`${inputClass} mt-1 w-full`}
          data-testid="admin-dedup-decision"
        >
          {DECISION_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {decision === 'merged' && (
        <fieldset className="space-y-2 text-xs text-muted">
          <legend>master feature</legend>
          {[selected.feature_a, selected.feature_b].map((feature) => (
            <label key={feature.feature_id} className="flex items-center gap-2">
              <input
                type="radio"
                name="admin-dedup-master"
                value={feature.feature_id}
                checked={masterFeatureId === feature.feature_id}
                onChange={(event) => setMasterFeatureId(event.target.value)}
                data-testid={`admin-dedup-master-${feature.feature_id}`}
              />
              <span className="break-all">
                {feature.name} / {feature.feature_id}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="block text-xs text-muted">
        운영 사유 (Pinvi audit)
        <textarea
          value={accessReason}
          onChange={(event) => setAccessReason(event.target.value)}
          className="mt-1 w-full rounded-sm border border-admin-control-line px-2 py-1 text-sm"
          rows={2}
          data-testid="admin-dedup-access-reason"
        />
      </label>
      <label className="block text-xs text-muted">
        kor_travel_map 전달 사유
        <textarea
          value={mapReason}
          onChange={(event) => setMapReason(event.target.value)}
          className="mt-1 w-full rounded-sm border border-admin-control-line px-2 py-1 text-sm"
          rows={2}
          data-testid="admin-dedup-map-reason"
        />
      </label>
      {mutationError && (
        <p
          role="alert"
          className="rounded-sm bg-error-bg p-3 text-sm text-error-text"
          data-testid="admin-dedup-mutation-error"
        >
          <ErrorText>{mutationError}</ErrorText>
        </p>
      )}
      {mutationNotice && (
        <p
          className="rounded-sm bg-surface-soft p-3 text-sm text-body"
          data-testid="admin-dedup-mutation-notice"
        >
          {mutationNotice}
        </p>
      )}
      <button
        type="submit"
        {...pendingProps(decisionMutation.isPending)}
        className="inline-flex items-center gap-1 rounded-sm border border-hairline bg-ink px-3 py-1 text-sm text-canvas disabled:opacity-50 aria-disabled:cursor-wait"
        data-testid="admin-dedup-submit-verdict"
      >
        {decision === 'merged' ? (
          <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
        ) : decision === 'rejected' || decision === 'ignored' ? (
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        반영
      </button>
    </form>
  );
}
