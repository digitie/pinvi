import { describe, expect, it, vi } from 'vitest';
import { RestoreRejectedError, type RestorePlan } from '@kor-travel/ui/backup-restore-model';
import type { AdminBackupRestoreRun } from '@pinvi/schemas';
import { ApiError } from '@pinvi/api-client';
import { createSyncRestoreBridge, toCommonRestoreRun } from '@/lib/admin/backupRestoreBridge';

const plan: RestorePlan = {
  run_id: '20260606003000_abcdef12',
  backup_id: 'pinvi-app-20260606-003000',
  database: 'app schema',
  staging: 'app_restore_20260606003000_abcdef12',
  previous: 'app_previous_20260606003000_abcdef12',
  confirm_phrase: 'RESTORE app FROM pinvi-app-20260606-003000',
  plan_digest: 'd'.repeat(64),
  findings: [],
  steps: ['preflight', 'restoring', 'validating', 'draining', 'switching'],
  notes: [],
  can_run: true,
  current_oid: null,
  dump_sha256: 'b'.repeat(64),
};

const request = {
  backup_id: plan.backup_id,
  run_id: plan.run_id,
  plan_digest: plan.plan_digest,
  confirm: plan.confirm_phrase,
  reason: '스테이징 schema-swap 훈련',
};

function run(phases: AdminBackupRestoreRun['phases']): AdminBackupRestoreRun {
  return {
    restore_id: plan.run_id,
    snapshot_id: plan.backup_id,
    snapshot_path: 'backup://pinvi-app-20260606-003000.dump',
    restore_schema: plan.staging,
    previous_schema: plan.previous,
    status: 'succeeded',
    phases,
    started_at: '2026-06-06T00:31:00+09:00',
    completed_at: '2026-06-06T00:32:00+09:00',
  };
}

describe('backupRestoreBridge', () => {
  it('PinVi 단계를 공용 단계 이름·상태로 옮긴다', () => {
    const converted = toCommonRestoreRun(
      run([
        { name: 'preparing', status: 'success', message: 'checked' },
        { name: 'restoring', status: 'failed', message: 'guard refused' },
        { name: 'validating', status: 'skipped', message: 'restore did not run' },
        { name: 'draining', status: 'pending', message: null },
        { name: 'switching', status: 'running', message: null },
      ]),
      { reason: request.reason, database: plan.database },
    );

    expect(converted.state).toBe('failed');
    expect(converted.phases.map((phase) => [phase.name, phase.status, phase.code])).toEqual([
      ['preflight', 'done', null],
      ['restoring', 'failed', null],
      ['validating', 'done', 'SKIPPED'],
      ['switching', 'running', null],
    ]);
    // 서버의 문장은 화면에 보이지 않는다. 실패한 단계만 정해 둔 글로 알린다.
    expect(converted.phases.map((phase) => phase.message)).toEqual([
      '',
      '이 단계에서 실패했습니다.',
      '',
      '',
    ]);
    expect(converted.staging?.name).toBe(plan.staging);
  });

  it('동기 실행 결과를 run_id로 기억해 첫 조회에서 돌려준다', async () => {
    const onFinished = vi.fn();
    const bridge = createSyncRestoreBridge({
      loadPlan: async () => plan,
      run: async () => run([{ name: 'switching', status: 'success', message: 'switched' }]),
      onFinished,
    });

    await bridge.loadPlan();
    await expect(bridge.execute(request)).resolves.toEqual({ run_id: plan.run_id });
    const loaded = await bridge.loadRun(plan.run_id);
    expect(loaded.state).toBe('done');
    expect(onFinished).toHaveBeenCalledWith(loaded);
  });

  it.each([
    [
      'RESTORE_PLAN_MISMATCH',
      409,
      '계획이 만료됐거나, 백업이나 설정이 바뀌었습니다. (요청 번호 req-1)',
    ],
    ['API_RESTORE_FORBIDDEN', 409, '이 환경에서는 화면으로 복원할 수 없습니다. (요청 번호 req-1)'],
    [
      'BACKUP_SNAPSHOT_UNVERIFIED',
      409,
      '검증되지 않은 백업이라 복원할 수 없습니다. (요청 번호 req-1)',
    ],
    ['SOMETHING_NEW', 422, '서버가 복원 요청을 받지 않았습니다. (요청 번호 req-1)'],
    ['constructor', 400, '서버가 복원 요청을 받지 않았습니다. (요청 번호 req-1)'],
  ])('4xx(%s)는 정해 둔 글로 실행 전 거절한다', async (code, status, message) => {
    const bridge = createSyncRestoreBridge({
      loadPlan: async () => plan,
      run: async () => {
        throw new ApiError(code, '서버 문장', status, undefined, undefined, 'req-1');
      },
    });

    await bridge.loadPlan();
    const error = await bridge.execute(request).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(RestoreRejectedError);
    expect(error).toMatchObject({ code, message });
  });

  it('5xx는 실패 기록으로 남겨 성공으로 표시하지 않는다', async () => {
    const bridge = createSyncRestoreBridge({
      loadPlan: async () => plan,
      run: async () => {
        throw new ApiError('BACKUP_FAILED', '서버 문장', 503, undefined, undefined, 'req-2');
      },
      now: () => new Date('2026-06-06T00:33:00Z'),
    });

    await bridge.loadPlan();
    const { run_id } = await bridge.execute(request);
    const loaded = await bridge.loadRun(run_id);
    expect(loaded.state).toBe('failed');
    expect(loaded.phases[0]).toMatchObject({
      name: 'preflight',
      status: 'failed',
      code: 'BACKUP_FAILED',
      message: '복원이 실패했습니다. 요청 번호로 서버 로그를 확인하세요. (요청 번호 req-2)',
    });
  });

  it('네트워크 실패는 결과 불명으로 그대로 던지고 조회는 성공을 만들지 않는다', async () => {
    const bridge = createSyncRestoreBridge({
      loadPlan: async () => plan,
      run: async () => {
        throw new TypeError('Failed to fetch');
      },
    });

    await bridge.loadPlan();
    await expect(bridge.execute(request)).rejects.toBeInstanceOf(TypeError);
    await expect(bridge.loadRun(plan.run_id)).rejects.toThrow();
  });
});
