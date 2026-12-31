'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadFailure } from '@/components/app/LoadFailure';
import { UnsavedInput } from '@/components/ui/useDiscardGuard';
import { apiClient, sharedApiClient } from '@/lib/api';
import { sharedLoginHref } from '@/lib/loginReturnTo';
import { pendingProps } from '@kor-travel/ui/pending';
import { ApiError, authApi, tripApi } from '@pinvi/api-client';
import { canDeleteComment } from '@pinvi/domain';
import type { TripCommentResponse } from '@pinvi/schemas';
import { Loader2, MessageSquare, Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const displayFormatter1 = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'short',
  timeStyle: 'short',
});

function formatDateTime(value: string): string {
  return displayFormatter1.format(new Date(value));
}

export interface TripCommentsProps {
  tripId: string;
  ownerUserId?: string | null;
  refreshKey?: number;
  sharedToken?: string;
  sharedViewerId?: string | null;
  authRevision?: number;
}

function advanceLoadRevision(sequence: { current: number }) {
  return ++sequence.current;
}

export function TripComments({
  tripId,
  ownerUserId,
  refreshKey = 0,
  sharedToken,
  sharedViewerId = null,
  authRevision = 0,
}: TripCommentsProps) {
  // 받은 댓글과 실패를 함께 바꾼다. 다시 읽기에 실패해도 받은 댓글은 남긴다.
  const [{ comments, loadError }, setList] = useState<{
    comments: TripCommentResponse[] | null;
    loadError: string | null;
  }>({ comments: null, loadError: null });
  const [memberId, setMemberId] = useState<string | null>(null);
  const currentUserId = sharedToken ? sharedViewerId : memberId;
  const canWrite = !sharedToken || !!sharedViewerId;
  const [loginRequiredAt, setLoginRequiredAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TripCommentResponse | null>(null);
  // 지운 댓글의 단추는 사라진다. 그때 포커스를 돌려줄 자리다.
  const deleteReturnRef = useRef<HTMLElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const loadRevision = useRef(0);
  const reload = useCallback(async () => {
    const revision = advanceLoadRevision(loadRevision);
    try {
      const result = await (sharedToken
        ? tripApi(sharedApiClient).listSharedComments(tripId, sharedToken)
        : tripApi(apiClient).listComments(tripId));
      if (revision !== loadRevision.current) return;
      setList({ comments: result, loadError: null });
    } catch (err) {
      if (revision !== loadRevision.current) return;
      const message = publicErrorText(err, '댓글을 불러오지 못했습니다.');
      setList((prev) => ({ ...prev, loadError: message }));
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  }, [tripId, sharedToken]);

  useEffect(() => {
    if (sharedToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const me = await authApi(apiClient).me();
        if (!cancelled) setMemberId(me.user_id);
      } catch {
        /* 비로그인/실패는 삭제 버튼만 숨김. */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sharedToken]);

  useEffect(() => {
    void (async () => {
      await reload();
    })();
    if (!sharedToken)
      return () => {
        advanceLoadRevision(loadRevision);
      };
    const timer = setInterval(() => {
      void reload();
    }, 30_000);
    return () => {
      advanceLoadRevision(loadRevision);
      clearInterval(timer);
    };
  }, [reload, refreshKey, sharedToken]);

  const post = async () => {
    const trimmed = body.trim();
    if (!trimmed) return;
    setPosting(true);
    setError(null);
    setLoginRequiredAt(null);
    try {
      if (sharedToken) {
        await tripApi(sharedApiClient).createSharedComment(tripId, sharedToken, {
          body: trimmed,
          target_type: 'trip',
        });
      } else {
        await tripApi(apiClient).createComment(tripId, { body: trimmed, target_type: 'trip' });
      }
      setBody('');
      await reload();
    } catch (err) {
      if (sharedToken && err instanceof ApiError && err.status === 401)
        setLoginRequiredAt(authRevision);
      else setError(publicErrorText(err, '댓글 작성에 실패했습니다.'));
    } finally {
      setPosting(false);
    }
  };

  const remove = async () => {
    if (!pendingDelete) return;
    const commentId = pendingDelete.comment_id;
    setBusyId(commentId);
    setError(null);
    setLoginRequiredAt(null);
    try {
      if (sharedToken) {
        await tripApi(sharedApiClient).deleteSharedComment(tripId, sharedToken, commentId);
      } else {
        await tripApi(apiClient).deleteComment(tripId, commentId);
      }
      deleteReturnRef.current = inputRef.current;
      await reload();
    } catch (err) {
      if (sharedToken && err instanceof ApiError && err.status === 401)
        setLoginRequiredAt(authRevision);
      else setError(publicErrorText(err, '삭제에 실패했습니다.'));
    } finally {
      setBusyId(null);
      setPendingDelete(null);
    }
  };

  return (
    <section
      className="space-y-3 rounded-sm border border-hairline bg-canvas p-4"
      aria-label="댓글"
    >
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
        <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
        댓글
      </h2>

      {canWrite && loginRequiredAt === authRevision && (
        <p role="alert" className="text-sm text-muted">
          작성하려면{' '}
          <a
            className="focus-ring underline"
            target="_blank"
            rel="noopener noreferrer"
            href={sharedLoginHref(tripId)}
          >
            새 탭에서 로그인
          </a>
          한 뒤 이 화면에서 다시 작성해 주세요. 입력은 유지됩니다.
        </p>
      )}

      <UnsavedInput
        unsaved={canWrite && !!body.trim()}
        busy={posting}
        onDiscard={() => setBody('')}
      />
      {canWrite && (
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="여행에 대한 의견을 남겨보세요."
            aria-label="댓글 입력"
            className="min-w-0 flex-1 rounded-sm border border-muted px-2 py-1 text-base text-ink focus-ring"
          />
          <button
            type="button"
            onClick={() => void post()}
            disabled={!posting && !body.trim()}
            {...pendingProps(posting)}
            className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-full bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
          >
            {posting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            작성
          </button>
        </div>
      )}

      {canWrite && error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {loadError && <LoadFailure message={loadError} onRetry={reload} />}

      {loading ? (
        <div className="flex h-16 items-center justify-center text-sm text-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          불러오는 중…
        </div>
      ) : comments == null ? null : comments.length === 0 ? (
        <p className="rounded-sm bg-surface-soft px-3 py-2 text-sm text-muted">
          아직 댓글이 없습니다.
        </p>
      ) : (
        <ul className="space-y-2" data-testid="trip-comment-list">
          {comments.map((comment) => (
            <li key={comment.comment_id} className="rounded-sm border border-hairline px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-ink">
                  {comment.body}
                </p>
                {canDeleteComment(comment, currentUserId, ownerUserId) && (
                  <button
                    type="button"
                    onClick={(event) => {
                      deleteReturnRef.current = event.currentTarget;
                      setPendingDelete(comment);
                    }}
                    disabled={busyId === comment.comment_id}
                    aria-label="댓글 삭제"
                    className="focus-ring -my-1.5 -mr-2 inline-flex size-12 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-error-bg hover:text-error-text disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted">{formatDateTime(comment.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={canWrite && pendingDelete != null}
        tone="danger"
        title="이 댓글을 삭제할까요?"
        description="삭제하면 되돌릴 수 없습니다."
        confirmLabel="삭제"
        busy={busyId != null}
        onConfirm={() => void remove()}
        onCancel={() => setPendingDelete(null)}
        returnFocusRef={deleteReturnRef}
        testId="trip-comment-delete"
      >
        <p className="line-clamp-3 whitespace-pre-wrap rounded-sm bg-surface-soft px-3 py-2 wrap-anywhere">
          {pendingDelete?.body}
        </p>
      </ConfirmDialog>
    </section>
  );
}
