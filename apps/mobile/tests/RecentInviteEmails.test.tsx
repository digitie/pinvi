import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ user: 'a', inviteMember: vi.fn() }));
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { TripView } from '@pinvi/schemas';
import { OwnerSharing } from '../components/OwnerSharing';
vi.mock('expo-router', async () => (await import('./backHarness')).routerStubs);
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: api.user } }) }));
vi.mock('../lib/api', () => ({ api: { trips: api } }));
vi.mock('../components/TripInvites', () => ({ TripInvites: () => null }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: localStorage }));
function mount() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <OwnerSharing
        section="invite"
        tripId="trip"
        view={{ companions: [], share_links: [] } as unknown as TripView}
      />
    </QueryClientProvider>,
  );
}
const input = () => screen.getByLabelText('이메일');
const send = () => screen.getByText('초대 이메일 보내기');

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
  await waitFor(() => expect(screen.queryByText('최근 초대한 사람')).toBeNull());
  expect(localStorage.length).toBe(1);
});
