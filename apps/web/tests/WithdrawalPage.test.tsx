import type { AnchorHTMLAttributes } from 'react';
import { ApiError } from '@pinvi/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import WithdrawalPage from '@/app/(app)/settings/withdrawal/page';
import { mapSession } from '@/lib/mapSession';

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  deleteMe: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  fetch: vi.fn(),
}));

// 실제 클라이언트·라우터를 만들지 않고 네트워크 요청도 차단한다.
vi.mock('@/lib/api', () => ({ apiClient: {} }));
vi.mock('@pinvi/api-client', () => ({
  ApiError: class extends Error {
    constructor(
      _code: string,
      message: string,
      public status: number,
    ) {
      super(message);
    }
  },
  authApi: () => ({ me: mocks.me }),
  userApi: () => ({ deleteMe: mocks.deleteMe }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => mocks }));
vi.mock('next/link', () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

const account = { user_id: 'first', email: 'first@example.com' };
const input = () => screen.getByRole('textbox', { name: '탈퇴 확인 문구' });
const review = () => screen.getByRole('button', { name: '탈퇴 신청 계속하기' });
const confirm = () => screen.getByRole('button', { name: '회원 탈퇴 신청 확정' });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.me.mockResolvedValue(account);
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(mocks.fetch).not.toHaveBeenCalled();
});

async function openConfirmation() {
  render(<WithdrawalPage />);
  fireEvent.change(input(), { target: { value: '회원 탈퇴' } });
  fireEvent.click(review());
  return screen.findByRole('alertdialog');
}

it('정확한 문구를 입력하기 전에는 진행할 수 없고 입력만으로 신청되지 않는다', () => {
  render(<WithdrawalPage />);
  expect(screen.getByRole('link', { name: '내 정보로 돌아가기' })).toHaveAttribute(
    'href',
    '/settings',
  );
  expect(screen.getByText(/30일의 복구 유예/)).toBeVisible();
  expect(review()).toBeDisabled();
  for (const value of ['탈퇴', '회원탈퇴', '회원 탈퇴 ']) {
    fireEvent.change(input(), { target: { value } });
    expect(review()).toBeDisabled();
  }
  fireEvent.change(input(), { target: { value: '회원 탈퇴' } });
  expect(review()).toBeEnabled();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(mocks.me).not.toHaveBeenCalled();
  expect(mocks.deleteMe).not.toHaveBeenCalled();
});

it('계정과 위험을 다시 표시하고 취소하면 탈퇴 요청을 보내지 않는다', async () => {
  const dialog = await openConfirmation();
  expect(dialog).toHaveAccessibleDescription(/first@example\.com/);
  expect(confirm()).toHaveClass('bg-error-text');
  const cancel = within(dialog).getByRole('button', { name: '취소' });
  await waitFor(() => expect(cancel).toHaveFocus());
  fireEvent.click(cancel);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(mocks.deleteMe).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it('계정 조회에 실패하면 최종 확인을 열지 않는다', async () => {
  mocks.me.mockRejectedValueOnce(new Error('offline'));
  render(<WithdrawalPage />);
  fireEvent.change(input(), { target: { value: '회원 탈퇴' } });
  fireEvent.click(review());
  expect(await screen.findByRole('alert')).toHaveTextContent('계정을 확인하지 못했습니다');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(mocks.deleteMe).not.toHaveBeenCalled();
});

it('확인 중 로그인 계정이 바뀌면 문구를 지우고 신청을 중단한다', async () => {
  await openConfirmation();
  mocks.me.mockResolvedValueOnce({ user_id: 'second', email: 'second@example.com' });
  fireEvent.click(confirm());
  expect(await screen.findByRole('alert')).toHaveTextContent('로그인 계정이 변경');
  expect(input()).toHaveValue('');
  expect(review()).toBeDisabled();
  expect(mocks.deleteMe).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it('최종 확인 뒤 한 번만 요청하고 성공 응답을 받은 후에만 로그인 화면으로 이동한다', async () => {
  mapSession.camera = { center: [127, 37], zoom: 15 };
  let finish!: () => void;
  mocks.deleteMe.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  await openConfirmation();
  expect(mocks.deleteMe).not.toHaveBeenCalled();
  fireEvent.click(confirm());
  fireEvent.click(confirm());
  await waitFor(() => expect(mocks.deleteMe).toHaveBeenCalledTimes(1));
  expect(confirm()).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByRole('button', { name: '취소' })).toBeDisabled();
  expect(mocks.replace).not.toHaveBeenCalled();
  finish();
  await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/login'));
  // 다음 사람에게 앞사람이 보던 지도를 보이지 않는다.
  expect(mapSession.camera).toBeNull();
  expect(mocks.refresh).toHaveBeenCalledTimes(1);
  expect(mocks.deleteMe).toHaveBeenCalledTimes(1);
  expect(screen.getByText('회원 탈퇴 신청이 접수되었습니다.')).toBeVisible();
});

it('실패하면 로그인 화면으로 이동하지 않고 재시도 전에 다시 확인한다', async () => {
  mocks.deleteMe.mockRejectedValueOnce(new Error('offline'));
  await openConfirmation();
  fireEvent.click(confirm());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    '탈퇴 신청 결과를 확인하지 못했습니다',
  );
  expect(mocks.replace).not.toHaveBeenCalled();
  fireEvent.click(review());
  expect(await screen.findByRole('alertdialog')).toHaveTextContent(account.email);
  expect(mocks.deleteMe).toHaveBeenCalledTimes(1);
});

it('최종 계정 확인에 실패하면 탈퇴 요청을 보내지 않는다', async () => {
  await openConfirmation();
  mocks.me.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(confirm());
  expect(await screen.findByRole('alert')).toHaveTextContent('탈퇴 신청을 중단했습니다');
  expect(mocks.deleteMe).not.toHaveBeenCalled();
  expect(mocks.replace).not.toHaveBeenCalled();
});

it.each([
  [403, '관리자 권한이 있는 계정은 탈퇴할 수 없습니다'],
  [409, '이미 탈퇴 신청이 접수된 계정입니다'],
] as const)('탈퇴가 거부되면 내부 오류 대신 안내를 표시한다 (%i)', async (status, message) => {
  mocks.deleteMe.mockRejectedValueOnce(new ApiError('DENIED', '내부 오류', status));
  await openConfirmation();
  fireEvent.click(confirm());
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(message);
  expect(alert).not.toHaveTextContent('내부 오류');
  expect(mocks.replace).not.toHaveBeenCalled();
});
