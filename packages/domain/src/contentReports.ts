import type {
  ContentReportReasonCode,
  ContentReportRecord,
  ContentReportTargetType,
} from '@pinvi/schemas';

export const TARGET_OPTIONS: { value: ContentReportTargetType; label: string }[] = [
  { value: 'trip', label: '여행' },
  { value: 'comment', label: '댓글' },
  { value: 'attachment', label: '첨부' },
  { value: 'share_link', label: '공유 링크' },
];

export const REASON_OPTIONS: { value: ContentReportReasonCode; label: string }[] = [
  { value: 'spam', label: '스팸' },
  { value: 'harassment', label: '괴롭힘' },
  { value: 'privacy', label: '개인정보' },
  { value: 'illegal', label: '불법 콘텐츠' },
  { value: 'safety', label: '안전 위험' },
  { value: 'other', label: '기타' },
];

export const TARGET_LABEL = Object.fromEntries(
  TARGET_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<ContentReportTargetType, string>;

export const REASON_LABEL = Object.fromEntries(
  REASON_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<ContentReportReasonCode, string>;

export const REPORT_STATUS_LABEL: Record<ContentReportRecord['status'], string> = {
  received: '접수',
  reviewing: '검토 중',
  hidden: '숨김',
  taken_down: '내림',
  rejected: '반려',
  appealed: '이의 제기',
  restored: '복구',
};

export const APPEALABLE = new Set(['hidden', 'taken_down', 'rejected']);

/**
 * 증빙 정보 — 서버 스키마(`evidence`)는 자유형 record라 프런트가 계약을 정한다.
 * 일반 사용자에게 JSON 문법을 요구하지 않고 선택 입력 3개로 받아 조립한다(T-316).
 */
export const EVIDENCE_FIELDS: Record<string, { value: string; label: string }[]> = {
  trip: [
    { value: 'title', label: '제목' },
    { value: 'description', label: '설명' },
    { value: 'memo', label: '메모' },
  ],
  comment: [{ value: 'body', label: '댓글 본문' }],
  attachment: [
    { value: 'filename', label: '파일명' },
    { value: 'description', label: '설명' },
  ],
  share_link: [{ value: 'link', label: '공유 링크' }],
};

export function buildReportEvidence(input: {
  field: string;
  url: string;
  note: string;
}): Record<string, unknown> {
  return {
    source: 'user_report',
    ...(input.field ? { field: input.field } : {}),
    ...(input.url.trim() ? { url: input.url.trim() } : {}),
    ...(input.note.trim() ? { note: input.note.trim() } : {}),
  };
}
