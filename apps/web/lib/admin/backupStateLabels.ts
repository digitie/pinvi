import type { BackupStateLabel } from '@kor-travel/ui/backup-restore';
import type { AdminBackupRecord } from '@pinvi/schemas';

type BackupState = AdminBackupRecord['state'];

/**
 * `/admin/backup`의 백업 상태 표기 — PinVi가 정한 표 하나(T-BACKUP-STATE-LABELS, 소유자 결정 2026-12-18).
 *
 * - 데이터·필터 `<option value>`·testid·e2e `selectOption`은 영어 엔진 값(`verified`·`available`·`unreadable`) 그대로다.
 * - 화면 표시는 UI 언어(한국어)로 이 표에서만 바꾼다. 상태 필터 option과 `BackupHistoryTable stateLabels`(정렬도 보이는
 *   이름으로 한다)가 같은 표를 쓴다 — common 기본 `BACKUP_STATE_LABELS` 문구가 바뀌어도 PinVi 화면·e2e는 그대로다.
 *   (common `docs/architecture/consumers.md` §13 PinVi 행 문구 갱신은 common 쪽 할 일로 따로 기록.)
 * - 키는 schema enum과 1:1이다(`satisfies Record<BackupState, …>`) — 엔진이 상태를 더하면 여기서 타입 오류가 난다.
 */
export const PINVI_BACKUP_STATE_LABELS = {
  verified: { label: '검증됨', tone: 'ok' },
  available: { label: '사용 가능', tone: 'neutral' },
  unreadable: { label: '읽을 수 없음', tone: 'error' },
} as const satisfies Record<BackupState, BackupStateLabel>;

/** 상태 필터에 보이는 순서(엔진 값). */
export const BACKUP_STATE_FILTER_ORDER = ['verified', 'available', 'unreadable'] as const satisfies readonly BackupState[];

export const backupStateFilterOptions = BACKUP_STATE_FILTER_ORDER.map((state) => ({
  value: state,
  label: PINVI_BACKUP_STATE_LABELS[state].label,
}));
