import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import { Linking } from 'react-native';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import FilesScreen from '../app/(app)/files';

const state = vi.hoisted(() => ({
  userId: 'one',
  listFiles: vi.fn(),
  listPage: vi.fn(),
  listAttachments: vi.fn(),
  fileDownloadUrl: vi.fn(),
  deleteFile: vi.fn(),
}));
vi.mock('expo-file-system', () => ({ File: {} }));
vi.mock('../lib/api', () => ({ api: { auth: state, trips: state } }));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { user_id: state.userId } }) }));
vi.mock('../lib/config', () => ({
  mobileConfig: { apiBaseUrl: 'https://api.example.test', buildProfile: 'production' },
}));
vi.mock('expo-router', async () => ({
  ...(await import('./backHarness')).routerStubs,
  useRouter: () => ({ push: vi.fn() }),
}));

const file = {
  attachment_id: 'att-1',
  original_filename: '표.pdf',
  content_type: 'application/pdf',
  created_at: '2026-12-28T00:00:00Z',
  target_scope: 'trip',
  trip_title: '경주',
  byte_size: 2048,
};
const link = {
  download_url: 'https://api.example.test/storage/downloads/data.sig',
  expires_at: '2099-01-01T00:00:00Z',
};
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = () => (
    <QueryClientProvider client={client}>
      <FilesScreen />
    </QueryClientProvider>
  );
  const { rerender } = render(view());
  return () => {
    state.userId = 'two';
    rerender(view());
  };
}
beforeEach(() => {
  state.userId = 'one';
  state.listFiles.mockReset().mockResolvedValue({ items: [file], total: 1 });
  state.deleteFile.mockReset().mockResolvedValue(undefined);
  state.fileDownloadUrl.mockReset().mockResolvedValue(link);
  vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('파일 정보를 표시하고 확인을 취소하면 삭제하지 않는다', async () => {
  mount();
  expect(await screen.findByText('여행 · 경주 · 2 KB')).toBeTruthy();
  expect(state.listFiles).toHaveBeenCalledWith({ page: 1, limit: 100 });
  fireEvent.click(await screen.findByLabelText('표.pdf 작업'));
  fireEvent.click(screen.getByText('삭제'));
  expect(screen.getByText(/되돌릴 수 없습니다/)).toBeTruthy();
  fireEvent.click(screen.getByText('취소'));
  expect(state.deleteFile).not.toHaveBeenCalled();
});

it('삭제 확인 후 해당 연결만 삭제하고 목록을 다시 조회한다', async () => {
  mount();
  fireEvent.click(await screen.findByLabelText('표.pdf 작업'));
  fireEvent.click(await screen.findByText('삭제'));
  state.listFiles.mockResolvedValue({ items: [], total: 0 });
  fireEvent.click(screen.getByText('삭제 확인'));
  await screen.findByText('업로드한 파일이 없습니다');
  expect(state.deleteFile).toHaveBeenCalledExactlyOnceWith('att-1');
  expect(state.listFiles).toHaveBeenCalledTimes(2);
});

it('실패한 조회는 빈 목록과 구별하고 삭제 실패 시 행을 유지한다', async () => {
  state.listFiles.mockRejectedValueOnce(new Error('조회 실패'));
  state.deleteFile.mockRejectedValueOnce(new Error('삭제 실패'));
  mount();
  fireEvent.click(await screen.findByText('다시 시도'));
  fireEvent.click(await screen.findByLabelText('표.pdf 작업'));
  fireEvent.click(await screen.findByText('삭제'));
  fireEvent.click(screen.getByText('삭제 확인'));
  await screen.findByText(/삭제하지 못했습니다/);
  expect(screen.getByText('표.pdf')).toBeTruthy();
});

it('서버에서 새로 발급한 링크만 브라우저에 전달한다', async () => {
  mount();
  fireEvent.click(await screen.findByLabelText('표.pdf 작업'));
  fireEvent.click(await screen.findByText('다운로드'));
  await waitFor(() => expect(Linking.openURL).toHaveBeenCalledExactlyOnceWith(link.download_url));
  expect(state.fileDownloadUrl).toHaveBeenCalledExactlyOnceWith('att-1');
});

it.each([
  { download_url: 'javascript:alert(1)' },
  { download_url: 'https://other.test/storage/downloads/data.sig' },
  { download_url: 'https://user@api.example.test/storage/downloads/data.sig' },
  { download_url: 'https://api.example.test/redirect' },
  { expires_at: '2001-01-01T00:00:00Z' },
])('허용되지 않는 링크를 차단한다 %o', async (value) => {
  state.fileDownloadUrl.mockResolvedValue({ ...link, ...value });
  mount();
  fireEvent.click(await screen.findByLabelText('표.pdf 작업'));
  fireEvent.click(await screen.findByText('다운로드'));
  await screen.findByText(/다운로드 링크를 열지 못했습니다/);
  expect(Linking.openURL).not.toHaveBeenCalled();
});

it('사용자가 바뀌면 이전 목록과 늦은 다운로드 응답을 버린다', async () => {
  let finish!: (value: typeof link) => void;
  state.fileDownloadUrl.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const changeAccount = mount();
  fireEvent.click(await screen.findByLabelText('표.pdf 작업'));
  fireEvent.click(await screen.findByText('다운로드'));
  state.listFiles.mockResolvedValue({ items: [], total: 0 });
  changeAccount();
  expect(screen.queryByText('표.pdf')).toBeNull();
  await screen.findByText('업로드한 파일이 없습니다');
  await act(async () => finish(link));
  expect(Linking.openURL).not.toHaveBeenCalled();
});

it('다음 페이지의 마지막 파일을 삭제하면 이전 페이지로 이동한다', async () => {
  state.listFiles.mockResolvedValueOnce({ items: [file], total: 101 }).mockResolvedValueOnce({
    items: [{ ...file, attachment_id: 'last', original_filename: '마지막.pdf' }],
    total: 101,
  });
  mount();
  fireEvent.click(await screen.findByText('다음'));
  await screen.findByText('마지막.pdf');
  expect(state.listFiles).toHaveBeenLastCalledWith({ page: 2, limit: 100 });
  fireEvent.click(await screen.findByLabelText('마지막.pdf 작업'));
  fireEvent.click(screen.getByText('삭제'));
  fireEvent.click(screen.getByText('삭제 확인'));
  await screen.findByText('표.pdf');
  expect(state.deleteFile).toHaveBeenCalledExactlyOnceWith('last');
  expect(state.listFiles).toHaveBeenLastCalledWith({ page: 1, limit: 100 });
});

it('사진과 문서를 구분하고 여행 이름으로 검색한다', async () => {
  state.listFiles.mockResolvedValue({
    items: [
      file,
      {
        ...file,
        attachment_id: 'photo',
        content_type: 'image/jpeg',
        original_filename: '바다.jpg',
        trip_title: '영덕',
      },
    ],
    total: 2,
  });
  mount();
  await screen.findByText('바다.jpg');
  fireEvent.click(screen.getByText('사진'));
  expect(screen.queryByText('표.pdf')).toBeNull();
  fireEvent.click(screen.getByText('전체'));
  fireEvent.click(screen.getByLabelText('파일 검색'));
  fireEvent.change(screen.getByLabelText('파일명, 여행 또는 장소 검색'), {
    target: { value: '경주' },
  });
  expect(screen.queryByText('바다.jpg')).toBeNull();
  expect(screen.getByText('표.pdf')).toBeTruthy();
});

it('내 여행을 펼쳐야 해당 여행의 파일을 불러온다', async () => {
  state.listPage.mockResolvedValue({
    items: [{ trip_id: 'winter', title: '겨울 바다' }],
    has_more: false,
  });
  state.listAttachments.mockResolvedValue([]);
  mount();
  await screen.findByText('표.pdf');
  fireEvent.click(screen.getByText('파일 추가'));
  const trip = await screen.findByRole('button', { name: /^겨울 바다/ });
  expect(state.listAttachments).not.toHaveBeenCalled();
  fireEvent.click(trip);
  await waitFor(() => expect(state.listAttachments).toHaveBeenCalledWith('winter'));
  fireEvent.click(screen.getByText('닫기'));
  expect(screen.queryByText('내 여행 선택')).toBeNull();
});

it('여행별 묶음은 같은 여행의 파일들을 모아서 표시한다', async () => {
  state.listFiles.mockResolvedValue({
    items: [
      file,
      { ...file, attachment_id: 'two', original_filename: '둘.pdf', trip_title: '서울' },
      { ...file, attachment_id: 'three', original_filename: '셋.pdf' },
    ],
    total: 3,
  });
  mount();
  await screen.findByText('표.pdf');
  fireEvent.click(screen.getByRole('button', { name: '여행별' }));
  expect(screen.getAllByText('경주')).toHaveLength(1);
  expect(screen.getByText('서울')).toBeTruthy();
  expect(screen.getAllByText(/^[표둘셋]\.pdf$/).map((el) => el.textContent)).toEqual([
    '표.pdf',
    '셋.pdf',
    '둘.pdf',
  ]);
});
