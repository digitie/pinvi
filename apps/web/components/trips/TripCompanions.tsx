'use client';

import { useRecentAccount } from '@/lib/useRecentAccount';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { useRef, useState, type RefObject } from 'react';
import { Loader2, UserRound, UserPlus, Users, X } from 'lucide-react';
import { authApi, tripApi, type InviteRole } from '@pinvi/api-client';
import type { TripCompanionResponse, TripCompanionRole } from '@pinvi/schemas';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { UnsavedInput } from '@/components/ui/useDiscardGuard';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { ROLE_LABEL, companionDisplayName, companionJoined } from '@pinvi/domain';
import { useRecentInviteEmails } from '@pinvi/hooks';

const inviteStorage = () => window.localStorage;

async function lookupAccount() {
  return (await authApi(apiClient).me()).user_id;
}

const ROLES: TripCompanionRole[] = ['editor', 'viewer', 'co_owner'];

export interface TripCompanionsProps {
  tripId: string;
  isOwner: boolean;
  myId?: string;
  companions: TripCompanionResponse[];
  onChanged: () => void | Promise<unknown>;
}

export function TripCompanions({
  tripId,
  companions,
  onChanged,
  isOwner,
  myId,
}: TripCompanionsProps) {
  const [pending, setPending] = useState<MemberAction | null>(null);
  const [reissuing, setReissuing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);

  const reissue = async (companion: TripCompanionResponse) => {
    if (!isOwner || companionJoined(companion) || reissuing) return;
    setReissuing(companion.companion_id);
    setError(null);
    setNotice(null);
    try {
      await tripApi(apiClient).reissueEmailInvite(tripId, companion.companion_id);
      setNotice(`${companionDisplayName(companion)} 초대 메일을 재발급했습니다.`);
      await onChanged();
    } catch (err) {
      setError(publicErrorText(err, '초대 메일을 재발급하지 못했습니다.'));
    } finally {
      setReissuing(null);
    }
  };

  function clearFeedback() {
    setError(null);
    setNotice(null);
  }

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

      {isOwner && (
        <EmailInviteForm
          tripId={tripId}
          companions={companions}
          onChanged={onChanged}
          onStart={clearFeedback}
          setError={setError}
        />
      )}

      {isOwner && notice && (
        <p role="status" className="text-sm text-success-text wrap-anywhere">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-xs text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      {companions.length > 0 && (
        <ul className="space-y-1" data-testid="companion-list">
          {companions.map((companion) => (
            <CompanionRow
              key={companion.companion_id}
              companion={companion}
              myId={myId}
              isOwner={isOwner}
              reissuing={reissuing}
              reissue={reissue}
              onAction={setPending}
            />
          ))}
        </ul>
      )}

      {isOwner && pending && (
        <MemberDialog
          tripId={tripId}
          action={pending}
          onChanged={onChanged}
          onStart={clearFeedback}
          setError={setError}
          headingRef={headingRef}
          close={() => setPending(null)}
        />
      )}
    </section>
  );
}

function CompanionRow({
  companion,
  myId,
  isOwner,
  reissuing,
  reissue,
  onAction,
}: {
  companion: TripCompanionResponse;
  myId?: string;
  isOwner: boolean;
  reissuing: string | null;
  reissue: (companion: TripCompanionResponse) => Promise<void>;
  onAction: (action: MemberAction) => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline px-3 py-2 text-sm">
      <span className="flex items-center gap-2 text-ink">
        <span className="font-medium wrap-anywhere">
          {companion.companion_id === myId ? '나' : companionDisplayName(companion)}
        </span>
        <span className="rounded-sm bg-surface-soft px-1.5 py-0.5 text-xs text-muted">
          {ROLE_LABEL[companion.role]}
        </span>
        <span className="text-xs text-muted">{companionJoined(companion) ? '참여' : '초대됨'}</span>
      </span>
      {isOwner && (
        <div className="flex flex-wrap items-center gap-1">
          {companionJoined(companion) ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onAction({ kind: 'role', companion })}
            >
              역할 변경
            </Button>
          ) : (
            companion.user_id == null &&
            companion.invited_email && (
              <Button
                variant="secondary"
                size="sm"
                loading={reissuing === companion.companion_id}
                disabled={!!reissuing}
                onClick={() => void reissue(companion)}
              >
                초대 메일 재발급
              </Button>
            )
          )}
          <button
            type="button"
            disabled={reissuing === companion.companion_id}
            onClick={() => onAction({ kind: 'remove', companion })}
            aria-label={companionJoined(companion) ? '동반자 제거' : '초대 취소'}
            className="inline-flex min-h-12 items-center gap-1 rounded-full bg-surface-strong px-2 text-xs font-semibold text-muted hover:bg-error-bg hover:text-error-text"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {companionJoined(companion) ? '제거' : '초대 취소'}
          </button>
        </div>
      )}
    </li>
  );
}

type MemberAction = { kind: 'role' | 'remove'; companion: TripCompanionResponse };
type MutationProps = Pick<TripCompanionsProps, 'tripId' | 'onChanged'> & {
  onStart: () => void;
  setError: (error: string | null) => void;
};

function EmailInviteForm({
  tripId,
  companions,
  onChanged,
  onStart,
  setError,
}: MutationProps & Pick<TripCompanionsProps, 'companions'>) {
  const { account } = useRecentAccount(lookupAccount);
  const recent = useRecentInviteEmails(account, inviteStorage);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TripCompanionRole>('viewer');
  const [inviting, setInviting] = useState(false);
  const invite = async () => {
    onStart();
    const trimmed = email.trim();
    if (!trimmed) {
      setError('이메일을 입력하세요.');
      return;
    }
    if (
      companions.some(
        (item) =>
          !companionJoined(item) && item.invited_email?.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setError(
        '이미 초대 대기 중입니다. 아래 목록에서 초대 메일을 재발급하거나 초대를 취소해 주세요.',
      );
      return;
    }
    setInviting(true);
    try {
      await tripApi(apiClient).inviteMember(tripId, { email: trimmed, role });
      recent.remember(trimmed);
      setEmail('');
      await onChanged();
    } catch (err) {
      setError(publicErrorText(err, '초대에 실패했습니다.'));
    } finally {
      setInviting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-end gap-2">
      <UnsavedInput unsaved={!!email.trim()} busy={inviting} onDiscard={() => setEmail('')} />
      <label className="min-w-40 flex-1 text-xs font-semibold text-ink">
        이메일
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="friend@example.com"
          className="mt-1 block min-h-12 w-full rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring"
        />
      </label>
      <label className="text-xs font-semibold text-ink">
        권한
        <select
          value={role}
          onChange={(event) => setRole(event.target.value as TripCompanionRole)}
          className="mt-1 block min-h-12 rounded-sm border border-muted px-2 text-base font-normal text-ink focus-ring"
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
        className="inline-flex min-h-12 items-center gap-1 rounded-full bg-cta px-3 text-sm font-semibold text-on-primary hover:bg-cta-hover disabled:opacity-50 aria-disabled:cursor-wait"
      >
        {inviting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <UserPlus className="h-4 w-4" aria-hidden="true" />
        )}
        초대
      </button>
      {recent.emails.length > 0 && (
        <div className="w-full min-w-0 text-sm text-ink">
          <div className="flex items-center justify-between">
            <strong>최근 공유한 사람</strong>
            <button
              type="button"
              className="min-h-12 px-2 text-muted focus-ring"
              onClick={recent.clear}
            >
              전체 삭제
            </button>
          </div>
          {recent.emails.map((address) => (
            <div key={address} className="flex items-center gap-2">
              <button
                type="button"
                disabled={inviting}
                className="min-h-12 flex-1 break-all text-left focus-ring"
                onClick={() => {
                  onStart();
                  setEmail(address);
                }}
              >
                <UserRound className="mr-3 inline size-4 text-muted" aria-hidden="true" />
                {address}
              </button>
              <button
                type="button"
                aria-label={address + ' 삭제'}
                className="flex h-12 w-11 items-center justify-center text-muted focus-ring"
                onClick={() => recent.remove(address)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MemberDialog({
  tripId,
  action,
  onChanged,
  onStart,
  setError,
  headingRef,
  close,
}: MutationProps & {
  action: MemberAction;
  headingRef: RefObject<HTMLHeadingElement | null>;
  close: () => void;
}) {
  const { companion, kind } = action;
  const [busy, setBusy] = useState(false);
  const [nextRole, setNextRole] = useState<InviteRole>(
    companion.role === 'viewer' ? 'editor' : 'viewer',
  );
  const changing = kind === 'role';
  const joined = companionJoined(companion);

  async function applyMemberChange() {
    if (busy) return;
    onStart();
    setBusy(true);
    try {
      const api = tripApi(apiClient);
      if (changing) await api.updateMemberRole(tripId, companion.companion_id, nextRole);
      else await api.removeMember(tripId, companion.companion_id);
      await onChanged();
    } catch (err) {
      setError(
        publicErrorText(err, changing ? '역할을 변경하지 못했습니다.' : '제거에 실패했습니다.'),
      );
    } finally {
      setBusy(false);
      close();
    }
  }

  const removeTitle = joined ? '이 동반자를 제거할까요?' : '이 초대를 취소할까요?';
  const roleDescription =
    nextRole === 'viewer'
      ? '일정을 보고 댓글을 쓸 수 있습니다. 일정 편집 권한은 사라집니다.'
      : '장소와 일정을 함께 편집할 수 있습니다.';
  return (
    <ConfirmDialog
      open
      tone={changing ? 'default' : 'danger'}
      title={changing ? `${ROLE_LABEL[nextRole]}로 변경할까요?` : removeTitle}
      description={
        changing
          ? roleDescription
          : '이 여행에 접근할 수 없게 됩니다. 필요하면 다시 초대할 수 있습니다.'
      }
      confirmLabel={changing ? '역할 변경' : joined ? '제거' : '초대 취소'}
      busy={busy}
      onConfirm={() => void applyMemberChange()}
      onCancel={close}
      returnFocusRef={headingRef}
      testId={changing ? 'companion-role' : 'companion-remove'}
    >
      <p className="rounded-sm bg-surface-soft px-3 py-2 wrap-anywhere">
        {companionDisplayName(companion)}
      </p>
      {changing && companion.role === 'co_owner' && (
        <label>
          새 역할
          <select
            className="focus-ring ml-2 min-h-12 rounded-sm border border-muted px-2"
            value={nextRole}
            disabled={busy}
            onChange={(event) => setNextRole(event.target.value as InviteRole)}
          >
            <option value="viewer">{ROLE_LABEL.viewer}</option>
            <option value="editor">{ROLE_LABEL.editor}</option>
          </select>
        </label>
      )}
    </ConfirmDialog>
  );
}
