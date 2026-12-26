import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import { AirportInsights } from '../components/TransportInsights';

const request = vi.hoisted(() =>
  vi.fn(async () => ({
    stale: true,
    lots: [
      {
        parking_lot_name: '국내선',
        available_spaces: 0,
        total_spaces: 250,
        observed_at: '2026-12-20T10:00:00+09:00',
        fresh: false,
      },
    ],
  })),
);
vi.mock('../lib/api', () => ({ apiClient: { request } }));
it('공항 주차를 펼칠 때만 조회하고 남은 자리 0과 오래된 관측을 표시한다', async () => {
  const client = new QueryClient();
  const panel = (iata: string) => (
    <QueryClientProvider client={client}>
      <AirportInsights iata={iata} />
    </QueryClientProvider>
  );
  const { rerender } = render(panel('A12'));
  expect(screen.queryByText('공항 주차장')).toBeNull();
  rerender(panel('GMP'));
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('공항 주차장'));
  await screen.findByText('국내선 · 여유 0 / 250면');
  expect(screen.getByText(/오래된 정보/)).toBeTruthy();
  expect(request).toHaveBeenCalledWith('/transport/airports/iata/GMP/parking', expect.anything());
});
