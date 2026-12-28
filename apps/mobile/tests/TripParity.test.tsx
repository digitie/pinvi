import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { TripView, TripViewPoi } from '@pinvi/schemas';
import { DayOptimize } from '../components/DayOptimize';
import { TripOutput } from '../components/TripOutput';

const mocks = vi.hoisted(() => ({
  optimizeDay: vi.fn(),
  saveCalendar: vi.fn(),
  printText: vi.fn(),
}));
vi.mock('../lib/api', () => ({ api: { trips: mocks } }));
vi.mock('../lib/itineraryOutput', () => mocks);
const pois = ['a', 'b', 'c'].map((id, i) => ({
  poi_id: id,
  title: '장소 ' + id,
  feature: {},
  sort_order: i,
})) as unknown as TripViewPoi[];
it('동선 미리보기 후 선택한 순서와 기존 순서를 함께 저장 요청한다', async () => {
  mocks.optimizeDay.mockResolvedValue({
    ordered_poi_ids: ['a', 'c', 'b'],
    previous_distance_meters: 4500,
    distance_meters: 3000,
    warnings: [],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DayOptimize tripId="trip" dayIndex={1} pois={pois} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText('동선 최적화'));
  await screen.findByText('2. 장소 c');
  expect(mocks.optimizeDay).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('이 순서로 바꾸기'));
  await waitFor(() =>
    expect(mocks.optimizeDay).toHaveBeenLastCalledWith(
      'trip',
      1,
      expect.objectContaining({
        persist: true,
        base_poi_ids: ['a', 'b', 'c'],
        expected_poi_ids: ['a', 'c', 'b'],
      }),
    ),
  );
});
it('인쇄할 때 원본의 비공개 속성을 넘기지 않는다', async () => {
  const view = {
    trip: { title: '부산', trip_id: 'trip', start_date: '2027-03-11', private_token: 'SECRET' },
    days: [{ day_index: 1, pois }],
  } as unknown as TripView;
  render(<TripOutput view={view} />);
  fireEvent.click(screen.getByText('여행 내보내기'));
  fireEvent.click(screen.getByText('인쇄 · PDF 저장'));
  await waitFor(() =>
    expect(mocks.printText).toHaveBeenCalledWith('부산', expect.stringContaining('장소 b')),
  );
  expect(mocks.printText.mock.calls[0]?.[1]).not.toContain('SECRET');
});
