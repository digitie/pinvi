import type { DsrRequestRecord, DsrRequestType } from '@pinvi/schemas';

export const REQUEST_TYPE_OPTIONS: { value: DsrRequestType; label: string }[] = [
  { value: 'access', label: '열람' },
  { value: 'correction', label: '정정' },
  { value: 'delete', label: '삭제' },
  { value: 'suspend', label: '처리정지' },
];

export const REQUEST_TYPE_LABEL = Object.fromEntries(
  REQUEST_TYPE_OPTIONS.map(({ value, label }) => [value, label]),
) as Record<DsrRequestType, string>;

export const DSR_STATUS_LABEL: Record<DsrRequestRecord['status'], string> = {
  received: '접수',
  identity_check: '본인 확인 중',
  processing: '처리 중',
  completed: '완료',
  rejected: '거절',
  withdrawn: '철회',
};

export const OPEN_STATUSES = new Set(['received', 'identity_check', 'processing']);

/**
 * 요청 대상 범위 — 서버 스키마(`request_details`)는 자유형 record라 프런트가 계약을 정한다.
 * 예약 키 `withdrawal`/`processing`은 서버가 같은 bag에 병합하므로 여기서 절대 쓰지 않는다.
 */
export const DSR_SCOPES: { value: string; label: string }[] = [
  { value: 'profile', label: '프로필 정보' },
  { value: 'location_audit', label: '위치 접근 로그' },
  { value: 'trips', label: '여행 기록' },
  { value: 'attachments', label: '첨부 파일' },
  { value: 'all', label: '전체' },
];

/** 빈 값은 넣지 않는다 — 서버가 키 유무로 범위를 판단한다. */
export function buildDsrRequestDetails(input: {
  scope: string;
  periodFrom: string;
  periodTo: string;
  note: string;
}): Record<string, unknown> {
  return {
    scope: input.scope,
    ...(input.periodFrom ? { period_from: input.periodFrom } : {}),
    ...(input.periodTo ? { period_to: input.periodTo } : {}),
    ...(input.note.trim() ? { note: input.note.trim() } : {}),
  };
}

function isCalendarDate(value: string) {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function dsrPeriodError(from: string, to: string) {
  if (!isCalendarDate(from) || !isCalendarDate(to))
    return '날짜를 YYYY-MM-DD 형식으로 정확히 입력하세요.';
  if (from && to && from > to) return '종료일은 시작일보다 빠를 수 없습니다.';
  return null;
}
