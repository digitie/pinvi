'use client';

import { OperationUnconfirmedBadge } from '@/components/map/OperationUnconfirmedBadge';
import { PoiEditor } from '@/components/trips/PoiEditor';
import { TripAttachmentsDisclosure } from '@/components/trips/TripAttachments';
import { PoiRiseSetLine } from '@/components/trips/TripDayHeader';
import { TripVisitInfo } from '@/components/trips/TripVisitInfo';
import { TripWeatherSummary } from '@/components/trips/TripWeatherSummary';
import { DayWeatherMark } from '@/components/weather/DayWeatherMark';
import { PoiWeatherBadge } from '@/components/weather/WeatherBadge';
import { DROP_AFTER_CLASS, DROP_BEFORE_CLASS, PoiGrip } from '@/components/trips/PoiGrip';
import { PoiRowMenu } from '@/components/trips/PoiRowMenu';
import { mockVariant } from '@/lib/mockVariant';
import { type PoiDrag, rowInsertIndex } from '@/lib/usePoiDrag';
import {
  dayWeatherForPoi,
  featureResolutionNotice,
  formatKstTime,
  isNoopPoiMove,
  paletteHex,
  paletteLabelColor,
  poiInsertTarget,
  routeSummaryLine,
} from '@pinvi/domain';
import type {
  PoiUpdate,
  TripViewPoi,
  TripWeatherCard,
  TripWeatherRefreshResponse,
  TripWeatherResolution,
} from '@pinvi/schemas';
import { AlertTriangle, CloudOff, EyeOff, Pencil, Trash2 } from 'lucide-react';
import { type DragEvent, type KeyboardEvent, type ReactNode, useId, useState } from 'react';

function formatTime(value: string | null): string | null {
  return value ? formatKstTime(value) : null;
}

export interface TripPoiListProps {
  pois: TripViewPoi[];
  dayIndex?: number;
  dayOptions?: { day_index: number; title: string | null }[];
  selectedPoiId?: string | null;
  onSelectPoi?: (poiId: string) => void;
  tripId?: string;
  dayDate?: string | null;
  weatherCards?: Record<string, TripWeatherCard>;
  weatherByFeatureId?: Record<string, TripWeatherResolution>;
  showInlineAttachments?: boolean;
  showVisitInfo?: boolean;
  isHoliday?: boolean;
  showWeather?: boolean;
  /** 장소 줄의 일출·일몰 줄. 여행 상세는 일자 ⓘ에서 보므로 끈다(2026-12-12). 기본 true. */
  showRiseSet?: boolean;
  /** 예보 범위 밖 안내를 장소 줄마다 보일지. 여행 상세는 일자 ⓘ 한 곳에만 둔다. 기본 true. */
  showBeyondForecastNotice?: boolean;
  /** 장소 날씨 요약의 '장소 날씨' 제목을 보일지. 공유 일정에서 사용한다. 기본 true. */
  showWeatherLabel?: boolean;
  /**
   * 장소 이름 옆 현재 날씨 배지(아이콘·기온·오늘 최고/최저, 누르면 예보 팝업). 로그인 사용자의
   * 여행 화면에서만 켠다 — 장소 날씨 API는 여행 멤버 전용이다. `tripId`가 필요하다.
   */
  showCurrentWeather?: boolean;
  /** 줄 오른쪽에 그 날짜의 날씨를 보인다 — 여행과 함께 받은 장소별 카드. */
  dayWeatherCards?: Readonly<Record<string, TripWeatherCard>>;
  compact?: boolean;
  /** 편집 가능(쓰기 권한)일 때만 D&D·편집·삭제 노출. */
  editable?: boolean;
  /**
   * 일정 패널이 함께 쓰는 끌어 놓기 상태(`usePoiDrag`). 주면 행을 끌어 같은 일자 안이나 다른 일자로
   * 옮길 수 있다(`dayIndex` 필요). 다른 일자에서 끌어 온 장소도 이 목록 행 앞뒤에 놓인다.
   */
  drag?: PoiDrag;
  /** 마우스 끌기(HTML5)를 켤지. 휴대폰은 `usePoiTouchDrag`가 맡는다. 기본 true. */
  nativeDrag?: boolean;
  /** 장소 줄 버튼에서 Alt+위·아래 화살표 — 한 칸 이동(첫·마지막 장소는 이전·다음 일자로 넘어간다). */
  onStepMove?: (poiId: string, direction: 'up' | 'down') => void;
  /** 장소 옮기기 사용법을 적은 요소 id(`aria-describedby`) — 일정 패널이 한 번만 그린다. */
  gripHintId?: string;
  onEditPoi?: (poi: TripViewPoi, patch: PoiUpdate) => void | boolean | Promise<void | boolean>;
  onDelete?: (poiId: string) => void;
  /** 장소 메뉴의 '다른 날짜로' — 그 날짜의 맨 끝으로 옮긴다. */
  onMoveDay?: (poiId: string, dayIndex: number) => void;
  savingPoiId?: string | null;
  /** 편집 중 POI(외부 제어 — 지도 마커 우클릭 등). 미지정 시 내부 상태. */
  editingPoiId?: string | null;
  onEditToggle?: (poiId: string | null) => void;
  /** 장소 날씨가 비었을 때 새로고침(요청 15). 없으면 버튼을 그리지 않는다. */
  onRefreshWeather?: (poiId: string) => Promise<TripWeatherRefreshResponse>;
}

type AttachmentParts = {
  trigger: ReactNode;
  panel: ReactNode;
  count: number;
  toggle: () => void;
};

/** 장소 파일 — 버튼은 편집 버튼 옆, 펼친 목록은 행 바로 아래(2026-11-16 소유자 요청 12). */
function PoiAttachments({
  tripId,
  poiId,
  children,
}: {
  tripId: string | undefined;
  poiId: string;
  children: (parts: AttachmentParts) => ReactNode;
}) {
  if (!tripId) return <>{children({ trigger: null, panel: null, count: 0, toggle: () => undefined })}</>;
  return (
    <TripAttachmentsDisclosure tripId={tripId} poiId={poiId} title="장소 파일">
      {children}
    </TripAttachmentsDisclosure>
  );
}

const EMPTY_WEATHER_CARDS = {};
const EMPTY_WEATHER_BY_FEATURE = {};

/**
 * 키보드 한 칸 이동 — 장소 줄 버튼의 Alt+↑/↓. 손잡이를 따로 초점 받게 하면 줄마다 탭이 하나 늘고,
 * Firefox는 <button> 위에서 끌기를 시작하지 못해 손잡이를 버튼으로 바꿀 수 없다.
 */
function stepMoveProps(
  poiId: string,
  onStepMove: (poiId: string, direction: 'up' | 'down') => void,
  describedBy: (string | undefined)[],
) {
  return {
    'aria-describedby': describedBy.filter(Boolean).join(' '),
    'aria-keyshortcuts': 'Alt+ArrowUp Alt+ArrowDown',
    'data-poi-grip': poiId,
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!event.altKey) return;
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      event.preventDefault();
      onStepMove(poiId, event.key === 'ArrowUp' ? 'up' : 'down');
    },
  };
}

/**
 * 한 일자 목록의 끌어 놓기 배선. 놓을 자리는 목록 전체가 받는다 — 행 사이 여백(space-y)도 가까운 틈으로
 * 읽어, 여백에서 놓아도 일자 맨 끝으로 가지 않는다(리뷰). 행 가운데보다 위면 그 행 앞, 마지막 행 가운데보다
 * 아래면 맨 끝. 자리 표시는 이 일자를 가리키고 제자리 이동이 아닐 때만 행 위·아래 2px 선으로 그린다.
 */
function poiListDnd(drag: PoiDrag, dayIndex: number, pois: TripViewPoi[]) {
  const dayOrder = { dayIndex, poiIds: pois.map((p) => p.poi_id) };
  const dropTarget =
    drag.source &&
    drag.target?.dayIndex === dayIndex &&
    !isNoopPoiMove(drag.source.poiId, dayOrder, drag.target)
      ? drag.target
      : null;
  const indicator = (poiId: string, index: number): 'before' | 'after' | undefined => {
    if (!dropTarget) return undefined;
    if (dropTarget.beforePoiId === poiId) return 'before';
    if (dropTarget.beforePoiId == null && index === pois.length - 1) return 'after';
    return undefined;
  };
  const listTarget = (event: DragEvent<HTMLOListElement>) =>
    poiInsertTarget(
      dayOrder,
      rowInsertIndex(event.currentTarget.querySelectorAll(':scope > li'), event.clientY),
    );
  return {
    listProps: {
      onDragOver: (event: DragEvent<HTMLOListElement>) => drag.over(listTarget(event), event),
      onDrop: (event: DragEvent<HTMLOListElement>) => drag.drop(listTarget(event), event),
    },
    rowProps: (poiId: string, index: number) => {
      const mark = indicator(poiId, index);
      // 선은 레이아웃이 밀리지 않게 절대 위치 의사 요소로 그린다.
      const className = [
        drag.source?.poiId === poiId ? 'opacity-35' : '',
        mark === 'before'
          ? DROP_BEFORE_CLASS
          : '',
        mark === 'after'
          ? DROP_AFTER_CLASS
          : '',
      ]
        .filter(Boolean)
        .join(' ');
      return {
        'data-drop-indicator': mark,
        className: className || undefined,
        onDragStart: (event: DragEvent<HTMLLIElement>) => drag.start({ poiId, dayIndex }, event),
        onDragEnd: () => drag.end(),
      };
    },
  };
}

export function TripPoiList({
  pois,
  dayIndex,
  dayOptions,
  selectedPoiId = null,
  onSelectPoi,
  tripId,
  dayDate = null,
  weatherCards = EMPTY_WEATHER_CARDS,
  weatherByFeatureId = EMPTY_WEATHER_BY_FEATURE,
  showInlineAttachments = false,
  showVisitInfo = false,
  isHoliday = false,
  showWeather = false,
  showRiseSet = true,
  showBeyondForecastNotice = true,
  showWeatherLabel = true,
  showCurrentWeather = false,
  dayWeatherCards,
  compact = false,
  editable = false,
  drag,
  nativeDrag = true,
  onStepMove,
  gripHintId,
  onEditPoi,
  onDelete,
  onMoveDay,
  savingPoiId = null,
  editingPoiId: editingPoiIdProp,
  onEditToggle,
  onRefreshWeather,
}: TripPoiListProps) {
  const [editingInternal, setEditingInternal] = useState<string | null>(null);
  const rowIdPrefix = useId();
  const controlled = editingPoiIdProp !== undefined;
  const editingPoiId = controlled ? editingPoiIdProp : editingInternal;
  const setEditingPoiId = (next: string | null) => {
    if (controlled) onEditToggle?.(next);
    else setEditingInternal(next);
  };

  if (pois.length === 0) return null;
  const twoLines = mockVariant('row') === 'a';

  const dnd =
    editable && drag != null && dayIndex != null ? poiListDnd(drag, dayIndex, pois) : null;
  const dndEnabled = dnd != null;
  const keyboardMove = dndEnabled && onStepMove != null;

  return (
    <ol
      className={compact ? 'space-y-0.5' : 'space-y-1'}
      data-testid="trip-poi-list"
      {...dnd?.listProps}
    >
      {pois.map((poi, index) => {
        // 비용은 항상 링크와 메모 아래 마지막 줄에 둔다.
        const cost = (poi.budget_amount || poi.actual_amount) && (
          <span
            className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
            data-testid="trip-poi-cost"
          >
            {poi.budget_amount && (
              <span>
                예산 {poi.budget_amount} {poi.currency}
              </span>
            )}
            {poi.actual_amount && (
              <span>
                실제 {poi.actual_amount} {poi.currency}
              </span>
            )}
          </span>
        );
        const arrival = formatTime(poi.planned_arrival_at);
        const departure = formatTime(poi.planned_departure_at);
        const selected = poi.poi_id === selectedPoiId;
        const name = poi.title ?? poi.feature_id ?? '장소';
        const rowMenu = (files: number, toggleFiles: () => void) => (
          <PoiRowMenu
            name={name}
            files={files}
            onEdit={() => setEditingPoiId(poi.poi_id)}
            onFiles={tripId && showInlineAttachments ? toggleFiles : undefined}
            onStep={onStepMove ? (direction) => onStepMove(poi.poi_id, direction) : undefined}
            onDelete={onDelete ? () => onDelete(poi.poi_id) : undefined}
            days={(dayOptions ?? []).filter((day) => day.day_index !== dayIndex)}
            onMoveDay={onMoveDay ? (day) => onMoveDay(poi.poi_id, day) : undefined}
          />
        );
        const editing = poi.poi_id === editingPoiId;
        const resolutionNotice = featureResolutionNotice(poi.feature_resolution_state);
        // 경로(등산 코스 등)는 거리·소요시간을 한 줄로 보인다(Map ADR-128 `route` 요약).
        const routeLine = poi.feature.kind === 'route' ? routeSummaryLine(poi.feature.route) : null;
        return (
          <li
            key={poi.poi_id}
            draggable={dndEnabled && nativeDrag}
            data-poi-row={poi.poi_id}
            {...dnd?.rowProps(poi.poi_id, index)}
          >
            <PoiAttachments tripId={showInlineAttachments ? tripId : undefined} poiId={poi.poi_id}>
              {({ trigger: attachmentTrigger, panel: attachmentPanel, count: fileCount, toggle }) => (
                <div
                  // 카드 안 카드 금지 — row는 표면 없이 padding + 선택 시 ink rule만 쓴다(T-316).
                  className={
                    '@container ' +
                    (compact ? 'px-2 py-0.5 ' : 'px-3 py-1 ') +
                    (selected
                      ? 'rounded-sm bg-canvas outline-2 -outline-offset-2 outline-primary'
                      : 'border-l-2 border-transparent')
                  }
                >
                  {/* 글자를 키워 이름 자리가 없으면 날씨와 버튼들이 아랫줄로 내려간다. */}
                  <div className="flex items-center gap-2 @max-[17rem]:flex-wrap @max-[17rem]:justify-end">
                    {dndEnabled && <PoiGrip />}
                    {keyboardMove && (
                      <span id={`${rowIdPrefix}-${poi.poi_id}`} className="sr-only">
                        {`${dayIndex}일차 ${index + 1}번째.`}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectPoi?.(poi.poi_id)}
                      data-poi-press=""
                      aria-current={selected}
                      {...(keyboardMove
                        ? stepMoveProps(poi.poi_id, onStepMove, [
                            `${rowIdPrefix}-${poi.poi_id}`,
                            gripHintId,
                          ])
                        : {})}
                      className="flex min-w-0 flex-1 touch-manipulation select-none items-center gap-2 text-left [-webkit-touch-callout:none] @max-[17rem]:basis-2/3"
                    >
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                        // ADR-055: 지도 핀과 동일한 서버 계산 display_marker_color로 뱃지 색을 맞춘다(parity).
                        style={{
                          backgroundColor: paletteHex(poi.display_marker_color ?? poi.marker_color),
                          color: paletteLabelColor(poi.display_marker_color ?? poi.marker_color),
                        }}
                        aria-hidden="true"
                      >
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span
                            className="line-clamp-3 break-keep text-base font-semibold text-ink [overflow-wrap:anywhere]"
                            data-testid="trip-poi-name"
                          >
                            {poi.title ?? poi.feature_id ?? '장소'}
                          </span>
                          {(poi.feature_resolution_state === 'missing' ||
                            poi.feature_resolution_state === 'retired') && (
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-error-text"
                              aria-label={resolutionNotice ?? undefined}
                            />
                          )}
                          {poi.feature_resolution_state === 'suppressed' && (
                            <EyeOff
                              className="h-3.5 w-3.5 shrink-0 text-muted"
                              aria-label={resolutionNotice ?? undefined}
                            />
                          )}
                          {poi.feature_resolution_state === 'unverified' && (
                            <CloudOff
                              className="h-3.5 w-3.5 shrink-0 text-muted"
                              aria-label={resolutionNotice ?? undefined}
                            />
                          )}
                        </span>
                        {routeLine && (
                          <span
                            className="mt-1 block text-xs text-muted"
                            data-testid="trip-poi-route-summary"
                          >
                            {routeLine}
                          </span>
                        )}
                        {(arrival || departure) && (
                          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                            {arrival && <span>{arrival} 도착</span>}
                            {departure && <span>{departure} 출발</span>}
                          </span>
                        )}
                        {!showVisitInfo && poi.operation_unconfirmed && (
                          <span className="mt-1 flex">
                            <OperationUnconfirmedBadge testId="trip-visit-unconfirmed" />
                          </span>
                        )}
                        {!showVisitInfo && poi.user_note && (
                          <span className="mt-1 line-clamp-2 block text-xs text-body">
                            {poi.user_note}
                          </span>
                        )}
                        {!showVisitInfo && cost}
                      </span>
                    </button>
                    {!twoLines && dayWeatherCards && tripId && (
                      <DayWeatherMark
                        card={dayWeatherCards[poi.poi_id] ?? null}
                        date={dayDate}
                        tripId={tripId}
                        poiId={poi.poi_id}
                        placeName={name}
                      />
                    )}
                    {!twoLines && editable && rowMenu(fileCount, toggle)}
                  </div>
                  {twoLines && (
                    <div className="mt-1 flex items-center gap-1 pl-15" data-testid="trip-poi-second-line">
                      {showCurrentWeather && tripId && (
                        <PoiWeatherBadge
                          tripId={tripId}
                          poiId={poi.poi_id}
                          placeName={poi.title ?? '장소'}
                          className="text-sm"
                        />
                      )}
                      <span className="flex-1" />
                      {attachmentTrigger}
                      {editable && (
                        <button
                          type="button"
                          onClick={() => setEditingPoiId(editing ? null : poi.poi_id)}
                          aria-label="마커 편집"
                          aria-expanded={editing}
                          className="inline-flex size-9 items-center justify-center rounded-sm text-muted hover:bg-surface-soft"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      {editable && onDelete && (
                        <button
                          type="button"
                          onClick={() => onDelete(poi.poi_id)}
                          aria-label="장소 삭제"
                          className="inline-flex size-9 items-center justify-center rounded-sm text-muted hover:bg-error-bg"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  )}
                  {showVisitInfo && (
                    <TripVisitInfo poi={poi} date={dayDate} isHoliday={isHoliday} />
                  )}
                  {showVisitInfo && cost && <div className="ml-8">{cost}</div>}
                  {editing && onEditPoi && (
                    <PoiEditor
                      poi={poi}
                      dayOptions={dayOptions}
                      currentDayIndex={dayIndex}
                      saving={savingPoiId === poi.poi_id}
                      onSave={(patch) => {
                        const result = onEditPoi(poi, patch);
                        if (
                          result &&
                          typeof (result as Promise<void | boolean>).then === 'function'
                        ) {
                          void Promise.resolve(result).then((saved) => {
                            // 제어 모드에서는 부모가 저장·재조회 뒤 **그 장소의** 편집기만 닫는다(#699) — 그 사이
                            // 다른 장소 편집기를 열었으면 여기서 닫으면 엉뚱한 편집기가 닫힌다.
                            if (saved !== false && !controlled) setEditingPoiId(null);
                          });
                          return;
                        }
                        if (result !== false) setEditingPoiId(null);
                      }}
                      onCancel={() => setEditingPoiId(null)}
                    />
                  )}
                  {(showWeather || attachmentPanel) && (
                    <div className={compact ? 'mt-2 space-y-2 pl-8' : 'mt-3 space-y-2 pl-9'}>
                      {attachmentPanel}
                      {showWeather && (
                        <TripWeatherSummary
                          weather={dayWeatherForPoi(weatherByFeatureId, poi)}
                          weatherCards={weatherCards}
                          date={dayDate}
                          label="장소 날씨"
                          compact
                          showBeyondForecastNotice={showBeyondForecastNotice}
                          showLabel={showWeatherLabel}
                          onRefresh={
                            onRefreshWeather ? () => onRefreshWeather(poi.poi_id) : undefined
                          }
                        />
                      )}
                      {showWeather && showRiseSet && <PoiRiseSetLine riseSet={poi.rise_set} />}
                    </div>
                  )}
                </div>
              )}
            </PoiAttachments>
          </li>
        );
      })}
    </ol>
  );
}
