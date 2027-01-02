import { ApiError } from '@pinvi/api-client';
import { MobilitySearch, MobilityPanel } from '../components/map/MobilitySearch';
import { Profiler } from 'react';
import { fireEvent, act, renderHook, waitFor, render, screen } from '@testing-library/react';
import { afterEach, it, expect, vi } from 'vitest';
import { PlaceSources } from '../components/map/PlaceSources';
import { useSearch, inBounds, parkingFacts, resultRows, type Place } from '../lib/mobility';
import type { Parking, MobilityPage } from '@pinvi/schemas';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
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

it('일치한 주차장만 수집 시각과 남은 자리를 표시하고, 0을 만차로 적지 않는다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T16:41:50Z'));
  const subscribedAtCommit = vi.fn();
  const subscriptions = vi.spyOn(document, 'addEventListener');
  request.mockResolvedValueOnce({ dataset: 'parking-live', items: [lot], has_more: false });
  render(
    <Profiler
      id="parking"
      onRender={() => {
        // The first commit showing a count must already handle a resume event.
        if (screen.queryByText(/남은 자리/)) {
          subscribedAtCommit(
            subscriptions.mock.calls.some(([event]) => event === 'visibilitychange'),
          );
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
  expect(await screen.findByText('남은 자리를 알 수 없어요 · 00:12 수집')).toBeTruthy();
  expect(subscribedAtCommit).toHaveBeenNthCalledWith(1, true);
  expect(screen.getByText('총 200면 · 요금 1,000원 · 30분 무료')).toBeTruthy();
  vi.setSystemTime(new Date('2026-01-01T16:42:01Z'));
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(screen.queryByText(/남은 자리/)).toBeNull();
  expect(
    parkingFacts({ ...lot, available_spaces: null, availability_collected_at: null }).join(),
  ).not.toContain('남은 자리');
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

it('유람선·도선은 오가는 곳과 거리를 적고 좌표 없이 보인다', () => {
  const page = {
    dataset: 'small-ferry',
    collected_at: '2026-01-02T01:11:00Z',
    items: [
      {
        provider_id: '9',
        name: '솔빛나루 도선',
        departure_name: '솔빛나루',
        arrival_name: '건너마을',
        departure_address: '강원 속초시',
        distance_km: 0.4,
        reference_date: null,
      },
    ],
  } as MobilityPage;
  expect(resultRows(page)[0]).toMatchObject({
    name: '솔빛나루 도선',
    category: '유람선·도선',
    address: '강원 속초시',
    coord: null,
    facts: ['솔빛나루 → 건너마을 · 0.4km'],
  });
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
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
});

it('다음 조회 전에도 각 주차장의 수집 90분 시점에 남은 자리를 숨긴다', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T16:41:50Z'));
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
  expect(facts()).toContain('남은 자리 2면');
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(result.current.page?.items[0]).toMatchObject({ available_spaces: null });
  expect(facts()).toContain('남은 자리를 알 수 없어요');
  await act(async () => vi.advanceTimersByTimeAsync(5000));
  expect(facts()).not.toContain('남은 자리');
  expect(request).toHaveBeenCalledTimes(2);
  unmount();
});

it.each([null, 'invalid', '2026-01-01T15:12:00Z'])(
  '오래되거나 시각이 없는 여유는 표시하지 않는다 (%s)',
  (at) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T16:42:10Z'));
    expect(
      parkingFacts({ ...lot, availability_collected_at: at, available_spaces: 2 }).join(),
    ).not.toContain('남은 자리');
  },
);

it('상세는 최신 목록에서 찾고 주차 여유 만료와 페이지 전환을 반영한다', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-01T16:41:50Z'));
  const page = {
    dataset: 'parking',
    items: [lot],
    collected_at: '2026-01-01T15:12:00Z',
    has_more: true,
  };
  request.mockReset().mockResolvedValue(page);
  const { result, unmount } = renderHook(() => useSearch());
  await waitFor(() => expect(result.current.results).toHaveLength(1));
  act(() => result.current.selectResult('parking:1'));
  expect(result.current.selected?.facts.join()).toContain('남은 자리를 알 수 없어요');
  expect(result.current.selected?.coord).toBeNull();
  vi.setSystemTime(new Date('2026-01-01T16:42:01Z'));
  act(() => {
    window.dispatchEvent(new Event('pageshow'));
  });
  expect(result.current.selected?.facts.join()).not.toContain('남은 자리');
  act(() => result.current.move(20));
  expect(result.current.selected).toBeUndefined();
  unmount();
});

it('한 시트에서 충전소 상세와 결과를 오가며 입력·초점·쪽을 유지한다', async () => {
  const close = vi.fn();
  const collected_at = '2026-01-01T15:12:00Z';
  const ev = {
    ...lot,
    name: '솔빛 충전소',
    latitude: 37.5,
    longitude: 127,
    available: 0,
    total: 1,
    max_kw: 50,
    operator: '충전망',
    hours: '24시간',
    chargers: [{ id: '01', status: '3', kw: 50, updated: '20260102101112' }],
  };
  const first = { dataset: 'ev', collected_at, items: [ev], has_more: true };
  request
    .mockReset()
    .mockResolvedValueOnce({ dataset: 'parking', collected_at, items: [lot] })
    .mockResolvedValueOnce(first)
    .mockResolvedValueOnce({ ...first, has_more: false });
  render(<MobilitySearch onClose={close} />);
  fireEvent.click(await screen.findByRole('button', { name: /서울/ }));
  expect(screen.queryByText('길찾기')).toBeNull();
  fireEvent.click(screen.getByText('목록으로'));
  fireEvent.click(screen.getByRole('button', { name: '전기차 충전소' }));
  fireEvent.click(await screen.findByText('다음'));
  await screen.findByText(/2쪽/);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '다음 검색' } });
  const dialog = screen.getByRole('dialog');
  fireEvent.click(screen.getByText('솔빛 충전소'));
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '목록으로' }));
  expect(screen.getByText(/01번.*충전 중/)).toBeTruthy();
  expect(screen.getByText(/충전망.*24시간/)).toBeTruthy();
  fireEvent.click(screen.getByText('길찾기'));
  expect(screen.getByRole('link', { name: '카카오맵' }).getAttribute('href')).toContain('37.5,127');
  fireEvent.click(screen.getByText('목록으로'));
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /솔빛 충전소/ }));
  expect(screen.getByDisplayValue('다음 검색')).toBeTruthy();
  expect(screen.getByText(/2쪽/)).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(3);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(close).toHaveBeenCalledOnce();
});

it('졸음쉼터의 지도 이동과 닫기를 주유소 상세와 같은 영역에 제공한다', () => {
  const close = vi.fn();
  render(
    <MobilityPanel
      item={{
        id: 'shelters:1',
        name: '솔빛',
        category: '졸음쉼터',
        address: null,
        coord: { lat: 37, lon: 127 },
        facts: ['서울 방향', '주차 0면 · 화장실 없음'],
        collected: '2026-01-02 00:12 KST',
      }}
      onClose={close}
    />,
  );
  expect(screen.getByText('주차 0면 · 화장실 없음')).toBeTruthy();
  expect(screen.getByText('길찾기')).toBeTruthy();
  expect(screen.queryByText('주소 공유')).toBeNull();
  // 닫기는 그림만 보이고 이름은 "닫기"다.
  expect(screen.getByRole('button', { name: '닫기' })).toHaveClass('size-12!');
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(close).toHaveBeenCalledOnce();
});

it('주차 여유 목록에서 총량보다 남은 자리와 시각을 먼저 보이고 만료 시 숨긴다', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T16:41:50Z'));
  const collected_at = '2026-01-01T15:12:00Z';
  request
    .mockReset()
    .mockResolvedValueOnce({ dataset: 'parking', items: [], collected_at })
    .mockResolvedValueOnce({
      dataset: 'parking-live',
      items: [lot, { ...lot, provider_id: '2', available_spaces: 42 }],
      collected_at,
    });
  const { unmount } = render(<MobilitySearch onClose={vi.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByText('주차 여유'));
  });
  expect(screen.getByText('남은 자리를 알 수 없어요 · 00:12 수집')).toBeTruthy();
  expect(screen.getByText('남은 자리 42면 · 00:12 수집')).toBeTruthy();
  await act(async () => vi.advanceTimersByTimeAsync(10000));
  expect(screen.queryByText(/남은 자리/)).toBeNull();
  unmount();
});

it('미게시 상태는 만차나 검색 결과 없음으로 표시하지 않고 일반 주차장으로 전환한다', async () => {
  vi.useFakeTimers();
  const data = { dataset: 'parking', items: [], collected_at: '2026-01-01T15:12:00Z' };
  request
    .mockReset()
    .mockResolvedValueOnce(data)
    .mockRejectedValueOnce(
      new ApiError('TRANSPORT_EXPORT_UNAVAILABLE', '미게시', 503, { reason: 'no_history' }),
    )
    .mockResolvedValueOnce(data);
  const { unmount } = render(<MobilitySearch onClose={vi.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByText('주차 여유'));
  });
  expect(screen.getByText(/실시간 주차 여유 정보가 아직/)).toBeTruthy();
  expect(screen.queryByText('검색 결과가 없습니다.')).toBeNull();
  await act(async () => vi.advanceTimersByTimeAsync(180000));
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => {
    fireEvent.click(screen.getByText('일반 주차장 검색'));
  });
  expect(request).toHaveBeenCalledTimes(3);
  expect(screen.queryByText(/실시간 주차 여유 정보가 아직/)).toBeNull();
  unmount();
});
