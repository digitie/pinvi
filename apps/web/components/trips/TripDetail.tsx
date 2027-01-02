'use client';

import { notifyPlaceAiChanged } from '@pinvi/hooks';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useSheetSwipe } from '@kor-travel/ui/sheet-swipe';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';
import { leaveUnsaved } from '@/components/ui/useDiscardGuard';
import { MapSearchBox } from '@/components/map/MapSearchBox';
import { MobilitySearch } from '@/components/map/MobilitySearch';
import { DayAlertCheck } from '@/components/map/PlaceInfo';
import { ConflictDialog, type ConflictField } from '@/components/trips/ConflictDialog';
import { PlaceInfoPanel } from '@/components/trips/PlaceInfoPanel';
import { TripActions } from '@/components/trips/TripActions';
import { TripAttachments, TripAttachmentsDisclosure } from '@/components/trips/TripAttachments';
import { TripComments } from '@/components/trips/TripComments';
import { TripCompanions } from '@/components/trips/TripCompanions';
import { TripDayControls } from '@/components/trips/TripDayControls';
import { TripDayCar, useTripCar } from '@/components/trips/TripDayCar';
import { TripDayDateLabel } from '@/components/trips/TripDayHeader';
import { PoiDragLayer } from '@/components/trips/PoiDragLayer';
import { TripDayOptimizeDialog } from '@/components/trips/TripDayOptimizeDialog';
import { TripEditDialog } from '@/components/trips/TripEditDialog';
import { TripExportButton } from '@/components/trips/TripExportButton';
import { TripManualPoiDialog, ManualPlaceFields } from '@/components/trips/TripManualPoiDialog';
import {
  emptyManualFields,
  type ManualFields,
  type ManualPlaceInput,
  manualPoiCreate,
} from '@/lib/manualPoiCreate';
import { TripMapView } from '@/components/trips/TripMapView';
import { TripPanelHandle } from '@/components/trips/TripPanelHandle';
import { TripPoiList } from '@/components/trips/TripPoiList';
import { TripSharing } from '@/components/trips/TripSharing';
import { TripTelegramTargets } from '@/components/trips/TripTelegramTargets';
import { InfoPopoverButton } from '@/components/trips/TripInfoPopovers';
import { SkyProvider } from '@/components/sky/SkyContext';
import { WeatherDetailAvailableContext } from '@/lib/usePoiWeatherDetail';
import { LoadFailure } from '@/components/app/LoadFailure';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { apiClient, redirectToLogin } from '@/lib/api';
import { hasPatchFields, pickConflictPatch, resolveConflictKeys } from '@/lib/conflictResolution';
import { createSequencedReload } from '@/lib/latestReload';
import { pendingProps } from '@kor-travel/ui/pending';
import { retryRead } from '@/lib/retryRead';
import { pickSearchBias, tripSearchBias } from '@/lib/searchBias';
import {
  buildPoiConflictFields,
  buildTripConflictFields,
  type PoiConflictFieldKey,
  type TripConflictFieldKey,
} from '@/lib/tripConflictFields';
import { formatTripDate, holidaysByDate, tripWeekday } from '@/lib/tripDateLabels';
import { tripDayHeadingText, tripDayMonthDay } from '@/lib/tripDayHeading';
import { type PendingCreatedPoi, withCreatedPois } from '@/lib/tripViewCreatedPoi';
import { useMediaQuery } from '@kor-travel/ui/use-media-query';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { useStationTrail } from '@/lib/useStationTrail';
import { useTripPanelCollapsed } from '@/lib/useTripPanelCollapsed';
import { usePoiDrag, type PoiDrag, type PoiDragSource } from '@/lib/usePoiDrag';
import { ListShownContext } from '@/lib/listShown';
import { TripListLink } from '@/components/trips/TripListLink';
import { useStaleReload } from '@/lib/useStaleReload';
import { tripDayDates } from '@/lib/weatherDay';
import { type PoiLift, usePoiTouchDrag } from '@/lib/usePoiTouchDrag';
import {
  MAX_TRIP_DAYS,
  MAX_TRIP_DAYS_MESSAGE,
  canEditTrip,
  carFuelUrl,
  dayRegion,
  primaryCar,
  placeWeatherCards,
} from '@pinvi/domain';
import {
  ApiError,
  authApi,
  TripRealtimeClient,
  isVersionConflictError,
  poiApi,
  refreshCookieSession,
  tripApi,
  tripRealtimeInvalidationKeys,
  type TripRealtimeCloseInfo,
  type TripRealtimeEvent,
  type TripRealtimeStatus,
} from '@pinvi/api-client';
import {
  appendRank,
  extractCoord,
  isNoopPoiMove,
  paletteHex,
  paletteLabelColor,
  plannedFeatureIds as plannedIds,
  poiPositionAfterMove,
  poiStepMoveTarget,
  tripPoiToMapPoint,
  type PoiDayOrder,
  type PoiMoveTarget,
} from '@pinvi/domain';
import type {
  AuthUser,
  FeatureSummary,
  PlaceSearchResult,
  PoiResponse,
  PoiUpdate,
  RouteSummary,
  TripDayUpdate,
  TripStatus,
  TripUpdate,
  TripView,
  TripViewDay,
  TripViewPoi,
} from '@pinvi/schemas';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Layers,
  Loader2,
  MessageSquare,
  List,
  Map as MapIcon,
  Paperclip,
  Plus,
  Share2,
  Users,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

/** 장소 옮기기 결과 — 옮김 / 요청 없음(제자리·장소 없음) / 요청 실패. */
type PoiMoveOutcome = 'moved' | 'noop' | 'failed';

const STATUS_LABEL: Record<TripStatus, string> = {
  draft: '초안',
  planned: '예정',
  in_progress: '진행 중',
  completed: '완료',
  archived: '보관',
};

const VWORLD_API_KEY = process.env.NEXT_PUBLIC_VWORLD_API_KEY ?? '';
const PINVI_API_URL = process.env.NEXT_PUBLIC_PINVI_API_URL ?? 'http://localhost:12801';
const REALTIME_STATUS_LABEL: Record<TripRealtimeStatus, string> = {
  idle: '오프라인',
  connecting: '연결 중',
  open: '연결됨',
  closed: '오프라인',
  error: '오류',
  'refreshing-auth': '인증 갱신 중',
  reconnecting: '재연결 대기',
  'permission-denied': '권한 없음',
  'connection-limited': '연결 제한',
  'rate-limited': '속도 제한',
};

/** 여행 ⓘ 위 상태 점 — 열지 않아도 연결 이상을 알 수 있게(초록 연결 / 주황 대기 / 빨강 끊김). */
const REALTIME_STATUS_DOT: Record<TripRealtimeStatus, string> = {
  idle: 'bg-hairline',
  connecting: 'bg-warning-text',
  open: 'bg-success-text',
  closed: 'bg-error-text',
  error: 'bg-error-text',
  'refreshing-auth': 'bg-warning-text',
  reconnecting: 'bg-warning-text',
  'permission-denied': 'bg-error-text',
  'connection-limited': 'bg-warning-text',
  'rate-limited': 'bg-warning-text',
};

/** `12.23 (수)` — 좁은 머리글용 짧은 날짜. */
function shortTripDate(value: string | null): string {
  if (!value) return '미정';
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const weekday = tripWeekday(value);
  return `${match[1]}.${match[2]}${weekday ? ` (${weekday.label})` : ''}`;
}

function shortTripDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '날짜 미정';
  return `${shortTripDate(start)} – ${shortTripDate(end)}`;
}

interface PresenceEntry {
  userId: string;
  viewingDay: number | null;
  isOnline: boolean;
}

type ConflictState =
  | {
      target: 'trip';
      version: number;
      patch: TripUpdate;
      fields: ConflictField[];
    }
  | {
      target: 'poi';
      poiId: string;
      title: string;
      version: number;
      patch: PoiUpdate;
      fields: ConflictField[];
    };

type TripDetailPanelTab = 'plan' | 'files' | 'share' | 'people' | 'comments';

interface MutationOptions {
  /** 변경과 재조회 결과를 구분해야 할 때만 지정한다. */
  refresh?: () => Promise<TripView | null>;
  onConflict?: (latest: TripView | null) => void;
  /** 주면 전역 배너 대신 이 콜백으로 오류를 넘긴다(다이얼로그 소유 오류). */
  captureError?: (message: string) => void;
}

/**
 * 일자 설정 저장 결과 — 실패 원인을 다이얼로그가 자기 안에서 표시할 수 있게 돌려준다.
 *
 * `latestVersion`은 409에서만 채워진다: 다이얼로그가 그 값으로 스냅샷을 갱신해야 "최신을 불러왔다"는
 * 안내대로 **다시 저장하면 내 값으로 덮어쓰는** 경로가 열린다. 갱신하지 않으면 같은 다이얼로그에서
 * 재시도가 영원히 409고, 유일한 탈출(취소→재오픈)이 사용자의 입력을 버린다(T-315 6차 리뷰 P1).
 */
function observePanelOverflow(element: HTMLDivElement, onChange: (overflowing: boolean) => void) {
  const measure = () => onChange(element.scrollHeight > element.clientHeight + 1);
  const resize = new ResizeObserver(measure);
  const observeChildren = () => {
    resize.disconnect();
    resize.observe(element);
    for (const child of element.children) resize.observe(child);
  };
  observeChildren();
  const mutations = new MutationObserver(observeChildren);
  mutations.observe(element, { childList: true, subtree: true });
  return () => {
    resize.disconnect();
    mutations.disconnect();
  };
}

export type DayUpdateResult =
  { ok: true } | { ok: false; message: string; field?: 'date'; latestVersion?: number };

function tripDurationDays(startDate: string | null, endDate: string | null): number | null {
  if (!startDate || !endDate) return null;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.floor((end - start) / 86_400_000) + 1;
}

function addDays(dateValue: string, offsetDays: number): string {
  const next = new Date(`${dateValue}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + offsetDays);
  return next.toISOString().slice(0, 10);
}

function validDateValue(value: string | null): boolean {
  if (!value) return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function nextAvailableDayIndex(view: TripView): number {
  const used = new Set(view.days.map((day) => day.day_index));
  const maxExisting = view.days.reduce((max, day) => Math.max(max, day.day_index), 0);
  const limit = tripDurationDays(view.trip.start_date, view.trip.end_date);
  const maxCandidate = limit ?? maxExisting + 1;
  for (let dayIndex = 1; dayIndex <= maxCandidate; dayIndex += 1) {
    if (!used.has(dayIndex)) return dayIndex;
  }
  // 기간 밖에 남은 일자(기간을 줄인 뒤)가 있으면 그 번호를 건너뛴다.
  let next = maxCandidate + 1;
  while (used.has(next)) next += 1;
  return next;
}

function plannedDateForDay(view: TripView, dayIndex: number): string | null {
  if (!view.trip.start_date) return null;
  return addDays(view.trip.start_date, dayIndex - 1);
}

function dayUsingDate(view: TripView, date: string, excludeDayIndex: number): number | null {
  return (
    view.days.find(
      (day) => day.day_index !== excludeDayIndex && (day.effective_date ?? day.date) === date,
    )?.day_index ?? null
  );
}

function addDayValidation(view: TripView, nextDayIndex: number): string | null {
  const { start_date: startDate, end_date: endDate } = view.trip;

  if (!Number.isInteger(nextDayIndex) || nextDayIndex < 1) {
    return '추가할 일자 순서를 확인해주세요.';
  }
  if (!validDateValue(startDate) || !validDateValue(endDate)) {
    return '여행 기간을 먼저 확인해주세요.';
  }
  if (
    startDate &&
    endDate &&
    Date.parse(`${endDate}T00:00:00Z`) < Date.parse(`${startDate}T00:00:00Z`)
  ) {
    return '종료일이 시작일보다 빠릅니다. 여행 기간을 먼저 수정해주세요.';
  }

  // 종료일을 넘는 일자는 서버가 상한(7일) 안에서 종료일을 함께 늘린다(2026-12-12 소유자 결정).
  // 상한은 종료일을 늘려야 할 때만 본다 — 상한 전에 만든 긴 여행도 기간 안 빈 일자는 채운다.
  const currentDayCount = tripDurationDays(startDate, endDate) ?? 0;
  if (nextDayIndex > Math.max(currentDayCount, MAX_TRIP_DAYS)) {
    return MAX_TRIP_DAYS_MESSAGE;
  }

  const nextDate = plannedDateForDay(view, nextDayIndex);
  if (view.days.some((day) => day.day_index === nextDayIndex)) {
    return '이미 같은 일자가 있습니다.';
  }
  if (nextDate) {
    const duplicateDayIndex = dayUsingDate(view, nextDate, nextDayIndex);
    if (duplicateDayIndex != null) {
      return `${duplicateDayIndex}일차에서 이미 쓰는 날짜입니다.`;
    }
  }

  return null;
}

function dayDateUpdateValidation(
  view: TripView,
  dayIndex: number,
  nextDate: string | null,
): string | null {
  const { start_date: startDate, end_date: endDate } = view.trip;
  if (nextDate && !validDateValue(nextDate)) {
    return '일자 날짜를 확인해주세요.';
  }
  const effectiveDate = nextDate ?? plannedDateForDay(view, dayIndex);
  if (!effectiveDate) return null;
  if (startDate && effectiveDate < startDate) {
    return '여행 기간 밖의 날짜입니다. 기간을 먼저 늘려주세요.';
  }
  if (endDate && effectiveDate > endDate) {
    return '여행 기간 밖의 날짜입니다. 기간을 먼저 늘려주세요.';
  }
  const duplicateDayIndex = dayUsingDate(view, effectiveDate, dayIndex);
  if (duplicateDayIndex != null) {
    return `이미 ${duplicateDayIndex}일차에서 쓰는 날짜입니다.`;
  }
  return null;
}

function isKoreaCoord(coord: { lon: number; lat: number }): boolean {
  return coord.lon >= 124 && coord.lon <= 132 && coord.lat >= 33 && coord.lat <= 43;
}

function realtimeStatusDetail(
  status: TripRealtimeStatus,
  closeInfo: TripRealtimeCloseInfo | null,
): string | null {
  if (status === 'refreshing-auth') return '세션을 갱신한 뒤 다시 연결합니다.';
  if (status === 'reconnecting' && closeInfo?.category === 'connection-limited') {
    return '동시 연결 한도에 도달해 잠시 후 자동으로 다시 시도합니다.';
  }
  if (status === 'reconnecting' && closeInfo?.category === 'rate-limited') {
    return '메시지 전송량이 많아 잠시 후 자동으로 다시 시도합니다.';
  }
  if (status === 'reconnecting') return '잠시 후 자동으로 다시 시도합니다.';
  if (status === 'permission-denied') return '여행 접근 권한이 변경되었습니다.';
  if (status === 'connection-limited') return '동시 연결 한도에 도달해 대기 중입니다.';
  if (status === 'rate-limited') return '메시지 전송량이 많아 대기 중입니다.';
  if (status === 'error') return '연결 상태를 확인하고 있습니다.';
  if (closeInfo?.category === 'bad-message')
    return '마지막 연결이 heartbeat 제한으로 종료되었습니다.';
  return null;
}

function findPoi(view: TripView | null, poiId: string | null): TripViewPoi | null {
  return view?.days.flatMap((day) => day.pois).find((poi) => poi.poi_id === poiId) ?? null;
}

function removalTarget(view: TripView | null, poiId: string) {
  for (const day of view?.days ?? []) {
    const index = day.pois.findIndex((poi) => poi.poi_id === poiId);
    const poi = day.pois[index];
    if (poi) {
      return {
        poiId,
        dayIndex: day.day_index,
        stop: index + 1,
        version: poi.version,
        name: poi.title?.trim() || '제목 없는 장소',
      };
    }
  }
  return null;
}

export interface TripDetailProps {
  tripId: string;
}

export function TripDetail({ tripId }: TripDetailProps) {
  // 이전 여행에서 늦게 끝난 삭제·재조회가 새 여행의 선택과 확인창을 바꾸지 않게 한다.
  return <TripDetailForTrip key={tripId} tripId={tripId} />;
}

function TripDetailForTrip(props: TripDetailProps) {
  const viewModel = useTripDetailModel(props);
  if (viewModel.renderBranch === 'render0') return <TripDetailView0 />;
  if (viewModel.renderBranch === 'render1') return <TripDetailView1 viewModel={viewModel} />;
  if (viewModel.renderBranch === 'render2') {
    // ADR-086 — 열어서 보는 날씨 상세는 서버가 켜졌다고 알려 줄 때만 부른다(꺼진 배포는 요청 0건).
    return (
      <WeatherDetailAvailableContext.Provider
        value={viewModel.view?.weather_detail_available === true}
      >
        <TripDetailView2 viewModel={viewModel} />
      </WeatherDetailAvailableContext.Provider>
    );
  }
  return null;
}

function tripDayAvailability(view: TripView | null, visibleDayIndexes: Set<number>) {
  const nextDayIndex = view ? nextAvailableDayIndex(view) : 1;
  const nextDayDate = view ? plannedDateForDay(view, nextDayIndex) : null;
  const addDayDisabledReason = view ? addDayValidation(view, nextDayIndex) : null;
  const canAddDay = addDayDisabledReason == null;
  const addDayLabel = `${nextDayIndex}일차 추가`;
  const addDayTitle = addDayDisabledReason ?? addDayLabel;
  const visibleLayerCount =
    view?.days.filter((day) => visibleDayIndexes.size === 0 || visibleDayIndexes.has(day.day_index))
      .length ?? 0;
  return {
    nextDayIndex,
    nextDayDate,
    addDayDisabledReason,
    canAddDay,
    addDayLabel,
    addDayTitle,
    visibleLayerCount,
  };
}

function realtimeBackoffNotice(
  realtimeStatus: TripRealtimeStatus,
  realtimeCloseInfo: TripRealtimeCloseInfo | null,
) {
  const showRealtimeBackoffNotice =
    realtimeStatus === 'connection-limited' ||
    realtimeStatus === 'rate-limited' ||
    (realtimeStatus === 'reconnecting' &&
      (realtimeCloseInfo?.category === 'connection-limited' ||
        realtimeCloseInfo?.category === 'rate-limited'));
  return showRealtimeBackoffNotice;
}

function selectedTripItems(
  view: TripView | null,
  selectedDayIndex: number | null,
  selectedPoiId: string | null,
) {
  const selectedDay = view?.days.find((day) => day.day_index === selectedDayIndex) ?? null;
  const selectedPoi =
    selectedDay?.pois.find((poi) => poi.poi_id === selectedPoiId) ??
    view?.days.flatMap((day) => day.pois).find((poi) => poi.poi_id === selectedPoiId) ??
    null;
  return { selectedDay, selectedPoi };
}

function useDayVisibility(dayIndexes: number[]) {
  const [visibleDayIndexes, setVisibleDayIndexes] = useState<Set<number>>(() => new Set());
  const dayIndexesKey = dayIndexes.join('|');

  // 일자 구성이 바뀌면(추가/삭제/reload) visibleDayIndexes를 조정한다. 이전 값에 기대는 조정이라
  // 순수 파생값(useMemo)으로는 못 옮기지만, "prop/id가 바뀔 때 리셋"과 같은 모양이라 렌더 중
  // 조정 패턴을 쓴다 — effect 안 동기 setState(react-hooks/set-state-in-effect)를 피한다.
  const [prevDayIndexesKey, setPrevDayIndexesKey] = useState(dayIndexesKey);
  if (dayIndexesKey !== prevDayIndexesKey) {
    setPrevDayIndexesKey(dayIndexesKey);
    setVisibleDayIndexes((current) => {
      if (dayIndexes.length === 0) return current.size === 0 ? current : new Set();

      const retained = dayIndexes.filter((dayIndex) => current.has(dayIndex));
      const nextIndexes = current.size === 0 || retained.length === 0 ? dayIndexes : retained;
      if (
        nextIndexes.length === current.size &&
        nextIndexes.every((dayIndex) => current.has(dayIndex))
      ) {
        return current;
      }
      return new Set(nextIndexes);
    });
  }

  return { visibleDayIndexes, setVisibleDayIndexes };
}

function usePanelScrollAccess(mobileWebLayout: boolean) {
  // callback ref(state) — 오류 화면에서 본 화면으로 바뀌어 스크롤 영역이 새로 생겨도 관찰을 다시 건다.
  const [panelScrollElement, setPanelScrollElement] = useState<HTMLDivElement | null>(null);
  const [panelScrollOverflowing, setPanelScrollOverflowing] = useState(false);
  // 초점을 가진 채 내용이 줄어도 tabindex를 떼지 않는다(떼면 초점이 body로 떨어진다).
  const [panelScrollFocused, setPanelScrollFocused] = useState(false);
  const panelScrollFocusable = !mobileWebLayout && (panelScrollOverflowing || panelScrollFocused);
  // 데스크톱 패널 스크롤 영역이 실제로 넘치는지 — 넘칠 때만 Tab 순서에 넣는다(#704 후속).
  // 내용(탭 전환·장소 추가)과 창 크기 모두 바뀌므로 상자와 직계 자식 크기, 하위 노드 변화를 본다.
  useEffect(() => {
    // 모바일이면 panelScrollFocusable이 false라 남은 측정값은 쓰이지 않는다. 측정은 observer 콜백에서만
    // 한다(observe 직후 첫 콜백이 온다) — effect 안 동기 setState를 피한다.
    const element = panelScrollElement;
    if (mobileWebLayout || !element || typeof ResizeObserver === 'undefined') return;
    return observePanelOverflow(element, setPanelScrollOverflowing);
  }, [mobileWebLayout, panelScrollElement]);
  return { panelScrollFocusable, setPanelScrollElement, setPanelScrollFocused };
}

/**
 * 모바일 상세 패널 = 아래 시트. 왼쪽 서랍(화면 86% 폭·전체 높이)이 지도를 거의 다 덮었다(소유자 2026-11-16
 * "지도 아닌 영역이 지도보다 크다"). 구글·네이버·카카오 지도처럼 접힌 상태(44svh)에서도 위쪽 지도와 핀이
 * 보이고, 펼치면 위 작업 헤더(top-2 + h-14) 아래까지 덮는다.
 */
function mobileSheetClassName(open: boolean, expanded: boolean): string {
  const visibility = open ? 'flex' : 'hidden';
  const height = expanded ? 'top-18' : 'h-[44svh]';
  // overflow로 자르면 Chromium이 반 높이 시트 위의 지도에 흰 띠를 남긴다. contain은 둥근 모서리까지 함께 자른다.
  return `${visibility} absolute inset-x-0 bottom-0 z-30 ${height} min-h-0 flex-col contain-paint mx-auto max-w-[640px] rounded-t-lg bg-canvas shadow-overlay`;
}

/**
 * 데스크톱 자리 규칙. 왼쪽 끝에 폭 440px의 일정, 그 오른쪽에 지도가 있다. 지도는 늘 전체 너비이고 일정이 그 위를 덮는다.
 *
 * - `--trip-panel-end`: 일정의 오른쪽 끝. 접으면 0이다.
 * - 검색창과 장소 상세는 그 오른쪽 32px(손잡이 자리)에서 시작한다. 상세는 검색 줄 아래의 폭 390px 카드라, 열고 닫아도
 *   검색창과 칩은 움직이지 않는다.
 * - 1024~1199px에서 일정이 열려 있으면 상세가 일정 자리를 대신 쓴다(`globals.css`의 `data-trip-panel` 규칙).
 * - 상세가 붙었는지는 상세 틀의 `data-docked`로 안다. 여행 장소, 다른 장소, 교통 상세가 같은 자리를 쓴다.
 * - `--trip-map-inset`: 왼쪽에서 가려진 폭. 지도 맞춤과 출처 표시가 이 값만큼 비켜 선다.
 * - `--map-status-shift`: 볼 수만 있는 여행에는 검색창이 없어 칩이 왼쪽 끝에서 시작한다. 그때 칩 아래 안내가 상세 카드를
 *   덮지 않게 옮기는 폭이다.
 */
function desktopMapAreaClassName(collapsed: boolean, canSearch: boolean): string {
  const place = collapsed
    ? '[--trip-panel-end:0px] has-data-[docked=true]:[--trip-map-inset:434px]'
    : '[--trip-panel-end:440px] min-[1200px]:has-data-[docked=true]:[--trip-map-inset:874px]';
  const inset =
    '[--map-detail-left:calc(var(--trip-panel-end)+32px)] [--trip-map-inset:calc(var(--trip-panel-end)+32px)]';
  const shift = canSearch
    ? ''
    : collapsed
      ? 'has-data-[docked=true]:[--map-status-shift:346px]'
      : 'min-[1200px]:has-data-[docked=true]:[--map-status-shift:402px]';
  // 접힌 패널을 자르되 스크롤 상자가 되지는 않게 `clip`을 쓴다.
  return `relative flex min-h-0 flex-1 flex-col overflow-clip ${place} ${inset} ${shift}`;
}

/** 데스크톱 일정 — 접으면 왼쪽으로 사라지고 초점과 낭독 순서에서도 빠진다(`inert`는 호출부). */
function desktopPanelClassName(collapsed: boolean): string {
  return `absolute inset-y-0 left-0 z-30 flex w-[440px] flex-col overflow-hidden border-r border-hairline bg-canvas transition-[translate,visibility] duration-normal ease-pinvi ${
    collapsed ? 'invisible -translate-x-full' : ''
  }`;
}

/**
 * 창을 휴대전화 폭으로 줄이면 나란히 있던 일정과 여행 장소 상세가 겹친다. 그 순간 한쪽을 `leaveOne`으로 닫는다. 편집 중이면
 * 일정을, 아니면 보던 상세를 남긴다. 지도 장소와 교통의 상세는 일정이 열려 있으면 지도가 닫는다.
 */
function useSinglePanelWhenNarrowed(mobile: boolean, detailOpen: boolean, leaveOne: () => void) {
  const [wasMobile, setWasMobile] = useState(mobile);
  if (wasMobile === mobile) return;
  setWasMobile(mobile);
  if (mobile && detailOpen) leaveOne();
}

function useTripAccess(view: TripView | null, tripId: string, realtimeStatus: TripRealtimeStatus) {
  // 권한과 프로필은 같은 웹 세션을 한 번만 조회한다.
  const [user, setUser] = useState<AuthUser | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void retryRead(() => authApi(apiClient).me(), signal)
      .then((me) => !signal.aborted && setUser(me))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const userId = user?.user_id ?? null;
  const hasAccess = view?.trip.trip_id === tripId && realtimeStatus !== 'permission-denied';
  const isOwner = hasAccess && userId != null && view.trip.owner_user_id === userId;
  const membership =
    hasAccess && userId && !isOwner
      ? view.companions.find((member) => member.user_id === userId && member.joined_at != null)
      : undefined;
  const canEdit = hasAccess && (isOwner || !!membership) && canEditTrip(view, userId);

  return { user, isOwner, membership, canEdit };
}

function tripPanels(requestedPanel: TripDetailPanelTab, isOwner: boolean, companionCount: number) {
  const activePanel = requestedPanel === 'share' && !isOwner ? 'plan' : requestedPanel;
  const panelTabs: Array<{
    id: TripDetailPanelTab;
    label: string;
    count?: number;
    icon: typeof Layers;
  }> = [
    // 일정 수는 목록이 이미 보이고, 동행 0명은 알릴 것이 없다 — 숫자는 의미 있을 때만(2026-12-12).
    { id: 'plan', label: '일정', icon: Layers },
    { id: 'files', label: '파일', icon: Paperclip },
    ...(isOwner ? [{ id: 'share' as const, label: '공유', icon: Share2 }] : []),
    {
      id: 'people',
      label: '동행',
      count: companionCount > 0 ? companionCount : undefined,
      icon: Users,
    },
    { id: 'comments', label: '댓글', icon: MessageSquare },
  ];
  return { panelTabs, activePanel };
}

function removedVisits(
  view: TripView | null,
  busy: boolean,
  selected: string | null,
  recent: string | null,
) {
  return {
    selected: !busy && view && selected && !findPoi(view, selected),
    recent: recent && !findPoi(view, recent),
  };
}

function useVisitRemoval({
  tripId,
  view,
  busy,
  canEdit,
  editingPoiId,
  leaveEditor,
  setBusy,
  reloadQuietly,
  runMutation,
  onDeleted,
  returnFocus,
}: {
  tripId: string;
  view: TripView | null;
  busy: boolean;
  canEdit: boolean;
  editingPoiId: string | null;
  leaveEditor: (next: () => void) => void;
  setBusy: (busy: boolean) => void;
  reloadQuietly: () => Promise<TripView | null>;
  runMutation: (fn: () => Promise<unknown>, options: MutationOptions) => Promise<boolean>;
  onDeleted: (target: NonNullable<ReturnType<typeof removalTarget>>, refreshed: boolean) => void;
  returnFocus: () => HTMLElement | null;
}) {
  const [poiDeleteConfirm, setPoiDeleteConfirm] = useState<ReturnType<typeof removalTarget>>(null);
  const [poiDeleteNeedsReload, setPoiDeleteNeedsReload] = useState(false);
  const [poiDeleteError, setPoiDeleteError] = useState<string | null>(null);
  const poiDeleteReturnRef = useRef<HTMLElement | null>(null);
  const handleDelete = (poiId: string) => {
    if (!canEdit || busy || poiDeleteConfirm) return;
    const target = removalTarget(view, poiId);
    if (!target) return;
    const open = () => {
      poiDeleteReturnRef.current = null;
      setPoiDeleteError(null);
      setPoiDeleteNeedsReload(false);
      setPoiDeleteConfirm(target);
    };
    if (editingPoiId === poiId) leaveEditor(open);
    else open();
  };

  // 다른 방문이 앞에 추가되면 이 장소의 버전이 그대로여도 확인한 순번이 달라진다.
  const currentTarget = poiDeleteConfirm && removalTarget(view, poiDeleteConfirm.poiId);
  const deleteAllowed =
    canEdit &&
    poiDeleteConfirm &&
    currentTarget &&
    currentTarget.dayIndex === poiDeleteConfirm.dayIndex &&
    currentTarget.stop === poiDeleteConfirm.stop &&
    currentTarget.name === poiDeleteConfirm.name &&
    currentTarget.version === poiDeleteConfirm.version;
  const invalidated = poiDeleteConfirm && !busy && !deleteAllowed;
  if (invalidated) setPoiDeleteConfirm(null);
  const removalNotice = invalidated
    ? canEdit
      ? '장소 정보가 바뀌었습니다. 일정을 다시 확인해 주세요.'
      : '일정을 수정할 권한이 없습니다.'
    : null;

  const confirmDeletePoi = async () => {
    const target = poiDeleteConfirm;
    if (!target || busy || !deleteAllowed) return;

    // 삭제 오류와 조회 오류가 겹친 뒤의 첫 재시도는 조회만 한다.
    if (poiDeleteNeedsReload) {
      setBusy(true);
      try {
        const latest = await reloadQuietly();
        if (latest) {
          setPoiDeleteNeedsReload(false);
          setPoiDeleteConfirm(removalTarget(latest, target.poiId));
          setPoiDeleteError('최신 일정을 불러왔습니다. 삭제할 방문을 다시 확인해 주세요.');
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    setPoiDeleteError(null);
    let refreshed = false;
    const ok = await runMutation(
      () => poiApi(apiClient).delete(tripId, target.poiId, target.version),
      {
        refresh: async () => {
          const latest = await reloadQuietly();
          refreshed = latest != null;
          return latest;
        },
        onConflict: (latest) => {
          if (latest) setPoiDeleteConfirm(removalTarget(latest, target.poiId));
          setPoiDeleteError('다른 사용자가 장소를 변경했습니다. 삭제할 방문을 다시 확인해 주세요.');
        },
        captureError: setPoiDeleteError,
      },
    );
    if (!ok) {
      setPoiDeleteNeedsReload(!refreshed);
      return;
    }

    onDeleted(target, refreshed);
    poiDeleteReturnRef.current = returnFocus();
    setPoiDeleteConfirm(null);
  };

  return {
    removalNotice,
    poiDeleteConfirm,
    setPoiDeleteConfirm,
    poiDeleteNeedsReload,
    poiDeleteError,
    poiDeleteReturnRef,
    handleDelete,
    confirmDeletePoi,
  };
}

function useTripLoader(tripId: string) {
  const [loaded, setLoaded] = useState<{ view: TripView; seq: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deletedPoiReloadFailed, setDeletedPoiReloadFailed] = useState(false);
  const [requiredVisitSeq, setRequiredVisitSeq] = useState(0);
  const [failedSeq, setFailedSeq] = useState(0);
  // 저장 직후 `reload()`가 그보다 먼저 출발한 실시간 재조회에 합류하면 낡은 view로 끝난다(#699 — 내보내기
  // 미리보기가 방금 저장한 메모를 빠뜨렸다). 진행 중이면 끝난 뒤 한 번 더 읽는다. 여행마다 새 loader라 다른
  // 여행의 진행 중 조회에도 합류하지 않는다.
  // 조회마다 출발 순번을 매긴다(#733) — 새 POI가 어느 조회보다 늦게 만들어졌는지 가린다.
  const reloader = useMemo(
    () =>
      createSequencedReload(async (seq, quiet): Promise<TripView | null> => {
        try {
          const res = await tripApi(apiClient).get(tripId);
          setLoaded({ view: res, seq });
          setDeletedPoiReloadFailed(false);
          setError(null);
          return res;
        } catch (err) {
          // 뒤에서 다시 받다 끊긴 것이면 보던 화면을 둔다. 볼 권한이 사라졌으면 알린다.
          const denied = err instanceof ApiError && [401, 403, 404, 410].includes(err.status);
          if (quiet && !denied) {
            setFailedSeq(seq);
            return null;
          }
          setError(publicErrorText(err, '여행을 불러오지 못했습니다.'));
          return null;
        }
      }),
    [tripId],
  );
  // 첨부 변경은 부모 방문의 version도 올린다. 변경 전 시작한 조회나 앞선 첨부의
  // 늦은 응답으로 삭제·이동을 다시 허용하지 않는다. 실패하면 조회만 재시도한다.
  const refreshVisit = () => {
    setRequiredVisitSeq(reloader.startedFetches() + 1);
    void reloader.reloadQuietly();
  };
  const visitPending = (loaded?.seq ?? 0) < requiredVisitSeq;
  return {
    loaded,
    setLoaded,
    error,
    deletedPoiReloadFailed,
    setDeletedPoiReloadFailed,
    reloader,
    refreshVisit,
    visitPending,
    visitReloadFailed: visitPending && failedSeq >= requiredVisitSeq,
  };
}

function useTripMutation(
  reload: () => Promise<TripView | null>,
  setMutationError: (message: string | null) => void,
) {
  const [addNotice, setAddNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const runMutation = useCallback(
    async (fn: () => Promise<unknown>, options: MutationOptions = {}): Promise<boolean> => {
      const refresh = options.refresh ?? reload;
      setMutationError(null);
      setAddNotice(null);
      setBusy(true);
      try {
        await fn();
        await refresh();
        return true;
      } catch (err) {
        if (isVersionConflictError(err) && options.onConflict) {
          const latest = await refresh();
          options.onConflict(latest);
          return false;
        }
        const message = publicErrorText(err, '변경에 실패했습니다.');
        // captureError를 준 호출부(다이얼로그)는 오류를 **자기 모달 안에서** 보여준다 —
        // 전역 배너는 scrim 뒤라 보이지도, aria-modal 안에서 읽히지도 않는다(T-315 4·5차 리뷰).
        if (options.captureError) options.captureError(message);
        else setMutationError(message);
        await refresh();
        return false;
      } finally {
        setBusy(false);
      }
    },
    [reload, setMutationError],
  );

  return { addNotice, setAddNotice, busy, setBusy, runMutation };
}

function useTripDetailModel({ tripId }: TripDetailProps) {
  const {
    loaded,
    setLoaded,
    error,
    deletedPoiReloadFailed,
    setDeletedPoiReloadFailed,
    reloader,
    refreshVisit,
    visitPending,
    visitReloadFailed,
  } = useTripLoader(tripId);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const { addNotice, setAddNotice, busy, setBusy, runMutation } = useTripMutation(
    reloader.reload,
    setMutationError,
  );
  const mobileWebLayout = useMobileWebLayout();
  // 서버 조회 결과와 그 조회의 출발 순번. 화면의 `view`는 그 결과에, 이 조회가 출발한 뒤 POST로 만들어진
  // POI를 끼운 값이다(#733) — 이 조회보다 늦게 출발한 조회가 끝나면 서버 결과만 쓴다.

  const [pendingCreatedPois, setPendingCreatedPois] = useState<PendingCreatedPoi[]>([]);
  const view = useMemo(
    () =>
      loaded == null
        ? null
        : withCreatedPois(
            loaded.view,
            pendingCreatedPois.filter((pending) => pending.seq >= loaded.seq).map((p) => p.poi),
          ),
    [loaded, pendingCreatedPois],
  );
  const [loading, setLoading] = useState(true);

  const [realtimeStatus, setRealtimeStatus] = useState<TripRealtimeStatus>('idle');
  const [realtimeCloseInfo, setRealtimeCloseInfo] = useState<TripRealtimeCloseInfo | null>(null);
  const [presence, setPresence] = useState<Map<string, PresenceEntry>>(() => new Map());
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);
  const [previewPoiId, setPreviewPoiId] = useState<string | null>(null);
  // 지도의 미리보기 팝업에서 연 상세. 닫으면 그 팝업으로 돌아간다.
  const [detailFromPreview, setDetailFromPreview] = useState(false);
  // 상세를 닫았다고 지도에 알린다. 상세를 열며 옮긴 지도가 함께 돌아간다.
  const closePoiOnMap = useRef<(toMap: boolean) => void>(() => {});
  const showFuelOnMap = useRef<() => void>(() => {});
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  // 같은 날짜나 장소를 다시 눌러도 지도를 그 범위로 되돌린다.
  const [dayFocusRequest, setDayFocusRequest] = useState(0);
  const [poiFocusRequest, setPoiFocusRequest] = useState(0);
  const trail = useStationTrail(selectedPoiId);
  const stationTrail = {
    ...trail,
    back: () => {
      trail.back();
      // 여행 장소로 돌아오면 지도도 그 자리로 돌아온다.
      if (trail.stations.length === 1) setPoiFocusRequest((value) => value + 1);
    },
  };

  // 웹 첨부 목록은 컴포넌트가 보관한다. 해당 일자와 여행의 목록만 새로 받는다.
  const [attachmentKeys, setAttachmentKeys] = useState<Record<string, string>>({});
  // ADR-055 F2: POI가 있는 일자 삭제는 확인 다이얼로그를 거친다(409 DAY_HAS_POIS → force 재요청).
  const [dayDeleteConfirm, setDayDeleteConfirm] = useState<{
    dayIndex: number;
    poiCount: number;
    /** 확인 창을 연 때의 version. 그 뒤 들어온 동행의 수정은 409로 드러난다. */
    version: number;
  } | null>(null);
  const [requestedPanel, setActivePanel] = useState<TripDetailPanelTab>('plan');
  const { panelScrollFocusable, setPanelScrollElement, setPanelScrollFocused } =
    usePanelScrollAccess(mobileWebLayout);
  // 첫 화면은 지도가 아니라 일정 목록이다(2026-12-12 소유자 요청) — 시트를 연 채, 헤더 아래까지 펼쳐 시작한다.
  // 줄이기(⌄)를 누르면 화면 절반 남짓으로 내려가 지도가 위에 보인다.
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true);
  // 사용자가 직접 연 일정 패널만 뒤로 가기로 접는다. 처음부터 열린 패널에서는 바로 이전 화면으로 간다.
  const [mobilePanelByUser, setMobilePanelByUser] = useState(false);
  // 목록에서 연 상세 — 뒤로 가기와 닫기가 모두 이 자리로 돌아온다.
  const [listOrigin, setListOrigin] = useState<{ dayIndex: number | null; scroll: number } | null>(
    null,
  );
  // 목록을 닫을 때의 스크롤 자리 — 다시 열면 그 자리다.
  const [listScroll, setListScroll] = useState(0);
  // 방금 본 장소. 목록에서 테두리로, 지도에서 고른 핀으로 보인다.
  const [recentPoiId, setRecentPoiId] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{
    poiId: string | null;
    scroll: number | null;
    focus?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!reveal) return;
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      const scroller = document.querySelector('[data-testid="trip-detail-panel-scroll"]');
      if (scroller && reveal.scroll != null) scroller.scrollTop = reveal.scroll;
      if (!reveal.poiId) return;
      const row = document.querySelector(
        `#trip-panel-plan [data-poi-row="${CSS.escape(reveal.poiId)}"]`,
      );
      row?.scrollIntoView({ block: reveal.scroll == null ? 'center' : 'nearest' });
      // 닫힌 상세가 초점을 연 곳으로 돌린 다음에 옮긴다.
      if (reveal.focus)
        timer = window.setTimeout(() => {
          // 늦게 온 추가 응답이 쓰고 있는 칸의 초점을 빼앗지 않게 한다.
          if (document.activeElement?.matches('input, textarea, select')) return;
          row?.querySelector<HTMLElement>('[data-poi-press]')?.focus({ preventScroll: true });
        });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [reveal]);
  /** 보이는 목록을 가리기 전에 부른다. 이미 가려진 목록은 그대로 둔다. */
  const keepListScroll = () => {
    if (!mobilePanelOpen) return;
    const scroller = document.querySelector('[data-testid="trip-detail-panel-scroll"]');
    setListScroll(scroller?.scrollTop ?? 0);
  };
  useBackDismiss({
    // 목록에서 연 상세가 위에 있는 동안에도 목록의 단계는 아래에 남겨 둔다.
    open:
      mobileWebLayout &&
      mobilePanelByUser &&
      (mobilePanelOpen || (listOrigin != null && findPoi(view, selectedPoiId) != null)),
    onDismiss: () => {
      keepListScroll();
      setMobilePanelOpen(false);
    },
  });
  const [mobilePanelExpanded, setMobilePanelExpanded] = useState(true);
  const [desktopPanelCollapsed, setDesktopPanelCollapsed] = useTripPanelCollapsed();
  const detailTakesPlan = useMediaQuery(DETAIL_OVER_PLAN_QUERY) && !mobileWebLayout;
  const [mapDetailCloseRequest, setMapDetailCloseRequest] = useState(0);

  // 외부(kakao/naver) pick 추가 후 best-effort auto-request 안내(F4). 다음 변경 시 자동 소거.

  const [savingPoiId, setSavingPoiId] = useState<string | null>(null);
  const [editingPoiId, setEditingPoiId] = useState<string | null>(null);
  useSinglePanelWhenNarrowed(mobileWebLayout, selectedPoiId != null, () => {
    if (editingPoiId == null) setMobilePanelOpen(false);
    else setSelectedPoiId(null);
  });
  const [manualSearch, setManualSearch] = useState<PlaceSearchResult | null>(null);
  const [manualPoiCoord, setManualPoiCoord] = useState<{ lon: number; lat: number } | null>(null);
  const [tripEditOpen, setTripEditOpen] = useState(false);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  // 다이얼로그 전용 오류(전역 배너와 분리 — 다른 실패가 새 다이얼로그로 새지 않게).
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [tripEditError, setTripEditError] = useState<string | null>(null);
  const [manualPoiError, setManualPoiError] = useState<string | null>(null);

  const realtimeClientRef = useRef<TripRealtimeClient | null>(null);
  const realtimeReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track the latest viewing day so a freshly (re)created realtime client can re-apply it
  // without adding selectedDayIndex to the client-creation effect deps (T-289).
  // 렌더 중 ref.current를 쓰지 않는다(react-hooks/refs) — 대신 effect에서 동기화한다. 이 ref는
  // 아래 realtime 클라이언트 생성 effect에서만 읽고, 그 effect는 이 effect보다 뒤에 선언돼
  // 있어 같은 커밋에서 항상 이 effect가 먼저 실행된다 — 최신값이 항상 보장된다.
  const selectedDayIndexRef = useRef(selectedDayIndex);
  useEffect(() => {
    selectedDayIndexRef.current = selectedDayIndex;
  }, [selectedDayIndex]);

  // 장소를 끌거나 동선 비교 창을 연 동안에는 뒤에서 다시 받지 않는다(일정 목록이 알린다).
  const planBusyRef = useRef(false);
  useStaleReload(
    loaded,
    reloader.reloadQuietly,
    () => busy || editingPoiId != null || planBusyRef.current,
  );
  const { reload, reloadQuietly } = reloader;

  useEffect(() => {
    let cancelled = false;
    void reload().then((res) => {
      if (cancelled) return;
      if (res) setSelectedDayIndex((current) => current ?? res.days[0]?.day_index ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const [commentsRevision, setCommentsRevision] = useState(0);

  const scheduleRealtimeReload = useCallback(() => {
    if (realtimeReloadTimerRef.current != null) return;
    realtimeReloadTimerRef.current = setTimeout(() => {
      realtimeReloadTimerRef.current = null;
      void reloadQuietly();
    }, 250);
  }, [reloadQuietly]);

  const handleRealtimeEvent = useCallback(
    (event: TripRealtimeEvent) => {
      if (event.type === 'place_ai.changed') {
        if (!event.trip_id || event.trip_id === tripId) {
          notifyPlaceAiChanged(tripId);
          scheduleRealtimeReload();
        }
        return;
      }
      if (event.type === 'presence.update') {
        const userId = typeof event.payload?.user_id === 'string' ? event.payload.user_id : null;
        if (!userId) return;
        const viewingDay =
          typeof event.payload?.viewing_day === 'number' ? event.payload.viewing_day : null;
        const isOnline = event.payload?.is_online === true;
        setPresence((current) => {
          const next = new Map(current);
          next.set(userId, { userId, viewingDay, isOnline });
          return next;
        });
        return;
      }

      if (event.type === 'comment.created' || event.type === 'comment.deleted') {
        setCommentsRevision((value) => value + 1);
      }
      const invalidationKeys = tripRealtimeInvalidationKeys(event, tripId);
      if (invalidationKeys.length === 0) return;
      scheduleRealtimeReload();
    },
    [scheduleRealtimeReload, tripId],
  );

  useEffect(() => {
    let connected = false;
    const client = new TripRealtimeClient({
      apiBaseUrl: PINVI_API_URL,
      tripId,
      onEvent: handleRealtimeEvent,
      onStatus: (status) => {
        setRealtimeStatus(status);
        if (status === 'open') {
          setRealtimeCloseInfo(null);
          if (connected) {
            notifyPlaceAiChanged(tripId);
            scheduleRealtimeReload();
          }
          connected = true;
        }
      },
      onClose: setRealtimeCloseInfo,
      // REST 401 자동 갱신과 같은 single-flight를 쓴다 — 따로 `/auth/refresh`를 부르면 동시
      // 갱신이 회전된 refresh token을 두고 경주해 한쪽이 로그아웃된다. 갱신이 실패하면 예전처럼
      // 로그인 화면으로 보낸다(세션을 되살릴 방법이 없다).
      onAuthRefresh: async () => {
        const ok = await refreshCookieSession(PINVI_API_URL);
        if (!ok) redirectToLogin();
        return ok;
      },
      onError: () => undefined,
    });
    realtimeClientRef.current = client;
    client.connect();
    client.setViewingDay(selectedDayIndexRef.current);
    return () => {
      client.disconnect();
      realtimeClientRef.current = null;
      if (realtimeReloadTimerRef.current != null) {
        clearTimeout(realtimeReloadTimerRef.current);
        realtimeReloadTimerRef.current = null;
      }
    };
  }, [handleRealtimeEvent, scheduleRealtimeReload, tripId]);

  useEffect(() => {
    realtimeClientRef.current?.setViewingDay(selectedDayIndex);
  }, [selectedDayIndex]);

  const dayIndexes = useMemo(() => view?.days.map((day) => day.day_index) ?? [], [view]);
  const { visibleDayIndexes, setVisibleDayIndexes } = useDayVisibility(dayIndexes);

  const allMapPoints = useMemo(
    () =>
      view
        ? view.days.flatMap((day) =>
            day.pois.flatMap((poi, index) => {
              const point = tripPoiToMapPoint(poi, day.day_index);
              // 좌표가 없는 장소도 일정 목록에서 한 자리를 차지한다.
              return point ? [{ ...point, stopNumber: index + 1 }] : [];
            }),
          )
        : [],
    [view],
  );
  // 마커 이름 옆 현재 날씨 아이콘 — 이미 받은 일자별 날씨 카드에서 뽑는다(새 조회 없음).
  const weatherCardsByPoiId = useMemo(() => placeWeatherCards(view?.days ?? []), [view]);
  // 장소 검색 지역 편향 — 이 여행의 장소 범위가 먼저, 장소가 없으면 지금 지도 화면(2026-11-02 결정).
  const tripBias = useMemo(() => tripSearchBias(allMapPoints), [allMapPoints]);
  const viewportBiasRef = useRef<string | null>(null);
  const handleViewportBboxChange = useCallback((bbox: string) => {
    viewportBiasRef.current = bbox;
  }, []);
  const getSearchBias = useCallback(
    () => pickSearchBias(tripBias, viewportBiasRef.current),
    [tripBias],
  );
  const mapPoints = useMemo(() => {
    if (visibleDayIndexes.size === 0) return allMapPoints;
    return allMapPoints.filter((point) => visibleDayIndexes.has(point.dayIndex));
  }, [allMapPoints, visibleDayIndexes]);
  const plannedFeatureIds = useMemo(() => plannedIds(view?.days ?? []), [view]);
  const poiDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const point of allMapPoints) map.set(point.poiId, point.dayIndex);
    return map;
  }, [allMapPoints]);

  const dayDates = useMemo(() => tripDayDates(view?.days ?? []), [view]);
  const { user, isOwner, membership, canEdit } = useTripAccess(view, tripId, realtimeStatus);
  const { selectedDay, selectedPoi } = selectedTripItems(view, selectedDayIndex, selectedPoiId);
  const onlinePresence = Array.from(presence.values()).filter((entry) => entry.isOnline);
  const holidayMap = useMemo(() => holidaysByDate(view?.days ?? []), [view?.days]);
  const realtimeLabel = REALTIME_STATUS_LABEL[realtimeStatus];
  const realtimeDetail = realtimeStatusDetail(realtimeStatus, realtimeCloseInfo);
  const {
    nextDayIndex,
    nextDayDate,
    addDayDisabledReason,
    canAddDay,
    addDayLabel,
    addDayTitle,
    visibleLayerCount,
  } = tripDayAvailability(view, visibleDayIndexes);
  const showRealtimeBackoffNotice = realtimeBackoffNotice(realtimeStatus, realtimeCloseInfo);

  const openTripConflict = (patch: TripUpdate, latest: TripView | null) => {
    const latestTrip = latest?.trip ?? view?.trip ?? null;
    if (!latestTrip) {
      setMutationError('최신 여행 정보를 불러오지 못했습니다.');
      return;
    }
    setMutationError(null);
    setTripEditOpen(true);
    setConflict({
      target: 'trip',
      version: latestTrip.version,
      patch,
      fields: buildTripConflictFields(patch, latestTrip),
    });
  };

  const openPoiConflict = (poiId: string, patch: PoiUpdate, latest: TripView | null) => {
    const latestPoi = findPoi(latest, poiId) ?? findPoi(view, poiId);
    if (!latestPoi) {
      setMutationError('최신 장소 정보를 불러오지 못했습니다.');
      return;
    }
    setMutationError(null);
    setEditingPoiId(poiId);
    setConflict({
      target: 'poi',
      poiId,
      title: latestPoi.title ?? latestPoi.feature_id ?? '장소',
      version: latestPoi.version,
      patch,
      fields: buildPoiConflictFields(
        patch,
        latestPoi,
        (latest ?? view)?.days.find((day) => day.pois.some((poi) => poi.poi_id === poiId))
          ?.day_index ?? null,
      ),
    });
  };

  /** 장소 편집기를 닫아야 하는 동작. 쓰던 내용이 있으면 버릴지 먼저 묻는다. */
  const leaveEditor = (proceed: () => void) =>
    leaveUnsaved(() => {
      setEditingPoiId(null);
      proceed();
    });

  const selectPoi = (poiId: string | null, preview = false) => {
    setRecentPoiId(null);
    setPreviewPoiId(preview ? poiId : null);
    setDetailFromPreview(false);
    if (poiId == null) {
      setSelectedPoiId(null);
      return;
    }
    setActivePanel('plan');
    setSelectedPoiId(poiId);
    trail.reset();
    setPoiFocusRequest((value) => value + 1);
    const dayIndex = poiDay.get(poiId);
    if (dayIndex != null) {
      setSelectedDayIndex(dayIndex);
      setVisibleDayIndexes((current) => {
        if (current.size === 0 || current.has(dayIndex)) return current;
        const next = new Set(current);
        next.add(dayIndex);
        return next;
      });
    }
    if (mobileWebLayout) {
      // 장소를 고르면 지도를 보인다. 다시 열 때는 지도가 위에 보이는 반 높이 시트로(적대 리뷰 2026-12-12).
      keepListScroll();
      setMobilePanelOpen(false);
    }
  };

  const openFromList = (poiId: string) => {
    const scroller = document.querySelector('[data-testid="trip-detail-panel-scroll"]');
    openPoi(
      poiId,
      false,
      mobileWebLayout ? { dayIndex: selectedDayIndex, scroll: scroller?.scrollTop ?? 0 } : null,
    );
  };

  /** 장소를 놓는다. 목록에서 열었으면 보던 목록을 편다. */
  const leavePoi = (seen: string | null) => {
    selectPoi(null);
    setRecentPoiId(seen);
    if (!listOrigin) return;
    setSelectedDayIndex(listOrigin.dayIndex);
    setMobilePanelOpen(true);
    setReveal({ poiId: seen, scroll: listOrigin.scroll });
    setListOrigin(null);
  };

  /** 상세를 닫는다. 열기 직전의 목록, 미리보기 팝업, 지도로 돌아가고 열면서 옮긴 지도도 함께 돌아간다. */
  const closePoiDetail = () => {
    if (selectedPoiId) closePoiOnMap.current(listOrigin == null);
    if (selectedPoiId && detailFromPreview) {
      setDetailFromPreview(false);
      setPreviewPoiId(selectedPoiId);
    } else leavePoi(selectedPoiId);
  };

  /** 데스크톱의 일정을 펼친다. 상세가 일정 자리에 열리는 폭에서는 상세를 닫아야 일정이 보인다. */
  const showDesktopPlan = () => {
    setDesktopPanelCollapsed(false);
    if (!detailTakesPlan) return;
    selectPoi(null);
    setMapDetailCloseRequest((request) => request + 1);
  };

  /** 일정 목록에서 그 장소 줄을 보인다. 상세가 목록을 덮는 화면에서는 상세를 닫는다. */
  const showInPlan = (poiId: string, dayIndex: number) => {
    if (mobileWebLayout) {
      selectPoi(null);
      if (!listOrigin) setMobilePanelByUser(true);
      setListOrigin(null);
      setMobilePanelOpen(true);
    } else showDesktopPlan();
    showDay(dayIndex);
    setRecentPoiId(poiId);
    setReveal({ poiId, scroll: null, focus: detailTakesPlan });
  };

  /** 모바일 일정 패널 뒤로 숨거나 다른 일자로 옮기면 열린 편집기가 사라진다. */
  const openPoi = (poiId: string | null, preview: boolean, origin: typeof listOrigin) => {
    const hidesEditor =
      poiId != null &&
      editingPoiId != null &&
      (mobileWebLayout || poiDay.get(poiId) !== selectedDayIndex);
    const open = () => {
      setListOrigin(origin);
      selectPoi(poiId, preview);
      setDetailFromPreview(poiId != null && !preview && poiId === previewPoiId);
    };
    // 댓글·공유 탭에서 지도의 장소를 고르면 일정 탭으로 바뀌어 쓰던 입력도 사라진다.
    if (hidesEditor || (poiId != null && requestedPanel !== 'plan')) leaveEditor(open);
    else open();
  };
  /** 지도에서 고르거나 놓는다. 그 상세를 닫으면 지도로 돌아온다. */
  const handleSelectPoi = (poiId: string | null, preview = false) => openPoi(poiId, preview, null);

  /** 모바일 일정 패널을 연다. 상세가 패널을 덮지 않게 여행 장소를 놓는다. 지도 장소와 교통은 지도가 닫는다. */
  const openMobilePanel = () => {
    if (listOrigin) return closePoiDetail();
    const seen = selectedPoiId;
    selectPoi(null);
    setRecentPoiId(seen);
    setReveal({ poiId: null, scroll: listScroll });
    setMobilePanelByUser(true);
    setMobilePanelOpen(true);
  };

  /** 목록을 닫고 지도를 보인다. X, '지도' 단추, 아래로 밀기가 모두 이것을 부른다. */
  const closeMobilePanel = () =>
    leaveEditor(() => {
      keepListScroll();
      setMobilePanelOpen(false);
    });

  const showDay = (dayIndex: number) => {
    setActivePanel('plan');
    setSelectedDayIndex(dayIndex);
    setVisibleDayIndexes((current) => {
      if (current.size === 0 || current.has(dayIndex)) return current;
      const next = new Set(current);
      next.add(dayIndex);
      return next;
    });
  };

  /** 편집기가 화면에서 사라지는 동작이면 편집기부터 닫는다. */
  const leaveDay = (staying: boolean, proceed: () => void) => {
    if (staying || (editingPoiId == null && requestedPanel === 'plan')) proceed();
    else leaveEditor(proceed);
  };
  /** 댓글·공유 탭에서는 그대로 남아 쓰던 입력을 건드리지 않는 동작. */
  const leaveDayOnPlan = (staying: boolean, proceed: () => void) => {
    if (requestedPanel === 'plan') leaveDay(staying, proceed);
    else proceed();
  };

  const showDays = (dayIndex: number | null) => {
    setDayFocusRequest((request) => request + 1);
    selectPoi(null);
    if (dayIndex != null) setSelectedDayIndex(dayIndex);
    setVisibleDayIndexes(new Set(dayIndex == null ? [] : [dayIndex]));
  };

  /** 그날 장소를 지도에 맞추고 주유소를 켠다. 휴대전화에서는 일정을 접어 지도를 보인다. */
  const showFuelStations = (dayIndex: number) =>
    leaveEditor(() => {
      showDays(dayIndex);
      showFuelOnMap.current();
      if (!mobileWebLayout) return;
      keepListScroll();
      setMobilePanelOpen(false);
    });

  const switchDayVisibility = (dayIndex: number) => {
    const allVisible = visibleDayIndexes.size === 0;
    const currentVisible = allVisible
      ? dayIndexes
      : dayIndexes.filter((candidate) => visibleDayIndexes.has(candidate));
    const isVisible = allVisible || visibleDayIndexes.has(dayIndex);
    if (isVisible && currentVisible.length <= 1) return;

    const next = new Set(currentVisible);
    if (isVisible) {
      next.delete(dayIndex);
      if (selectedPoiId && poiDay.get(selectedPoiId) === dayIndex) selectPoi(null);
      if (selectedDayIndex === dayIndex) setSelectedDayIndex(next.values().next().value ?? null);
    } else {
      next.add(dayIndex);
    }
    setVisibleDayIndexes(next);
  };

  // 지도 마커 우클릭 → 해당 POI 선택 + 편집기 열기.
  const handleMarkerContextMenu = (poiId: string) => {
    leaveDay(editingPoiId === poiId, () => {
      const dayIndex = poiDay.get(poiId);
      if ((mobileWebLayout || detailTakesPlan) && dayIndex != null) showInPlan(poiId, dayIndex);
      else {
        selectPoi(poiId);
        setDesktopPanelCollapsed(false);
      }
      setEditingPoiId(poiId);
    });
  };

  // 장소 추가: POST 응답으로 행을 곧바로 그리고, 뒤따르는 재조회(weather 보강 포함)가 서버 값으로
  // 덮어쓴다(#733). POST보다 먼저 출발한 진행 중 조회의 결과가 행을 지우지 않게, POST 뒤에 출발한
  // 조회(runMutation이 기다리는 재조회)가 끝날 때까지 pending에 둔다.
  const runMutationShowingCreatedPoi = (
    create: () => Promise<PoiResponse>,
    options?: MutationOptions,
  ): Promise<boolean> => {
    const createdIds = new Set<string>();
    return runMutation(async () => {
      const created = await create();
      const createdId = created.attachment_id;
      createdIds.add(createdId);
      // 지금까지 출발한 조회는 이 POI를 모른다 — 그 결과에는 끼우고, 이후 출발한 조회는 서버 결과만 쓴다.
      const seq = reloader.startedFetches();
      setPendingCreatedPois((current) => [
        ...current.filter((pending) => pending.poi.attachment_id !== createdId),
        { poi: created, seq },
      ]);
      return created;
    }, options).finally(() => {
      if (createdIds.size === 0) return;
      setPendingCreatedPois((current) =>
        current.filter((pending) => !createdIds.has(pending.poi.attachment_id)),
      );
    });
  };

  // 공용 POI 생성 — feature marker(handleAddFeature)와 검색 결과(handleAddPlace)가 함께 쓴다.
  const addPoiToSelectedDay = (input: {
    feature_id: string | null;
    source: 'feature' | 'manual' | 'kakao' | 'naver';
    manual?: ManualFields;
    addressLabel?: string | null;
    external_ref: {
      provider: 'kakao' | 'naver';
      external_id: string;
      deep_link_url: string | null;
    } | null;
    coord: { lon: number; lat: number };
    name: string;
    category: string | null;
    marker_color: string | null;
    marker_icon: string | null;
    kind?: string | null;
    // 경로(등산 코스 등) 요약 — 일정 항목의 "등산 코스 · 4.2 km · 약 2시간 30분" 줄(Map ADR-128).
    // coord는 Map이 준 feature 좌표 = 코스 출발점이다(날씨·일출몰도 그 좌표를 쓴다).
    route?: RouteSummary | null;
  }): Promise<string | null> => {
    if (selectedDay == null) return Promise.resolve(null);
    setAddNotice(null);
    const last = selectedDay.pois[selectedDay.pois.length - 1]?.sort_order ?? null;
    let createdId: string | null = null;
    return runMutationShowingCreatedPoi(async () => {
      const created = await poiApi(apiClient).create(tripId, {
        day_index: selectedDay.day_index,
        sort_order: appendRank(last),
        feature_id: input.feature_id,
        source: input.source,
        ...(input.manual && {
          is_private: input.manual.isPrivate,
          user_note: input.manual.note.trim() || null,
        }),
        external_ref: input.external_ref,
        feature_snapshot: {
          coord: { lon: input.coord.lon, lat: input.coord.lat },
          name: input.name,
          // 구 snapshot 읽기(`feature_snapshot.title`) 호환을 위해 title 도 함께 보존.
          title: input.name,
          marker_color: input.marker_color,
          marker_icon: input.marker_icon,
          category: input.category,
          ...(input.addressLabel && { address_label: input.addressLabel }),
          ...(input.kind != null ? { kind: input.kind } : {}),
          ...(input.route != null ? { route: input.route } : {}),
        },
        currency: 'KRW',
      });
      createdId = created.attachment_id;
      return created;
    }).then((ok) => (ok ? createdId : null));
  };

  const guardDaySelected = (): boolean => {
    if (selectedDay != null) return true;
    setActivePanel('plan');
    setMutationError('일자를 먼저 선택해주세요.');
    if (mobileWebLayout) openMobilePanel();
    return false;
  };

  // 지도 feature marker "추가" — feature_id 연결.
  const handleAddFeature = (feature: FeatureSummary) => {
    if (!guardDaySelected() || !feature.coord) return;
    const dayIndex = selectedDay!.day_index;
    void addPoiToSelectedDay({
      feature_id: feature.feature_id,
      source: 'feature',
      external_ref: null,
      coord: feature.coord,
      name: feature.name,
      category: feature.category ?? null,
      marker_color: feature.marker_color,
      marker_icon: feature.marker_icon,
      kind: feature.kind,
      route: feature.route ?? null,
    }).then((created) => {
      if (created) showInPlan(created, dayIndex);
    });
  };

  // 검색 결과 pick(F3/F4) — 외부(kakao/naver)는 source + external_ref만 저장 → 서버가 feature-request를
  // best-effort auto-fire. feature는 feature_id 연결, address/my_poi는 manual snapshot.
  const handleAddPlace = (result: PlaceSearchResult, manual?: ManualFields) => {
    if (!guardDaySelected()) return;
    const dayIndex = selectedDay!.day_index;
    if (!result.coord) {
      setMutationError('좌표가 없는 항목은 지도에 추가할 수 없습니다.');
      return;
    }
    // external_ref는 external_id가 있을 때만 만든다. external_id 없는 kakao/naver 행은
    // auto-fire할 참조가 없으므로 manual snapshot으로 저장한다(source=kakao+ref=null 금지 —
    // 서버 auto-request 계약 준수).
    const provider = result.source === 'kakao' || result.source === 'naver' ? result.source : null;
    const externalRef =
      provider && result.external_id
        ? {
            provider,
            external_id: result.external_id,
            deep_link_url: result.provider_url ?? null,
          }
        : null;
    // §5.1(ADR-054): kakao/naver 파생 콘텐츠(category/마커 스타일 등)는 DB에 저장 금지.
    // provider 소스면 name + coord + external_ref만 남기고 provider 파생 필드는 null로 보낸다
    // (external_id가 없어 manual로 저장되는 provider 행도 동일하게 콘텐츠 미저장).
    if (!externalRef && !result.feature_id && !manual) {
      setManualSearch(result);
      return;
    }
    const providerSourced = provider != null;
    void addPoiToSelectedDay({
      feature_id: result.feature_id,
      source: externalRef ? externalRef.provider : result.feature_id ? 'feature' : 'manual',
      external_ref: externalRef,
      manual,
      addressLabel:
        manual && !providerSourced
          ? result.road_address ||
            result.address ||
            (result.source === 'address' ? result.name : null)
          : null,
      coord: result.coord,
      name: result.name,
      category: manual?.category || (providerSourced ? null : (result.category ?? null)),
      marker_color: providerSourced ? null : (result.marker_color ?? null),
      marker_icon: providerSourced ? null : (result.marker_icon ?? null),
      kind: providerSourced ? null : result.kind,
      route: providerSourced ? null : result.route,
    }).then((created) => {
      // 지도에서 찾아 넣었으면 일정에 들어간 자리를 보인다. 목록에서 넣을 때는 이어서 찾을 수 있게 그대로 둔다.
      if (created && mobileWebLayout && !mobilePanelOpen) showInPlan(created, dayIndex);
      // external_ref로 저장된 경우에만 서버가 상세 정보를 best-effort로 요청한다.
      if (created && externalRef) {
        const label = externalRef.provider === 'kakao' ? '카카오' : '네이버';
        setAddNotice(`${label} 장소를 추가했어요. 상세 정보는 준비되는 대로 표시됩니다.`);
      }
    });
  };

  const handleCreatePoiAtCoordinate = (coord: { lon: number; lat: number }) => {
    if (selectedDay == null) {
      setActivePanel('plan');
      setMutationError('일자를 먼저 선택해주세요.');
      if (mobileWebLayout) openMobilePanel();
      return;
    }
    if (!isKoreaCoord(coord)) {
      setMutationError('대한민국 범위 좌표만 추가할 수 있습니다.');
      return;
    }
    setMutationError(null);
    setManualPoiCoord({
      lon: Number(coord.lon.toFixed(6)),
      lat: Number(coord.lat.toFixed(6)),
    });
  };

  const handleCreateManualPoi = (input: ManualPlaceInput): Promise<boolean> => {
    if (selectedDay == null) {
      setManualPoiError('일자를 먼저 선택해주세요.');
      return Promise.resolve(false);
    }
    setManualPoiError(null);
    let createdId: string | null = null;
    const last = selectedDay.pois[selectedDay.pois.length - 1]?.sort_order ?? null;
    return runMutationShowingCreatedPoi(
      async () => {
        const created = await poiApi(apiClient).create(
          tripId,
          manualPoiCreate(input, selectedDay.day_index, last),
        );
        setSelectedDayIndex(selectedDay.day_index);
        setPreviewPoiId(null);
        createdId = created.attachment_id;
        if (!mobileWebLayout) setSelectedPoiId(createdId);
        return created;
      },
      // 이 다이얼로그가 자기 오류를 소유한다(전역 배너는 scrim 뒤라 읽히지 않는다).
      { captureError: setManualPoiError },
    ).then((ok) => {
      if (ok) {
        setManualPoiCoord(null);
        if (mobileWebLayout && createdId) showInPlan(createdId, selectedDay.day_index);
      }
      return ok;
    });
  };

  // 장소 하나 옮기기 — 같은 일자 안 순서 변경과 다른 일자로의 이동이 같은 요청이다(`POST …/pois/{id}/move`).
  // 위치는 서버가 최신 순서에 기준 장소(beforePoiId)로 정하고, version이 다르면 409 → 다시 불러온다.
  // 결과: 옮겼으면 'moved', 제자리 드롭이거나 장소를 못 찾으면 'noop'(요청 없음), 요청이 실패하면 'failed'.
  const visitBusy = busy || visitPending;
  const handleMovePoi = (source: PoiDragSource, target: PoiMoveTarget): Promise<PoiMoveOutcome> => {
    if (!view || visitBusy) return Promise.resolve('noop');
    const fromDay = view.days.find((day) => day.pois.some((p) => p.poi_id === source.poiId));
    const poi = fromDay?.pois.find((p) => p.poi_id === source.poiId);
    if (!fromDay || !poi) return Promise.resolve('noop');
    const fromOrder = { dayIndex: fromDay.day_index, poiIds: fromDay.pois.map((p) => p.poi_id) };
    if (isNoopPoiMove(poi.poi_id, fromOrder, target)) return Promise.resolve('noop');
    const toDay = view.days.find((day) => day.day_index === target.dayIndex);
    return runMutation(() =>
      poiApi(apiClient).move(tripId, poi.poi_id, poi.version, {
        day_index: target.dayIndex,
        before_poi_id: target.beforePoiId,
      }),
    ).then((ok) => {
      if (ok && target.dayIndex !== fromDay.day_index) {
        // 접힌 일자로 옮기면 목록에서 사라지므로 어디로 갔는지 알린다(role=status).
        const dayLabel = toDay?.title ?? `${target.dayIndex}일차`;
        setAddNotice(`'${poi.title ?? poi.feature_id ?? '장소'}'을(를) ${dayLabel}로 옮겼어요.`);
      }
      return ok ? 'moved' : 'failed';
    });
  };

  const handleEditPoi = (poi: { poi_id: string; version: number }, patch: PoiUpdate) => {
    setSavingPoiId(poi.poi_id);
    return runMutation(
      async () => {
        await poiApi(apiClient).update(tripId, poi.poi_id, poi.version, patch);
        if (patch.day_index != null) showDay(patch.day_index);
      },
      { onConflict: (latest) => openPoiConflict(poi.poi_id, patch, latest) },
    )
      .then((ok) => {
        // 편집기는 저장 뒤 재조회 시도까지 끝난 다음 닫는다 — 닫힌 직후 목록·내보내기가 방금 저장한 값을 본다(#699).
        // 재조회가 실패하면 오류 배너가 뜨고 편집기는 닫힌다(저장 자체는 성공). 이 장소 편집기일 때만 닫는다.
        if (ok) setEditingPoiId((current) => (current === poi.poi_id ? null : current));
        return ok;
      })
      .finally(() => setSavingPoiId(null));
  };

  // 일자 목록 컨테이너 — 삭제로 트리거가 사라졌을 때 포커스를 받아 준다.
  const dayListRef = useRef<HTMLElement | null>(null);
  const {
    removalNotice,
    poiDeleteConfirm,
    setPoiDeleteConfirm,
    poiDeleteNeedsReload,
    poiDeleteError,
    poiDeleteReturnRef,
    handleDelete,
    confirmDeletePoi,
  } = useVisitRemoval({
    tripId,
    view,
    busy: visitBusy,
    canEdit,
    editingPoiId,
    leaveEditor,
    setBusy,
    reloadQuietly,
    runMutation,
    returnFocus: () => dayListRef.current,
    onDeleted: (target, refreshed) => {
      // DELETE가 확정된 항목은 후속 조회가 끊겨도 행·지도·첨부에 다시 노출하지 않는다.
      if (!refreshed) {
        setLoaded(
          (current) =>
            current && {
              ...current,
              view: {
                ...current.view,
                days: current.view.days.map((day) => ({
                  ...day,
                  pois: day.pois.filter((poi) => poi.poi_id !== target.poiId),
                })),
              },
            },
        );
        setDeletedPoiReloadFailed(true);
      }
      setAttachmentKeys((keys) => ({
        ...keys,
        [target.dayIndex]: target.poiId,
        trip: target.poiId,
      }));
      if (selectedPoiId === target.poiId) leavePoi(null);
      if (recentPoiId === target.poiId) setRecentPoiId(null);
    },
  });
  const onVisitAttachmentsChanged = () => {
    // 파일 탭을 떠난 뒤 첨부가 완료됐다면 이미 열어 둔 삭제 확인도 유효하지 않다.
    setPoiDeleteConfirm(null);
    refreshVisit();
  };
  // 동행이 지운 장소도 선택·미리보기·최근 표시에서 빠진다. 목록에서 열었다면 보던 자리로 돌아간다.
  const removed = removedVisits(view, busy, selectedPoiId, recentPoiId);
  if (removed.selected) leavePoi(null);
  if (removed.recent) setRecentPoiId(null);
  if (removalNotice) setMutationError(removalNotice);

  const handleAddDay = () => {
    if (!view) {
      setMutationError('여행 정보를 불러온 뒤 일자를 추가할 수 있습니다.');
      return;
    }
    const validationMessage = addDayValidation(view, nextDayIndex);
    if (validationMessage) {
      setMutationError(validationMessage);
      return;
    }
    void runMutation(async () => {
      await tripApi(apiClient).createDay(tripId, { day_index: nextDayIndex, date: nextDayDate });
      setSelectedDayIndex(nextDayIndex);
      setVisibleDayIndexes((current) => {
        const next = new Set(current.size === 0 ? dayIndexes : Array.from(current));
        next.add(nextDayIndex);
        return next;
      });
    });
  };

  const DAY_CONFLICT_MESSAGE =
    '다른 사용자가 이 일자를 먼저 변경했습니다. 최신 내용을 불러왔어요 — 저장을 한 번 더 누르면 내 값으로 덮어씁니다.';
  const dayConflictNotice = () => setMutationError(DAY_CONFLICT_MESSAGE);

  // 결과를 돌려준다 — 일자 설정 다이얼로그가 **성공했을 때만** 닫히고(3차 리뷰), 실패 원인은
  // 모달 안에서 보여 주기 위해서다(4·5차 리뷰). `expectedVersion`은 다이얼로그를 연 시점의
  // version 스냅샷이다: 열려 있는 동안 다른 곳의 변경이 reload로 들어와도 그 version으로
  // 저장하면 안 된다 — 409가 안 나고 남의 변경을 조용히 덮는다(lost update, 5차 리뷰 P1).
  const handleUpdateDay = async (
    dayIndex: number,
    next: { title: string; note: string | null; date: string | null; marker_color: string | null },
    expectedVersion?: number,
  ): Promise<DayUpdateResult> => {
    if (!view) return { ok: false, message: '여행 정보를 불러오지 못했습니다.' };
    const day = view.days.find((d) => d.day_index === dayIndex);
    if (!day) return { ok: false, message: '일자를 찾지 못했습니다.' };
    // 날짜는 실제로 바뀔 때만 검증한다. 색/이름만 바꾸는 업데이트는 파생 effective_date(ADR-055)를
    // 쓰는 일자에서 명시 날짜를 강제하면 안 된다(날짜 필드가 빈 채 색만 저장 시 "날짜 필요" 오류 방지).
    const dateChanged = next.date !== (day.date ?? null);
    if (dateChanged) {
      const validationMessage = dayDateUpdateValidation(view, dayIndex, next.date);
      if (validationMessage) {
        // 날짜 필드가 원인이므로 필드에 붙여 돌려준다(FormField가 aria-invalid/describedby 배선).
        return { ok: false, message: validationMessage, field: 'date' };
      }
    }
    const patch: TripDayUpdate = {};
    const nextTitle = next.title || null;
    if (nextTitle !== day.title) patch.title = nextTitle;
    if (next.note !== (day.note ?? null)) patch.note = next.note;
    if (dateChanged) patch.date = next.date;
    // ADR-055 F6: 일자 색 override(팔레트 키 또는 null=기본색).
    if (next.marker_color !== (day.marker_color ?? null)) patch.marker_color = next.marker_color;
    // 바뀐 게 없으면 요청 없이 닫아도 된다(성공으로 본다).
    if (!hasPatchFields(patch)) return { ok: true };
    let failure: string | null = null;
    let conflicted = false;
    let latestVersion: number | undefined;
    const controller = new AbortController();
    dayUpdateAbortRef.current = controller;
    const ok = await runMutation(
      () =>
        tripApi(apiClient).updateDay(tripId, dayIndex, expectedVersion ?? day.version, patch, {
          signal: controller.signal,
        }),
      {
        onConflict: (latest) => {
          conflicted = true;
          // reload로 들어온 최신 version — 다이얼로그가 스냅샷을 갱신해 재시도를 가능하게 한다.
          latestVersion = latest?.days.find((d) => d.day_index === dayIndex)?.version;
        },
        captureError: (message) => {
          failure = message;
        },
      },
    );
    if (dayUpdateAbortRef.current === controller) dayUpdateAbortRef.current = null;
    if (ok) return { ok: true };
    if (controller.signal.aborted) return { ok: false, message: '저장을 취소했습니다.' };
    return {
      ok: false,
      message: conflicted ? DAY_CONFLICT_MESSAGE : (failure ?? '변경에 실패했습니다.'),
      latestVersion,
    };
  };

  const dayDeleteTriggerRef = useRef<HTMLElement | null>(null);
  const dayUpdateAbortRef = useRef<AbortController | null>(null);
  const tripEditAbortRef = useRef<AbortController | null>(null);

  const dayVersion = (dayIndex: number) =>
    view?.days.find((d) => d.day_index === dayIndex)?.version ?? 0;

  const deleteDayRequest = (dayIndex: number, version: number, force: boolean) =>
    runMutation(
      async () => {
        await tripApi(apiClient).deleteDay(tripId, dayIndex, version, { force });
        setSelectedDayIndex(null);
      },
      { onConflict: dayConflictNotice },
    );

  const handleDeleteDay = (dayIndex: number) => {
    // 트리거를 busy로 disabled되기 **전에** 잡아 둔다 — 확인 다이얼로그가 닫힐 때 여기로 포커스를
    // 돌려준다(직전 포커스는 이미 body로 떨어진 뒤다, T-315 3차 리뷰).
    dayDeleteTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // POI가 없으면 바로 삭제. 있으면(409 DAY_HAS_POIS) 확인 다이얼로그를 띄운다(F2).
    void (async () => {
      setMutationError(null);
      setBusy(true);
      const version = dayVersion(dayIndex);
      try {
        await tripApi(apiClient).deleteDay(tripId, dayIndex, version);
        setSelectedDayIndex(null);
        await reload();
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === 'DAY_HAS_POIS') {
          const poiCount = typeof err.details?.poi_count === 'number' ? err.details.poi_count : 0;
          setDayDeleteConfirm({ dayIndex, poiCount, version });
          return;
        }
        if (isVersionConflictError(err)) {
          await reload();
          dayConflictNotice();
          return;
        }
        setMutationError(publicErrorText(err, '변경에 실패했습니다.'));
        await reload();
      } finally {
        setBusy(false);
      }
    })();
  };

  const confirmForceDeleteDay = () => {
    const target = dayDeleteConfirm;
    if (!target) return;
    // 요청이 끝난 **뒤에** 닫는다 — 먼저 닫으면 `busy` prop이 관측되지 않아 진행 표시가 죽고,
    // 언마운트 시점에 트리거가 아직 disabled라 포커스 복원 폴백도 건너뛰어진다(T-315 4차 리뷰).
    void deleteDayRequest(target.dayIndex, target.version, true).then((ok) => {
      // 성공하면 트리거 버튼이 일자와 함께 사라진다 — 남는 일자 목록으로 포커스를 넘긴다.
      // `isConnected` 검사는 쓰지 않는다: 이 콜백은 reload의 setState가 커밋되기 전에 돌아
      // 항상 true라 폴백이 no-op이 된다(T-315 6차 리뷰 P2). 실패 시에는 트리거가 남아 있으므로
      // 기존 복원이 맞다.
      if (ok) dayDeleteTriggerRef.current = dayListRef.current;
      setDayDeleteConfirm(null);
    });
  };

  const handleEditTrip = (patch: TripUpdate, version: number) => {
    const controller = new AbortController();
    tripEditAbortRef.current = controller;
    setTripEditError(null);
    void runMutation(
      async () => {
        await tripApi(apiClient).update(tripId, version, patch, { signal: controller.signal });
        setTripEditOpen(false);
      },
      {
        onConflict: (latest) => openTripConflict(patch, latest),
        captureError: (message) => {
          if (!controller.signal.aborted) setTripEditError(message);
        },
      },
    ).finally(() => {
      if (tripEditAbortRef.current === controller) tripEditAbortRef.current = null;
    });
  };

  const openTripEdit = () => {
    setTripEditError(null);
    setTripEditOpen(true);
  };

  const closeTripEdit = () => {
    setTripEditError(null);
    setTripEditOpen(false);
  };

  // 일자 설정 저장 취소 — dayUpdateAbortRef를 실제로 끊는다(배선만 있고 호출부가 없던 결함, 리뷰 P2).
  const cancelDayUpdate = () => {
    dayUpdateAbortRef.current?.abort();
    dayUpdateAbortRef.current = null;
    setBusy(false);
  };

  // busy 중 닫기 = 진행 중 저장 취소(T-316 요청 수명 계약 ⑤).
  const cancelTripEditAndClose = () => {
    tripEditAbortRef.current?.abort();
    tripEditAbortRef.current = null;
    setBusy(false);
    closeTripEdit();
  };

  const clearConflict = () => {
    setConflictError(null);
    setConflict(null);
  };

  const handleUseServerConflict = () => {
    const current = conflict;
    clearConflict();
    setMutationError(null);
    if (current?.target === 'trip') setTripEditOpen(false);
    if (current?.target === 'poi') setEditingPoiId(null);
    void reload();
  };

  const handleKeepEditingConflict = () => {
    const current = conflict;
    clearConflict();
    if (current?.target === 'trip') setTripEditOpen(true);
    if (current?.target === 'poi') {
      if (detailTakesPlan) showDesktopPlan();
      setEditingPoiId(current.poiId);
    }
  };

  const handleApplyConflict = (selectedKeys: string[]) => {
    const current = conflict;
    if (!current) return;

    // Carry through any patch field not represented in the dialog so a hardcoded
    // conflict-field-list drift cannot silently drop the user's edit (T-290).
    const effectiveKeys = resolveConflictKeys(
      Object.keys(current.patch),
      current.fields.map((field) => field.key),
      selectedKeys,
    );

    void (async () => {
      setBusy(true);
      setMutationError(null);
      setConflictError(null);
      try {
        if (current.target === 'trip') {
          const patch = pickConflictPatch(
            current.patch,
            effectiveKeys as TripConflictFieldKey[],
          ) as TripUpdate;
          if (!hasPatchFields(patch)) {
            handleUseServerConflict();
            return;
          }
          await tripApi(apiClient).update(tripId, current.version, patch);
          clearConflict();
          setTripEditOpen(false);
          await reload();
          return;
        }

        const patch = pickConflictPatch(
          current.patch,
          effectiveKeys as PoiConflictFieldKey[],
        ) as PoiUpdate;
        if (!hasPatchFields(patch)) {
          handleUseServerConflict();
          return;
        }
        await poiApi(apiClient).update(tripId, current.poiId, current.version, patch);
        if (patch.day_index != null) showDay(patch.day_index);
        clearConflict();
        setEditingPoiId(null);
        await reload();
      } catch (err) {
        if (isVersionConflictError(err)) {
          const latest = await reload();
          if (current.target === 'trip') {
            openTripConflict(current.patch, latest);
          } else {
            openPoiConflict(current.poiId, current.patch, latest);
          }
          return;
        }
        // 충돌 다이얼로그는 실패해도 열린 채 남는다 — 원인을 모달 안에서 알린다(5차 리뷰).
        setConflictError(publicErrorText(err, '충돌 해결에 실패했습니다.'));
      } finally {
        setBusy(false);
      }
    })();
  };

  if (loading) {
    return { renderBranch: 'render0' as const };
  }

  if (error || !view) {
    return { renderBranch: 'render1' as const, error };
  }

  const { trip, companions } = view;
  const totalPoiCount = view.days.reduce((count, day) => count + day.pois.length, 0);
  const { panelTabs, activePanel } = tripPanels(requestedPanel, isOwner, companions.length);
  // 탭은 글자만 둔 밑줄 탭 — 아이콘·배경 칸을 빼 면적을 줄인다(2026-12-12 소유자 요청).
  const renderPanelTabs = () =>
    panelTabs.map((tab) => {
      const active = tab.id === activePanel;
      return (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active}
          aria-controls={`trip-panel-${tab.id}`}
          onClick={() => leaveDay(tab.id === activePanel, () => setActivePanel(tab.id))}
          className={
            'inline-flex min-h-12 flex-auto shrink-0 items-center justify-center gap-1 border-b-2 px-1.5 text-base ' +
            (active
              ? 'border-ink font-bold text-ink'
              : 'border-transparent font-medium text-muted hover:text-ink')
          }
        >
          {tab.label}
          {tab.count != null && (
            <span className="rounded-sm bg-surface-soft px-1.5 text-xs font-semibold text-muted">
              {tab.count}
            </span>
          )}
        </button>
      );
    });
  const detailGridClassName = mobileWebLayout
    ? 'relative flex min-h-0 flex-1 flex-col'
    : desktopMapAreaClassName(desktopPanelCollapsed, canEdit);
  const detailPanelClassName = mobileWebLayout
    ? mobileSheetClassName(mobilePanelOpen, mobilePanelExpanded)
    : desktopPanelClassName(desktopPanelCollapsed);

  return {
    renderBranch: 'render2' as const,
    activePanel,
    addDayDisabledReason,
    addDayLabel,
    addDayTitle,
    addNotice,
    busy,
    canAddDay,
    canEdit,
    isOwner,
    user,
    membership,
    planBusyRef,
    reloadQuietly,
    dayDates,
    cancelDayUpdate,
    cancelTripEditAndClose,
    closeTripEdit,
    commentsRevision,
    companions,
    confirmForceDeleteDay,
    conflict,
    conflictError,
    poiDeleteConfirm,
    poiDeleteError,
    poiDeleteNeedsReload,
    deletedPoiReloadFailed,
    visitBusy,
    visitReloadFailed,
    onVisitAttachmentsChanged,
    attachmentKeys,
    poiDeleteReturnRef,
    confirmDeletePoi,
    setPoiDeleteConfirm,
    dayDeleteConfirm,
    dayDeleteTriggerRef,
    dayListRef,
    desktopPanelCollapsed,
    detailGridClassName,
    detailPanelClassName,
    editingPoiId,
    getSearchBias,
    handleAddDay: () => leaveDayOnPlan(false, handleAddDay),
    handleAddFeature,
    handleAddPlace,
    handleApplyConflict,
    handleCreateManualPoi,
    handleCreatePoiAtCoordinate,
    handleDelete,
    handleDeleteDay,
    handleEditPoi,
    handleEditTrip,
    handleKeepEditingConflict,
    handleMarkerContextMenu,
    handleMovePoi,
    dayFocusRequest,
    handleSelectPoi,
    openFromList,
    closePoiDetail,
    closePoiOnMap,
    showFuelOnMap,
    showFuelStations,
    detailFromPreview,
    previewPoiId,
    showInPlan,
    recentPoiId,
    listOrigin,
    handleUpdateDay,
    handleUseServerConflict,
    handleViewportBboxChange,
    holidayMap,
    manualSearch,
    setManualSearch,
    manualPoiCoord,
    manualPoiError,
    mapPoints,
    mobilePanelOpen,
    mobileWebLayout,
    mutationError,
    weatherCardsByPoiId,
    poiFocusRequest,
    stationTrail,
    mobilePanelExpanded,
    setMobilePanelExpanded,
    onlinePresence,
    openTripEdit,
    panelScrollFocusable,
    plannedFeatureIds,
    realtimeClientRef,
    realtimeDetail,
    realtimeLabel,
    realtimeStatus,
    reload,
    renderPanelTabs,
    savingPoiId,
    selectedDay,
    selectedDayIndex,
    selectedPoi,
    selectedPoiId,
    setDayDeleteConfirm,
    setDesktopPanelCollapsed: (collapsed: boolean) =>
      leaveDayOnPlan(!collapsed, () =>
        collapsed ? setDesktopPanelCollapsed(true) : showDesktopPlan(),
      ),
    detailTakesPlan,
    mapDetailCloseRequest,
    toggleEditor: (poiId: string | null) => leaveEditor(() => setEditingPoiId(poiId)),
    setManualPoiCoord,
    setManualPoiError,
    toggleMobilePanel: () => (mobilePanelOpen ? closeMobilePanel() : openMobilePanel()),
    closeMobilePanel,
    setPanelScrollElement,
    setPanelScrollFocused,
    showRealtimeBackoffNotice,
    focusDays: (dayIndex: number | null) =>
      leaveDay(
        dayIndex == null || (dayIndex === selectedDayIndex && requestedPanel === 'plan'),
        () => showDays(dayIndex),
      ),
    toggleDayVisibility: (dayIndex: number) =>
      leaveDayOnPlan(dayIndex !== selectedDayIndex, () => switchDayVisibility(dayIndex)),
    totalPoiCount,
    trip,
    tripEditError,
    tripEditOpen,
    tripId,
    view,
    visibleDayIndexes,
    visibleLayerCount,
  };
}
function TripDetailView0() {
  return (
    <div
      role="status"
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 bg-canvas text-sm text-muted"
    >
      <Loader2 className="size-6 text-primary animate-spin" aria-hidden="true" />
      지도를 불러오는 중…
    </div>
  );
}

type TripDetailView1Model = Extract<
  ReturnType<typeof useTripDetailModel>,
  { renderBranch: 'render1' }
>;
function TripDetailView1({ viewModel }: { viewModel: TripDetailView1Model }) {
  const { error } = viewModel;
  return (
    <div className="space-y-4">
      <TripListLink className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        여행 목록
      </TripListLink>
      <p
        role="alert"
        className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
        data-testid="trip-detail-error"
      >
        <ErrorText>{error ?? '여행을 찾을 수 없습니다.'}</ErrorText>
      </p>
    </div>
  );
}

type TripDetailView2Model = Extract<
  ReturnType<typeof useTripDetailModel>,
  { renderBranch: 'render2' }
>;
function TripDetailView2({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { days } = viewModel.view;
  const skyDays = useMemo(
    () =>
      days.flatMap(({ effective_date: date, day_index: dayIndex }) =>
        date ? [{ date, dayIndex }] : [],
      ),
    [days],
  );
  return (
    <SkyProvider days={skyDays}>
      <TripDetailScreen viewModel={viewModel} />
    </SkyProvider>
  );
}

function TripDetailScreen({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { desktopPanelCollapsed, detailGridClassName, mobileWebLayout, setDesktopPanelCollapsed } =
    viewModel;
  // 휴대전화에서 목록이 열려 있으면 안내가 탭을 덮지 않게 목록 안의 탭 아래에 넣는다.
  const [sheetNoticeSlot, setSheetNoticeSlot] = useState<HTMLElement | null>(null);
  return (
    <div
      className={
        mobileWebLayout
          ? 'relative flex h-[100svh] min-h-[100svh] flex-col overflow-hidden bg-canvas'
          : // lg에서는 창 높이에 고정된 AppShell의 남은 높이를 채운다(#704) — 지도가 패널 내용으로 자라지 않는다.
            // min-h-[calc(100svh-4rem)]는 lg 미만(SSR 첫 페인트)에만 의미가 있다.
            '-mx-4 -my-6 flex min-h-[calc(100svh-4rem)] flex-col bg-surface-soft md:-mx-6 md:-my-8 lg:min-h-0 lg:flex-1'
      }
      data-map-popup-boundary=""
      data-testid="trip-detail-shell"
    >
      {mobileWebLayout && (
        <TripDetailView2Part0 viewModel={viewModel} sheetNoticeSlot={sheetNoticeSlot} />
      )}

      <div
        className={detailGridClassName}
        data-map-fit-boundary=""
        data-trip-panel={mobileWebLayout || desktopPanelCollapsed ? undefined : 'open'}
      >
        <TripSidePanel viewModel={viewModel} noticeSlotRef={setSheetNoticeSlot} />
        {!mobileWebLayout && (
          <TripPanelHandle
            collapsed={desktopPanelCollapsed}
            onToggle={() => setDesktopPanelCollapsed(!desktopPanelCollapsed)}
          />
        )}

        <TripDetailSection2_0 viewModel={viewModel} />
      </div>

      {(viewModel.deletedPoiReloadFailed || viewModel.visitReloadFailed) && (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto max-w-lg shadow-card">
          <LoadFailure
            message={
              viewModel.visitReloadFailed
                ? '첨부 파일을 변경했습니다. 장소를 삭제하거나 옮기려면 일정을 다시 불러와 주세요.'
                : '일정에서 삭제했습니다. 최신 일정을 불러오지 못했습니다.'
            }
            onRetry={viewModel.reloadQuietly}
            testId={viewModel.visitReloadFailed ? 'poi-attachment-reload' : 'poi-delete-reload'}
          />
        </div>
      )}
      {viewModel.canEdit && <TripEditDialogs viewModel={viewModel} />}
    </div>
  );
}

function TripEditDialogs({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { conflict, manualPoiCoord, selectedDay, tripEditOpen } = viewModel;
  return (
    <>
      {tripEditOpen && <TripSettingsDialog viewModel={viewModel} />}

      {viewModel.manualSearch && selectedDay && (
        <ManualSearchDialog
          result={viewModel.manualSearch}
          onClose={() => viewModel.setManualSearch(null)}
          onAdd={viewModel.handleAddPlace}
        />
      )}
      {manualPoiCoord && selectedDay && <ManualPlaceDialog viewModel={viewModel} />}

      {conflict && <TripConflictDialog viewModel={viewModel} />}

      {/* ADR-055 F2: POI가 있는 일자 삭제 경고 — 확인 시 force로 함께 삭제. */}
      <DeletePoiDialog viewModel={viewModel} />
      <DeleteTripDayDialog viewModel={viewModel} />
    </>
  );
}

/**
 * 여행 지도 위 장소 검색 자리(`trip-map-place-search`) — 탐색 지도와 같은 둥근 floating 검색창. 결과를 고르면 선택한 일자에
 * 장소를 더한다(좌표가 있어야 하므로 좌표 없는 상세 열기는 두지 않는다). flex-col·min-h-0 사슬로 짧은 지도에서 펼친 결과 목록이
 * 줄어들어 지도 안에 남는다(목록이 안에서 스크롤).
 */
/** 고른 날짜에 장소를 넣는 검색창의 안내. 어느 날에 들어가는지 적는다. */
const daySearchLabel = (dayIndex: number) => `${dayIndex}일차에 넣을 장소 검색`;

function TripMapPlaceSearch({
  enabled,
  placeholder,
  onSelect,
  getBias,
}: {
  enabled: boolean;
  placeholder?: string;
  onSelect: (result: PlaceSearchResult) => void;
  getBias: () => string | null;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="trip-map-place-search">
      {enabled ? (
        <MapSearchBox
          variant="floating"
          placeholder={placeholder}
          onSelect={(result) => onSelect(result)}
          getBias={getBias}
          className="flex min-h-0 flex-col"
        />
      ) : (
        // 검색창과 같은 자리·높이지만 입력란이 아님을 보인다(점선·그림자 없음·흐린 글자). 맞춤이 피할 줄
        // (`data-map-fit-anchor`)은 그대로다.
        <p
          className="flex min-h-12 items-center rounded-full border border-dashed border-hairline bg-canvas-veil-soft px-4 text-sm text-muted"
          data-map-fit-anchor=""
          data-testid="trip-map-place-search-disabled"
        >
          일자를 선택하면 장소를 검색할 수 있어요
        </p>
      )}
    </div>
  );
}

/**
 * 여행 지도 오버레이 스택 위치·폭·높이. 모바일은 위 작업 헤더(top-2 + h-14 = 64px) 아래에 8px을 둔다.
 * 칩 줄은 스택 여백(8px)만큼 바깥으로 나가 화면 끝까지 닿는다(스택에 overflow 없음). 데스크톱은 일정 오른쪽
 * (`--map-detail-left`)에서 시작해 검색창과 칩을 옆으로 놓는다. 둘 다 높이를 지도 안으로 묶는다 — 짧은
 * 지도(가로 휴대폰)에서 검색 결과·상태 카드가 줄어들어 지도 밖으로 잘리지 않는다.
 */
function tripMapOverlayStackClassName(mobile: boolean): string {
  if (mobile)
    return 'pointer-events-none absolute left-2 right-2 top-18 z-10 max-h-[calc(100%-5.5rem)]';
  // 칩이 아래 줄로 내려오는 폭의 낮은 창에서는 오른쪽 지도 단추의 자리를 비운다.
  return 'pointer-events-none absolute left-(--map-detail-left) right-4 top-4 z-10 max-h-[calc(100%-2rem)] max-[1199.98px]:[@media(max-height:680px)]:right-18';
}

function tripMapSectionClassName(mobile: boolean): string {
  if (mobile) return 'relative min-h-0 flex-1 bg-canvas';
  // 출처 표시는 왼쪽 패널 밑으로 들어가지 않게 남은 폭 안에서 줄을 바꾼다. 지도를 띄우지 못한 안내도 그 폭의 가운데에 둔다.
  return 'relative min-h-[calc(100svh-10rem)] flex-1 bg-canvas lg:min-h-0 [&_.maplibregl-ctrl-bottom-right]:max-w-[calc(100%-var(--trip-map-inset))] [&_[data-testid=vworld-map-fallback]]:pl-(--trip-map-inset) [&_[data-testid=vworld-map-loading]]:pl-(--trip-map-inset)';
}

function TripMapOverlay({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    mobileWebLayout,
    desktopPanelCollapsed,
    trip,
    selectedDay,
    handleAddPlace,
    getSearchBias,
  } = viewModel;
  const panelHidden = !mobileWebLayout && desktopPanelCollapsed;
  return (
    <>
      <div className="flex min-h-0 gap-2">
        {panelHidden && (
          <>
            <h1 className="sr-only">{trip.title}</h1>
            <TripListButton className="pointer-events-auto size-12 self-start shadow-card" />
          </>
        )}
        {viewModel.canEdit && (
          <TripMapPlaceSearch
            enabled={selectedDay != null}
            placeholder={selectedDay ? daySearchLabel(selectedDay.day_index) : undefined}
            onSelect={handleAddPlace}
            getBias={getSearchBias}
          />
        )}
      </div>
      {/* 접힌 동안의 오류와 결과 안내는 지도 위에 보인다 — 펼치면 패널 안 제자리로 돌아간다. */}
      {panelHidden && <CollapsedPanelNotices viewModel={viewModel} />}
      {/* 상세가 일정 자리를 덮는 동안에도 지도 위에 보인다(globals.css). */}
      {viewModel.detailTakesPlan && !panelHidden && (
        <div className="trip-covered-notices hidden">
          <CollapsedPanelNotices viewModel={viewModel} />
        </div>
      )}
    </>
  );
}

/** 장소 상세가 일정 자리에 열리는 폭. globals.css의 같은 조건과 맞춘다. */
const DETAIL_OVER_PLAN_QUERY = '(min-width: 1024px) and (max-width: 1199.98px)';

function showsTripMapOverlay(viewModel: TripDetailView2Model) {
  return viewModel.canEdit || viewModel.desktopPanelCollapsed || viewModel.mobileWebLayout;
}

/** 일정 목록이 덮지 않은 지도 부분. 지도 맞춤이 이 자리를 잰다. */
function TripMapFitArea({ hidden }: { hidden: boolean }) {
  if (hidden) return null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-(--trip-map-inset) right-0"
      data-map-fit-area=""
    />
  );
}

/** 데스크톱에서 검색칸과 칩을 놓는 방식. 일정을 접어도 같아야 줄 높이가 그대로이고 지도가 다시 맞춰지지 않는다. */
function tripOverlaySide(viewModel: TripDetailView2Model) {
  if (viewModel.mobileWebLayout) return undefined;
  if (!viewModel.canEdit) return 'auto';
  return 'responsive';
}

function TripDetailSection2_0({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    busy,
    handleAddFeature,
    handleCreatePoiAtCoordinate,
    handleMarkerContextMenu,
    handleSelectPoi,
    handleViewportBboxChange,
    mobilePanelOpen,
    closeMobilePanel,
    mapPoints,
    mobileWebLayout,
    plannedFeatureIds,
    selectedDay,
    selectedPoi,
    selectedPoiId,
    weatherCardsByPoiId,
    poiFocusRequest,
    stationTrail,
    previewPoiId,
  } = viewModel;
  const previewOpen = previewPoiId != null || viewModel.detailFromPreview;
  const preview = selectedPoi && previewPoiId === selectedPoi.poi_id ? selectedPoi : null;
  return (
    <section
      id="trip-map-canvas"
      className={tripMapSectionClassName(mobileWebLayout)}
      aria-label="여행 지도"
      data-testid="trip-detail-map"
    >
      {/* 미리보기 팝업. 여기서 연 상세를 보는 동안에도 아래 단계로 남는다. */}
      <EscapeBackLayer open={previewOpen} onDismiss={viewModel.closePoiDetail} />
      <TripMapView
        // 장소 검색과 분류·교통 칩 줄을 한 세로 스택에 둔다 — 탐색 지도와 같은 둥근 검색창 + 칩 줄(소유자 요청
        // 2026-12-01). 따로 띄우면 교통 패널이 검색창을 덮는다(2026-11-02 prod e2e).
        overlayTopLeft={
          showsTripMapOverlay(viewModel) ? <TripMapOverlay viewModel={viewModel} /> : null
        }
        overlaySide={tripOverlaySide(viewModel)}
        overlayTopLeftClassName={tripMapOverlayStackClassName(mobileWebLayout)}
        apiKey={VWORLD_API_KEY}
        points={mapPoints}
        weatherCardsByPoiId={weatherCardsByPoiId}
        dayDates={viewModel.dayDates}
        selectedPoiId={selectedPoiId ?? viewModel.recentPoiId}
        poiPopupOpen={previewOpen}
        poiDetailOpen={selectedPoiId != null && viewModel.previewPoiId == null}
        closePoiRef={viewModel.closePoiOnMap}
        showFuelRef={viewModel.showFuelOnMap}
        focusRequest={poiFocusRequest}
        dayFocusRequest={viewModel.dayFocusRequest}
        visitedStation={stationTrail.current}
        showMyLocation
        showFeatures
        hiddenFeatureIds={plannedFeatureIds}
        transportLayers
        onViewportBboxChange={handleViewportBboxChange}
        canAddFeature={viewModel.canEdit && selectedDay != null && !busy}
        onSelectPoi={handleSelectPoi}
        onMarkerContextMenu={viewModel.canEdit ? handleMarkerContextMenu : undefined}
        onAddFeature={viewModel.canEdit ? handleAddFeature : undefined}
        onCreatePoiAtCoordinate={viewModel.canEdit ? handleCreatePoiAtCoordinate : undefined}
        showNavigationControls={!mobileWebLayout}
        onPreviewPoi={(id) => handleSelectPoi(id, true)}
        mobilePanelOpen={mobileWebLayout && mobilePanelOpen}
        detailCloseRequest={viewModel.mapDetailCloseRequest}
        onPreviewFeature={mobileWebLayout ? closeMobilePanel : undefined}
        poiPreview={preview}
        showSelectedPoiPopup={false}
        className="h-full"
        chrome="flush"
      />
      {!preview && <TripMapPlaceInfo viewModel={viewModel} />}
      <TripMapFitArea hidden={mobileWebLayout} />
    </section>
  );
}

function TripMapPlaceInfo({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { selectedPoi, mapPoints, tripId, stationTrail } = viewModel;
  if (!selectedPoi) return null;
  const selectedPoint = mapPoints.find((point) => point.poiId === selectedPoi.poi_id);
  const day = viewModel.view.days.find((item) =>
    item.pois.some((poi) => poi.poi_id === selectedPoi.poi_id),
  );
  return (
    <PlaceInfoPanel
      canRefreshAi={viewModel.canEdit}
      onStaleConsent={viewModel.reloadQuietly}
      visitDate={
        day && (day.effective_date ?? day.date ?? plannedDateForDay(viewModel.view, day.day_index))
      }
      tripId={tripId}
      poi={selectedPoi}
      coord={
        selectedPoint
          ? { lon: selectedPoint.lon, lat: selectedPoint.lat }
          : extractCoord(selectedPoi.feature)
      }
      visit={selectedPoint && { day: selectedPoint.dayIndex, stop: selectedPoint.stopNumber }}
      trail={stationTrail}
      onClose={() => viewModel.closePoiDetail()}
      closeDirect={viewModel.listOrigin != null}
      onRemoveFromPlan={
        viewModel.canEdit ? () => viewModel.handleDelete(selectedPoi.poi_id) : undefined
      }
      removeDisabled={viewModel.visitBusy}
      onShowInPlan={() => {
        if (day) viewModel.showInPlan(selectedPoi.poi_id, day.day_index);
      }}
    />
  );
}

function TripDetailView2Part0({
  viewModel,
  sheetNoticeSlot,
}: {
  viewModel: TripDetailView2Model;
  sheetNoticeSlot: HTMLElement | null;
}) {
  const {
    trip,
    view,
    totalPoiCount,
    tripId,
    realtimeStatus,
    toggleMobilePanel,
    mobilePanelOpen,
    showRealtimeBackoffNotice,
    addDayDisabledReason,
  } = viewModel;
  const [noticeSlot, setNoticeSlot] = useState<HTMLElement | null>(null);
  return (
    <header
      className="pointer-events-none absolute left-2 right-2 top-2 z-40 space-y-2 before:fixed before:inset-0 before:-z-10 has-[[data-state=open]]:before:bg-scrim-sheet"
      aria-label="여행 작업 패널"
      data-map-popup-header=""
      data-testid="trip-top-panel"
    >
      {/* 버튼과 여백은 px로 두어, 글자를 키워도 제목이 버튼에 밀려 사라지지 않는다. */}
      <div className="@container pointer-events-auto flex h-14 items-center gap-[2px] rounded-full border border-hairline bg-canvas px-[4px] shadow-card">
        <TripListLink
          className="inline-flex size-[48px] shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface-soft"
          aria-label="여행 목록"
          title="여행 목록"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </TripListLink>
        <div className="min-w-0 flex-1 @min-[16rem]:px-[2px]">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            <h1 className="truncate text-sm font-bold text-ink">{trip.title}</h1>
            <span className="hidden shrink-0 rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs font-semibold text-muted @min-[27rem]:inline">
              {STATUS_LABEL[trip.status]}
            </span>
          </div>
          {/* 기간이 가장 필요한 정보 — 지역·상태 등은 여행 ⓘ 안으로(2026-12-12 소유자 요청). */}
          {/* 좁은 화면에서는 요일을 빼서 장소 수가 잘리지 않게 한다. */}
          <p
            className="mt-0.5 flex min-w-0 overflow-hidden whitespace-nowrap text-xs text-muted @min-[27rem]:text-sm"
            data-testid="trip-header-summary"
          >
            <span className="hidden truncate @min-[27rem]:block">
              {shortTripDateRange(trip.start_date, trip.end_date)}
            </span>
            <span className="truncate @min-[27rem]:hidden">
              {shortTripDateRange(trip.start_date, trip.end_date)
                .replace(/ \([^)]\)/g, '')
                .replace(' – ', '–')}
            </span>
            <span className="shrink-0 whitespace-pre"> · {totalPoiCount}곳</span>
          </p>
        </div>
        <TripInfoButton viewModel={viewModel} />
        <button
          type="button"
          onClick={toggleMobilePanel}
          aria-controls="trip-detail-panel"
          aria-expanded={mobilePanelOpen}
          aria-label={mobilePanelOpen ? '지도 보기' : '일정 목록 보기'}
          data-testid="trip-view-switch"
          className="focus-ring relative inline-flex h-[48px] min-w-[48px] shrink-0 items-center justify-center gap-1 rounded-full bg-ink px-[4px] text-sm font-bold text-on-primary @min-[16rem]:px-[8px] @min-[21rem]:px-[14px]"
        >
          {mobilePanelOpen ? (
            <MapIcon className="hidden h-4 w-4 @min-[22rem]:block" aria-hidden="true" />
          ) : (
            <List className="hidden h-4 w-4 @min-[22rem]:block" aria-hidden="true" />
          )}
          {mobilePanelOpen ? '지도' : '목록'}
        </button>
        <TripActions
          key={tripId}
          tripId={tripId}
          title={trip.title}
          menuOnEdit={viewModel.openTripEdit}
          canEdit={viewModel.canEdit}
          isOwner={viewModel.isOwner}
          canLeave={!!viewModel.membership}
          exportView={
            view.trip.trip_id === tripId && realtimeStatus !== 'permission-denied'
              ? view
              : undefined
          }
          profile={{ user: viewModel.user }}
          noticeSlot={mobilePanelOpen ? sheetNoticeSlot : noticeSlot}
        />
      </div>
      <div ref={setNoticeSlot} className="pointer-events-auto empty:hidden" />

      {realtimeStatus === 'permission-denied' && (
        <p
          role="alert"
          className="pointer-events-auto inline-flex flex-wrap items-center gap-2 rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text"
          data-testid="trip-realtime-permission-lost"
        >
          여행 접근 권한이 사라져 실시간 연결을 종료했습니다.
          <TripListLink className="font-semibold underline">여행 목록으로 이동</TripListLink>
        </p>
      )}
      {showRealtimeBackoffNotice && (
        <p
          role="status"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-sm bg-canvas-veil px-3 py-2 text-xs text-muted shadow-card"
          data-testid="trip-realtime-backoff-notice"
        >
          실시간 연결을 잠시 늦춰 다시 시도합니다.
        </p>
      )}
      {addDayDisabledReason && (
        <span id="trip-layer-add-disabled-reason" className="sr-only">
          {addDayDisabledReason}
        </span>
      )}
    </header>
  );
}

/** 여행 목록으로 — 데스크톱 패널의 제목 줄, 패널을 접었을 때는 지도 검색창 앞에 둔다. */
function TripListButton({ className = '' }: { className?: string }) {
  return (
    <TripListLink
      className={`focus-ring inline-flex shrink-0 items-center justify-center rounded-full bg-canvas text-ink hover:bg-surface-soft ${className}`}
      aria-label="여행 목록"
      title="여행 목록"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
    </TripListLink>
  );
}

function BrokenFeatureNotice({ count, className }: { count: number; className: string }) {
  if (count === 0) return null;
  return (
    <p
      className={`inline-flex items-center gap-1.5 rounded-sm bg-error-bg px-2 py-1 text-xs text-error-text ${className}`}
    >
      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
      정보 사용 불가 {count}곳
    </p>
  );
}

/** 실시간 연결의 권한 상실·재시도 안내(데스크톱 — 모바일은 작업 헤더가 따로 띄운다). */
function RealtimeNotices({
  viewModel,
  className,
}: {
  viewModel: TripDetailView2Model;
  className: string;
}) {
  const { realtimeStatus, showRealtimeBackoffNotice } = viewModel;
  return (
    <>
      {realtimeStatus === 'permission-denied' && (
        <p
          role="alert"
          className={`flex flex-wrap items-center gap-2 rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text ${className}`}
          data-testid="trip-realtime-permission-lost"
        >
          여행 접근 권한이 사라져 실시간 연결을 종료했습니다.
          <TripListLink className="font-semibold underline">여행 목록으로 이동</TripListLink>
        </p>
      )}
      {showRealtimeBackoffNotice && (
        <p
          role="status"
          className={`rounded-sm bg-surface-soft px-3 py-2 text-xs text-muted ${className}`}
          data-testid="trip-realtime-backoff-notice"
        >
          실시간 연결을 잠시 늦춰 다시 시도합니다. 화면 데이터는 저장된 변경 기준으로 계속
          불러옵니다.
        </p>
      )}
    </>
  );
}

/** 장소 저장 오류와 추가 결과 안내. 일정 목록과, 패널을 접었을 때의 지도 위가 같이 쓴다. */
function MutationNotice({
  viewModel,
  className = '',
}: {
  viewModel: TripDetailView2Model;
  className?: string;
}) {
  const { mutationError, addNotice } = viewModel;
  if (mutationError)
    return (
      <p
        role="alert"
        className={`rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text ${className}`}
        data-testid="poi-mutation-error"
      >
        <ErrorText>{mutationError}</ErrorText>
      </p>
    );
  if (!addNotice) return null;
  return (
    <p
      role="status"
      className={`rounded-sm bg-surface-soft px-3 py-2 text-sm text-ink ${className}`}
      data-testid="poi-add-notice"
    >
      {addNotice}
    </p>
  );
}

function CollapsedPanelNotices({ viewModel }: { viewModel: TripDetailView2Model }) {
  return (
    <>
      <RealtimeNotices viewModel={viewModel} className="mt-2 shadow-card" />
      <MutationNotice viewModel={viewModel} className="mt-2 shadow-card" />
    </>
  );
}

/** 데스크톱 패널의 고정 머리 — 제목 줄과 탭 줄. 아래 내용만 스크롤한다. */
function TripDesktopHeader({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { trip, view, totalPoiCount, openTripEdit, renderPanelTabs, tripId, realtimeStatus } =
    viewModel;
  const [noticeSlot, setNoticeSlot] = useState<HTMLElement | null>(null);
  return (
    <header
      className="shrink-0 border-b border-hairline"
      aria-label="여행 작업 패널"
      data-testid="trip-top-panel"
    >
      {/* 글자를 키우면 단추들이 다음 줄로 내려가 제목 자리를 남긴다. 자주 쓰지 않는 편집·복사·삭제는 ⋯, 연결·지역 등은 ⓘ 안에
          있다. 프로필은 맨 위 메뉴에 있다. */}
      <div className="flex flex-wrap items-center px-2 pt-2">
        <TripListButton className="size-12" />
        <div className="min-w-0 flex-[1_1_7rem] px-1">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-xl font-bold text-ink" title={trip.title}>
              {trip.title}
            </h1>
            <span className="shrink-0 rounded-sm bg-surface-soft px-2 py-0.5 text-xs font-semibold text-muted">
              {STATUS_LABEL[trip.status]}
            </span>
          </div>
          {/* 모바일과 같은 한 줄 — 지역·일수·업데이트는 여행 ⓘ에 있다(2026-12-12 후속). */}
          <p className="truncate text-sm text-muted" data-testid="trip-header-summary">
            {shortTripDateRange(trip.start_date, trip.end_date)} · {totalPoiCount}곳
          </p>
        </div>
        <div className="ml-auto flex items-center">
          <TripInfoButton viewModel={viewModel} />
          {view.trip.trip_id === tripId && realtimeStatus !== 'permission-denied' && (
            <TripExportButton key={tripId} view={view} compact />
          )}
          <TripActions
            key={tripId}
            tripId={tripId}
            title={trip.title}
            menuOnEdit={openTripEdit}
            canEdit={viewModel.canEdit}
            isOwner={viewModel.isOwner}
            canLeave={!!viewModel.membership}
            noticeSlot={noticeSlot}
          />
        </div>
      </div>
      <div ref={setNoticeSlot} className="px-3 pt-1 empty:hidden" />
      <div className="mt-1 flex overflow-x-auto px-2" role="tablist" aria-label="여행 작업 탭">
        {renderPanelTabs()}
      </div>
      <BrokenFeatureNotice count={view.broken_feature_count} className="mx-3 my-2" />
      <RealtimeNotices viewModel={viewModel} className="mx-3 my-2" />
    </header>
  );
}

interface SheetNoticeProps {
  viewModel: TripDetailView2Model;
  /** 여행 메뉴의 안내가 들어갈 자리. */
  noticeSlotRef: (element: HTMLElement | null) => void;
}

function TripDetailView2Part3({ viewModel, noticeSlotRef }: SheetNoticeProps) {
  const { mobilePanelExpanded, setMobilePanelExpanded, trip, renderPanelTabs, view } = viewModel;
  return (
    <div
      data-sheet-grab=""
      className="relative shrink-0 touch-none border-b border-hairline bg-canvas px-1 pt-3"
    >
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-1.5 h-1 w-8 -translate-x-1/2 rounded-full bg-border-strong"
      />
      {/* 탭과 펼치기만 둔다 — 기간, ⓘ, ⋯는 위 작업 헤더가, 일자 추가는 일자 목록 끝 줄이 맡는다(2026-12-12 소유자 요청).
          목록을 닫는 것은 위 작업 헤더의 "지도" 단추와 같은 동작이라 여기서 뺐다(2026-12-31 시안). */}
      <div className="flex items-center" data-testid="trip-panel-sheet-header">
        <span className="sr-only">{trip.title}</span>
        <div
          className="flex min-w-0 flex-1 touch-pan-x overflow-x-auto max-[375px]:[&>button]:px-1"
          role="tablist"
          aria-label="여행 작업 탭"
        >
          {renderPanelTabs()}
        </div>
        <button
          type="button"
          onClick={() => setMobilePanelExpanded((expanded) => !expanded)}
          aria-label={mobilePanelExpanded ? '패널 줄이기' : '패널 펼치기'}
          data-testid="trip-panel-expand"
          className="focus-ring inline-flex size-12 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-soft hover:text-ink"
        >
          {mobilePanelExpanded ? (
            <ChevronDown className="h-5 w-5" aria-hidden="true" />
          ) : (
            <ChevronUp className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>
      <div ref={noticeSlotRef} className="empty:hidden" />
      <BrokenFeatureNotice count={view.broken_feature_count} className="mb-2" />
    </div>
  );
}

/** 여행 ⓘ — 실시간 연결·접속 인원과 기간·지역 등 자주 보지 않는 정보를 모은다(2026-12-12 소유자 요청 4). */
function TripInfoButton({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    trip,
    view,
    realtimeLabel,
    onlinePresence,
    realtimeDetail,
    realtimeStatus,
    realtimeClientRef,
  } = viewModel;
  const viewingDays = onlinePresence
    .map((entry) => entry.viewingDay)
    .filter((day): day is number => day != null);
  return (
    <InfoPopoverButton
      label="여행 정보"
      dotClassName={REALTIME_STATUS_DOT[realtimeStatus]}
      testId="trip-info"
      contentTestId="trip-info-popover"
    >
      <div className="space-y-3 text-sm">
        <div>
          <p
            className="flex flex-wrap items-center gap-1.5 font-semibold text-ink"
            data-testid="trip-realtime-status"
          >
            <span
              aria-hidden="true"
              className={`size-2.5 rounded-full ${REALTIME_STATUS_DOT[realtimeStatus]}`}
            />
            실시간 {realtimeLabel}
            <span className="font-normal text-muted">· 접속 {onlinePresence.length}명</span>
          </p>
          {realtimeDetail && <p className="mt-1 text-muted">{realtimeDetail}</p>}
          {viewingDays.length > 0 && (
            <p className="mt-1 text-muted">보는 일자 {viewingDays.join(', ')}</p>
          )}
          {(realtimeStatus === 'closed' || realtimeStatus === 'error') && (
            <button
              type="button"
              onClick={() => realtimeClientRef.current?.reconnect()}
              className="mt-2 inline-flex min-h-12 items-center gap-1.5 rounded-full bg-surface-strong px-2.5 text-sm font-semibold text-ink hover:bg-hairline"
              data-testid="trip-realtime-reconnect"
            >
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              다시 연결
            </button>
          )}
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t border-hairline pt-3">
          <dt className="text-muted">기간</dt>
          <dd className="text-right text-ink">
            {shortTripDateRange(trip.start_date, trip.end_date)}
          </dd>
          <dt className="text-muted">일수</dt>
          <dd className="text-right text-ink">
            {view.days.length}일 / 최대 {MAX_TRIP_DAYS}일
          </dd>
          <dt className="text-muted">지역</dt>
          <dd className="truncate text-right text-ink">
            {trip.region_hint ?? trip.primary_region_code ?? '지역 미정'}
          </dd>
          <dt className="text-muted">상태</dt>
          <dd className="text-right text-ink">{STATUS_LABEL[trip.status]}</dd>
          <dt className="text-muted">업데이트</dt>
          <dd className="text-right text-ink">{formatTripDate(trip.updated_at)}</dd>
        </dl>
      </div>
    </InfoPopoverButton>
  );
}

/**
 * 일자 목록 끝의 "+ N일차 추가" 줄 — 새 일자가 생기는 자리에 둔다. 상한(7일)에 닿으면 회색으로 두고,
 * 눌렀을 때 이유를 잠깐 보인다(disabled 대신 aria-disabled라 눌러서 안내를 볼 수 있다, 소유자 요청 7).
 */
function TripAddDayRow({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { handleAddDay, canAddDay, addDayLabel, addDayDisabledReason, busy, view } = viewModel;
  const [hint, setHint] = useState<string | null>(null);
  const hintRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (!hint) return;
    // 목록 끝이라 안내가 화면 밖에 뜰 수 있다 — 보이는 자리로 당긴다.
    hintRef.current?.scrollIntoView?.({ block: 'nearest' });
    const timer = window.setTimeout(() => setHint(null), 3000);
    return () => window.clearTimeout(timer);
  }, [hint]);
  const blocked = !canAddDay;
  return (
    <div>
      <button
        type="button"
        onClick={() => (blocked ? setHint(addDayDisabledReason) : handleAddDay())}
        aria-disabled={blocked || undefined}
        {...pendingProps(busy)}
        aria-describedby={hint ? 'trip-add-day-hint' : undefined}
        className={
          'flex min-h-12 w-full items-center gap-2 rounded-md px-4 text-left text-base font-medium aria-busy:cursor-wait ' +
          (blocked ? 'cursor-not-allowed text-muted opacity-60' : 'text-ink hover:bg-surface-soft')
        }
        data-testid="trip-add-day"
      >
        <Plus className="h-5 w-5" aria-hidden="true" />
        {addDayLabel}
        {/* 상한 전에 만든 7일 넘는 여행은 "10/7일"이 되므로 세지 않는다. */}
        {view.days.length <= MAX_TRIP_DAYS && (
          <span className="ml-auto text-sm text-muted">
            {view.days.length}/{MAX_TRIP_DAYS}일
          </span>
        )}
      </button>
      {hint && (
        <p
          ref={hintRef}
          id="trip-add-day-hint"
          role="status"
          className="mx-4 mb-3 rounded-sm bg-surface-soft px-3 py-2 text-sm text-ink"
          data-testid="trip-add-day-hint"
        >
          {hint}
        </p>
      )}
    </div>
  );
}

function TripDetailView2Part4({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { selectedDay, tripId, selectedPoi } = viewModel;
  return (
    <div id="trip-panel-files" role="tabpanel" aria-label="파일" className="space-y-4 p-4 md:p-5">
      {selectedDay && (
        <TripAttachments
          key={`day-${selectedDay.day_index}-${viewModel.attachmentKeys[selectedDay.day_index] ?? ''}`}
          readOnly={!viewModel.canEdit}
          tripId={tripId}
          dayIndex={selectedDay.day_index}
          title={`${selectedDay.day_index}일차 파일`}
        />
      )}
      {selectedPoi && (
        <TripAttachments
          key={selectedPoi.poi_id}
          readOnly={!viewModel.canEdit}
          tripId={tripId}
          poiId={selectedPoi.poi_id}
          onChanged={viewModel.onVisitAttachmentsChanged}
          title={`${selectedPoi.title ?? '선택 장소'} 파일`}
        />
      )}
      <TripAttachments
        key={viewModel.attachmentKeys.trip}
        readOnly={!viewModel.canEdit}
        tripId={tripId}
      />
    </div>
  );
}

/**
 * 일정 패널의 장소 옮기기 배선 — 끌어 놓기 상태(일자 사이 포함)와 손잡이 키보드 한 칸 이동.
 * 키보드 이동 뒤에는 옮긴 장소의 손잡이로 초점을 돌려주고, 다른 일자로 넘어가면 그 일자를 펼친다.
 */
function useTripPlanPoiMoves(viewModel: TripDetailView2Model) {
  const { visitBusy: busy, handleMovePoi, focusDays, selectedDayIndex, view } = viewModel;
  const dayOrders = view.days.map((day) => ({
    dayIndex: day.day_index,
    poiIds: day.pois.map((p) => p.poi_id),
  }));
  // 끌어 놓기·키보드 이동 결과를 늘 있는 live region 하나로 알린다(접힌 일자로 간 안내 문단은 새로 생겨
  // 읽히지 않을 수 있다 — 리뷰).
  const [moveAnnouncement, setAnnouncementText] = useState('');
  // 같은 문장을 두 번 알려도(경계에서 같은 키 두 번) 낭독기가 다시 읽도록 끝에 보이지 않는 공백을 번갈아 붙인다.
  const setMoveAnnouncement = (text: string) =>
    setAnnouncementText((current) => (current === text ? `${text}\u00a0` : text));
  const announce = (source: PoiDragSource, target: PoiMoveTarget, outcome: PoiMoveOutcome) => {
    if (outcome === 'noop') return;
    const poi = view.days.flatMap((day) => day.pois).find((p) => p.poi_id === source.poiId);
    const title = poi?.title ?? poi?.feature_id ?? '장소';
    const position = poiPositionAfterMove(dayOrders, source.poiId, target);
    const toDay = view.days.find((day) => day.day_index === target.dayIndex);
    if (outcome === 'failed') {
      setMoveAnnouncement(`'${title}'을(를) 옮기지 못했습니다.`);
    } else if (position) {
      const dayLabel = toDay?.title ?? `${position.dayIndex}일차`;
      setMoveAnnouncement(`'${title}' — ${dayLabel} ${position.position}번째로 옮겼습니다.`);
    }
  };
  const moveAndAnnounce = (source: PoiDragSource, target: PoiMoveTarget) =>
    handleMovePoi(source, target).then((outcome) => {
      // 드래그·메뉴·키보드 모두 저장된 목적지를 목록과 지도에서 함께 보여 준다.
      if (outcome === 'moved') focusDays(target.dayIndex);
      announce(source, target, outcome);
      return outcome;
    });
  const drag = usePoiDrag((source, target) => void moveAndAnnounce(source, target));
  const dndEnabled = !busy && viewModel.canEdit;
  const lift = usePoiTouchDrag({
    enabled: dndEnabled,
    containerRef: viewModel.dayListRef,
    drag,
    dayOrders,
    onMove: (source, target) => void moveAndAnnounce(source, target),
  });
  const handleMoveDay = (poiId: string, dayIndex: number) => {
    const from = dayOrders.find((day) => day.poiIds.includes(poiId));
    if (from)
      void moveAndAnnounce({ poiId, dayIndex: from.dayIndex }, { dayIndex, beforePoiId: null });
  };
  const gripHintId = useId();
  // 키보드 한 칸 이동 뒤 초점을 그 장소 줄로 돌려준다 — 다른 일자로 가면 줄이 다른 목록에 새로 그려져
  // 초점이 body로 떨어지기 때문이다. 사용자가 그 사이 다른 곳(검색창 등)에 초점을 두었으면 빼앗지 않고,
  // 한 번 시도한 뒤에는 잊는다(나중 재조회가 초점을 가져가지 않게).
  const pendingGripFocus = useRef<string | null>(null);
  const [gripFocusRequest, setGripFocusRequest] = useState(0);
  useEffect(() => {
    const poiId = pendingGripFocus.current;
    if (poiId == null || busy) return;
    pendingGripFocus.current = null;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    document.querySelector<HTMLElement>(`[data-poi-grip="${CSS.escape(poiId)}"]`)?.focus();
  }, [gripFocusRequest, busy, view, selectedDayIndex]);
  const handleStepMove = (poiId: string, direction: 'up' | 'down') => {
    const target = poiStepMoveTarget(dayOrders, poiId, direction);
    const from = dayOrders.find((day) => day.poiIds.includes(poiId));
    if (!from) return;
    if (!target) {
      setMoveAnnouncement(
        direction === 'up' ? '첫 일자의 첫 장소입니다.' : '마지막 일자의 마지막 장소입니다.',
      );
      return;
    }
    void moveAndAnnounce({ poiId, dayIndex: from.dayIndex }, target).then(() => {
      pendingGripFocus.current = poiId;
      setGripFocusRequest((value) => value + 1);
    });
  };
  return {
    drag,
    lift,
    dndEnabled,
    dayOrders,
    gripHintId,
    handleStepMove,
    handleMoveDay,
    moveAnnouncement,
  };
}

/** 끄는 중의 떠 있는 줄과 안내 문구. */
function LiftedPoi({
  lift,
  drag,
  dayOrders,
  days,
}: {
  lift: PoiLift;
  drag: PoiDrag;
  dayOrders: PoiDayOrder[];
  days: TripViewDay[];
}) {
  const from = days.find((day) => day.day_index === lift.dayIndex);
  const poi = from?.pois.find((item) => item.poi_id === lift.poiId);
  if (!from || !poi) return null;
  const color = poi.display_marker_color ?? poi.marker_color;
  const target = drag.target;
  const to = days.find((day) => day.day_index === target?.dayIndex);
  const otherDay = to != null && to.day_index !== lift.dayIndex;
  const place = target && poiPositionAfterMove(dayOrders, lift.poiId, target);
  const order = dayOrders.find((day) => day.dayIndex === lift.dayIndex)!;
  let message = '여기서 놓으면 옮기지 않아요';
  if (target && place) {
    const date = to && tripDayMonthDay(to.effective_date ?? to.date);
    if (otherDay) message = `${date ?? `${target.dayIndex}일차`} ${place.position}번째로 옮기기`;
    else if (isNoopPoiMove(lift.poiId, order, target)) message = '지금 자리예요';
    else message = `${place.position}번째로 옮기기`;
  }
  return (
    <PoiDragLayer
      lift={lift}
      title={poi.title ?? '장소'}
      number={from.pois.indexOf(poi) + 1}
      color={paletteHex(color)}
      labelColor={paletteLabelColor(color)}
      message={message}
      otherDay={otherDay}
    />
  );
}

/** 날짜 한 줄 — 지도 표시, 날짜, 파일, ⋯. */
function TripDayHeading({
  viewModel,
  day,
  active,
  visible,
  onOptimize,
}: {
  viewModel: TripDetailView2Model;
  day: TripViewDay;
  active: boolean;
  visible: boolean;
  onOptimize: () => void;
}) {
  const {
    busy,
    cancelDayUpdate,
    focusDays,
    handleAddDay,
    handleDeleteDay,
    handleUpdateDay,
    toggleDayVisibility,
    tripId,
    visibleLayerCount,
    mobileWebLayout,
  } = viewModel;
  const dayLabel = day.title ?? `${day.day_index}일차`;
  // 날짜가 이미 빨강이라 "공휴일 ·" 접두 없이 이름만(예: 기독탄신일).
  const dayHolidayNames = Array.from(
    new Set(day.holidays.map((holiday) => holiday.name).filter(Boolean)),
  ).join(', ');
  return (
    <TripAttachmentsDisclosure
      key={viewModel.attachmentKeys[day.day_index]}
      readOnly={!viewModel.canEdit}
      tripId={tripId}
      dayIndex={day.day_index}
      title={`${day.day_index}일차 파일`}
    >
      {({ trigger: dayFilesTrigger, panel: dayFilesPanel }) => (
        <div className="flex items-start py-1 pr-1">
          <label className="flex size-12 shrink-0 cursor-pointer items-center justify-center">
            <input
              type="checkbox"
              checked={visible}
              onChange={() => toggleDayVisibility(day.day_index)}
              disabled={visible && visibleLayerCount <= 1}
              aria-label={`${dayLabel} 지도 표시`}
              className="checkbox"
            />
          </label>
          <div className="min-w-0 flex-1">
            {/* 글자를 키워 날짜 옆에 자리가 없으면 버튼들이 아랫줄로 내려간다. */}
            <div className="flex flex-wrap items-center">
              {/* 날짜(요일)를 크게, 그 아래 n일차 — 장소 수·표시 상태 글자는 뺐다
                  (2026-12-12 소유자 요청 1·2: 공휴일·주말 날짜는 빨강). */}
              <button
                type="button"
                role="tab"
                // 보이는 날짜를 이름에 포함한다(WCAG 2.5.3) — '12월 25일 (금) 3일차'.
                aria-label={[
                  tripDayHeadingText(day.effective_date ?? day.date),
                  dayLabel,
                  dayHolidayNames,
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-selected={active}
                onClick={() => focusDays(day.day_index)}
                className="focus-ring min-h-12 min-w-0 flex-auto rounded-sm py-1 text-left text-ink"
              >
                {/* 큰 날짜(요일)와 n일차. 휴대전화는 두 줄, 데스크톱은 한 줄이다. 특일 이름은 n일차 옆에 적는다. */}
                {(day.effective_date ?? day.date) ? (
                  <span
                    className={
                      mobileWebLayout
                        ? 'flex min-w-0 flex-col'
                        : 'flex min-w-0 flex-wrap items-baseline gap-x-2'
                    }
                  >
                    <span className="shrink-0 text-base font-bold leading-snug">
                      {/* ADR-055: date는 override-only → effective_date 표시. */}
                      <TripDayDateLabel
                        value={day.effective_date ?? day.date}
                        holidays={day.holidays}
                        heading
                      />
                    </span>
                    {/* 'n일차'가 들어갈 폭에서 늘려, 긴 제목이 버튼들을 아랫줄로 밀지 않게 한다. */}
                    <span
                      className={[
                        'text-sm text-muted',
                        mobileWebLayout ? '' : 'w-0 min-w-12 flex-1',
                        // 공휴일 이름은 여기에만 있어 자르지 않고 줄을 바꾼다.
                        dayHolidayNames ? 'break-keep wrap-anywhere' : 'truncate',
                      ].join(' ')}
                    >
                      {dayLabel}
                      {dayHolidayNames && (
                        <span className="text-error-text" data-testid="trip-day-holiday">
                          {' · '}
                          {dayHolidayNames}
                        </span>
                      )}
                    </span>
                  </span>
                ) : (
                  <span className="block w-0 min-w-full truncate text-base font-bold leading-snug">
                    {dayLabel}
                  </span>
                )}
                {day.out_of_range && (
                  <span
                    className="mt-1 inline-flex w-fit items-center gap-1 rounded-sm bg-error-bg px-1.5 py-0.5 text-xs font-semibold text-error-text"
                    data-testid="trip-day-out-of-range"
                    title="이 일자의 날짜가 여행 기간을 벗어났습니다."
                  >
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    기간 벗어남
                  </span>
                )}
              </button>
              <div className="ml-auto flex flex-wrap items-center">
                {!viewModel.canEdit && dayFilesTrigger}
                {viewModel.canEdit && (
                  <TripDayControls
                    selectedDay={day}
                    onAdd={handleAddDay}
                    onUpdate={handleUpdateDay}
                    onDelete={handleDeleteDay}
                    showAdd={false}
                    busy={busy}
                    onCancelBusy={cancelDayUpdate}
                    leading={dayFilesTrigger}
                    menu
                    optimize={{
                      onOpen: onOptimize,
                      reason: day.pois.length < 3 ? '장소가 3곳부터 쓸 수 있어요' : null,
                    }}
                  />
                )}
              </div>
            </div>
            {/* 일자 파일은 날짜 편집 아이콘 옆 버튼으로 열고, 날짜 바로 아래에 펼친다(소유자 요청 12). */}
            {dayFilesPanel && (
              <div className="mt-2" data-testid="trip-day-files">
                {dayFilesPanel}
              </div>
            )}
          </div>
        </div>
      )}
    </TripAttachmentsDisclosure>
  );
}

function TripPlanPanel({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    dayListRef,
    editingPoiId,
    getSearchBias,
    handleAddPlace,
    handleDelete,
    handleEditPoi,
    mobileWebLayout,
    savingPoiId,
    selectedDayIndex,
    selectedPoiId,
    toggleEditor,
    focusDays,
    tripId,
    view,
    visibleDayIndexes,
    visibleLayerCount,
  } = viewModel;
  const {
    drag,
    lift,
    dndEnabled,
    dayOrders,
    gripHintId,
    handleStepMove,
    handleMoveDay,
    moveAnnouncement,
  } = useTripPlanPoiMoves(viewModel);
  // 좁은 창과 태블릿에서도 마우스를 쓰면 HTML 드래그를 지원한다.
  const hasMouse = useMediaQuery('(any-pointer: fine)');
  const [optimizeDayIndex, setOptimizeDayIndex] = useState<number | null>(null);
  const car = useTripCar(viewModel.user, view.days);
  const [chargerRegion, setChargerRegion] = useState<string | null>(null);
  const findForCar = (day: TripViewDay, target: 'ev' | 'fuel') => {
    if (target === 'ev') return setChargerRegion(dayRegion(day));
    const fuel = carFuelUrl(window.location.origin, day, primaryCar(car)?.fuel_type ?? null);
    if (fuel) window.open(fuel, '_blank', 'noopener');
    else viewModel.showFuelStations(day.day_index);
  };
  const optimizeDay = view.days.find((day) => day.day_index === optimizeDayIndex);
  const { planBusyRef, reloadQuietly } = viewModel;
  const planBusy = drag.source != null || optimizeDay != null;
  useEffect(() => {
    planBusyRef.current = planBusy;
    return () => {
      planBusyRef.current = false;
    };
  }, [planBusy, planBusyRef]);
  return (
    <div
      id="trip-panel-plan"
      role="tabpanel"
      aria-label="일정"
      className={mobileWebLayout ? 'space-y-3 p-3' : 'space-y-4 p-4 md:p-5'}
    >
      {/* 일자 추가는 일자 목록 끝 줄 1곳이다(2026-12-12) — 상한 안내는 그 줄을 눌렀을 때 보인다. */}

      <section
        ref={dayListRef}
        tabIndex={-1}
        className="space-y-3 outline-hidden"
        aria-label="일자 목록"
        data-testid="trip-layer-list"
      >
        {/* 장소 줄 버튼의 옮기기 설명 — 패널에 한 번만 둔다(aria-describedby). */}
        <p id={gripHintId} className="sr-only">
          Alt와 위·아래 화살표로 한 칸씩 옮기고, 첫 장소와 마지막 장소는 이전·다음 일자로
          넘어갑니다. 끌어서 같은 일자나 다른 일자로 옮길 수도 있습니다.
        </p>
        <p role="status" aria-live="polite" className="sr-only" data-testid="trip-poi-move-status">
          {moveAnnouncement}
        </p>
        {view.days.length > 1 && visibleLayerCount < view.days.length && (
          <button
            type="button"
            onClick={() => focusDays(null)}
            className="focus-ring min-h-12 rounded-full bg-surface-strong px-5 text-sm font-semibold text-ink hover:bg-hairline"
          >
            전체 일정 보기
          </button>
        )}
        {view.days.length > 0 && (
          <div className="space-y-1" role="tablist" aria-label="일자 목록">
            {view.days.map((day) => {
              const active = day.day_index === selectedDayIndex;
              const visible = visibleDayIndexes.size === 0 || visibleDayIndexes.has(day.day_index);
              const dayOrder = dayOrders.find((order) => order.dayIndex === day.day_index)!;
              // 일자 전체가 놓을 자리다(접힌 일자 줄·빈 일자 포함) — 행 위가 아니면 그 일자 맨 끝.
              const appendTarget = { dayIndex: day.day_index, beforePoiId: null };
              const dropHere =
                drag.source != null &&
                drag.target?.dayIndex === day.day_index &&
                !isNoopPoiMove(drag.source.poiId, dayOrder, drag.target);
              // 펼친 일자 안 순서 변경은 행 사이 선만으로 충분하다 — 일자 테두리는 다른 일자에서 올 때·접힌 일자만.
              const outlineDay = dropHere && (!active || drag.source?.dayIndex !== day.day_index);
              // 고른 날짜와 고르지 않은 날짜의 줄은 같다 — 고른 날짜는 바탕과 검색창으로 구분한다.
              return (
                <article
                  key={day.day_index}
                  data-testid="trip-day-row"
                  data-day-index={day.day_index}
                  data-day-selected={active}
                  data-drop-target={outlineDay ? 'true' : undefined}
                  onDragOver={dndEnabled ? (event) => drag.over(appendTarget, event) : undefined}
                  onDragLeave={dndEnabled ? (event) => drag.leave(day.day_index, event) : undefined}
                  onDrop={dndEnabled ? (event) => drag.drop(appendTarget, event) : undefined}
                  // 선택한 날짜는 옅은 바탕, 놓을 날짜는 사방 테두리로 구별한다.
                  className={
                    outlineDay
                      ? 'rounded-md bg-surface-soft outline-2 -outline-offset-2 outline-primary'
                      : active
                        ? 'rounded-md bg-primary-tint'
                        : 'rounded-md'
                  }
                >
                  <TripDayHeading
                    viewModel={viewModel}
                    day={day}
                    active={active}
                    visible={visible}
                    onOptimize={() => setOptimizeDayIndex(day.day_index)}
                  />

                  <div className={active ? 'space-y-3 px-3 pb-3' : 'px-3 pb-2'}>
                    {car && (
                      <TripDayCar
                        car={car}
                        day={day}
                        days={view.days}
                        onFind={(target) => findForCar(day, target)}
                      />
                    )}
                    {active && day.note && (
                      <p
                        className="whitespace-pre-wrap break-words text-sm text-body"
                        data-testid="trip-day-note"
                      >
                        {day.note}
                      </p>
                    )}
                    {viewModel.canEdit && active && (
                      <MapSearchBox
                        placeholder={daySearchLabel(day.day_index)}
                        onSelect={(result) => handleAddPlace(result)}
                        getBias={getSearchBias}
                      />
                    )}
                    {active && <MutationNotice viewModel={viewModel} />}
                    <DayAlertCheck
                      check={view.alert_check}
                      days={view.days}
                      dayIndex={day.day_index}
                    />
                    {/* 고른 날짜와 고르지 않은 날짜의 줄은 같다 — 고른 날짜는 바탕과 검색창으로 구분한다. */}
                    <TripPoiList
                      pois={day.pois}
                      dayIndex={day.day_index}
                      selectedPoiId={selectedPoiId ?? viewModel.recentPoiId}
                      onSelectPoi={viewModel.openFromList}
                      tripId={tripId}
                      dayDate={day.effective_date ?? day.date}
                      readOnlyAttachments={!viewModel.canEdit}
                      showInlineAttachments
                      loadMissingAttachments={active}
                      onAttachmentsChanged={viewModel.onVisitAttachmentsChanged}
                      showVisitInfo={active}
                      isHoliday={day.holidays.length > 0}
                      dayWeatherCards={viewModel.weatherCardsByPoiId}
                      showSunTimes
                      compact={mobileWebLayout}
                      editable={dndEnabled}
                      drag={drag}
                      nativeDrag={!mobileWebLayout || hasMouse}
                      onMoveDay={handleMoveDay}
                      onStepMove={handleStepMove}
                      gripHintId={gripHintId}
                      onEditPoi={handleEditPoi}
                      dayOptions={view.days.map((day) => ({
                        day_index: day.day_index,
                        title: day.title,
                      }))}
                      onDelete={handleDelete}
                      savingPoiId={savingPoiId}
                      editingPoiId={viewModel.canEdit ? editingPoiId : null}
                      onEditToggle={toggleEditor}
                    />
                    {viewModel.canEdit && active && day.pois.length > 0 && (
                      <p className="text-xs text-muted">
                        손잡이를 끌거나 점 세 개 메뉴에서 순서와 날짜를 바꿉니다.
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {viewModel.canEdit && <TripAddDayRow viewModel={viewModel} />}
      </section>
      {lift && <LiftedPoi lift={lift} drag={drag} dayOrders={dayOrders} days={view.days} />}
      {chargerRegion != null && (
        <MobilitySearch
          initial={{ dataset: 'ev', q: chargerRegion }}
          onClose={() => setChargerRegion(null)}
        />
      )}
      {viewModel.canEdit && optimizeDay && (
        <TripDayOptimizeDialog
          tripId={tripId}
          dayIndex={optimizeDay.day_index}
          dayLabel={[
            tripDayHeadingText(optimizeDay.effective_date ?? optimizeDay.date),
            optimizeDay.title ?? `${optimizeDay.day_index}일차`,
          ]
            .filter(Boolean)
            .join(' · ')}
          pois={optimizeDay.pois}
          onClose={() => setOptimizeDayIndex(null)}
          onRefresh={reloadQuietly}
        />
      )}
    </div>
  );
}

function TripSettingsDialog({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { busy, cancelTripEditAndClose, closeTripEdit, handleEditTrip, trip, tripEditError } =
    viewModel;
  return (
    <TripEditDialog
      trip={trip}
      saving={busy}
      error={tripEditError}
      onSave={handleEditTrip}
      onClose={closeTripEdit}
      onCancelBusy={cancelTripEditAndClose}
    />
  );
}

function ManualSearchDialog({
  result,
  onClose,
  onAdd,
}: {
  result: PlaceSearchResult;
  onClose: () => void;
  onAdd: (result: PlaceSearchResult, fields: ManualFields) => void;
}) {
  const [fields, setFields] = useState(emptyManualFields);
  return (
    <Dialog
      open
      onClose={onClose}
      title="장소 추가"
      description={result.name}
      size="sm"
      unsaved={!!(fields.note.trim() || fields.category || fields.isPrivate)}
      testId="search-place-dialog"
      footer={(requestClose) => (
        <>
          <Button variant="secondary" size="sm" onClick={requestClose}>
            취소
          </Button>
          <Button
            size="sm"
            onClick={() => {
              onClose();
              onAdd(result, fields);
            }}
          >
            추가
          </Button>
        </>
      )}
    >
      <ManualPlaceFields value={fields} onChange={setFields} />
    </Dialog>
  );
}

function ManualPlaceDialog({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    busy,
    handleCreateManualPoi,
    manualPoiCoord,
    manualPoiError,
    selectedDay,
    setManualPoiCoord,
    setManualPoiError,
  } = viewModel;
  if (!manualPoiCoord || !selectedDay) return null;
  return (
    <TripManualPoiDialog
      coord={manualPoiCoord}
      dayLabel={selectedDay.title ?? `${selectedDay.day_index}일차`}
      saving={busy}
      error={manualPoiError}
      onClose={() => {
        setManualPoiError(null);
        setManualPoiCoord(null);
      }}
      onCreate={handleCreateManualPoi}
    />
  );
}

function TripConflictDialog({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    busy,
    conflict,
    conflictError,
    handleApplyConflict,
    handleKeepEditingConflict,
    handleUseServerConflict,
    tripId,
  } = viewModel;
  if (!conflict) return null;
  return (
    <ConflictDialog
      key={`${conflict.target}-${conflict.target === 'poi' ? conflict.poiId : tripId}-${conflict.version}`}
      title={conflict.target === 'trip' ? '여행 정보 충돌' : `${conflict.title} 편집 충돌`}
      description="다른 변경이 먼저 저장되었습니다. 각 필드에서 서버 값 또는 내 값을 고른 뒤 저장할 수 있습니다."
      fields={conflict.fields}
      saving={busy}
      error={conflictError}
      onApply={handleApplyConflict}
      onUseServer={handleUseServerConflict}
      onKeepEditing={handleKeepEditingConflict}
    />
  );
}

function DeletePoiDialog({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { busy, confirmDeletePoi, poiDeleteConfirm, poiDeleteReturnRef, setPoiDeleteConfirm } =
    viewModel;
  return (
    <ConfirmDialog
      open={poiDeleteConfirm != null}
      tone="danger"
      title="이 장소를 일정에서 삭제할까요?"
      description={
        poiDeleteConfirm && (
          <>
            <strong className="block wrap-anywhere text-ink">
              {poiDeleteConfirm.dayIndex}일차 · {poiDeleteConfirm.stop}번째 방문 ·{' '}
              {poiDeleteConfirm.name}
            </strong>
            이 일정에서 메모와 첨부 파일도 함께 사라지며 되돌릴 수 없습니다. 원본 장소와 다른
            여행에는 영향이 없습니다.
          </>
        )
      }
      confirmLabel={viewModel.poiDeleteNeedsReload ? '일정 다시 불러오기' : '일정에서 삭제'}
      busy={busy}
      onConfirm={confirmDeletePoi}
      onCancel={() => setPoiDeleteConfirm(null)}
      returnFocusRef={poiDeleteReturnRef}
      testId="poi-delete-confirm"
    >
      {viewModel.poiDeleteError && (
        <p role="alert" className="text-error-text">
          <ErrorText>{viewModel.poiDeleteError}</ErrorText>
          {viewModel.poiDeleteNeedsReload && ' 최신 일정을 불러오지 못했습니다.'}
        </p>
      )}
    </ConfirmDialog>
  );
}

function DeleteTripDayDialog({ viewModel }: { viewModel: TripDetailView2Model }) {
  const {
    busy,
    confirmForceDeleteDay,
    dayDeleteConfirm,
    dayDeleteTriggerRef,
    setDayDeleteConfirm,
  } = viewModel;
  if (!dayDeleteConfirm) return null;
  return (
    <ConfirmDialog
      open={dayDeleteConfirm != null}
      tone="danger"
      title={`${dayDeleteConfirm?.dayIndex ?? ''}일차를 삭제할까요?`}
      description={
        dayDeleteConfirm
          ? `이 일자에는 POI ${dayDeleteConfirm.poiCount}곳이 있습니다. 삭제하면 함께 제거되며 되돌릴 수 없습니다.`
          : undefined
      }
      confirmLabel="일자와 POI 삭제"
      cancelLabel="취소"
      busy={busy}
      onConfirm={confirmForceDeleteDay}
      onCancel={() => setDayDeleteConfirm(null)}
      // 트리거(일자 삭제)는 busy로 disabled된 채 이 다이얼로그가 열리므로 직전 포커스가 body다.
      // 닫힐 때 돌아갈 자리를 명시한다(T-315 3차 리뷰).
      returnFocusRef={dayDeleteTriggerRef}
      testId="day-delete-confirm"
    />
  );
}

/** 여행 목록 시트를 손가락으로 밀어 펼치고 닫는다. 돌려주는 함수를 시트의 ref로 쓴다. */
function usePlanSheetSwipe(viewModel: TripDetailView2Model) {
  const {
    closeMobilePanel,
    mobilePanelOpen,
    mobilePanelExpanded,
    setMobilePanelExpanded,
    mobileWebLayout,
  } = viewModel;
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  useSheetSwipe({
    sheet,
    scrollSelector: '[data-testid="trip-detail-panel-scroll"]',
    enabled: mobileWebLayout && mobilePanelOpen,
    expanded: mobilePanelExpanded,
    fullHeight: () => (sheet?.parentElement?.clientHeight ?? window.innerHeight) - 64,
    onExpand: () => setMobilePanelExpanded(true),
    onClose: closeMobilePanel,
    // 장소를 끄는 손잡이는 시트를 밀지 않는다.
    ignore: '[data-poi-drag-handle]',
  });
  return setSheet;
}

/** 고른 탭의 내용. */
function TripPanelContent({ viewModel }: { viewModel: TripDetailView2Model }) {
  const { activePanel, commentsRevision, companions, reload, tripId, view } = viewModel;
  return (
    <>
      {activePanel === 'plan' && <TripPlanPanel viewModel={viewModel} />}

      {activePanel === 'files' && <TripDetailView2Part4 viewModel={viewModel} />}

      {activePanel === 'share' && (
        <div
          id="trip-panel-share"
          role="tabpanel"
          aria-label="공유"
          className="space-y-4 p-4 md:p-5"
        >
          <TripSharing
            key={tripId}
            tripId={tripId}
            shareLinks={view.share_links}
            onChanged={reload}
          />
          <TripTelegramTargets
            tripId={tripId}
            tripTitle={view.trip.title}
            startDate={view.trip.start_date ?? undefined}
            endDate={view.trip.end_date ?? undefined}
            dayIndexes={view.days.map((day) => day.day_index)}
          />
        </div>
      )}

      {activePanel === 'people' && (
        <div
          id="trip-panel-people"
          role="tabpanel"
          aria-label="동행"
          className="space-y-4 p-4 md:p-5"
        >
          <TripCompanions
            key={tripId}
            isOwner={viewModel.isOwner}
            myId={viewModel.membership?.companion_id}
            tripId={tripId}
            companions={companions}
            onChanged={reload}
          />
        </div>
      )}

      {activePanel === 'comments' && (
        <div
          id="trip-panel-comments"
          role="tabpanel"
          aria-label="댓글"
          className="space-y-4 p-4 md:p-5"
        >
          <TripComments
            tripId={tripId}
            ownerUserId={view.trip.owner_user_id}
            refreshKey={commentsRevision}
          />
        </div>
      )}
    </>
  );
}

function TripSidePanel({ viewModel, noticeSlotRef }: SheetNoticeProps) {
  const {
    detailPanelClassName,
    mobileWebLayout,
    panelScrollFocusable,
    setPanelScrollElement,
    setPanelScrollFocused,
  } = viewModel;
  const { mobilePanelOpen } = viewModel;
  const setSheet = usePlanSheetSwipe(viewModel);
  return (
    <ListShownContext.Provider value={!mobileWebLayout || mobilePanelOpen}>
      <aside
        ref={setSheet}
        id="trip-detail-panel"
        data-map-fit-bottom={
          mobileWebLayout && viewModel.mobilePanelOpen && !viewModel.mobilePanelExpanded
            ? ''
            : undefined
        }
        className={detailPanelClassName}
        inert={!mobileWebLayout && viewModel.desktopPanelCollapsed}
        aria-label="여행 상세"
        data-mobile-sheet={mobileWebLayout ? '' : undefined}
        data-testid="trip-detail-panel"
      >
        {mobileWebLayout ? (
          <TripDetailView2Part3 viewModel={viewModel} noticeSlotRef={noticeSlotRef} />
        ) : (
          <TripDesktopHeader viewModel={viewModel} />
        )}
        {/* 데스크톱은 이 영역의 containing block이 되어야 한다 — 아니면 목록 안 absolute(sr-only 등)
              요소가 스크롤 상자의 잘라내기를 벗어나 창 높이로 고정한 문서를 다시 늘린다(#704). */}
        <div
          ref={setPanelScrollElement}
          className={
            mobileWebLayout
              ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain'
              : // 초점 링은 안쪽에 — 바깥 outline은 이웃 지도 열·헤더·창 끝에 잘린다.
                'relative min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus'
          }
          // 데스크톱은 이 영역만 스크롤한다 — 넘칠 때만 키보드 스크롤용 초점을 받는다. group은
          // landmark가 아니라 상세 패널(aside)과 겹치는 landmark를 만들지 않으면서 초점 때 이름을 읽힌다.
          tabIndex={panelScrollFocusable ? 0 : undefined}
          onFocus={(event) => {
            if (event.target === event.currentTarget) setPanelScrollFocused(true);
          }}
          onBlur={(event) => {
            if (event.target === event.currentTarget) setPanelScrollFocused(false);
          }}
          role={panelScrollFocusable ? 'group' : undefined}
          aria-label={panelScrollFocusable ? '여행 상세 내용' : undefined}
          data-testid="trip-detail-panel-scroll"
        >
          <TripPanelContent viewModel={viewModel} />
        </div>
      </aside>
    </ListShownContext.Provider>
  );
}
