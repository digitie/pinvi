import type { AuthUser } from '@pinvi/schemas';

export const withdrawalPhrase = '회원 탈퇴';
export type WithdrawalAccount = Pick<AuthUser, 'user_id' | 'email'>;
export function sameWithdrawalAccount(before: WithdrawalAccount, after: WithdrawalAccount) {
  return before.user_id === after.user_id && before.email === after.email;
}
export function withdrawalFailure(status?: number) {
  if (status === 403)
    return '관리자 권한이 있는 계정은 탈퇴할 수 없습니다. 관리자에게 문의해 주세요.';
  if (status === 409) return '이미 탈퇴 신청이 접수된 계정입니다.';
  return '탈퇴 신청 결과를 확인하지 못했습니다. 로그인 상태를 확인한 뒤 다시 시도해 주세요.';
}
