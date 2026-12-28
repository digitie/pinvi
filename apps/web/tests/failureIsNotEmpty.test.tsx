import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import type { NoticePlan } from '@pinvi/schemas';
import AdminAbusePage from '@/app/(admin)/admin/abuse/page';
import AdminFilesPage from '@/app/(admin)/admin/files/page';
import AdminPoisPage from '@/app/(admin)/admin/pois/page';
import AdminProviderSyncPage from '@/app/(admin)/admin/provider-sync/page';
import AdminTripsPage from '@/app/(admin)/admin/trips/page';
import MyFilesPage from '@/app/(app)/files/page';
import ConsentsSettingsPage from '@/app/(app)/settings/consents/page';
import DsrSettingsPage from '@/app/(app)/settings/dsr/page';
import McpTokensSettingsPage from '@/app/(app)/settings/mcp-tokens/page';
import ModerationSettingsPage from '@/app/(app)/settings/moderation/page';
import TelegramTargetsSettingsPage from '@/app/(app)/settings/telegram/page';
import { NoticePlanCopyDialog } from '@/components/notice-plans/NoticePlanCopyDialog';
import { TripAttachments } from '@/components/trips/TripAttachments';
import { TripComments } from '@/components/trips/TripComments';
import { TripTelegramTargets } from '@/components/trips/TripTelegramTargets';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  listFiles: vi.fn(),
  listTrips: vi.fn(),
  listPois: vi.fn(),
  listUsers: vi.fn(),
  getConsents: vi.fn(),
  withdrawConsent: vi.fn(),
  listDsrRequests: vi.fn(),
  listMcpTokens: vi.fn(),
  issueMcpToken: vi.fn(),
  listContentReports: vi.fn(),
  listTargets: vi.fn(),
  listTripTargets: vi.fn(),
  preferences: vi.fn(),
  getTravelNotificationPreferences: vi.fn(),
  notifications: vi.fn(),
  listComments: vi.fn(),
  me: vi.fn(),
  listAttachments: vi.fn(),
  getFileSettings: vi.fn(),
  listProviderSync: vi.fn(),
  listProviderImportJobs: vi.fn(),
  getRateLimitAbuseSummary: vi.fn(),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => api,
  authApi: () => api,
  adminApi: () => api,
  userApi: () => api,
  telegramApi: () => api,
}));
vi.mock('@/lib/api', () => ({ apiClient: {}, sharedApiClient: {} }));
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
  api.getTravelNotificationPreferences.mockResolvedValue({ telegram: { departure_days: [] } });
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

it('어뷰징 화면은 조회 하나가 실패하면 한 번만 알리고 빈 목록을 보이지 않는다', async () => {
  api.getRateLimitAbuseSummary.mockRejectedValue(failure);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminAbusePage />
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(screen.getAllByText(/요청 제한 정보를 불러오지 못했습니다/)).toHaveLength(1),
  );
  expect(screen.getAllByRole('button', { name: '다시 시도' })).toHaveLength(1);
  expect(screen.queryByText('예외가 없습니다.')).toBeNull();
  expect(screen.queryByRole('heading', { name: '의심 신호' })).toBeNull();
});

const agreed = {
  consent_type: 'marketing',
  version: '1',
  agreed_at: '2026-01-01T00:00:00Z',
  withdrawn_at: null,
};

it('동의 목록을 받지 못하면 미동의라고 하지 않고 철회도 막는다', async () => {
  api.getConsents.mockRejectedValueOnce(failure).mockResolvedValue([agreed]);
  render(<ConsentsSettingsPage />);
  expect(await screen.findByTestId('consents-load-error')).toHaveTextContent('req-7');
  expect(screen.queryByText(/미동의/)).toBeNull();
  expect(screen.getAllByText(/^확인하지 못했습니다/)).toHaveLength(6);
  expect(screen.queryByRole('button', { name: '철회' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('button', { name: '철회' })).toBeInTheDocument();
  expect(screen.queryByTestId('consents-load-error')).toBeNull();
});

it('철회한 뒤 다시 읽지 못해도 동의함으로 남지 않는다', async () => {
  api.getConsents.mockResolvedValueOnce([agreed]).mockRejectedValue(failure);
  api.withdrawConsent.mockResolvedValue(undefined);
  render(<ConsentsSettingsPage />);
  fireEvent.click(await screen.findByRole('button', { name: '철회' }));
  expect(await screen.findByText('철회함')).toBeInTheDocument();
  expect(screen.getByTestId('consents-load-error')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '철회' })).toBeNull();
});

it.each([
  ['개인정보 요청', DsrSettingsPage, 'listDsrRequests', { items: [] }, /접수한 요청이 없습니다/],
  ['MCP 토큰', McpTokensSettingsPage, 'listMcpTokens', [], /발급한 토큰이 없습니다/],
  ['신고', ModerationSettingsPage, 'listContentReports', { items: [] }, /접수한 신고가 없습니다/],
  ['텔레그램 대상', TelegramTargetsSettingsPage, 'listTargets', [], /연결된 대상이 없습니다/],
  ['여행의 텔레그램 대상', TripTargets, 'listTargets', [], /등록된 Telegram 대상이 없습니다/],
  ['텔레그램 발송 내역', TripTargets, 'notifications', [], /발송 내역이 없습니다/],
  ['댓글', Comments, 'listComments', [], /아직 댓글이 없습니다/],
  ['첨부', Attachments, 'listAttachments', [], /파일 없음/],
] as const)('%s 목록을 받지 못하면 없다고 말하지 않는다', async (_name, Page, method, ok, none) => {
  api.preferences.mockReturnValue(new Promise(() => undefined));
  api.notifications.mockResolvedValue([]);
  api.listTargets.mockResolvedValue([]);
  api.listTripTargets.mockResolvedValue([]);
  api.me.mockRejectedValue(failure);
  api[method].mockReset().mockRejectedValueOnce(failure).mockResolvedValue(ok);
  render(<Page />);
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('req-7');
  if (Page === Attachments) fireEvent.click(screen.getByTestId('trip-attachment-toggle'));
  expect(screen.queryByText(none)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText(none)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

function TripTargets() {
  return <TripTelegramTargets tripId="trip-1" />;
}
function Comments() {
  return <TripComments tripId="trip-1" />;
}
function Attachments() {
  return <TripAttachments tripId="trip-1" />;
}

it('예약 알림 설정을 받지 못하면 다시 시도할 수 있다', async () => {
  api.listTargets.mockResolvedValue([]);
  api.notifications.mockResolvedValue([]);
  api.preferences.mockRejectedValueOnce(failure).mockResolvedValue({
    weather_enabled: false,
    daily_enabled: true,
    weekly_enabled: false,
    send_time: '08:00',
    weekly_day: 0,
    weekly_target_id: null,
  });
  render(<TelegramTargetsSettingsPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('req-7');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByLabelText('일간 브리프')).toBeChecked();
});

it('받아 둔 댓글은 다시 읽지 못해도 지우지 않는다', async () => {
  api.me.mockRejectedValue(failure);
  api.listComments
    .mockResolvedValueOnce([
      { comment_id: 'c1', body: '남는 댓글', created_at: '2026-01-01T00:00:00Z' },
    ])
    .mockRejectedValue(failure);
  const { rerender } = render(<TripComments tripId="trip-1" />);
  await screen.findByText('남는 댓글');
  rerender(<TripComments tripId="trip-1" refreshKey={1} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('req-7');
  expect(screen.getByText('남는 댓글')).toBeInTheDocument();
});

it('관리 목록은 정렬을 바꾼 조회가 실패하면 없다고 하지 않고 다시 시도하게 한다', async () => {
  const poi = { attachment_id: 'p1', trip_title: '가짜 여행', day_index: 1, sort_order: 1 };
  api.listPois
    .mockResolvedValueOnce({ ...empty, items: [poi], total: 1 })
    .mockRejectedValueOnce(failure)
    .mockResolvedValue({ ...empty, items: [poi], total: 1 });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminPoisPage />
    </QueryClientProvider>,
  );
  await screen.findByTestId('admin-pois-row-p1');
  fireEvent.click(screen.getAllByTestId(/^admin-table-sort-/)[0]!);
  // 앞 목록을 보이는 동안에는 새 목록을 받는 중임을 알린다.
  expect(await screen.findByTestId('admin-table-updating')).toBeInTheDocument();
  expect(await screen.findByTestId('admin-table-error')).toHaveTextContent('req-7');
  expect(screen.getAllByText('req-7')).toHaveLength(1);
  expect(screen.queryByText('항목이 없습니다.')).toBeNull();
  fireEvent.click(screen.getByTestId('admin-table-retry'));
  expect(await screen.findByTestId('admin-pois-row-p1')).toBeInTheDocument();
  expect(screen.queryByTestId('admin-table-error')).toBeNull();
});

it('파일 목록은 앞 정렬 요청이 늦게 실패해도 새 목록을 덮지 않는다', async () => {
  const file = {
    attachment_id: 'f1',
    original_filename: '새목록.jpg',
    content_type: 'image/jpeg',
    byte_size: 10,
    target_scope: 'trip',
    created_at: '2026-01-01T00:00:00Z',
  };
  api.getFileSettings.mockResolvedValue({
    attachment_max_upload_bytes: 1,
    trip_attachment_quota_bytes: 1,
    user_attachment_quota_bytes: 1,
  });
  let failOld!: (error: unknown) => void;
  api.listFiles
    .mockResolvedValueOnce(empty)
    .mockReturnValueOnce(new Promise((_resolve, reject) => (failOld = reject)))
    .mockResolvedValue({ items: [file], total: 1 });
  render(<AdminFilesPage />);
  await screen.findByText('파일이 없습니다.');
  const search = screen.getByTestId('admin-files-search-submit');
  fireEvent.click(search);
  fireEvent.click(search);
  await screen.findByText('새목록.jpg');
  await act(async () => failOld(failure));
  expect(screen.getByText('새목록.jpg')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
});

it('수집 작업은 정렬을 바꾼 조회가 실패하면 표 자리에서 알린다', async () => {
  api.listProviderSync.mockResolvedValue({ items: [], schedule_source_status: 'ok' });
  api.listProviderImportJobs
    .mockResolvedValueOnce({ items: [], next_cursor: null })
    .mockRejectedValue(failure);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminProviderSyncPage />
    </QueryClientProvider>,
  );
  await screen.findByText('조회된 가져오기 작업이 없습니다.');
  fireEvent.click(screen.getAllByTestId(/^admin-table-sort-/).at(-1)!);
  const alert = await screen.findByTestId('admin-table-error');
  expect(alert).toHaveTextContent('가져오기 작업을 불러오지 못했습니다');
  expect(alert).toHaveTextContent('req-7');
  expect(screen.queryByText('조회된 가져오기 작업이 없습니다.')).toBeNull();
});
