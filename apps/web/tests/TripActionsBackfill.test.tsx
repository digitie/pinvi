import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TripActions } from '@/components/trips/TripActions';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ apiClient: { request } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

it('소유자가 유료 상한을 확인하면 조회한 장소 수만 접수하고 실제 대기열 건수를 표시한다', async () => {
  request.mockResolvedValueOnce({ count: 4 }).mockResolvedValueOnce({ count: 3 });
  render(<TripActions tripId="trip" isOwner canEdit canLeave={false} menuOnEdit={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: '여행 메뉴' }));
  fireEvent.click(await screen.findByText('장소 AI 일괄 보강'));
  await screen.findByText(/보강 대상 4곳.*최대 8회의 유료 검색/);
  expect(screen.getByText(/개인 핀.*개별 보강/)).toBeTruthy();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/trips/trip/pois/ai-backfill',
    expect.objectContaining({ method: 'POST', body: '{}' }),
  );
  fireEvent.click(screen.getByRole('button', { name: '보강 시작' }));
  await screen.findByText(/3곳을 대기열에 추가했습니다/);
  expect(request.mock.calls[1]?.[1].body).toBe('{"maximum":4}');
  fireEvent.click(screen.getByRole('button', { name: '확인' }));
  expect(request).toHaveBeenCalledTimes(2);
});
