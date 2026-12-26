import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AdminBackupRecordSchema } from '@pinvi/schemas';
import { describe, expect, it } from 'vitest';
import {
  BACKUP_STATE_FILTER_ORDER,
  PINVI_BACKUP_STATE_LABELS,
  backupStateFilterOptions,
} from '@/lib/admin/backupStateLabels';

// T-BACKUP-STATE-LABELS(소유자 결정 2026-12-18): 데이터·필터 value는 영어 엔진 값, 표시는 PinVi 표(한국어) 하나.
describe('PINVI_BACKUP_STATE_LABELS', () => {
  it('엔진 상태 enum과 1:1이고 표시는 한국어다', () => {
    const engineStates = [...AdminBackupRecordSchema.shape.state.options].sort();
    expect(Object.keys(PINVI_BACKUP_STATE_LABELS).sort()).toEqual(engineStates);
    expect([...BACKUP_STATE_FILTER_ORDER].sort()).toEqual(engineStates);
    expect(PINVI_BACKUP_STATE_LABELS).toEqual({
      verified: { label: '검증됨', tone: 'ok' },
      available: { label: '사용 가능', tone: 'neutral' },
      unreadable: { label: '읽을 수 없음', tone: 'error' },
    });
  });

  it('필터 option은 value=엔진 값, 글자=같은 표', () => {
    expect(backupStateFilterOptions).toEqual([
      { value: 'verified', label: '검증됨' },
      { value: 'available', label: '사용 가능' },
      { value: 'unreadable', label: '읽을 수 없음' },
    ]);
  });

  it('백업 화면은 필터와 표 모두 이 표를 쓰고 common 기본 표를 직접 읽지 않는다', () => {
    // 표 렌더 경로(BackupHistoryTable)는 common 기본과 문구가 같아 화면 글자만으로는 구별되지 않으므로 연결을 본다.
    // vitest(jsdom)에서는 import.meta.url이 file:가 아니다 — 다른 소스 대조 시험처럼 cwd(apps/web) 기준으로 읽는다.
    const page = readFileSync(join(process.cwd(), 'app/(admin)/admin/backup/page.tsx'), 'utf8');
    expect(page).toContain('stateLabels={PINVI_BACKUP_STATE_LABELS}');
    expect(page).toContain('backupStateFilterOptions.map(');
    expect(page).not.toMatch(/\bBACKUP_STATE_LABELS\b/);
  });
});
