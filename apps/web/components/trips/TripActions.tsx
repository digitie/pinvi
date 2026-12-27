'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { z } from 'zod';
import { Sparkles, Copy, Loader2, LogOut, Pencil, Trash2 } from 'lucide-react';
import { tripApi } from '@pinvi/api-client';
import { OverflowMenu } from '@/components/trips/OverflowMenu';
import { overflowMenuItemClass } from '@/components/trips/overflowMenuItemClass';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { leaveUnsaved } from '@/components/ui/useDiscardGuard';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';

export interface TripActionsProps {
  tripId: string;
  isOwner: boolean;
  canLeave: boolean;
  canEdit: boolean;
  /** 삭제 확인 창에 보이는 이름. */
  title?: string | null;
  /**
   * 편집·복사·삭제는 "⋯" 메뉴 하나로 묶는다(2026-12-12 소유자 요청 — 자주 쓰지 않는 동작은
   * 한 단계 안으로). 메뉴의 "여행 편집"이 이 콜백을 부른다.
   */
  menuOnEdit: () => void;
}

export function TripActions({
  tripId,
  title,
  menuOnEdit,
  canEdit,
  isOwner,
  canLeave,
}: TripActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<'copy' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState<'delete' | 'leave' | null>(null);
  const leaving = confirming === 'leave';
  const [error, setError] = useState<string | null>(null);

  const [batch, setBatch] = useState<{ count: number; done: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  async function enrich(maximum?: number) {
    setChecking(true);
    setError(null);
    try {
      const result = await apiClient.request(
        '/trips/' + encodeURIComponent(tripId) + '/pois/ai-backfill',
        {
          method: 'POST',
          body: JSON.stringify({ maximum }),
          schema: z.object({ count: z.number().int().nonnegative() }),
        },
      );
      setBatch({ count: result.count, done: maximum !== undefined || result.count === 0 });
    } catch (err) {
      setError(publicErrorText(err, '장소 보강 요청을 확인하지 못했습니다.'));
      setBatch(null);
    } finally {
      setChecking(false);
    }
  }

  const copy = async () => {
    setBusy('copy');
    setError(null);
    try {
      const res = await tripApi(apiClient).copy(tripId);
      router.push(`/trips/${res.trip.trip_id}`);
    } catch (err) {
      setError(publicErrorText(err, '복사에 실패했습니다.'));
      setBusy(null);
    }
  };

  const remove = async () => {
    if (leaving ? !canLeave : !isOwner) return;
    setBusy('delete');
    setError(null);
    try {
      if (leaving) {
        await tripApi(apiClient).leaveTrip(tripId);
        router.replace('/trips');
      } else {
        await tripApi(apiClient).delete(tripId);
        router.push('/trips');
      }
    } catch (err) {
      setError(
        publicErrorText(err, leaving ? '여행에서 나가지 못했습니다.' : '삭제에 실패했습니다.'),
      );
      setBusy(null);
    }
  };

  if (!isOwner && !canLeave) return null;

  const errorNotice = error && (
    <p role="alert" className="m-1 rounded-sm bg-error-bg px-2 py-1 text-xs text-error-text">
      <ErrorText>{error}</ErrorText>
    </p>
  );

  return (
    <>
      <OverflowMenu
        label="여행 메뉴"
        testId="trip-actions-menu"
        // 메뉴를 닫으면 지난 오류를 지운다.
        onOpenChange={(open) => {
          if (!open && busy === null) setError(null);
        }}
      >
        {({ closeThen }) => (
          <div className="flex flex-col" data-testid="trip-actions">
            {isOwner && (
              <button
                type="button"
                className={overflowMenuItemClass()}
                disabled={checking}
                onClick={() => closeThen(() => void enrich())}
              >
                <Sparkles className="size-4" aria-hidden="true" />
                장소 AI 일괄 보강
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => closeThen(menuOnEdit)}
                className={overflowMenuItemClass()}
                data-testid="trip-edit"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                여행 편집
              </button>
            )}
            <button
              type="button"
              onClick={() => leaveUnsaved(() => void copy())}
              disabled={!(busy === 'copy') && busy !== null}
              {...pendingProps(busy === 'copy')}
              className={overflowMenuItemClass()}
            >
              {busy === 'copy' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              여행 복사
            </button>
            <button
              type="button"
              onClick={() => closeThen(() => setConfirming(isOwner ? 'delete' : 'leave'))}
              disabled={busy !== null}
              className={overflowMenuItemClass(true)}
            >
              {isOwner ? (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <LogOut className="h-4 w-4" aria-hidden="true" />
              )}
              {isOwner ? '여행 삭제' : '여행 나가기'}
            </button>
            {!isOwner && !confirming && errorNotice}
          </div>
        )}
      </OverflowMenu>
      {isOwner && (
        <BatchNotice
          batch={batch}
          checking={checking}
          close={() => setBatch(null)}
          enrich={enrich}
          error={confirming ? null : error}
        />
      )}
      <ConfirmDialog
        open={leaving ? canLeave : confirming === 'delete' && isOwner}
        tone="danger"
        title={leaving ? '이 여행에서 나갈까요?' : '이 여행을 삭제할까요?'}
        description={
          leaving
            ? '동행 목록에서 빠지고 여행에 접근할 수 없게 됩니다. 다시 참여하려면 새 초대가 필요합니다.'
            : `${title ? `${title} · ` : ''}30일 동안 휴지통에 남고, 그 안에 되살릴 수 있습니다.`
        }
        confirmLabel={leaving ? '여행 나가기' : '여행 삭제'}
        busy={busy === 'delete'}
        onConfirm={() => void remove()}
        onCancel={() => {
          setConfirming(null);
          setError(null);
        }}
        testId={leaving ? 'trip-leave' : 'trip-delete'}
      >
        {errorNotice || undefined}
      </ConfirmDialog>
    </>
  );
}

function BatchNotice({
  batch,
  checking,
  close,
  enrich,
  error,
}: {
  batch: { count: number; done: boolean } | null;
  checking: boolean;
  close: () => void;
  enrich: (n: number) => Promise<void>;
  error: string | null;
}) {
  if (!batch)
    return error ? (
      <p role="alert" className="text-xs text-error-text">
        <ErrorText>{error}</ErrorText>
      </p>
    ) : null;
  const { count, done } = batch;
  return (
    <ConfirmDialog
      open
      title="장소 AI 일괄 보강"
      description={
        done
          ? count
            ? `${count}곳을 대기열에 추가했습니다. 조사가 끝나는 대로 장소 상세에 표시됩니다.`
            : '새로 검색할 장소가 없습니다.'
          : `미검색 장소 ${count}곳을 확인합니다. 중복 장소를 제외하고 실패 시 1회 재시도를 포함해 최대 ${count * 2}회의 유료 검색이 발생합니다. 지원하지 않는 장소는 제외됩니다.`
      }
      confirmLabel={done ? '확인' : '보강 시작'}
      busy={checking}
      onCancel={close}
      onConfirm={() => (done ? close() : void enrich(count))}
    />
  );
}
