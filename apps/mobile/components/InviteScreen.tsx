import { PublicScreen } from './PublicScreen';
import { useEffect, useId, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  queryKeys,
  type InviteStatus,
  type JoinPreview,
  type EmailInvitePreview,
} from '@pinvi/api-client';
import { friendlyErrorText } from '@pinvi/domain';
import { api } from '../lib/api';
import { useBack } from '../lib/useBack';
import { useAuth } from '../lib/auth';
import { roleLabels, validSegment, type InviteLink } from '../lib/invites';
import { Badge, Body, Button, ErrorBanner, Heading, Loading, Muted, Screen } from './ui';

const notices: Partial<Record<InviteStatus, string>> = {
  joined: '이미 참여한 여행입니다.',
  pending: '승인 대기 중입니다. 소유자가 승인하면 동행 여행에 표시됩니다.',
  wrong_account: '초대받은 이메일을 인증한 계정으로 전환해 주세요.',
  full: '모집 인원이 모두 찼습니다.',
  unavailable: '사용할 수 없는 초대입니다.',
  declined: '거절된 초대입니다. 새 초대를 요청해 주세요.',
};

function inviteError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 410)
      return '초대가 만료되었거나 더 이상 유효하지 않아요. 초대한 사람에게 새 링크를 요청해 주세요.';
    if (error.status === 403) return notices.wrong_account!;
    if (error.status === 409) return '초대 상태가 바뀌었습니다. 다시 확인해 주세요.';
  }
  return friendlyErrorText(error);
}

export function MissingInvite() {
  const router = useRouter();
  return (
    <PublicScreen plain>
      <View className="gap-6 pt-3">
        <Muted>동행 초대</Muted>
        <Heading>여행 초대 확인</Heading>
        <Body>초대를 연 탭으로 돌아가거나 받은 초대 링크를 다시 열어 주세요.</Body>
        <Button label="홈으로" className="self-start" onPress={() => router.dismissTo('/')} />
      </View>
    </PublicScreen>
  );
}

export function InviteScreen({ link }: { link: InviteLink }) {
  const { user, status, setPendingInvite } = useAuth();
  const code = 'token' in link ? link.token : link.invite;
  useEffect(() => {
    if (status === 'authenticated') void setPendingInvite(null);
  }, [setPendingInvite, status]);

  if (!validSegment(link.tripId) || !validSegment(code)) {
    return <MissingInvite />;
  }
  if (status === 'loading')
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  // 다른 계정이나 다른 링크에 이전 확인·요청 결과를 적용하지 않는다.
  return (
    <InviteConsent
      key={[link.tripId, 'token' in link, code, user?.user_id, user?.email].join(':')}
      link={link}
    />
  );
}

function useInvitePreview(link: InviteLink) {
  const { tripId } = link;
  const { user } = useAuth();
  const emailInvite = 'invite' in link;
  // 복귀용 토큰은 로그인 중에만 SecureStore에 두고 조회 캐시 키에서는 제외한다.
  const key = ['join-preview', useId()];
  const preview = useQuery<JoinPreview | EmailInvitePreview>({
    queryKey: key,
    enabled: !emailInvite || !!user,
    queryFn: () =>
      emailInvite
        ? api.trips.previewEmailInvite(tripId, link.invite)
        : api.trips.previewJoin(tripId, link.token),
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 15000 : false),
  });
  return { preview, key };
}

function useInviteLogin(link: InviteLink) {
  const { user, logout, setPendingInvite } = useAuth();
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  async function login() {
    setSwitching(true);
    try {
      if (user) await logout();
      await setPendingInvite(link);
      router.replace('/login');
    } catch (error) {
      setLoginError(friendlyErrorText(error));
      setSwitching(false);
    }
  }
  return { switching, loginError, login };
}

function useInviteResponse(link: InviteLink) {
  const router = useRouter();
  const { user } = useAuth();
  const client = useQueryClient();
  const [decision, setDecision] = useState<Decision>(null);
  const { tripId } = link;
  const { preview, key } = useInvitePreview(link);
  const open = () => {
    void client.invalidateQueries({ queryKey: queryKeys.trips.all() });
    router.replace(`/trips/${tripId}`);
  };
  const sending = useRef(false);
  const response = useMutation({
    mutationFn: async ({ accept, viewerId }: { accept: boolean; viewerId: string }) => {
      if ('invite' in link) {
        await api.trips.acceptEmailInvite(tripId, link.invite);
        return null;
      }
      if (!accept) {
        await api.trips.declineJoin(tripId, link.token, viewerId);
        return null;
      }
      return api.trips.acceptJoin(tripId, link.token, viewerId);
    },
    onError: async () => {
      setDecision(null);
      // 취소 직전에 승인된 경우 409 이후 서버 상태가 우선이다.
      if ('token' in link) await preview.refetch({ cancelRefetch: true });
    },
    onSettled: () => {
      sending.current = false;
    },
  });
  function respond(accept: boolean) {
    if (!user || sending.current) return;
    sending.current = true;
    response.mutate(
      { accept, viewerId: user.user_id },
      {
        onSuccess: (result) => {
          setDecision(null);
          if (!accept) router.dismissTo('/trips');
          else if (!result || result.status === 'joined' || result.status === 'owner') open();
          else client.setQueryData(key, result);
        },
      },
    );
  }
  const status = preview.data?.status;
  const member = status === 'owner' || status === 'joined';
  const error = response.error && !member ? inviteError(response.error) : null;
  return {
    preview,
    open,
    decision,
    setDecision,
    respond,
    member,
    error,
    pending: response.isPending,
  };
}

function InviteConsent({ link }: { link: InviteLink }) {
  const router = useRouter();
  const { user } = useAuth();
  const auth = useInviteLogin(link);
  const invitation = useInviteResponse(link);
  const { preview } = invitation;
  const busy = invitation.pending || auth.switching;
  return (
    <PublicScreen plain>
      <View className="gap-4 pt-3">
        <Muted>동행 초대</Muted>
        <Heading>여행 초대 확인</Heading>
        {preview.isLoading ? (
          <Loading />
        ) : preview.isError ? (
          <>
            <Body className="text-base">{inviteError(preview.error)}</Body>
            {user &&
              preview.error instanceof ApiError &&
              [404, 410].includes(preview.error.status) && (
                <>
                  <Body className="rounded-pv-control bg-primary-tint p-4">
                    현재 계정은 로그인 상태예요.
                  </Body>
                  <Button
                    label="내 여행으로"
                    disabled={busy}
                    onPress={() => router.dismissTo('/trips')}
                  />
                </>
              )}
            <View className="flex-row flex-wrap gap-3">
              <Button
                variant="ghost"
                label="홈으로"
                onPress={() => router.dismissTo('/')}
                disabled={busy}
              />
              <Button
                variant="secondary"
                label="다시 시도"
                onPress={() => preview.refetch()}
                disabled={busy || preview.isFetching}
              />
            </View>
            {user ? (
              <Button
                label="다른 계정으로 로그인"
                variant="secondary"
                disabled={busy}
                onPress={() => void auth.login()}
              />
            ) : null}
            <ErrorBanner message={auth.loginError} />
          </>
        ) : (
          <InviteCard invitation={invitation} auth={auth} busy={busy} />
        )}
        {!preview.isError && (
          <Button
            label="닫기"
            variant="ghost"
            disabled={busy}
            onPress={() => router.dismissTo(user ? '/trips' : '/login')}
          />
        )}
      </View>
    </PublicScreen>
  );
}

function InviteCard({
  invitation,
  auth,
  busy,
}: {
  invitation: ReturnType<typeof useInviteResponse>;
  auth: ReturnType<typeof useInviteLogin>;
  busy: boolean;
}) {
  const { user } = useAuth();
  const { preview, open, member, decision, setDecision, respond, error } = invitation;
  useBack(decision !== null, () => {
    if (!busy) setDecision(null);
  });
  const { loginError, login } = auth;
  const info = preview.data;
  return (
    <View className="gap-3">
      <InviteSummary info={info} member={member} />
      <ErrorBanner message={error ?? loginError} />
      {member ? (
        <Button label="여행 열기" onPress={open} />
      ) : (
        <>
          {user ? (
            <InviteActions
              email={user.email}
              info={info}
              busy={busy}
              decision={decision}
              setDecision={setDecision}
              respond={respond}
              refreshing={preview.isFetching}
              refresh={() => preview.refetch()}
            />
          ) : null}
          <Button
            label={user ? '다른 계정으로 로그인' : '로그인 또는 회원가입'}
            variant={user ? 'ghost' : 'primary'}
            disabled={busy}
            onPress={() => void login()}
          />
        </>
      )}
    </View>
  );
}

type Preview = JoinPreview | EmailInvitePreview | undefined;
type Decision = 'accept' | 'decline' | null;

function InviteSummary({ info, member }: { info: Preview; member: boolean }) {
  const { user } = useAuth();
  const status = info?.status;
  return (
    <>
      {info ? (
        <>
          <View className="rounded-pv-panel rounded-br-lg bg-cta gap-3 px-5 py-6">
            <Heading className="text-on-primary!">{info.title}</Heading>
            <Body className="text-on-primary!">
              {[info.start_date, info.end_date].filter(Boolean).join(' ~ ') || '날짜 미정'}
            </Body>
          </View>
          {(!member || info.status === 'owner' || !('mode' in info)) && (
            <View className="rounded-pv-control bg-surface-soft p-4 gap-2">
              {!member && <Muted>참여 권한</Muted>}
              {member ? <MembershipBadge info={info} /> : <InviteTerms info={info} />}
            </View>
          )}
        </>
      ) : (
        <Body>이메일로 받은 초대입니다. 초대받은 주소를 인증한 계정으로 참여해 주세요.</Body>
      )}
      {user ? (
        <Body className="rounded-pv-control bg-surface-soft p-4">현재 계정 · {user.email}</Body>
      ) : null}
      {status && notices[status] ? <Body>{notices[status]}</Body> : null}
    </>
  );
}

function MembershipBadge({ info }: { info: JoinPreview | EmailInvitePreview }) {
  if (info.status === 'owner') return <Badge label="소유자" />;
  // 링크의 제안 역할은 기존 동행의 실제 역할과 다를 수 있다.
  return 'mode' in info ? null : <Badge label={roleLabels[info.role]} />;
}

function InviteTerms({ info }: { info: JoinPreview | EmailInvitePreview }) {
  if (!('mode' in info))
    return (
      <>
        <Badge label={roleLabels[info.role]} />
        <Body>수락 대기 중입니다. 수락하면 내 여행에 추가됩니다.</Body>
      </>
    );
  const group = info.mode === 'group';
  return (
    <>
      <Badge label={roleLabels[info.role]} />
      {info.email_bound ? <Muted>지정된 이메일을 인증한 계정만 참여할 수 있습니다.</Muted> : null}
      <Body>
        {group ? '소유자가 승인하면 동행으로 참여합니다.' : '수락하면 내 여행에 추가됩니다.'}
      </Body>
      {info.expires_at ? (
        <Muted>
          만료 {new Date(info.expires_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (KST)
        </Muted>
      ) : null}
    </>
  );
}

function InviteActions({
  email,
  info,
  busy,
  decision,
  setDecision,
  respond,
  refreshing,
  refresh,
}: {
  email: string;
  info: Preview;
  busy: boolean;
  decision: Decision;
  setDecision: (value: Decision) => void;
  respond: (accept: boolean) => void;
  refreshing: boolean;
  refresh: () => void;
}) {
  if (info?.status === 'pending')
    return (
      <>
        <Button label="승인 상태 확인" disabled={busy || refreshing} onPress={refresh} />
        <Button
          label="참여 요청 취소"
          variant="secondary"
          disabled={busy}
          onPress={() => respond(false)}
        />
      </>
    );
  if (info?.status !== 'available') return null;
  const group = 'mode' in info && info.mode === 'group';
  if (!decision)
    return (
      <>
        <Button
          label={group ? '참여 요청' : '동행으로 참여'}
          disabled={busy}
          onPress={() => setDecision('accept')}
        />
        {'email_bound' in info && info.email_bound ? (
          <Button
            label="초대 거절"
            variant="secondary"
            disabled={busy}
            onPress={() => setDecision('decline')}
          />
        ) : null}
      </>
    );
  return (
    <DecisionButtons
      email={email}
      group={group}
      decline={decision === 'decline'}
      busy={busy}
      respond={respond}
      cancel={() => setDecision(null)}
    />
  );
}

function DecisionButtons({
  email,
  group,
  decline,
  busy,
  respond,
  cancel,
}: {
  email: string;
  group: boolean;
  decline: boolean;
  busy: boolean;
  respond: (accept: boolean) => void;
  cancel: () => void;
}) {
  return (
    <>
      <Body>
        {decline
          ? '이 초대를 거절하면 다시 참여할 수 없습니다. 거절할까요?'
          : email + ' 계정으로 ' + (group ? '참여를 요청할까요?' : '참여할까요?')}
      </Body>
      <Button
        label={decline ? '거절 확인' : group ? '요청 확인' : '참여 확인'}
        disabled={busy}
        onPress={() => respond(!decline)}
      />
      <Button label="취소" variant="secondary" disabled={busy} onPress={cancel} />
    </>
  );
}
