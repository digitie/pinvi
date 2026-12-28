import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ user: 'a', inviteMember: vi.fn() }));
import { TripCompanions } from '@/components/trips/TripCompanions';
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => api,
  authApi: () => ({ me: async () => ({ user_id: api.user }) }),
}));
function mount() {
  return render(<TripCompanions isOwner tripId="trip" companions={[]} onChanged={vi.fn()} />);
}
const input = () => screen.getByPlaceholderText('friend@example.com');
const send = () => screen.getByText('초대');

it('성공한 이메일만 계정별로 보관하고 재선택은 입력만 하며 개별 및 전체 삭제한다', async () => {
  localStorage.clear();
  const first = mount();
  async function invite(value: string) {
    fireEvent.change(input(), { target: { value } });
    fireEvent.click(send());
    await screen.findByText(value);
    await waitFor(() => expect((input() as HTMLInputElement).value).toBe(''));
  }
  api.inviteMember.mockRejectedValueOnce(new Error('failed'));
  fireEvent.change(input(), { target: { value: 'fail@example.org' } });
  fireEvent.click(send());
  await screen.findByText(/failed|실패|오류|문제가/);
  await invite('one@example.org');
  await invite('two@example.org');
  expect(screen.queryByText('fail@example.org')).toBeNull();
  fireEvent.click(screen.getByText('one@example.org'));
  expect((input() as HTMLInputElement).value).toBe('one@example.org');
  expect(api.inviteMember).toHaveBeenCalledTimes(3);
  first.unmount();
  api.user = 'b';
  const second = mount();
  await invite('other@example.org');
  expect(screen.queryByText('one@example.org')).toBeNull();
  second.unmount();
  api.user = 'a';
  mount();
  await screen.findByText('one@example.org');
  expect(screen.queryByText('other@example.org')).toBeNull();
  fireEvent.click(screen.getByLabelText('one@example.org 삭제'));
  await waitFor(() => expect(screen.queryByText('one@example.org')).toBeNull());
  fireEvent.click(screen.getByText('전체 삭제'));
  await waitFor(() => expect(screen.queryByText('최근 공유한 사람')).toBeNull());
  expect(localStorage.length).toBe(1);
});
