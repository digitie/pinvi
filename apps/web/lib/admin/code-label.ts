import { STATUS_LABELS, statusLabel } from '@/lib/admin/status-label';

/** 공용 어휘에 없거나 PinVi 화면에서 뜻이 다른 코드. */
const PINVI_LABELS: Readonly<Record<string, string>> = {
  received: '접수',
  identity_check: '본인 확인',
  processing: '처리중',
  withdrawn: '철회됨',
  access: '열람',
  correction: '정정',
  delete: '삭제',
  suspend: '처리 정지',
  detected: '발견',
  triage: '분류중',
  notification_decision: '통지 판단',
  reported: '신고함',
  closed: '종결',
  low: '낮음',
  medium: '보통',
  high: '높음',
  info: '정보',
  warning: '주의',
  warn: '주의',
  reviewing: '검토중',
  taken_down: '내림',
  appealed: '이의 제기',
  restored: '복구됨',
  trip: '여행',
  comment: '댓글',
  attachment: '첨부',
  share_link: '공유 링크',
  private: '비공개',
  unlisted: '링크 공개',
  public: '공개',
  observed: '관찰',
  pending_verification: '인증 대기',
  pending_profile: '프로필 대기',
  pending_delete: '삭제 대기',
  user: '사용자',
  admin: '관리자',
  operator: '운영자',
  cpo: '개인정보 보호책임자',
};

/** 관리 화면에 보이는 코드의 이름. 고르는 칸과 표가 같은 말을 쓴다. 모르는 코드는 원문이다. */
export function codeLabel(value: string): string {
  const key = value.toLowerCase();
  if (Object.hasOwn(PINVI_LABELS, key)) return PINVI_LABELS[key]!;
  return key in STATUS_LABELS ? statusLabel(value) : value;
}

/** 정보주체 요청과 보안 사고의 `next_action`. 상태 이름과 겹치는 코드가 있어 따로 둔다. */
const NEXT_ACTION_LABELS: Readonly<Record<string, string>> = {
  triage: '분류',
  notification_decision: '통지 판단',
  notify_subjects: '정보주체 통지',
  report_external: '기관 신고',
  close: '종결',
  identity_check: '본인 확인',
  process: '처리',
  reject_or_verify: '본인 확인 또는 거절',
  complete_or_reject: '완료 또는 거절',
  review: '검토',
  none: '없음',
};

export function nextActionLabel(value: string): string {
  return Object.hasOwn(NEXT_ACTION_LABELS, value) ? NEXT_ACTION_LABELS[value]! : value;
}
