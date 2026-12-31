import { fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, it, expect, vi } from 'vitest';
import { subscribePlaceAi } from '@pinvi/hooks';
import { ApiError, queryKeys } from '@pinvi/api-client';
import { tripInviteError, tripShareExpiry, sharedTripPatch } from '@pinvi/domain';
import type { TripResponse, TripView } from '@pinvi/schemas';
import { OwnerSharing } from '../components/OwnerSharing';
import SharedParticipation from '../components/SharedParticipation';
import { TripComments } from '../components/TripComments';
import { TripLive } from '../components/TripLive';

const mock = vi.hoisted(() => ({
  viewer: 'viewer' as string | null,
  trips: {
    inviteMember: vi.fn(),
    createShareToken: vi.fn(),
    listComments: vi.fn(),
    createComment: vi.fn(),
    deleteComment: vi.fn(),
    updateShared: vi.fn(),
    createSharedComment: vi.fn(),
  },
  request: vi.fn(),
  token: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  api: { trips: mock.trips },
  sharedApiClient: { request: mock.request },
  refreshSession: mock.refresh,
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    status: mock.viewer ? 'authenticated' : 'unauthenticated',
    user: mock.viewer ? { user_id: mock.viewer } : null,
  }),
}));
vi.mock('../lib/config', () => ({ mobileConfig: { apiBaseUrl: 'https://pinvi.invalid' } }));
vi.mock('../lib/tokens', () => ({ getAccessToken: mock.token }));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useIsFocused: () => true,
}));
vi.mock('../components/TripInvites', () => ({ TripInvites: () => null }));
vi.mock('../lib/confirm', () => ({
  confirmReload: (fn: () => void) => fn(),
  confirmDestructive: ({ onConfirm }: { onConfirm: () => void }) => onConfirm(),
}));

const trip = {
  trip_id: 'trip',
  owner_user_id: 'owner',
  title: '부산',
  description: '메모',
  region_hint: null,
  version: 7,
} as TripResponse;
const view = { trip, companions: [], share_links: [] } as unknown as TripView;
function mount(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { ...render(<QueryClientProvider client={client}>{node}</QueryClientProvider>), client };
}
const press = (name: string) => fireEvent.click(screen.getByText(name));
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
beforeEach(() => {
  vi.resetAllMocks();
  mock.viewer = 'viewer';
  mock.request.mockResolvedValue([]);
  mock.trips.listComments.mockResolvedValue([]);
});
it('대기 중인 이메일과 잘못된 만료일을 차단하고 변경한 공개 필드만 보낸다', () => {
  expect(
    tripInviteError(' TEST@example.org ', 'viewer', [
      { joined_at: null, invited_email: 'test@example.org' },
    ]),
  ).toContain('대기');
  expect(tripShareExpiry('2030-02-30', 0).error).toBeTruthy();
  expect(tripShareExpiry('2029-12-31', Date.parse('2029-12-31T15:00:00Z')).error).toBeTruthy();
  expect(tripShareExpiry('').expires_at).toBeNull();
  expect(sharedTripPatch(trip, { ...trip, title: ' 부산 ', description: '  ' })).toEqual({
    description: null,
  });
});
it('이메일 신규 발급은 선택한 권한과 공백을 제거한 이메일을 사용한다', async () => {
  mount(<OwnerSharing tripId="trip" view={view} />);
  press('동행 초대');
  fill('이메일', ' user@example.org ');
  press('함께 편집');
  press('초대 이메일 보내기');
  await screen.findByText('초대 이메일을 발송했습니다.');
  expect(mock.trips.inviteMember).toHaveBeenCalledWith('trip', {
    email: 'user@example.org',
    role: 'editor',
  });
});
it('편집 공유 링크의 만료를 한국 시간으로 지정한다', async () => {
  mock.trips.createShareToken.mockResolvedValue({ url: 'https://pinvi.invalid/shared/trip/key' });
  mount(<OwnerSharing tripId="trip" view={view} />);
  press('편집 가능');
  fill('만료일 (선택, 한국 시간)', '2099-01-01');
  press('공유 링크 만들기');
  await screen.findByText('새 공유 링크');
  expect(mock.trips.createShareToken).toHaveBeenCalledWith('trip', {
    visibility: 'edit',
    expires_at: '2099-01-01T14:59:59.000Z',
  });
});
it('익명 공유는 댓글만 조회하고 편집과 삭제를 허용하지 않는다', async () => {
  mock.viewer = null;
  mock.request.mockResolvedValue([
    { comment_id: 'one', author_user_id: 'viewer', body: '내용', created_at: '2026-01-01' },
  ]);
  mount(<SharedParticipation trip={trip} token="link" editable reload={vi.fn()} />);
  await screen.findByText('내용');
  expect(mock.request.mock.calls[0]?.[0]).toBe('/trips/trip/shared/link/comments');
  expect(screen.queryByText('댓글 삭제')).toBeNull();
  expect(screen.queryByText('댓글 등록')).toBeNull();
  expect(screen.queryByText('여행 정보 저장')).toBeNull();
});
it('공유 댓글 권한에서는 공유 경로로만 작성한다', async () => {
  mount(<SharedParticipation trip={trip} token="link" editable={false} reload={vi.fn()} />);
  await screen.findByText('댓글 등록');
  fill('댓글', ' 안녕하세요 ');
  press('댓글 등록');
  await waitFor(() =>
    expect(mock.trips.createSharedComment).toHaveBeenCalledWith('trip', 'link', {
      target_type: 'trip',
      body: '안녕하세요',
    }),
  );
  expect(mock.trips.createComment).not.toHaveBeenCalled();
  expect(screen.queryByText('여행 정보 저장')).toBeNull();
});
it('여행 소유자는 다른 사용자의 댓글을 삭제할 수 있다', async () => {
  mock.trips.listComments.mockResolvedValue([
    { comment_id: 'one', author_user_id: 'viewer', body: '내용', created_at: '2026-01-01' },
  ]);
  mount(<TripComments tripId="trip" owner="owner" viewer="owner" />);
  press('댓글 보기');
  await screen.findByText('내용');
  press('댓글 삭제');
  await waitFor(() => expect(mock.trips.deleteComment).toHaveBeenCalledWith('trip', 'one'));
});
it('공유 편집 충돌 시 기존 버전으로 재전송하지 않고 최신 내용을 요청한다', async () => {
  const reload = vi.fn().mockResolvedValue(undefined);
  mock.trips.updateShared.mockRejectedValue(new ApiError('CONFLICT', '충돌', 409));
  mount(<SharedParticipation trip={trip} token="link" editable reload={reload} />);
  fill('여행 제목', ' 서울 ');
  press('여행 정보 저장');
  await screen.findByText('최신 내용 불러오기');
  expect(mock.trips.updateShared).toHaveBeenCalledWith('trip', 'link', 7, { title: '서울' });
  press('최신 내용 불러오기');
  await waitFor(() => expect(reload).toHaveBeenCalledOnce());
  expect(mock.trips.updateShared).toHaveBeenCalledOnce();
});
function localSockets() {
  const close = vi.fn();
  const sockets: EventTarget[] = [];
  class LocalSocket extends EventTarget {
    readyState = 1;
    close = close;
    send = vi.fn();
    constructor() {
      super();
      sockets.push(this);
    }
  }
  vi.stubGlobal('WebSocket', LocalSocket);
  mock.token.mockResolvedValue('fixture');
  return { close, sockets };
}

it('실시간 이벤트로 해당 여행의 댓글을 갱신하고 이탈 시 소켓을 닫는다', async () => {
  const { close, sockets } = localSockets();
  try {
    const { client, unmount } = mount(
      <TripLive tripId="trip" userId="viewer" members={[]} day={2} />,
    );
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => {
      sockets[0]?.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({ type: 'comment.created', trip_id: 'trip' }),
        }),
      );
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.trips.comments('trip') });
    unmount();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('댓글 전송 실패 후 초안을 보존하고 직접 다시 보낼 때만 전송한다', async () => {
  mock.trips.createComment.mockRejectedValueOnce(new Error('연결 실패')).mockResolvedValueOnce({});
  mount(<TripComments inline tripId="trip" owner="owner" viewer="viewer" />);
  await screen.findByText('댓글 등록');
  fill('댓글', '첫날 항구에서 만나요');
  press('댓글 등록');
  await screen.findByText(/전송 실패/);
  expect(mock.trips.createComment).toHaveBeenCalledOnce();
  expect((screen.getByLabelText('댓글') as HTMLTextAreaElement).value).toBe('첫날 항구에서 만나요');
  press('다시 보내기');
  await waitFor(() =>
    expect((screen.getByLabelText('댓글') as HTMLTextAreaElement).value).toBe(''),
  );
  expect(mock.trips.createComment).toHaveBeenCalledTimes(2);
});

it.each([401, 403, 404, 410])(
  '공유 권한 변경(%i) 후 캐시된 댓글이 다시 노출되지 않는다',
  async (status) => {
    mock.request
      .mockResolvedValueOnce([
        {
          comment_id: 'one',
          author_user_id: 'viewer',
          body: '동행 전용',
          created_at: '2026-01-01',
        },
      ])
      .mockRejectedValueOnce(new ApiError('DENIED', '접근 불가', status))
      .mockRejectedValueOnce(new Error('offline'));
    mount(<TripComments inline tripId="trip" owner="owner" viewer={null} token="shared" />);
    await screen.findByText('동행 전용');
    press('댓글 새로고침');
    await screen.findByText('다시 시도');
    expect(screen.queryByText('동행 전용')).toBeNull();
    press('다시 시도');
    await waitFor(() => expect(mock.request).toHaveBeenCalledTimes(3));
    expect(screen.queryByText('동행 전용')).toBeNull();
  },
);

it('현재 여행의 AI 변경과 소켓 재연결 때만 상세 화면과 보강 정보를 다시 읽는다', async () => {
  const { sockets } = localSockets();
  const changed = vi.fn();
  const unsubscribe = subscribePlaceAi('trip', changed);
  try {
    const { client, unmount } = mount(
      <TripLive tripId="trip" userId="viewer" members={[]} day={2} />,
    );
    await waitFor(() => expect(sockets).toHaveLength(1));
    vi.useFakeTimers();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const socket = sockets[0]!;
    const emit = (trip_id?: string) =>
      socket.dispatchEvent(
        new MessageEvent('message', {
          data: JSON.stringify({ type: 'place_ai.changed', trip_id }),
        }),
      );
    act(() => {
      emit();
      emit('other');
      vi.advanceTimersByTime(250);
    });
    expect(changed).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    act(() => {
      emit('trip');
      vi.advanceTimersByTime(250);
    });
    expect(changed).toHaveBeenCalledOnce();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.trips.detail('trip') });
    invalidate.mockClear();
    act(() => {
      socket.dispatchEvent(new CloseEvent('close', { code: 1006 }));
      vi.advanceTimersByTime(1000);
      sockets[1]!.dispatchEvent(new Event('open'));
      vi.advanceTimersByTime(250);
    });
    expect(changed).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.trips.detail('trip') });
    unmount();
    emit('trip');
    expect(changed).toHaveBeenCalledTimes(2);
  } finally {
    unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
