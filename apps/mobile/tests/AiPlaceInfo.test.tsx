import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AiPlaceInfo } from '../components/AiPlaceInfo';
import { aiSchema, koreaDay } from '../lib/aiPlace';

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
it('hides pending information and polls only GET until published', async () => {
  vi.useFakeTimers();
  request
    .mockResolvedValueOnce({ status: 'pending', data: null })
    .mockResolvedValueOnce(ready(base));
  render(<AiPlaceInfo {...props} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByText('AI 추가 정보')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText('AI 추가 정보')).toBeTruthy();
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
  fireEvent.click(await screen.findByText('장소 정보 업데이트'));
  await screen.findByText(/업데이트하지 못했습니다/);
  expect(screen.getByText('주차 유료')).toBeTruthy();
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
  render(<AiPlaceInfo {...props} hasHours />);
  expect(await screen.findByText(/2099-01-02: 휴무/)).toBeTruthy();
  expect(screen.queryByText(/기본시간/)).toBeNull();
});

it('신뢰도 1점인 AI 결과도 표시한다', async () => {
  request.mockResolvedValueOnce(ready({ ...base, confidence: 1 }));
  render(<AiPlaceInfo {...props} />);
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
  const toggle = await screen.findByLabelText('출처 보기');
  expect(screen.queryByText(/공식 안내문/)).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByText(/공식 안내문/)).toBeTruthy();
  fireEvent.click(toggle);
  expect(screen.queryByText(/공식 안내문/)).toBeNull();
});
