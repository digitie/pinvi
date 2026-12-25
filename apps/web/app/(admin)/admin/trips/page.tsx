'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import type {
  AdminTripCreateRequest,
  AdminTripSummary,
  AdminUserSummary,
  TripStatus,
  TripVisibility,
} from '@pinvi/schemas';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
// KTM `src/components/ui/dialog.tsx` 프리미티브로 수렴(T-356) — 손수 만든
// `role="dialog"` + scrim + `aria-modal`을 공통 Radix가 대신한다.
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/admin/ui/dialog';
import { Input } from '@/components/admin/ui/input';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';
import { statusLabel } from '@/lib/admin/status-label';
import { codeLabel } from '@/lib/admin/code-label';

const STATUSES = [
  { value: '', label: '전체' },
  { value: 'draft', label: '초안' },
  { value: 'planned', label: '계획' },
  { value: 'in_progress', label: '진행' },
  { value: 'completed', label: '완료' },
  { value: 'archived', label: '보관' },
];

const VISIBILITIES = [
  { value: '', label: '전체' },
  { value: 'private', label: codeLabel('private') },
  { value: 'unlisted', label: codeLabel('unlisted') },
  { value: 'public', label: codeLabel('public') },
];

const CREATE_STATUSES: { value: TripStatus; label: string }[] = [
  { value: 'draft', label: '초안' },
  { value: 'planned', label: '계획' },
  { value: 'in_progress', label: '진행' },
  { value: 'completed', label: '완료' },
  { value: 'archived', label: '보관' },
];

const CREATE_VISIBILITIES: { value: TripVisibility; label: string }[] = [
  { value: 'private', label: codeLabel('private') },
  { value: 'unlisted', label: codeLabel('unlisted') },
  { value: 'public', label: codeLabel('public') },
];

const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('ko-KR') : '—';

const formatDateRange = (trip: AdminTripSummary) => {
  if (!trip.start_date && !trip.end_date) return '—';
  if (trip.start_date === trip.end_date) return formatDate(trip.start_date);
  return `${formatDate(trip.start_date)} ~ ${formatDate(trip.end_date)}`;
};

const columns: AdminTableColumn<AdminTripSummary>[] = [
  {
    key: 'title',
    header: '여행',
    sortable: true,
    cell: (trip) => (
      <Link href={`/admin/trips/${trip.trip_id}`} className="text-primary underline">
        {trip.title}
      </Link>
    ),
  },
  { key: 'owner', header: '소유자', cell: (trip) => trip.owner_email_masked },
  {
    key: 'status',
    header: '상태',
    sortable: true,
    cell: (trip) => STATUSES.find(({ value }) => value === trip.status)?.label ?? trip.status,
  },
  {
    key: 'visibility',
    header: '공개',
    sortable: true,
    cell: (trip) => codeLabel(trip.visibility),
  },
  {
    key: 'region',
    header: '지역',
    cell: (trip) => trip.region_hint ?? trip.primary_region_code ?? '—',
  },
  { key: 'period', header: '기간', cell: formatDateRange },
  {
    key: 'counts',
    header: '구성',
    cell: (trip) =>
      `D${trip.day_count} / POI ${trip.poi_count} / C${trip.companion_count} / S${trip.share_link_count}`,
  },
  {
    key: 'updated_at',
    header: '수정',
    sortable: true,
    cell: (trip) => new Date(trip.updated_at).toLocaleString('ko-KR'),
  },
];

function OwnerSearchResults({
  result,
  onSelect,
}: {
  result: Pick<
    UseQueryResult<{ items: AdminUserSummary[] }>,
    'data' | 'error' | 'isError' | 'isLoading'
  >;
  onSelect: (user: AdminUserSummary) => void;
}) {
  return (
    <div className="mb-4 max-h-40 overflow-auto border-y border-hairline py-2">
      {result.isLoading && <p className="text-sm text-muted">검색 중…</p>}
      {result.isError && (
        <p role="alert" className="text-sm text-error-text">
          <ErrorText>{adminErrorText(result.error, '소유자를 검색하지 못했습니다.')}</ErrorText>
        </p>
      )}
      {result.data?.items.length === 0 && <p className="text-sm text-muted">검색 결과 없음</p>}
      <div className="grid grid-cols-1 gap-2" data-testid="admin-trip-owner-results">
        {result.data?.items.map((user) => (
          <button
            key={user.user_id}
            type="button"
            onClick={() => onSelect(user)}
            className="flex items-center justify-between gap-3 rounded-sm border border-hairline px-3 py-2 text-left text-sm"
            data-testid={`admin-trip-owner-result-${user.user_id}`}
          >
            <span className="flex min-w-0 flex-wrap gap-x-2 wrap-anywhere">
              <span className="min-w-0 font-medium text-ink">
                {user.nickname ?? user.email_masked}
              </span>
              <span className="min-w-0 text-muted">{user.email_masked}</span>
            </span>
            <span className="shrink-0 text-xs text-muted">{statusLabel(user.status)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function AdminTripCreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [ownerQueryInput, setOwnerQueryInput] = useState('');
  const [ownerQuery, setOwnerQuery] = useState('');
  const [selectedOwner, setSelectedOwner] = useState<AdminUserSummary | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [regionHint, setRegionHint] = useState('');
  const [primaryRegionCode, setPrimaryRegionCode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [visibility, setVisibility] = useState<TripVisibility>('private');
  const [status, setStatus] = useState<TripStatus>('draft');
  const [accessReason, setAccessReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const ownerQueryResult = useQuery({
    queryKey: queryKeys.admin.users({ page: 1, q: ownerQuery }),
    queryFn: () => adminApi(apiClient).listUsers({ page: 1, limit: 8, q: ownerQuery }),
    enabled: ownerQuery.length > 0,
  });

  const createInFlight = useRef(false);
  const createMutation = useMutation({
    mutationFn: (body: AdminTripCreateRequest) => adminApi(apiClient).createTrip(body),
    onSuccess: (trip) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.all() });
      router.push(`/admin/trips/${trip.trip_id}`);
    },
  });

  const onOwnerSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOwnerQuery(ownerQueryInput.trim());
    setSelectedOwner(null);
  };

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedReason = accessReason.trim();
    if (!selectedOwner) {
      setFormError('소유자를 선택하세요.');
      return;
    }
    if (!trimmedTitle) {
      setFormError('여행계획명을 입력하세요.');
      return;
    }
    if (!trimmedReason) {
      setFormError('작업 사유를 입력하세요.');
      return;
    }
    if (Boolean(startDate) !== Boolean(endDate)) {
      setFormError('시작일과 종료일은 함께 입력하세요.');
      return;
    }
    if (createInFlight.current) return;
    createInFlight.current = true;
    setFormError(null);
    try {
      await createMutation.mutateAsync({
        owner_user_id: selectedOwner.user_id,
        title: trimmedTitle,
        description: description.trim() || null,
        region_hint: regionHint.trim() || null,
        primary_region_code: primaryRegionCode.trim() || null,
        start_date: startDate || null,
        end_date: endDate || null,
        visibility,
        status,
        access_reason: trimmedReason,
      });
    } catch (err) {
      setFormError(adminErrorText(err, '여행계획 생성 실패'));
    } finally {
      createInFlight.current = false;
    }
  };

  return (
    // `open`은 상수 true — 이 컴포넌트를 조건부로 마운트하는 호출부(`showCreateDialog`)가
    // 계속 열림/닫힘 상태를 **소유**한다. 다만 공통 Radix는 소유자와 별개로 Escape·바깥클릭이라는
    // **닫기 경로**를 추가하므로 폼 입력 보호는 `hasUnsavedInput`이 담당한다(아래).
    <Dialog
      // 미저장 폼 입력 보호 — Escape/바깥클릭 닫기를 막는다(전환 전 수제 모달에는
      // 그 경로가 없었다). 명시적 닫기(×/취소/제출)는 그대로 동작한다.
      open
      hasUnsavedInput
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-3xl" data-testid="admin-trip-create-dialog">
        <DialogHeader>
          <div className="min-w-0">
            <DialogTitle>여행계획 생성</DialogTitle>
            <DialogDescription className="mt-1">소유자와 기본 정보를 지정합니다.</DialogDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            닫기
          </Button>
        </DialogHeader>
        <div className="p-4" data-testid="admin-trip-create-body">
          {formError && (
            <p
              role="alert"
              className="mb-4 rounded-sm bg-error-bg p-3 text-sm text-error-text wrap-anywhere"
              data-testid="admin-trip-create-error"
            >
              <ErrorText>{formError}</ErrorText>
            </p>
          )}

          <form onSubmit={onOwnerSearch} className="mb-4 flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1 text-sm">
              <span className="text-xs text-muted">소유자 검색</span>
              <input
                type="search"
                value={ownerQueryInput}
                onChange={(event) => setOwnerQueryInput(event.target.value)}
                className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                placeholder="마스킹 이메일, 닉네임, user_id"
                data-testid="admin-trip-owner-search"
              />
            </label>
            <button
              type="submit"
              className="rounded-sm border border-hairline px-3 py-2 text-sm"
              data-testid="admin-trip-owner-search-submit"
            >
              검색
            </button>
          </form>

          {ownerQuery.length > 0 && (
            <OwnerSearchResults result={ownerQueryResult} onSelect={setSelectedOwner} />
          )}

          {selectedOwner && (
            <p
              className="mb-4 rounded-sm bg-surface-soft px-3 py-2 text-sm wrap-anywhere"
              data-testid="admin-trip-owner-selected"
            >
              선택: {selectedOwner.nickname ?? selectedOwner.email_masked} · {selectedOwner.user_id}
            </p>
          )}

          <form onSubmit={onCreate} className="grid grid-cols-1 gap-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">여행계획명</span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  maxLength={200}
                  data-testid="admin-trip-create-title"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">지역 힌트</span>
                <input
                  value={regionHint}
                  onChange={(event) => setRegionHint(event.target.value)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  maxLength={120}
                  data-testid="admin-trip-create-region"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">행정구역 코드</span>
                <input
                  value={primaryRegionCode}
                  onChange={(event) => setPrimaryRegionCode(event.target.value)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  pattern="[0-9]{2,10}"
                  data-testid="admin-trip-create-region-code"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">공개 범위</span>
                <select
                  value={visibility}
                  onChange={(event) => setVisibility(event.target.value as TripVisibility)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  data-testid="admin-trip-create-visibility"
                >
                  {CREATE_VISIBILITIES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">상태</span>
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value as TripStatus)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  data-testid="admin-trip-create-status"
                >
                  {CREATE_STATUSES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">시작일</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  data-testid="admin-trip-create-start"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-xs text-muted">종료일</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                  data-testid="admin-trip-create-end"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-muted">설명</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="min-h-20 w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                data-testid="admin-trip-create-description"
              />
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-muted">작업 사유</span>
              <textarea
                value={accessReason}
                onChange={(event) => setAccessReason(event.target.value)}
                className="min-h-16 w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                maxLength={500}
                data-testid="admin-trip-create-reason"
              />
            </label>

            {/* 제출 버튼은 이 form 안에 남아야 onCreate가 발화한다 — KTM `DialogFooter`
              (Content 직계) 대신 form 안 액션 행. */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                취소
              </Button>
              <Button
                type="submit"
                loading={createMutation.isPending}
                data-testid="admin-trip-create-submit"
              >
                <Plus data-icon="inline-start" aria-hidden="true" />
                생성
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminTripsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [page, setPage] = useState(1);
  const sort = useServerSort('trips', { key: 'updated_at', order: 'desc' }, () => setPage(1));
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  const tripsQuery = useQuery({
    queryKey: queryKeys.admin.trips({
      page,
      status: statusFilter,
      visibility: visibilityFilter,
      q: submittedQuery,
      ...sort.params,
    }),
    queryFn: () =>
      adminApi(apiClient).listTrips({
        page,
        limit: 50,
        status: statusFilter || undefined,
        visibility: visibilityFilter || undefined,
        q: submittedQuery || undefined,
        ...sort.params,
      }),
    placeholderData: keepPreviousData,
  });

  const data = tripsQuery.data ?? null;
  const error = tripsQuery.isError ? adminErrorText(tripsQuery.error, '조회 실패') : null;

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 50));

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(queryInput.trim());
    setPage(1);
  };

  return (
    <AdminPage
      title="여행"
      description="여행계획 조회와 운영 상태 관리"
      actions={
        <button
          type="button"
          onClick={() => setShowCreateDialog(true)}
          className="inline-flex items-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 py-2 text-sm text-on-primary"
          data-testid="admin-trip-create-open"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          생성
        </button>
      }
    >
      {showCreateDialog && <AdminTripCreateDialog onClose={() => setShowCreateDialog(false)} />}

      {/* 검색만 form 안이다(제출로 적용) — 상태/공개 select는 form 밖에 두어 select 위 Enter가
          검색을 제출하지 않게 한다. 전환 전 구조 그대로다. */}
      <FilterBar>
        <form
          onSubmit={onSearch}
          className="flex min-w-0 flex-1 flex-wrap items-end gap-x-3 gap-y-2"
        >
          <FilterField className="w-64" htmlFor="admin-trips-search" label="검색">
            <Input
              id="admin-trips-search"
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="제목, 지역, 소유자 이메일, trip_id"
              data-testid="admin-trips-search"
            />
          </FilterField>
          <FilterActions>
            <Button type="submit" variant="outline" data-testid="admin-trips-search-submit">
              조회
            </Button>
          </FilterActions>
        </form>
        <FilterField htmlFor="admin-trips-status-filter" label="상태">
          <NativeSelect
            id="admin-trips-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            data-testid="admin-trips-status-filter"
          >
            {STATUSES.map((s) => (
              <NativeSelectOption key={s.value} value={s.value}>
                {s.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
        <FilterField htmlFor="admin-trips-visibility-filter" label="공개">
          <NativeSelect
            id="admin-trips-visibility-filter"
            value={visibilityFilter}
            onChange={(e) => {
              setVisibilityFilter(e.target.value);
              setPage(1);
            }}
            data-testid="admin-trips-visibility-filter"
          >
            {VISIBILITIES.map((v) => (
              <NativeSelectOption key={v.value} value={v.value}>
                {v.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
        <span className="ml-auto text-xs text-muted">총 {data?.total ?? '—'}건</span>
      </FilterBar>

      {error && (
        <p
          role="alert"
          className="rounded-sm bg-error-bg p-3 text-sm text-error-text"
          data-testid="admin-trips-error"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <AdminTable
        columns={columns}
        serverSort={sort.serverSort}
        rows={data?.items ?? []}
        loading={tripsQuery.isLoading}
        rowKey={(trip) => trip.trip_id}
        rowTestId={(trip) => `admin-trips-row-${trip.trip_id}`}
      />

      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="rounded-sm border border-hairline px-3 py-1 disabled:opacity-50"
        >
          이전
        </button>
        <span className="text-muted">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
          className="rounded-sm border border-hairline px-3 py-1 disabled:opacity-50"
        >
          다음
        </button>
      </div>
    </AdminPage>
  );
}
