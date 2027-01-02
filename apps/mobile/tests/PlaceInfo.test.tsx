import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from '@pinvi/api-client';
import type { FeatureDetailCard, InfoSection } from '@pinvi/schemas';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  AlertCheckNotice,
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
  expect(await screen.findByLabelText(/확인하지 못했습니다/)).toBeTruthy();
  second.unmount();
  request.mockRejectedValueOnce(off);
  show(<SafetyNotices card={card({ safety_available: true })} alertCheck={null} />);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await settle();
  expect(screen.queryByTestId('safety-notices')).toBeNull();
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
  const ring = [
    [126.97, 37.57],
    [126.98, 37.57],
    [126.98, 37.58],
    [126.97, 37.57],
  ];
  const geometry = { type: 'MultiPolygon', coordinates: [[ring]] };
  request.mockResolvedValue({ zones: [{ title: '경복궁', zone: 'designated', geometry }] });
  const client = new QueryClient();
  const lines = () => useHeritageZones.getState().lines;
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
