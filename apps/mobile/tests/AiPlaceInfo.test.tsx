import { notifyPlaceAiChanged } from '@pinvi/hooks';
import { AppState } from 'react-native';
import { visitCoverage } from '@pinvi/domain';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAiPlaceInfo } from '../components/AiPlaceInfo';
import { GuideRows } from '../components/VisitGuide';
import { aiSchema, koreaDay } from '../lib/aiPlace';

function AiPlaceInfo(props: Parameters<typeof useAiPlaceInfo>[0]) {
  const info = useAiPlaceInfo(props);
  return (
    <>
      {info.action}
      <GuideRows rows={info.schedule} />
      {info.guide}
    </>
  );
}

function openInfo() {
  fireEvent.click(screen.getByRole('button', { name: 'AI 보강 정보' }));
}

function deferredResponse() {
  let resolve!: (response: object) => void;
  const promise = new Promise<object>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const request = vi.hoisted(() => vi.fn());
const readManagedPhoto = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ readManagedPhoto, apiClient: { request } }));
afterEach(() => {
  vi.restoreAllMocks();
  request.mockReset();
  vi.useRealTimers();
});
const props = {
  canEdit: true,
  tripId: 't',
  poiId: 'p',
  poiVersion: 7,
  onConflict: vi.fn(),
  date: '2099-04-01',
};
const base = { checked_at: '2026-12-26T15:00:00Z', category: 'cafe' };
const ready = (data: object) =>
  aiSchema.parse({ status: 'ready', data, refreshing: false, refreshable: ['menus'] });
it('조사 중에는 상태를 표시하고 GET만 반복한다', async () => {
  vi.useFakeTimers();
  request
    .mockResolvedValueOnce({ status: 'pending', data: null })
    .mockResolvedValueOnce(ready(base));
  render(<AiPlaceInfo {...props} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText('AI 보강 중')).toBeTruthy();
  expect(screen.getByRole('progressbar')).toBeTruthy();
  expect(screen.queryByText('AI로 장소 정보를 검색하고 있습니다.')).toBeNull();
  openInfo();
  expect(screen.getByText('AI로 장소 정보를 검색하고 있습니다.')).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText('AI 신뢰도 미평가')).toBeTruthy();
  expect(screen.queryByText('AI 보강 중')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(request.mock.calls.map(([path, init]) => [path, init.method])).toEqual(
    Array(2).fill(['/trips/t/pois/p/ai-info', 'GET']),
  );
});
it('keeps the published menu during manual refresh and separates reservations', async () => {
  request
    .mockResolvedValueOnce(
      ready({
        ...base,
        menus: [{ id: 'm', name: '차', featured: true, price_krw: 0 }],
        reservations: [
          { target: '좌석', status: 'unavailable' },
          { target: '케이크', status: 'required', url: 'javascript:alert(1)' },
        ],
      }),
    )
    .mockResolvedValueOnce({ status: 'pending', refreshing: true, data: null });
  render(<AiPlaceInfo {...props} />);
  openInfo();
  fireEvent.click(await screen.findByText('장소 정보 업데이트'));
  await screen.findByText('업데이트 중');
  expect(screen.getByText(/차 · 0원/)).toBeTruthy();
  expect(screen.getByText('좌석 · 예약 불가')).toBeTruthy();
  expect(screen.getByText('케이크 · 예약 필수')).toBeTruthy();
  expect(screen.queryByText(/예약처/)).toBeNull();
  expect(request).toHaveBeenLastCalledWith(
    '/trips/t/pois/p/ai-info/refresh',
    expect.objectContaining({ method: 'POST' }),
  );
});
it('includes the last day, keeps undated events separate and changes date locally', async () => {
  expect(koreaDay(Date.parse(base.checked_at))).toBe('2026-12-27');
  request.mockResolvedValueOnce(
    ready({
      ...base,
      category: 'gallery',
      notices: [{ text: '공사', end_date: props.date }],
      exhibitions: [
        {
          id: '1',
          title: '빛',
          description: '작품 소개',
          permanent: false,
          start_date: '2099-03-01',
          end_date: props.date,
        },
        { id: '2', title: '달', description: '', permanent: false },
      ],
    }),
  );
  const view = render(<AiPlaceInfo {...props} />);
  await screen.findByText('전시·행사 1건');
  expect(screen.getByText('공사')).toBeTruthy();
  fireEvent.click(screen.getByText('전시·행사 전체 보기'));
  expect(screen.getByText('일정 확인 필요')).toBeTruthy();
  fireEvent.click(screen.getByText(/빛 ›/));
  await screen.findByText('작품 소개');
  fireEvent.click(screen.getByText('목록으로'));
  view.rerender(<AiPlaceInfo {...props} date="2099-04-02" />);
  expect(screen.getByText('해당 날짜에 확인된 전시 없음')).toBeTruthy();
  expect(screen.queryByText('공사')).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it('allows a viewer to report only the field and published timestamp, without refreshing', async () => {
  request
    .mockResolvedValueOnce(
      ready({
        ...base,
        checked_fields: { visit: '2025-01-01T15:00:00Z' },
        visit: { parking: '유료' },
      }),
    )
    .mockResolvedValueOnce({ reported: true });
  render(<AiPlaceInfo {...props} canEdit={false} />);
  openInfo();
  fireEvent.click(await screen.findByLabelText('정보 오류 신고'));
  await screen.findByText(/2025-01-02 확인/);
  expect(screen.queryByText('장소 정보 업데이트')).toBeNull();
  fireEvent.click(screen.getByText('방문 정보 오류 신고'));
  await screen.findByText('방문 정보 신고 접수 완료');
  expect(request).toHaveBeenNthCalledWith(
    2,
    '/trips/t/pois/p/ai-info/report',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ field: 'visit', checked_at: base.checked_at }),
    }),
  );
  expect(request).toHaveBeenCalledTimes(2);
});
it('keeps readable content after a forbidden refresh', async () => {
  request
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '유료' } }))
    .mockRejectedValueOnce({ status: 403 });
  render(<AiPlaceInfo {...props} />);
  openInfo();
  fireEvent.click(await screen.findByText('장소 정보 업데이트'));
  await screen.findByText(/업데이트하지 못했습니다/);
  expect(screen.getByText('유료')).toBeTruthy();
  expect(screen.queryByText('장소 정보 업데이트')).toBeNull();
});
it('suppresses exhibitions on full closure and excludes one-sided dates from confirmed counts', async () => {
  request.mockResolvedValueOnce(
    ready({
      ...base,
      category: 'museum',
      notices: [{ closure_scope: 'full', text: '휴관', end_date: props.date }],
      exhibitions: [
        { id: 'a', title: '상설관', description: '', permanent: true },
        { id: 'b', title: '특별전', description: '', permanent: false, start_date: props.date },
      ],
    }),
  );
  const view = render(<AiPlaceInfo {...props} />);
  await screen.findByText('휴관');
  expect(screen.queryByText(/전시·행사/)).toBeNull();
  view.rerender(<AiPlaceInfo {...props} date="2099-04-02" />);
  expect(screen.getByText('전시·행사 1건')).toBeTruthy();
  fireEvent.click(screen.getByText('전시·행사 전체 보기'));
  expect(screen.getByText(/일정 확인 필요/)).toBeTruthy();
});
it('loads managed menu photos through the session for both sizes', async () => {
  const url = '/api/v1/photos/menu';
  readManagedPhoto.mockResolvedValue('data:image/png;base64,AA==');
  request.mockResolvedValueOnce(
    ready({
      ...base,
      photos: [{ id: 'a', kind: 'menu_board', alt: '메뉴판', url, source_id: 's' }],
    }),
  );
  render(<AiPlaceInfo {...props} />);
  fireEvent.click(await screen.findByLabelText('메뉴판 확대'));
  await screen.findByText('사진 닫기');
  expect(readManagedPhoto).toHaveBeenCalledWith(url, expect.any(AbortSignal));
  expect(readManagedPhoto).toHaveBeenCalledTimes(2);
});

it('지도 운영시간이 있어도 AI에서만 확인된 예외일은 유지한다', async () => {
  request.mockResolvedValueOnce(
    ready({ ...base, visit: { hours: '기본시간', hours_exceptions: ['2099-01-02: 휴무'] } }),
  );
  render(<AiPlaceInfo {...props} coverage={{ ...visitCoverage(null), hours: true }} />);
  expect(await screen.findByText(/2099-01-02: 휴무/)).toBeTruthy();
  expect(screen.queryByText(/기본시간/)).toBeNull();
});

it('원천이 늦게 도착하면 중복된 본문과 보강 항목·출처·신고를 함께 제거한다', async () => {
  request.mockResolvedValueOnce(
    ready({
      ...base,
      visit: {
        hours: '10:00~16:00',
        admission: '무료',
        parking: '지하',
        closed_days: '월요일',
        source_ids: ['s'],
      },
      reservations: [{ target: '좌석', status: 'required' }],
      homepage: { title: '홈', url: 'https://example.org/' },
      sources: [{ id: 's', title: '공식 안내문', url: 'https://example.org/' }],
    }),
  );
  const view = render(<AiPlaceInfo {...props} />);
  await screen.findByText('10:00~16:00');
  expect(screen.getByText('무료')).toBeTruthy();
  openInfo();
  expect(screen.getByLabelText('출처 보기')).toBeTruthy();
  view.rerender(
    <AiPlaceInfo
      {...props}
      coverage={{
        hours: true,
        admission: true,
        parking: true,
        parkingFees: [],
        closed_days: true,
        reservations: true,
        homepage: true,
      }}
    />,
  );
  expect(screen.queryByText(/10:00~16:00|무료|지하|월요일|좌석/)).toBeNull();
  expect(screen.getByText('표시 중인 보강 항목이 없습니다.')).toBeTruthy();
  expect(screen.queryByLabelText('출처 보기')).toBeNull();
  expect(screen.queryByLabelText('정보 오류 신고')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.queryByText(/AI 신뢰도/)).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it('신뢰도 1점인 AI 결과도 표시한다', async () => {
  request.mockResolvedValueOnce(ready({ ...base, confidence: 1 }));
  render(<AiPlaceInfo {...props} />);
  openInfo();
  expect(await screen.findByText(/AI 신뢰도 1\/5/)).toBeTruthy();
});

it('출처는 아이콘을 눌렀을 때 한 번만 보여준다', async () => {
  request.mockResolvedValueOnce(
    ready({
      ...base,
      visit: { parking: '무료', source_ids: ['s'] },
      family: [{ text: '의자', source_ids: ['s'] }],
      sources: [{ id: 's', title: '공식 안내문', url: 'https://example.org/' }],
    }),
  );
  render(<AiPlaceInfo {...props} />);
  await screen.findByText('무료');
  expect(screen.queryByText(/AI 신뢰도|AI 추가 정보|장소 정보 업데이트|유료 검색/)).toBeNull();
  expect(screen.queryByLabelText('출처 보기')).toBeNull();
  openInfo();
  expect(screen.getByText('보강 항목 · 주차, 아이 동반')).toBeTruthy();
  expect(screen.getByText('2026-12-27 확인')).toBeTruthy();
  const toggle = await screen.findByLabelText('출처 보기');
  expect(screen.queryByText(/공식 안내문/)).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByText(/공식 안내문/)).toBeTruthy();
  fireEvent.click(toggle);
  expect(screen.queryByText(/공식 안내문/)).toBeNull();
});

const pin = {
  status: 'empty',
  data: null,
  refreshing: false,
  can_start: true,
  needs_consent: true,
};
function mockInfo(...results: object[]) {
  for (const data of results) request.mockResolvedValueOnce(aiSchema.parse(data));

  return request;
}

it('개인 핀마다 동의 후에만 보강을 요청하고 처리 중에는 중복 요청을 막는다', async () => {
  const calls = mockInfo(pin, { ...pin, status: 'pending', notice: '처리 대기 중' });
  render(<AiPlaceInfo {...props} />);
  openInfo();
  fireEvent.click(await screen.findByText('장소 AI 보강'));
  expect(screen.getByText(/장소명과 주소.*좌표.*개인 메모/)).toBeTruthy();
  expect(screen.getByText(/유료 검색.*2,000회/)).toBeTruthy();
  fireEvent.click(screen.getByText('취소'));
  expect(calls).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('장소 AI 보강'));
  fireEvent.click(screen.getByText('동의하고 보강'));
  await screen.findByText('처리 대기 중');
  expect(screen.queryByText('장소 AI 보강')).toBeNull();
  expect(calls).toHaveBeenCalledTimes(2);
  expect(calls.mock.calls[1]?.[0]).toMatch(/ai-info\/refresh\?consent=true&poi_version=7$/);
  expect(calls.mock.calls[1]?.[1].method).toBe('POST');
});

it.each([
  [false, true],
  [true, false],
])('편집 권한(%s)과 서버 허용(%s)이 모두 있어야 시작한다', async (edit, can_start) => {
  mockInfo({ ...pin, can_start, notice: '핀을 추가한 사람이 동의해야 합니다.' });
  render(<AiPlaceInfo {...props} canEdit={edit} />);
  openInfo();
  await screen.findByText('핀을 추가한 사람이 동의해야 합니다.');
  expect(screen.queryByText('장소 AI 보강')).toBeNull();
});

it.each([true, false])('분류(적용 %s)를 숨기고 신뢰도와 출처를 유지한다', async (applied) => {
  const calls = mockInfo(
    { ...pin, status: 'failed', needs_consent: false },
    {
      status: 'ready',
      refreshing: false,
      data: {
        checked_at: '2026-12-29T00:00:00Z',
        category: 'general',
        confidence: 3,
        tips: [{ text: '북문으로 입장하세요.', source_ids: ['s'] }],
        classification: {
          code: '04010000',
          label: '온천',
          confidence: 4,
          reason: '온천 이용 안내 확인',
          source_ids: ['s'],
          applied,
        },
        sources: [{ id: 's', title: '시설 공지', url: 'https://example.org/' }],
      },
    },
  );
  render(<AiPlaceInfo {...props} />);
  await act(async () => {
    await calls.mock.results[0]?.value;
  });
  expect(screen.queryByText(/다시 시도|AI 정보를 확인하지 못했습니다/)).toBeNull();
  openInfo();
  fireEvent.click(await screen.findByText('다시 시도'));
  await screen.findByText('알아두면 좋은 점');
  expect(screen.getByText(/북문으로 입장하세요/)).toBeTruthy();
  expect(screen.getByText('AI 신뢰도 3/5')).toBeTruthy();
  expect(screen.queryByText(/AI 분류|온천|04010000|4\/5/)).toBeNull();
  fireEvent.click(screen.getByLabelText('출처 보기'));
  expect(screen.getAllByText(/시설 공지/)).toHaveLength(1);
  expect(screen.queryByText(/장소 분류/)).toBeNull();
  fireEvent.click(screen.getByLabelText('정보 오류 신고'));
  expect(screen.queryByText(/장소 분류/)).toBeNull();
  expect(screen.getByText('알아두면 좋은 점 오류 신고')).toBeTruthy();
  expect(calls.mock.calls[1]?.[0]).toMatch(/ai-info\/refresh$/);
  expect(calls.mock.calls[1]?.[1].method).toBe('POST');
});

it('기존 개인 핀 갱신도 작성자의 새 동의를 받은 뒤 전송한다', async () => {
  const current = {
    ...pin,
    status: 'ready',
    can_start: false,
    refreshable: ['tips', 'classification'],
    data: {
      category: 'general',
      checked_at: '2026-01-01T00:00:00Z',
      tips: [{ text: '입구는 동쪽' }],
    },
  };
  const calls = mockInfo(current, { ...current, refreshing: true });
  render(<AiPlaceInfo {...props} />);
  openInfo();
  fireEvent.click(await screen.findByText('장소 정보 업데이트'));
  expect(calls).toHaveBeenCalledTimes(1);
  expect(screen.getByText('갱신 대상 · 알아두면 좋은 점')).toBeTruthy();
  fireEvent.click(screen.getByText('동의하고 보강'));
  await screen.findByText('업데이트 중');
  expect(screen.getByText('입구는 동쪽')).toBeTruthy();
  expect(calls.mock.calls[1]?.[0]).toMatch(/ai-info\/refresh\?consent=true&poi_version=7$/);
});

it('같은 핀의 버전이 바뀌면 열린 동의와 이전 정보, 진행 중인 조회를 버린다', async () => {
  const late = deferredResponse();
  const old = ready({ ...base, visit: { parking: '편집 전 주차장' } });
  mockInfo({ ...old, needs_consent: true }).mockReturnValueOnce(late.promise);
  mockInfo(pin, { ...pin, status: 'pending' });
  const view = render(<AiPlaceInfo {...props} />);
  openInfo();
  fireEvent.click(await screen.findByText('장소 정보 업데이트'));
  expect(screen.getByText('동의하고 보강')).toBeTruthy();
  act(() => notifyPlaceAiChanged('t'));
  view.rerender(<AiPlaceInfo {...props} poiVersion={8} />);
  expect(screen.queryByText(/동의하고 보강|편집 전 주차장|닫기/)).toBeNull();
  expect(request.mock.calls[1]?.[1].signal.aborted).toBe(true);
  await act(async () => late.resolve(old));
  openInfo();
  expect(screen.queryByText(/동의하고 보강|편집 전 주차장/)).toBeNull();
  fireEvent.click(await screen.findByText('장소 AI 보강'));
  fireEvent.click(screen.getByText('동의하고 보강'));
  await screen.findByText('AI 보강 중');
  expect(request.mock.calls.map(([path]) => path)).toEqual([
    ...Array(3).fill('/trips/t/pois/p/ai-info'),
    '/trips/t/pois/p/ai-info/refresh?consent=true&poi_version=8',
  ]);
});

it('월 한도 소진 시 기존 정보와 재개 시각을 표시하고 예정 시각에 다시 조회한다', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T14:59:40Z'));
  const delayed = {
    ...pin,
    status: 'pending',
    refreshing: true,
    deferred_until: '2027-01-01T00:00:00+09:00',
  };
  mockInfo(
    ready({ ...base, visit: { parking: '기존 주차장' } }),
    delayed,
    { ...delayed, status: 'ready' },
    { ...delayed, deferred_until: '2026-12-31T15:00:00Z' },
    ready({ ...base, visit: { parking: '최신 주차장' } }),
  );
  render(<AiPlaceInfo {...props} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  openInfo();
  fireEvent.click(screen.getByText('장소 정보 업데이트'));
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(screen.getByText('AI 보강 대기')).toBeTruthy();
  expect(screen.getByText(/월 한도.*2027-01-01 00:00.*재개/)).toBeTruthy();
  expect(screen.getByText('기존 주차장')).toBeTruthy();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.queryByText('장소 AI 보강')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
  await act(async () => notifyPlaceAiChanged('t'));
  expect(screen.getByText('기존 주차장')).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(9999));
  expect(request).toHaveBeenCalledTimes(3);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(screen.getByText('AI 보강 중')).toBeTruthy();
  expect(screen.queryByText('AI 보강 대기')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText('최신 주차장')).toBeTruthy();
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual([
    'GET',
    'POST',
    'GET',
    'GET',
    'GET',
  ]);
});

it('긴 월 한도 대기 중 알림 조회 실패에도 폴링하지 않고 앱 복귀 시 즉시 읽는다', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
  const subscriptions = vi.spyOn(AppState, 'addEventListener');
  mockInfo({ ...pin, status: 'pending', deferred_until: '2027-01-01T00:00:00Z' })
    .mockRejectedValueOnce({ status: 503 })
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '복귀 후 주차장' } }));
  render(<AiPlaceInfo {...props} />);
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(screen.getByText('AI 보강 대기')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => notifyPlaceAiChanged('t'));
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(request).toHaveBeenCalledTimes(2);
  const change = subscriptions.mock.calls.find(([event]) => event === 'change')![1];
  act(() => change('background'));
  await act(async () => change('active'));
  expect(screen.getByText('복귀 후 주차장')).toBeTruthy();
  expect(screen.queryByText('AI 보강 대기')).toBeNull();
});

it('POST 중 받은 변경 알림은 전송이 끝나면 한 번만 조회하고 기존 정보를 교체한다', async () => {
  const post = deferredResponse();
  request
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '기존 주차장' } }))
    .mockReturnValueOnce(post.promise)
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '새 주차장' } }));
  render(<AiPlaceInfo {...props} />);
  await screen.findByText('기존 주차장');
  openInfo();
  fireEvent.click(screen.getByText('장소 정보 업데이트'));
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(screen.getByText('AI 보강 중')).toBeTruthy();
  act(() => {
    notifyPlaceAiChanged('t');
    notifyPlaceAiChanged('t');
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]?.[1].signal.aborted).toBe(false);
  expect(screen.getByText('기존 주차장')).toBeTruthy();
  await act(async () => post.resolve({ status: 'pending', data: null, refreshing: true }));
  expect(screen.getByText('새 주차장')).toBeTruthy();
  expect(screen.queryByText('기존 주차장')).toBeNull();
  expect(screen.queryByText('AI 보강 중')).toBeNull();
  expect(request.mock.calls.map(([, init]) => init.method)).toEqual(['GET', 'POST', 'GET']);
});

it('백그라운드에서는 조회를 멈추고 복귀하면 알림 없이도 최신 정보를 읽는다', async () => {
  vi.useFakeTimers();
  const subscriptions = vi.spyOn(AppState, 'addEventListener');
  request
    .mockResolvedValueOnce({ ...ready({ ...base, visit: { parking: '기존' } }), refreshing: true })
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '최신' } }));
  render(<AiPlaceInfo {...props} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText('기존')).toBeTruthy();
  expect(screen.getByText('AI 보강 중')).toBeTruthy();
  const change = subscriptions.mock.calls.find(([event]) => event === 'change')![1];
  act(() => change('background'));
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => change('active'));
  expect(screen.getByText('최신')).toBeTruthy();
  expect(screen.queryByText('AI 보강 중')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(request).toHaveBeenCalledTimes(2);
});

it('다른 여행과 이전 장소의 늦은 응답을 무시하고 상세를 닫으면 구독과 조회를 해제한다', async () => {
  const late = deferredResponse();
  request
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '옛 장소' } }))
    .mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce({ status: 'pending', data: null, refreshing: false })
    .mockReturnValueOnce(new Promise(() => {}));
  const view = render(<AiPlaceInfo {...props} />);
  await screen.findByText('옛 장소');
  act(() => notifyPlaceAiChanged('다른 여행'));
  expect(request).toHaveBeenCalledTimes(1);
  act(() => notifyPlaceAiChanged('t'));
  expect(request).toHaveBeenCalledTimes(2);
  view.rerender(<AiPlaceInfo {...props} poiId="다음" />);
  expect(screen.queryByText('옛 장소')).toBeNull();
  expect(request.mock.calls[1]?.[1].signal.aborted).toBe(true);
  await act(async () => late.resolve(ready({ ...base, visit: { parking: '늦은 응답' } })));
  expect(screen.getByText('AI 보강 중')).toBeTruthy();
  expect(screen.queryByText(/옛 장소|늦은 응답/)).toBeNull();
  act(() => notifyPlaceAiChanged('t'));
  view.unmount();
  expect(request.mock.calls[3]?.[1].signal.aborted).toBe(true);
  act(() => notifyPlaceAiChanged('t'));
  expect(request).toHaveBeenCalledTimes(4);
});

it('전송 중 여행이 바뀌면 POST와 예약된 재조회를 취소하고 새 여행만 구독한다', async () => {
  const post = deferredResponse();
  request
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '이전 여행' } }))
    .mockReturnValueOnce(post.promise)
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '새 여행' } }))
    .mockResolvedValueOnce(ready({ ...base, visit: { parking: '새 여행 갱신' } }));
  const view = render(<AiPlaceInfo {...props} />);
  await screen.findByText('이전 여행');
  openInfo();
  fireEvent.click(screen.getByText('장소 정보 업데이트'));
  act(() => notifyPlaceAiChanged('t'));
  view.rerender(<AiPlaceInfo {...props} tripId="next" />);
  expect(request.mock.calls[1]?.[1].signal.aborted).toBe(true);
  expect(screen.queryByText('AI 보강 중')).toBeNull();
  expect(screen.queryByRole('button', { name: '닫기' })).toBeNull();
  await act(async () => post.resolve({ status: 'pending', data: null, refreshing: true }));
  act(() => notifyPlaceAiChanged('t'));
  expect(screen.getByText('새 여행')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(3);
  await act(async () => notifyPlaceAiChanged('next'));
  expect(screen.getByText('새 여행 갱신')).toBeTruthy();
  expect(request.mock.calls[3]?.[0]).toBe('/trips/next/pois/p/ai-info');
});
