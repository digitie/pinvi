import Signup from '../app/(auth)/signup';
import Complete from '../app/(app)/profile-complete';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import Profile from '../app/(app)/profile';
import Login from '../app/(auth)/login';

const state = vi.hoisted(() => ({
  user: {
    user_id: 'one',
    nickname: '별',
    email: 'one@example.org',
    roles: ['user'],
    email_verified_at: 'today',
    has_password: false,
    has_avatar: false,
    status: 'active',
    oauth_identities: [] as { provider: string }[],
  },
  current: 'one',
  login: vi.fn(),
  request: vi.fn(),
  guest: vi.fn(),
  refreshUser: vi.fn(),
  logout: vi.fn(),
  open: vi.fn(),
  auth: {
    me: vi.fn(),
    resendVerification: vi.fn(),
    oauthProviders: vi.fn(),
    linkOAuth: vi.fn(),
    unlinkOAuth: vi.fn(),
    deleteAvatar: vi.fn(),
    getAvatarDownloadUrl: vi.fn(),
  },
}));
vi.mock('../lib/api', () => ({
  api: { auth: state.auth },
  apiClient: { request: state.request },
  sharedApiClient: { request: state.guest },
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ ...state, status: 'authenticated' }) }));
vi.mock('../lib/stores', () => ({
  useAuthStore: { getState: () => ({ authenticatedUserId: state.current }) },
}));
vi.mock('../lib/config', () => ({
  mobileConfig: { apiBaseUrl: 'https://web.example.org', buildProfile: 'local' },
}));
vi.mock('../lib/pickAccountPhoto', () => ({ pickAccountPhoto: vi.fn() }));
vi.mock('../lib/oauth', () => ({}));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: state.open }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useLocalSearchParams: () => ({}),
  Stack: { Screen: () => null },
  useRouter: () => ({}),
  Link: () => null,
  Redirect: () => null,
}));
const checkedBoxes = () =>
  screen.getAllByRole('checkbox').filter((box) => box.getAttribute('aria-checked') === 'true');

beforeEach(() => {
  vi.clearAllMocks();
  state.user.status = 'active';
  state.user.has_password = false;
  state.user.oauth_identities = [];
  state.user.has_avatar = false;
  state.current = 'one';
  state.auth.me.mockResolvedValue(state.user);
  state.auth.oauthProviders.mockResolvedValue({
    providers: [
      { provider: 'google', enabled: true },
      { provider: 'naver', enabled: false },
    ],
  });
  state.request.mockResolvedValue(state.user);
  state.logout.mockResolvedValue(undefined);
});
function mount() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Profile />
    </QueryClientProvider>,
  );
}
const click = (text: string) => fireEvent.click(screen.getByText(text));
const input = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
it('미인증 로그인 실패 후 해당 주소로 인증 메일을 재요청한다', async () => {
  state.login.mockRejectedValueOnce(new ApiError('EMAIL_NOT_VERIFIED', '', 401));
  render(<Login />);
  input('이메일', state.user.email);
  input('비밀번호', 'password123');
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
  fireEvent.click(await screen.findByText('인증 메일 다시 보내기'));
  await screen.findByText(/재발송을 요청했습니다/);
  expect(state.auth.resendVerification).toHaveBeenCalledWith({ email: state.user.email });
});
it('비밀번호 설정은 메일 요청 후 소유 계정 ID와 토큰만 사용하고 다시 로그인한다', async () => {
  mount();
  click('비밀번호 재설정 메일 받기');
  await screen.findByLabelText('새 비밀번호');
  expect(state.request).toHaveBeenCalledWith(
    '/auth/me/password/reset-request',
    expect.objectContaining({ body: JSON.stringify({ email: state.user.email }) }),
  );
  const token = 'a'.repeat(43);
  input('비밀번호 재설정 링크', 'https://web.example.org/reset-password?token=' + token);
  input('새 비밀번호', 'password123');
  input('새 비밀번호 확인', 'wrong');
  click('비밀번호 저장');
  await screen.findByText('새 비밀번호가 일치하지 않습니다.');
  expect(state.request).toHaveBeenCalledOnce();
  input('새 비밀번호 확인', 'password123');
  // RN Web은 PressResponder의 disabled와 onPress를 effect에서 교체한다.
  await act(async () => {
    click('비밀번호 저장');
  });
  await screen.findByText('다시 로그인');
  expect(state.request).toHaveBeenLastCalledWith(
    '/auth/me/password/reset',
    expect.objectContaining({
      body: JSON.stringify({ expected_user_id: 'one', token, new_password: 'password123' }),
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: '다시 로그인' }));
  expect(state.logout).toHaveBeenCalledOnce();
});
it('사진 삭제 확인을 취소하면 유지하고 확인 시 계정을 새로 고친다', async () => {
  state.user.has_avatar = true;
  state.auth.getAvatarDownloadUrl.mockResolvedValue({ download_url: 'https://example.org/photo' });
  mount();
  expect(screen.queryByText('사진 삭제')).toBeNull();
  click('사진 편집');
  click('사진 삭제');
  click('취소');
  expect(state.auth.deleteAvatar).not.toHaveBeenCalled();
  click('사진 삭제');
  click('사진 삭제 확인');
  await waitFor(() => expect(state.refreshUser).toHaveBeenCalledOnce());
  expect(state.auth.deleteAvatar).toHaveBeenCalledOnce();
});
it('활성 provider 연결 후 브라우저 복귀만으로 성공 처리하지 않는다', async () => {
  state.auth.linkOAuth.mockResolvedValue({ authorize_url: 'https://accounts.example.org/start' });
  state.open.mockResolvedValue({ type: 'opened' });
  mount();
  fireEvent.click(await screen.findByText('Google 연결'));
  expect(screen.queryByText('네이버 연결')).toBeNull();
  await waitFor(() => expect(state.open).toHaveBeenCalledOnce());
  expect(state.auth.linkOAuth).toHaveBeenCalledWith('google', { return_to: '/profile' });
  expect(state.refreshUser).not.toHaveBeenCalled();
  state.auth.me.mockResolvedValueOnce({
    ...state.user,
    oauth_identities: [{ provider: 'google' }],
  });
  click('Google 연결 상태 확인');
  await waitFor(() => expect(state.refreshUser).toHaveBeenCalledOnce());
});
it('계정 전환 이후 도착한 이전 계정의 인증 URL을 열지 않는다', async () => {
  state.auth.linkOAuth.mockImplementationOnce(async () => {
    state.current = 'two';
    return { authorize_url: 'https://accounts.example.org/start' };
  });
  mount();
  fireEvent.click(await screen.findByText('Google 연결'));
  await waitFor(() => expect(state.current).toBe('two'));
  expect(state.open).not.toHaveBeenCalled();
});
it('추가 프로필 작성 대기 시 필수 동의를 제출하고 서버가 반영하지 않은 경우 알려 준다', async () => {
  state.user.status = 'pending_profile';
  mount();
  await screen.findByText('추가 프로필 완성');
  input('닉네임', '새이름');
  click('프로필 저장');
  expect(state.request).not.toHaveBeenCalled();
  for (const item of screen.getAllByText(/^\[필수\]/)) fireEvent.click(item);
  click('프로필 저장');
  await screen.findByText(/계정 활성화가 확인되지 않았습니다/);
  expect(screen.getByText(/닉네임이 계정에 반영되지 않았습니다/)).toBeTruthy();
  expect(state.request).toHaveBeenCalledWith(
    '/users/me/profile/complete',
    expect.objectContaining({ body: expect.stringContaining('"nickname":"새이름"') }),
  );
  expect(state.refreshUser).not.toHaveBeenCalled();
});

it('비밀번호가 없으면 소셜 연결 해제를 차단한다', async () => {
  state.user.oauth_identities = [{ provider: 'google' }];
  mount();
  await screen.findByText(/비밀번호를 먼저 설정해야 Google/);
  expect(screen.queryByText('Google 연결 해제')).toBeNull();
  expect(state.auth.unlinkOAuth).not.toHaveBeenCalled();
});
it('연결 해제는 사용자가 확인한 제공자만 요청한다', async () => {
  state.user.has_password = true;
  state.user.oauth_identities = [{ provider: 'kakao' }];
  mount();
  click('카카오 연결 해제');
  expect(state.auth.unlinkOAuth).not.toHaveBeenCalled();
  click('연결 해제 확인');
  await waitFor(() => expect(state.refreshUser).toHaveBeenCalledOnce());
  expect(state.auth.unlinkOAuth).toHaveBeenCalledExactlyOnceWith('kakao');
});

async function submitPendingProfile() {
  state.user.status = 'pending_profile';
  mount();
  await screen.findByText('추가 프로필 완성');
  for (const item of screen.getAllByText(/^\[필수\]/)) fireEvent.click(item);
  click('프로필 저장');
}

it('가입 닉네임이 일치해도 동의만으로 활성화하지 않고 재확인은 GET만 사용한다', async () => {
  state.request.mockResolvedValueOnce([]);
  await submitPendingProfile();
  await screen.findByText('계정 활성화가 확인되지 않았습니다.');
  expect(state.refreshUser).not.toHaveBeenCalled();
  expect(state.user.status).toBe('pending_profile');
  expect(state.request.mock.calls[0]?.[1].body).toBe(
    JSON.stringify({
      nickname: '별',
      avatar_kind: 'default',
      consents: ['tos', 'privacy', 'lbs_tos', 'location_collection'].map((consent_type) => ({
        consent_type,
        version: 'v1.0',
      })),
    }),
  );
  state.auth.me.mockResolvedValueOnce({ ...state.user, status: 'active' });
  click('계정 상태 다시 확인');
  await waitFor(() => expect(state.refreshUser).toHaveBeenCalledOnce());
  expect(state.request).toHaveBeenCalledOnce();
  expect(state.auth.me).toHaveBeenCalledTimes(2);
});

it('활성 상태라도 닉네임 미반영을 저장 성공으로 표시하지 않는다', async () => {
  state.auth.me.mockResolvedValueOnce({ ...state.user, status: 'active', nickname: null });
  await submitPendingProfile();
  await screen.findByText('입력한 닉네임이 계정에 반영되지 않았습니다.');
  expect(state.refreshUser).not.toHaveBeenCalled();
});

it('동의 제출 후 조회 실패 시 동의나 자격 증명을 다시 요청하지 않는다', async () => {
  state.auth.me.mockRejectedValueOnce(new Error('offline'));
  await submitPendingProfile();
  await screen.findByText(/계정 정보를 확인하지 못했습니다/);
  expect(screen.queryByLabelText('비밀번호')).toBeNull();
  click('계정 상태 다시 확인');
  await screen.findByText('계정 활성화가 확인되지 않았습니다.');
  expect(state.request).toHaveBeenCalledOnce();
});

it('빈 닉네임은 필수 동의를 모두 선택해도 전송하지 않는다', async () => {
  state.user.status = 'pending_profile';
  mount();
  await screen.findByText('추가 프로필 완성');
  input('닉네임', '  ');
  for (const item of screen.getAllByText(/^\[필수\]/)) fireEvent.click(item);
  click('프로필 저장');
  await screen.findByText('닉네임을 1~80자로 입력해 주세요.');
  expect(state.request).not.toHaveBeenCalled();
});

it('활성 계정의 프로필에는 동의를 다시 기록하는 수정 폼을 표시하지 않는다', async () => {
  mount();
  await screen.findByText('Google 연결');
  expect(screen.queryByText('프로필 수정')).toBeNull();
  expect(screen.queryByText('추가 프로필 완성')).toBeNull();
  expect(state.request).not.toHaveBeenCalled();
});

it('필수 항목 전체 동의는 마케팅을 제외하고 개별 철회에 따라 갱신된다', () => {
  render(<Signup />);
  click('필수 항목 전체 동의');
  expect(checkedBoxes()).toHaveLength(5);
  expect(checkedBoxes()).not.toContain(screen.getByRole('checkbox', { name: /마케팅/ }));
  expect(screen.getAllByText('전문 보기')).toHaveLength(4);
  fireEvent.click(screen.getAllByText(/^\(필수\)/)[0]!);
  expect(checkedBoxes()).toHaveLength(3);
  expect(screen.getByRole('checkbox', { name: '필수 항목 전체 동의' })).toBeTruthy();
});
it('프로필 완성은 대기 계정에서만 제공한다', () => {
  const page = render(<Complete />);
  expect(screen.queryByText('프로필 완성하기')).toBeNull();
  state.user.status = 'pending_profile';
  page.rerender(<Complete />);
  expect(screen.getByText('프로필 완성하기')).toBeTruthy();
  expect(screen.getAllByText('전문 보기')).toHaveLength(4);
});

it('가입 비밀번호가 다르면 입력과 필수 동의를 유지한다', () => {
  render(<Signup />);
  input('이메일', state.user.email);
  input('닉네임', '별');
  input('비밀번호', 'password123');
  input('비밀번호 확인', 'password124');
  click('필수 항목 전체 동의');
  click('인증 메일 받기');
  expect(screen.getByText('두 비밀번호가 일치하지 않아요.')).toBeTruthy();
  expect(screen.getByDisplayValue('별')).toBeTruthy();
  expect(checkedBoxes()).toHaveLength(5);
});
it('로그인 전 재설정은 세션 없이 올바른 출처의 링크만 사용한다', async () => {
  state.current = '';
  state.guest.mockResolvedValueOnce({ accepted: true }).mockResolvedValueOnce(state.user);
  render(<Login />);
  input('이메일', state.user.email);
  click('비밀번호 재설정');
  click('비밀번호 재설정 메일 받기');
  await screen.findByLabelText('새 비밀번호');
  expect(state.guest).toHaveBeenCalledWith(
    '/auth/password/reset-request',
    expect.objectContaining({ body: JSON.stringify({ email: state.user.email }) }),
  );
  const token = 'b'.repeat(43);
  input('새 비밀번호', 'password123');
  input('새 비밀번호 확인', 'password123');
  input('비밀번호 재설정 링크', 'https://other.example/reset-password?token=' + token);
  click('비밀번호 저장');
  await screen.findByText(/링크를 확인해 주세요/);
  expect(state.guest).toHaveBeenCalledOnce();
  input('비밀번호 재설정 링크', 'https://web.example.org/reset-password?token=' + token);
  click('비밀번호 저장');
  await screen.findByText('다시 로그인');
  expect(state.guest).toHaveBeenLastCalledWith(
    '/auth/password/reset',
    expect.objectContaining({ body: JSON.stringify({ token, new_password: 'password123' }) }),
  );
  expect(state.request).not.toHaveBeenCalled();
  click('다시 로그인');
  expect(screen.getByLabelText('비밀번호')).toBeTruthy();
});
