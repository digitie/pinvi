import { TripManualPoiDialog } from '@/components/trips/TripManualPoiDialog';
import { ApiError } from '@pinvi/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const reverse = vi.fn();

vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  geoApi: () => ({ reverse }),
}));

const open = () =>
  render(
    <TripManualPoiDialog
      coord={{ lon: 127, lat: 37.5 }}
      dayLabel="1일차"
      onClose={vi.fn()}
      onCreate={vi.fn()}
    />,
  );

beforeEach(() => reverse.mockReset());

it('주소 조회가 실패하면 "결과 없음"이라 하지 않고 다시 조회할 수 있다', async () => {
  reverse.mockRejectedValueOnce(
    new ApiError('GEOCODING_SERVICE_UNAVAILABLE', '주소 조회가 몰리고 있습니다.', 503),
  );
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('주소 조회가 몰리고 있습니다.');
  const address = screen.getByTestId('manual-poi-address');
  expect(address).toHaveTextContent('주소를 확인하지 못했습니다');

  reverse.mockResolvedValueOnce({ candidates: [] });
  fireEvent.click(screen.getByRole('button', { name: '다시 조회' }));
  await waitFor(() => expect(address).toHaveTextContent('주소 결과 없음'));
  expect(reverse).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: '다시 조회' })).toBeNull();
  expect(screen.getByLabelText('이름')).toHaveFocus();
});
