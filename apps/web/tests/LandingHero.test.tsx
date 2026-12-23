import type { PublicFestivalView } from '@pinvi/schemas';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { LandingHero } from '@/components/landing/LandingHero';
import { landingView } from '@/lib/landing/view';
import festivals from './fixtures/landing-festivals.json';

const show = (events: PublicFestivalView[] | null) => {
  const { kind, placed, provinces } = landingView(events, '2026-12-23');
  render(<LandingHero kind={kind} placed={placed} provinces={provinces} />);
  return placed;
};

it('지도 점과 이전·다음 버튼으로 고른 축제가 카드에 보인다', async () => {
  const user = userEvent.setup();
  const placed = show(festivals as unknown as PublicFestivalView[]);
  const panel = within(screen.getByRole('article', { name: '고른 축제' }));
  const [first, second] = placed.map((item) => item.spot);
  expect(panel.getByRole('heading')).toHaveTextContent(first!.name);
  // 사진은 출처와 함께만 보인다.
  expect(panel.getByRole('img')).toHaveAttribute('src', '/discovery/light-card.webp');
  expect(panel.getByRole('link', { name: 'Seoul Lantern Festival' })).toBeVisible();

  await user.click(screen.getByRole('button', { name: `${second!.name}, ${second!.city}` }));
  expect(panel.getByRole('heading')).toHaveTextContent(second!.name);
  expect(panel.queryByRole('img')).toBeNull();
  expect(screen.getByRole('button', { pressed: true })).toHaveAccessibleName(
    `${second!.name}, ${second!.city}`,
  );

  await user.click(panel.getByRole('button', { name: '이전 축제' }));
  await user.click(panel.getByRole('button', { name: '이전 축제' }));
  expect(panel.getByRole('heading')).toHaveTextContent(placed.at(-1)!.spot.name);
  await user.click(panel.getByRole('button', { name: '다음 축제' }));
  expect(panel.getByRole('heading')).toHaveTextContent(first!.name);
});

it('축제 자료가 없으면 추천여행지를 보이고 축제 출처는 적지 않는다', () => {
  show(null);
  expect(screen.getByRole('link', { name: '추천여행지 보기' })).toHaveAttribute('href', '#list');
  expect(screen.getByRole('article', { name: '고른 장소' })).toHaveTextContent('경복궁');
  expect(screen.queryByText(/한국관광공사/)).toBeNull();
  expect(screen.getByText('지도: Natural Earth')).toBeVisible();
});
