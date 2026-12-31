import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Alert } from 'react-native';
import { ApiError, queryKeys } from '@pinvi/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** 여행 정보와 장소 편집은 고치기 시작할 때의 값과 version을 함께 붙잡아 저장한다. */

const back = vi.hoisted(() => vi.fn());
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,

  useLocalSearchParams: () => ({ tripId: 'trip-1', poiId: 'poi-1' }),
  useRouter: () => ({ push: vi.fn(), back, canGoBack: () => true, replace: vi.fn() }),
}));

const auth = vi.hoisted(() => ({ userId: 'owner' }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: auth.userId } }) }));
const server = vi.hoisted(() => ({
  trip: {} as Record<string, unknown>,
  poi: {} as Record<string, unknown>,
  updateTrip: vi.fn(),
  updatePoi: vi.fn(),
}));
vi.mock('../lib/api', () => ({
  api: {
    trips: {
      get: async () => ({
        trip: { ...server.trip, owner_user_id: 'owner' },
        companions: [
          { user_id: 'viewer', role: 'viewer', joined_at: '2026-11-20' },
          { user_id: 'editor', role: 'editor', joined_at: '2026-11-20' },
          { user_id: 'pending', role: 'editor', joined_at: null },
        ],
        days: [{ day_index: 1, title: null, date: null, version: 1, pois: [{ ...server.poi }] }],
      }),
      update: server.updateTrip,
    },
    pois: { update: server.updatePoi },
  },
}));

const { default: TripEditScreen } = await import('../app/(app)/trips/[tripId]/edit');
const { default: PoiEditScreen } = await import('../app/(app)/trips/[tripId]/poi/[poiId]');

const conflict = () => new ApiError('VERSION_CONFLICT', '동행이 먼저 저장했습니다.', 409);
const alert = vi.spyOn(Alert, 'alert');

function open(Screen: () => React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Screen />
    </QueryClientProvider>,
  );
  /** 서버의 값이 바뀌고 화면이 새로 받는다. */
  return (change: () => void) =>
    act(async () => {
      change();
      await client.invalidateQueries({ queryKey: queryKeys.trips.detail('trip-1') });
      // 새 값이 화면에 닿는 것은 다음 차례다.
      await new Promise((done) => setTimeout(done, 0));
    });
}

const type = (from: string, to: string) =>
  fireEvent.change(screen.getByDisplayValue(from), { target: { value: to } });
const save = () => fireEvent.click(screen.getByRole('button', { name: '저장' }));
/** 뜬 대화 상자에서 최신 내용을 불러온다. */
const reload = () =>
  act(async () =>
    alert.mock.calls
      .at(-1)?.[2]
      ?.find((b) => b.style !== 'cancel')
      ?.onPress?.(),
  );

beforeEach(() => {
  auth.userId = 'owner';
  back.mockReset();
  alert.mockReset();
  server.updateTrip.mockReset().mockResolvedValue({});
  server.updatePoi.mockReset().mockResolvedValue({});
  server.trip = {
    title: '강릉',
    region_hint: null,
    start_date: null,
    end_date: null,
    visibility: 'private',
    status: 'draft',
    version: 3,
  };
  server.poi = {
    poi_id: 'poi-1',
    title: '경포대',
    user_note: '메모',
    budget_amount: null,
    currency: 'KRW',
    marker_color: null,
    version: 5,
  };
});

describe('여행 정보', () => {
  it('고치는 사이 동행이 여행 정보를 바꾸면 처음 version으로 저장해 서버가 막는다', async () => {
    const refresh = open(TripEditScreen);
    await screen.findByDisplayValue('강릉');
    type('강릉', '강릉 봄 여행');
    await refresh(() => Object.assign(server.trip, { title: '속초', version: 4 }));
    server.updateTrip.mockRejectedValueOnce(conflict());
    save();
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(server.updateTrip.mock.calls[0]?.[1]).toBe(3);
    // 불러오기 전에는 입력한 내용이 남는다.
    expect(screen.getByDisplayValue('강릉 봄 여행')).toBeTruthy();
    await reload();
    type('속초', '속초 봄 여행');
    save();
    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(server.updateTrip.mock.calls[1]).toMatchObject(['trip-1', 4, { title: '속초 봄 여행' }]);
  });

  it('일자를 더해 version만 오른 때에는 새 version으로 저장한다', async () => {
    const refresh = open(TripEditScreen);
    await screen.findByDisplayValue('강릉');
    type('강릉', '강릉 봄 여행');
    await refresh(() => Object.assign(server.trip, { version: 4 }));
    save();
    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(server.updateTrip.mock.calls[0]?.[1]).toBe(4);
  });
});

describe('장소 편집', () => {
  it('고치는 사이 동행이 장소를 바꾸면 처음 값과 version으로 저장해 서버가 막는다', async () => {
    const refresh = open(PoiEditScreen);
    await screen.findByDisplayValue('메모');
    type('메모', '아침에 가기');
    await refresh(() => Object.assign(server.poi, { budget_amount: '30000', version: 6 }));
    server.updatePoi.mockRejectedValueOnce(conflict());
    save();
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(server.updatePoi.mock.calls[0]).toMatchObject([
      'trip-1',
      'poi-1',
      5,
      { user_note: '아침에 가기', budget_amount: null },
    ]);
    await reload();
    expect(screen.getByDisplayValue('30000')).toBeTruthy();
    type('메모', '저녁에 가기');
    save();
    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(server.updatePoi.mock.calls[1]).toMatchObject([
      'trip-1',
      'poi-1',
      6,
      { user_note: '저녁에 가기', budget_amount: 30000 },
    ]);
  });

  it('순서만 옮겨 version이 오른 때에는 새 version으로 저장한다', async () => {
    const refresh = open(PoiEditScreen);
    await screen.findByDisplayValue('메모');
    type('메모', '아침에 가기');
    await refresh(() => Object.assign(server.poi, { version: 6 }));
    save();
    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(server.updatePoi.mock.calls[0]?.[2]).toBe(6);
  });

  it('고치기 전에 들어온 수정은 새 값으로 보이고 새 version으로 저장한다', async () => {
    const refresh = open(PoiEditScreen);
    await screen.findByDisplayValue('메모');
    await refresh(() => Object.assign(server.poi, { user_note: '동행 메모', version: 6 }));
    type('동행 메모', '함께 고침');
    save();
    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(server.updatePoi.mock.calls[0]?.[2]).toBe(6);
  });
});

it.each(['viewer', 'pending'])(
  '%s 계정은 편집 주소로 직접 들어와도 여행을 편집할 수 없다',
  async (id) => {
    auth.userId = id;
    open(TripEditScreen);
    await screen.findByText('여행을 편집할 권한이 없습니다.');
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
  },
);

it('보기 동행은 장소 편집 주소로 직접 들어와도 수정할 수 없다', async () => {
  auth.userId = 'viewer';
  open(PoiEditScreen);
  await screen.findByText('장소를 편집할 권한이 없습니다.');
  expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
});

it('편집 동행은 편집만 허용하고 여행 삭제를 숨긴다', async () => {
  auth.userId = 'editor';
  open(TripEditScreen);
  await screen.findByDisplayValue('강릉');
  expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: '여행 삭제' })).toBeNull();
});
