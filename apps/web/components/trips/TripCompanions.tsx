'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useRef, useState } from 'react';
import { Loader2, UserPlus, Users, X } from 'lucide-react';
import { tripApi } from '@pinvi/api-client';
import type { TripCompanionResponse, TripCompanionRole } from '@pinvi/schemas';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { ROLE_LABEL, companionDisplayName, companionJoined } from '@pinvi/domain';

const ROLES: TripCompanionRole[] = ['editor', 'viewer', 'co_owner'];

export interface TripCompanionsProps {
  tripId: string;
  companions: TripCompanionResponse[];
  onChanged: () => void | Promise<unknown>;
}

export function TripCompanions({ tripId, companions, onChanged }: TripCompanionsProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TripCompanionRole>('editor');
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<TripCompanionResponse | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);

  const invite = async () => {
    const trimmed = email.trim();
    if (!trimmed) {
      setError('이메일을 입력하세요.');
      return;
    }
    setInviting(true);
    setError(null);
    try {
      await tripApi(apiClient).inviteMember(tripId, { email: trimmed, role });
      setEmail('');
      await onChanged();
    } catch (err) {
      setError(publicErrorText(err, '초대에 실패했습니다.'));
    } finally {
      setInviting(false);
    }
  };

  const remove = async () => {
    if (!pendingRemove) return;
    setRemoving(true);
    setError(null);
    try {
      await tripApi(apiClient).removeMember(tripId, pendingRemove.companion_id);
      await onChanged();
    } catch (err) {
      setError(publicErrorText(err, '제거에 실패했습니다.'));
    } finally {
      setRemoving(false);
      setPendingRemove(null);
    }
  };

  return (
    <section
      className="space-y-3 rounded-sm border border-hairline bg-canvas p-4"
      aria-label="동반자"
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-sm font-bold text-ink outline-hidden"
      >
        <Users className="h-4 w-4 text-primary" aria-hidden="true" />
        동반자 ({companions.length})
      </h2>

      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 text-xs font-semibold text-ink">
          이메일
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="friend@example.com"
            className="mt-1 block min-h-11 w-full rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring"
          />
        </label>
        <label className="text-xs font-semibold text-ink">
          권한
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as TripCompanionRole)}
            className="mt-1 block min-h-11 rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void invite()}
          disabled={!inviting && !email.trim()}
          {...pendingProps(inviting)}
          className="inline-flex min-h-11 items-center gap-1 rounded-sm bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
        >
          {inviting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <UserPlus className="h-4 w-4" aria-hidden="true" />
          )}
          초대
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {companions.length > 0 && (
        <ul className="space-y-1" data-testid="companion-list">
          {companions.map((companion) => (
            <li
              key={companion.companion_id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline px-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2 text-ink">
                <span className="font-medium">{companionDisplayName(companion)}</span>
                <span className="rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs text-muted">
                  {ROLE_LABEL[companion.role]}
                </span>
                <span className="text-xs text-muted">
                  {companionJoined(companion) ? '참여' : '초대됨'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setPendingRemove(companion)}
                aria-label="동반자 제거"
                className="inline-flex h-7 items-center gap-1 rounded-sm border border-hairline px-2 text-xs font-semibold text-muted hover:bg-error-bg hover:text-error-text"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                제거
              </button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingRemove != null}
        tone="danger"
        title="이 동반자를 제거할까요?"
        description="이 여행의 동반자에서 바로 빠집니다. 필요하면 다시 초대할 수 있습니다."
        confirmLabel="제거"
        busy={removing}
        onConfirm={() => void remove()}
        onCancel={() => setPendingRemove(null)}
        returnFocusRef={headingRef}
        testId="companion-remove"
      >
        {pendingRemove && (
          <p className="rounded-sm bg-surface-soft px-3 py-2 wrap-anywhere">
            {companionDisplayName(pendingRemove)}
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}
