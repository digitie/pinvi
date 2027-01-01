import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { TripSharing } from '@/components/trips/TripSharing';

const api = vi.hoisted(() => ({
  listJoinInvites: vi.fn(),
  createJoinInvite: vi.fn(),
  revokeJoinInvite: vi.fn(),
  decideJoinRequest: vi.fn(),
}));
const copy = vi.hoisted(() => vi.fn());
vi.mock('@kor-travel/ui/share-text', () => ({ copyText: copy }));
vi.mock('@pinvi/api-client', async (original) => ({
  ...(await original<typeof import('@pinvi/api-client')>()),
  tripApi: () => api,
}));
vi.mock('@/lib/api', () => ({ apiClient: {} }));

const tripId = 'trip';
const url = 'https://example.com/join/trip/new';
const invite = {
  invite_id: 'abc',
  role: 'viewer',
  mode: 'group',
  max_uses: 5,
  used_count: 2,
  expires_at: '2099-01-01T00:00:00Z',
  revoked_at: null,
  email: null,
  email_bound: false,
};
const request = {
  request_id: 'r',
  nickname: '민지',
  role: 'viewer',
  invite_id: 'abc',
  created_at: '2026-01-01T00:00:00Z',
};
const changed = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  api.listJoinInvites.mockResolvedValue({ invites: [invite], requests: [] });
  api.createJoinInvite.mockResolvedValue({ ...invite, url });
});

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}
function open() {
  render(<TripSharing tripId={tripId} shareLinks={[]} onChanged={changed} />);
  expect(api.listJoinInvites).not.toHaveBeenCalled();
  click('동행 초대');
}

it('일정 공유와 분리해 일대일 보기·댓글 7일로 발급하고 주소를 한 번만 표시한다', async () => {
  open();
  expect(screen.queryByText('공동 소유자')).toBeNull();
  fireEvent.change(screen.getByLabelText('인증 이메일(선택)'), {
    target: { value: 'user@example.com' },
  });
  click('초대 링크 만들기');
  await screen.findByDisplayValue(url);
  expect(api.createJoinInvite).toHaveBeenCalledWith(tripId, {
    mode: 'single',
    role: 'viewer',
    expires_in_days: 7,
    max_uses: 1,
    email: 'user@example.com',
  });
  copy.mockResolvedValue(true);
  click('초대 링크 복사');
  await screen.findByText('복사했습니다.');
  expect(copy).toHaveBeenCalledWith(url);
  click('일정 공유');
  click('동행 초대');
  await screen.findByText(/남은 인원 3명/);
  expect(screen.queryByDisplayValue(url)).toBeNull();
});

it('단체 전환 시 이메일을 빼고 기간과 인원 상한을 지킨다', async () => {
  open();
  fireEvent.change(screen.getByLabelText('인증 이메일(선택)'), {
    target: { value: 'user@example.com' },
  });
  fireEvent.change(screen.getByLabelText('초대 방식'), { target: { value: 'group' } });
  fireEvent.change(screen.getByLabelText('동행 권한'), { target: { value: 'editor' } });
  const limit = screen.getByLabelText('모집 인원(명)');
  const days = screen.getByLabelText('유효 기간(일)');
  fireEvent.change(limit, { target: { value: '51' } });
  fireEvent.change(days, { target: { value: '31' } });
  click('초대 링크 만들기');
  expect(api.createJoinInvite).not.toHaveBeenCalled();
  expect(limit).toBeInvalid();
  expect(days).toBeInvalid();
  fireEvent.change(limit, { target: { value: '50' } });
  fireEvent.change(days, { target: { value: '30' } });
  click('초대 링크 만들기');
  await screen.findByDisplayValue(url);
  expect(api.createJoinInvite).toHaveBeenCalledWith(tripId, {
    mode: 'group',
    role: 'editor',
    expires_in_days: 30,
    max_uses: 50,
  });
});

it.each([
  ['승인', 'approve'],
  ['거절', 'decline'],
])('단체 참여 요청 %s 후 목록을 다시 읽는다', async (label, decision) => {
  api.listJoinInvites.mockResolvedValueOnce({ invites: [invite], requests: [request] });
  open();
  await screen.findByText('민지');
  click(label);
  await screen.findByText('대기 중인 요청이 없습니다.');
  expect(api.decideJoinRequest).toHaveBeenCalledWith(tripId, 'r', decision);
  expect(changed).toHaveBeenCalledTimes(decision === 'approve' ? 1 : 0);
});

it('철회 전 확인하고 성공하면 새 주소를 지운다', async () => {
  open();
  click('초대 링크 만들기');
  await screen.findByDisplayValue(url);
  fireEvent.click(await screen.findByRole('button', { name: '링크 철회' }));
  const dialog = await screen.findByRole('alertdialog');
  expect(dialog).toHaveTextContent('기존 동행은 그대로 남습니다.');
  expect(api.revokeJoinInvite).not.toHaveBeenCalled();
  api.listJoinInvites.mockResolvedValue({
    invites: [{ ...invite, revoked_at: '2026-01-01T00:00:00Z' }],
    requests: [],
  });
  fireEvent.click(within(dialog).getByRole('button', { name: '링크 철회' }));
  await screen.findByText(/철회됨/);
  expect(api.revokeJoinInvite).toHaveBeenCalledWith(tripId, 'abc');
  expect(screen.queryByDisplayValue(url)).toBeNull();
  expect(screen.queryByRole('button', { name: '링크 철회' })).toBeNull();
});

it('목록 오류는 재시도할 수 있고 만료 초대는 같은 권한과 인원으로 재발급한다', async () => {
  api.listJoinInvites.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({
    invites: [{ ...invite, expires_at: '2020-01-01T00:00:00Z' }],
    requests: [request],
  });
  open();
  await screen.findByRole('alert');
  click('목록 새로고침');
  await screen.findByText(/만료됨/);
  expect(screen.getByRole('button', { name: '승인' })).toBeDisabled();
  click('7일간 재발급');
  await waitFor(() =>
    expect(api.createJoinInvite).toHaveBeenCalledWith(tripId, {
      mode: 'group',
      role: 'viewer',
      expires_in_days: 7,
      max_uses: 5,
    }),
  );
  await screen.findByDisplayValue(url);
});

it('이메일 지정 링크는 원래 주소가 가려져 있어도 유효한 주소를 다시 입력한 뒤에만 재발급한다', async () => {
  const bound = {
    ...invite,
    mode: 'single',
    email_bound: true,
    max_uses: 1,
    used_count: 0,
    revoked_at: '2026-01-02T00:00:00Z',
  };
  api.listJoinInvites.mockResolvedValueOnce({ invites: [bound], requests: [] });
  open();
  const email = await screen.findByLabelText('초대할 인증 이메일 다시 입력');
  expect(email).toHaveValue('');
  click('7일간 재발급');
  fireEvent.change(email, { target: { value: 'invalid' } });
  click('7일간 재발급');
  expect(api.createJoinInvite).not.toHaveBeenCalled();
  fireEvent.change(email, { target: { value: 'new@example.com' } });
  click('7일간 재발급');
  await screen.findByDisplayValue(url);
  expect(api.createJoinInvite).toHaveBeenCalledExactlyOnceWith(tripId, {
    mode: 'single',
    role: 'viewer',
    max_uses: 1,
    expires_in_days: 7,
    email: 'new@example.com',
  });
});

it('지정한 이메일로 재발급이 실패해도 누구나 쓸 수 있는 주소로 재시도하지 않는다', async () => {
  api.listJoinInvites.mockResolvedValue({
    invites: [
      {
        ...invite,
        mode: 'single',
        email_bound: true,
        email: 'old@example.com',
        max_uses: 1,
        used_count: 1,
      },
    ],
    requests: [],
  });
  api.createJoinInvite.mockRejectedValueOnce(new Error('network'));
  open();
  const email = await screen.findByLabelText('초대할 인증 이메일 다시 입력');
  expect(email).toHaveValue('');
  fireEvent.change(email, { target: { value: 'new@example.com' } });
  click('7일간 재발급');
  await screen.findByRole('alert');
  expect(api.createJoinInvite).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText('새 동행 초대 주소')).toBeNull();
});

it.each(['승인', '거절'])(
  '%s을 시작한 단추만 초점을 유지하고 다른 선택은 잠근다',
  async (label) => {
    const user = userEvent.setup();
    let finish!: () => void;
    api.decideJoinRequest.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    api.listJoinInvites.mockResolvedValueOnce({ invites: [invite], requests: [request] });
    open();
    const button = await screen.findByRole('button', { name: label });
    button.focus();
    await user.keyboard('{Enter}');
    expect(button).toHaveFocus();
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: label === '승인' ? '거절' : '승인' })).toBeDisabled();
    await user.keyboard(' {Enter}');
    fireEvent.click(button);
    expect(api.decideJoinRequest).toHaveBeenCalledTimes(1);
    finish();
    await screen.findByText('대기 중인 요청이 없습니다.');
  },
);

it.each(['초대 링크 만들기', '7일간 재발급'])(
  '%s 진행 중에 키와 폼 재제출을 모두 막는다',
  async (label) => {
    const user = userEvent.setup();
    let finish!: () => void;
    api.createJoinInvite.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ ...invite, url });
      }),
    );
    api.listJoinInvites.mockResolvedValueOnce({
      invites: [{ ...invite, revoked_at: '2026-01-01' }],
      requests: [],
    });
    open();
    await screen.findByText('7일간 재발급');
    const button = screen.getByRole('button', { name: label });
    await user.click(button);
    expect(button).toHaveFocus();
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByRole('button', {
        name: label === '7일간 재발급' ? '초대 링크 만들기' : '7일간 재발급',
      }),
    ).toBeDisabled();
    await user.keyboard('{Enter} ');
    fireEvent.submit(button.closest('form')!);
    expect(api.createJoinInvite).toHaveBeenCalledTimes(1);
    finish();
    await screen.findByDisplayValue(url);
  },
);

it('목록 새로고침 중 다시 누를 수 없고 실패하면 같은 단추에서 재시도한다', async () => {
  const user = userEvent.setup();
  open();
  await screen.findByText('대기 중인 요청이 없습니다.');
  let fail!: () => void;
  api.listJoinInvites.mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = () => reject(new Error('mock'));
    }),
  );
  const button = screen.getByRole('button', { name: '목록 새로고침' });
  await user.click(button);
  expect(button).toHaveFocus();
  expect(button).toBeEnabled();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).toHaveAttribute('aria-busy', 'true');
  await user.keyboard('{Enter} ');
  await user.click(button);
  expect(api.listJoinInvites).toHaveBeenCalledTimes(2);
  fail();
  await screen.findByRole('alert');
  await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
  await user.keyboard('{Enter}');
  await screen.findByText('대기 중인 요청이 없습니다.');
  expect(api.listJoinInvites).toHaveBeenCalledTimes(3);
});

it.each([
  ['동행 권한', 'editor'],
  ['유효 기간(일)', '3'],
  ['초대 방식', 'group'],
])(
  '마지막 칸이 아니어도 바꾼 것(%s)이 있으면 떠나기 전에 묻고, 되돌리면 묻지 않는다',
  (label, value) => {
    open();
    const field = screen.getByLabelText(label) as HTMLInputElement;
    const before = field.value;
    const unsaved = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unsaved()).toBe(false);
    fireEvent.change(field, { target: { value } });
    // 다른 칸을 만졌다 비워도 그대로다.
    if (label !== '초대 방식') {
      const email = screen.getByLabelText('인증 이메일(선택)');
      fireEvent.change(email, { target: { value: 'a' } });
      fireEvent.change(email, { target: { value: '' } });
    }
    expect(unsaved()).toBe(true);
    fireEvent.change(field, { target: { value: before } });
    expect(unsaved()).toBe(false);
  },
);
