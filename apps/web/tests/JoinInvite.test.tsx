import { Profiler } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import JoinPage from '../app/join/[tripId]/[token]/page';
import ResumePage from '../app/join/[tripId]/page';
import TripPage from '../app/(app)/trips/[tripId]/page';
import type { EmailInvitePreview, JoinPreview } from '@pinvi/api-client';

const tripId = '11111111-1111-4111-8111-111111111111';
const token = 'private-invitation';
const companionId = '22222222-2222-4222-8222-222222222222';
const emailPath = '/trips/' + tripId + '/members/' + companionId + '/preview';
const viewer = {
  user_id: '33333333-3333-4333-8333-333333333333',
  nickname: '여행자',
  email: 'traveler@example.com',
  avatar_url: null,
  status: 'active',
  roles: ['user'],
  email_verified_at: '2026-01-01T00:00:00Z',
  has_password: true,
};
const replace = vi.fn();
let search = '';
vi.mock('next/navigation', () => ({
  useParams: () => ({ tripId, token }),
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock('@/components/trips/TripDetail', () => ({ TripDetail: () => <p>여행 상세</p> }));

afterEach(() => {
  sessionStorage.clear();
  replace.mockClear();
  search = '';
  vi.unstubAllGlobals();
});

function serve(options: Partial<JoinPreview> = {}) {
  const preview: JoinPreview = {
    trip_id: tripId,
    title: '강릉 바다 여행',
    start_date: '2027-06-01',
    end_date: '2027-06-04',
    status: 'available',
    mode: 'single',
    email_bound: false,
    role: 'viewer',
    expires_at: null,
    ...options,
  };
  const email: EmailInvitePreview = {
    trip_id: tripId,
    title: '춘천 호수 여행',
    start_date: '2027-04-02',
    end_date: '2027-04-04',
    role: 'co_owner',
    status: 'available',
  };
  const writes: string[] = [];
  const paths: string[] = [];
  const bodies: unknown[] = [];
  const state = {
    user: viewer as typeof viewer | null,
    preview,
    email,
    previewError: 0,
    writeError: 0,
    paths,
    bodies,
    writes,
  };
  const error = (status: number) =>
    Response.json({ error: { code: 'ERROR', message: '오류' } }, { status });
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const path = new URL(input).pathname;
    paths.push(path);
    if (init.credentials !== 'include') throw new Error('쿠키 누락');
    if (path === '/auth/me') return state.user ? Response.json({ data: state.user }) : error(401);
    if (path === '/auth/refresh') return error(401);
    if (
      path.startsWith('/trips/' + tripId + '/join') &&
      JSON.parse(String(init.body)).token !== token
    )
      throw new Error('초대 누락');
    if (path === emailPath && init.method === 'GET' && init.cache === 'no-store')
      return state.previewError ? error(state.previewError) : Response.json({ data: email });
    if (path.endsWith('/join-preview'))
      return state.previewError ? error(state.previewError) : Response.json({ data: preview });
    writes.push(path);
    if (init.body) bodies.push(JSON.parse(String(init.body)));
    if (state.writeError) return error(state.writeError);
    if (path.endsWith('/join')) {
      preview.status = preview.mode === 'group' ? 'pending' : 'joined';
      return Response.json({ data: preview });
    }
    return new Response(null, { status: 204 });
  });
  return state;
}

const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const next = '?next=' + encodeURIComponent('/join/' + tripId);

it('익명 미리보기와 로그인·가입 후 복귀는 토큰을 주소로 넘기거나 자동 참여하지 않는다', async () => {
  const state = serve();
  state.user = null;
  const page = render(<JoinPage />);
  await screen.findByText('강릉 바다 여행');
  for (const [name, href] of [
    ['로그인', '/login'],
    ['회원가입', '/signup'],
  ]) {
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href + next);
  }
  page.unmount();
  state.user = viewer;
  render(<ResumePage />);
  await screen.findByText(viewer.email);
  expect(state.writes).toEqual([]);
  expect(state.paths.join('')).not.toContain(token);
  expect(replace).not.toHaveBeenCalled();
  await click('동행으로 참여');
  expect(state.writes).toEqual([]);
  await click('참여 확정');
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/trips/' + tripId));
  expect(state.writes).toEqual(['/trips/' + tripId + '/join']);
  expect(state.bodies).toEqual([{ token, expected_user_id: viewer.user_id }]);
});

it('복귀 정보가 없으면 재진입을 안내한다', async () => {
  const state = serve();
  render(<ResumePage />);
  await screen.findByText(/받은 초대 링크를 다시 열어/);
  expect(state.paths).toEqual([]);
});

it('다른 계정으로 바뀌면 이전 동의로 수락하지 않는다', async () => {
  const state = serve();
  render(<JoinPage />);
  await click('동행으로 참여');
  state.user = { ...viewer, user_id: companionId, email: 'new@example.com' };
  await click('참여 확정');
  await screen.findByText(state.user.email);
  expect(screen.queryByText('참여 확정')).toBeNull();
  expect(state.writes).toEqual([]);
});

it('그룹은 요청 후 승인 대기를 보여 주고 본인 요청을 취소한다', async () => {
  const state = serve({ mode: 'group', role: 'editor' });
  render(<JoinPage />);
  await click('참여 요청');
  await click('요청 확정');
  await screen.findByText('승인 대기');
  expect(replace).not.toHaveBeenCalled();
  await click('요청 취소');
  await click('취소 확정');
  await screen.findByText(/참여 요청을 취소했어요/);
  expect(state.bodies).toEqual([
    { token, expected_user_id: viewer.user_id },
    { token, expected_user_id: viewer.user_id },
  ]);
  expect(state.writes).toEqual([
    '/trips/' + tripId + '/join',
    '/trips/' + tripId + '/join-decline',
  ]);
});

it.each(['joined', 'owner'] as const)('%s 상태는 여행을 바로 연다', async (status) => {
  const state = serve({ status });
  render(<JoinPage />);
  expect(await screen.findByRole('link', { name: '여행 열기' })).toHaveAttribute(
    'href',
    '/trips/' + tripId,
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(state.writes).toEqual([]);
});

it.each([
  ['declined', /거절된 초대/],
  ['full', /모집 인원/],
  ['unavailable', /초대가 만료/],
] as const)('%s 상태에서 참여할 수 없다', async (status, message) => {
  const state = serve({ status });
  render(<JoinPage />);
  await screen.findByText(message);
  expect(screen.queryByText('동행으로 참여')).toBeNull();
  expect(state.writes).toEqual([]);
});

it('계정 불일치 시 로그아웃하고 복귀할 로그인 경로를 유지한다', async () => {
  const state = serve({ status: 'wrong_account' });
  render(<JoinPage />);
  await click('다른 계정으로 로그인');
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login' + next));
  expect(state.writes).toEqual(['/auth/logout']);
});

it('이메일 초대는 상세 조회보다 먼저 동의를 받고 일치하지 않는 계정을 안내한다', async () => {
  const state = serve();
  search = '?invite=' + companionId;
  state.writeError = 403;
  render(<TripPage />);
  await screen.findByText(viewer.email);
  expect(screen.queryByText('여행 상세')).toBeNull();
  expect(state.paths).toEqual(['/auth/me', emailPath]);
  expect(screen.getByText('춘천 호수 여행')).toBeInTheDocument();
  expect(screen.getByText('공동 소유자')).toBeInTheDocument();
  expect(screen.getByText('수락 대기')).toBeInTheDocument();
  expect(screen.getByText(/2027.*4.*2.*4.*4/)).toBeInTheDocument();
  expect(screen.queryByText('초대 거절')).toBeNull();
  await click('초대 수락');
  await click('참여 확정');
  await screen.findByRole('button', { name: '다른 계정으로 로그인' });
  expect(state.writes).toEqual(['/trips/' + tripId + '/members/' + companionId + '/accept']);
  expect(state.bodies).toEqual([]);
  expect(replace).not.toHaveBeenCalled();
});

it('이메일 지정 초대 거절은 확인 후 처리하고 탭에 남은 초대를 지운다', async () => {
  const state = serve({ email_bound: true });
  render(<JoinPage />);
  await click('초대 거절');
  expect(state.writes).toEqual([]);
  await click('거절 확정');
  await screen.findByText(/동행 초대를 거절했어요/);
  expect(sessionStorage.length).toBe(0);
  expect(state.writes).toEqual(['/trips/' + tripId + '/join-decline']);
  expect(state.bodies).toEqual([{ token, expected_user_id: viewer.user_id }]);
});

it('만료되었거나 철회된 링크는 재로그인으로도 수락할 수 없다', async () => {
  const state = serve();
  state.previewError = 404;
  render(<JoinPage />);
  await screen.findByText(/초대가 만료/);
  expect(screen.queryByText('로그인')).toBeNull();
  expect(sessionStorage.length).toBe(0);
});

it('수락 도중 401이면 새 쿠키로 동의를 재사용하지 않는다', async () => {
  const state = serve();
  state.writeError = 401;
  render(<JoinPage />);
  await click('동행으로 참여');
  await click('참여 확정');
  await screen.findByText(/세션이 만료/);
  expect(state.paths).not.toContain('/auth/refresh');
  expect(state.writes).toEqual(['/trips/' + tripId + '/join']);
});

it('다른 탭에서 승인된 요청은 초대를 다시 볼 때 바로 열 수 있다', async () => {
  const state = serve({ mode: 'group', status: 'pending' });
  render(<JoinPage />);
  await screen.findByText('승인 대기');
  state.preview.status = 'joined';
  fireEvent.focus(window);
  await screen.findByRole('link', { name: '여행 열기' });
  expect(state.writes).toEqual([]);
});

it('승인 대기가 표시되는 즉시 탭으로 돌아와도 승인 상태를 다시 읽는다', async () => {
  const state = serve({ mode: 'group', status: 'pending' });
  // 대기 화면을 DOM에 반영한 직후, 일반 효과가 실행되기 전에 한 번만 복귀한다.
  const returnToTab = () => {
    if (state.preview.status !== 'pending' || !screen.queryByText('승인 대기')) return;
    state.preview.status = 'joined';
    window.dispatchEvent(new Event('focus'));
  };
  render(
    <Profiler id="invite" onRender={returnToTab}>
      <JoinPage />
    </Profiler>,
  );
  expect(await screen.findByRole('link', { name: '여행 열기' })).toHaveAttribute(
    'href',
    '/trips/' + tripId,
  );
  expect(state.paths.filter((path) => path.endsWith('/join-preview'))).toHaveLength(2);
  expect(state.writes).toEqual([]);
});

it('이메일 초대도 토큰 없이 로그인하고 원래 대기 건을 수락한다', async () => {
  const state = serve();
  state.user = null;
  search = '?invite=' + companionId;
  const page = render(<TripPage />);
  expect(await screen.findByRole('link', { name: '회원가입' })).toHaveAttribute(
    'href',
    '/signup' + next,
  );
  expect(state.paths).not.toContain(emailPath);
  page.unmount();
  state.user = viewer;
  render(<ResumePage />);
  await click('초대 수락');
  await click('참여 확정');
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/trips/' + tripId));
  expect(state.writes).toEqual(['/trips/' + tripId + '/members/' + companionId + '/accept']);
  expect(state.bodies).toEqual([]);
});

it('초대 쿼리가 없는 상세 주소에서는 기존 화면만 연다', () => {
  const state = serve();
  render(<TripPage />);
  expect(screen.getByText('여행 상세')).toBeInTheDocument();
  expect(state.paths).toEqual([]);
});

it('동의 버튼을 연달아 눌러도 참여 요청을 한 번만 보낸다', async () => {
  const state = serve();
  render(<JoinPage />);
  await click('동행으로 참여');
  const button = await screen.findByRole('button', { name: '참여 확정' });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(replace).toHaveBeenCalledOnce());
  expect(state.writes).toEqual(['/trips/' + tripId + '/join']);
});

it('초대 확인 중 접근 세션이 끝나면 동의를 취소하고 재로그인을 안내한다', async () => {
  const state = serve();
  render(<JoinPage />);
  await click('동행으로 참여');
  state.user = null;
  await click('참여 확정');
  await screen.findByRole('link', { name: '로그인' });
  expect(screen.queryByText('참여 확정')).toBeNull();
  expect(state.writes).toEqual([]);
});

it('참여 직전 마감되면 미리보기를 다시 불러온다', async () => {
  const state = serve();
  render(<JoinPage />);
  await click('동행으로 참여');
  state.writeError = 409;
  state.preview.status = 'full';
  await click('참여 확정');
  await screen.findByText(/모집 인원/);
  expect(screen.queryByText('동행으로 참여')).toBeNull();
});

it('공개 개인 초대는 거절을 기록하지 않고 화면을 나갈 수 있다', async () => {
  const state = serve();
  render(<JoinPage />);
  await screen.findByRole('button', { name: '동행으로 참여' });
  expect(screen.queryByText('초대 거절')).toBeNull();
  expect(screen.getByRole('link', { name: '내 여행으로' })).toHaveAttribute('href', '/trips');
  expect(state.writes).toEqual([]);
});

it('취소 직전에 승인되어 409가 오면 최신 미리보기에서 여행을 연다', async () => {
  const state = serve({ mode: 'group', status: 'pending' });
  render(<JoinPage />);
  await click('요청 취소');
  state.writeError = 409;
  state.preview.status = 'joined';
  await click('취소 확정');
  await screen.findByRole('link', { name: '여행 열기' });
  expect(screen.queryByText(/참여 요청을 취소했어요/)).toBeNull();
  expect(state.paths.filter((path) => path.endsWith('/join-preview'))).toHaveLength(2);
  expect(state.writes).toEqual(['/trips/' + tripId + '/join-decline']);
});

it.each(['?invite=', '?invite=unknown', '?invite=' + companionId + '&invite=' + companionId])(
  '유효한 초대 식별자 하나가 아니면 조회나 수락을 진행하지 않는다 (%s)',
  async (query) => {
    const state = serve();
    search = query;
    render(<TripPage />);
    await screen.findByText(/받은 초대 링크를 다시 열어/);
    expect(screen.queryByText('여행 상세')).toBeNull();
    expect(state.paths).toEqual([]);
  },
);

it('만료 시각은 한국 시간으로 명시한다', async () => {
  serve({ expires_at: '2099-01-01T00:00:00Z' });
  render(<JoinPage />);
  await screen.findByText(/09:00 KST/);
});

it('이메일 미리보기 403은 여행 정보를 드러내지 않고 계정 전환을 안내한다', async () => {
  const state = serve();
  state.previewError = 403;
  search = '?invite=' + companionId;
  render(<TripPage />);
  await screen.findByText(/초대받은 이메일을 인증한 계정/);
  expect(screen.queryByText(state.email.title)).toBeNull();
  expect(screen.queryByText('초대 수락')).toBeNull();
  expect(state.writes).toEqual([]);
  await click('다른 계정으로 로그인');
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login' + next));
});

it('이미 참여한 이메일 초대는 현재 역할과 여행 열기만 표시한다', async () => {
  const state = serve();
  state.email.status = 'joined';
  state.email.role = 'editor';
  search = '?invite=' + companionId;
  render(<TripPage />);
  await screen.findByText('참여 중');
  expect(screen.getByText('편집자')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '여행 열기' })).toHaveAttribute(
    'href',
    '/trips/' + tripId,
  );
  expect(screen.queryByRole('button')).toBeNull();
  expect(state.writes).toEqual([]);
});

it('모바일에서 참여를 확인한 뒤에만 여행 ID로 앱을 연다', async () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const state = serve();
  render(<JoinPage />);
  await screen.findByText(viewer.email);
  expect(screen.queryByRole('link', { name: '앱에서 열기' })).toBeNull();
  state.preview.status = 'joined';
  fireEvent.focus(window);
  const link = await screen.findByRole('link', { name: '앱에서 열기' });
  expect(link).toHaveAttribute('href', 'pinvi://trips/' + tripId);
  expect(link).toHaveAttribute('rel', 'noreferrer');
  expect(state.writes).toEqual([]);
});
