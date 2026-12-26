// common `@kor-travel/ui/backup-restore`의 RestoreSwapDialog를 PinVi 스키마 교체 API에 잇는 어댑터.
//
// 공용 대화는 "실행 → run_id 즉시 반환 → 2초 간격 조회" 계약이다. PinVi `POST /admin/backup/restore-hotswap`는
// 스크립트가 끝날 때까지 기다린 뒤 단계 결과를 한 번에 돌려준다(동기). 그래서 실행 응답을 run_id로
// 기억해 두고 첫 조회에서 그대로 돌려준다. 문구·token·권한 판정은 서버가 다시 한다(계획 API).
import {
  RestoreRejectedError,
  type RestoreExecuteRequest,
  type RestorePhase,
  type RestorePhaseName,
  type RestorePlan,
  type RestoreRun,
} from '@kor-travel/ui/backup-restore-model';
import type {
  AdminBackupRestorePhase,
  AdminBackupRestorePlan,
  AdminBackupRestoreRun,
} from '@pinvi/schemas';
import { adminFixedErrorText } from '@/lib/errorText';

/** PinVi 단계 → 공용 단계 이름. */
export const PINVI_RESTORE_PHASE_TO_COMMON: Record<
  AdminBackupRestorePhase['name'],
  RestorePhaseName
> = {
  preparing: 'preflight',
  restoring: 'restoring',
  validating: 'validating',
  draining: 'draining',
  switching: 'switching',
};

/** 화면에 보일 글. 서버가 준 문장은 쓰지 않는다. */
const PHASE_FAILED_MESSAGE = '이 단계에서 실패했습니다.';
const RUN_FAILED_MESSAGE = '복원이 실패했습니다. 요청 번호로 서버 로그를 확인하세요.';
const REJECTED_MESSAGE = '서버가 복원 요청을 받지 않았습니다.';
const MESSAGES: Record<string, string> = {
  API_RESTORE_FORBIDDEN: '이 환경에서는 화면으로 복원할 수 없습니다.',
  BACKUP_SNAPSHOT_UNVERIFIED: '검증되지 않은 백업이라 복원할 수 없습니다.',
  BACKUP_SNAPSHOT_NOT_FOUND: '이 백업을 찾을 수 없습니다.',
  RESTORE_PLAN_MISMATCH: '계획이 만료됐거나, 백업이나 설정이 바뀌었습니다.',
  RESTORE_CONFIRM_MISMATCH: '확인 문구가 계획의 문구와 다릅니다.',
};

function restoreErrorText(error: ApiErrorLike, fallback: string): string {
  const message = Object.hasOwn(MESSAGES, error.code) ? MESSAGES[error.code] : undefined;
  return adminFixedErrorText(error, message ?? fallback);
}

export const BACKUP_RECORD_ROLE = 'pinvi_app';

export function toCommonRestorePlan(plan: AdminBackupRestorePlan): RestorePlan {
  return { ...plan, steps: [...plan.steps] };
}

function toCommonPhase(phase: AdminBackupRestorePhase, at: string): RestorePhase | null {
  if (phase.status === 'pending') return null;
  // `skipped`는 공용 상태가 없어 완료로 두고 코드로 구분한다(대기로 남기면 끝난 실행이 미완처럼 보인다).
  const status: RestorePhase['status'] =
    phase.status === 'success' || phase.status === 'skipped'
      ? 'done'
      : phase.status === 'failed'
        ? 'failed'
        : 'running';
  return {
    name: PINVI_RESTORE_PHASE_TO_COMMON[phase.name],
    status,
    started_at: null,
    finished_at: status === 'running' ? null : at,
    code: phase.status === 'skipped' ? 'SKIPPED' : null,
    message: status === 'failed' ? PHASE_FAILED_MESSAGE : '',
  };
}

/** 동기 실행 결과 → 공용 실행 기록. 실패한 단계가 있으면 `failed`. */
export function toCommonRestoreRun(
  run: AdminBackupRestoreRun,
  request: Pick<RestoreExecuteRequest, 'reason'> & { database: string },
): RestoreRun {
  const phases = run.phases
    .map((phase) => toCommonPhase(phase, run.completed_at))
    .filter((phase): phase is RestorePhase => phase !== null);
  const failed = run.status === 'failed' || phases.some((phase) => phase.status === 'failed');
  return {
    run_id: run.restore_id,
    kind: 'restore_swap',
    role: BACKUP_RECORD_ROLE,
    backup_id: run.snapshot_id,
    database: { name: request.database, oid: null },
    staging: { name: run.restore_schema, oid: null },
    previous: { name: run.previous_schema, oid: null },
    state: failed ? 'failed' : 'done',
    phases,
    executor: 'pinvi-api',
    requester: null,
    reason: request.reason,
    started_at: run.started_at,
    finished_at: run.completed_at,
  };
}

/** 서버가 실행 중 실패(5xx)를 확정한 경우의 기록. 단계 정보가 없으므로 사전 점검 실패로 둔다. */
export function failedRestoreRun(
  plan: RestorePlan,
  request: Pick<RestoreExecuteRequest, 'reason'>,
  error: { code: string; message: string },
  at: string,
): RestoreRun {
  return {
    run_id: plan.run_id,
    kind: 'restore_swap',
    role: BACKUP_RECORD_ROLE,
    backup_id: plan.backup_id,
    database: { name: plan.database, oid: null },
    staging: { name: plan.staging, oid: null },
    previous: { name: plan.previous, oid: null },
    state: 'failed',
    phases: [
      {
        name: 'preflight',
        status: 'failed',
        started_at: null,
        finished_at: at,
        code: error.code,
        message: error.message,
      },
    ],
    executor: 'pinvi-api',
    requester: null,
    reason: request.reason,
    started_at: at,
    finished_at: at,
  };
}

type ApiErrorLike = { code: string; status: number };

function isApiErrorLike(error: unknown): error is ApiErrorLike {
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as ApiErrorLike).code === 'string' &&
    typeof (error as ApiErrorLike).status === 'number'
  );
}

/**
 * 공용 대화의 `execute`·`loadRun`을 만든다.
 *
 * - 4xx(문구·token·계획 차단·권한·없음): 실행 전 거절 → `RestoreRejectedError`(대화가 계획 재조회를 권한다).
 * - 5xx: 서버가 실행 중 실패를 확정 → 실패 기록을 남기고 run_id를 돌려준다(결과 화면에 실패 표시).
 * - 그 밖(네트워크·시간 초과, status 0): 결과 불명 → 그대로 던져 대화가 조회로 넘어가게 한다.
 *   동기 API라 조회할 기록이 없으므로 조회 실패가 이어지고 대화는 "확인 불가"로 남는다(성공으로 표시하지 않는다).
 */
export function createSyncRestoreBridge(deps: {
  loadPlan: () => Promise<RestorePlan>;
  run: (request: RestoreExecuteRequest) => Promise<AdminBackupRestoreRun>;
  now?: () => Date;
  onFinished?: (run: RestoreRun) => void;
}) {
  const runs = new Map<string, RestoreRun>();
  let currentPlan: RestorePlan | null = null;
  const now = deps.now ?? (() => new Date());
  const remember = (run: RestoreRun) => {
    runs.set(run.run_id, run);
    deps.onFinished?.(run);
    return { run_id: run.run_id };
  };
  return {
    loadPlan: async (): Promise<RestorePlan> => {
      currentPlan = null;
      const plan = await deps.loadPlan();
      currentPlan = plan;
      return plan;
    },
    execute: async (request: RestoreExecuteRequest): Promise<{ run_id: string }> => {
      const plan = currentPlan;
      try {
        const result = await deps.run(request);
        return remember(
          toCommonRestoreRun(result, {
            reason: request.reason,
            database: plan?.database ?? 'app schema',
          }),
        );
      } catch (error) {
        if (isApiErrorLike(error) && error.status >= 400 && error.status < 500) {
          throw new RestoreRejectedError(error.code, restoreErrorText(error, REJECTED_MESSAGE));
        }
        if (isApiErrorLike(error) && error.status >= 500 && plan !== null) {
          return remember(
            failedRestoreRun(
              plan,
              request,
              { code: error.code, message: restoreErrorText(error, RUN_FAILED_MESSAGE) },
              now().toISOString(),
            ),
          );
        }
        throw error;
      }
    },
    loadRun: async (runId: string): Promise<RestoreRun> => {
      const run = runs.get(runId);
      if (!run) throw new Error(`restore run not found: ${runId}`);
      return run;
    },
  };
}
