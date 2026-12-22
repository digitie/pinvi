'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Copy, Loader2, Pencil, Trash2 } from 'lucide-react';
import { ApiError, tripApi } from '@pinvi/api-client';
import { OverflowMenu } from '@/components/trips/OverflowMenu';
import { overflowMenuItemClass } from '@/components/trips/overflowMenuItemClass';
import { leaveUnsaved } from '@/components/ui/useDiscardGuard';
import { apiClient } from '@/lib/api';

export interface TripActionsProps {
  tripId: string;
  /**
   * 주면 편집·복사·삭제를 "⋯" 메뉴 하나로 묶는다(2026-12-12 소유자 요청 — 자주 쓰지 않는 동작은
   * 한 단계 안으로). 메뉴의 "여행 편집"이 이 콜백을 부른다.
   */
  menuOnEdit?: () => void;
}

export function TripActions({ tripId, menuOnEdit }: TripActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<'copy' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const deleteButtonRef = useRef<HTMLButtonElement | null>(null);

  const copy = async () => {
    setBusy('copy');
    setError(null);
    try {
      const res = await tripApi(apiClient).copy(tripId);
      router.push(`/trips/${res.trip.trip_id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '복사에 실패했습니다.');
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('delete');
    setError(null);
    try {
      await tripApi(apiClient).delete(tripId);
      router.push('/trips');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '삭제에 실패했습니다.');
      setBusy(null);
    }
  };

  if (menuOnEdit) {
    return (
      <OverflowMenu
        label="여행 메뉴"
        testId="trip-actions-menu"
        // 메뉴를 닫으면 삭제 확인·오류를 지운다 — 다시 열었을 때 한 번 누름으로 지워지지 않게(적대 리뷰).
        onOpenChange={(open) => {
          if (!open && busy === null) {
            setConfirming(false);
            setError(null);
          }
        }}
      >
        {({ closeThen }) => (
          <div className="flex flex-col" data-testid="trip-actions">
            <button
              type="button"
              onClick={() => closeThen(menuOnEdit)}
              className={overflowMenuItemClass()}
              data-testid="trip-edit"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              여행 편집
            </button>
            <button
              type="button"
              onClick={() => leaveUnsaved(() => void copy())}
              disabled={busy !== null}
              className={overflowMenuItemClass()}
            >
              {busy === 'copy' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              여행 복사
            </button>
            {confirming ? (
              <div className="flex gap-1 p-1">
                <button
                  type="button"
                  onClick={() => void remove()}
                  disabled={busy !== null}
                  data-testid="trip-delete-confirm"
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-sm bg-error-text px-2 text-sm font-semibold text-on-primary disabled:opacity-50"
                >
                  {busy === 'delete' && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  삭제 확인
                </button>
                <button
                  type="button"
                  // 확인 줄로 바뀌면 안전한 쪽(취소)에 포커스를 둔다 — 누른 버튼이 사라져 포커스를 잃지 않게.
                  autoFocus
                  onClick={() => {
                    setConfirming(false);
                    window.setTimeout(() => deleteButtonRef.current?.focus(), 0);
                  }}
                  className="min-h-11 flex-1 rounded-sm border border-hairline px-2 text-sm font-semibold text-ink hover:bg-surface-soft"
                >
                  취소
                </button>
              </div>
            ) : (
              <button
                ref={deleteButtonRef}
                type="button"
                onClick={() => setConfirming(true)}
                disabled={busy !== null}
                className={overflowMenuItemClass(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                여행 삭제
              </button>
            )}
            {error && (
              <p
                role="alert"
                className="m-1 rounded-sm bg-error-bg px-2 py-1 text-xs text-error-text"
              >
                {error}
              </p>
            )}
          </div>
        )}
      </OverflowMenu>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1" data-testid="trip-actions">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => leaveUnsaved(() => void copy())}
          disabled={busy !== null}
          className="inline-flex min-h-11 items-center gap-1 rounded-sm border border-hairline bg-canvas px-2.5 text-sm font-semibold text-ink hover:bg-surface-soft disabled:opacity-50"
        >
          {busy === 'copy' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          복사
        </button>
        {confirming ? (
          <span className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy !== null}
              data-testid="trip-delete-confirm"
              className="inline-flex min-h-11 items-center gap-1 rounded-sm bg-error-text px-2.5 text-sm font-semibold text-on-primary disabled:opacity-50"
            >
              {busy === 'delete' && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              삭제 확인
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-sm border border-hairline px-2.5 text-sm font-semibold text-ink hover:bg-surface-soft"
            >
              취소
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={busy !== null}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm border border-hairline bg-canvas px-2.5 text-sm font-semibold text-muted hover:bg-error-bg hover:text-error-text disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            삭제
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-2 py-1 text-xs text-error-text">
          {error}
        </p>
      )}
    </div>
  );
}
