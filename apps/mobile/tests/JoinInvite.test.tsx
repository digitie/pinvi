import JoinResume from '../app/join/[tripId]/index';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError, queryKeys } from '@pinvi/api-client';
import { beforeEach, expect, it, vi } from 'vitest';
import JoinScreen from '../app/join/[tripId]/[token]';
import EmailInviteScreen from '../app/join-email/[tripId]/[invite]';
import AuthLayout from '../app/(auth)/_layout';
import AppLayout from '../app/(app)/_layout';
import TripsScreen from '../app/(app)/trips';
import { TripInvites } from '../components/TripInvites';
import { LeaveTrip } from '../components/LeaveTrip';
import { AlertHost } from '../components/AlertHost';
import type { InviteLink } from '../lib/invites';

const state = vi.hoisted(() => ({
  user: null as { user_id: string; email: string; status?: string } | null,
  pending: null as InviteLink | null,
  logout: vi.fn(),
  replace: vi.fn(),
}));
const trips = vi.hoisted(() => ({
  previewJoin: vi.fn(),
  acceptJoin: vi.fn(),
  declineJoin: vi.fn(),
  acceptEmailInvite: vi.fn(),
  previewEmailInvite: vi.fn(),
  reissueEmailInvite: vi.fn(),
  createJoinInvite: vi.fn(),
  listJoinInvites: vi.fn(),
  decideJoinRequest: vi.fn(),
  revokeJoinInvite: vi.fn(),
  updateMemberRole: vi.fn(),
  removeMember: vi.fn(),
  listPage: vi.fn(),
  leaveTrip: vi.fn(),
}));
vi.mock('lucide-react-native', () =>
  Object.fromEntries(
    [
      'Plus',
      'Search',
      'X',
      'Trash2',
      'RefreshCw',
      'Map',
      'CalendarDays',
      'ChevronRight',
      'ChevronDown',
      'SlidersHorizontal',
      'EllipsisVertical',
      'Check',
      'MapPin',
      'LayoutDashboard',
      'Newspaper',
      'Paperclip',
      'CircleAlert',
      'LogOut',
      'Send',
      'UserRound',
    ].map((name) => [name, () => <span data-icon={name} />]),
  ),
);
vi.mock('expo-clipboard', () => ({ setStringAsync: async () => true }));
vi.mock('../lib/api', () => ({ api: { trips } }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    user: state.user,
    status: state.user ? 'authenticated' : 'unauthenticated',
    logout: state.logout,
    pendingInvite: state.pending,
    setPendingInvite: (value: InviteLink | null) => {
      state.pending = value;
    },
  }),
}));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useLocalSearchParams: () => ({ tripId: 'trip-1', token: 'secret-token', invite: 'member-1' }),
  useGlobalSearchParams: () => ({ invite: 'member-1' }),
  usePathname: () => '/trips/trip-1',
  useRouter: () => ({ replace: state.replace, dismissTo: state.replace }),
  Redirect: ({ href }: { href: string }) => <div>{href}</div>,
}));

const preview = {
  trip_id: 'trip-1',
  title: '경주 나들이',
  start_date: '2026-11-21',
  end_date: '2026-11-22',
  mode: 'single',
  email_bound: false,
  role: 'viewer',
  status: 'available',
};
const emailPreview = {
  trip_id: 'trip-1',
  title: '제주 동행',
  role: 'co_owner',
  status: 'available',
  start_date: null,
  end_date: null,
};
const user = { user_id: 'me', email: 'me@example.com' };
const invite = {
  invite_id: 'link',
  role: 'viewer',
  mode: 'single',
  email_bound: false,
  max_uses: 1,
  used_count: 0,
  expires_at: '2099-01-01T00:00:00Z',
};
const member = {
  companion_id: 'person',
  trip_id: 'trip-1',
  user_id: 'u',
  invited_nickname: '하늘',
  invited_email: null,
  role: 'viewer' as const,
  joined_at: 'now',
  invited_at: 'then',
  created_at: 'then',
  updated_at: 'now',
};
const owner = <TripInvites tripId="trip-1" companions={[member]} />;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
function open(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (child: ReactNode) => (
    <QueryClientProvider client={client}>{child}</QueryClientProvider>
  );
  const page = render(tree(node));
  return { client, show: (child: ReactNode) => page.rerender(tree(child)) };
}

beforeEach(() => {
  vi.resetAllMocks();
  state.user = user;
  state.pending = null;
  trips.previewJoin.mockResolvedValue(preview);
  trips.previewEmailInvite.mockResolvedValue(emailPreview);
  trips.acceptJoin.mockResolvedValue({ ...preview, status: 'joined' });
  trips.listJoinInvites.mockResolvedValue({
    invites: [invite],
    requests: [{ request_id: 'req', nickname: '바다', role: 'editor', created_at: '2026-01-01' }],
  });
  trips.createJoinInvite.mockResolvedValue({
    ...invite,
    url: 'https://pinvi.example/join/trip-1/new',
  });
});

it('익명 미리보기와 로그인 복귀 후에는 계정 확인 전까지 참여하지 않는다', async () => {
  state.user = null;
  const { client, show } = open(<JoinScreen />);
  await screen.findByText('경주 나들이');
  expect(trips.previewJoin).toHaveBeenCalledWith('trip-1', 'secret-token');
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey),
    ),
  ).not.toContain('secret-token');
  click('로그인 또는 회원가입');
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/login'));
  state.user = { ...user, status: 'pending_profile' };
  show(<AuthLayout />);
  expect(screen.getByText('/join/trip-1/secret-token')).toBeTruthy();
  show(<JoinScreen />);
  await screen.findByText(/현재 계정 · me@example.com/);
  expect(trips.previewJoin).toHaveBeenCalledTimes(2);
  expect(state.pending).toBeNull();
  click('동행으로 참여');
  expect(trips.acceptJoin).not.toHaveBeenCalled();
  const list = queryKeys.trips.list({ bucket: 'all' });
  client.setQueryData(list, []);
  click('참여 확인');
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/trips/trip-1'));
  expect(trips.acceptJoin).toHaveBeenCalledExactlyOnceWith('trip-1', 'secret-token', user.user_id);
  expect(client.getQueryState(list)?.isInvalidated).toBe(true);
});

it('확인 중 계정이 바뀌면 새 미리보기에서 잘못된 계정을 안내한다', async () => {
  const { show } = open(<JoinScreen />);
  await screen.findByText('동행으로 참여');
  click('동행으로 참여');
  trips.previewJoin.mockResolvedValue({ ...preview, status: 'wrong_account' });
  state.user = { user_id: 'other', email: 'other@example.com' };
  show(<JoinScreen />);
  await screen.findByText(/계정으로 전환/);
  expect(screen.queryByText('참여 확인')).toBeNull();
  click('다른 계정으로 로그인');
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/login'));
  expect(state.logout).toHaveBeenCalledOnce();
  expect(state.pending).toEqual({ tripId: 'trip-1', token: 'secret-token' });
  expect(trips.acceptJoin).not.toHaveBeenCalled();
});

it.each(['owner', 'joined'])('%s 계정은 다시 참여하지 않고 상세로 이동한다', async (status) => {
  trips.previewJoin.mockResolvedValue({ ...preview, status });
  open(<JoinScreen />);
  await screen.findByText('여행 열기');
  expect(screen.queryByText('보기·댓글')).toBeNull();
  if (status === 'owner') expect(screen.getByText('소유자')).toBeTruthy();
  click('여행 열기');
  expect(state.replace).toHaveBeenCalledWith('/trips/trip-1');
  expect(trips.acceptJoin).not.toHaveBeenCalled();
});

it('단체 신청은 대기 상태가 되고 취소할 수 있다', async () => {
  trips.previewJoin.mockResolvedValue({ ...preview, mode: 'group' });
  trips.acceptJoin.mockResolvedValue({ ...preview, mode: 'group', status: 'pending' });
  open(<JoinScreen />);
  await screen.findByText('참여 요청');
  click('참여 요청');
  click('요청 확인');
  await screen.findByText(/승인 대기/);
  expect(state.replace).not.toHaveBeenCalled();
  click('참여 요청 취소');
  await waitFor(() =>
    expect(trips.declineJoin).toHaveBeenCalledWith('trip-1', 'secret-token', user.user_id),
  );
});

it('만료된 링크에서는 참여할 수 없다', async () => {
  trips.previewJoin.mockRejectedValue(new ApiError('NOT_FOUND', '만료', 404));
  open(<JoinScreen />);
  await screen.findByText(/초대가 만료/);
  click('내 여행으로');
  expect(state.replace).toHaveBeenCalledWith('/trips');
  expect(state.logout).not.toHaveBeenCalled();
  expect(screen.queryByText('동행으로 참여')).toBeNull();
});

it('기존 이메일 링크도 로그인 후 명시적으로 수락한다', async () => {
  state.user = null;
  const { show } = open(<AppLayout />);
  expect(screen.getByText('/join-email/trip-1/member-1')).toBeTruthy();
  show(<EmailInviteScreen />);
  expect(trips.previewEmailInvite).not.toHaveBeenCalled();
  click('로그인 또는 회원가입');
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/login'));
  state.user = user;
  show(<AuthLayout />);
  expect(screen.getByText('/join-email/trip-1/member-1')).toBeTruthy();
  show(<EmailInviteScreen />);
  await screen.findByText('제주 동행');
  expect(screen.getByText('공동 소유자')).toBeTruthy();
  expect(screen.getByText(/수락 대기 중/)).toBeTruthy();
  expect(trips.previewEmailInvite).toHaveBeenCalledWith('trip-1', 'member-1');
  click('동행으로 참여');
  expect(trips.acceptEmailInvite).not.toHaveBeenCalled();
  click('참여 확인');
  await waitFor(() => expect(trips.acceptEmailInvite).toHaveBeenCalledWith('trip-1', 'member-1'));
  expect(trips.previewJoin).not.toHaveBeenCalled();
});

it('개인 초대는 기본 보기·댓글 7일, 이메일을 지정하고 HTTPS 주소를 그대로 표시한다', async () => {
  open(owner);
  change('인증 이메일 지정 (선택)', 'guest@example.com');
  click('동행 초대 링크 만들기');
  await screen.findByText('https://pinvi.example/join/trip-1/new');
  expect(trips.createJoinInvite).toHaveBeenCalledWith('trip-1', {
    mode: 'single',
    email: 'guest@example.com',
    role: 'viewer',
    max_uses: 1,
    expires_in_days: 7,
  });
});

it('새 초대 링크는 복사하지 않았을 때만 닫기 전에 묻는다', async () => {
  open(
    <>
      {owner}
      <AlertHost />
    </>,
  );
  click('동행 초대 링크 만들기');
  await screen.findByText('https://pinvi.example/join/trip-1/new');
  click('숨기기');
  await screen.findByText('링크를 복사하지 않고 닫을까요?');
  click('계속 보기');
  await waitFor(() => expect(screen.queryByText('링크를 복사하지 않고 닫을까요?')).toBeNull());
  expect(screen.getByText('https://pinvi.example/join/trip-1/new')).toBeTruthy();
  click('링크 복사');
  await screen.findByText('복사됨');
  click('숨기기');
  await waitFor(() =>
    expect(screen.queryByText('https://pinvi.example/join/trip-1/new')).toBeNull(),
  );
  expect(screen.queryByText('링크를 복사하지 않고 닫을까요?')).toBeNull();
});

it('단체 초대는 이메일을 전송하지 않고 인원과 기간을 검사한다', async () => {
  open(owner);
  change('인증 이메일 지정 (선택)', 'guest@example.com');
  click('단체 · 승인 필요');
  click('함께 편집');
  change('모집 인원', '51');
  change('유효기간 (일)', '31');
  click('동행 초대 링크 만들기');
  expect(trips.createJoinInvite).not.toHaveBeenCalled();
  change('모집 인원', '2');
  change('유효기간 (일)', '30');
  click('동행 초대 링크 만들기');
  await waitFor(() =>
    expect(trips.createJoinInvite).toHaveBeenCalledWith('trip-1', {
      mode: 'group',
      role: 'editor',
      max_uses: 2,
      expires_in_days: 30,
    }),
  );
});

it.each([
  ['승인', trips.decideJoinRequest, ['req', 'approve']],
  ['거절', trips.decideJoinRequest, ['req', 'decline']],
  ['초대 링크 닫기', trips.revokeJoinInvite, ['link']],
  ['함께 편집으로 변경', trips.updateMemberRole, ['person', 'editor']],
  ['동행 제외', trips.removeMember, ['person']],
] as const)('소유자 관리 %s 확인 후 갱신', async (label, method, args) => {
  open(owner);
  await screen.findByText('신청 1');
  if (method === trips.decideJoinRequest) click('신청 1');
  else if (method !== trips.revokeJoinInvite) click('동행 1');
  click(label);
  expect(method).not.toHaveBeenCalled();
  click('확인');
  await waitFor(() => expect(method).toHaveBeenCalledWith('trip-1', ...args));
  await waitFor(() => expect(trips.listJoinInvites).toHaveBeenCalledTimes(2));
});

it('동행 나가기 후 상세 캐시를 제거하고 목록으로 이동한다', async () => {
  const { client } = open(<LeaveTrip tripId="trip-1" />);
  const key = queryKeys.trips.detail('trip-1');
  client.setQueryData(key, {});
  click('동행 나가기');
  expect(trips.leaveTrip).not.toHaveBeenCalled();
  click('나가기 확인');
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/trips'));
  expect(client.getQueryData(key)).toBeUndefined();
});

it('여행 목록은 전체로 시작하고 소유와 동행 범위를 따로 조회한다', async () => {
  trips.listPage.mockResolvedValue({
    items: [{ title: '경주', trip_id: 't', status: 'planned', owner_user_id: 'other' }],
  });
  open(<TripsScreen />);
  await screen.findByText('동행');
  for (const [label, scope] of [
    ['전체', 'all'],
    ['내가 만든 여행', 'owned'],
    ['동행 여행', 'joined'],
  ] as const) {
    if (scope !== 'all') {
      click('여행 범위 선택');
      click(label);
    }
    await waitFor(() =>
      expect(trips.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ scope })),
    );
  }
});

it('승인과 요청 취소가 겹쳐 409가 오면 다시 조회하고 여행 열기로 바뀐다', async () => {
  trips.previewJoin
    .mockResolvedValueOnce({ ...preview, mode: 'group', status: 'pending' })
    .mockResolvedValue({ ...preview, mode: 'group', status: 'joined' });
  trips.declineJoin.mockRejectedValueOnce(new ApiError('CONFLICT', '승인 완료', 409));
  open(<JoinScreen />);
  await screen.findByText('참여 요청 취소');
  click('참여 요청 취소');
  await screen.findByText('여행 열기');
  expect(trips.previewJoin).toHaveBeenCalledTimes(2);
  expect(trips.declineJoin).toHaveBeenCalledExactlyOnceWith('trip-1', 'secret-token', 'me');
  expect(state.replace).not.toHaveBeenCalled();
  expect(screen.queryByText('참여 요청 취소')).toBeNull();
});

it('공개 개인 초대는 서버에 거절을 보내지 않고 닫는다', async () => {
  open(<JoinScreen />);
  await screen.findByText('동행으로 참여');
  expect(screen.queryByText('초대 거절')).toBeNull();
  click('닫기');
  expect(trips.declineJoin).not.toHaveBeenCalled();
});

it('지정 이메일 초대는 거절 확인 후 동의한 계정으로만 전송한다', async () => {
  trips.previewJoin.mockResolvedValue({ ...preview, email_bound: true });
  open(<JoinScreen />);
  await screen.findByText('초대 거절');
  click('초대 거절');
  expect(trips.declineJoin).not.toHaveBeenCalled();
  click('거절 확인');
  await waitFor(() =>
    expect(trips.declineJoin).toHaveBeenCalledExactlyOnceWith('trip-1', 'secret-token', 'me'),
  );
  expect(trips.acceptJoin).not.toHaveBeenCalled();
});

it('이메일 제한 재발급은 기존 주소가 응답에 있어도 다시 입력해야 한다', async () => {
  trips.listJoinInvites.mockResolvedValue({
    invites: [
      { ...invite, email: 'before@example.com', email_bound: true, revoked_at: '2026-12-01' },
    ],
    requests: [],
  });
  open(owner);
  await screen.findByText('재발급 설정');
  click('재발급 설정');
  click('새 링크 발급');
  expect(trips.createJoinInvite).not.toHaveBeenCalled();
  change('인증 이메일 재입력 (필수)', 'after@example.com');
  click('새 링크 발급');
  await waitFor(() =>
    expect(trips.createJoinInvite).toHaveBeenCalledWith('trip-1', {
      mode: 'single',
      role: 'viewer',
      max_uses: 1,
      expires_in_days: 7,
      email: 'after@example.com',
    }),
  );
});

it('이메일 대기 초대는 새 링크를 만들지 않고 기존 초대를 재발송한다', async () => {
  open(
    <TripInvites
      tripId="trip-1"
      companions={[
        { ...member, joined_at: null, user_id: null, invited_email: 'guest@example.com' },
      ]}
    />,
  );
  click('동행 1');
  click('초대 이메일 재발송');
  expect(trips.reissueEmailInvite).not.toHaveBeenCalled();
  click('확인');
  await screen.findByText('초대 이메일 재발송을 요청했습니다.');
  expect(trips.reissueEmailInvite).toHaveBeenCalledExactlyOnceWith('trip-1', 'person');
  expect(trips.createJoinInvite).not.toHaveBeenCalled();
});

it('이메일 초대 조회가 403이면 초대 내용을 숨기고 계정 전환을 제공한다', async () => {
  trips.previewEmailInvite.mockRejectedValue(new ApiError('FORBIDDEN', '이메일 불일치', 403));
  open(<EmailInviteScreen />);
  await screen.findByText(/계정으로 전환/);
  expect(screen.queryByText('동행으로 참여')).toBeNull();
  expect(screen.queryByText('제주 동행')).toBeNull();
  click('다른 계정으로 로그인');
  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/login'));
  expect(state.pending).toEqual({ tripId: 'trip-1', invite: 'member-1' });
});

it('이미 수락한 이메일 초대는 실제 역할과 여행 열기만 표시한다', async () => {
  trips.previewEmailInvite.mockResolvedValue({ ...emailPreview, status: 'joined' });
  open(<EmailInviteScreen />);
  await screen.findByText('이미 참여한 여행입니다.');
  expect(screen.getByText('공동 소유자')).toBeTruthy();
  expect(screen.queryByText('동행으로 참여')).toBeNull();
  click('여행 열기');
  expect(trips.acceptEmailInvite).not.toHaveBeenCalled();
});

it.each([
  ['함께 편집', 'editor'],
  ['보기·댓글', 'viewer'],
])('소유자는 공동 소유자를 %s 역할로 변경할 수 있다', async (label, role) => {
  open(<TripInvites tripId="trip-1" companions={[{ ...member, role: 'co_owner' }]} />);
  click('동행 1');
  click(label + '으로 변경');
  await screen.findByText(/공동 소유자 권한이 사라집니다/);
  click('확인');
  await waitFor(() =>
    expect(trips.updateMemberRole).toHaveBeenCalledWith('trip-1', 'person', role),
  );
});

it('더보기는 각 목록에서 받은 다음 커서를 사용하고 다른 범위의 결과를 섞지 않는다', async () => {
  trips.listPage.mockImplementation(async ({ scope, cursor }) => ({
    items: [
      {
        title: scope + (cursor ? ' 다음' : ' 처음'),
        trip_id: cursor ?? scope,
        status: 'planned',
        owner_user_id: 'me',
      },
    ],
    cursor: cursor ? null : scope + '-2',
    has_more: !cursor,
  }));
  open(<TripsScreen />);
  for (const [label, scope] of [
    ['전체', 'all'],
    ['내가 만든 여행', 'owned'],
    ['동행 여행', 'joined'],
  ] as const) {
    if (scope !== 'all') {
      click('여행 범위 선택');
      click(label);
    }
    await screen.findByText(scope + ' 처음');
    expect(screen.queryByText(/ 다음$/)).toBeNull();
    click('더보기');
    await screen.findByText(scope + ' 다음');
    expect(screen.getByText(scope + ' 처음')).toBeTruthy();
    expect(screen.queryByText('더보기')).toBeNull();
    expect(trips.listPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope, cursor: scope + '-2' }),
    );
  }
});

vi.mock('../components/VWorldMap', () => ({ VWorldMapView: () => null }));

it('인증을 마치고 프로필 작성 대기 중이어도 홈으로 복귀한다', () => {
  state.user = { ...user, status: 'pending_profile' };
  open(<AuthLayout />);
  expect(screen.getByText('/')).toBeTruthy();
});

it('토큰 없는 초대는 같은 여행의 저장된 초대만 복구한다', () => {
  state.pending = { tripId: 'other', token: 'other-token' };
  const { show } = open(<JoinResume />);
  expect(screen.getByText(/초대를 연 탭/)).toBeTruthy();
  expect(trips.previewJoin).not.toHaveBeenCalled();
  state.pending = { tripId: 'trip-1', token: 'saved' };
  show(<JoinResume />);
  expect(screen.getByText('/join/trip-1/saved')).toBeTruthy();
});
