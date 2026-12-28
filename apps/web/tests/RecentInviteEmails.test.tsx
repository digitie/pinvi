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

it('열린 초대 폼은 탭 복귀 시 계정을 재확인하고 새 계정 기록만 지운다', async () => {
  localStorage.clear();
  localStorage.setItem('pinvi.recentInviteEmails.v1.a', JSON.stringify(['a@example.org']));
  localStorage.setItem('pinvi.recentInviteEmails.v1.b', JSON.stringify(['b@example.org']));
  api.user = 'a';
  mount();
  await screen.findByText('a@example.org');
  const visibility = vi.spyOn(document, 'visibilityState', 'get');
  visibility.mockReturnValue('hidden');
  fireEvent(document, new Event('visibilitychange'));
  visibility.mockRestore();
  expect(screen.queryByText('a@example.org')).toBeNull();
  api.user = 'b';
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.queryByText('a@example.org')).toBeNull();
  await screen.findByText('b@example.org');
  fireEvent.click(screen.getByText('전체 삭제'));
  await waitFor(() => expect(localStorage.getItem('pinvi.recentInviteEmails.v1.b')).toBeNull());
  expect(localStorage.getItem('pinvi.recentInviteEmails.v1.a')).toBe(
    JSON.stringify(['a@example.org']),
  );
  api.user = 'a';
});
