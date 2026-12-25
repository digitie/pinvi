import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import type { NoticePlan } from '@pinvi/schemas';
import AdminPoisPage from '@/app/(admin)/admin/pois/page';
import AdminTripsPage from '@/app/(admin)/admin/trips/page';
import MyFilesPage from '@/app/(app)/files/page';
import { NoticePlanCopyDialog } from '@/components/notice-plans/NoticePlanCopyDialog';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  listFiles: vi.fn(),
  listTrips: vi.fn(),
  listPois: vi.fn(),
  listUsers: vi.fn(),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => api,
  authApi: () => api,
  adminApi: () => api,
}));
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@/lib/admin-api', () => ({ apiClient: {} }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/trips',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const failure = new ApiError(
  'INTERNAL',
  '잠시 문제가 있습니다.',
  500,
  undefined,
  undefined,
  'req-7',
);
const empty = { items: [], total: 0, page: 1, limit: 50 };

beforeEach(() => {
  vi.resetAllMocks();
});

it('파일 목록을 받지 못하면 파일이 없다고 말하지 않는다', async () => {
  api.listFiles.mockRejectedValueOnce(failure).mockResolvedValue(empty);
  render(<MyFilesPage />);
  expect(await screen.findByTestId('my-file-error')).toHaveTextContent('req-7');
  expect(screen.queryByText('업로드한 파일이 없습니다.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('업로드한 파일이 없습니다.')).toBeInTheDocument();
});

it('여행 목록을 받지 못하면 추가할 여행이 없다고 말하지 않는다', async () => {
  api.list.mockRejectedValue(failure);
  const plan = { title: '추천 여행', starts_on: null, ends_on: null } as NoticePlan;
  render(<NoticePlanCopyDialog plan={plan} onClose={vi.fn()} />);
  fireEvent.click(screen.getByText('기존 여행에 추가'));
  expect(await screen.findByRole('alert')).toHaveTextContent('req-7');
  expect(screen.queryByText(/추가할 여행이 없습니다/)).toBeNull();
});

it.each([
  ['여행', AdminPoisPage, 'admin-poi-create-open', 'admin-poi-trip-search', 'listTrips'],
  ['소유자', AdminTripsPage, 'admin-trip-create-open', 'admin-trip-owner-search', 'listUsers'],
] as const)('만들기 창의 %s 찾기가 실패하면 알린다', async (_name, Page, open, field, method) => {
  api.listTrips.mockResolvedValue(empty);
  api.listPois.mockResolvedValue(empty);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByTestId(open));
  fireEvent.change(await screen.findByTestId(field), { target: { value: '시험' } });
  api[method].mockRejectedValue(failure);
  fireEvent.click(screen.getByTestId(`${field}-submit`));
  await waitFor(() => expect(screen.getByText('req-7')).toBeInTheDocument());
  expect(screen.queryByText('검색 결과 없음')).toBeNull();
});
