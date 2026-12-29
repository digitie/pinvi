import { TripManualPoiDialog } from '@/components/trips/TripManualPoiDialog';
import { manualPoiCreate } from '@/lib/manualPoiCreate';
import { ApiError, poiApi, type ApiClient } from '@pinvi/api-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const reverse = vi.fn();

vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  geoApi: () => ({ reverse }),
}));

const open = (saving = false, onCreate = vi.fn()) =>
  render(
    <TripManualPoiDialog
      coord={{ lon: 127, lat: 37.5 }}
      dayLabel="1일차"
      saving={saving}
      onClose={vi.fn()}
      onCreate={onCreate}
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

  let answer: (value: { candidates: [] }) => void = () => undefined;
  reverse.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  const retry = screen.getByRole('button', { name: '다시 조회' });
  retry.focus();
  fireEvent.click(retry);
  // 조회하는 동안 버튼과 초점이 그대로 있고, 거듭 눌러도 한 번만 보낸다.
  await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'));
  expect(retry).toHaveFocus();
  fireEvent.click(retry);
  expect(reverse).toHaveBeenCalledTimes(2);

  answer({ candidates: [] });
  await waitFor(() => expect(address).toHaveTextContent('주소 결과 없음'));
  expect(reverse).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('button', { name: '다시 조회' })).toBeNull();
  expect(screen.getByLabelText('이름')).toHaveFocus();
});

it('저장하는 동안에는 다시 조회할 수 없다', async () => {
  reverse.mockRejectedValueOnce(new ApiError('GEOCODING_SERVICE_UNAVAILABLE', '실패', 503));
  open(true);
  expect(await screen.findByRole('button', { name: '다시 조회' })).toBeDisabled();
});

it.each([false, true])(
  '수동 장소의 개인 장소(%s) 선택과 메모·분류를 전달한다',
  async (isPrivate) => {
    reverse.mockResolvedValueOnce({ candidates: [] });
    const onCreate = vi.fn().mockResolvedValue(true);
    open(false, onCreate);
    await screen.findByText('주소 결과 없음');
    fireEvent.change(screen.getByLabelText('이름'), { target: { value: '온천 입구' } });
    fireEvent.change(screen.getByLabelText('메모'), { target: { value: '북문 집결' } });
    fireEvent.change(screen.getByLabelText('카테고리'), { target: { value: '04010000' } });
    const box = screen.getByRole('checkbox', { name: '개인 장소' });
    expect(box).not.toBeChecked();
    expect(screen.getByText(/카테고리와 메모.*자동 보강/)).toBeTruthy();
    if (isPrivate) {
      fireEvent.click(box);
      expect(screen.getByText(/메모는 항상 제외/)).toBeTruthy();
    }
    fireEvent.click(screen.getByTestId('manual-poi-submit'));
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ isPrivate, note: '북문 집결', category: '04010000' }),
    );
    const request = vi.fn();
    await poiApi({ request } as unknown as ApiClient).create(
      't',
      manualPoiCreate(onCreate.mock.calls[0]?.[0], 1, null),
    );
    expect(request).toHaveBeenCalledWith(
      '/trips/t/pois',
      expect.objectContaining({ method: 'POST' }),
    );
    const body = JSON.parse(request.mock.calls[0]?.[1].body);
    expect(body).toMatchObject({
      is_private: isPrivate,
      user_note: '북문 집결',
      feature_snapshot: { category: '04010000' },
    });
    expect(body.feature_snapshot).not.toHaveProperty('user_note');
    expect(body.feature_snapshot).not.toHaveProperty('is_private');
  },
);
