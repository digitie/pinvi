'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { FormField } from '@/components/forms/FormField';
import { TripMapView } from '@/components/trips/TripMapView';
import { Button } from '@/components/ui/Button';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient } from '@/lib/api';
import { formatTripDateRange } from '@/lib/tripDateLabels';
import { useTripUserId } from '@/lib/useTripUserId';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { pendingProps } from '@kor-travel/ui/pending';
import { tripApi, type TripBucket } from '@pinvi/api-client';
import {
  MAX_TRIP_DAYS,
  MAX_TRIP_DAYS_MESSAGE,
  tripDaysToMapPoints,
  tripRangeDays,
  type TripMapPoint,
} from '@pinvi/domain';
import type { TripCreate, TripResponse, TripStatus } from '@pinvi/schemas';
import {
  CalendarDays,
  ChevronRight,
  Loader2,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  Save,
  Plus,
  X,
  Trash2,
} from 'lucide-react';
import { useMapBasemap } from '@kor-travel/ui/map-engine';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/* Hallmark · genre: modern-minimal · macrostructure: Workbench(app) · design-system: DESIGN.md
 * state: 로딩=skeleton 3행 · 오류=원인+회복(로드는 목록 자리 패널, 저장은 role=alert 배너) · 빈 상태=버킷별 문구
 * filter: role=group + aria-pressed + 44px(패널을 바꾸지 않는 필터) · 채운 primary CTA는 폼 submit 1개
 */

const VWORLD_API_KEY = process.env.NEXT_PUBLIC_VWORLD_API_KEY ?? '';

const STATUS_LABEL: Record<TripStatus, string> = {
  draft: '초안',
  planned: '예정',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

type TripListTab = Exclude<TripBucket, 'all'>;

const SCOPES = [
  { value: 'all', label: '전체' },
  { value: 'owned', label: '내가 만든 여행' },
  { value: 'joined', label: '동행 여행' },
] as const;
type TripScope = (typeof SCOPES)[number]['value'];

const BUCKETS: { value: TripListTab; label: string }[] = [
  { value: 'future', label: '예정' },
  { value: 'past', label: '과거' },
];

const TRIP_TITLE_COLLATOR = new Intl.Collator('ko-KR', {
  numeric: true,
  sensitivity: 'base',
});
const UNDATED_TRIP_SORT_DATE = '9999-12-31';

type TripDashboardMapPoint = TripMapPoint & {
  tripId: string;
  tripTitle: string;
  tripRegion: string;
  tripDateRange: string;
  tripStatus: TripStatus;
};

function formatDateRange(trip: Pick<TripResponse, 'start_date' | 'end_date'>): string {
  return formatTripDateRange(trip.start_date, trip.end_date);
}

function tripRegion(trip: Pick<TripResponse, 'region_hint' | 'primary_region_code'>): string {
  return trip.region_hint ?? trip.primary_region_code ?? '지역 미정';
}

function isPastTrip(trip: TripResponse): boolean {
  if (!trip.end_date) {
    return false;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(`${trip.end_date}T00:00:00`) < today;
}

function tripSortDate(trip: Pick<TripResponse, 'start_date' | 'end_date'>): string {
  return trip.start_date ?? trip.end_date ?? UNDATED_TRIP_SORT_DATE;
}

function compareTripsBySchedule(a: TripResponse, b: TripResponse): number {
  const dateCompare = tripSortDate(a).localeCompare(tripSortDate(b));
  if (dateCompare !== 0) {
    return dateCompare;
  }
  const titleCompare = TRIP_TITLE_COLLATOR.compare(a.title, b.title);
  if (titleCompare !== 0) {
    return titleCompare;
  }
  return a.trip_id.localeCompare(b.trip_id);
}

function visibleTrips(trips: TripResponse[], bucket: TripListTab): TripResponse[] {
  return trips
    .filter((trip) => (bucket === 'past' ? isPastTrip(trip) : !isPastTrip(trip)))
    .sort(bucket === 'past' ? (a, b) => compareTripsBySchedule(b, a) : compareTripsBySchedule);
}

function validateDateRange(startDate: string, endDate: string): string | null {
  if (!startDate && !endDate) {
    return null;
  }
  if (!startDate || !endDate) {
    return '시작일과 종료일을 함께 입력하거나 둘 다 비워두세요.';
  }
  if (endDate < startDate) {
    return '종료일은 시작일 이후여야 합니다.';
  }
  if (tripRangeDays(startDate, endDate) > MAX_TRIP_DAYS) {
    return MAX_TRIP_DAYS_MESSAGE;
  }
  return null;
}

export function TripDashboard(...args: Parameters<typeof useTripDashboardModel>) {
  const viewModel = useTripDashboardModel(...args);
  if (viewModel.renderBranch === 'render0') return <TripDashboardView0 viewModel={viewModel} />;
  return null;
}

function useTripPages() {
  const [scope, setScope] = useState<TripScope>('all');
  const listRequestIdRef = useRef(0);
  const [trips, setTrips] = useState<TripResponse[]>([]);
  const [mapPointsByTripId, setMapPointsByTripId] = useState<
    Record<string, TripDashboardMapPoint[]>
  >({});
  const [phase, setPhase] = useState<'initial' | 'more' | 'ready'>('initial');
  const [cursor, setCursor] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [pendingMaps, setPendingMaps] = useState(0);

  // 같은 목록의 여러 페이지가 지도 응답을 기다릴 수 있다. 범위를 바꾸면 이전 응답은 버린다.
  const loadTripMapPoints = useCallback(async (items: TripResponse[], requestId: number) => {
    if (!items.length) return;
    setPendingMaps((count) => count + 1);
    try {
      const api = tripApi(apiClient);
      const results = await Promise.allSettled(
        items.map(async (trip) => {
          const view = await api.get(trip.trip_id);
          const points: TripDashboardMapPoint[] = tripDaysToMapPoints(view.days).map((point) => ({
            ...point,
            tripId: trip.trip_id,
            tripTitle: trip.title,
            tripRegion: tripRegion(trip),
            tripDateRange: formatDateRange(trip),
            tripStatus: trip.status,
          }));
          return [trip.trip_id, points] as const;
        }),
      );

      if (listRequestIdRef.current !== requestId) {
        return;
      }

      const next: Record<string, TripDashboardMapPoint[]> = {};
      let failed = 0;
      for (const result of results) {
        if (result.status === 'fulfilled') {
          next[result.value[0]] = result.value[1];
        } else {
          failed += 1;
        }
      }

      setMapPointsByTripId((current) => ({ ...current, ...next }));
      if (failed > 0) setMapError('일부 여행 장소를 지도에 표시하지 못했습니다.');
    } finally {
      if (requestId === listRequestIdRef.current) setPendingMaps((count) => count - 1);
    }
  }, []);

  const loadTrips = useCallback(
    async (after?: string) => {
      const requestId = after ? listRequestIdRef.current : ++listRequestIdRef.current;
      setPhase(after ? 'more' : 'initial');
      setMoreError(null);
      if (!after) {
        setListError(null);
        setCursor(null);
        setPendingMaps(0);
        setMapError(null);
        setMapPointsByTripId({});
      }
      try {
        const page = await tripApi(apiClient).listPage({
          bucket: 'all',
          limit: 50,
          scope,
          cursor: after,
        });
        if (requestId !== listRequestIdRef.current) return;
        setCursor(page.has_more && page.cursor !== after ? page.cursor : null);
        setTrips((current) => {
          if (!after) return page.items;
          const merged = new Map(current.map((item) => [item.trip_id, item]));
          for (const item of page.items) merged.set(item.trip_id, item);
          return [...merged.values()];
        });
        void loadTripMapPoints(page.items, requestId);
      } catch (err) {
        if (requestId !== listRequestIdRef.current) return;
        if (after) {
          setMoreError(publicErrorText(err, '다음 여행을 불러오지 못했습니다.'));
        } else {
          setTrips([]);
          setListError(publicErrorText(err, '여행 목록을 불러오지 못했습니다.'));
        }
      } finally {
        if (requestId === listRequestIdRef.current) setPhase('ready');
      }
    },
    [loadTripMapPoints, scope],
  );

  function changeScope(next: TripScope) {
    if (next === scope) return;
    ++listRequestIdRef.current;
    setPhase('initial');
    setTrips([]);
    setScope(next);
  }

  useEffect(() => {
    void (async () => {
      await loadTrips();
    })();
  }, [loadTrips]);

  return {
    scope,
    changeScope,
    trips,
    setTrips,
    listError,
    loadTrips,
    loading: phase === 'initial',
    moreError,
    cursor,
    loadingMore: phase === 'more',
    mapError,
    mapLoading: pendingMaps > 0,
    mapPointsByTripId,
  };
}

function useTripDashboardModel() {
  const mobileWebLayout = useMobileWebLayout();
  const userId = useTripUserId();
  const pages = useTripPages();
  const { trips, setTrips, mapPointsByTripId, scope, changeScope } = pages;
  const [bucket, setBucket] = useState<TripListTab>('future');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [regionHint, setRegionHint] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [titleError, setTitleError] = useState<string | undefined>(undefined);
  const [dateError, setDateError] = useState<string | undefined>(undefined);
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  // 빈 상태 CTA → 폼이 실제로 보이게 된 다음 렌더에 스크롤·포커스(같은 핸들러에서는 아직 hidden).
  // boolean을 껐다 켜는 대신 클릭마다 증가하는 토큰을 써서, effect가 자신을 리셋하는 setState 없이도
  // 같은 값이 연달아 와도(예: 폼이 이미 열려 있을 때 다시 클릭) 매번 재트리거되게 한다.
  const [revealCreateFormToken, setRevealCreateFormToken] = useState(0);
  const titleRef = useRef<HTMLInputElement>(null);
  const createFormRef = useRef<HTMLElement>(null);

  const filteredTrips = useMemo(() => visibleTrips(trips, bucket), [bucket, trips]);
  const filteredMapPoints = useMemo(
    () => filteredTrips.flatMap((trip) => mapPointsByTripId[trip.trip_id] ?? []),
    [filteredTrips, mapPointsByTripId],
  );
  const upcomingCount = useMemo(() => trips.filter((trip) => !isPastTrip(trip)).length, [trips]);
  const pastCount = useMemo(() => trips.filter((trip) => isPastTrip(trip)).length, [trips]);
  const selectedMapPoint = useMemo(
    () => filteredMapPoints.find((point) => point.poiId === selectedPoiId) ?? null,
    [filteredMapPoints, selectedPoiId],
  );

  // 필터된 지도 장소 목록이 바뀌어 현재 선택이 더 이상 그 안에 없으면 선택을 해제한다.
  // (React 공식 "Adjusting state when a prop changes" 패턴 — effect가 아니라 렌더 중 조정)
  const [prevFilteredMapPoints, setPrevFilteredMapPoints] = useState(filteredMapPoints);
  if (filteredMapPoints !== prevFilteredMapPoints) {
    setPrevFilteredMapPoints(filteredMapPoints);
    if (selectedPoiId && !filteredMapPoints.some((point) => point.poiId === selectedPoiId)) {
      setSelectedPoiId(null);
    }
  }

  useEffect(() => {
    if (revealCreateFormToken === 0) return;
    // 폼은 state 반영 후 렌더에서야 display:none을 벗는다 — 그 시점에 스크롤·포커스한다.
    createFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    titleRef.current?.focus();
  }, [revealCreateFormToken]);

  const onCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const nextDateError = validateDateRange(startDate, endDate);
    if (!trimmedTitle) {
      setTitleError('여행 제목을 입력하세요.');
      titleRef.current?.focus();
      return;
    }
    if (nextDateError) {
      setTitleError(undefined);
      setDateError(nextDateError);
      return;
    }
    setTitleError(undefined);
    setDateError(undefined);
    setCreating(true);
    setFormError(null);
    setMessage(null);
    const body: TripCreate = {
      title: trimmedTitle,
      description: null,
      region_hint: regionHint.trim() || null,
      start_date: startDate || null,
      end_date: endDate || null,
      visibility: 'private',
      companions: [],
    };
    try {
      const created = await tripApi(apiClient).create(body);
      if (scope === 'joined') changeScope('owned');
      else setTrips((current) => [created, ...current]);
      setBucket(isPastTrip(created) ? 'past' : 'future');
      setMobileToolsOpen(false);
      setTitle('');
      setRegionHint('');
      setStartDate('');
      setEndDate('');
      setMessage('초안 여행을 저장했습니다.');
    } catch (err) {
      setFormError(publicErrorText(err, '여행을 저장하지 못했습니다.'));
    } finally {
      setCreating(false);
    }
  };
  return {
    renderBranch: 'render0' as const,
    userId,
    ...pages,
    bucket,
    createFormRef,
    creating,
    dateError,
    endDate,
    filteredMapPoints,
    filteredTrips,
    formError,
    message,
    mobileToolsOpen,
    mobileWebLayout,
    onCreate,
    pastCount,
    regionHint,
    selectedMapPoint,
    selectedPoiId,
    setBucket,
    setDateError,
    setEndDate,
    setMobileToolsOpen,
    setRegionHint,
    setRevealCreateFormToken,
    setSelectedPoiId,
    setStartDate,
    setTitle,
    startDate,
    title,
    titleError,
    titleRef,
    upcomingCount,
  };
}

type TripDashboardView0Model = Extract<
  ReturnType<typeof useTripDashboardModel>,
  { renderBranch: 'render0' }
>;
const headerActionClass =
  'focus-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface-soft aria-expanded:bg-surface-strong';

function TripDashboardView0({ viewModel }: { viewModel: TripDashboardView0Model }) {
  const {
    formError,
    loadTrips,
    loading,
    message,
    mobileToolsOpen,
    mobileWebLayout,
    pastCount,
    setMobileToolsOpen,
    upcomingCount,
  } = viewModel;
  const toolsLabel = mobileToolsOpen ? '새 여행 닫기' : '새 여행 만들기';
  return (
    <div className="min-w-0 space-y-3">
      <header className="flex flex-wrap items-center gap-x-1 min-[380px]:gap-x-2">
        <h1 className="shrink-0 text-xl min-[380px]:text-2xl font-bold tracking-tight text-ink">
          여행
        </h1>
        <p
          data-testid="trip-totals"
          className="whitespace-nowrap text-xs tracking-tight tabular-nums text-muted min-[380px]:text-sm"
        >
          {viewModel.cursor && <span className="sr-only">불러온 여행 기준 </span>}예정{' '}
          {upcomingCount} · 과거 {pastCount} · 초안{' '}
          {viewModel.trips.filter((t) => t.status === 'draft').length}
          {viewModel.cursor && '⁺'}
        </p>
        <div className="ml-auto flex shrink-0">
          <Link
            href="/trips/trash"
            aria-label="휴지통"
            title="휴지통"
            className={headerActionClass}
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => void loadTrips()}
            aria-label="새로고침"
            title="새로고침"
            className={headerActionClass}
            {...pendingProps(loading)}
          >
            <RefreshCw className={loading ? 'size-5 animate-spin' : 'size-5'} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setMobileToolsOpen((open) => !open)}
            aria-controls="trip-dashboard-create"
            aria-expanded={mobileToolsOpen}
            aria-label={toolsLabel}
            title={toolsLabel}
            className={
              headerActionClass +
              ' min-[430px]:w-auto min-[430px]:gap-1 min-[430px]:px-2 text-sm font-semibold ' +
              (mobileWebLayout ? '' : 'lg:hidden')
            }
          >
            {mobileToolsOpen ? (
              <X className="size-4" aria-hidden />
            ) : (
              <Plus className="size-5" aria-hidden />
            )}
            <span className="hidden min-[430px]:inline">
              {mobileToolsOpen ? '닫기' : '새 여행'}
            </span>
          </button>
        </div>
      </header>
      {message && (
        <p role="status" className="rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text">
          {message}
        </p>
      )}
      {formError && (
        // 저장(쓰기) 실패 전용 배너 — 목록 로드 실패는 아래 목록 자리 패널이 담당한다(중복 금지).
        <p
          role="alert"
          className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
          data-testid="trips-error"
        >
          <ErrorText>{formError}</ErrorText>
        </p>
      )}
      <div
        className={mobileWebLayout ? 'grid gap-4' : 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]'}
      >
        <TripDashboardSection0_0 viewModel={viewModel} />

        <aside className="min-w-0 space-y-3" aria-label="여행 관리">
          <TripDashboardSection0_1 viewModel={viewModel} />

          <TripDashboardSection0_2 viewModel={viewModel} />
        </aside>
      </div>
    </div>
  );
}

function TripDashboardSection0_0({ viewModel }: { viewModel: TripDashboardView0Model }) {
  const {
    filteredMapPoints,
    filteredTrips,
    mapError,
    mapLoading,
    mobileWebLayout,
    selectedMapPoint,
    selectedPoiId,
    setSelectedPoiId,
  } = viewModel;
  const basemap = useMapBasemap();
  return (
    <section
      className={
        mobileWebLayout
          ? 'hidden'
          : 'relative hidden min-h-[calc(100svh-14rem)] lg:block lg:min-h-[560px]'
      }
      aria-label="전체 여행 지도"
    >
      <TripMapView
        apiKey={VWORLD_API_KEY}
        onBasemapStatus={basemap.onBasemapStatus}
        points={filteredMapPoints}
        selectedPoiId={selectedPoiId}
        onSelectPoi={setSelectedPoiId}
        className="h-[calc(100svh-14rem)] min-h-[520px] lg:h-[calc(100svh-14rem)]"
      />

      {/* 바탕지도 중단 안내는 글자 줄 아래에 둔다. 왼쪽 아래는 고른 장소의 카드 자리다. */}
      <div className="pointer-events-none absolute left-3 right-16 top-3 z-10">
        <div className="flex flex-wrap gap-2">
          <span className="rounded-sm bg-canvas px-3 py-2 text-xs font-semibold text-ink shadow-card">
            {filteredTrips.length}개 여행
          </span>
          <span className="rounded-sm bg-canvas px-3 py-2 text-xs font-semibold text-ink shadow-card">
            {mapLoading ? '장소 불러오는 중' : `${filteredMapPoints.length}개 장소`}
          </span>
        </div>
        {basemap.notice && (
          <div className="map-basemap-notice pointer-events-auto mt-2 max-w-[26rem]">
            {basemap.notice}
          </div>
        )}
      </div>

      {(mapError || selectedMapPoint) && (
        <div className="pointer-events-auto absolute bottom-3 left-3 right-3 max-w-md rounded-sm border border-hairline bg-canvas-veil p-3 shadow-card">
          {mapError && <p className="text-xs text-error-text">{mapError}</p>}
          {selectedMapPoint && (
            <div className={mapError ? 'mt-2 border-t border-hairline pt-2' : ''}>
              <p className="text-sm font-semibold text-ink">{selectedMapPoint.title}</p>
              <p className="mt-1 text-xs text-muted">
                {selectedMapPoint.tripTitle} · {selectedMapPoint.tripRegion} ·{' '}
                {selectedMapPoint.tripDateRange}
              </p>
              <Link
                href={`/trips/${selectedMapPoint.tripId}`}
                className="mt-2 inline-flex min-h-11 items-center rounded-sm bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover"
              >
                여행 열기
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function TripDashboardSection0_1({ viewModel }: { viewModel: TripDashboardView0Model }) {
  const {
    createFormRef,
    creating,
    dateError,
    endDate,
    mobileToolsOpen,
    mobileWebLayout,
    onCreate,
    regionHint,
    setDateError,
    setEndDate,
    setRegionHint,
    setStartDate,
    setTitle,
    startDate,
    title,
    titleError,
    titleRef,
  } = viewModel;
  return (
    <section
      ref={createFormRef}
      id="trip-dashboard-create"
      className={`${
        mobileToolsOpen ? 'block' : 'hidden'
      } rounded-sm border border-hairline bg-canvas p-4 ${mobileWebLayout ? '' : 'lg:block'}`}
    >
      <form noValidate onSubmit={onCreate} className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <Save className="h-4 w-4 text-primary" aria-hidden="true" />새 여행 만들기
        </div>
        <FormField
          ref={titleRef}
          id="trip-create-title"
          label="제목"
          required
          aria-required="true"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="min-h-11 focus:border-primary"
          maxLength={200}
          placeholder="부산 2박 3일"
          error={titleError}
          data-testid="trip-create-title"
        />
        <FormField
          id="trip-create-region"
          label="지역 (선택)"
          value={regionHint}
          onChange={(event) => setRegionHint(event.target.value)}
          className="min-h-11 focus:border-primary"
          maxLength={120}
          placeholder="부산"
          data-testid="trip-create-region"
        />
        <div className="grid gap-2 min-[380px]:grid-cols-2 [&_input]:min-w-0 [&_input]:px-1.5">
          <FormField
            id="trip-create-start"
            label="시작일"
            type="date"
            value={startDate}
            onChange={(event) => {
              setStartDate(event.target.value);
              setDateError(undefined);
            }}
            className="min-h-11 focus:border-primary"
            data-testid="trip-create-start"
          />
          <FormField
            id="trip-create-end"
            label="종료일"
            type="date"
            value={endDate}
            onChange={(event) => {
              setEndDate(event.target.value);
              setDateError(undefined);
            }}
            error={dateError}
            className="min-h-11 focus:border-primary"
            data-testid="trip-create-end"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-sm bg-cta px-4 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
          {...pendingProps(creating)}
          data-testid="trip-create-submit"
        >
          {creating ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          초안 저장
        </button>
      </form>
    </section>
  );
}

const filterButtonClass =
  'focus-ring group min-h-11 min-w-11 grow rounded-sm text-muted hover:text-ink aria-pressed:text-ink';
const filterLabelClass =
  'flex min-h-9 items-center justify-center whitespace-nowrap rounded-sm px-0.5 min-[380px]:px-1 group-aria-pressed:bg-canvas group-aria-pressed:shadow-card';

function TripDashboardSection0_2({ viewModel }: { viewModel: TripDashboardView0Model }) {
  const { bucket, filteredTrips, listError, loadTrips, loading, setBucket } = viewModel;
  return (
    <section className="space-y-2">
      {/* 두 필터는 독립적으로 선택한다. 표시 영역만 줄이고 터치 높이는 44px로 유지한다. */}
      <div className="flex flex-wrap gap-2 text-xs font-semibold min-[380px]:text-sm">
        <div
          className="flex grow rounded-md bg-surface-strong px-1"
          role="group"
          aria-label="여행 소유 구분"
        >
          {SCOPES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              aria-pressed={viewModel.scope === value}
              disabled={viewModel.creating}
              onClick={() => viewModel.changeScope(value)}
              className={filterButtonClass}
            >
              <span className={filterLabelClass}>
                {value === 'owned' ? (
                  <>
                    내가 만든<span className="hidden min-[380px]:inline">&nbsp;여행</span>
                  </>
                ) : (
                  label
                )}
              </span>
            </button>
          ))}
        </div>
        <div
          className="flex grow rounded-md bg-surface-strong px-1"
          role="group"
          aria-label="여행 필터"
        >
          {BUCKETS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setBucket(item.value)}
              className={filterButtonClass}
              aria-pressed={bucket === item.value}
            >
              <span className={filterLabelClass}>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        // 형태가 정해진 목록은 spinner 대신 skeleton(DESIGN.md 상태 UI).
        <div className="space-y-2" aria-busy="true" aria-live="polite">
          <span className="sr-only">여행 목록을 불러오는 중…</span>
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="animate-pulse rounded-sm border border-hairline bg-canvas p-4"
            >
              <div className="h-4 w-2/5 rounded-sm bg-surface-strong" />
              <div className="mt-3 h-3 w-3/5 rounded-sm bg-surface-soft" />
            </div>
          ))}
        </div>
      ) : listError ? (
        // 오류일 때 "없습니다"를 함께 띄우지 않는다 — 원인 + 회복 행동으로 목록 자리를 대체.
        // role=alert — 목록이 비어 상단 배너가 없을 때도 스크린리더에 전달돼야 한다.
        <div
          role="alert"
          className="rounded-sm border border-hairline bg-canvas p-4"
          data-testid="trip-list-error"
        >
          <p className="text-sm font-semibold text-ink">여행 목록을 불러오지 못했습니다.</p>
          <p className="mt-1 text-sm text-muted">
            {listError === '여행 목록을 불러오지 못했습니다.'
              ? '네트워크나 서버 상태를 확인한 뒤 다시 시도해 주세요.'
              : listError}
          </p>
          <button
            type="button"
            onClick={() => {
              void loadTrips();
            }}
            className={buttonClassName({ variant: 'secondary', className: 'mt-3' })}
          >
            다시 시도
          </button>
        </div>
      ) : filteredTrips.length === 0 ? (
        <TripDashboardSection0_2Part0 viewModel={viewModel} />
      ) : (
        <TripDashboardSection0_2Part1 viewModel={viewModel} />
      )}
      {!loading && viewModel.cursor && (
        <>
          {viewModel.moreError && (
            <p role="alert" className="text-sm text-error-text">
              <ErrorText>{viewModel.moreError}</ErrorText>
            </p>
          )}
          <Button
            variant="secondary"
            fullWidth
            loading={viewModel.loadingMore}
            onClick={() => void loadTrips(viewModel.cursor ?? undefined)}
          >
            여행 더 보기
          </Button>
        </>
      )}
    </section>
  );
}

function TripDashboardSection0_2Part0({ viewModel }: { viewModel: TripDashboardView0Model }) {
  const { bucket, setMobileToolsOpen, setRevealCreateFormToken } = viewModel;
  if (viewModel.cursor) {
    return (
      <p className="text-sm text-muted">지금까지 불러온 여행 중 이 조건에 맞는 여행이 없습니다.</p>
    );
  }
  if (viewModel.scope === 'joined') {
    return (
      <p className="rounded-sm border border-hairline bg-canvas p-6 text-sm text-muted">
        {bucket === 'past'
          ? '지난 동행 여행이 없습니다.'
          : '예정된 동행 여행이 없습니다. 초대를 수락하면 여기에 표시됩니다.'}
      </p>
    );
  }
  return (
    <div className="rounded-sm border border-hairline bg-canvas p-6">
      <p className="text-sm font-semibold text-ink">
        {bucket === 'past' ? '지난 여행이 없습니다.' : '아직 여행이 없습니다.'}
      </p>
      <p className="mt-1 text-sm text-muted">
        {bucket === 'past'
          ? '종료된 여행이 생기면 여기에 모입니다.'
          : '제목만 있으면 시작할 수 있어요. 지도에서 장소를 담고 일자별로 정리해 보세요.'}
      </p>
      {bucket !== 'past' ? (
        <button
          type="button"
          onClick={() => {
            setMobileToolsOpen(true);
            setRevealCreateFormToken((token) => token + 1);
          }}
          aria-controls="trip-dashboard-create"
          className={buttonClassName({ variant: 'secondary', className: 'mt-4' })}
        >
          여행 추가하기
        </button>
      ) : null}
    </div>
  );
}

function TripDashboardSection0_2Part1({ viewModel }: { viewModel: TripDashboardView0Model }) {
  const { filteredTrips, mapPointsByTripId, selectedMapPoint } = viewModel;
  return (
    <div className="space-y-2" data-testid="trip-list">
      {filteredTrips.map((trip) => {
        const joined =
          viewModel.scope === 'joined' ||
          (viewModel.scope === 'all' &&
            viewModel.userId != null &&
            trip.owner_user_id !== viewModel.userId);
        const tripPointCount = mapPointsByTripId[trip.trip_id]?.length ?? 0;
        const selected = selectedMapPoint?.tripId === trip.trip_id;
        return (
          <Link
            key={trip.trip_id}
            href={`/trips/${trip.trip_id}`}
            className={`focus-ring flex items-center gap-2 rounded-md border bg-canvas px-3 py-2.5 transition-[border-color,background-color] ${
              selected
                ? 'border-primary shadow-card'
                : 'border-hairline hover:border-primary hover:bg-surface-soft'
            }`}
          >
            <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <h2 className="truncate text-base font-bold text-ink">{trip.title}</h2>
                {joined && (
                  <span className="shrink-0 rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs font-semibold text-primary">
                    동행
                  </span>
                )}
              </div>
              <p className="col-start-1 row-start-2 flex min-w-0 items-center gap-1 text-xs text-muted">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{tripRegion(trip)}</span>
              </p>
              <span className="col-start-2 row-start-1 justify-self-end rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs font-semibold text-muted">
                {STATUS_LABEL[trip.status]}
              </span>
              <p className="col-span-2 flex items-center gap-1 text-xs text-body">
                <CalendarDays className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                {formatDateRange(trip)}
              </p>
              <p className="col-start-2 row-start-2 flex items-center gap-1 text-xs text-muted">
                <MapIcon className="size-3.5" aria-hidden="true" />
                지도 장소 {tripPointCount}개
              </p>
              {trip.description && (
                <p className="col-span-2 line-clamp-2 text-sm text-muted [overflow-wrap:anywhere]">
                  {trip.description}
                </p>
              )}
            </div>
            <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="sr-only">{joined ? '여행 열기' : '열기/업데이트'}</span>
          </Link>
        );
      })}
    </div>
  );
}
