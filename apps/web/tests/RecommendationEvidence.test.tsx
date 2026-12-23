import { RecommendationEvidence } from '@/components/map/RecommendationEvidence';
import { FeatureDetailCardSchema } from '@pinvi/schemas';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

const video = (n: number, starts: number[] = [22]) => ({
  video_id: `abcdefghij${n}`,
  title: `추천 영상 ${n}`,
  channel: '여행 채널',
  starts,
});
const show = (extra: Record<string, unknown>) =>
  render(
    <RecommendationEvidence
      card={FeatureDetailCardSchema.parse({
        kind: 'place',
        feature_id: 'f1',
        name: '청남대',
        ...extra,
      })}
    />,
  );

describe('RecommendationEvidence', () => {
  it('회차만 다른 추천은 한 줄로 묶고 회차는 접어 둔다', () => {
    show({
      official_collections: [
        '2023~2024 한국관광 100선',
        '2025~2026 한국관광 100선',
        '한국관광 100선 2013-2014',
        '왕가의 길',
      ],
    });
    const group = screen.getByRole('group');
    expect(group).not.toHaveAttribute('open');
    expect(group.querySelector('summary')).toHaveTextContent('한국관광 100선 · 3회 선정');
    expect(group).toHaveTextContent('2023~2024 · 2025~2026 · 2013-2014');
    expect(screen.getByText('왕가의 길')).toBeVisible();
  });

  it('명단의 출처를 적고 주소가 있으면 연다', () => {
    show({
      official_collections: ['2025~2026 한국관광 100선', '왕가의 길'],
      collection_sources: [
        { name: '한국관광공사', url: 'https://example.test/100' },
        { name: '국가유산진흥원', url: null },
      ],
    });
    const list = within(screen.getByRole('list', { name: '추천 명단의 출처' }));
    expect(list.getByRole('link', { name: /출처: 한국관광공사/ })).toHaveAttribute(
      'href',
      'https://example.test/100',
    );
    expect(list.getByText('출처: 국가유산진흥원')).toBeVisible();
  });

  it('한 번만 뽑힌 추천은 원래 제목 그대로 보인다', () => {
    show({ official_collections: ['2025~2026 한국관광 100선'] });
    expect(screen.getByText('2025~2026 한국관광 100선')).toBeVisible();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('첫 영상은 채널·시점을 한 줄로, 둘째부터는 접어 둔다', () => {
    show({ videos: [video(1, [22, 190]), video(2), video(3)] });
    const first = within(screen.getByRole('list', { name: '추천 영상' }));
    expect(first.getByRole('link', { name: /추천 영상 1/ })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=abcdefghij1&t=22s',
    );
    expect(first.getByText('여행 채널 · 00:22부터')).toBeVisible();
    expect(first.getByRole('link', { name: '03:10' })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=abcdefghij1&t=190s',
    );
    const more = screen.getByRole('group');
    expect(more).not.toHaveAttribute('open');
    expect(more.querySelector('summary')).toHaveTextContent('영상 2편 더 보기');
    expect(more).toHaveTextContent('추천 영상 3');
  });

  it('국가유산 등록 자료는 짧은 이름과 설명으로 나누고, 추천 근거가 없으면 그리지 않는다', () => {
    const { container, unmount } = show({ heritage_record: true });
    expect(screen.getByText('국가유산 등록 자료')).toBeVisible();
    expect(screen.getByText(/방문 전에 관람할 수 있는지/)).toBeVisible();
    unmount();
    expect(container).toBeEmptyDOMElement();
    expect(show({}).container).toBeEmptyDOMElement();
  });
});
