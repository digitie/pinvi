'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { AlertCheckNotice } from '@/components/map/PlaceInfo';
import { SharedTripEditor } from '@/components/trips/SharedTripEditor';
import { TripComments } from '@/components/trips/TripComments';
import { TripDayHeader } from '@/components/trips/TripDayHeader';
import { TripExportButton } from '@/components/trips/TripExportButton';
import { TripMapView } from '@/components/trips/TripMapView';
import { tripDayDates } from '@/lib/weatherDay';
import { placeWeatherCards } from '@pinvi/domain';
import { TripPoiList } from '@/components/trips/TripPoiList';
import { ButtonLink } from '@/components/ui/Button';
import { sharedApiClient } from '@/lib/api';
import { sharedLoginHref } from '@/lib/loginReturnTo';
import { formatTripDateRange, holidayLabel, holidaysByDate } from '@/lib/tripDateLabels';
import { tripApi } from '@pinvi/api-client';
import { tripDaysToMapPoints } from '@pinvi/domain';
import type { TripSharedView } from '@pinvi/schemas';
import { CalendarDays, Loader2, MapPin } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

const VWORLD_API_KEY = process.env.NEXT_PUBLIC_VWORLD_API_KEY ?? '';

export interface SharedViewer {
  viewerId: string | null;
  draftOwnerId?: string;
  authRevision: number;
}

export interface SharedTripViewProps {
  tripId: string;
  token: string;
  viewer?: SharedViewer;
}

export function SharedTripView(props: SharedTripViewProps) {
  // token이나 여행이 바뀌면 이전 조회·내보내기 snapshot을 즉시 언마운트한다.
  // 비밀 token을 React key/URL에 복사하지 않는다.
  const [identity, setIdentity] = useState({
    tripId: props.tripId,
    token: props.token,
    revision: 0,
  });
  if (identity.tripId !== props.tripId || identity.token !== props.token) {
    setIdentity({ tripId: props.tripId, token: props.token, revision: identity.revision + 1 });
  }
  return <SharedTripContent key={identity.revision} {...props} />;
}

function SharedTripContent(...args: Parameters<typeof useSharedTripContentModel>) {
  const viewModel = useSharedTripContentModel(...args);
  if (viewModel.renderBranch === 'render0') return <SharedTripContentView0 />;
  if (viewModel.renderBranch === 'render1') return <SharedTripContentView1 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render2') return <SharedTripContentView2 viewModel={viewModel} />;
  return null;
}

function useSharedTripContentModel({ tripId, token, viewer }: SharedTripViewProps) {
  const [view, setView] = useState<TripSharedView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    tripApi(sharedApiClient)
      .getShared(tripId, token)
      .then((res) => {
        if (cancelled) return;
        setView(res);
        setSelectedDayIndex(res.days[0]?.day_index ?? null);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(publicErrorText(err, '공유 여행을 불러오지 못했습니다.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tripId, token]);

  const mapPoints = useMemo(() => (view ? tripDaysToMapPoints(view.days) : []), [view]);
  const weatherCardsByPoiId = useMemo(() => placeWeatherCards(view?.days ?? []), [view]);
  const dayDates = useMemo(() => tripDayDates(view?.days ?? []), [view]);
  const poiDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const point of mapPoints) map.set(point.poiId, point.dayIndex);
    return map;
  }, [mapPoints]);

  const selectedDay = view?.days.find((day) => day.day_index === selectedDayIndex) ?? null;
  const holidayMap = useMemo(() => holidaysByDate(view?.days ?? []), [view?.days]);

  const handleSelectPoi = (poiId: string | null) => {
    setSelectedPoiId(poiId);
    if (poiId == null) return;
    const dayIndex = poiDay.get(poiId);
    if (dayIndex != null) setSelectedDayIndex(dayIndex);
  };

  if (loading) {
    return { renderBranch: 'render0' as const };
  }

  if (error || !view) {
    // 오류는 dead end가 아니라 원인 + 다음 행동(홈/로그인) — 404 페이지와 같은 구조·언어.
    return { renderBranch: 'render1' as const, error, tripId, viewerId: viewer?.viewerId };
  }

  const { trip } = view;

  return {
    renderBranch: 'render2' as const,
    handleSelectPoi,
    holidayMap,
    mapPoints,
    weatherCardsByPoiId,
    dayDates,
    selectedDay,
    selectedDayIndex,
    selectedPoiId,
    setSelectedDayIndex,
    setView,
    token,
    trip,
    tripId,
    viewer,
    view,
  };
}
function SharedTripContentView0() {
  return (
    <div
      className="flex min-h-64 items-center justify-center rounded-sm bg-surface-soft text-sm text-muted"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
      여행을 불러오는 중…
    </div>
  );
}

type SharedTripContentView1Model = Extract<
  ReturnType<typeof useSharedTripContentModel>,
  { renderBranch: 'render1' }
>;
function SharedTripContentView1({ viewModel }: { viewModel: SharedTripContentView1Model }) {
  const { error, tripId, viewerId } = viewModel;
  return (
    <section
      className="max-w-md space-y-6 border-t-2 border-ink pt-6"
      aria-labelledby="shared-error-title"
      data-testid="shared-error"
    >
      <div className="space-y-2">
        <h1 id="shared-error-title" className="text-2xl font-bold tracking-tight text-ink">
          공유 링크를 열 수 없어요
        </h1>
        <p className="text-base text-body" role="alert">
          <ErrorText>{error ?? '공유 링크가 만료되었거나 유효하지 않습니다.'}</ErrorText> 링크를
          보낸 사람에게 새 링크를 요청하거나, 내 여행에서 직접 확인해 주세요.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <ButtonLink href="/" variant="primary">
          홈으로
        </ButtonLink>
        {viewerId === null && (
          <ButtonLink href={sharedLoginHref(tripId)} prefetch={false} variant="secondary">
            로그인
          </ButtonLink>
        )}
      </div>
    </section>
  );
}

type SharedTripContentView2Model = Extract<
  ReturnType<typeof useSharedTripContentModel>,
  { renderBranch: 'render2' }
>;
function SharedTripParticipation({ viewModel }: { viewModel: SharedTripContentView2Model }) {
  const { viewer, view, tripId, token, trip, setView } = viewModel;
  const viewerId = viewer?.viewerId;
  const owner = viewer?.draftOwnerId;
  return (
    <>
      {viewerId === null && (
        <p className="text-sm text-muted">
          댓글 작성·삭제와 여행 정보 편집에는 로그인이 필요합니다.
          {owner && (
            <a
              className="focus-ring ml-1 underline"
              href={sharedLoginHref(tripId)}
              target="_blank"
              rel="noopener noreferrer"
            >
              새 탭에서 로그인
            </a>
          )}
        </p>
      )}
      {owner && view.visibility === 'edit' && (
        <SharedTripEditor
          active={viewerId === owner}
          authRevision={viewer?.authRevision}
          tripId={tripId}
          token={token}
          trip={trip}
          onSaved={(updated) =>
            setView((current) => (current ? { ...current, trip: updated } : current))
          }
        />
      )}
      <TripComments
        tripId={tripId}
        ownerUserId={trip.owner_user_id}
        sharedToken={token}
        sharedViewerId={viewerId ?? null}
        authRevision={viewer?.authRevision}
      />
    </>
  );
}

function SharedTripContentView2({ viewModel }: { viewModel: SharedTripContentView2Model }) {
  const {
    handleSelectPoi,
    holidayMap,
    mapPoints,
    weatherCardsByPoiId,
    dayDates,
    selectedDay,
    selectedDayIndex,
    selectedPoiId,
    setSelectedDayIndex,
    trip,
    view,
  } = viewModel;
  return (
    <div className="space-y-5">
      <header className="space-y-2 border-b border-hairline pb-4">
        <p className="text-sm text-muted">
          공유된 여행 ·{' '}
          {view.visibility === 'edit'
            ? '편집 가능'
            : view.visibility === 'comment'
              ? '댓글 가능'
              : '읽기 전용'}
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-ink [overflow-wrap:anywhere] md:text-3xl">
          {trip.title}
        </h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span className="inline-flex items-center gap-1">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            {formatTripDateRange(trip.start_date, trip.end_date, holidayMap)}
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            {trip.region_hint ?? trip.primary_region_code ?? '지역 미정'}
          </span>
        </p>
        <TripExportButton view={view} />
      </header>

      {view.visibility !== 'view_only' && (
        <SharedTripParticipation key={viewModel.viewer?.draftOwnerId} viewModel={viewModel} />
      )}

      {view.days.length > 0 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="일자 선택">
          {view.days.map((day) => {
            const active = day.day_index === selectedDayIndex;
            const dayHolidayLabel = holidayLabel(day.holidays);
            return (
              <button
                key={day.day_index}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDayIndex(day.day_index)}
                className={
                  active
                    ? 'focus-ring min-h-12 rounded-sm bg-ink px-3 text-sm font-semibold text-on-primary'
                    : 'focus-ring min-h-12 rounded-sm border border-hairline bg-canvas px-3 text-sm font-semibold text-ink hover:bg-surface-soft'
                }
              >
                {day.title ?? `${day.day_index}일차`}
                {dayHolidayLabel && (
                  <span className="ml-2 text-xs opacity-85">{dayHolidayLabel}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {selectedDay && (
        <TripDayHeader day={selectedDay} className="mb-3 rounded-sm bg-surface-soft p-3" />
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        {/* 좁은 지도에서는 바탕지도 중단 안내가 오른쪽 아래 축척 막대를 덮지 않게 그 위로 올린다. */}
        <section
          className="min-h-[460px] max-sm:[--kt-basemap-bottom:5.25rem]"
          aria-label="여행 지도"
        >
          <TripMapView
            apiKey={VWORLD_API_KEY}
            points={mapPoints}
            weatherCardsByPoiId={weatherCardsByPoiId}
            dayDates={dayDates}
            selectedPoiId={selectedPoiId}
            onSelectPoi={handleSelectPoi}
            className="h-full"
          />
        </section>
        <aside aria-label="장소 목록">
          <AlertCheckNotice check={view.alert_check} />
          <TripPoiList
            pois={selectedDay?.pois ?? []}
            selectedPoiId={selectedPoiId}
            onSelectPoi={handleSelectPoi}
            dayDate={selectedDay?.effective_date ?? selectedDay?.date ?? null}
            weatherCards={selectedDay?.weather_cards}
            weatherByFeatureId={selectedDay?.weather_by_feature_id}
            showWeather
          />
        </aside>
      </div>
    </div>
  );
}
