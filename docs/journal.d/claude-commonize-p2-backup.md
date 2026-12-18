## 2026-12-17 (claude) — 백업 이력·복원 대화를 common db_backup 계약으로 이관

- common backup-restore §9 PinVi 채택분 중 이력 표와 복원 계획을 옮겼다. `GET /admin/backup/records`는 common `BackupRecord.to_json()`, `GET /admin/backup/restore-hotswap/plan`은 common `RestorePlan` 형식이고 finding은 common `Finding`을 쓴다(`app/services/backup_records.py`).
- 복원 실행 요청에 `run_id`·`plan_digest`·`confirm`을 더했다. 서버가 계획을 다시 계산해 dump sha256·스키마·실행 guard·환경이 같고 1시간 안이며 문구가 `RESTORE app FROM <snapshot_id>`일 때만 실행한다. 거절은 `backup.restore_hotswap_rejected` 감사로 남긴다. `access_reason`은 5자 이상.
- `/admin/backup`은 `BackupHistoryTable`·`RestoreSwapDialog`를 쓰고 `RestoreHotswapDialog.tsx`를 지웠다. 동기 실행 API는 `lib/admin/backupRestoreBridge.ts`가 공용 "실행 → run_id → 조회" 계약에 잇는다. 이력 표는 열 정렬이 없어 e2e 정렬 단언을 뺐다.
- manifest v1·`toc` 정규화·보존 정리는 보류했다. PinVi 평면 artifact(`.m05-manifest`·`.sha256`·catalog)를 root restore runner·trusted entrypoint·M05 증거가 직접 읽기 때문이다(PinVi `docs/architecture/backup-restore.md` §3.2.1).
