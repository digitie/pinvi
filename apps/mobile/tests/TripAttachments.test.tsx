import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Linking } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TripAttachments, type TripAttachmentsProps } from '../components/TripAttachments';

const { api, pick, put, auth, request } = vi.hoisted(() => ({
  api: {
    trips: {
      listAttachments: vi.fn(),
      listDayAttachments: vi.fn(),
      listPoiAttachments: vi.fn(),
      createAttachment: vi.fn(),
      createDayAttachment: vi.fn(),
      createPoiAttachment: vi.fn(),
      deleteAttachment: vi.fn(),
      deleteDayAttachment: vi.fn(),
      deletePoiAttachment: vi.fn(),
      attachmentDownloadUrl: vi.fn(),
      dayAttachmentDownloadUrl: vi.fn(),
      poiAttachmentDownloadUrl: vi.fn(),
    },
  },
  pick: vi.fn(),
  put: vi.fn(),
  auth: vi.fn(),
  request: vi.fn(),
}));
vi.mock('expo-router', async () => (await import('./backHarness')).routerStubs);
vi.mock('expo-file-system', () => ({ File: { pickFileAsync: pick } }));
vi.mock('../lib/api', () => ({ api, apiClient: { request } }));
vi.mock('../lib/config', () => ({
  mobileConfig: { apiBaseUrl: 'https://api.example/api/v1', buildProfile: 'production' },
}));
vi.mock('../lib/auth', () => ({ useAuth: auth }));
const tripId = 'trip';
const file = {
  name: 'ticket.pdf',
  type: 'application/pdf',
  size: 250,
  uri: 'content://device/file',
  upload: put,
};
const row = {
  attachment_id: 'ticket',
  original_filename: file.name,
  content_type: file.type,
  byte_size: file.size,
};
const expires_at = '2099-01-01T00:00:00Z';
const upload = {
  upload_url: 'https://api.example/storage/uploads/a.b',
  expires_at,
  headers: { 'Content-Type': file.type },
  max_upload_bytes: 1000,
  bucket: 'assets',
  storage_key: 'key',
};
const download = { download_url: 'https://api.example/storage/downloads/c.d', expires_at };
const t = api.trips;
const cases = [
  {
    props: {},
    args: [tripId],
    purpose: 'trip_attachment',
    list: t.listAttachments,
    create: t.createAttachment,
    open: t.attachmentDownloadUrl,
    remove: t.deleteAttachment,
  },
  {
    props: { dayIndex: 2 },
    args: [tripId, 2],
    purpose: 'trip_day_attachment',
    list: t.listDayAttachments,
    create: t.createDayAttachment,
    open: t.dayAttachmentDownloadUrl,
    remove: t.deleteDayAttachment,
  },
  {
    props: { poiId: 'poi' },
    args: [tripId, 'poi'],
    purpose: 'poi_attachment',
    list: t.listPoiAttachments,
    create: t.createPoiAttachment,
    open: t.poiAttachmentDownloadUrl,
    remove: t.deletePoiAttachment,
  },
];

function mount(props: Partial<TripAttachmentsProps> = {}) {
  const client = new QueryClient();
  const changed = vi.fn();
  const view = () => (
    <QueryClientProvider client={client}>
      <TripAttachments tripId={tripId} onChanged={changed} {...props} />
    </QueryClientProvider>
  );
  const rendered = render(view());
  return { client, changed, rerender: () => rendered.rerender(view()) };
}
function press(label: string | RegExp) {
  fireEvent.click(screen.getByText(label));
}
beforeEach(() => {
  vi.resetAllMocks();
  auth.mockReturnValue({ user: { user_id: 'me' } });
  pick.mockResolvedValue({ result: file, canceled: false });
  put.mockResolvedValue({ status: 204 });
  request.mockResolvedValue(upload);
  vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

it.each(cases)(
  '$purpose 범위에서 목록·업로드·열기·삭제를 처리하고 관련 캐시만 갱신한다',
  async ({ props, args, purpose, list, create, open, remove }) => {
    list.mockResolvedValueOnce([]).mockResolvedValueOnce([row]).mockResolvedValue([]);
    open.mockResolvedValue(download);
    const { client, changed } = mount({ ...props, knownCount: 0 });
    const detail = ['trips', 'detail', tripId];
    const library = ['my-files', 'me', 1];
    const other = ['my-files', 'other', 1];
    for (const key of [detail, library, other]) client.setQueryData(key, 'cached');
    expect(list).not.toHaveBeenCalled();
    const files = screen.getByRole('button', { name: /0개$/ });
    expect(files.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(files);
    expect(files.getAttribute('aria-expanded')).toBe('true');
    await screen.findByText('첨부 파일이 없습니다.');
    expect(list).toHaveBeenCalledWith(...args);
    press('파일 추가');
    await screen.findByText(file.name);
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(pick).toHaveBeenCalledWith({
      mimeTypes: expect.arrayContaining(['application/pdf', 'video/mp4']),
    });
    expect(request).toHaveBeenCalledWith(
      '/storage/upload-urls',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(JSON.parse(request.mock.calls[0]?.[1].body)).toEqual({
      filename: file.name,
      content_type: file.type,
      content_length: file.size,
      purpose,
    });
    expect(put).toHaveBeenCalledWith(upload.upload_url, {
      httpMethod: 'PUT',
      headers: upload.headers,
      signal: expect.anything(),
    });
    expect(create).toHaveBeenCalledWith(
      ...args,
      expect.objectContaining({
        storage_key: 'key',
        original_filename: file.name,
        role: 'document',
        byte_size: file.size,
      }),
    );
    expect(client.getQueryState(detail)?.isInvalidated).toBe(true);
    expect(client.getQueryState(library)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    press('열기');
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith(download.download_url));
    expect(open).toHaveBeenCalledWith(...args, 'ticket');
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(screen.queryByText('삭제')).toBeNull();
    press('더보기');
    press('삭제');
    press('취소');
    expect(remove).not.toHaveBeenCalled();
    press('삭제');
    press('삭제 확정');
    await screen.findByText('첨부 파일이 없습니다.');
    expect(remove).toHaveBeenCalledWith(...args, 'ticket');
    expect(changed).toHaveBeenCalledTimes(2);
  },
);
it('읽기 전용은 목록과 열기만 제공하고 임시 주소의 출처와 만료를 확인한다', async () => {
  t.listAttachments.mockResolvedValue([row]);
  t.attachmentDownloadUrl
    .mockResolvedValueOnce({
      ...download,
      download_url: 'https://bad.example/storage/downloads/a.b',
    })
    .mockResolvedValueOnce({ ...download, expires_at: '2000-01-01T00:00:00Z' });
  const { client } = mount({ readOnly: true });
  press(/파일/);
  await screen.findByText(file.name);
  expect(screen.queryByText('파일 추가')).toBeNull();
  expect(screen.queryByText('삭제')).toBeNull();
  press('열기');
  await screen.findByText(/다운로드 주소가/);
  press('열기');
  await waitFor(() => expect(t.attachmentDownloadUrl).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(Linking.openURL).not.toHaveBeenCalled();
});
it('취소와 빈 파일, 허용하지 않는 형식은 업로드 URL을 요청하지 않는다', async () => {
  t.listAttachments.mockResolvedValue([]);
  pick
    .mockResolvedValueOnce({ canceled: true, result: null })
    .mockResolvedValueOnce({ result: { ...file, size: 0 } })
    .mockResolvedValueOnce({ result: { ...file, type: 'text/plain' } });
  mount();
  press(/파일/);
  await screen.findByText('첨부 파일이 없습니다.');
  press('파일 추가');
  await waitFor(() => expect(pick).toHaveBeenCalledTimes(1));
  await screen.findByText('파일 추가');
  press('파일 추가');
  await screen.findByText(/빈 파일/);
  press('파일 추가');
  await screen.findByText(/업로드 가능한 파일 형식/);
  expect(request).not.toHaveBeenCalled();
});
it('목록 조회를 재시도하고 전송 실패 시 첨부 메타데이터를 등록하지 않는다', async () => {
  t.listAttachments.mockRejectedValueOnce(new Error('load')).mockResolvedValue([]);
  put.mockResolvedValue({ status: 500 });
  mount();
  press(/파일/);
  await screen.findByText('다시 시도');
  press('다시 시도');
  await screen.findByText('첨부 파일이 없습니다.');
  press('파일 추가');
  await screen.findByText(/파일 전송에 실패/);
  expect(t.createAttachment).not.toHaveBeenCalled();
});
it('파일 선택 중 계정이 바뀌면 기존 목록과 선택 결과를 버린다', async () => {
  t.listAttachments.mockResolvedValueOnce([row]).mockResolvedValue([]);
  let finish!: (value: unknown) => void;
  pick.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { client, rerender } = mount();
  press(/파일/);
  await screen.findByText(file.name);
  press('파일 추가');
  await waitFor(() => expect(pick).toHaveBeenCalledTimes(1));
  auth.mockReturnValue({ user: { user_id: 'other' } });
  rerender();
  expect(screen.queryByText(file.name)).toBeNull();
  finish({ result: file });
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(request).not.toHaveBeenCalled();
  press(/파일/);
  await screen.findByText('첨부 파일이 없습니다.');
});

it('업로드 중 화면을 떠나면 PUT을 중단하고 메타데이터를 등록하지 않는다', async () => {
  t.listAttachments.mockResolvedValue([]);
  let finish!: (result: { status: number }) => void;
  put.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { client, rerender } = mount();
  press(/파일/);
  await screen.findByText('첨부 파일이 없습니다.');
  press('파일 추가');
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  const signal = put.mock.calls[0]?.[1].signal;
  auth.mockReturnValue({ user: null });
  rerender();
  expect(signal.aborted).toBe(true);
  finish({ status: 204 });
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(t.createAttachment).not.toHaveBeenCalled();
});

it('전송 중 취소하면 첨부를 등록하지 않고 새 업로드를 허용한다', async () => {
  t.listAttachments.mockResolvedValue([]);
  put.mockImplementationOnce(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('취소')))),
  );
  const { client } = mount();
  press(/파일/);
  await screen.findByText('첨부 파일이 없습니다.');
  press('파일 추가');
  await waitFor(() => expect(put).toHaveBeenCalledOnce());
  press('업로드 취소');
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(t.createAttachment).not.toHaveBeenCalled();
  press('파일 추가');
  await waitFor(() => expect(t.createAttachment).toHaveBeenCalledOnce());
});
