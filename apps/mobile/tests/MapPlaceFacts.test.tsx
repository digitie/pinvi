import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { FeatureDetailCard } from '@pinvi/schemas';
import type { FeatureSourceInfo } from '../lib/featureIntroduction';
import { FactLink, MapEvidence, MapPlaceFacts } from '../components/MapPlaceFacts';
it('축제는 기간과 별도 행사장을 보여 주고 공지는 본문을 표시한다', () => {
  const event = {
    kind: 'event',
    start_date: '2026-12-30',
    end_date: '2027-01-01',
    venue: '야외무대',
    address_line: '경포로',
  };
  const { rerender } = render(<MapPlaceFacts info={{ detail: event } as FeatureSourceInfo} />);
  expect(screen.getByText('야외무대')).toBeTruthy();
  expect(screen.getByText('2026-12-30 ~ 2027-01-01')).toBeTruthy();
  rerender(
    <MapPlaceFacts info={{ detail: { kind: 'notice', body: '입구 통제' } } as FeatureSourceInfo} />,
  );
  expect(screen.getByText('입구 통제')).toBeTruthy();
});
it('웹처럼 추천 회차를 묶고 시간 링크는 원래 장면으로 연결한다', () => {
  const card = {
    kind: 'place',
    official_collections: ['2021 한국관광 100선', '2023 한국관광 100선'],
    videos: [{ video_id: 'abc', title: '바다', starts: [62] }],
  } as unknown as FeatureDetailCard;
  render(<MapEvidence card={card} />);
  fireEvent.click(screen.getByText(/2회 선정/));
  expect(screen.getByText('2021 · 2023')).toBeTruthy();
  expect(screen.getByText(/01:02부터/)).toBeTruthy();
});
it('외부 링크에 허용되지 않는 스킴을 연결하지 않는다', () => {
  render(<FactLink label="링크" url="file:///tmp/a" />);
  expect(screen.queryByRole('link')).toBeNull();
});
