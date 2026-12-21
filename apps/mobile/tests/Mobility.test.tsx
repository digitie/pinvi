import { Profiler } from 'react';
import { act, fireEvent, renderHook, waitFor, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { AppState, BackHandler, Platform } from 'react-native';
import { PlaceSources } from '../components/PlaceSources';
import { SearchResults, ShelterDetail } from '../components/MobilitySearch';
import { useSearch, inBounds, parkingFacts, resultRows, type Place } from '../lib/mobility';
import type { Parking, MobilityPage } from '@pinvi/schemas';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
vi.mock('react-native', async (original) => {
  const rn = await original<typeof import('react-native')>();
  return {
    ...rn,
    Platform: {
      ...rn.Platform,
      get OS() {
        return rn.Platform.OS;
      },
    },
    BackHandler: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  };
});
vi.mock('expo-router', async () => ({ useFocusEffect: (await import('react')).useEffect }));
const request = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ apiClient: { request } }));
const lot: Parking = {
  name: '주차장',
  address: '서울',
  source: '15099883',
  provider_id: '1',
  capacity: 200,
  free_minutes: 30,
  available_spaces: 0,
  availability_collected_at: '2026-01-01T15:12:00Z',
  latitude: null,
  longitude: null,
};

it('일치한 주차장만 수집 시각과 만차를 표시하고, 미상과 0을 구분한다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T15:21:50Z'));
  const subscribedAtCommit = vi.fn();
  const subscriptions = vi.spyOn(AppState, 'addEventListener');
  request.mockResolvedValueOnce({ dataset: 'parking-live', items: [lot], has_more: false });
  render(
    <Profiler
      id="parking"
      onRender={() => {
        // The first commit showing a count must already handle a resume event.
        if (screen.queryByText(/만차/)) {
          subscribedAtCommit(subscriptions.mock.calls.some(([event]) => event === 'change'));
        }
      }}
    >
      <PlaceSources
        card={
          {
            kind: 'place',
            name: '주차장',
            address_line: '서울',
            parking_lot: { fee: '1,000원', classification: null, capacity: 200 },
          } as Place
        }
      />
    </Profiler>,
  );
  expect(await screen.findByText('만차 · 수집 2026-01-02 00:12 KST')).toBeTruthy();
  expect(subscribedAtCommit).toHaveBeenNthCalledWith(1, true);
  expect(screen.getByText('총 200면 · 요금 1,000원 · 30분 무료')).toBeTruthy();
  const resume = subscriptions.mock.calls.find(([event]) => event === 'change')![1];
  vi.setSystemTime(new Date('2026-01-01T15:22:01Z'));
  act(() => resume('active'));
  expect(screen.getByText(/여유 정보 없음/)).toBeTruthy();
  expect(screen.queryByText(/만차/)).toBeNull();
  expect(parkingFacts({ ...lot, available_spaces: null }).join()).toContain('여유 정보 없음');
});
it('졸음쉼터 시설의 0과 false를 보존하고 없는 출처를 그리지 않는다', () => {
  const { container, rerender } = render(<PlaceSources card={{ name: '장소' } as Place} />);
  expect(container.textContent).toBe('');
  rerender(
    <PlaceSources
      card={
        {
          name: '쉼터',
          facility_type: 'rest_area',
          shelter: { parking_spaces: 0, has_toilet: false },
        } as Place
      }
    />,
  );
  expect(screen.getByText('졸음쉼터')).toBeTruthy();
  expect(screen.getByText('주차 0면 · 화장실 없음')).toBeTruthy();
});
it('화면 밖·좌표 누락·중복 쉼터를 제외한다', () => {
  const row = { facility_type: 'rest_area', provider_id: '1', latitude: 37, longitude: 127 };
  const page = {
    dataset: 'shelters',
    items: [
      row,
      row,
      { ...row, provider_id: '2', latitude: null },
      { ...row, provider_id: '3', longitude: 129 },
    ],
  } as MobilityPage;
  expect(inBounds(page, '126,36,128,38')).toEqual([row]);
});
it('충전소와 충전기별 출력·상태·갱신 시각을 구분한다', () => {
  const page = {
    dataset: 'ev',
    items: [
      {
        provider_id: '7',
        total: 1,
        available: 0,
        max_kw: 100,
        chargers: [{ id: '01', kw: 100, status: '3', updated: '20260102101112' }],
      },
    ],
  } as MobilityPage;
  expect(resultRows(page)[0]?.facts).toEqual([
    '사용 가능 0 / 1기 · 최대 100 kW',
    '01번 · 100 kW · 상태 충전 중 · 갱신 2026-01-02 10:11:12',
  ]);
});

it.each(['next', 'poll'])('수집 시점 변경 시 첫 쪽으로 돌아가 알린다 (%s)', async (trigger) => {
  const first = { dataset: 'parking-live', items: [], collected_at: 'a', has_more: true };
  const refreshed = { ...first, collected_at: 'b' };
  request
    .mockReset()
    .mockResolvedValueOnce({ ...first, dataset: 'parking' })
    .mockResolvedValueOnce(first);
  if (trigger === 'poll') request.mockResolvedValueOnce(first);
  request.mockResolvedValue(refreshed);
  const { result, unmount } = renderHook(() => useSearch());
  try {
    await waitFor(() => expect(result.current.page?.dataset).toBe('parking'));
    act(() => result.current.change('parking-live'));
    await waitFor(() => expect(result.current.page).toBe(first));
    vi.useFakeTimers();
    await act(async () => result.current.move(20));
    if (trigger === 'poll') {
      expect(result.current.offset).toBe(20);
      expect(result.current.page).toBe(first);
      await act(async () => vi.advanceTimersByTimeAsync(60000));
    }
    expect(result.current.offset).toBe(0);
    expect(result.current.notice).toBeTruthy();
    expect(result.current.page).toBe(refreshed);
    expect(request.mock.calls.at(-1)?.[0]).toContain('offset=0');
    await act(async () => result.current.search());
    expect(result.current.notice).toBeFalsy();
  } finally {
    unmount();
    vi.useRealTimers();
  }
});

it('다음 조회 전에도 각 주차장의 수집 10분 시점에 여유를 숨긴다', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T15:21:50Z'));
  const items = [
    { ...lot, available_spaces: 2 },
    { ...lot, provider_id: '2', availability_collected_at: '2026-01-02T00:12:05+09:00' },
  ];
  request
    .mockReset()
    .mockResolvedValueOnce({ dataset: 'parking', items: [] })
    .mockResolvedValueOnce({ dataset: 'parking-live', items });
  const { result, unmount } = renderHook(() => useSearch());
  await act(async () => result.current.change('parking-live'));
  const facts = () =>
    resultRows(result.current.page!)
      .flatMap((row) => row.facts)
      .join();
  await act(async () => vi.advanceTimersByTimeAsync(9999));
  expect(facts()).toContain('여유 2면');
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(result.current.page?.items[0]).toMatchObject({ available_spaces: null });
  expect(facts()).toContain('만차');
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(facts()).not.toContain('만차');
  expect(request).toHaveBeenCalledTimes(2);
  unmount();
});

it.each([null, 'invalid', '2026-01-01T15:12:00Z'])(
  '오래되거나 시각이 없는 여유는 표시하지 않는다 (%s)',
  (at) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T15:22:10Z'));
    expect(
      parkingFacts({ ...lot, availability_collected_at: at, available_spaces: 2 }).join(),
    ).toContain('여유 정보 없음');
  },
);

it('주차·충전 검색에서 현재 고른 종류 하나만 선택 상태를 노출한다', () => {
  request.mockReset().mockReturnValue(new Promise(() => {}));
  render(<SearchResults onClose={vi.fn()} />);
  const selected = () =>
    screen
      .getAllByRole('button')
      .filter((button) => button.getAttribute('aria-pressed') === 'true');
  expect(selected().map((button) => button.textContent)).toEqual(['주차장']);
  fireEvent.click(screen.getByRole('button', { name: '전기차 충전소' }));
  expect(selected().map((button) => button.textContent)).toEqual(['전기차 충전소']);
});

it('같은 하단 카드에서 상세와 검색 조건을 오가며 뒤로 가기를 한 번씩 처리한다', async () => {
  const close = vi.fn();
  vi.spyOn(Platform, 'OS', 'get').mockReturnValue('android');
  const sub = vi.mocked(BackHandler.addEventListener);
  const event = { type: 'hardwareBackPress', timeStamp: 1 };
  const page = { collected_at: '2026-01-02T01:11:12Z', has_more: false };
  request
    .mockReset()
    .mockResolvedValueOnce({ ...page, dataset: 'parking', items: [lot] })
    .mockResolvedValueOnce({
      ...page,
      dataset: 'ev',
      items: [
        {
          name: '솔빛',
          provider_id: '1',
          latitude: 37,
          longitude: 127,
          available: 0,
          total: 1,
          hours: '24시간',
          chargers: [{ id: '01', kw: 100, status: '3' }],
        },
      ],
    });
  render(<SearchResults onClose={close} />);
  fireEvent.click(await screen.findByText('서울'));
  expect(screen.getByText(/여유 정보 없음/)).toBeTruthy();
  expect(screen.queryAllByRole('link')).toHaveLength(0);
  fireEvent.click(screen.getByText('목록으로'));
  fireEvent.click(screen.getByText('전기차 충전소'));
  await screen.findByText('솔빛');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '솔' } });
  fireEvent.click(screen.getByText('솔빛'));
  expect(screen.getByText(/01번 · 100 kW · 상태 충전 중/)).toBeTruthy();
  expect(screen.getByText('24시간')).toBeTruthy();
  expect(screen.getAllByRole('link')).toHaveLength(3);
  expect(screen.getAllByText('닫기')).toHaveLength(1);
  act(() => {
    expect(sub.mock.calls.at(-1)![1](event)).toBe(true);
  });
  expect(screen.getByDisplayValue('솔')).toBeTruthy();
  expect(close).not.toHaveBeenCalled();
  act(() => {
    sub.mock.calls.at(-1)![1](event);
  });
  expect(close).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledTimes(2);
});

it('쉼터 상세는 검색 복귀 없이 닫히고 시설과 시각을 보여준다', () => {
  const close = vi.fn();
  render(
    <ShelterDetail
      item={{
        id: 'shelters:1',
        category: '졸음쉼터',
        name: '숲길',
        address: '서울',
        coord: null,
        collected: '2026-01-02 10:11 KST',
        facts: ['주차 0면 · 화장실 없음'],
      }}
      onClose={close}
    />,
  );
  expect(screen.getByText(/화장실 없음/)).toBeTruthy();
  expect(screen.getByText(/10:11 KST/)).toBeTruthy();
  expect(screen.queryByText('목록으로')).toBeNull();
  fireEvent.click(screen.getByText('닫기'));
  expect(close).toHaveBeenCalledOnce();
});
