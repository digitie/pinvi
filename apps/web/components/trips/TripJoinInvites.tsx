'use client';

import { pendingFormProps, useSingleRun } from '@kor-travel/ui/pending';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { copyText } from '@kor-travel/ui/share-text';
import {
  tripApi,
  type InviteRole,
  type JoinInvite,
  type JoinInviteInput,
  type JoinRequest,
} from '@pinvi/api-client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { UncopiedGuard, UnsavedInput } from '@/components/ui/UnsavedInput';
import { apiClient } from '@/lib/api';
import { publicErrorText } from '@/lib/errorText';

const roleLabel = { viewer: '보기·댓글', editor: '함께 편집' };
const field =
  'focus-ring mt-1 block min-h-12 w-full rounded-sm border border-muted px-2 text-base font-normal text-ink';
const date = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Seoul',
});

function inviteStatus(invite: JoinInvite, now: number) {
  if (invite.revoked_at) return '철회됨';
  if (invite.used_count >= invite.max_uses) return '모집 완료';
  if (Date.parse(invite.expires_at) <= now) return '만료됨';
  return null;
}

/** 처음 값과 달라진 칸이 있는지. `common`이면 두 방식이 함께 쓰는 칸만 본다. */
function changedFields(form: HTMLFormElement, common = false) {
  const fields = new FormData(form);
  return (
    fields.get('role') !== 'viewer' ||
    fields.get('days') !== '7' ||
    (!common && ((fields.get('limit') ?? '5') !== '5' || !!fields.get('email')))
  );
}

function InviteForm({
  busy,
  creating,
  created,
  create,
}: {
  /** 방금 만든 초대. 바뀌면 쓰던 입력은 보낸 것이다. */
  created: string | undefined;
  busy: boolean;
  creating: boolean;
  create: (input: JoinInviteInput) => void;
}) {
  const [group, setGroup] = useState(false);
  const [typed, setTyped] = useState(false);
  const [sent, setSent] = useState(created);
  if (sent !== created) {
    setSent(created);
    if (created) setTyped(false);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') ?? '').trim();
    create({
      mode: group ? 'group' : 'single',
      role: fields.get('role') as InviteRole,
      expires_in_days: Number(fields.get('days')),
      max_uses: group ? Number(fields.get('limit')) : 1,
      ...(!group && email ? { email } : {}),
    });
  }
  return (
    <form
      onSubmit={submit}
      onChange={(event) => setTyped(group || changedFields(event.currentTarget))}
      {...pendingFormProps(busy)}
      className="space-y-3"
    >
      <UnsavedInput unsaved={typed} busy={creating} />
      <fieldset disabled={busy} className="min-w-0 space-y-3 text-xs font-semibold text-ink">
        <div className="grid grid-cols-2 gap-2">
          <label>
            초대 방식
            <select
              className={field}
              value={group ? 'group' : 'single'}
              onChange={(event) => {
                const next = event.target.value === 'group';
                setGroup(next);
                // 방식마다 다른 마지막 칸은 새로 비운다.
                setTyped(next || changedFields(event.currentTarget.form!, true));
                event.stopPropagation();
              }}
            >
              <option value="single">일대일</option>
              <option value="group">단체</option>
            </select>
          </label>
          <label>
            동행 권한
            <select name="role" className={field} defaultValue="viewer">
              <option value="viewer">보기·댓글</option>
              <option value="editor">함께 편집</option>
            </select>
          </label>
          <label>
            유효 기간(일)
            <input
              name="days"
              className={field}
              type="number"
              min={1}
              max={30}
              required
              defaultValue={7}
            />
          </label>
          {group ? (
            <label key="limit">
              모집 인원(명)
              <input
                name="limit"
                className={field}
                type="number"
                min={2}
                max={50}
                required
                defaultValue={5}
              />
            </label>
          ) : (
            <label key="email" className="col-span-2">
              인증 이메일(선택)
              <input
                name="email"
                className={field}
                type="email"
                placeholder="friend@example.com"
                maxLength={320}
              />
            </label>
          )}
        </div>
        <p className="font-normal text-muted">
          {group
            ? '2~50명을 초대할 수 있습니다. 소유자가 요청을 승인해야 참여합니다.'
            : '한 명만 참여할 수 있습니다. 이메일을 비워 두면 링크를 먼저 수락한 사람이 참여합니다.'}
        </p>
      </fieldset>
      <Button type="submit" fullWidth loading={creating} disabled={!creating && busy}>
        초대 링크 만들기
      </Button>
    </form>
  );
}

function NewInviteUrl({ url }: { url: string }) {
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  async function copy() {
    const result = await copyText(url);
    if (result) setCopied(true);
    setNotice(result ? '복사했습니다.' : '주소를 선택해 직접 복사해 주세요.');
  }
  return (
    <div className="space-y-2 rounded-sm bg-surface-soft p-3" onCopy={() => setCopied(true)}>
      <UncopiedGuard name="링크" copied={copied} />
      <p>이 주소는 지금만 표시됩니다. 화면을 떠나기 전에 복사해 주세요.</p>
      <input
        className={field}
        aria-label="새 동행 초대 주소"
        readOnly
        value={url}
        onFocus={(event) => event.target.select()}
      />
      <Button variant="secondary" size="sm" onClick={() => void copy()}>
        초대 링크 복사
      </Button>
      <p role="status">{notice}</p>
    </div>
  );
}

function ReissueForm({
  invite,
  busy,
  reissuing,
  create,
}: {
  invite: JoinInvite;
  busy: boolean;
  reissuing: boolean;
  create: (input: JoinInviteInput) => void;
}) {
  const bound = invite.email_bound || !!invite.email;
  const [typed, setTyped] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
    if (busy || (bound && (!email || invite.mode !== 'single'))) return;
    create({
      role: invite.role,
      mode: invite.mode,
      max_uses: invite.max_uses,
      expires_in_days: 7,
      ...(bound ? { email } : {}),
    });
  }
  return (
    <form className="space-y-2" onSubmit={submit} {...pendingFormProps(busy)}>
      <UnsavedInput unsaved={typed} busy={reissuing} />
      {bound && (
        <label className="block text-xs font-semibold">
          초대할 인증 이메일 다시 입력
          <input
            name="email"
            type="email"
            required
            onChange={(event) => setTyped(event.target.value !== '')}
            autoComplete="off"
            maxLength={320}
            className={field}
          />
        </label>
      )}
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        loading={reissuing}
        disabled={!reissuing && busy}
      >
        7일간 재발급
      </Button>
    </form>
  );
}

type InviteList = { invites: JoinInvite[]; requests: JoinRequest[]; now: number };

export function TripJoinInvites({
  tripId,
  onChanged,
}: {
  tripId: string;
  onChanged: () => void | Promise<unknown>;
}) {
  const [list, setList] = useState<InviteList | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const busy = pending !== null;
  const [refreshing, setRefreshing] = useState(false);
  const refreshingList = refreshing && !busy;
  const [created, setCreated] = useState<{ invite_id: string; url: string } | null>(null);
  const [closing, setClosing] = useState<JoinInvite | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let live = true;
    void tripApi(apiClient)
      .listJoinInvites(tripId)
      .then((data) => {
        if (!live) return;
        const now = Date.now();
        setList({ ...data, now });
        setCreated((current) => {
          const invite = data.invites.find((item) => item.invite_id === current?.invite_id);
          return invite && inviteStatus(invite, now) ? null : current;
        });
      })
      .catch((err) => {
        if (live) setLoadError(publicErrorText(err, '초대 목록을 불러오지 못했습니다.'));
      })
      .finally(() => {
        if (live) setRefreshing(false);
      });
    return () => {
      live = false;
    };
  }, [tripId, revision]);

  function refresh() {
    setList(null);
    setLoadError(null);
    setRevision((value) => value + 1);
  }

  const [run] = useSingleRun(async (key: string, action: () => Promise<void>) => {
    setPending(key);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(publicErrorText(err, '동행 초대를 처리하지 못했습니다.'));
    } finally {
      setClosing(null);
      setPending(null);
      refresh();
    }
  });

  const api = tripApi(apiClient);
  function create(input: JoinInviteInput, key = 'create') {
    void run(key, async () => {
      setCreated(null);
      const { invite_id, url } = await api.createJoinInvite(tripId, input);
      setCreated({ invite_id, url });
    });
  }

  function decide(request: JoinRequest, decision: 'approve' | 'decline') {
    void run(decision + ':' + request.request_id, async () => {
      await api.decideJoinRequest(tripId, request.request_id, decision);
      if (decision === 'approve') await onChanged();
    });
  }

  return (
    <section
      aria-label="동행 초대 링크"
      className="space-y-4 rounded-sm border border-hairline bg-canvas p-4 text-sm text-ink"
    >
      <h2 className="font-bold" ref={heading} tabIndex={-1}>
        동행 초대 링크
      </h2>
      <InviteForm
        busy={busy}
        creating={pending === 'create'}
        created={created?.invite_id}
        create={create}
      />
      {created && <NewInviteUrl key={created.invite_id} url={created.url} />}
      {error && (
        <p role="alert" className="text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
        <h3 className="font-bold">참여 요청</h3>
        <Button
          variant="ghost"
          size="sm"
          disabled={!refreshingList && busy}
          loading={refreshingList}
          onClick={() => {
            setRefreshing(true);
            refresh();
          }}
        >
          목록 새로고침
        </Button>
      </div>
      {loadError ? (
        <p role="alert">
          <ErrorText>{loadError}</ErrorText>
        </p>
      ) : !list ? (
        <p role="status">초대 목록을 불러오는 중…</p>
      ) : (
        <>
          {list.requests.length === 0 && <p className="text-muted">대기 중인 요청이 없습니다.</p>}
          {list.requests.map((request) => {
            const invite = list.invites.find((item) => item.invite_id === request.invite_id);
            return (
              <div key={request.request_id} className="space-y-1">
                <p className="wrap-anywhere">
                  <strong>{request.nickname}</strong> · {roleLabel[request.role]}
                </p>
                <p className="text-xs text-muted">
                  {date.format(new Date(request.created_at))} 요청
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    loading={pending === 'approve:' + request.request_id}
                    disabled={busy || !invite || !!inviteStatus(invite, list.now)}
                    onClick={() => decide(request, 'approve')}
                  >
                    승인
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={pending === 'decline:' + request.request_id}
                    disabled={busy}
                    onClick={() => decide(request, 'decline')}
                  >
                    거절
                  </Button>
                </div>
              </div>
            );
          })}
          <h3 className="border-t border-hairline pt-3 font-bold">발급한 링크</h3>
          <p className="text-xs text-muted">링크를 닫아도 기존 동행은 그대로 남습니다.</p>
          {list.invites.length === 0 && <p className="text-muted">발급한 링크가 없습니다.</p>}
          {list.invites.map((invite) => {
            const status = inviteStatus(invite, list.now);
            return (
              <div key={invite.invite_id} className="space-y-1">
                <p className="wrap-anywhere">
                  <strong>{invite.mode === 'group' ? '단체' : '일대일'}</strong> ·{' '}
                  {roleLabel[invite.role]} ·{' '}
                  {status ?? `남은 인원 ${invite.max_uses - invite.used_count}명`}
                </p>
                {invite.email_bound && <p className="text-xs text-muted">인증 이메일 지정</p>}
                <p className="text-xs text-muted">
                  {invite.used_count}/{invite.max_uses}명 참여 ·{' '}
                  {date.format(new Date(invite.expires_at))} 만료
                </p>
                {status ? (
                  <ReissueForm
                    invite={invite}
                    busy={busy}
                    reissuing={pending === 'reissue:' + invite.invite_id}
                    create={(input) => create(input, 'reissue:' + invite.invite_id)}
                  />
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => setClosing(invite)}
                  >
                    링크 철회
                  </Button>
                )}
              </div>
            );
          })}
        </>
      )}
      <ConfirmDialog
        open={!!closing}
        busy={busy}
        tone="danger"
        title="이 초대 링크를 철회할까요?"
        description="더 이상 이 링크로 참여할 수 없습니다. 기존 동행은 그대로 남습니다."
        confirmLabel="링크 철회"
        onCancel={() => setClosing(null)}
        returnFocusRef={heading}
        onConfirm={() =>
          closing &&
          void run('revoke', async () => {
            await api.revokeJoinInvite(tripId, closing.invite_id);
            if (created?.invite_id === closing.invite_id) setCreated(null);
          })
        }
      />
    </section>
  );
}
