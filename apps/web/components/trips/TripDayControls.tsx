'use client';

import { pendingProps } from '@kor-travel/ui/pending';
import { FormField } from '@/components/forms/FormField';
import { FormTextArea } from '@/components/forms/FormTextArea';
import type { DayUpdateResult } from '@/components/trips/TripDetail';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { MARKER_PALETTE, type MarkerColorKey, paletteHex } from '@pinvi/domain';
import { OverflowMenu } from '@/components/trips/OverflowMenu';
import { overflowMenuItemClass } from '@/components/trips/overflowMenuItemClass';
import { Check, Pencil, Plus, Route, Trash2 } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';

const PALETTE_KEYS = Object.keys(MARKER_PALETTE) as MarkerColorKey[];
const DIALOG_LABEL = 'block text-sm font-semibold text-ink';
// 푸터 버튼이 다이얼로그 셸 밖(footer 슬롯)에 있어 form 속성으로 제출을 잇는다.
const FORM_ID = 'trip-day-settings-form';
// 일자 행의 편집·삭제. 이름은 aria-label이 준다(2026-11-16 소유자 요청 13).
const DAY_ICON_BUTTON =
  'inline-flex size-12 shrink-0 items-center justify-center rounded-full disabled:opacity-50';

export interface TripDayControlsProps {
  selectedDay: {
    day_index: number;
    title: string | null;
    note?: string | null;
    date: string | null;
    marker_color?: string | null;
    /** 다이얼로그를 연 시점의 version 스냅샷 원본 — 저장 시 If-Match로 쓴다. */
    version?: number;
  } | null;
  onAdd: () => void;
  /**
   * 저장 결과 — 다이얼로그는 **성공했을 때만** 닫고(실패 시 입력값 보존) 실패 원인은 모달 안에서
   * 보여 준다. `expectedVersion`은 다이얼로그를 연 시점의 version이다(열려 있는 동안 들어온
   * 서버 갱신 버전으로 저장하면 남의 변경을 조용히 덮는다).
   */
  onUpdate: (
    dayIndex: number,
    patch: { title: string; note: string | null; date: string | null; marker_color: string | null },
    expectedVersion?: number,
  ) => Promise<DayUpdateResult>;
  onDelete: (dayIndex: number) => void;
  canAdd?: boolean;
  addDisabledReason?: string | null;
  showAdd?: boolean;
  busy?: boolean;
  /** 저장 중 명시적 닫기 — 진행 중 요청을 취소하고 닫는다(다른 저장 다이얼로그와 같은 계약). */
  onCancelBusy?: () => void;
  /** 편집 아이콘 바로 앞에 둘 보조 버튼(일자 파일 열기 — 2026-11-16 소유자 요청 12). */
  leading?: ReactNode;
  /** true면 편집·삭제를 "⋯" 메뉴 하나로 묶는다(일자 머리글 공간 절약, 2026-12-12 소유자 요청). */
  menu?: boolean;
  /** 날짜 메뉴의 '동선 최적화'. `reason`이 있으면 흐리게 두고 까닭을 적는다. */
  optimize?: { onOpen: () => void; reason: string | null };
}

function dayDraft(day: TripDayControlsProps['selectedDay']) {
  return {
    title: day?.title ?? '',
    note: day?.note ?? '',
    date: day?.date ?? '',
    color: day?.marker_color ?? null,
  };
}
function sameDayDraft(a: ReturnType<typeof dayDraft>, b: ReturnType<typeof dayDraft>) {
  return a.title === b.title && a.note === b.note && a.date === b.date && a.color === b.color;
}

export function TripDayControls(...args: Parameters<typeof useTripDayControlsModel>) {
  const viewModel = useTripDayControlsModel(...args);
  if (viewModel.renderBranch === 'render0') return <TripDayControlsView0 viewModel={viewModel} />;
  return null;
}

function useTripDayControlsModel({
  selectedDay,
  onAdd,
  onUpdate,
  onDelete,
  canAdd = true,
  addDisabledReason = null,
  showAdd = true,
  busy = false,
  onCancelBusy,
  leading = null,
  menu = false,
  optimize,
}: TripDayControlsProps) {
  const serverDraft = dayDraft(selectedDay);
  const [title, setTitle] = useState(serverDraft.title);
  const [note, setNote] = useState(serverDraft.note);
  const [date, setDate] = useState(serverDraft.date);
  const [color, setColor] = useState<string | null>(serverDraft.color);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 오류는 **이 다이얼로그 세션**이 소유한다 — 전역 오류를 그대로 넘기면 아무것도 하지 않은
  // 새 다이얼로그가 이전(또는 무관한) 실패를 띄운다(T-315 5차 리뷰).
  const [saveError, setSaveError] = useState<{ message: string; field?: 'date' } | null>(null);
  // 연 시점의 version — 열려 있는 동안 reload가 들어와도 이 값으로 저장해 409를 살린다.
  const openedVersionRef = useRef<number | undefined>(undefined);
  const addDisabled = busy || !canAdd;

  // 열려 있는 폼은 서버 갱신으로 덮지 않는다 — 409 후 reload가 사용자가 입력한 이름·날짜·색을
  // 지우고 다이얼로그까지 닫던 문제(T-315 4차 리뷰). 닫혀 있을 때만 서버 값과 동기화한다.
  // (인스턴스는 일자마다 key={day_index}로 분리돼 있어 '다른 일자로 전환' 분기는 필요 없다.)
  // useEffect 대신 "렌더 중 prop 변화에 맞춰 state 조정" 패턴을 쓴다 — 마지막으로 동기화한
  // 값을 별도 state로 추적해, 바뀌었을 때만 렌더 본문에서 바로 setState한다.
  const [syncedDay, setSyncedDay] = useState(serverDraft);
  if (!settingsOpen && !sameDayDraft(serverDraft, syncedDay)) {
    setSyncedDay(serverDraft);
    setTitle(serverDraft.title);
    setDate(serverDraft.date);
    setColor(serverDraft.color);
    setNote(serverDraft.note);
  }

  const openSettings = () => {
    setSaveError(null);
    openedVersionRef.current = selectedDay?.version;
    setSettingsOpen(true);
  };

  const saveSettings = async () => {
    if (!selectedDay) return;
    // 저장이 끝나기 전에 닫으면 busy 잠금이 무의미해지고, 실패 시 입력값이 사라진다.
    const result = await onUpdate(
      selectedDay.day_index,
      { title: title.trim(), note: note || null, date: date || null, marker_color: color },
      openedVersionRef.current,
    );
    if (result.ok) {
      setSaveError(null);
      setSettingsOpen(false);
      return;
    }
    // 409 뒤에는 스냅샷을 최신 version으로 갱신한다 — 갱신하지 않으면 같은 다이얼로그에서
    // 재시도가 영원히 409고, 유일한 탈출(취소→재오픈)이 사용자의 입력을 버린다(6차 리뷰 P1).
    // 안내 문구도 "한 번 더 누르면 덮어씁니다"로 실제 동작과 맞춘다.
    if (result.latestVersion != null) openedVersionRef.current = result.latestVersion;
    setSaveError({ message: result.message, field: result.field });
  };
  const closeSettings = () => {
    setSaveError(null);
    setTitle(serverDraft.title);
    setNote(serverDraft.note);
    setDate(serverDraft.date);
    setColor(serverDraft.color);
    setSettingsOpen(false);
  };

  return {
    renderBranch: 'render0' as const,
    addDisabled,
    addDisabledReason,
    busy,
    closeSettings,
    color,
    date,
    leading,
    menu,
    note,
    onAdd,
    onCancelBusy,
    onDelete,
    openSettings,
    optimize,
    saveError,
    saveSettings,
    selectedDay,
    setColor,
    setDate,
    setNote,
    setSaveError,
    setTitle,
    settingsOpen,
    showAdd,
    title,
  };
}

type TripDayControlsView0Model = Extract<
  ReturnType<typeof useTripDayControlsModel>,
  { renderBranch: 'render0' }
>;
function TripDayControlsView0({ viewModel }: { viewModel: TripDayControlsView0Model }) {
  const {
    addDisabled,
    addDisabledReason,
    busy,
    closeSettings,
    color,
    date,
    leading,
    menu,
    note,
    onAdd,
    onCancelBusy,
    onDelete,
    openSettings,
    optimize,
    saveError,
    saveSettings,
    selectedDay,
    setColor,
    setDate,
    setNote,
    setSaveError,
    setTitle,
    settingsOpen,
    showAdd,
    title,
  } = viewModel;
  // 메뉴는 먼저 닫힌다. 화면에 남는 인라인 단추만 요청을 시작한 자리를 기억한다.
  const [inlineAction, setInlineAction] = useState<'add' | 'delete' | null>(null);
  if (!busy && inlineAction !== null) setInlineAction(null);
  const adding = busy && inlineAction === 'add';
  const deleting = busy && inlineAction === 'delete';
  return (
    <div className="flex flex-wrap items-center gap-1" data-testid="trip-day-controls">
      {showAdd && (
        <AddDayControl
          adding={adding}
          disabled={addDisabled}
          reason={addDisabledReason}
          onAdd={() => {
            setInlineAction('add');
            onAdd();
          }}
        />
      )}
      {selectedDay && (
        <>
          {leading}
          {menu ? (
            <OverflowMenu label={`${selectedDay.day_index}일차 메뉴`} testId="trip-day-menu">
              {({ closeThen }) => (
                <>
                  <button
                    type="button"
                    onClick={() => closeThen(openSettings)}
                    disabled={busy}
                    className={overflowMenuItemClass()}
                    data-testid="trip-day-rename"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                    일자 편집
                  </button>
                  {optimize && (
                    <button
                      type="button"
                      onClick={() => closeThen(optimize.onOpen)}
                      disabled={busy || optimize.reason != null}
                      className={overflowMenuItemClass()}
                      data-testid="trip-day-optimize-open"
                    >
                      <Route className="h-4 w-4" aria-hidden="true" />
                      <span>
                        동선 최적화
                        {optimize.reason && (
                          <span className="block text-xs font-normal">{optimize.reason}</span>
                        )}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => closeThen(() => onDelete(selectedDay.day_index))}
                    disabled={busy}
                    className={overflowMenuItemClass(true)}
                    data-testid="trip-day-delete"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    일자 삭제
                  </button>
                </>
              )}
            </OverflowMenu>
          ) : (
            <>
              <button
                type="button"
                onClick={openSettings}
                disabled={busy}
                aria-label={`${selectedDay.day_index}일차 설정`}
                title="일자 설정"
                className={DAY_ICON_BUTTON + ' text-ink hover:bg-surface-soft'}
                data-testid="trip-day-rename"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setInlineAction('delete');
                  onDelete(selectedDay.day_index);
                }}
                disabled={!deleting && busy}
                {...pendingProps(deleting)}
                aria-label={`${selectedDay.day_index}일차 삭제`}
                title="삭제"
                className={DAY_ICON_BUTTON + ' text-muted hover:bg-error-bg hover:text-error-text'}
                data-testid="trip-day-delete"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          {settingsOpen && (
            <DaySettingsDialog
              dayIndex={selectedDay.day_index}
              currentTitle={selectedDay.title}
              currentNote={selectedDay.note ?? null}
              note={note}
              onNoteChange={setNote}
              currentDate={selectedDay.date}
              currentColor={selectedDay.marker_color ?? null}
              title={title}
              date={date}
              color={color}
              busy={busy}
              onTitleChange={(next) => {
                if (saveError && !saveError.field) setSaveError(null);
                setTitle(next);
              }}
              onDateChange={(next) => {
                // 값이 바뀌면 날짜 오류를 지운다 — 유효해진 값에 aria-invalid가 남으면 안 된다.
                if (saveError?.field === 'date') setSaveError(null);
                setDate(next);
              }}
              onColorChange={setColor}
              saveError={saveError}
              onCancelBusy={onCancelBusy}
              onSave={saveSettings}
              onClose={closeSettings}
            />
          )}
        </>
      )}
    </div>
  );
}

function AddDayControl({
  adding,
  disabled,
  reason,
  onAdd,
}: {
  adding: boolean;
  disabled: boolean;
  reason: string | null;
  onAdd: () => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onAdd}
        disabled={!adding && disabled}
        {...pendingProps(adding)}
        title={reason ?? undefined}
        aria-describedby={reason ? 'trip-day-add-disabled-reason' : undefined}
        className="inline-flex min-h-12 items-center gap-1 rounded-full bg-surface-strong px-3 text-sm font-semibold text-ink hover:bg-hairline disabled:opacity-50"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        일자 추가
      </button>
      {reason && (
        <p id="trip-day-add-disabled-reason" className="text-xs text-muted">
          {reason}
        </p>
      )}
    </>
  );
}

interface DaySettingsDialogProps {
  dayIndex: number;
  currentTitle: string | null;
  currentNote: string | null;
  note: string;
  onNoteChange: (value: string) => void;
  currentDate: string | null;
  currentColor: string | null;
  title: string;
  date: string;
  color: string | null;
  busy: boolean;
  /** 이 다이얼로그 세션에서 난 저장 실패/검증 오류(모달 안 표시). */
  saveError?: { message: string; field?: 'date' } | null;
  onCancelBusy?: () => void;
  onTitleChange: (title: string) => void;
  onDateChange: (date: string) => void;
  onColorChange: (color: string | null) => void;
  onSave: () => void | Promise<void>;
  onClose: () => void;
}

function DaySettingsDialog({
  dayIndex,
  currentTitle,
  currentNote,
  note,
  onNoteChange,
  currentDate,
  currentColor,
  title,
  date,
  color,
  busy,
  saveError = null,
  onCancelBusy,
  onTitleChange,
  onDateChange,
  onColorChange,
  onSave,
  onClose,
}: DaySettingsDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const normalizedTitle = title.trim();
  const unchanged =
    normalizedTitle === (currentTitle ?? '') &&
    (date || null) === currentDate &&
    color === currentColor &&
    (note || null) === currentNote;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${dayIndex}일차 설정`}
      size="sm"
      busy={busy}
      onCancelBusy={onCancelBusy}
      unsaved={!unchanged}
      initialFocusRef={inputRef}
      testId="trip-day-title-dialog"
      footer={(requestClose) => (
        <>
          <Button
            variant="secondary"
            onClick={onCancelBusy && busy ? onCancelBusy : requestClose}
            disabled={busy && !onCancelBusy}
          >
            취소
          </Button>
          <Button type="submit" form={FORM_ID} disabled={unchanged} loading={busy}>
            저장
          </Button>
        </>
      )}
    >
      <form
        id={FORM_ID}
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!unchanged) void onSave();
        }}
      >
        {saveError && !saveError.field && (
          // 실패해도 다이얼로그가 열린 채 남으므로 오류는 **모달 안**에 있어야 한다 —
          // 바깥 배너는 scrim 뒤라 보이지도, aria-modal 안에서 읽히지도 않는다(4차 리뷰).
          // 필드 원인이 분명한 오류는 아래 해당 FormField가 대신 announce한다(중복 방지).
          <p
            role="alert"
            data-testid="trip-day-settings-error"
            className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
          >
            {saveError.message}
          </p>
        )}
        <FormField
          ref={inputRef}
          id="trip-day-title-input"
          label="이름"
          labelClassName={DIALOG_LABEL}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          disabled={busy}
          maxLength={200}
          placeholder={`${dayIndex}일차`}
        />
        <FormTextArea
          id="trip-day-note-input"
          label="일자 메모"
          labelClassName={DIALOG_LABEL}
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          disabled={busy}
          rows={3}
          maxLength={2000}
        />
        <FormField
          id="trip-day-date-input"
          label="날짜"
          type="date"
          labelClassName={DIALOG_LABEL}
          value={date}
          onChange={(event) => onDateChange(event.target.value)}
          disabled={busy}
          error={saveError?.field === 'date' ? saveError.message : undefined}
        />
        <span className="block text-sm font-semibold text-ink">일자 색</span>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="일자 마커 색"
          data-testid="trip-day-color-picker"
        >
          {/* 기본색(팔레트 순환) = null override 제거. */}
          <button
            type="button"
            onClick={() => onColorChange(null)}
            aria-pressed={color === null}
            disabled={busy}
            aria-label="기본 색"
            title="기본 색(일자 순서 팔레트)"
            className={`before:absolute before:-inset-1 disabled:cursor-not-allowed disabled:opacity-60 ${
              color === null
                ? 'relative flex size-10 items-center justify-center rounded-full border border-dashed border-border-strong text-xs font-bold text-muted ring-2 ring-primary ring-offset-1'
                : 'relative flex size-10 items-center justify-center rounded-full border border-dashed border-border-strong text-xs font-bold text-muted'
            }`}
          >
            기본
          </button>
          {PALETTE_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onColorChange(key)}
              aria-pressed={color === key}
              disabled={busy}
              aria-label={`${MARKER_PALETTE[key].name} 색`}
              title={MARKER_PALETTE[key].name}
              data-testid={`trip-day-color-${key}`}
              style={{ backgroundColor: paletteHex(key) }}
              className={`before:absolute before:-inset-1 disabled:cursor-not-allowed disabled:opacity-60 ${
                color === key
                  ? 'relative flex size-10 items-center justify-center rounded-full ring-2 ring-primary ring-offset-1'
                  : 'relative size-10 rounded-full'
              }`}
            >
              {/* 마커 팔레트 인라인 배경색 위의 체크라 토큰이 아니라 순백이 맞다(T-313 확정 예외). */}
              {color === key && (
                <Check
                  // eslint-disable-next-line no-restricted-syntax -- 위 주석 참조(마커 팔레트 예외)
                  className="h-4 w-4 text-white"
                  aria-hidden="true"
                />
              )}
            </button>
          ))}
        </div>
      </form>
    </Dialog>
  );
}
