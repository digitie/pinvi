'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { FormField } from '@/components/forms/FormField';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { apiClient } from '@/lib/api';
import { noticePlanApi, tripApi } from '@pinvi/api-client';
import { buildCopyRequest, canCopy, type CopyForm } from '@pinvi/domain';
import type { NoticePlan, NoticePlanCopyResponse, TripResponse } from '@pinvi/schemas';
import { CheckCircle2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const DIALOG_LABEL = 'block text-sm font-semibold text-ink';

export interface NoticePlanCopyDialogProps {
  plan: NoticePlan;
  onClose: () => void;
  onCopied?: (result: NoticePlanCopyResponse) => void;
  /**
   * 진행 중 복사를 취소하고 닫았을 때. **클라이언트 요청만 끊긴다** — 서버가 이미 받은 요청은
   * 끝까지 처리될 수 있으므로 호출부가 목록을 재조회하고 사용자에게 불확실성을 알려야 한다
   * (비멱등 POST라 조용히 닫으면 재시도가 여행을 중복 생성한다, T-316 리뷰 P1).
   */
  onCopyUncertain?: () => void;
}

function ExistingTripPicker({
  trips,
  loading,
  error,
  selectedId,
  onSelect,
}: {
  trips: TripResponse[];
  loading: boolean;
  /** 받지 못한 것과 여행이 없는 것은 다르다. */
  error: string | null;
  selectedId: string | null;
  onSelect: (tripId: string) => void;
}) {
  if (loading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-live="polite">
        <span className="sr-only">여행 목록을 불러오는 중…</span>
        {[0, 1, 2].map((row) => (
          <div key={row} className="h-11 animate-pulse rounded-sm bg-surface-soft" />
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
        <ErrorText>{error}</ErrorText> 창을 닫았다가 다시 열어 주세요.
      </p>
    );
  }
  if (trips.length === 0) {
    return (
      <p className="rounded-sm bg-surface-soft px-3 py-2 text-sm text-muted">
        추가할 여행이 없습니다. 새 여행으로 만들어 보세요.
      </p>
    );
  }
  return (
    <ul className="max-h-48 space-y-1 overflow-auto">
      {trips.map((trip) => (
        <li key={trip.trip_id}>
          <button
            type="button"
            onClick={() => onSelect(trip.trip_id)}
            aria-pressed={selectedId === trip.trip_id}
            className={
              selectedId === trip.trip_id
                ? 'focus-ring block min-h-11 w-full rounded-sm border border-ink bg-surface-soft px-3 py-2 text-left text-sm font-medium text-ink'
                : 'focus-ring block min-h-11 w-full rounded-sm border border-hairline px-3 py-2 text-left text-sm text-ink hover:bg-surface-soft'
            }
          >
            {trip.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function NoticePlanCopyDialog(...args: Parameters<typeof useNoticePlanCopyDialogModel>) {
  const viewModel = useNoticePlanCopyDialogModel(...args);
  if (viewModel.renderBranch === 'render0')
    return <NoticePlanCopyDialogView0 viewModel={viewModel} />;
  return null;
}

function useNoticePlanCopyDialogModel({
  plan,
  onClose,
  onCopied,
  onCopyUncertain,
}: NoticePlanCopyDialogProps) {
  const [form, setForm] = useState<CopyForm>({
    mode: 'new',
    title: plan.title,
    startDate: plan.starts_on ?? '',
    endDate: plan.ends_on ?? '',
    targetTripId: null,
  });
  const [trips, setTrips] = useState<TripResponse[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [tripsError, setTripsError] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NoticePlanCopyResponse | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const successCloseRef = useRef<HTMLButtonElement>(null);
  const copyAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    tripApi(apiClient)
      .list({ limit: 50 })
      .then((items) => {
        if (!cancelled) setTrips(items);
      })
      .catch((err) => {
        // 새 여행으로는 계속 진행할 수 있다. 여행이 없는 것과 구별해 알린다.
        if (!cancelled) setTripsError(publicErrorText(err, '여행 목록을 불러오지 못했습니다.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingTrips(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (patch: Partial<CopyForm>) => setForm((prev) => ({ ...prev, ...patch }));

  // 성공 화면으로 바뀌면 눌렀던 복사 버튼이 사라져 포커스가 body로 떨어진다 — 닫기로 옮긴다.
  useEffect(() => {
    if (result) successCloseRef.current?.focus();
  }, [result]);

  const copy = async () => {
    const controller = new AbortController();
    copyAbortRef.current = controller;
    setCopying(true);
    setError(null);
    try {
      const res = await noticePlanApi(apiClient).copy(plan.notice_plan_id, buildCopyRequest(form), {
        signal: controller.signal,
      });
      setResult(res);
      onCopied?.(res);
    } catch (err) {
      if (controller.signal.aborted) return; // 사용자가 취소한 요청은 오류로 표시하지 않는다.
      setError(publicErrorText(err, '복사에 실패했습니다.'));
    } finally {
      if (copyAbortRef.current === controller) copyAbortRef.current = null;
      setCopying(false);
    }
  };

  // busy 중 닫기 = 진행 중 복사 취소. 취소 없이 닫으면 사용자가 닫은 뒤 여행이 생기고,
  // 다시 복사하면 중복 생성된다(T-316 요청 수명 계약 ⑤).
  const cancelCopyAndClose = () => {
    const wasInFlight = copyAbortRef.current !== null;
    copyAbortRef.current?.abort();
    copyAbortRef.current = null;
    setCopying(false);
    onClose();
    // 서버는 이미 요청을 받았을 수 있다 — 호출부가 재조회 + 안내를 책임진다.
    if (wasInFlight) onCopyUncertain?.();
  };

  const footer = (requestClose: () => void) =>
    result ? (
      <>
        <Button ref={successCloseRef} variant="secondary" onClick={onClose}>
          닫기
        </Button>
        <ButtonLink href={`/trips/${result.trip_id}`}>여행 열기</ButtonLink>
      </>
    ) : (
      <>
        <Button variant="secondary" onClick={requestClose} disabled={copying}>
          취소
        </Button>
        <Button
          onClick={() => void copy()}
          disabled={!canCopy(form)}
          loading={copying}
          data-testid="notice-copy-confirm"
        >
          복사
        </Button>
      </>
    );

  return {
    renderBranch: 'render0' as const,
    cancelCopyAndClose,
    copying,
    error,
    footer,
    form,
    loadingTrips,
    tripsError,
    onClose,
    plan,
    result,
    titleRef,
    trips,
    update,
  };
}

type NoticePlanCopyDialogView0Model = Extract<
  ReturnType<typeof useNoticePlanCopyDialogModel>,
  { renderBranch: 'render0' }
>;
function NoticePlanCopyDialogView0({ viewModel }: { viewModel: NoticePlanCopyDialogView0Model }) {
  return <NoticePlanCopyDialogSection0_0 viewModel={viewModel} />;
}

function copyFormChanged(
  form: NoticePlanCopyDialogView0Model['form'],
  plan: NoticePlanCopyDialogView0Model['plan'],
) {
  return (
    form.title !== plan.title ||
    form.startDate !== (plan.starts_on ?? '') ||
    form.endDate !== (plan.ends_on ?? '')
  );
}

function NoticePlanCopyDialogSection0_0({
  viewModel,
}: {
  viewModel: NoticePlanCopyDialogView0Model;
}) {
  const {
    cancelCopyAndClose,
    copying,
    error,
    footer,
    form,
    loadingTrips,
    tripsError,
    onClose,
    plan,
    result,
    titleRef,
    trips,
    update,
  } = viewModel;
  return (
    <Dialog
      open
      onClose={onClose}
      busy={copying}
      onCancelBusy={cancelCopyAndClose}
      unsaved={!result && copyFormChanged(form, plan)}
      size="sm"
      title="추천 여행 가져오기"
      description={plan.title}
      initialFocusRef={titleRef}
      testId="notice-copy-dialog"
      footer={footer}
    >
      {result ? (
        <p
          className="flex items-center gap-2 rounded-sm bg-success-bg px-3 py-2 text-sm text-success-text"
          role="status"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          {result.created_trip ? '새 여행을 만들었습니다.' : '기존 여행에 추가했습니다.'} 장소{' '}
          {result.copied_poi_ids.length}곳 복사.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2" role="radiogroup" aria-label="복사 대상">
            {(['new', 'existing'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={form.mode === mode}
                onClick={() => update({ mode })}
                className={
                  form.mode === mode
                    ? 'focus-ring min-h-11 flex-1 rounded-sm bg-ink text-sm font-semibold text-canvas'
                    : 'focus-ring min-h-11 flex-1 rounded-sm border border-hairline bg-canvas text-sm font-semibold text-ink hover:bg-surface-soft'
                }
              >
                {mode === 'new' ? '새 여행으로' : '기존 여행에 추가'}
              </button>
            ))}
          </div>

          {form.mode === 'new' ? (
            <div className="space-y-3">
              <FormField
                ref={titleRef}
                id="notice-copy-title"
                label="여행 제목"
                labelClassName={DIALOG_LABEL}
                value={form.title}
                onChange={(event) => update({ title: event.target.value })}
                maxLength={200}
              />
              <div className="grid grid-cols-2 gap-2">
                <FormField
                  id="notice-copy-start"
                  label="시작일"
                  type="date"
                  labelClassName={DIALOG_LABEL}
                  value={form.startDate}
                  onChange={(event) => update({ startDate: event.target.value })}
                />
                <FormField
                  id="notice-copy-end"
                  label="종료일"
                  type="date"
                  labelClassName={DIALOG_LABEL}
                  value={form.endDate}
                  onChange={(event) => update({ endDate: event.target.value })}
                />
              </div>
            </div>
          ) : (
            <ExistingTripPicker
              trips={trips}
              loading={loadingTrips}
              error={tripsError}
              selectedId={form.targetTripId}
              onSelect={(targetTripId) => update({ targetTripId })}
            />
          )}

          {error ? (
            <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
              <ErrorText>{error}</ErrorText>
            </p>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
