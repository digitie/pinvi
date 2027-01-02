import { ApiError } from '@pinvi/api-client';
import type { FeatureDetailCard, InfoSection } from '@pinvi/schemas';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  AlertCheckNotice,
  InfoSections,
  PlaceEncyclopedia,
  PlacePicks,
  SafetyNotices,
  SafetySigns,
} from '../components/map/PlaceInfo';

const safety = vi.hoisted(() => vi.fn());
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  featureApi: () => ({ safety }),
}));

const block = { facts: [], rows: [], days: [], bars: [] };
const controls: InfoSection = {
  id: 'trail-controls',
  title: '탐방로 통제 공지 2건',
  summary: '날짜 모름 1',
  tone: 'warn',
  blocks: [
    { ...block, head: '날짜를 알 수 없음', rows: [{ title: '백운대 코스', line: '낙석 위험' }] },
    { ...block, fold: { title: '지난 이력 1건', rows: [{ title: '산불 조심 기간' }] } },
  ],
};
const card = (safety_available: boolean) =>
  ({ kind: 'place', feature_id: 'f1', safety_available }) as FeatureDetailCard;
const alertCheck = { last_success_at: '2027-01-01T21:10:00Z', last_alerts: ['강풍주의보'] };
/** 답이 화면에 반영될 때까지. 없어야 할 것을 확인하기 전에 기다린다. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 20)));

beforeEach(() => safety.mockReset());

it('통제 공지를 접어 두고 지난 이력은 한 번 더 접는다', async () => {
  safety.mockResolvedValue({ sections: [controls] });
  render(<SafetyNotices card={card(true)} alertCheck={alertCheck} />);
  const toggle = await screen.findByRole('button', { name: /탐방로 통제 공지 2건/ });
  const items = within(screen.getByTestId('safety-notices')).getAllByRole('button');
  // 특보를 확인하지 못했다는 줄이 맨 앞이다. 접힌 채로도 마지막 특보 이름이 보인다.
  expect(items[0]).toHaveTextContent('기상특보 확인 안 됨마지막 확인 1월 2일 06:10 · 강풍주의보');
  expect(screen.getByText('백운대 코스')).not.toBeVisible();
  await userEvent.click(toggle);
  expect(screen.getByText('백운대 코스')).toBeVisible();
  expect(screen.getByText('산불 조심 기간')).not.toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '지난 이력 1건' }));
  expect(screen.getByText('산불 조심 기간')).toBeVisible();
});

it('물어볼 것이 없는 장소는 부르지 않고 아무것도 그리지 않는다', () => {
  const { container } = render(<SafetyNotices card={card(false)} alertCheck={null} />);
  expect(safety).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});

it('읽지 못하면 없는 것으로 보이지 않게 알리고, 꺼진 기능이면 조용하다', async () => {
  safety.mockRejectedValueOnce(new Error('끊김'));
  const { unmount } = render(<SafetyNotices card={card(true)} alertCheck={null} />);
  expect(screen.getByRole('status')).toHaveTextContent('출발 전 확인을 불러오는 중');
  expect(await screen.findByText(/통제와 산불위험예보를 확인하지 못했습니다/)).toBeVisible();
  // 다시 시도하면 그 자리에서 다시 읽는다.
  safety.mockResolvedValueOnce({ sections: [controls] });
  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByRole('button', { name: /탐방로 통제 공지 2건/ });
  expect(screen.queryByText(/확인하지 못했습니다/)).toBeNull();
  unmount();
  safety.mockRejectedValueOnce(new ApiError('NOT_FOUND', '없음', 404));
  const { container } = render(<SafetyNotices card={card(true)} alertCheck={null} />);
  await vi.waitFor(() => expect(safety).toHaveBeenCalledTimes(3));
  await settle();
  expect(container).toBeEmptyDOMElement();
});

it('산불위험예보만 읽지 못했으면 통제 공지를 보인 채 그렇다고 적는다', async () => {
  safety.mockResolvedValue({ sections: [controls], wildfire_unread: true });
  render(<SafetyNotices card={card(true)} alertCheck={null} />);
  await screen.findByRole('button', { name: /탐방로 통제 공지 2건/ });
  expect(screen.getByText('산불위험예보를 확인하지 못했습니다.')).toBeVisible();
  // 다시 읽지 못해도 보이던 공지는 남긴다.
  safety.mockRejectedValueOnce(new Error('끊김'));
  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText(/통제와 산불위험예보를 확인하지 못했습니다/)).toBeVisible();
  expect(screen.getByRole('button', { name: /탐방로 통제 공지 2건/ })).toBeVisible();
  safety.mockResolvedValue({ sections: [controls], wildfire_unread: false });
  await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await vi.waitFor(() => expect(screen.queryByRole('status')).toBeNull());
  expect(screen.getByRole('button', { name: /탐방로 통제 공지 2건/ })).toBeVisible();
});

it('자료 칸은 막대, 이름과 값, 출처를 그린다', async () => {
  render(
    <InfoSections
      sections={[
        {
          id: '모르는 칸',
          title: '붐빔 예상',
          tone: 'plain',
          blocks: [
            {
              ...block,
              facts: [{ label: '입장료', value: '3,000원' }],
              bars: [{ label: '1월 4일 월', value: 80, mark: '가장 붐빔', strong: true }],
              link: { label: '공지 보기', url: 'https://example.org/a' },
              source: '출처: 한국관광공사',
            },
          ],
        },
      ]}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: '붐빔 예상' }));
  expect(screen.getByText('3,000원')).toBeVisible();
  expect(screen.getByText('가장 붐빔')).toBeVisible();
  expect(screen.getByRole('link', { name: '공지 보기' })).toHaveAttribute('target', '_blank');
  expect(screen.getByText('출처: 한국관광공사')).toBeVisible();
});

it('선정, 백과사전, 일정 표시는 있을 때만 그린다', async () => {
  const { container } = render(
    <>
      <PlacePicks picks={[]} />
      <InfoSections sections={undefined} />
      <PlaceEncyclopedia article={null} />
      <SafetySigns signs={[]} />
      <AlertCheckNotice check={null} />
    </>,
  );
  expect(container).toBeEmptyDOMElement();
  render(
    <>
      <PlacePicks picks={[{ title: '백년가게', line: '중소벤처기업부 선정' }]} />
      <PlaceEncyclopedia
        article={{
          headword: '불국사',
          meta: '유적 · 남북국',
          text: '가'.repeat(200),
          url: 'https://encykorea.aks.ac.kr/Article/E0024933',
          citation: '한국학중앙연구원',
        }}
      />
      <SafetySigns signs={[{ kind: 'wildfire', text: '산불위험예보 매우높음', tone: 'warn' }]} />
      <AlertCheckNotice check={alertCheck} />
    </>,
  );
  expect(screen.getByText('출처: 한국학중앙연구원')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: '더 보기' }));
  expect(screen.getByRole('button', { name: '접기' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('산불위험예보 매우높음')).toBeVisible();
  expect(screen.getByTestId('alert-check-notice')).toHaveTextContent('강풍주의보');
});
