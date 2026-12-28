import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { ExploreSearch } from '../components/ExploreSearch';

let userId = 'a';
const request = vi.fn();
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: userId } }) }));
vi.mock('../lib/api', () => ({ apiClient: { request: (...args: unknown[]) => request(...args) } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => localStorage.getItem(key),
    setItem: async (key: string, value: string) => localStorage.setItem(key, value),
    removeItem: async (key: string) => localStorage.removeItem(key),
  },
}));

it('기기에 저장한 검색어를 계정별로 다시 검색하고 삭제한다', async () => {
  request.mockResolvedValue({ results: [], degraded_sources: [] });
  const client = new QueryClient();
  const view = () => (
    <QueryClientProvider client={client}>
      <ExploreSearch bbox={null} choose={vi.fn()} close={vi.fn()} />
    </QueryClientProvider>
  );
  const { rerender } = render(view());
  const clear = () => fireEvent.click(screen.getByLabelText('검색어 지우기'));
  fireEvent.click(screen.getByText('강구항'));
  clear();
  await screen.findByLabelText('강구항 다시 검색');
  userId = 'b';
  rerender(view());
  expect(screen.queryByText('최근 검색어')).toBeNull();
  userId = 'a';
  rerender(view());
  request.mockClear();
  fireEvent.click(await screen.findByLabelText('강구항 다시 검색'));
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  clear();
  expect(screen.queryByText('영덕군 강구면')).toBeNull();
  fireEvent.click(screen.getByText('검색 예시 보기'));
  fireEvent.click(screen.getByText('영덕군 강구면'));
  clear();
  await screen.findByLabelText('영덕군 강구면 삭제');
  fireEvent.click(screen.getByLabelText('강구항 삭제'));
  await waitFor(() => expect(screen.queryByLabelText('강구항 삭제')).toBeNull());
  fireEvent.click(screen.getByText('전체 삭제'));
  await waitFor(() => expect(screen.queryByText('최근 검색어')).toBeNull());
  expect(localStorage.length).toBe(0);
});
