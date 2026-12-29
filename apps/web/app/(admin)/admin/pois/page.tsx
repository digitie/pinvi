'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import { AdminPage } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { tableLoad } from '@/lib/admin/table-load';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { adminApi, queryKeys } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import type { AdminPoiCreateRequest, AdminPoiSummary, AdminTripSummary } from '@pinvi/schemas';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QuestionManager } from '../ai-places/QuestionManager';
import { type Filters, ResearchFilters, KindLabel, Status, PoiResearchPanel } from './PoiResearch';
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

const LINK_FILTERS = [
  { value: '', label: '전체' },
  { value: 'false', label: '정상' },
  { value: 'true', label: '끊김' },
];

const formatDateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('ko-KR') : '—';

const formatLinkStatus = (poi: AdminPoiSummary) =>
  poi.feature_link_broken_at
    ? `끊김 ${formatDateTime(poi.feature_link_broken_at)}`
    : poi.research?.kind === 'external'
      ? '미연결'
      : poi.research?.kind === 'manual' || poi.research?.kind === 'private'
        ? '직접 등록'
        : '정상';

const toKstIso = (value: string) => (value ? `${value}:00+09:00` : null);

const columns: AdminTableColumn<AdminPoiSummary>[] = [
  {
    key: 'feature',
    header: 'POI',
    sortable: true,
    sortKey: 'feature_label',
    cell: (poi) => (
      <Link href={`/admin/pois/${poi.attachment_id}`} className="text-primary underline">
        {poi.feature_label ?? poi.feature_id}
      </Link>
    ),
  },
  {
    key: 'trip',
    header: '여행',
    sortable: true,
    sortKey: 'trip_title',
    cell: (poi) => (
      <Link href={`/admin/trips/${poi.trip_id}`} className="text-primary underline">
        {poi.trip_title}
      </Link>
    ),
  },
  { key: 'owner', header: '소유자', cell: (poi) => poi.owner_email_masked },
  {
    key: 'day',
    header: '일차',
    sortable: true,
    sortKey: 'day_index',
    cell: (poi) => `${poi.day_index}일차`,
  },
  {
    key: 'sort_order',
    header: '순서',
    sortable: true,
    cell: (poi) => poi.sort_order,
  },
  { key: 'feature_id', header: '장소 ID', cell: (poi) => poi.feature_id },
  { key: 'link', header: '연결', cell: formatLinkStatus },
  {
    key: 'updated_at',
    header: '수정',
    sortable: true,
    cell: (poi) => formatDateTime(poi.updated_at),
  },
];

function AdminPoiCreateDialog(...args: Parameters<typeof useAdminPoiCreateDialogModel>) {
  const viewModel = useAdminPoiCreateDialogModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <AdminPoiCreateDialogView0 viewModel={viewModel} />;
  return null;
}

function useAdminPoiCreateDialogModel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tripQueryInput, setTripQueryInput] = useState('');
  const [tripQuery, setTripQuery] = useState('');
  const [selectedTrip, setSelectedTrip] = useState<AdminTripSummary | null>(null);
  const [dayIndex, setDayIndex] = useState('1');
  const [sortOrder, setSortOrder] = useState('a0');
  const [featureId, setFeatureId] = useState('');
  const [poiName, setPoiName] = useState('');
  const [addressLabel, setAddressLabel] = useState('');
  const [lon, setLon] = useState('');
  const [lat, setLat] = useState('');
  const [markerColor, setMarkerColor] = useState('');
  const [markerIcon, setMarkerIcon] = useState('');
  const [arrivalAt, setArrivalAt] = useState('');
  const [departureAt, setDepartureAt] = useState('');
  const [note, setNote] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [actualAmount, setActualAmount] = useState('');
  const [currency, setCurrency] = useState('KRW');
  const [userUrl, setUserUrl] = useState('');
  const [accessReason, setAccessReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const tripQueryResult = useQuery({
    queryKey: queryKeys.admin.trips({ page: 1, q: tripQuery }),
    queryFn: () => adminApi(apiClient).listTrips({ page: 1, limit: 8, q: tripQuery }),
    enabled: tripQuery.length > 0,
  });

  const createInFlight = useRef(false);
  const createMutation = useMutation({
    mutationFn: (body: AdminPoiCreateRequest) => adminApi(apiClient).createPoi(body),
    onSuccess: (poi) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.all() });
      router.push(`/admin/pois/${poi.attachment_id}`);
    },
  });

  const onTripSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTripQuery(tripQueryInput.trim());
    setSelectedTrip(null);
  };

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedDay = Number.parseInt(dayIndex, 10);
    const trimmedSort = sortOrder.trim();
    const trimmedName = poiName.trim();
    const trimmedFeatureId = featureId.trim();
    const trimmedReason = accessReason.trim();
    const parsedLon = lon.trim() ? Number(lon) : null;
    const parsedLat = lat.trim() ? Number(lat) : null;
    if (!selectedTrip) {
      setFormError('여행계획을 선택하세요.');
      return;
    }
    if (!Number.isInteger(parsedDay) || parsedDay < 1) {
      setFormError('일차는 1 이상이어야 합니다.');
      return;
    }
    if (!trimmedSort) {
      setFormError('정렬 순서를 입력하세요.');
      return;
    }
    if (!trimmedName && !trimmedFeatureId) {
      setFormError('POI 이름 또는 feature_id를 입력하세요.');
      return;
    }
    if (Boolean(lon.trim()) !== Boolean(lat.trim())) {
      setFormError('좌표는 lon과 lat을 함께 입력하세요.');
      return;
    }
    if (
      (parsedLon !== null && Number.isNaN(parsedLon)) ||
      (parsedLat !== null && Number.isNaN(parsedLat))
    ) {
      setFormError('좌표는 숫자로 입력하세요.');
      return;
    }
    if (!trimmedReason) {
      setFormError('작업 사유를 입력하세요.');
      return;
    }

    const featureSnapshot: Record<string, unknown> = {};
    if (trimmedName) featureSnapshot.name = trimmedName;
    if (addressLabel.trim()) featureSnapshot.address_label = addressLabel.trim();
    if (parsedLon !== null && parsedLat !== null) {
      featureSnapshot.coord = { lon: parsedLon, lat: parsedLat };
    }

    const budget = budgetAmount.trim() ? Number(budgetAmount) : null;
    const actual = actualAmount.trim() ? Number(actualAmount) : null;
    if ((budget !== null && Number.isNaN(budget)) || (actual !== null && Number.isNaN(actual))) {
      setFormError('금액은 숫자로 입력하세요.');
      return;
    }

    if (createInFlight.current) return;
    createInFlight.current = true;
    setFormError(null);
    try {
      await createMutation.mutateAsync({
        trip_id: selectedTrip.trip_id,
        day_index: parsedDay,
        sort_order: trimmedSort,
        feature_id: trimmedFeatureId || null,
        feature_snapshot: featureSnapshot,
        custom_marker_color: markerColor.trim() || null,
        custom_marker_icon: markerIcon.trim() || null,
        planned_arrival_at: toKstIso(arrivalAt),
        planned_departure_at: toKstIso(departureAt),
        user_note: note.trim() || null,
        budget_amount: budget,
        actual_amount: actual,
        currency: currency.trim().toUpperCase(),
        user_url: userUrl.trim() || null,
        access_reason: trimmedReason,
      });
    } catch (err) {
      setFormError(adminErrorText(err, 'POI 생성 실패'));
    } finally {
      createInFlight.current = false;
    }
  };

  return {
    renderBranch: 'render0' as const,
    accessReason,
    actualAmount,
    addressLabel,
    arrivalAt,
    budgetAmount,
    createMutation,
    currency,
    dayIndex,
    departureAt,
    featureId,
    formError,
    lat,
    lon,
    markerColor,
    markerIcon,
    note,
    onClose,
    onCreate,
    onTripSearch,
    poiName,
    selectedTrip,
    setAccessReason,
    setActualAmount,
    setAddressLabel,
    setArrivalAt,
    setBudgetAmount,
    setCurrency,
    setDayIndex,
    setDepartureAt,
    setFeatureId,
    setLat,
    setLon,
    setMarkerColor,
    setMarkerIcon,
    setNote,
    setPoiName,
    setSelectedTrip,
    setSortOrder,
    setTripQueryInput,
    setUserUrl,
    sortOrder,
    tripQuery,
    tripQueryInput,
    tripQueryResult,
    userUrl,
  };
}

type AdminPoiCreateDialogView0Model = Extract<
  ReturnType<typeof useAdminPoiCreateDialogModel>,
  { renderBranch: 'render0' }
>;
function AdminPoiCreateDialogView0({ viewModel }: { viewModel: AdminPoiCreateDialogView0Model }) {
  const {
    accessReason,
    createMutation,
    formError,
    note,
    onClose,
    onCreate,
    onTripSearch,
    selectedTrip,
    setAccessReason,
    setNote,
    setSelectedTrip,
    setTripQueryInput,
    tripQuery,
    tripQueryInput,
    tripQueryResult,
  } = viewModel;
  return (
    // `open`은 상수 true다 — 이 컴포넌트 자체가 호출부에서 조건부 마운트되므로 열림/닫힘
    // 상태의 **소유자**는 그대로 `showCreateDialog`다. 다만 공통 Radix는 소유자와 별개로
    // Escape·바깥클릭이라는 **닫기 경로**를 추가하므로, 폼 입력을 지키려면 `hasUnsavedInput`으로
    // 그 둘을 꺼야 한다(아래).
    <Dialog
      // 미저장 폼 입력 보호 — Escape/바깥클릭 닫기를 막는다(전환 전 수제 모달에는
      // 그 경로가 없었다). 명시적 닫기(×/취소/제출)는 그대로 동작한다.
      open
      hasUnsavedInput
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-3xl" data-testid="admin-poi-create-dialog">
        <DialogHeader className="flex-row items-start justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle>POI 생성</DialogTitle>
            <DialogDescription className="mt-1">여행계획과 일차를 지정합니다.</DialogDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            닫기
          </Button>
        </DialogHeader>
        <div className="p-4" data-testid="admin-poi-create-body">
          {formError && (
            <p
              role="alert"
              className="mb-4 rounded-sm bg-error-bg p-3 text-sm text-error-text wrap-anywhere"
              data-testid="admin-poi-create-error"
            >
              <ErrorText>{formError}</ErrorText>
            </p>
          )}

          <form onSubmit={onTripSearch} className="mb-4 flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1 text-sm">
              <span className="text-xs text-muted">여행계획 검색</span>
              <input
                type="search"
                value={tripQueryInput}
                onChange={(event) => setTripQueryInput(event.target.value)}
                className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                placeholder="제목, 지역, trip_id, 소유자"
                data-testid="admin-poi-trip-search"
              />
            </label>
            <button
              type="submit"
              className="rounded-sm border border-hairline px-3 py-2 text-sm"
              data-testid="admin-poi-trip-search-submit"
            >
              검색
            </button>
          </form>

          {tripQuery.length > 0 && (
            <div className="mb-4 max-h-40 overflow-auto border-y border-hairline py-2">
              {tripQueryResult.isLoading && <p className="text-sm text-muted">검색 중…</p>}
              {tripQueryResult.isError && (
                <p role="alert" className="text-sm text-error-text">
                  <ErrorText>
                    {adminErrorText(tripQueryResult.error, '여행계획을 검색하지 못했습니다.')}
                  </ErrorText>
                </p>
              )}
              {tripQueryResult.data?.items.length === 0 && (
                <p className="text-sm text-muted">검색 결과 없음</p>
              )}
              <div className="grid grid-cols-1 gap-2" data-testid="admin-poi-trip-results">
                {tripQueryResult.data?.items.map((trip) => (
                  <button
                    key={trip.trip_id}
                    type="button"
                    onClick={() => setSelectedTrip(trip)}
                    className="flex items-center justify-between gap-3 rounded-sm border border-hairline px-3 py-2 text-left text-sm"
                    data-testid={`admin-poi-trip-result-${trip.trip_id}`}
                  >
                    <span className="flex min-w-0 flex-wrap gap-x-2 wrap-anywhere">
                      <span className="min-w-0 font-medium text-ink">{trip.title}</span>
                      <span className="min-w-0 text-muted">{trip.owner_email_masked}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted">{statusLabel(trip.status)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedTrip && (
            <p
              className="mb-4 rounded-sm bg-surface-soft px-3 py-2 text-sm wrap-anywhere"
              data-testid="admin-poi-trip-selected"
            >
              선택: {selectedTrip.title} · {selectedTrip.trip_id}
            </p>
          )}

          {/* 본문 grid는 minmax(0,1fr) 칸(grid-cols-1), 입력은 w-full·min-w-0이다 — 암시적 auto 칸은
            입력 고유 폭(datetime-local 등)만큼 커져 390px 이하에서 본문과 Dialog를 가로로 넘쳤다. */}
          <form onSubmit={onCreate} className="grid grid-cols-1 gap-4">
            <AdminPoiCreateDialogView0Part0 viewModel={viewModel} />

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-muted">메모</span>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="min-h-16 w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                data-testid="admin-poi-create-note"
              />
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-muted">작업 사유</span>
              <textarea
                value={accessReason}
                onChange={(event) => setAccessReason(event.target.value)}
                className="min-h-16 w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
                maxLength={500}
                data-testid="admin-poi-create-reason"
              />
            </label>

            {/* 제출 버튼은 이 form 안에 남아야 onCreate가 발화한다 — 그래서 KTM `DialogFooter`
              (Content 직계) 대신 form 안 액션 행을 쓴다. KTM dedup-review dialog와 같은
              "닫기는 header, 액션은 본문 하단" 구성이다. */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                취소
              </Button>
              <Button
                type="submit"
                loading={createMutation.isPending}
                data-testid="admin-poi-create-submit"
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

function summaryColumns(
  select: (id: string) => void,
  active?: string,
): AdminTableColumn<AdminPoiSummary>[] {
  return [
    {
      key: 'feature',
      header: '장소 / 여행',
      sortable: true,
      sortKey: 'feature_label',
      cell: (poi) => (
        <button
          type="button"
          className="block w-full rounded-md px-2 py-2 text-left aria-pressed:bg-surface-soft aria-pressed:text-primary"
          aria-pressed={active === poi.attachment_id}
          onClick={() => select(poi.attachment_id)}
        >
          <strong>{poi.feature_label || poi.feature_id || '이름 없는 장소'}</strong>
          <span className="block text-xs text-muted">
            {poi.trip_title} · {poi.day_index}일차{' '}
            {poi.research?.category && ' · ' + poi.research.category}
          </span>
        </button>
      ),
    },
    { key: 'kind', header: '장소 구분', cell: (poi) => <KindLabel poi={poi} /> },
    {
      key: 'link',
      header: '지도 연결',
      cell: (poi) =>
        poi.feature_link_broken_at ? (
          <strong className="text-error-text">끊김</strong>
        ) : poi.research?.kind === 'external' ? (
          '미연결'
        ) : poi.research?.kind === 'map' ? (
          '정상'
        ) : (
          '직접 등록'
        ),
    },
    { key: 'research', header: 'AI 보강', cell: (poi) => <Status poi={poi} /> },
    {
      key: 'updated_at',
      header: '수정',
      sortable: true,
      cell: (poi) => new Date(poi.updated_at).toLocaleDateString('ko-KR'),
    },
  ];
}
export default function AdminPoisPage() {
  const [filters, setFilters] = useState<Filters>({});
  const [selected, setSelected] = useState('');
  const [full, setFull] = useState(false);
  const [questions, setQuestions] = useState(false);

  const [linkFilter, setLinkFilter] = useState('');
  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [page, setPage] = useState(1);
  const sort = useServerSort('pois', { key: 'updated_at', order: 'desc' }, () => setPage(1));
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  const hasBrokenLink = linkFilter === '' ? undefined : linkFilter === 'true';

  const poisQuery = useQuery({
    queryKey: queryKeys.admin.pois({
      ...filters,
      page,
      hasBrokenLink,
      q: submittedQuery,
      ...sort.params,
    }),
    queryFn: () =>
      adminApi(apiClient).listPois({
        page,
        limit: 50,
        ...filters,
        hasBrokenLink,
        q: submittedQuery || undefined,
        ...sort.params,
      }),
    placeholderData: keepPreviousData,
  });

  const data = poisQuery.data ?? null;

  if (questions && data?.can_manage_questions)
    return <QuestionManager close={() => setQuestions(false)} />;
  const current = data?.items.find((p) => p.attachment_id === selected);
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 50));

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQuery(queryInput.trim());
    setPage(1);
  };

  return (
    <AdminPage
      title="POI"
      description="여행 장소 · 지도 연결 · AI 보강"
      actions={
        <>
          {data?.can_manage_questions && (
            <Button variant="outline" onClick={() => setQuestions(true)}>
              분류별 질문 관리
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() => {
              setFull(!full);
              setSelected('');
            }}
          >
            {full ? '요약 보기' : '전체 열 보기'}
          </Button>
          <button
            type="button"
            onClick={() => setShowCreateDialog(true)}
            className="inline-flex items-center gap-2 rounded-sm bg-cta hover:bg-cta-hover px-3 py-2 text-sm text-on-primary"
            data-testid="admin-poi-create-open"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            POI 생성
          </button>
        </>
      }
    >
      {showCreateDialog && <AdminPoiCreateDialog onClose={() => setShowCreateDialog(false)} />}

      {/* 검색만 form 안이다(제출로 적용) — 연결 필터는 form 밖에 두어 select 위 Enter가
          검색을 제출하지 않게 한다. 전환 전 구조 그대로다. */}
      <FilterBar>
        <form
          onSubmit={onSearch}
          className="flex min-w-0 flex-1 flex-wrap items-end gap-x-3 gap-y-2"
        >
          <FilterField className="w-64" htmlFor="admin-pois-search" label="검색">
            <Input
              id="admin-pois-search"
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="장소명, 주소, 여행명, 소유자, ID"
              data-testid="admin-pois-search"
            />
          </FilterField>
          <FilterActions>
            <Button type="submit" variant="outline" data-testid="admin-pois-search-submit">
              조회
            </Button>
          </FilterActions>
        </form>
        <ResearchFilters
          value={filters}
          change={(v) => {
            setFilters(v);
            setPage(1);
          }}
        />
        <FilterField htmlFor="admin-pois-broken-filter" label="연결">
          <NativeSelect
            id="admin-pois-broken-filter"
            value={linkFilter}
            onChange={(e) => {
              setLinkFilter(e.target.value);
              setPage(1);
            }}
            data-testid="admin-pois-broken-filter"
          >
            {LINK_FILTERS.map((item) => (
              <NativeSelectOption key={item.value} value={item.value}>
                {item.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
        <span className="ml-auto text-xs text-muted">총 {data?.total ?? '—'}건</span>
      </FilterBar>

      <div
        className={
          current
            ? 'grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(19rem,31%)]'
            : 'min-w-0'
        }
      >
        {current && (
          <div className="xl:col-start-2 xl:row-start-1">
            <PoiResearchPanel poi={current} close={() => setSelected('')} />
          </div>
        )}
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <AdminTable
            columns={full ? columns : summaryColumns(setSelected, selected)}
            onRowClick={full ? undefined : (poi) => setSelected(poi.attachment_id)}
            serverSort={sort.serverSort}
            rows={data?.items ?? []}
            {...tableLoad(poisQuery, '장소 목록을 불러오지 못했습니다')}
            rowKey={(poi) => poi.attachment_id}
            rowTestId={(poi) => `admin-pois-row-${poi.attachment_id}`}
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
          <p className="mt-4 text-xs text-muted">
            신뢰도는 5점이 가장 높습니다. 낮은 점수도 여행자에게 표시합니다. 개인 장소는 자동
            보강에서 제외합니다.
          </p>
        </div>
      </div>
    </AdminPage>
  );
}

function AdminPoiCreateDialogView0Part0({
  viewModel,
}: {
  viewModel: AdminPoiCreateDialogView0Model;
}) {
  const {
    dayIndex,
    setDayIndex,
    sortOrder,
    setSortOrder,
    featureId,
    setFeatureId,
    poiName,
    setPoiName,
    lon,
    setLon,
    lat,
    setLat,
    addressLabel,
    setAddressLabel,
    markerColor,
    setMarkerColor,
    markerIcon,
    setMarkerIcon,
    arrivalAt,
    setArrivalAt,
    departureAt,
    setDepartureAt,
    budgetAmount,
    setBudgetAmount,
    actualAmount,
    setActualAmount,
    currency,
    setCurrency,
    userUrl,
    setUserUrl,
  } = viewModel;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">일차</span>
        <input
          type="number"
          min={1}
          value={dayIndex}
          onChange={(event) => setDayIndex(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-day"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">정렬 순서</span>
        <input
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          maxLength={80}
          data-testid="admin-poi-create-sort"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">feature_id</span>
        <input
          value={featureId}
          onChange={(event) => setFeatureId(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          maxLength={200}
          data-testid="admin-poi-create-feature-id"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">POI 이름</span>
        <input
          value={poiName}
          onChange={(event) => setPoiName(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-name"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">경도</span>
        <input
          inputMode="decimal"
          value={lon}
          onChange={(event) => setLon(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-lon"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">위도</span>
        <input
          inputMode="decimal"
          value={lat}
          onChange={(event) => setLat(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-lat"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        <span className="text-xs text-muted">주소</span>
        <input
          value={addressLabel}
          onChange={(event) => setAddressLabel(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-address"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">마커 색상</span>
        <input
          value={markerColor}
          onChange={(event) => setMarkerColor(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          placeholder="P-08"
          data-testid="admin-poi-create-marker-color"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">마커 아이콘</span>
        <input
          value={markerIcon}
          onChange={(event) => setMarkerIcon(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          maxLength={64}
          data-testid="admin-poi-create-marker-icon"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">도착</span>
        <input
          type="datetime-local"
          value={arrivalAt}
          onChange={(event) => setArrivalAt(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-arrival"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">출발</span>
        <input
          type="datetime-local"
          value={departureAt}
          onChange={(event) => setDepartureAt(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-departure"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">예산</span>
        <input
          inputMode="decimal"
          value={budgetAmount}
          onChange={(event) => setBudgetAmount(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-budget"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">실제 금액</span>
        <input
          inputMode="decimal"
          value={actualAmount}
          onChange={(event) => setActualAmount(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-actual"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">통화</span>
        <input
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2 uppercase"
          maxLength={3}
          data-testid="admin-poi-create-currency"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-muted">URL</span>
        <input
          value={userUrl}
          onChange={(event) => setUserUrl(event.target.value)}
          className="w-full min-w-0 rounded-sm border border-admin-control-line px-3 py-2"
          data-testid="admin-poi-create-url"
        />
      </label>
    </div>
  );
}
