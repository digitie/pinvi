import Consents from '../app/(app)/settings/consents';
import { type ReactElement } from 'react';
import { Linking } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '@pinvi/api-client';
import Dsr from '../app/(app)/settings/dsr';
import Legal from '../app/(app)/settings/legal';
import Moderation from '../app/(app)/settings/moderation';
import Withdrawal from '../app/(app)/settings/withdrawal';

const { user, me, auth, logout, replace } = vi.hoisted(() => ({
  user: {
    listDsrRequests: vi.fn(),
    getConsents: vi.fn(),
    createDsrRequest: vi.fn(),
    withdrawDsrRequest: vi.fn(),
    listContentReports: vi.fn(),
    createContentReport: vi.fn(),
    appealContentReport: vi.fn(),
    deleteMe: vi.fn(),
  },
  me: vi.fn(),
  auth: vi.fn(),
  logout: vi.fn(),
  replace: vi.fn(),
}));
vi.mock('../lib/api', () => ({ api: { user, auth: { me } } }));
vi.mock('../lib/auth', () => ({ useAuth: auth }));
vi.mock('../lib/accountWeb', () => ({ accountWebOrigin: () => 'https://web.example' }));
vi.mock('expo-router', () => ({ useRouter: () => ({ replace }) }));
const account = { user_id: 'me', email: 'me@example.com' };
const id = 'b3ba3fc7-8367-4d7b-9b95-38eb6b47c328';
function mount(element: ReactElement) {
  const client = new QueryClient();
  const view = (child: ReactElement) => (
    <QueryClientProvider client={client}>{child}</QueryClientProvider>
  );
  const rendered = render(view(element));
  return (next: ReactElement) => rendered.rerender(view(next));
}
function press(label: string) {
  fireEvent.click(screen.getByText(label));
}
function input(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
beforeEach(() => {
  vi.resetAllMocks();
  auth.mockReturnValue({ user: account, logout });
  me.mockResolvedValue(account);
  user.listDsrRequests.mockResolvedValue({ items: [] });
  user.listContentReports.mockResolvedValue({ items: [] });
});
afterEach(() => vi.restoreAllMocks());

it('DSR 기간을 검증하고 빈 필드를 빼고 접수한 뒤 다시 조회한다', async () => {
  user.createDsrRequest.mockResolvedValue({ request_id: id });
  mount(<Dsr />);
  press('열람');
  press('정정');
  press('선택 완료');
  press('프로필 정보');
  press('여행 기록');
  press('선택 완료');
  input('요약', ' 정정 요청 ');
  fireEvent.click(screen.getByLabelText('요청 목록'));
  await screen.findByText('접수한 요청이 없습니다.');
  press('새 요청');
  expect((screen.getByLabelText('요약') as HTMLInputElement).value).toBe(' 정정 요청 ');
  input('대상 기간 시작(선택)', '2026-02-29');
  press('요청 제출');
  expect(user.createDsrRequest).not.toHaveBeenCalled();
  input('대상 기간 시작(선택)', '2026-02-01');
  press('요청 제출');
  await screen.findByText(/요청을 접수했습니다/);
  expect(user.createDsrRequest).toHaveBeenCalledWith({
    request_type: 'correction',
    request_summary: '정정 요청',
    request_details: { scope: 'trips', period_from: '2026-02-01' },
  });
  expect(user.listDsrRequests).toHaveBeenCalledTimes(2);
});
it('진행 중인 요청만 확인 후 철회한다', async () => {
  const row = {
    request_id: id,
    request_type: 'access',
    request_summary: '열람 요청',
    status: 'processing',
    due_at: '2026-12-31',
  };
  user.listDsrRequests.mockResolvedValueOnce({
    items: [row, { ...row, request_id: 'done', status: 'completed' }],
  });
  mount(<Dsr />);
  fireEvent.click(screen.getByLabelText('요청 목록'));
  await screen.findByText('철회');
  press('철회');
  press('취소');
  expect(user.withdrawDsrRequest).not.toHaveBeenCalled();
  press('철회');
  press('철회 확정');
  await screen.findByText(/철회했습니다/);
  expect(user.withdrawDsrRequest).toHaveBeenCalledWith(id, { reason: '사용자 self-service 철회' });
});
it('신고 대상 변경 시 이전 증빙 필드를 제거하고 UUID와 링크를 검증한다', async () => {
  user.createContentReport.mockResolvedValue({ report_id: id });
  mount(<Moderation />);
  await screen.findByText('접수한 신고가 없습니다.');
  press('새 신고');
  press('선택 안 함');
  press('제목');
  press('선택 완료');
  press('여행');
  press('댓글');
  press('선택 완료');
  input('대상 ID', 'bad');
  input('신고 내용', ' 내용 ');
  press('신고 접수');
  expect(user.createContentReport).not.toHaveBeenCalled();
  input('대상 ID', id);
  input('관련 링크(선택)', 'file:///private');
  press('신고 접수');
  expect(user.createContentReport).not.toHaveBeenCalled();
  input('관련 링크(선택)', 'https://example.org');
  press('신고 접수');
  await screen.findByText(/신고를 접수했습니다/);
  expect(user.createContentReport).toHaveBeenCalledWith({
    target_type: 'comment',
    target_id: id,
    reason_code: 'privacy',
    reason_text: '내용',
    evidence: { source: 'user_report', url: 'https://example.org' },
  });
  expect(user.listContentReports).toHaveBeenCalledTimes(2);
});
it('반려된 신고에만 이의제기하고 빈 사유를 막는다', async () => {
  const report = {
    report_id: id,
    target_id: id,
    target_type: 'trip',
    reason_code: 'spam',
    created_at: '2026-12-01',
    status: 'rejected',
  };
  user.listContentReports.mockResolvedValueOnce({
    items: [report, { ...report, report_id: 'other', status: 'reviewing' }],
  });
  user.appealContentReport.mockResolvedValue(report);
  mount(<Moderation />);
  await screen.findByText('이의제기');
  press('이의제기');
  press('이의제기 제출');
  expect(user.appealContentReport).not.toHaveBeenCalled();
  input('이의제기 사유', ' 재검토 ');
  press('이의제기 제출');
  await screen.findByText(/이의제기를 제출했습니다/);
  expect(user.appealContentReport).toHaveBeenCalledWith(id, { appeal_reason: '재검토' });
});
it('계정 변경 시 폼과 기존 요청을 지우고 새로 조회한다', async () => {
  user.listDsrRequests.mockRejectedValueOnce(new Error('network'));
  const rerender = mount(<Dsr />);
  fireEvent.click(screen.getByLabelText('요청 목록'));
  await screen.findByText('다시 시도');
  press('다시 시도');
  await screen.findByText('접수한 요청이 없습니다.');
  press('새 요청');
  input('요약', '비공개');
  auth.mockReturnValue({ user: { user_id: 'other' }, logout });
  rerender(<Dsr />);
  expect(screen.queryByDisplayValue('비공개')).toBeNull();
  expect(user.listDsrRequests).toHaveBeenCalledTimes(3);
});
it('웹 약관 다섯 문서와 탈퇴 안내의 개인정보 링크를 연다', async () => {
  const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const rerender = mount(<Legal />);
  for (const button of screen.getAllByRole('link')) fireEvent.click(button);
  await waitFor(() => expect(open).toHaveBeenCalledTimes(5));
  expect(open.mock.calls.map((call) => call[0])).toEqual(
    ['terms-of-service', 'privacy-policy', 'lbs-terms', 'location-consent', 'data-sources'].map(
      (slug) => 'https://web.example/legal/' + slug,
    ),
  );
  rerender(<Withdrawal />);
  press('개인정보 보관 및 파기 기준 보기');
  await waitFor(() => expect(open).toHaveBeenCalledTimes(6));
  expect(open).toHaveBeenLastCalledWith('https://web.example/legal/privacy-policy');
});
async function review() {
  mount(<Withdrawal />);
  input('탈퇴 확인 문구', '회원 탈퇴 ');
  press('탈퇴 신청 계속하기');
  expect(me).not.toHaveBeenCalled();
  input('탈퇴 확인 문구', '회원 탈퇴');
  press('탈퇴 신청 계속하기');
  await screen.findByText(/me@example.com/);
  expect(user.deleteMe).not.toHaveBeenCalled();
}
it('탈퇴 취소 후에는 신청하지 않는다', async () => {
  await review();
  press('취소');
  expect(user.deleteMe).not.toHaveBeenCalled();
});
it.each([{ user_id: 'changed' }, { email: 'changed@example.com' }])(
  '계정 변경 시 탈퇴를 중단한다 %o',
  async (change) => {
    await review();
    me.mockResolvedValueOnce({ ...account, ...change });
    press('회원 탈퇴 신청 확정');
    await screen.findByText(/로그인 계정이 변경/);
    expect(user.deleteMe).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  },
);
it.each([403, 409])('탈퇴 거부 시 세션을 유지한다 %i', async (status) => {
  user.deleteMe.mockRejectedValue(new ApiError('error', 'raw', status));
  await review();
  press('회원 탈퇴 신청 확정');
  await screen.findByText(status === 403 ? /관리자 권한/ : /이미 탈퇴/);
  expect(logout).not.toHaveBeenCalled();
});
it('탈퇴 재확인과 신청 성공 후 한 번만 세션을 종료한다', async () => {
  await review();
  press('회원 탈퇴 신청 확정');
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  expect(me).toHaveBeenCalledTimes(2);
  expect(user.deleteMe).toHaveBeenCalledTimes(1);
  expect(logout).toHaveBeenCalledTimes(1);
});

it('필수 동의 전문은 해당 약관을 열고 선택 동의에는 전문 링크를 붙이지 않는다', async () => {
  const open = vi.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  user.getConsents.mockResolvedValue([]);
  mount(<Consents />);
  const links = await screen.findAllByText('전문 보기');
  expect(links).toHaveLength(4);
  for (const link of links) fireEvent.click(link);
  await waitFor(() => expect(open).toHaveBeenCalledTimes(4));
  expect(open.mock.calls.map(([url]) => url)).toEqual(
    ['terms-of-service', 'privacy-policy', 'lbs-terms', 'location-consent'].map(
      (slug) => 'https://web.example/legal/' + slug,
    ),
  );
});
