import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AiPlaceInfo } from '@/components/trips/AiPlaceInfo';

const props = { tripId: 'trip', poiId: 'poi', date: '2026-12-27' };
const cafe = {
  category: 'cafe',
  checked_at: '2026-12-26T16:00:00Z',
  menus: [{ id: 'm', name: '차', price_krw: 0, featured: true, source_ids: ['s'] }],
  sources: [{ id: 's', title: '매장', url: 'https://example.org/' }],
};
function response(data: unknown, extra = {}) {
  return Response.json({ data: { status: 'ready', data, refreshing: false, ...extra } });
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('unwraps reads and refreshes, polls only GET and preserves published content', async () => {
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response(null, { status: 'pending' }))
    .mockResolvedValueOnce(response(cafe, { refreshable: ['menus'] }))
    .mockResolvedValueOnce(response(null, { refreshing: true, status: 'pending' }))
    .mockResolvedValueOnce(response({ ...cafe, menus: [{ ...cafe.menus[0], name: '녹차' }] }));
  vi.stubGlobal('fetch', fetcher);
  render(<AiPlaceInfo {...props} />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByText('AI 추가 정보')).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(screen.getByText('0원')).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '출처 보기' }));
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://example.org/');
  fireEvent.click(screen.getByText('장소 정보 업데이트'));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getByText('업데이트 중')).toBeTruthy();
  expect(screen.getByText('차')).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(10000));
  expect(screen.getByText('녹차')).toBeTruthy();
  expect(
    fetcher.mock.calls.map(([url, init]) => init.method + ' ' + new URL(url).pathname),
  ).toEqual(
    ['GET', 'GET', 'POST', 'GET'].map(
      (method) => method + ' /trips/trip/pois/poi/ai-info' + (method === 'POST' ? '/refresh' : ''),
    ),
  );
});
it('includes the last day and recalculates notices and exhibitions without fetching', async () => {
  const fetcher = vi.fn().mockResolvedValue(
    response({
      ...cafe,
      category: 'gallery',
      notices: [{ text: '공사', end_date: props.date }],
      exhibitions: [
        {
          id: '1',
          title: '겨울',
          description: '설경',
          permanent: false,
          start_date: '2026-12-01',
          end_date: props.date,
        },
      ],
    }),
  );
  vi.stubGlobal('fetch', fetcher);
  const view = render(<AiPlaceInfo {...props} />);
  expect(await screen.findByText(/전시·행사 1건/)).toBeTruthy();
  expect(screen.getByText('공사')).toBeTruthy();
  view.rerender(<AiPlaceInfo {...props} date="2026-12-28" />);
  expect(screen.getByText(/확인된 전시 없음/)).toBeTruthy();
  expect(screen.queryByText('공사')).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('reads the direct router when the gateway is absent and hides refresh for viewers', async () => {
  const fetcher = vi
    .fn()

    .mockResolvedValueOnce(response(cafe, { refreshable: ['menus'] }));
  vi.stubGlobal('fetch', fetcher);
  render(<AiPlaceInfo {...props} canRefresh={false} />);
  expect(await screen.findByText('차')).toBeTruthy();
  expect(new URL(fetcher.mock.calls[0]?.[0]).pathname).toBe('/trips/trip/pois/poi/ai-info');
  expect(screen.queryByText('장소 정보 업데이트')).toBeNull();
});

it('uses field-specific dates in Korea and resolves managed media against the API origin', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      response({
        ...cafe,
        checked_fields: { menus: '2026-08-11T16:00:00Z', photos: '2026-10-01T09:00:00+09:00' },
        menus: [{ ...cafe.menus[0], photo_ids: ['p'] }],
        photos: [{ id: 'p', url: '/api/v1/media/p', alt: '다기', source_id: 's', kind: 'dish' }],
      }),
    ),
  );
  render(<AiPlaceInfo {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '정보 오류 신고' }));
  expect(await screen.findByText('메뉴 · 2026-08-12 확인')).toBeTruthy();
  expect(screen.getByText('사진 · 2026-10-01 확인')).toBeTruthy();
  const img = screen.getByRole('img', { name: '다기' }) as HTMLImageElement;
  expect(new URL(img.src).pathname).toBe('/api/v1/media/p');
});

it('suppresses exhibition details only during an inclusive full closure', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      response({
        ...cafe,
        category: 'museum',
        notices: [
          {
            text: '전체 휴관',
            start_date: props.date,
            end_date: props.date,
            closure_scope: 'full',
          },
          { text: '별관 공사', closure_scope: 'partial' },
        ],
        exhibitions: [{ id: 'e', title: '공예', description: '도자기', permanent: true }],
        checked_fields: { exhibitions: '2026-12-20T03:00:00Z' },
      }),
    ),
  );
  const view = render(<AiPlaceInfo {...props} />);
  expect(await screen.findByText('전체 휴관')).toBeTruthy();
  expect(screen.queryByText(/전시·행사|공예|확인된 전시 없음/)).toBeNull();
  view.rerender(<AiPlaceInfo {...props} date="2026-12-28" />);
  expect(screen.getByText('별관 공사')).toBeTruthy();
  expect(screen.getByText('전시·행사 전체 보기')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: '정보 오류 신고' }));
  expect(screen.getByText('전시·행사 · 2026-12-20 확인')).toBeTruthy();
});

it('allows a viewer to report each field using the unchanged publication timestamp, without refreshing', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      response({
        ...cafe,
        checked_fields: { menus: '2026-01-02T00:00:00Z' },
        homepage: { title: '공식', scope: 'branch', url: 'https://example.org/' },
        visit: { parking: '무료' },
        notices: [{ text: '공사' }],
        reservations: [{ target: '좌석', status: 'unknown' }],
        family: [{ text: '유아 의자' }],
        reviews: [{ text: '조용함' }],
        menus: [{ ...cafe.menus[0], photo_ids: ['p'] }],
        photos: [{ id: 'p', url: '/api/v1/media/p', alt: '다기', source_id: 's', kind: 'dish' }],
      }),
    )
    .mockImplementation(async () => Response.json({ data: { reported: true } }));
  vi.stubGlobal('fetch', fetcher);
  render(<AiPlaceInfo {...props} canRefresh={false} />);
  await screen.findByText('차');
  fireEvent.click(await screen.findByRole('button', { name: '정보 오류 신고' }));
  const fields = {
    homepage: '홈페이지',
    menus: '메뉴',
    visit: '방문 정보',
    notices: '공지',
    reservations: '예약',
    family: '아이 동반',
    reviews: '후기',
    photos: '사진',
  };
  for (const [field, label] of Object.entries(fields)) {
    const button = screen.getByRole('button', { name: label + ' 오류 신고' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('button', { name: label + ' 신고 완료' })).toHaveProperty(
      'disabled',
      true,
    );
    const [url, init] = fetcher.mock.calls.at(-1) ?? [];
    expect(new URL(url).pathname).toBe('/trips/trip/pois/poi/ai-info/report');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ field, checked_at: cafe.checked_at });
  }
  expect(fetcher).toHaveBeenCalledTimes(9);
});

it('retries an exhibition report only on another click and validates the envelope', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response({ ...cafe, category: 'museum' }))
    .mockResolvedValueOnce(Response.json({ data: { reported: false } }))
    .mockResolvedValueOnce(Response.json({ data: { reported: true } }));
  vi.stubGlobal('fetch', fetcher);
  render(<AiPlaceInfo {...props} />);
  fireEvent.click(await screen.findByRole('button', { name: '정보 오류 신고' }));
  const button = await screen.findByRole('button', { name: '전시·행사 오류 신고' });
  fireEvent.click(button);
  await screen.findByText(/신고하지 못했습니다/);
  expect(fetcher).toHaveBeenCalledTimes(2);
  fireEvent.click(button);
  await screen.findByText('전시·행사 신고 완료');
  expect(JSON.parse(fetcher.mock.calls[2]?.[1].body)).toEqual({
    field: 'exhibitions',
    checked_at: cafe.checked_at,
  });
});

it('지도 운영시간은 중복하지 않고 확인된 예외일을 보인다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      response({
        ...cafe,
        visit: { hours: '기본시간', hours_exceptions: ['2099-01-02: 휴무'] },
      }),
    ),
  );
  render(
    <AiPlaceInfo
      {...props}
      details={{
        poi_id: 'poi',
        status: 'ready',
        opening_hours: ['기본시간'],
        closed_days: null,
        phone: null,
        website: null,
        sources: {},
        fetched_at: null,
        refresh_available_at: null,
      }}
    />,
  );
  expect(await screen.findByText(/2099-01-02: 휴무/)).toBeTruthy();
  expect(screen.queryByText(/기본시간/)).toBeNull();
});

it('신뢰도 1점도 메뉴와 근거를 바로 표시한다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...cafe, confidence: 1 })));
  render(<AiPlaceInfo {...props} />);
  expect(await screen.findByText('AI 신뢰도 1/5')).toBeTruthy();
  expect(screen.getByText('0원')).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '출처 보기' }));
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://example.org/');
});

it('주차와 입장 마감은 운영시간과 별도로 표시한다', async () => {
  const visit = { parking: '북문 주차장 2시간 무료', last_entry: '17:00', source_ids: ['s'] };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...cafe, visit, confidence: 5 })));
  render(<AiPlaceInfo {...props} />);
  expect(await screen.findByText(/북문 주차장 2시간 무료/)).toBeTruthy();
  expect(screen.getByText(/17:00/)).toBeTruthy();
  expect(screen.getByText('AI 신뢰도 5/5')).toBeTruthy();
});

it('여러 항목이 같은 출처를 가리키면 원문을 한 번만 표시한다', async () => {
  const data = {
    ...cafe,
    visit: { last_entry: '17시', source_ids: ['t', 'u'] },
    sources: [
      ...cafe.sources,
      { ...cafe.sources[0], id: 't' },
      { id: 'u', url: 'javascript:alert(1)', title: '위험' },
    ],
  };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(data)));
  render(<AiPlaceInfo {...props} />);
  const toggle = await screen.findByRole('button', { name: '출처 보기' });
  expect(screen.queryByText(/매장/)).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(screen.getByText('방문 정보 · 메뉴')).toBeTruthy();
  expect(screen.queryByText(/위험/)).toBeNull();
  fireEvent.click(toggle);
  expect(screen.queryByRole('link')).toBeNull();
});
