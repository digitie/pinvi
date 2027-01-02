import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TripDetailScreen from '../app/(app)/trips/[tripId]';
import TripEditScreen from '../app/(app)/trips/[tripId]/edit';
import PoiEditScreen from '../app/(app)/trips/[tripId]/poi/[poiId]';
import DayWeatherScreen from '../app/(app)/trips/[tripId]/weather/[day_index]';
import NewTripScreen from '../app/(app)/trips/new';
import { skyClockAt, skyDay } from '@pinvi/domain';
import SkyPage from '../app/(app)/sky';
import { resumePath, useSeenPath } from '../lib/lastSeen';
import {
  closeApp,
  DISCARD,
  expectAsks,
  history,
  openApp,
  pressBack,
  shown,
  tap,
  type,
} from './backHarness';
import { dragMap, mapView, pressMarker, settleMap } from './fakeMap';

const server = vi.hoisted(() => ({
  user: 'owner',
  get: vi.fn(),
  updateTrip: vi.fn(),
  updatePoi: vi.fn(),
  createTrip: vi.fn(),
  deleteTrip: vi.fn(),
  leave: vi.fn(),
  invite: vi.fn(),
  upload: vi.fn(),
}));
vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter);
vi.mock('../components/VWorldMap', async () => import('./fakeMap'));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
vi.mock('../components/TripLive', () => ({ TripLive: () => null }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
vi.mock('../lib/auth', () => ({
  useAuth: () => ({ status: 'authenticated', user: { user_id: server.user } }),
}));
vi.mock('../lib/tripAttachments', () => ({
  AttachmentError: class extends Error {},
  attachmentActions: () => ({ list: async () => [] }),
  uploadAttachment: server.upload,
}));
vi.mock('../lib/api', () => ({
  api: {
    trips: {
      get: server.get,
      update: server.updateTrip,
      create: server.createTrip,
      delete: server.deleteTrip,
      leaveTrip: server.leave,
      inviteMember: server.invite,
      listJoinInvites: async () => ({ invites: [], requests: [] }),
      getDayWeatherBrief: async () => ({ date: '2026-10-01', places: [] }),
      listComments: async () => [],
      listAttachments: async () => [],
      listInvites: async () => ({ invites: [] }),
    },
    pois: { update: server.updatePoi },
  },
  apiClient: {
    request: async (path: string) => {
      if (path === '/mobile/vworld/token')
        return { api_key: 'test', key_source: 'server-issued', ttl_seconds: 60 };
      if (path === '/transport/status') return { enabled: false, layers: [] };
      if (path.startsWith('/search?'))
        return {
          results: [{ name: '바닷가 길', source: 'address', coord: { lon: 129.4, lat: 36.5 } }],
          degraded_sources: [],
        };
      return null;
    },
  },
}));

const poi = (id: string, title: string, lon: number, lat: number) => ({
  poi_id: id,
  title,
  version: 1,
  sort_order: id,
  feature_id: null,
  feature: { coord: { lon, lat } },
  display_marker_color: 'P-01',
  feature_resolution_state: 'not_linked',
  user_note: null,
  currency: 'KRW',
});
const day = (index: number, pois: object[]) => ({
  day_index: index,
  title: null,
  date: null,
  effective_date: null,
  marker_color: null,
  holidays: [],
  weather_cards: {},
  weather_by_feature_id: {},
  pois,
});
const trip = {
  trip: {
    trip_id: 't',
    title: '강릉 여행',
    region_hint: null,
    start_date: null,
    end_date: null,
    status: 'planned',
    visibility: 'private',
    version: 1,
    owner_user_id: 'owner',
  },
  companions: [{ companion_id: 'm', user_id: 'friend', role: 'editor', joined_at: '2026-01-01' }],
  days: [
    day(1, [poi('a', '경포대', 128.9, 37.8), poi('b', '안목해변', 128.95, 37.77)]),
    day(2, []),
  ],
  share_links: [],
  broken_feature_count: 0,
};
const pages = {
  index: () => <p>홈</p>,
  trips: () => <p>여행 목록</p>,
  sky: SkyPage,
  'trips/new': NewTripScreen,
  'trips/[tripId]/index': TripDetailScreen,
  'trips/[tripId]/edit': TripEditScreen,
  'trips/[tripId]/poi/[poiId]': PoiEditScreen,
  'trips/[tripId]/weather/[day_index]': DayWeatherScreen,
};
const open = async (...path: string[]) => {
  openApp(pages, path);
  if (path.at(-1) === '/trips/t') await screen.findByLabelText('여행 더보기');
};
beforeEach(() => {
  vi.clearAllMocks();
  server.user = 'owner';
  server.get.mockResolvedValue(trip);
});
afterEach(closeApp);

it('왼쪽 위 뒤로 단추와 휴대폰 뒤로 가기는 열린 지도부터 닫는다', async () => {
  for (const back of [() => tap('뒤로'), pressBack]) {
    await open('/trips', '/trips/t');
    await tap('지도 보기');
    await screen.findByTestId('map');
    await back();
    expect(screen.queryByTestId('map')).toBeNull();
    expect(history()).toEqual(['/trips', '/trips/t']);
    await tap('여행 더보기');
    await back();
    expect(screen.queryByTestId('trip-detail-tools')).toBeNull();
    await back();
    expect(history()).toEqual(['/trips']);
    closeApp();
  }
});

it('일정 목록에서 연 검색을 닫으면 지도 없이 일정으로 돌아간다', async () => {
  await open('/trips', '/trips/t');
  await tap('장소 추가');
  await screen.findByText('검색 예시');
  await pressBack();
  expect(screen.queryByTestId('map')).toBeNull();
  expect(shown('경포대')).toBe(true);
});

it('날짜 줄의 파일 단추로 갔다가 뒤로 가면 보던 일정으로 돌아간다', async () => {
  await open('/trips', '/trips/t');
  await tap('1일차 파일 보기');
  expect(shown('여행 파일')).toBe(true);
  await pressBack();
  expect(shown('여행 파일')).toBe(false);
  expect(shown('1일차 파일 보기')).toBe(true);
  expect(history()).toEqual(['/trips', '/trips/t']);
  await pressBack();
  expect(history()).toEqual(['/trips']);
});

it('장소 편집을 다녀오면 상세와 지도 위치가 그대로 보인다', async () => {
  await open('/trips', '/trips/t');
  await tap('지도 보기');
  await screen.findByTestId('map');
  await dragMap([128.7, 37.5], 13);
  await pressMarker('경포대');
  await tap('장소 편집');
  expect(history()).toEqual(['/trips', '/trips/t', '/trips/t/poi/a']);
  await screen.findByText('장소 이름');
  await pressBack();
  expect(shown('장소 편집')).toBe(true);
  expect(mapView()).toEqual({ center: [128.7, 37.5], zoom: 13 });
  await pressBack();
  expect(shown('장소 편집')).toBe(false);
  expect(screen.getByTestId('map')).toBeTruthy();
});

it('불러오는 중과 오류 화면에도 뒤로 단추가 있다', async () => {
  server.get.mockReturnValueOnce(new Promise(() => undefined));
  openApp(pages, ['/trips', '/trips/t']);
  await tap('뒤로');
  expect(history()).toEqual(['/trips']);
  closeApp();
  server.get.mockRejectedValue(new Error('권한 없음'));
  openApp(pages, ['/trips/t']);
  await screen.findByText('다시 시도');
  await tap('뒤로');
  expect(history()).toEqual(['/trips']);
  closeApp();
  // 되살린 화면이면 휴대폰의 뒤로 가기와 같이 홈이다.
  renderHook(() => useSeenPath('/trips/t', true)).unmount();
  openApp({ ...pages, index: () => null }, [resumePath('pinvi:///') as string]);
  await screen.findByText('다시 시도');
  await tap('뒤로');
  expect(history()).toEqual(['/']);
});

it('여행 지도 검색 결과에서 뒤로 가면 검색과 전 위치로 차례로 돌아간다', async () => {
  await open('/trips', '/trips/t');
  await tap('지도 보기');
  await screen.findByTestId('map');
  await dragMap([128.7, 37.5], 13);
  await tap('장소·주소 검색');
  await type('장소·주소 검색', '바닷가');
  await tap(/바닷가 길/);
  expect(mapView()).toEqual({ center: [129.4, 36.5], zoom: 15 });
  expect(screen.getByLabelText('표시 바닷가 길')).toBeTruthy();
  await pressBack();
  // 주소 표시가 지도보다 먼저 없어지고 검색 결과가 다시 보인다.
  expect(screen.queryByLabelText('표시 바닷가 길')).toBeNull();
  expect(mapView()).toEqual({ center: [128.7, 37.5], zoom: 13 });
  expect((await screen.findAllByText(/바닷가 길/)).length).toBeGreaterThan(0);
  expect((screen.getAllByLabelText('장소·주소 검색').at(-1) as HTMLInputElement).value).toBe(
    '바닷가',
  );
  await pressBack();
  expect(shown(/바닷가 길/)).toBe(false);
  expect(screen.getByTestId('map')).toBeTruthy();
});

it('전체 보기를 누르기 전 위치로 뒤로 가기와 단추로 돌아간다', async () => {
  await open('/trips', '/trips/t');
  await tap('지도 보기');
  await screen.findByTestId('map');
  for (const back of [pressBack, () => tap('이전 위치로')]) {
    await dragMap([128.7, 37.5], 13);
    expect(shown('이전 위치로')).toBe(false);
    await settleMap();
    await tap('전체 보기');
    expect(mapView().center).not.toEqual([128.7, 37.5]);
    expect(shown('이전 위치로')).toBe(true);
    await back();
    expect(mapView()).toEqual({ center: [128.7, 37.5], zoom: 13 });
    expect(shown('이전 위치로')).toBe(false);
  }
});

it('파일을 올리는 중에는 떠나기 전에 묻고, 다른 탭으로 가도 올리기를 잇는다', async () => {
  let signal!: AbortSignal;
  server.upload.mockImplementation(
    (_actions: unknown, given: AbortSignal) =>
      new Promise(() => {
        signal = given;
      }),
  );
  await open('/trips', '/trips/t');
  await tap('파일');
  await tap(/^여행 파일/);
  await tap('파일 추가');
  await tap('일정');
  expect(signal.aborted).toBe(false);
  await pressBack();
  expect(shown('파일 올리기를 중단할까요?')).toBe(true);
  await tap('계속 올리기');
  expect(history()).toEqual(['/trips', '/trips/t']);
  expect(signal.aborted).toBe(false);
  await pressBack();
  await tap('중단');
  expect(history()).toEqual(['/trips']);
  expect(signal.aborted).toBe(true);
});

it('적던 댓글은 다른 탭에 다녀와도 남고, 떠날 때 묻는다', async () => {
  await open('/trips', '/trips/t');
  await tap('댓글');
  await type('댓글', '몇 시에 만나요?');
  await tap('일정');
  await tap('댓글');
  await pressBack();
  await expectAsks('댓글', '몇 시에 만나요?');
  expect(history()).toEqual(['/trips']);
});

it('적던 초대 이메일은 떠날 때 묻고, 보낸 뒤에는 묻지 않는다', async () => {
  server.invite.mockResolvedValue({});
  await open('/trips', '/trips/t');
  await tap('동행');
  await type('이메일', 'new@example.org');
  await tap('일정');
  await pressBack();
  expect(shown(DISCARD)).toBe(true);
  await tap('계속 쓰기');
  await tap('동행');
  await tap('초대 이메일 보내기');
  await waitFor(() => expect(server.invite).toHaveBeenCalledOnce());
  await pressBack();
  expect(shown(DISCARD)).toBe(false);
  expect(history()).toEqual(['/trips']);
});

it('여행 편집에서 고친 내용은 묻고 버리며, 고치지 않았으면 바로 돌아간다', async () => {
  await open('/trips', '/trips/t/edit');
  await screen.findByLabelText('제목');
  await type('제목', '속초 여행');
  await pressBack();
  await expectAsks('제목', '속초 여행');
  expect(history()).toEqual(['/trips']);
  closeApp();
  await open('/trips', '/trips/t/edit');
  await type('제목', '속초 여행');
  await type('제목', '강릉 여행');
  await pressBack();
  expect(shown(DISCARD)).toBe(false);
  expect(history()).toEqual(['/trips']);
});

it('저장하는 동안에는 나가지 않고, 저장이 끝나면 한 화면만 돌아간다', async () => {
  let finish!: (value: unknown) => void;
  server.updateTrip.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await open('/', '/trips', '/trips/t/edit');
  await type('제목', '속초 여행');
  await tap('저장');
  await waitFor(() => expect(server.updateTrip).toHaveBeenCalledOnce());
  await pressBack();
  expect(shown(DISCARD)).toBe(false);
  expect(history()).toEqual(['/', '/trips', '/trips/t/edit']);
  await act(async () => finish({}));
  expect(history()).toEqual(['/', '/trips']);
});

it('편집 주소로 바로 열었으면 저장 뒤 여행 상세를 보여 준다', async () => {
  server.updateTrip.mockResolvedValue({});
  await open('/trips/t/edit');
  await type('제목', '속초 여행');
  await tap('저장');
  await waitFor(() => expect(history()).toEqual(['/trips/t']));
  closeApp();
  server.updatePoi.mockResolvedValue({});
  await open('/trips/t/poi/a');
  await tap('저장');
  await waitFor(() => expect(history()).toEqual(['/trips/t']));
});

it('장소 편집에서 고친 내용은 묻고 버린다', async () => {
  await open('/trips', '/trips/t', '/trips/t/poi/a');
  await screen.findByText('장소 이름');
  await type('메모', '해 뜰 때');
  await pressBack();
  await expectAsks('메모', '해 뜰 때');
  expect(history()).toEqual(['/trips', '/trips/t']);
});

it('새 여행의 입력은 묻고 버리며, 만드는 동안에는 나가지 않는다', async () => {
  await open('/trips', '/trips/new');
  await type('여행 제목 · 필수', '속초 여행');
  await pressBack();
  await expectAsks('여행 제목 · 필수', '속초 여행');
  expect(history()).toEqual(['/trips']);
  closeApp();
  let finish!: (value: unknown) => void;
  server.createTrip.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await open('/trips', '/trips/new');
  await type('여행 제목 · 필수', '속초 여행');
  await tap('여행 만들기');
  await pressBack();
  expect(history()).toEqual(['/trips', '/trips/new']);
  await act(async () => finish({ trip_id: 't' }));
  expect(history()).toEqual(['/trips', '/trips/t']);
});

it('여행을 지우면 지운 여행의 화면이 기록에 남지 않는다', async () => {
  server.deleteTrip.mockResolvedValue({});
  await open('/', '/trips', '/trips/t', '/trips/t/edit');
  await screen.findByText('여행 삭제');
  await tap('여행 삭제');
  await tap('삭제');
  await waitFor(() => expect(history()).toEqual(['/', '/trips']));
});

it('동행에서 나가면 앞에 있던 여행 목록으로 돌아간다', async () => {
  server.user = 'friend';
  server.leave.mockResolvedValue({});
  await open('/', '/trips', '/trips/t');
  await tap('동행');
  await tap('동행 나가기');
  await tap('나가기 확인');
  await waitFor(() => expect(history()).toEqual(['/', '/trips']));
});

it('날씨에서 여행 일정 보기를 누르면 앞에 있던 여행으로 돌아간다', async () => {
  const id = '/trips/b3ba3fc7-8367-4d7b-9b95-38eb6b47c328';
  const weather = id + '/weather/1?date=2026-10-01';
  openApp(pages, ['/trips', id, weather]);
  await tap('여행 일정 보기');
  expect(history()).toEqual(['/trips', id]);
  closeApp();
  openApp(pages, [weather]);
  await tap('여행 일정 보기');
  expect(history()).toEqual([id]);
});

it('장소 상세에서 연 해·달 화면은 뒤로 가기와 X 한 번에 보던 상세로 돌아간다', async () => {
  for (const back of [pressBack, () => tap('해·달 방향 닫기')]) {
    await open('/trips', '/trips/t');
    await tap('지도 보기');
    await screen.findByTestId('map');
    await dragMap([128.7, 37.5], 13);
    await pressMarker('경포대');
    await tap(/해와 달 방향 보기/);
    expect(history()).toHaveLength(3);
    expect(shown('해 방향')).toBe(true);
    await tap('달');
    await tap('다음 날');
    await back();
    expect(history()).toEqual(['/trips', '/trips/t']);
    expect(shown('장소 편집')).toBe(true);
    expect(mapView()).toMatchObject({ center: [128.7, 37.5], zoom: 13 });
    closeApp();
  }
});

it('일정의 장소마다 그 장소의 일출·일몰이 있고, 정보에서 연 해·달 화면은 그 상세로 돌아간다', async () => {
  const sun = skyDay('sun', '2027-01-16', 37.8, 128.9);
  server.get.mockResolvedValue({
    ...trip,
    days: [{ ...trip.days[0], effective_date: '2027-01-16' }],
  });
  await open('/trips', '/trips/t');
  const times = ['일출 ' + skyClockAt(sun.rise!.at), '일몰 ' + skyClockAt(sun.set!.at)];
  const row = await screen.findByTestId('trip-poi-row-a');
  expect(row.textContent).toContain(times.join(' · '));
  // 날짜 쪽에는 두지 않는다.
  await tap('1일차 더보기');
  expect(shown(/해와 달 방향 보기/)).toBe(false);
  await tap('경포대 장소 정보');
  await tap([...times, '해와 달 방향 보기'].join(', '));
  // 이름과 좌표가 같은 장소이고, 줄에서 본 시각과 같은 시각이 보인다.
  await waitFor(() => expect(mapView().center).toEqual([128.9, 37.8]));
  for (const time of times) expect(shown(time)).toBe(true);
  expect(shown('1일차')).toBe(true);
  await pressBack();
  expect(history()).toEqual(['/trips', '/trips/t']);
  expect(shown('장소 편집')).toBe(true);
});
