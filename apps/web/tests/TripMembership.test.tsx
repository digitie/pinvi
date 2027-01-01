import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { TripActions } from '@/components/trips/TripActions';
import { TripCompanions } from '@/components/trips/TripCompanions';
import { TripDashboard } from '@/components/trips/TripDashboard';
import { TripAttachments } from '@/components/trips/TripAttachments';

const api = vi.hoisted(() => ({
  updateMemberRole: vi.fn(),
  reissueEmailInvite: vi.fn(),
  inviteMember: vi.fn(),
  removeMember: vi.fn(),
  leaveTrip: vi.fn(),
  listPage: vi.fn(),
  get: vi.fn(),
  listAttachments: vi.fn(),
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/trips',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => api,
  authApi: () => ({ me: async () => ({ user_id: 'me' }) }),
}));
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@/components/trips/TripMapView', () => ({ TripMapView: () => null }));
vi.mock('@kor-travel/ui/map-engine', () => ({ useMapBasemap: () => ({}) }));

const now = '2026-12-20T00:00:00Z';
const member = {
  companion_id: 'c',
  trip_id: 't',
  user_id: 'other',
  invited_email: null,
  invited_nickname: '지수',
  role: 'viewer' as const,
  joined_at: now,
  invited_at: now,
  created_at: now,
  updated_at: now,
};
const owned = {
  trip_id: 't',
  owner_user_id: 'me',
  title: '제주',
  status: 'draft',
  start_date: null,
  end_date: null,
};
const joined = { ...owned, trip_id: 'j', owner_user_id: 'other', title: '서울' };

beforeEach(() => {
  vi.resetAllMocks();
  // 고른 구분은 주소에 남는다.
  window.history.replaceState(null, '', '/trips');
});
function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('전체에서 동행만 표시하고 범위를 바꿀 때 뒤늦은 응답은 무시한다', async () => {
  let resolve!: (items: unknown) => void;
  api.listPage
    .mockResolvedValueOnce({ items: [owned, joined], has_more: false, cursor: null })
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce({ items: [joined], has_more: false, cursor: null });
  api.get.mockResolvedValue({ days: [] });
  render(<TripDashboard />);
  await screen.findByText('동행');
  expect(api.listPage).toHaveBeenCalledWith(expect.objectContaining({ scope: 'all' }));
  expect(screen.getByRole('link', { name: /서울/ })).toHaveTextContent('동행');
  expect(screen.getByRole('link', { name: /제주/ })).not.toHaveTextContent('동행');
  click('내가 만든 여행');
  await waitFor(() =>
    expect(api.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'owned' })),
  );
  click('동행 여행');
  await screen.findByText('서울');
  expect(api.listPage).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'joined' }));
  await act(async () => resolve({ items: [owned], has_more: false, cursor: null }));
  expect(screen.queryByText('제주')).toBeNull();
  expect(screen.getByText('서울')).toBeVisible();
});

it('동행은 자기 역할만 확인하고 관리 버튼은 보이지 않는다', () => {
  render(
    <TripCompanions
      tripId="t"
      companions={[member]}
      isOwner={false}
      myId="c"
      onChanged={vi.fn()}
    />,
  );
  expect(screen.getByText('나')).toBeVisible();
  expect(screen.getByText('보기 전용')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('소유자가 참여한 동행의 역할을 확인 후 변경하고 제외한다', async () => {
  const changed = vi.fn();
  render(<TripCompanions tripId="t" companions={[member]} isOwner onChanged={changed} />);
  click('역할 변경');
  expect(api.updateMemberRole).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByTestId('companion-role-confirm'));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
  expect(api.updateMemberRole).toHaveBeenCalledWith('t', 'c', 'editor');
  click('동반자 제거');
  fireEvent.click(await screen.findByTestId('companion-remove-confirm'));
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
  expect(api.removeMember).toHaveBeenCalledWith('t', 'c');
});

it('열람자는 여행 편집·삭제 없이 나가기만 확인 후 목록으로 돌아간다', async () => {
  render(<TripActions tripId="t" isOwner={false} canLeave canEdit={false} menuOnEdit={vi.fn()} />);
  click('여행 메뉴');
  await screen.findByText('여행 복사');
  expect(screen.queryByText('여행 삭제')).toBeNull();
  expect(screen.queryByText('여행 편집')).toBeNull();
  click('여행 나가기');
  const confirm = await screen.findByTestId('trip-leave-confirm');
  expect(api.leaveTrip).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/trips'));
  expect(api.leaveTrip).toHaveBeenCalledWith('t');
});

it.each([true, false])('편집자와 소유자 중 소유자만 삭제한다 (소유자 %s)', async (isOwner) => {
  render(
    <TripActions tripId="t" isOwner={isOwner} canLeave={!isOwner} canEdit menuOnEdit={vi.fn()} />,
  );
  click('여행 메뉴');
  await screen.findByText('여행 편집');
  expect(!!screen.queryByText('여행 삭제')).toBe(isOwner);
  expect(!!screen.queryByText('여행 나가기')).toBe(!isOwner);
});

it('읽기 전용 파일은 업로드와 삭제를 숨긴다', async () => {
  api.listAttachments.mockResolvedValue([
    { attachment_id: 'f', original_filename: '여행.pdf', byte_size: 100 },
  ]);
  render(<TripAttachments tripId="t" readOnly />);
  expect(screen.queryByTestId('attachment-input')).toBeNull();
  fireEvent.click(screen.getByTestId('trip-attachment-toggle'));
  await screen.findByText('여행.pdf');
  expect(screen.queryByRole('button', { name: '삭제' })).toBeNull();
});

const pending = {
  ...member,
  user_id: null,
  joined_at: null,
  invited_nickname: null,
  invited_email: 'waiting@example.com',
};

it('같은 이메일은 중복 초대하지 않고 대기 건만 재발급하고 새 목록을 받는다', async () => {
  const changed = vi.fn();
  render(<TripCompanions tripId="t" companions={[pending]} isOwner onChanged={changed} />);
  expect(screen.queryByText('역할 변경')).toBeNull();
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'Waiting@example.com' } });
  click('초대');
  expect(api.inviteMember).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('초대 대기 중');
  click('초대 메일 재발급');
  await screen.findByText(/초대 메일을 재발급했습니다/);
  expect(api.reissueEmailInvite).toHaveBeenCalledExactlyOnceWith('t', 'c');
  expect(api.removeMember).not.toHaveBeenCalled();
  expect(changed).toHaveBeenCalledTimes(1);
});

it('메일 재발급 실패 시 대기 건을 보존하고 재시도를 허용한다', async () => {
  const changed = vi.fn();
  api.reissueEmailInvite.mockRejectedValueOnce(new Error('network'));
  render(<TripCompanions tripId="t" companions={[pending]} isOwner onChanged={changed} />);
  click('초대 메일 재발급');
  expect(await screen.findByRole('alert')).toHaveTextContent('재발급하지 못했습니다');
  expect(changed).not.toHaveBeenCalled();
  expect(api.removeMember).not.toHaveBeenCalled();
  click('초대 메일 재발급');
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
});

it('대기 초대도 소유자 외에는 재발급·취소할 수 없다', () => {
  render(<TripCompanions tripId="t" companions={[pending]} isOwner={false} onChanged={vi.fn()} />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('첫 50건이 지난 여행이어도 더 보기로 다음 페이지의 예정 동행과 기존 일정을 찾는다', async () => {
  const past = Array.from({ length: 50 }, (_, index) => ({
    ...owned,
    trip_id: String(index),
    title: '지난 여행 ' + index,
    start_date: '2020-02-02',
    end_date: '2020-02-02',
  }));
  api.get.mockResolvedValue({ days: [] });
  api.listPage
    .mockResolvedValueOnce({ items: past, has_more: true, cursor: 'after-50' })
    .mockResolvedValueOnce({ items: [joined], has_more: false, cursor: null });
  render(<TripDashboard />);
  fireEvent.click(await screen.findByRole('button', { name: '여행 더 보기' }));
  await screen.findByText('서울');
  expect(screen.getByText('동행')).toBeVisible();
  expect(api.listPage).toHaveBeenLastCalledWith({
    bucket: 'all',
    scope: 'all',
    cursor: 'after-50',
    limit: 50,
  });
  expect(screen.queryByText('여행 더 보기')).toBeNull();
  expect(api.get).toHaveBeenCalledTimes(51);
  fireEvent.click(screen.getByRole('button', { name: /^과거/ }));
  expect(screen.getByText('지난 여행 49')).toBeVisible();
  expect(screen.getAllByRole('heading', { name: /지난 여행 / })).toHaveLength(50);
});

it('더 보기 실패 시 앞 페이지를 보존하고 동일 커서로 재시도하며 중복을 제거한다', async () => {
  api.get.mockResolvedValue({ days: [] });
  api.listPage
    .mockResolvedValueOnce({ items: [], has_more: false, cursor: null })
    .mockResolvedValueOnce({ items: [joined], has_more: true, cursor: 'more' })
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce({
      items: [joined, { ...joined, trip_id: 'j2', title: '경주' }],
      has_more: false,
      cursor: null,
    });
  render(<TripDashboard />);
  await screen.findByText('아직 여행이 없습니다.');
  click('동행 여행');
  await screen.findByText('서울');
  click('여행 더 보기');
  expect(await screen.findByRole('alert')).toHaveTextContent('다음 여행을 불러오지 못했습니다.');
  expect(screen.getByText('서울')).toBeVisible();
  click('여행 더 보기');
  await screen.findByText('경주');
  expect(screen.getAllByText('서울')).toHaveLength(1);
  expect(api.listPage).toHaveBeenLastCalledWith({
    bucket: 'all',
    scope: 'joined',
    cursor: 'more',
    limit: 50,
  });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('더 보기 도중 소유 범위가 바뀌면 다음 페이지와 커서를 버린다', async () => {
  let resolve!: (items: unknown) => void;
  api.get.mockResolvedValue({ days: [] });
  api.listPage
    .mockResolvedValueOnce({ items: [owned], has_more: true, cursor: 'more' })
    .mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    )
    .mockResolvedValueOnce({ items: [joined], has_more: false, cursor: null });
  render(<TripDashboard />);
  await screen.findByText('제주');
  click('여행 더 보기');
  click('동행 여행');
  await screen.findByText('서울');
  await act(async () => resolve({ items: [owned], has_more: true, cursor: 'other' }));
  expect(screen.queryByText('제주')).toBeNull();
  expect(screen.queryByText('여행 더 보기')).toBeNull();
  expect(api.listPage).toHaveBeenLastCalledWith({
    bucket: 'all',
    scope: 'joined',
    cursor: undefined,
    limit: 50,
  });
});
