import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SharedTripPage from '../app/shared/[tripId]/[token]/page';
import { exportSource } from './fixtures/tripExport';

const { trip } = exportSource();
const token = 'private-share-token';
let routeToken = token;
const viewer = {
  user_id: trip.owner_user_id,
  email: 'viewer@example.com',
  nickname: '여행자',
  avatar_url: null,
  status: 'active',
  roles: ['user'],
  email_verified_at: null,
  has_password: true,
};

vi.mock('next/navigation', () => ({
  useParams: () => ({ tripId: trip.trip_id, token: routeToken }),
}));
vi.mock('@/components/trips/TripMapView', () => ({ TripMapView: () => null }));
vi.mock('@/components/trips/TripPoiList', () => ({ TripPoiList: () => null }));

afterEach(() => {
  routeToken = token;
  vi.unstubAllGlobals();
});

function serveShare(
  visibility: 'view_only' | 'comment' | 'edit',
  session: 'active' | 'expired' | 'guest',
) {
  const paths: string[] = [];
  let currentUser = viewer;
  let refreshStatus = 401;
  const writes: string[] = [];
  const unauthorized = () =>
    Response.json({ error: { code: 'TOKEN_INVALID', message: '로그인 필요' } }, { status: 401 });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init: RequestInit) => {
    const path = new URL(String(input)).pathname;
    paths.push(path);
    const shared = '/trips/' + trip.trip_id + '/shared/' + routeToken;
    if (path.startsWith(shared) && init.method !== 'GET') {
      writes.push(init.method ?? '');
      return unauthorized();
    }
    if (path === shared)
      return Response.json({ data: { trip, visibility, days: [], broken_feature_count: 0 } });
    if (path === shared + '/comments') return Response.json({ data: [] });
    if (init.credentials !== 'include') throw new Error('세션 쿠키 누락');
    if (path === '/auth/refresh' && session === 'expired') session = 'active';
    if (path === '/auth/refresh' && refreshStatus === 503)
      return new Response(null, { status: 503 });
    return session === 'active' ? Response.json({ data: currentUser }) : unauthorized();
  });
  return {
    paths,
    writes,
    logout: (status = 401) => {
      session = 'guest';
      refreshStatus = status;
    },
    login: (user = viewer) => {
      session = 'active';
      currentUser = user;
    },
  };
}

it('보기 전용 링크도 만료된 접근 쿠키를 갱신하고 내 홈을 표시한다', async () => {
  const { paths } = serveShare('view_only', 'expired');
  render(<SharedTripPage />);
  expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
  await screen.findByRole('heading', { name: trip.title });
  await waitFor(() => expect(paths).toContain('/auth/refresh'));
  expect(await screen.findByRole('link', { name: '내 홈' })).toHaveAttribute('href', '/home');
  expect(screen.queryByText(/로그인/)).toBeNull();
  expect(screen.queryByLabelText('댓글 입력')).toBeNull();
  expect(screen.queryByLabelText('여행 제목')).toBeNull();
  expect(paths.filter((path) => path.startsWith('/auth/'))).toEqual([
    '/auth/me',
    '/auth/refresh',
    '/auth/me',
  ]);
});

it('로그인한 편집자는 한 번 확인한 세션으로 편집과 댓글을 쓰고 다른 탭 로그아웃도 반영한다', async () => {
  const { paths, logout } = serveShare('edit', 'active');
  render(<SharedTripPage />);
  await screen.findByLabelText('여행 제목');
  await screen.findByLabelText('댓글 입력');
  expect(screen.queryByText(/로그인/)).toBeNull();
  expect(paths.filter((path) => path === '/auth/me')).toHaveLength(1);
  logout();
  fireEvent.focus(window);
  await screen.findByRole('link', { name: '로그인' });
  expect(screen.queryByLabelText('여행 제목')).toBeNull();
  expect(screen.queryByLabelText('댓글 입력')).toBeNull();
});

it('비로그인 방문자는 편집 링크에서도 여행과 댓글만 읽고 토큰 없이 로그인한다', async () => {
  serveShare('edit', 'guest');
  render(<SharedTripPage />);
  await screen.findByText('아직 댓글이 없습니다.');
  expect(screen.queryByLabelText('여행 제목')).toBeNull();
  expect(screen.queryByLabelText('댓글 입력')).toBeNull();
  expect(await screen.findByRole('link', { name: '로그인' })).toHaveAttribute(
    'href',
    '/login?next=' + encodeURIComponent('/shared/' + trip.trip_id),
  );
});

it('로그인한 댓글 링크 방문자에게는 댓글 입력만 열고 여행 편집은 허용하지 않는다', async () => {
  serveShare('comment', 'active');
  render(<SharedTripPage />);
  await screen.findByLabelText('댓글 입력');
  expect(screen.queryByLabelText('여행 제목')).toBeNull();
  expect(screen.queryByText(/로그인/)).toBeNull();
});

async function fillDrafts() {
  fireEvent.change(await screen.findByLabelText('여행 제목'), { target: { value: '임시 제목' } });
  fireEvent.change(screen.getByLabelText('댓글 입력'), { target: { value: '임시 댓글' } });
}

it.each([401, 503])('갱신 %i 뒤 초안을 숨기고 같은 사용자가 복귀하면 되살린다', async (status) => {
  const server = serveShare('edit', 'active');
  render(<SharedTripPage />);
  await fillDrafts();
  server.logout(status);
  fireEvent.focus(window);
  expect(await screen.findByRole('link', { name: '로그인' })).toHaveAttribute('target', '_blank');
  expect(screen.queryByDisplayValue('임시 제목')).toBeNull();
  expect(screen.queryByDisplayValue('임시 댓글')).toBeNull();
  server.login();
  fireEvent.focus(window);
  expect(await screen.findByLabelText('여행 제목')).toHaveValue('임시 제목');
  expect(screen.getByLabelText('댓글 입력')).toHaveValue('임시 댓글');
});

it('다른 사용자나 다른 링크로 초안을 넘기지 않는다', async () => {
  const server = serveShare('edit', 'active');
  const { rerender } = render(<SharedTripPage />);
  await fillDrafts();
  server.login({ ...viewer, user_id: '88888888-8888-4888-8888-888888888888' });
  fireEvent.focus(window);
  await waitFor(() => expect(screen.getByLabelText('여행 제목')).toHaveValue(trip.title));
  expect(screen.getByLabelText('댓글 입력')).toHaveValue('');
  await fillDrafts();
  routeToken = 'different-token';
  rerender(<SharedTripPage />);
  expect(await screen.findByLabelText('여행 제목')).toHaveValue(trip.title);
  expect(screen.getByLabelText('댓글 입력')).toHaveValue('');
});

it('편집·댓글 401 뒤 포커스에서 인증되면 초안은 남기고 안내와 오류를 지운다', async () => {
  const server = serveShare('edit', 'active');
  render(<SharedTripPage />);
  await fillDrafts();
  server.logout();
  fireEvent.click(screen.getByRole('button', { name: '여행 정보 저장' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: '작성' }));
  await waitFor(() => expect(screen.getAllByText('새 탭에서 로그인')).toHaveLength(2));
  server.login();
  fireEvent.focus(window);
  await waitFor(() => expect(screen.queryAllByText('새 탭에서 로그인')).toHaveLength(0));
  expect(screen.queryAllByRole('alert')).toHaveLength(0);
  expect(screen.getByLabelText('여행 제목')).toHaveValue('임시 제목');
  expect(screen.getByLabelText('댓글 입력')).toHaveValue('임시 댓글');
  expect(server.writes).toEqual(['PATCH', 'POST']);
});
