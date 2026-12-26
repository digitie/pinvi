import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { LoginDiscovery } from '@/components/app/LoginDiscovery';

const monthly = vi.hoisted(() => vi.fn());
vi.mock('@pinvi/api-client', () => ({ publicApi: () => ({ festivalsMonthly: monthly }) }));
vi.mock('@/lib/api', () => ({ sharedApiClient: {} }));

it('종료된 행사를 제외하고 사진 유무·추천 탭·이전과 다음 이동을 처리한다', async () => {
  monthly.mockResolvedValue({
    data: {
      items: [
        { feature_id: '1', festival_name: '옛 행사', event_end_date: '2001-01-01' },
        {
          feature_id: '2',
          festival_name: '서울 왕궁수문장 교대의식',
          event_end_date: '2099-03-09',
        },
        { feature_id: '3', festival_name: '나들이', event_end_date: '2099-04-09' },
      ],
    },
  });
  render(<LoginDiscovery />);
  expect(await screen.findByText('서울 왕궁수문장 교대의식')).toBeVisible();
  expect(screen.queryByText('옛 행사')).toBeNull();
  const img = screen.getByRole('article').querySelector('img')!;
  expect(img.src).toContain('guard.jpg');
  fireEvent.error(img);
  expect(img.src).toContain('mountains.svg');
  fireEvent.click(screen.getByLabelText('다음 슬라이드'));
  expect(screen.getByText('나들이')).toBeVisible();
  fireEvent.click(screen.getByText('추천여행지'));
  expect(screen.getByText('경복궁')).toBeVisible();
  fireEvent.click(screen.getByLabelText('이전 슬라이드'));
  expect(screen.getByText('덕수궁')).toBeVisible();
});
it('조회 실패 시에도 여행지를 표시한다', async () => {
  monthly.mockRejectedValue(new Error('offline'));
  render(<LoginDiscovery />);
  expect(await screen.findByText('경복궁')).toBeVisible();
});
