import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import type { TripViewPoi } from '@pinvi/schemas';

const mocks = vi.hoisted(() => ({ optimizeDay: vi.fn() }));
vi.mock('@pinvi/api-client', async (load) => ({
  ...(await load<typeof import('@pinvi/api-client')>()),
  tripApi: () => ({ optimizeDay: mocks.optimizeDay }),
}));

import { TripDayOptimizeDialog } from '@/components/trips/TripDayOptimizeDialog';

const poi = (id: string, extra: Partial<TripViewPoi> = {}) =>
  ({ poi_id: id, title: `장소 ${id}`, feature: {}, ...extra }) as unknown as TripViewPoi;
const pois = [poi('a'), poi('b'), poi('c')];
const answer = (order: string[], before = 9000, after = 6000, warnings: string[] = []) => ({
  trip_id: 't',
  day_index: 1,
  ordered_poi_ids: order,
  moves: [],
  distance_meters: after,
  previous_distance_meters: before,
  warnings,
});

function open(list = pois) {
  const onClose = vi.fn();
  const onRefresh = vi.fn(async (): Promise<unknown> => ({}));
  const dialog = (items: TripViewPoi[]) => (
    <TripDayOptimizeDialog
      tripId="t"
      dayIndex={1}
      dayLabel="1일차"
      pois={items}
      onClose={onClose}
      onRefresh={onRefresh}
    />
  );
  const { rerender } = render(dialog(list));
  return { onClose, onRefresh, update: (items: TripViewPoi[]) => rerender(dialog(items)) };
}
const applyButton = () => screen.queryByRole('button', { name: '이 순서로 바꾸기' });

beforeEach(() => mocks.optimizeDay.mockReset());

describe('동선 최적화 비교 창', () => {
  it('첫 장소를 고정해 계산하고, 미리 본 순서를 함께 보내 저장한다', async () => {
    mocks.optimizeDay.mockResolvedValue(answer(['a', 'c', 'b']));
    const { onClose, onRefresh } = open();
    expect(await screen.findByTestId('trip-optimize-distance')).toHaveTextContent('3.0km 짧아져요');
    const rows = screen.getAllByRole('listitem').map((row) => row.textContent);
    expect(rows).toEqual(['1장소 a그대로', '2장소 c전 3번째', '3장소 b전 2번째']);
    expect(mocks.optimizeDay).toHaveBeenLastCalledWith('t', 1, {
      strategy: 'two_opt',
      start_poi_id: 'a',
      persist: false,
    });
    fireEvent.click(applyButton()!);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.optimizeDay).toHaveBeenLastCalledWith('t', 1, {
      strategy: 'two_opt',
      start_poi_id: 'a',
      persist: true,
      base_poi_ids: ['a', 'b', 'c'],
      expected_poi_ids: ['a', 'c', 'b'],
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['같은 순서', answer(['a', 'b', 'c'], 9000, 9000)],
    ['옛 서버가 준 더 긴 순서', answer(['a', 'c', 'b'], 9000, 9500)],
  ])('%s면 바꾸기를 보이지 않는다', async (_, data) => {
    mocks.optimizeDay.mockResolvedValue(data);
    open();
    expect(await screen.findByTestId('trip-optimize-best')).toBeInTheDocument();
    expect(applyButton()).toBeNull();
  });

  it('저장이 409면 바꾸지 않았다고 알리고 다시 계산하게 한다', async () => {
    mocks.optimizeDay.mockResolvedValueOnce(answer(['a', 'c', 'b']));
    mocks.optimizeDay.mockRejectedValueOnce(new ApiError('TRIP_OPTIMIZE_CONFLICT', 'x', 409));
    const { onClose, onRefresh } = open();
    await screen.findByTestId('trip-optimize-distance');
    fireEvent.click(applyButton()!);
    expect(await screen.findByRole('alert')).toHaveTextContent('순서는 바꾸지 않았어요');
    expect(onRefresh).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(applyButton()).toBeNull();
    mocks.optimizeDay.mockResolvedValueOnce(answer(['a', 'c', 'b']));
    fireEvent.click(screen.getByRole('button', { name: '다시 계산' }));
    await waitFor(() => expect(applyButton()).toBeInTheDocument());
  });

  it('응답을 받지 못하면 창 안에서 알리고, 같은 순서로 다시 시도한다', async () => {
    mocks.optimizeDay.mockResolvedValueOnce(answer(['a', 'c', 'b']));
    mocks.optimizeDay.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { onClose, onRefresh } = open();
    onRefresh.mockResolvedValueOnce(null);
    await screen.findByTestId('trip-optimize-distance');
    fireEvent.click(applyButton()!);
    expect(await screen.findByRole('alert')).toHaveTextContent('확인하지 못했어요');
    expect(screen.getByTestId('trip-optimize-order')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    mocks.optimizeDay.mockResolvedValueOnce(answer(['a', 'c', 'b']));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.optimizeDay).toHaveBeenLastCalledWith(
      't',
      1,
      expect.objectContaining({ persist: true, expected_poi_ids: ['a', 'c', 'b'] }),
    );
  });

  it('응답은 못 받았지만 이미 바뀌었으면 바꿨다고 알린다', async () => {
    mocks.optimizeDay.mockResolvedValueOnce(answer(['a', 'c', 'b']));
    mocks.optimizeDay.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { update } = open();
    await screen.findByTestId('trip-optimize-distance');
    fireEvent.click(applyButton()!);
    await screen.findByRole('alert');
    update([pois[0]!, pois[2]!, pois[1]!]);
    expect(screen.getByRole('status')).toHaveTextContent('순서를 바꿨어요');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(applyButton()).toBeNull();
  });

  it('열어 둔 사이 일정이 바뀌면 저장을 막는다', async () => {
    mocks.optimizeDay.mockResolvedValue(answer(['a', 'c', 'b']));
    const { update } = open();
    await screen.findByTestId('trip-optimize-distance');
    update([pois[1]!, pois[0]!, pois[2]!]);
    expect(screen.getByRole('status')).toHaveTextContent('그사이 일정이 바뀌었어요');
    expect(applyButton()).toBeNull();
  });

  it('위치를 모르는 장소와 시각을 정한 장소를 알린다', async () => {
    mocks.optimizeDay.mockResolvedValue(answer(['a', 'c', 'b'], 9000, 6000, ['b']));
    open([pois[0]!, pois[1]!, poi('c', { planned_arrival_at: '2027-03-06T01:00:00Z' })]);
    expect(await screen.findByText(/거리 계산에서 뺐어요/)).toBeInTheDocument();
    expect(screen.getByText(/시각을 정한 장소가 1곳/)).toBeInTheDocument();
  });
});
