'use client';

import { useSingleRun } from '@kor-travel/ui/pending';
import { ROLE_LABEL } from '@pinvi/domain';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';
import { forgetMapSession } from '@/lib/mapSession';
import { useMobileWebLayout } from '@/lib/useMobileWebLayout';
import { buttonClassName } from '@/components/ui/button-styles';
import { formatExportTime } from '@/lib/tripExport';
import { Button, ButtonLink } from '@/components/ui/Button';
import { API_BASE_URL, sharedApiClient } from '@/lib/api';
import { clearJoin, joinAuthHref, readJoin, saveJoin, type JoinSource } from '@/lib/joinReturn';
import { formatTripDateRange } from '@/lib/tripDateLabels';
import {
  ApiClient,
  ApiError,
  authApi,
  tripApi,
  type EmailInvitePreview,
  type JoinPreview,
} from '@pinvi/api-client';
import type { AuthUser } from '@pinvi/schemas';
import { CalendarDays, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// 세션 갱신은 공용 클라이언트의 me에서 처리한다. 동의 후 쓰기는 새 계정 쿠키로 자동 재시도하지 않는다.
const writes = new ApiClient({ baseUrl: API_BASE_URL, cookieSessionRefresh: false });
type Props = { tripId: string; source?: JoinSource };
type Preview =
  JoinPreview | (EmailInvitePreview & { mode: 'email'; expires_at: null; email_bound: true });
type Loaded = {
  source: JoinSource;
  viewer: AuthUser | null;
  preview?: Preview;
  saved: boolean;
  wrongAccount?: boolean;
};
type Decision = 'accept' | 'decline' | null;
type Failure = 'missing' | 'unavailable' | 'retry' | 'cancelled' | 'dismissed';
const messages = {
  missing: '초대를 연 탭으로 돌아가거나 받은 초대 링크를 다시 열어 주세요.',
  unavailable:
    '초대가 만료되었거나 더 이상 유효하지 않아요. 초대한 사람에게 새 링크를 요청해 주세요.',
  retry: '초대 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.',
  cancelled: '참여 요청을 취소했어요.',
  dismissed: '동행 초대를 거절했어요.',
  full: '모집 인원이 다 찼어요.',
  declined: '거절된 초대입니다. 초대한 사람에게 문의해 주세요.',
  wrong_account: '초대받은 이메일을 인증한 계정으로 로그인해 주세요.',
};

function errorStatus(error: unknown) {
  return error instanceof ApiError ? error.status : 0;
}

async function currentViewer() {
  try {
    return await authApi(sharedApiClient).me();
  } catch (error) {
    if (errorStatus(error) === 401) return null;
    throw error;
  }
}

async function previewInvite(tripId: string, entry: Loaded): Promise<Loaded> {
  const api = tripApi(sharedApiClient);
  const { source, viewer } = entry;
  if (source.kind === 'link') {
    return { ...entry, preview: await api.previewJoin(tripId, source.value) };
  }
  if (!viewer) return entry;

  // 예전 메일의 식별자만으로는 여행 정보를 읽지 않는다. 인증된 계정과 일치해야 한다.
  try {
    const email = await api.previewEmailInvite(tripId, source.value);
    return { ...entry, preview: { ...email, mode: 'email', email_bound: true, expires_at: null } };
  } catch (error) {
    if (errorStatus(error) === 403) return { ...entry, wrongAccount: true };
    if (errorStatus(error) === 401) return { ...entry, viewer: null };
    throw error;
  }
}

function expired(preview?: Preview) {
  return (
    preview?.expires_at &&
    Date.parse(preview.expires_at) <= Date.now() &&
    preview.status !== 'joined' &&
    preview.status !== 'owner'
  );
}

// 같은 경로에서 다른 초대로 이동해도 이전 계정·확인 단계·늦은 응답을 이어받지 않는다.
export function JoinInvite({ tripId, source }: Props) {
  const [entry, setEntry] = useState({ tripId, source, revision: 0 });
  if (
    entry.tripId !== tripId ||
    entry.source?.kind !== source?.kind ||
    entry.source?.value !== source?.value
  ) {
    setEntry({ tripId, source, revision: entry.revision + 1 });
  }
  return <InviteContent key={entry.revision} tripId={tripId} source={entry.source} />;
}

function useInvite({ tripId, source }: Props) {
  const router = useRouter();
  const [data, setData] = useState<Loaded | Failure>();
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<Decision>(null);
  const [revision, setRevision] = useState(0);
  const active = useRef(false);
  const next = '/join/' + encodeURIComponent(tripId);
  const tripPath = '/trips/' + encodeURIComponent(tripId);

  function refresh(message = '') {
    setConfirm(null);
    setNotice(message);
    setData(undefined);
    setRevision((value) => value + 1);
  }

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    async function load() {
      const invite = source ?? readJoin(tripId);
      if (!invite?.value) return 'missing';
      const saved = !source || saveJoin(tripId, invite);
      try {
        const viewer = await currentViewer();
        if (cancelled) return;
        const result = await previewInvite(tripId, { source: invite, viewer, saved });
        const { preview } = result;
        if (cancelled) return;
        if (preview?.status === 'unavailable' || expired(preview)) {
          clearJoin(tripId, invite);
          return 'unavailable';
        }
        return result;
      } catch (error) {
        if (cancelled) return;
        if ([404, 410, 422].includes(errorStatus(error))) {
          clearJoin(tripId, invite);
          return 'unavailable';
        }
        return 'retry';
      }
    }
    void load().then((result) => {
      if (!cancelled) setData(result);
    });
    return () => {
      active.current = false;
      cancelled = true;
    };
  }, [tripId, source, revision]);

  const loaded = typeof data === 'object' ? data : undefined;
  const preview = loaded?.preview;
  const viewer = loaded?.viewer;
  const status = preview?.status ?? 'available';
  const member = status === 'joined' || status === 'owner';
  const pending = status === 'pending';

  const [submit, busy] = useSingleRun(async (switchAccount = false) => {
    if (!viewer || !loaded || (!switchAccount && !confirm)) return;
    setNotice('');
    const invite = loaded.source;
    try {
      const current = await currentViewer();
      if (!active.current) return;
      if (
        current?.user_id !== viewer.user_id ||
        current.status !== viewer.status ||
        current.email !== viewer.email
      ) {
        refresh('로그인 상태가 바뀌었어요. 계정을 다시 확인해 주세요.');
        return;
      }
      if (expired(preview)) {
        clearJoin(tripId, invite);
        setData('unavailable');
        return;
      }
      if (switchAccount) {
        await authApi(writes).logout();
        forgetMapSession();
        if (active.current) {
          if (loaded.saved) {
            setData(undefined);
            router.replace(joinAuthHref('/login', next));
          } else refresh();
        }
        return;
      }
      const api = tripApi(writes);
      if (confirm === 'decline') {
        await api.declineJoin(tripId, invite.value, viewer.user_id);
        if (active.current) {
          clearJoin(tripId, invite);
          setData(pending ? 'cancelled' : 'dismissed');
        }
        return;
      }
      if (invite.kind === 'email') {
        if (preview?.mode !== 'email' || preview.status !== 'available') return;
        await api.acceptEmailInvite(tripId, invite.value);
      } else {
        const result = await api.acceptJoin(tripId, invite.value, viewer.user_id);
        if (!active.current) return;
        if (result.status !== 'joined' && result.status !== 'owner') {
          setConfirm(null);
          setData({ ...loaded, preview: result });
          return;
        }
      }
      if (active.current) {
        clearJoin(tripId, invite);
        setData(undefined);
        router.replace(tripPath);
      }
    } catch (error) {
      if (!active.current) return;
      const code = errorStatus(error);
      setConfirm(null);
      if (code === 401) refresh('세션이 만료되었어요. 다시 로그인해 주세요.');
      else if (!switchAccount && [404, 410, 422].includes(code)) {
        clearJoin(tripId, invite);
        setData('unavailable');
      } else if (code === 403 && invite.kind === 'email') {
        setData({ ...loaded, preview: undefined, wrongAccount: true });
      } else if (code === 403)
        refresh('현재 계정으로 처리할 수 없어요. 초대 상태를 확인해 주세요.');
      else if (code === 409)
        refresh('계정이나 초대 상태가 바뀌었어요. 아래에서 결과를 확인해 주세요.');
      else refresh('처리 결과를 확인하지 못했어요. 초대 상태를 다시 확인해 주세요.');
    }
  });

  // 승인 대기 화면이 보인 직후의 탭 복귀도 놓치지 않도록 그리기 전에 연결한다.
  useLayoutEffect(() => {
    if (busy || typeof data !== 'object') return;
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [data, busy]);

  useEffect(() => {
    if (busy || member || !preview?.expires_at || !loaded) return;
    const until = Date.parse(preview.expires_at) - Date.now();
    if (!Number.isFinite(until)) return;
    const timer = window.setTimeout(
      () => {
        if (!expired(preview)) return refresh();
        clearJoin(tripId, loaded.source);
        setData('unavailable');
      },
      Math.min(until, 2147483647),
    );
    return () => window.clearTimeout(timer);
  }, [busy, loaded, member, preview, tripId]);

  return {
    data,
    loaded,
    notice,
    confirm,
    setConfirm,
    busy,
    submit,
    refresh,
    member,
    next,
    tripPath,
  };
}

type InviteState = ReturnType<typeof useInvite>;

function InviteHeader({ loaded }: { loaded?: Loaded }) {
  const preview = loaded?.preview;
  return (
    <header className="space-y-2 border-t-2 border-ink pt-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-muted">
        <Users className="size-4" aria-hidden="true" />
        동행 초대
      </p>
      <h1 id="join-title" className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">
        {preview?.title ?? (loaded ? '이메일로 받은 여행 초대' : '여행 초대 확인')}
      </h1>
      {preview && (
        <p className="flex items-start gap-2 text-body">
          <CalendarDays className="mt-1 size-4 shrink-0" aria-hidden="true" />
          {preview.start_date || preview.end_date
            ? formatTripDateRange(preview.start_date, preview.end_date)
            : '일정 미정'}
        </p>
      )}
    </header>
  );
}

function InviteContent(props: Props) {
  const state = useInvite(props);
  return (
    <section
      className="mx-auto w-full max-w-lg space-y-6 px-5 py-10 text-ink sm:py-16"
      aria-labelledby="join-title"
    >
      <InviteHeader loaded={state.loaded} />
      <InviteBody state={state} tripId={props.tripId} />
    </section>
  );
}

function InviteBody({ state, tripId }: { state: InviteState; tripId: string }) {
  const { data, refresh, notice, member, tripPath, busy, confirm } = state;
  if (!data) return <p role="status">초대를 확인하는 중…</p>;
  if (typeof data === 'string')
    return (
      <>
        <p role="status">{messages[data]}</p>
        {data === 'retry' && <Button onClick={() => refresh()}>다시 시도</Button>}
        <ButtonLink variant="ghost" replace href="/">
          홈으로
        </ButtonLink>
      </>
    );

  const clear = () => clearJoin(tripId, data.source);
  return (
    <>
      <InviteDetails loaded={data} member={member} />
      {notice && (
        <p role="alert" className="text-sm text-error-text">
          {notice}
        </p>
      )}
      {member ? (
        <MemberLinks tripPath={tripPath} clear={clear} />
      ) : (
        <>
          <InviteActions state={state} loaded={data} />
          {!busy && !confirm && (
            <ButtonLink variant="ghost" replace href={data.viewer ? '/trips' : '/'} onClick={clear}>
              {data.viewer ? '내 여행으로' : '홈으로'}
            </ButtonLink>
          )}
        </>
      )}
    </>
  );
}

function MemberLinks({ tripPath, clear }: { tripPath: string; clear: () => void }) {
  const mobile = useMobileWebLayout();
  return (
    <div className="space-y-2">
      <ButtonLink href={tripPath} replace fullWidth onClick={clear}>
        여행 열기
      </ButtonLink>
      {mobile && (
        <a
          href={'pinvi:/' + tripPath}
          rel="noreferrer"
          className={buttonClassName({ variant: 'secondary', fullWidth: true })}
        >
          앱에서 열기
        </a>
      )}
    </div>
  );
}

function InviteRole({ preview }: { preview: Preview }) {
  if (preview.mode === 'email')
    return (
      <>
        <div className="flex gap-4">
          <dt className="w-20 shrink-0 text-muted">역할</dt>
          <dd className="font-semibold">{ROLE_LABEL[preview.role]}</dd>
        </div>
        <div className="flex gap-4">
          <dt className="w-20 shrink-0 text-muted">참여 상태</dt>
          <dd>{preview.status === 'joined' ? '참여 중' : '수락 대기'}</dd>
        </div>
      </>
    );
  if (preview.status === 'owner' || preview.status === 'joined') return null;
  return (
    <div className="flex gap-4">
      <dt className="w-20 shrink-0 text-muted">참여 권한</dt>
      <dd className="font-semibold">{preview.role === 'editor' ? '함께 편집' : '보기·댓글'}</dd>
    </div>
  );
}

function InviteDetails({ loaded, member }: { loaded: Loaded; member: boolean }) {
  const { preview, viewer } = loaded;
  return (
    <dl className="space-y-3 border-y border-hairline py-4 text-sm">
      {preview && <InviteRole preview={preview} />}
      <div className="flex gap-4">
        <dt className="w-20 shrink-0 text-muted">현재 계정</dt>
        <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">
          {viewer?.email || viewer?.nickname || '로그인 전'}
        </dd>
      </div>
      {preview?.expires_at && !member && (
        <div className="flex gap-4">
          <dt className="w-20 shrink-0 text-muted">초대 만료</dt>
          <dd>
            <time dateTime={preview.expires_at}>{formatExportTime(preview.expires_at)}</time>
          </dd>
        </div>
      )}
    </dl>
  );
}

function InviteMessage({ preview }: { preview?: Preview }) {
  const status = preview?.status ?? 'available';
  if (status === 'pending')
    return (
      <p role="status">
        <strong>승인 대기</strong> · 소유자가 승인하면 내 여행에 표시됩니다.
      </p>
    );
  if (status === 'joined' || status === 'owner') return null;
  if (status !== 'available') return <p role="status">{messages[status]}</p>;

  if (preview?.mode === 'email')
    return <p className="text-body">현재 계정과 초대받은 역할을 확인한 뒤 수락해 주세요.</p>;
  if (!preview || preview.email_bound)
    return (
      <p className="text-body">
        초대 메일을 받은 주소로 가입하고 이메일을 인증한 뒤 수락해 주세요.
      </p>
    );
  return (
    <p className="text-body">
      {preview.mode === 'group'
        ? '참여 요청을 보내면 여행 소유자의 승인 후 동행이 됩니다.'
        : '참여하면 내 여행에 일정이 추가되고 다른 동행에게 내 닉네임이 표시됩니다.'}
    </p>
  );
}

function InviteLogin({ next }: { next: string | null }) {
  const target = next ? undefined : '_blank';
  return (
    <>
      {!next && (
        <p role="status">
          이 탭에 초대를 저장할 수 없어요. 새 탭에서 로그인한 뒤 여기로 돌아와 주세요.
        </p>
      )}
      <ButtonLink
        fullWidth
        href={joinAuthHref('/login', next)}
        target={target}
        prefetch={false}
        rel="noopener noreferrer"
      >
        로그인
      </ButtonLink>
      <ButtonLink
        fullWidth
        variant="secondary"
        href={joinAuthHref('/signup', next)}
        target={target}
        prefetch={false}
        rel="noopener noreferrer"
      >
        회원가입
      </ButtonLink>
    </>
  );
}

function InviteActions({ state, loaded }: { state: InviteState; loaded: Loaded }) {
  const { confirm, busy, submit, next } = state;
  const { preview, viewer } = loaded;
  const status = preview?.status ?? 'available';
  const eligible = !loaded.wrongAccount && (status === 'available' || status === 'pending');
  const canLogin = !viewer && (eligible || status === 'wrong_account');
  return (
    <>
      {loaded.wrongAccount ? (
        <p role="status">{messages.wrong_account}</p>
      ) : (
        <InviteMessage preview={preview} />
      )}
      <div className="space-y-2">
        {canLogin && <InviteLogin next={loaded.saved ? next : null} />}
        {viewer && eligible && <InviteDecision state={state} viewer={viewer} />}
        {viewer && !confirm && (
          <Button fullWidth variant="ghost" loading={busy} onClick={() => void submit(true)}>
            다른 계정으로 로그인
          </Button>
        )}
      </div>
    </>
  );
}

function ConfirmParticipation({ state }: { state: InviteState }) {
  const { confirm, setConfirm, submit, busy } = state;
  const preview = state.loaded?.preview;
  const pending = preview?.status === 'pending';
  const group = preview?.mode === 'group';
  const confirmation = pending
    ? { question: '참여 요청을 취소할까요?', label: '취소 확정' }
    : confirm === 'decline'
      ? {
          question: '이 이메일로 받은 초대를 거절할까요? 거절하면 이 초대로는 참여할 수 없어요.',
          label: '거절 확정',
        }
      : group
        ? { question: '현재 계정으로 참여를 요청할까요?', label: '요청 확정' }
        : { question: '현재 계정으로 동행에 참여할까요?', label: '참여 확정' };

  return (
    <>
      {/* 처리하는 동안에는 닫지 않는다. */}
      <EscapeBackLayer open onDismiss={() => !busy && setConfirm(null)} />
      <p className="text-sm font-semibold">{confirmation.question}</p>
      <Button fullWidth loading={busy} onClick={() => void submit()}>
        {confirmation.label}
      </Button>
      <Button fullWidth variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>
        돌아가기
      </Button>
    </>
  );
}

function InviteDecision({ state, viewer }: { state: InviteState; viewer: AuthUser }) {
  const { confirm, setConfirm, busy, refresh } = state;
  if (viewer.status !== 'active' && viewer.status !== 'pending_profile') {
    return <p role="status">이메일 인증과 가입을 완료한 뒤 다시 확인해 주세요.</p>;
  }
  if (confirm) return <ConfirmParticipation state={state} />;
  const preview = state.loaded?.preview;
  const pending = preview?.status === 'pending';
  const primary =
    preview?.mode === 'group'
      ? '참여 요청'
      : preview?.mode === 'email'
        ? '초대 수락'
        : '동행으로 참여';
  return (
    <>
      {pending ? (
        <Button fullWidth disabled={busy} onClick={() => refresh()}>
          승인 상태 확인
        </Button>
      ) : (
        <Button fullWidth disabled={busy} onClick={() => setConfirm('accept')}>
          {primary}
        </Button>
      )}
      {(pending || (preview?.mode === 'single' && preview.email_bound)) && (
        <Button fullWidth variant="secondary" disabled={busy} onClick={() => setConfirm('decline')}>
          {pending ? '요청 취소' : '초대 거절'}
        </Button>
      )}
    </>
  );
}
