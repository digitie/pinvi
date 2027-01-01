'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { copyText } from '@kor-travel/ui/share-text';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { UncopiedGuard } from '@/components/ui/UnsavedInput';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { tripApi } from '@pinvi/api-client';
import {
  buildShareUrl,
  SHARE_STATUS_LABEL,
  SHARE_VISIBILITY_LABEL,
  shareLinkStatus,
} from '@pinvi/domain';
import type { TripShareLinkVisibility, TripViewShareLink } from '@pinvi/schemas';
import { Copy, ExternalLink, Link2, Loader2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';

const displayFormatter1 = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'medium',
});
const displayFormatter2 = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

const VISIBILITIES: TripShareLinkVisibility[] = ['view_only', 'comment', 'edit'];

function formatDate(value: string | null): string {
  if (!value) return '무기한';
  return displayFormatter1.format(new Date(value));
}

export interface TripShareLinksProps {
  tripId: string;
  shareLinks: TripViewShareLink[];
  onChanged: () => void | Promise<unknown>;
}

/** 만료일 입력과 같은 기준(KST)의 오늘 `YYYY-MM-DD`. */
function todayInSeoul(): string {
  return displayFormatter2.format(new Date());
}

export function TripShareLinks({ tripId, shareLinks, onChanged }: TripShareLinksProps) {
  const [visibility, setVisibility] = useState<TripShareLinkVisibility>('view_only');
  const [expiresAt, setExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<TripViewShareLink | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const create = async () => {
    setError(null);
    setNewUrl(null);
    setNewToken(null);
    // 서버는 지난 만료일을 422 "요청이 올바르지 않습니다."로만 거부한다 — 이유를 필드 옆에서 먼저 알린다.
    if (expiresAt && expiresAt < todayInSeoul()) {
      setError('만료일은 오늘 이후로 선택해 주세요.');
      return;
    }
    setCreating(true);
    try {
      const res = await tripApi(apiClient).createShareToken(tripId, {
        visibility,
        expires_at: expiresAt ? new Date(`${expiresAt}T23:59:59+09:00`).toISOString() : null,
      });
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setNewUrl(buildShareUrl(origin, tripId, res.token));
      setNewToken(res.token);
      setExpiresAt('');
      await onChanged();
    } catch (err) {
      setError(publicErrorText(err, '공유 링크를 만들지 못했습니다.'));
    } finally {
      setCreating(false);
    }
  };

  const revoke = async () => {
    if (!pendingRevoke) return;
    setRevoking(true);
    setError(null);
    try {
      await tripApi(apiClient).revokeShareToken(tripId, pendingRevoke.share_id);
      await onChanged();
    } catch (err) {
      setError(publicErrorText(err, '철회에 실패했습니다.'));
    } finally {
      setRevoking(false);
      setPendingRevoke(null);
    }
  };

  return (
    <section
      className="space-y-3 rounded-sm border border-hairline bg-canvas p-4"
      aria-label="공유 링크"
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-sm font-bold text-ink outline-hidden"
      >
        <Link2 className="h-4 w-4 text-primary" aria-hidden="true" />
        공유 링크
      </h2>

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-semibold text-ink">
          권한
          <select
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as TripShareLinkVisibility)}
            className="mt-1 block min-h-12 rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring"
          >
            {VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {SHARE_VISIBILITY_LABEL[v]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-ink">
          만료일(선택)
          <input
            type="date"
            min={todayInSeoul()}
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
            className="mt-1 block min-h-12 rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring"
          />
        </label>
        <button
          type="button"
          onClick={() => void create()}
          {...pendingProps(creating)}
          className="inline-flex min-h-12 items-center gap-1 rounded-full bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
        >
          {creating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          링크 만들기
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {newUrl && (
        <div
          className="space-y-1 rounded-sm bg-success-bg px-3 py-2"
          data-testid="new-share-url"
          onCopy={() => setCopiedUrl(newUrl)}
        >
          <UncopiedGuard key={newUrl} name="링크" copied={copiedUrl === newUrl} />
          <p className="text-xs font-semibold text-success-text">
            링크가 생성됐습니다. 이 주소는 지금만 표시됩니다.
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate text-xs text-ink">{newUrl}</code>
            <button
              type="button"
              onClick={async () => {
                if (await copyText(newUrl)) setCopiedUrl(newUrl);
              }}
              aria-label="링크 복사"
              className="inline-flex h-7 items-center gap-1 rounded-sm border border-hairline bg-canvas px-2 text-xs font-semibold text-ink hover:bg-surface-soft"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              복사
            </button>
            {newToken && (
              <Link
                href={`/shared/${tripId}/${newToken}`}
                prefetch={false}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-sm border border-hairline bg-canvas px-2 text-xs font-semibold text-ink hover:bg-surface-soft"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                열기
              </Link>
            )}
          </div>
        </div>
      )}

      {shareLinks.length > 0 && (
        <ul className="space-y-1" data-testid="share-link-list">
          {shareLinks.map((link) => {
            const status = shareLinkStatus(link);
            return (
              <li
                key={link.share_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline px-3 py-2 text-sm"
              >
                <span className="flex items-center gap-2 text-ink">
                  <span className="font-medium">{SHARE_VISIBILITY_LABEL[link.visibility]}</span>
                  <span className="rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs text-muted">
                    {SHARE_STATUS_LABEL[status]}
                  </span>
                  <span className="text-xs text-muted">만료 {formatDate(link.expires_at)}</span>
                </span>
                {status === 'active' && (
                  <button
                    type="button"
                    onClick={() => setPendingRevoke(link)}
                    aria-label="공유 링크 철회"
                    className="inline-flex h-7 items-center gap-1 rounded-sm border border-hairline px-2 text-xs font-semibold text-muted hover:bg-error-bg hover:text-error-text"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    철회
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={pendingRevoke != null}
        tone="danger"
        title="이 공유 링크를 철회할까요?"
        description="이 주소로는 더 이상 여행을 열 수 없습니다. 되돌릴 수 없으며, 다시 공유하려면 새 링크를 만들어야 합니다."
        confirmLabel="철회"
        busy={revoking}
        onConfirm={() => void revoke()}
        onCancel={() => setPendingRevoke(null)}
        returnFocusRef={headingRef}
        testId="share-link-revoke"
      >
        {pendingRevoke && (
          <p className="rounded-sm bg-surface-soft px-3 py-2">
            {SHARE_VISIBILITY_LABEL[pendingRevoke.visibility]} · 만료{' '}
            {formatDate(pendingRevoke.expires_at)}
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}
