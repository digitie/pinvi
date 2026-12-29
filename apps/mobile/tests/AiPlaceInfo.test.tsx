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

const request = vi.hoisted(() => vi.fn());
const readManagedPhoto = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ readManagedPhoto, apiClient: { request } }));
afterEach(() => {
  request.mockReset();
  vi.useRealTimers();
});
const props = { canEdit: true, tripId: 't', poiId: 'p', date: '2099-04-01' };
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
  expect(screen.queryByText('AI로 장소 정보를 검색하고 있습니다.')).toBeNull();
  openInfo();
  expect(screen.getByText('AI로 장소 정보를 검색하고 있습니다.')).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText('AI 신뢰도 미평가')).toBeTruthy();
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
  fireEvent.click(screen.getByText('닫기'));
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
  expect(calls.mock.calls[1]?.[0]).toMatch(/ai-info\/refresh\?consent=true$/);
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
  expect(calls.mock.calls[1]?.[0]).toMatch(/ai-info\/refresh\?consent=true$/);
});
