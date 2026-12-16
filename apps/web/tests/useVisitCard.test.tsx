import { expect, it, vi } from 'vitest';
import { render, waitFor, screen } from '@testing-library/react';
import { useVisitCard } from '@/lib/useVisitCard';

const detail = vi.hoisted(() => vi.fn());
vi.mock('@pinvi/api-client', () => ({ featureApi: () => ({ detailCard: detail }) }));
vi.mock('@/lib/api', () => ({ apiClient: {} }));

function Row({ id }: { id: string }) {
  const card = useVisitCard(id);
  return <span>{card?.name}</span>;
}

it('같은 장소는 한 번만 조회하고 동시에 두 요청까지 보내며 남은 행이 없으면 취소한다', async () => {
  const release: Array<() => void> = [];
  detail.mockImplementation(
    (id: string) =>
      new Promise((resolve) => {
        release.push(() => resolve({ name: id, hours_summary: {} }));
      }),
  );
  const { unmount } = render(
    <>
      <Row id="garden" />
      <Row id="garden" />
      {Array.from({ length: 12 }, (_, i) => (
        <Row key={i} id={'poi-' + i} />
      ))}
    </>,
  );
  expect(detail).toHaveBeenCalledTimes(2);
  release[0]!();
  await waitFor(() => expect(detail).toHaveBeenCalledTimes(3));
  expect(screen.getAllByText('garden')).toHaveLength(2);
  expect(detail.mock.calls.map(([id]) => id)).toEqual(['garden', 'poi-0', 'poi-1']);
  unmount();
  expect(detail.mock.calls[1]![2].signal.aborted).toBe(true);
  expect(detail.mock.calls[2]![2].signal.aborted).toBe(true);
  release[1]!();
  release[2]!();
  await Promise.resolve();
  await Promise.resolve();
  expect(detail).toHaveBeenCalledTimes(3);
});
