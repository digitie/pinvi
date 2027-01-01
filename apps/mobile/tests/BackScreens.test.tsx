import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import FilesScreen from '../app/(app)/files';
import NoticePlansScreen from '../app/(app)/notice-plans';
import ProfileScreen from '../app/(app)/profile';
import CompleteScreen from '../app/(app)/profile-complete';
import DsrScreen from '../app/(app)/settings/dsr';
import ModerationScreen from '../app/(app)/settings/moderation';
import NotificationsScreen from '../app/(app)/settings/notifications';
import TelegramScreen from '../app/(app)/settings/telegram';
import WithdrawalScreen from '../app/(app)/settings/withdrawal';
import TripsScreen from '../app/(app)/trips';
import LoginScreen from '../app/(auth)/login';
import McpTokensScreen from '../app/(app)/settings/mcp-tokens';
import SignupScreen from '../app/(auth)/signup';
import VerifyScreen from '../app/(auth)/verify-email';
import JoinScreen from '../app/join/[tripId]/[token]';
import SharedLinkScreen from '../app/shared/[tripId]';
import SharedScreen from '../app/shared/[tripId]/[token]';
import { useRouter } from 'expo-router';
import { useDiscardPage } from '../lib/useBack';
import { PushLifecycle } from '../components/PushLifecycle';
import {
  closeApp,
  DISCARD,
  expectAsks,
  go,
  history,
  openApp,
  pressBack,
  shown,
  tap,
  type,
} from './backHarness';
import { dragMap, mapView, pressMarker, settleMap } from './fakeMap';

const TRIP = 'b3ba3fc7-8367-4d7b-9b95-38eb6b47c328';
const server = vi.hoisted(() => ({
  signedIn: true,
  user: {
    user_id: 'me',
    nickname: '별',
    email: 'me@example.org',
    roles: ['user'],
    email_verified_at: 'today' as string | null,
    has_password: true,
    has_avatar: true,
    status: 'active',
    oauth_identities: [{ provider: 'google' }],
  },
  copy: vi.fn(),
  register: vi.fn(),
  patch: vi.fn(),
  shared: vi.fn(),
  updateShared: vi.fn(),
  deleteMe: vi.fn(),
  notifications: vi.fn(),
  trip: vi.fn(),
  subscribe: vi.fn(),
  targets: vi.fn(),
  upload: vi.fn(),
  plan: {
    notice_plan_id: 'p',
    title: '동해안',
    destination: '강릉',
    summary: '바닷길',
    category: 'festival',
    source_name: 'Tour',
    starts_on: '2026-10-01',
    ends_on: '2026-10-03',
    poi_count: 1,
  },
}));
vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter);
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: vi.fn() }));
vi.mock('expo-clipboard', () => ({ setStringAsync: async () => true }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'request' }));
vi.mock('expo', () => ({ uuid: { v4: () => 'request' }, requireNativeModule: vi.fn() }));
vi.mock('expo-file-system', () => ({ Directory: class {}, File: class {} }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('../lib/pickAccountPhoto', () => ({ pickAccountPhoto: vi.fn() }));
vi.mock('../lib/oauth', () => ({}));
vi.mock('../lib/config', () => ({
  mobileConfig: { apiBaseUrl: 'https://web.example.org', buildProfile: 'local' },
}));
vi.mock('../lib/accountWeb', () => ({ accountWebOrigin: () => 'https://web.example.org' }));
vi.mock('../lib/devicePush', () => ({
  requestInitialPermission: async () => undefined,
  subscribe: server.subscribe,
  syncDevice: async () => ({ enabled: false, preview: false, message: '' }),
}));
vi.mock('../lib/stores', () => ({
  useAuthStore: {
    getState: () => ({ authenticatedUserId: server.signedIn ? server.user.user_id : null }),
  },
}));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({
    status: server.signedIn ? 'authenticated' : 'unauthenticated',
    user: server.signedIn ? server.user : null,
    login: vi.fn(),
    logout: async () => undefined,
    pendingInvite: null,
    setPendingInvite: vi.fn(),
    refreshUser: vi.fn(),
  }),
}));
vi.mock('../lib/tripAttachments', () => ({
  AttachmentError: class extends Error {},
  attachmentActions: () => ({ list: async () => [] }),
  uploadAttachment: server.upload,
}));
vi.mock('../lib/api', () => {
  const request = async (path: string) => {
    if (path.endsWith('/comments')) return [];
    if (path.includes('/vworld/token'))
      return { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 };
    return null;
  };
  return {
    getSessionRevision: () => 1,
    apiClient: { request },
    sharedApiClient: { request },
    api: {
      auth: {
        me: async () => server.user,
        register: server.register,
        listFiles: async () => ({ items: [], total: 0 }),
        oauthProviders: async () => ({ providers: [{ provider: 'google', enabled: true }] }),
        getAvatarDownloadUrl: async () => null,
      },
      user: {
        listMcpTokens: async () => [],
        issueMcpToken: async () => ({ token: 'secret-1' }),
        getTravelNotificationPreferences: async () => ({
          push: { departure_days: [7], weekday: 0, send_time: '07:00' },
          telegram: { departure_days: [1] },
        }),
        patchTravelNotificationPreferences: server.patch,
        listTravelNotifications: server.notifications,
        listDsrRequests: async () => ({
          items: [
            {
              request_id: 'r',
              request_type: 'access',
              status: 'received',
              summary: '내 정보 열람',
              created_at: '2026-01-01T00:00:00Z',
            },
          ],
        }),
        listContentReports: async () => ({ items: [] }),
        deleteMe: server.deleteMe,
      },
      telegram: {
        listTargets: server.targets,
        preferences: async () => ({
          daily_enabled: false,
          weather_enabled: false,
          weekly_enabled: false,
          send_time: '09:00',
          weekly_day: 0,
          weekly_target_id: null,
        }),
        notifications: async () => [
          {
            id: '1',
            category: 'daily_brief',
            created_at: '2026-01-02T16:00:00Z',
            deliveries: [],
          },
        ],
      },
      trips: {
        get: server.trip,
        getShared: server.shared,
        updateShared: server.updateShared,
        previewJoin: async () => ({
          trip_id: 't',
          title: '경주 나들이',
          start_date: null,
          end_date: null,
          mode: 'single',
          email_bound: false,
          role: 'viewer',
          status: 'available',
        }),
        acceptJoin: async () => ({ status: 'joined' }),
        listComments: async () => [],
        listSharedComments: async () => [],
        listPage: async () => ({
          items: [
            {
              trip_id: 't',
              title: '강릉 여행',
              start_date: null,
              end_date: null,
              status: 'planned',
              owner_user_id: 'me',
            },
          ],
          has_more: false,
        }),
      },
      noticePlans: {
        list: async () => [server.plan],
        get: async () => ({
          ...server.plan,
          pois: [{ notice_poi_id: 'n', day_index: 1, feature_snapshot: { name: '솔숲' } }],
        }),
        highlights: async () => ({ unavailable: [], events: [], curated: [] }),
        copy: server.copy,
      },
    },
  };
});
declare module 'vitest' {}

const pages = {
  index: () => <p>홈</p>,
  login: LoginScreen,
  signup: SignupScreen,
  'verify-email': VerifyScreen,
  files: FilesScreen,
  'notice-plans': NoticePlansScreen,
  profile: ProfileScreen,
  'profile-complete': CompleteScreen,
  settings: () => <p>설정</p>,
  'settings/dsr': DsrScreen,
  'settings/moderation': ModerationScreen,
  'settings/notifications': NotificationsScreen,
  'settings/telegram': TelegramScreen,
  'settings/withdrawal': WithdrawalScreen,
  trips: TripsScreen,
  'trips/[tripId]': () => <p>여행 상세</p>,
  'settings/mcp-tokens': McpTokensScreen,
  'join/[tripId]/[token]': JoinScreen,
  'shared/[tripId]': SharedLinkScreen,
  'shared/[tripId]/[token]': SharedScreen,
};
const open = (...path: string[]) => openApp(pages, path);

beforeEach(() => {
  vi.clearAllMocks();
  server.signedIn = true;
  server.user.status = 'active';
  server.trip.mockResolvedValue(shared('view_only'));
  server.targets.mockResolvedValue([]);
  server.notifications.mockResolvedValue({ items: [], next_cursor: null });
  server.subscribe.mockReturnValue(() => undefined);
});
afterEach(closeApp);

it('여행 목록은 마지막에 펼친 것부터 닫고 나서 나간다', async () => {
  open('/', '/trips');
  await screen.findByText('강릉 여행');
  await tap('여행 검색');
  await type('여행 검색어', '강릉');
  await tap('여행 목록 더보기');
  await tap('지도에서 여행 보기');
  await screen.findByTestId('map');
  await tap('여행 범위 선택');
  expect(shown('내가 만든 여행')).toBe(true);
  await pressBack();
  expect(shown('내가 만든 여행')).toBe(false);
  await pressBack();
  expect(screen.queryByTestId('map')).toBeNull();
  expect(shown('여행 검색어')).toBe(true);
  await pressBack();
  expect(shown('여행 검색어')).toBe(false);
  expect(history()).toEqual(['/', '/trips']);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('파일 화면은 검색을 먼저 닫고, 올리는 중에는 창을 닫기 전에 묻는다', async () => {
  server.upload.mockReturnValue(new Promise(() => undefined));
  open('/', '/files');
  await tap('파일 검색');
  await type('파일명, 여행 또는 장소 검색', '표');
  await pressBack();
  expect(shown('파일명, 여행 또는 장소 검색')).toBe(false);
  expect(history()).toEqual(['/', '/files']);
  await tap('파일 추가');
  await tap(/^강릉 여행/);
  await tap('파일 추가');
  await pressBack();
  expect(shown('파일 올리기를 중단할까요?')).toBe(true);
  await tap('계속 올리기');
  expect(shown(/파일 업로드 중/)).toBe(true);
  await tap('닫기');
  await tap('중단');
  expect(shown(/파일 업로드 중/)).toBe(false);
  expect(history()).toEqual(['/', '/files']);
});

it('추천 일정 복사는 상세로 돌아가고 바꾼 내용은 묻고 버린다', async () => {
  open('/', '/notice-plans');
  await tap('추천 상세·주변 행사');
  await tap('내 여행으로 복사');
  await type('여행 제목', '우리 여행');
  await pressBack();
  await expectAsks('여행 제목', '우리 여행');
  expect(shown('여행 제목')).toBe(false);
  expect(shown('닫기')).toBe(true);
  await pressBack();
  expect(shown('닫기')).toBe(false);
  expect(history()).toEqual(['/', '/notice-plans']);
});

it('로그인의 비밀번호 재설정에서 뒤로 가면 로그인 단계로 돌아간다', async () => {
  server.signedIn = false;
  open('/', '/login');
  await tap('비밀번호 재설정');
  expect(shown('로그인으로 돌아가기')).toBe(true);
  await pressBack();
  expect(shown('로그인으로 돌아가기')).toBe(false);
  expect(history()).toEqual(['/', '/login']);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('공유 여행의 로그인 창도 재설정 단계만 먼저 닫는다', async () => {
  server.signedIn = false;
  server.shared.mockResolvedValue(shared('comment'));
  open('/shared/t/token');
  await tap('로그인');
  await tap('비밀번호 재설정');
  await pressBack();
  expect(shown('로그인으로 돌아가기')).toBe(false);
  expect(shown('비밀번호 재설정')).toBe(true);
  await pressBack();
  expect(shown('비밀번호 재설정')).toBe(false);
  expect(history()).toEqual(['/shared/t/token']);
});

it('회원가입 입력은 묻고 버리며, 보내는 동안에는 나가지 않는다', async () => {
  server.signedIn = false;
  open('/login', '/signup');
  await type('닉네임', '별');
  await pressBack();
  await expectAsks('닉네임', '별');
  expect(history()).toEqual(['/login']);
});

it('메일 인증에서 로그인하면 앞에 있던 로그인 화면으로 돌아간다', async () => {
  server.signedIn = false;
  open('/', '/login', '/verify-email?email=me%40example.org&dispatched=true');
  await tap('로그인');
  expect(history()).toEqual(['/', '/login']);
});

it('공유 화면의 홈과 내 여행은 원래 있던 화면으로 돌아간다', async () => {
  server.shared.mockRejectedValue(new ApiError('NOT_FOUND', '없음', 404));
  open('/', '/trips', '/shared/t/token');
  await tap('홈으로');
  expect(history()).toEqual(['/']);
  closeApp();
  open('/', '/trips', '/shared/t');
  await tap(/내 여행/);
  expect(history()).toEqual(['/', '/trips']);
});

it('보고 있는 여행의 알림을 누르면 새로 쌓지 않고 내용만 다시 받는다', async () => {
  server.notifications.mockResolvedValue({
    items: [
      { id: 'evt_1', kind: 'trip_updated' },
      { id: 'evt_2', kind: 'departure_brief' },
    ],
    next_cursor: null,
  });
  server.trip.mockResolvedValue({ days: [] });
  const client = new QueryClient();
  const refresh = vi.spyOn(client, 'invalidateQueries');
  openApp(pages, ['/trips', '/trips/' + TRIP], { outside: <PushLifecycle />, client });
  const press = server.subscribe.mock.calls[0]![1] as (data: object) => void;
  const payload = {
    v: '1',
    kind: 'departure_brief',
    event_id: 'evt_2',
    trip_id: TRIP,
    day_index: '1',
    date: '2027-01-02',
  };
  await act(async () => press(payload));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(history()).toEqual(['/trips', '/trips/' + TRIP]);
});

it('알림 설정의 바꾼 값은 묻고 버리며, 저장하는 동안에는 나가지 않는다', async () => {
  open('/settings', '/settings/notifications', '/settings/notifications?section=categories');
  await tap('일간 일정');
  await pressBack();
  expect(shown(DISCARD)).toBe(true);
  await tap('계속 쓰기');
  let finish!: (value: unknown) => void;
  server.patch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await tap(/저장$/);
  await pressBack();
  expect(shown(DISCARD)).toBe(false);
  expect(history()).toHaveLength(3);
  await act(async () =>
    finish({
      push: { departure_days: [7, 2], weekday: 0, send_time: '07:00' },
      telegram: { departure_days: [1] },
    }),
  );
  await waitFor(() => expect(history()).toEqual(['/settings', '/settings/notifications']));
});

it('발송 내역에서 여행 알림 설정을 누르면 앞에 있던 설정으로 돌아간다', async () => {
  server.notifications.mockResolvedValue({
    items: [{ id: '1', status: 'failed', kind: 'departure_brief', created_at: '2026-01-02' }],
    next_cursor: null,
  });
  open('/settings', '/settings/notifications', '/settings/notifications?section=history');
  await tap('여행 알림 설정');
  expect(history()).toEqual(['/settings', '/settings/notifications']);
});

it('회원 탈퇴는 확인 단계만 닫고, 처리 중에는 나가지 않으며, 앞 화면으로 돌아간다', async () => {
  server.deleteMe.mockReturnValue(new Promise(() => undefined));
  open('/', '/settings', '/settings/withdrawal');
  await tap('내 정보로 돌아가기');
  expect(history()).toEqual(['/', '/settings']);
  closeApp();
  open('/', '/settings', '/settings/withdrawal');
  await type('탈퇴 확인 문구', '회원 탈퇴');
  await tap('탈퇴 신청 계속하기');
  expect(shown('회원 탈퇴 신청 확정')).toBe(true);
  await pressBack();
  expect(shown('회원 탈퇴 신청 확정')).toBe(false);
  expect(history()).toEqual(['/', '/settings', '/settings/withdrawal']);
  await tap('탈퇴 신청 계속하기');
  await tap('회원 탈퇴 신청 확정');
  await pressBack();
  expect(history()).toEqual(['/', '/settings', '/settings/withdrawal']);
});

it('내 정보와 프로필 작성의 입력은 묻고 버린다', async () => {
  open('/', '/profile');
  await tap('사진 편집');
  await tap('사진 삭제');
  await pressBack();
  expect(shown('사진 삭제 확인')).toBe(false);
  expect(shown('사진 삭제')).toBe(true);
  await pressBack();
  expect(shown('사진 삭제')).toBe(false);
  await tap(/ 연결 해제$/);
  await pressBack();
  expect(shown('연결 해제 확인')).toBe(false);
  expect(history()).toEqual(['/', '/profile']);
  await tap('비밀번호 재설정 메일 받기');
  await type('새 비밀번호', 'secret');
  await pressBack();
  await expectAsks('새 비밀번호', 'secret');
  expect(history()).toEqual(['/']);
  closeApp();
  server.user.status = 'pending_profile';
  open('/', '/profile-complete');
  await type('닉네임 (필수)', '달');
  await pressBack();
  await expectAsks('닉네임 (필수)', '달');
  expect(history()).toEqual(['/']);
});

it('개인정보 요청과 신고의 입력은 탭을 옮겨도 남고, 떠날 때 묻는다', async () => {
  open('/settings', '/settings/dsr');
  await type('요약', '정정 요청');
  await tap('요청 목록');
  await tap('철회');
  await pressBack();
  expect(shown('철회 확정')).toBe(false);
  await pressBack();
  expect(shown(DISCARD)).toBe(true);
  await tap('계속 쓰기');
  await tap('새 요청');
  await pressBack();
  await expectAsks('요약', '정정 요청');
  expect(history()).toEqual(['/settings']);
  closeApp();
  open('/settings', '/settings/moderation');
  await tap('새 신고');
  await type('신고 내용', '사진 문제');
  await pressBack();
  await expectAsks('신고 내용', '사진 문제');
  expect(history()).toEqual(['/settings']);
});

it('Telegram 새 대화방은 입력칸만 닫고, 적은 것이 있으면 묻는다', async () => {
  server.targets.mockResolvedValue([
    {
      id: 'a',
      telegram_label: '가족',
      telegram_chat_id: '123',
      is_enabled: true,
      last_verified_at: '2026-01-01',
    },
  ]);
  open('/settings', '/settings/telegram');
  await tap('새 대화방 연결');
  await pressBack();
  expect(shown('Chat ID')).toBe(false);
  await tap('새 대화방 연결');
  await type('Chat ID', '77');
  await pressBack();
  await expectAsks('Chat ID', '77');
  expect(shown('Chat ID')).toBe(false);
  expect(history()).toEqual(['/settings', '/settings/telegram']);
  await tap('일간 브리프');
  await pressBack();
  expect(shown(DISCARD)).toBe(true);
});

it('초대 참여는 확인만 닫는다', async () => {
  open('/', '/join/t/token');
  await tap('동행으로 참여');
  expect(shown('참여 확인')).toBe(true);
  await pressBack();
  expect(shown('참여 확인')).toBe(false);
  expect(history()).toEqual(['/', '/join/t/token']);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('초대에 참여하고 돌아오면 여행 목록에 펼쳐 둔 것부터 닫는다', async () => {
  open('/', '/trips');
  await screen.findByText('강릉 여행');
  await tap('여행 검색');
  await type('여행 검색어', '강릉');
  await go((router) => router.push('/join/t/token'));
  await tap('동행으로 참여');
  await tap('참여 확인');
  await waitFor(() => expect(history()).toEqual(['/', '/trips', '/trips/t']));
  await pressBack();
  expect(shown('여행 검색어')).toBe(true);
  await pressBack();
  expect(shown('여행 검색어')).toBe(false);
  expect(history()).toEqual(['/', '/trips']);
});

it('묻지 않고 떠났던 화면에 돌아오면 남은 입력을 다시 묻는다', async () => {
  function Draft() {
    const leave = useDiscardPage({ dirty: true });
    const router = useRouter();
    return <button onClick={() => leave(() => router.push('/settings'))}>다음</button>;
  }
  openApp({ ...pages, trips: Draft }, ['/', '/trips']);
  await tap('다음');
  await pressBack();
  expect(history()).toEqual(['/', '/trips']);
  await pressBack();
  expect(shown(DISCARD)).toBe(true);
  await tap('버리기');
  expect(history()).toEqual(['/']);
});

it('공유 화면에서 고친 여행 정보는 묻고, 저장한 뒤에는 묻지 않는다', async () => {
  const view = shared('edit');
  server.shared.mockResolvedValue(view);
  server.updateShared.mockResolvedValue({ ...view.trip, title: '새 이름', version: 2 });
  open('/', '/shared/t/token');
  await type('여행 제목', '새 이름');
  await pressBack();
  expect(shown(DISCARD)).toBe(true);
  await tap('계속 쓰기');
  await tap('여행 정보 저장');
  await waitFor(() => expect(server.updateShared).toHaveBeenCalledOnce());
  await pressBack();
  expect(shown(DISCARD)).toBe(false);
  expect(history()).toEqual(['/']);
});

it('공유 지도는 미리보기만 닫고, 목록에서 옮긴 지도는 전 위치로 돌아간다', async () => {
  server.signedIn = false;
  server.shared.mockResolvedValue(shared('view_only'));
  open('/', '/shared/t/token');
  await screen.findByTestId('map');
  await pressMarker('경포대');
  expect(screen.getByTestId('trip-map-preview')).toBeTruthy();
  await pressBack();
  expect(screen.queryByTestId('trip-map-preview')).toBeNull();
  expect(history()).toEqual(['/', '/shared/t/token']);
  const before = mapView();
  await act(async () => {
    fireEvent.click(screen.getByTestId('trip-poi-row-b'));
  });
  expect(mapView().center).toEqual([128.95, 37.77]);
  await tap('이전 위치로');
  expect(mapView()).toEqual(before);
  await pressBack();
  expect(history()).toEqual(['/']);
});

it('공유 지도의 미리보기를 닫으면 그 사이 옮긴 지도도 누르기 전으로 돌아간다', async () => {
  server.signedIn = false;
  server.shared.mockResolvedValue(shared('view_only'));
  open('/', '/shared/t/token');
  await screen.findByTestId('map');
  await dragMap([128.92, 37.7], 15);
  await settleMap();
  await pressMarker('경포대');
  await dragMap([128.6, 37.4], 16);
  await pressMarker('안목해변');
  await tap('장소 미리보기 닫기');
  expect(mapView()).toEqual({ center: [128.92, 37.7], zoom: 15 });
  expect(shown('이전 위치로')).toBe(false);
  // 상세를 보다가 전체 보기로 옮기면 상세를 열기 전 자리로 돌아간다.
  await settleMap();
  await pressMarker('경포대');
  await dragMap([128.6, 37.4], 16);
  await tap('전체 보기');
  await tap('이전 위치로');
  expect(mapView()).toEqual({ center: [128.92, 37.7], zoom: 15 });
});

it('새 토큰은 복사하지 않았을 때만 숨기거나 나가기 전에 묻는다', async () => {
  open('/settings', '/settings/mcp-tokens');
  await tap('토큰 발급');
  await waitFor(() => expect(shown('secret-1')).toBe(true));
  await pressBack();
  expect(shown('토큰을 복사하지 않고 닫을까요?')).toBe(true);
  await tap('계속 보기');
  await tap('토큰 원문 숨기기');
  expect(shown('토큰을 복사하지 않고 닫을까요?')).toBe(true);
  await tap('계속 보기');
  expect(shown('secret-1')).toBe(true);
  await tap('토큰 복사');
  await waitFor(() => expect(shown('복사됨')).toBe(true));
  await pressBack();
  expect(history()).toEqual(['/settings']);
});

const poi = (id: string, title: string, lon: number, lat: number) => ({
  poi_id: id,
  feature_id: null,
  title,
  feature: { coord: { lon, lat } },
  marker_color: null,
  marker_icon: 'cafe',
  display_marker_color: 'P-02',
  feature_resolution_state: 'not_linked',
});
const shared = (visibility: string) => ({
  visibility,
  trip: { trip_id: 't', title: '공유된 강릉', owner_user_id: 'x', version: 1 },
  days: [
    {
      day_index: 1,
      holidays: [],
      weather_cards: {},
      weather_by_feature_id: {},
      pois: [poi('a', '경포대', 128.9, 37.8), poi('b', '안목해변', 128.95, 37.77)],
    },
  ],
  broken_feature_count: 0,
});
