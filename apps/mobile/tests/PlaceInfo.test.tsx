import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import type { FeatureDetailCard, InfoSection } from '@pinvi/schemas';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  AlertCheckNotice,
  HeritageZonesOnMap,
  InfoSections,
  LandslideNotice,
  PlaceEncyclopedia,
  PlacePicks,
  SafetyNotices,
  SafetySigns,
} from '../components/PlaceInfo';
import { useHeritageZones } from '../lib/heritageZones';
import { useShowHeritageZones } from '../lib/useShowHeritageZones';

const request = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ apiClient: { request } }));

const show = (children: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <>{children}</>
    </QueryClientProvider>,
  );
const block = { facts: [], rows: [], days: [], bars: [] };
const controls: InfoSection = {
  id: 'trail-controls',
  title: '탐방로 통제 공지 2건',
  tone: 'warn',
  blocks: [
    { ...block, head: '날짜를 알 수 없음', rows: [{ title: '백운대 코스', line: '낙석 위험' }] },
    { ...block, fold: { title: '지난 이력 1건', rows: [{ title: '산불 조심 기간' }] } },
  ],
};
const card = (flags: Partial<FeatureDetailCard>) =>
  ({ kind: 'place', feature_id: 'f1', ...flags }) as FeatureDetailCard;
const alertCheck = { last_success_at: '2027-01-01T21:10:00Z', last_alerts: ['강풍주의보'] };
const RING = {
  type: 'MultiPolygon',
  coordinates: [
    [
      [
        [126.97, 37.57],
        [126.98, 37.57],
        [126.98, 37.58],
        [126.97, 37.57],
      ],
    ],
  ],
};
const off = new ApiError('NOT_FOUND', '없음', 404);
/** 답이 화면에 반영될 때까지. 없어야 할 것을 확인하기 전에 기다린다. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));

beforeEach(() => request.mockReset());

it('통제 공지를 접어 두고 지난 이력은 한 번 더 접는다', async () => {
  request.mockResolvedValue({ sections: [controls] });
  show(<SafetyNotices card={card({ safety_available: true })} alertCheck={alertCheck} />);
  expect(screen.getByLabelText('마지막 확인 1월 2일 06:10 · 강풍주의보')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: /탐방로 통제 공지 2건/ }));
  expect(screen.getByLabelText('백운대 코스')).toBeTruthy();
  expect(screen.queryByLabelText('산불 조심 기간')).toBeNull();
  fireEvent.click(screen.getByText('지난 이력 1건'));
  expect(screen.getByLabelText('산불 조심 기간')).toBeTruthy();
});

it('물어볼 것이 없으면 부르지 않고, 읽지 못하면 알리고, 꺼진 기능이면 조용하다', async () => {
  const { unmount } = show(<SafetyNotices card={card({})} alertCheck={null} />);
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByTestId('safety-notices')).toBeNull();
  unmount();
  request.mockRejectedValueOnce(new Error('끊김'));
  const second = show(<SafetyNotices card={card({ safety_available: true })} alertCheck={null} />);
  expect(screen.getByLabelText('출발 전 확인을 불러오는 중')).toBeTruthy();
  expect(await screen.findByLabelText(/통제와 산불위험예보를 확인하지 못했습니다/)).toBeTruthy();
  // 다시 시도하면 그 자리에서 다시 읽는다.
  request.mockResolvedValueOnce({ sections: [controls] });
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('button', { name: /탐방로 통제 공지 2건/ })).toBeTruthy();
  expect(screen.queryByLabelText(/확인하지 못했습니다/)).toBeNull();
  second.unmount();
  request.mockRejectedValueOnce(off);
  show(<SafetyNotices card={card({ safety_available: true })} alertCheck={null} />);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  await settle();
  expect(screen.queryByTestId('safety-notices')).toBeNull();
});

it('산불위험예보를 읽지 못한 답은 알리고, 다시 열 때 그대로 쓰지 않는다', async () => {
  const client = new QueryClient();
  const open = () =>
    render(
      <QueryClientProvider client={client}>
        <SafetyNotices card={card({ safety_available: true })} alertCheck={null} />
      </QueryClientProvider>,
    );
  request.mockResolvedValueOnce({ sections: [controls], wildfire_unread: true });
  const first = open();
  expect(await screen.findByLabelText('산불위험예보를 확인하지 못했습니다.')).toBeTruthy();
  expect(screen.getByRole('button', { name: /탐방로 통제 공지 2건/ })).toBeTruthy();
  first.unmount();
  request.mockResolvedValueOnce({ sections: [controls], wildfire_unread: false });
  const second = open();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await waitFor(() =>
    expect(screen.queryByLabelText(/확인하지 못했습니다|불러오는 중/)).toBeNull(),
  );
  second.unmount();
  // 모두 읽은 답은 5분 동안 다시 묻지 않는다.
  open();
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
});

it('산사태 예보는 발령을 보이고, 발효 중인 것이 없으면 그리지 않고, 모르면 모른다고 적는다', async () => {
  const notice = { kind: '경보', level: 'warning', issuer: '경기도 가평군' };
  request.mockResolvedValueOnce({
    status: 'partial',
    as_of: '2026-07-18T05:20:00Z',
    notices: [{ ...notice, issued_at: '2026-07-18T00:10:00Z' }],
  });
  const wanted = card({ landslide_notice_available: true });
  const first = show(<LandslideNotice card={wanted} />);
  expect(await screen.findByLabelText('산사태 경보 경기도 가평군 발령')).toBeTruthy();
  expect(screen.getByLabelText('7월 18일 09:10 · 산림청 · 7월 18일 14:20 기준')).toBeTruthy();
  expect(screen.getByLabelText('읽지 못한 발령이 더 있을 수 있습니다.')).toBeTruthy();
  first.unmount();
  request.mockResolvedValueOnce({ status: 'ok', as_of: null, notices: [] });
  const none = show(<LandslideNotice card={wanted} />);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await settle();
  expect(screen.queryByTestId('landslide-notice')).toBeNull();
  none.unmount();
  request.mockRejectedValueOnce(new Error('끊김'));
  show(<LandslideNotice card={wanted} />);
  expect(await screen.findByLabelText('산사태 정보를 확인하지 못했습니다.')).toBeTruthy();
});

it('국가유산 구역의 선은 상세를 바꾸거나 닫으면 지운다', async () => {
  request.mockResolvedValue({ zones: [{ title: '경복궁', zone: 'designated', geometry: RING }] });
  const client = new QueryClient();
  const lines = () => useHeritageZones.getState().shown?.lines ?? null;
  const palace = card({ heritage_zones_available: true });
  const { rerender, unmount } = renderHook(({ shown }) => useShowHeritageZones(shown), {
    initialProps: { shown: palace },
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <>{children}</>
      </QueryClientProvider>
    ),
  });
  await waitFor(() => expect(lines()?.designated).toBeTruthy());
  rerender({ shown: card({ feature_id: 'cafe' }) });
  expect(lines()).toBeNull();
  rerender({ shown: palace });
  expect(lines()?.designated).toBeTruthy();
  unmount();
  expect(lines()).toBeNull();
});

it('선에 대한 말은 지도가 떠 있을 때만 하고, 그리지 못했으면 다시 시도할 수 있다', async () => {
  const fit = vi.fn();
  const section = { id: 'heritage-zones', title: '국가유산 구역', tone: 'plain' as const };
  const zones = { zones: [{ title: '경복궁', zone: 'designated', geometry: RING }] };
  const LEGAL = /참고용이며 법적 효력이 없습니다/;
  const FAILED = '구역을 지도에 표시하지 못했습니다.';
  const open = () => {
    const view = show(
      <>
        <HeritageZonesOnMap card={card({ heritage_zones_available: true })} />
        <InfoSections sections={[{ ...section, blocks: [block] }]} />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: '국가유산 구역' }));
    return view;
  };
  request.mockResolvedValueOnce(zones);
  const list = open(); // 일정 목록에서 열면 지도가 없다.
  await settle();
  expect(screen.queryByLabelText(LEGAL)).toBeNull();
  list.unmount();

  useHeritageZones.setState({ map: { fit } });
  request.mockRejectedValueOnce(new Error('끊김')).mockResolvedValueOnce(zones);
  const onMap = open();
  expect(await screen.findByLabelText(FAILED)).toBeTruthy();
  expect(screen.queryByLabelText(LEGAL)).toBeNull();
  expect(fit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByLabelText(LEGAL)).toBeTruthy();
  expect(screen.queryByLabelText(FAILED)).toBeNull();
  expect(fit).toHaveBeenCalledOnce();
  onMap.unmount();
  useHeritageZones.setState({ map: null });
});

it('선정, 백과사전, 일정 표시는 있을 때만 그린다', () => {
  const { container, unmount } = show(
    <>
      <PlacePicks picks={undefined} />
      <InfoSections sections={[]} />
      <PlaceEncyclopedia article={null} />
      <SafetySigns signs={undefined} selected={false} />
      <AlertCheckNotice check={null} />
    </>,
  );
  expect(container.textContent).toBe('');
  unmount();
  show(
    <>
      <PlacePicks picks={[{ title: '백년가게', line: '중소벤처기업부 선정' }]} />
      <InfoSections sections={[controls]} />
      <PlaceEncyclopedia
        article={{
          headword: '불국사',
          text: '가'.repeat(200),
          url: 'https://encykorea.aks.ac.kr/Article/E0024933',
          citation: '한국학중앙연구원',
        }}
      />
      <SafetySigns
        signs={[{ kind: 'wildfire', text: '산불위험예보 매우높음', tone: 'warn' }]}
        selected
      />
      <AlertCheckNotice check={alertCheck} />
    </>,
  );
  expect(screen.getByText('백년가게')).toBeTruthy();
  expect(screen.getByLabelText('출처: 한국학중앙연구원')).toBeTruthy();
  fireEvent.click(screen.getByText('더 보기'));
  expect(screen.getByText('접기')).toBeTruthy();
  expect(screen.getByLabelText('산불위험예보 매우높음')).toBeTruthy();
  expect(screen.getByTestId('alert-check-notice')).toBeTruthy();
});
