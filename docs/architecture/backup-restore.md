# Backup / Restore 핫스왑 아키텍처 (ADR-022)

> Sprint 5에서 backup script + endpoint 1차, Sprint 6에서 UI + 핫스왑 finalize.

## 1. 목적

Pinvi 데이터의 일관성 / 무중단 복구. SPEC V8 RTO 1h / RPO 24h.

## 2. 책임 분리

| 데이터                                                | 책임                         | 백업 방식                         |
| ----------------------------------------------------- | ---------------------------- | --------------------------------- |
| `app` schema (사용자 / trip / poi / 동의 / audit_log) | Pinvi                        | pg_dump --custom                  |
| 내 차(`app.car_*`)의 행                               | —                            | 스크립트는 담지 않음. 매일 백업은 Manager 변경이 필요([설명](../integrations/my-car.md#백업과-복원)) |
| `feature` / `provider_sync` schema                    | `kor-travel-map` (별 저장소) | 별 저장소가 관리 — 본 PR 범위 외  |
| RustFS (사용자 첨부 + feature 미디어)                 | Pinvi + 라이브러리           | RustFS native snapshot 또는 rsync |

본 문서는 **Pinvi 측 `app` schema + 사용자 첨부 RustFS 버킷**에 한정.

## 3. Backup

### 3.1 자동 (daily)

```
03:00 KST every day
  → pg_dump --format=custom \
      --schema=app \
      --no-owner --no-privileges \
      --file=pinvi-app-$(date -u +%Y%m%d-%H%M%S).dump \
      $DATABASE_URL
  → sha256sum pinvi-app-*.dump > pinvi-app-*.dump.sha256
  → 후속 운영 보강: RustFS s3://backup/$(date +%Y%m%d).dump 업로드
  → 후속 운영 보강: external mirror (BackBlaze B2 or NAS) if enabled
  → cleanup: keep 30 dailies + 12 monthly + 5 yearly
```

구현 위치: `scripts/backup-db.sh` (Sprint 5) + Dagster schedule 또는 systemd
timer. custom format은 단일 파일 artifact라 `pg_dump --jobs`를 쓰지 않는다. 병렬
처리는 restore 단계의 `pg_restore --jobs`에서만 사용한다.

### 3.2 수동 (admin trigger)

```
POST /admin/backup/snapshot
  Authorization: Bearer <admin token>
  Body: { "access_reason": "before migration" }

  → scripts/backup-db.sh 호출 (subprocess)
  → admin_audit_log 적재 (actor / reason / IP / UA)
  → 결과 snapshot 반환
```

UI: `/admin/backup` 페이지에서 "지금 백업" 버튼과 snapshot 목록을 제공한다.
핫스왑 cut-over는 `POST /admin/backup/restore-hotswap`과
`scripts/restore-hotswap.sh`가 담당한다.

### 3.2.1 common `db_backup` 계약 채택 범위(2026-12-17)

common `docs/architecture/backup-restore.md` §9의 PinVi 행(manifest v1·`toc` 검증·보존 정리·이력 표,
스키마 교체·forensic latch·trusted entrypoint 유지) 중 이번에 채택한 것과 남긴 것:

| 항목 | 상태 | 위치·이유 |
|---|---|---|
| 이력 표 | 채택 | `GET /admin/backup/records` = common `BackupRecord.to_json()` 형식(`app/services/backup_records.py`), UI `BackupHistoryTable`. role `pinvi_app`, 파일 이름은 `labels.filename`, 호스트 경로 없음 |
| 복원 계획·확인 | 채택 | `GET /admin/backup/restore-hotswap/plan` = common `RestorePlan` 형식, finding은 common `Finding`. 실행 요청은 `run_id`·`plan_digest`·`confirm`(`RESTORE app FROM <snapshot_id>`)을 보내고 서버가 다시 계산해 비교한다(1시간 만료, dump sha256·스키마·실행 guard·환경 결속). UI `RestoreSwapDialog` |
| manifest v1 | 보류 | common v1은 DB 단위 배치(`<root>/<role>/<backup_id>/db.dump`)다. PinVi `.m05-manifest`(key=value)·`.sha256`·metadata catalog는 root restore runner(`restore-hotswap.sh`)·`trusted-hotswap-entrypoint.py`·M05 증거가 그대로 읽으므로, 형식 교체는 소비자 셋을 함께 바꾸는 별도 작업이다 |
| `toc` 검증 | 보류 | PinVi는 `pg_restore --list` 원문 sha256(`pg_restore_list_sha256`)을 root runner가 검증한다. common `toc_digest`(정규화)로 바꾸면 위 소비자와 기존 artifact 검증이 함께 바뀐다 |
| 보존 정리 | 보류 | common `gc_backups`는 v1 배치에만 동작한다. 운영 dump는 root 전용 0700 디렉터리에 있어 API가 지울 수 없다. v1 배치 전환 뒤 root producer에서 채택한다 |
| 스키마 교체·write fence·forensic latch·trusted entrypoint | 유지 | common 비목표(스키마 단위 교체 공용화는 후속 task) |

### 3.3 검증

매 backup 후:

- `pg_restore --list backup.dump`이 성공 (corruption 없음)
- `app.users` 행 수 / `app.trips` 행 수 백업 직전과 일치 (또는 ±10%)
- Grafana 메트릭: backup_size_bytes, backup_duration_seconds, last_backup_at

## 4. Restore — 단순 (Sprint 5 1차)

```bash
scripts/restore-db.sh backup-20260601.dump

  → 사용자 + admin 트래픽 read-only mode (Sprint 5는 manual maintenance window)
  → pg_restore --clean --if-exists --jobs=2 --schema=app $DATABASE_URL < backup.dump
  → app 재시작
  → 정합성 점검 (audit chain 검증 / row count)
  → read-write 복귀
```

다운타임 ~5-15분. 본격 사용은 staging 또는 emergency.

## 5. Restore — 핫스왑 (Sprint 6 T-111, T-145 확정)

T-145 결정: **신규 DB instance 방식은 폐기**한다. N150 단일 노드 운영에서
별도 Postgres instance/container를 띄우면 RAM과 디스크 예산이 과하다. 핫스왑은 같은
Postgres database 안에서 임시 restore schema를 만들고, cut-over 순간에 schema 이름을
바꾸는 **동일호스트 schema-swap**으로 구현한다.

이 저장소의 SQLAlchemy metadata와 Alembic은 `app` schema를 직접 참조한다
(`apps/api/app/db/base.py`). 따라서 cut-over는 `DATABASE_URL` 교체가 아니라
`app_restore_<ts>` → `app` schema rename이다.

### 5.1 워크플로

```
1. snapshot 선택 (UI에서 admin)
   ↓
2. precheck
   - sha256 / pg_restore --list 검증
   - restore schema 충돌 없음
   - 여유 디스크 >= dump size × 2 + 20% safety margin
   - backup/restore 동시 실행 없음 (`pg_try_advisory_lock` + API worker lock)
   ↓
3. pg_restore → 임시 schema
   - schema name: app_restore_YYYYMMDDHHMMSS
   - `scripts/restore-hotswap.sh`가 custom dump의 app schema를 restore schema로 remap
   - 사용자 read-write는 기존 app schema에서 계속 처리
   ↓
4. restore schema healthcheck
   - app.users / app.trips 행 수 정상
   - restored audit chain 검증
   - 샘플 trip/poi query 응답시간
   - migration version / 필수 extension 접근 확인
   ↓
5. cut-over:
   - 짧은 write drain/read-only 진입
   - API/Web 연결 종료는 운영자/오케스트레이터가 API 호출 밖에서 수행
   - transaction 안에서 schema rename:
     app → app_previous_YYYYMMDDHHMMSS
     app_restore_YYYYMMDDHHMMSS → app
   - 권한 재부여 + API/Web 재시작
   ↓
6. previous schema 보존 후 DROP
   - N150/staging 기본 7일
   - 보존 중에는 forensic/debug read-only만 허용
   - 이 보존본은 자동 rollback 또는 이전 Alembic revision 복귀에 쓰지 않는다. 삭제는 별도
     운영 승인과 forensic 보존 정책에 따른 정리 작업이다.
```

cut-over 구간은 무중단이 아니라 **짧은 near-zero downtime**으로 본다. 목표는
restore 준비 시간을 사용자 트래픽과 병렬로 처리하고, 쓰기 중단을 schema rename +
프로세스 재시작 시간(대략 30~90초)으로 줄이는 것이다. RTO 1h / RPO 24h 요구에는
충분하다.

### 5.2 UI 흐름

`/admin/backup`:

- snapshot 목록 (날짜 / 크기 / 검증 상태) — common `BackupHistoryTable`. 처음은 생성 시각 내림차순이고
  머리글로 열 정렬을 바꾼다(`sortable`, #915 — 상태 열은 보이는 이름으로 정렬). PinVi 파일 이름·Restore 버튼은
  `renderActions` 슬롯
- 상태 표기(T-BACKUP-STATE-LABELS, **소유자 결정 2026-12-18**): 데이터·필터 `<option value>`·testid·e2e
  `selectOption`은 영어 엔진 값(`verified`·`available`·`unreadable`)이고, 화면 표시는 UI 언어(한국어 — 검증됨·사용 가능·
  읽을 수 없음)다. 표시는 PinVi 표 `apps/web/lib/admin/backupStateLabels.ts`(`PINVI_BACKUP_STATE_LABELS`) 하나로만
  바꾸며, 상태 필터 option과 `BackupHistoryTable stateLabels`가 같은 표를 쓴다 — common 기본 `BACKUP_STATE_LABELS`
  문구가 바뀌어도 PinVi 화면·e2e는 바뀌지 않는다. 키는 schema enum과 1:1(`satisfies`)이라 엔진 상태가 늘면 타입 오류로 드러난다
- "Restore" 버튼 → common `RestoreSwapDialog`(`lib/admin/backupRestoreBridge.ts`가 동기 실행 API를
  공용 "실행 → run_id → 조회" 계약에 잇는다). 2026-12-17 이전의 `RestoreHotswapDialog`는 제거했다
- 다이얼로그:
  - 서버 계획(차단 finding·단계·보존 스키마 이름) → 사유(5~500자) + 정확 문구 `RESTORE app FROM <snapshot_id>`
    (audit log 강제). staging/production은 `API_RESTORE_FORBIDDEN` 차단 finding으로 읽기 전용
  - precheck 결과 표시 (checksum, disk guard, active restore lock)
  - "시작" 클릭 → progress bar (preparing / restoring / validating / draining / switching)
  - 각 단계 estimate + 실시간 로그 표시 (WebSocket 또는 SSE)
  - 실패 시 forensic operation UUID·단계·명시적 root escalation 상태를 표시한다. UI/API는
    schema rename-back, candidate 삭제, 권한/CONNECT 복구를 자동으로 요청하지 않는다.
  - 완료 후 previous schema 보존 기한 표시 (N150 7일)

### 5.3 audit chain 안전성

restore는 point-in-time rollback이다. snapshot 이후 구 schema에 쌓인 audit row는
canonical chain에서 사라지고, previous schema에 forensic 목적으로 보존된다.

- restored `app.admin_audit_logs` / `app.location_access_log` chain은 snapshot 시점까지
  자체 무결성을 유지해야 한다.
- cut-over 후 첫 admin audit row는 restored chain의 마지막 hash를 `prev_hash`로 삼는다.
- previous schema의 snapshot 이후 audit row는 canonical이 아니며, restore reflection에
  별도 보존 위치와 폐기 시각을 기록한다.
- API-triggered restore는 swap 전 `backup.restore_hotswap_started`를 현재 canonical chain에
  먼저 commit하고, swap 성공 후 `backup.restore_hotswap` reflection을
  `app_previous_<restore_id>.admin_audit_log`에 append한다. 오래된 snapshot에 현재 admin
  계정이 없더라도 성공 reflection이 FK 때문에 실패하지 않게 하기 위한 forensic 경계다.
- Sprint 6 PoC에서 `verify-chain` endpoint가 cut-over 전후 모두 통과해야 한다.

### 5.4 실패 / forensic escalation

M05 hotswap은 이전 schema 또는 이전 Alembic revision으로 돌아가는 복구 계획을 제공하지
않는다. 실패 cleanup/rollback 경로는 **자동 schema rename-back, restore candidate 삭제,
이전 ACL/CONNECT 재부여 또는 fence release를 수행하지 않는다.** 정상 forward terminal
경로의 한 번뿐인 release와, 그 뒤 forensic persistence가 실패했을 때의 재-fence는 별도
경계다. 첫 영속 mutation 직전부터 `prepared → fence_intent →
fence_applied → restore_ready → switched → fence_release_intent → fence_released` forensic
marker를 남긴다. 실패한 marker는 latch되어 다음 hotswap을 막으며, root의 read-only catalog
proof가 없는 acknowledgement나 추측성 DB 수정은 허용하지 않는다. `0101`에서는 terminal
CONNECT release와 append-only DB receipt를 같은 transaction으로 commit하고, receipt는 raw
`fence_release_intent` marker SHA-256, digest들, OID matrix와 post-release topology를 결박한다.

| 실패 지점 | 처리와 보존 상태 |
| --- | --- |
| candidate collision 또는 marker 생성 전 precheck 실패 | fence 전에 중단한다. 기존 `app`과 기존 candidate를 그대로 둔다. |
| `prepared` 이후 fence 전 실패 | marker를 failure latch로 보존하고 새 실행을 차단한다. DB topology는 변경하지 않는다. |
| `fence_applied` 이후 restore/healthcheck/drain 실패 | 원래 `app`, 생성된 candidate, write/CONNECT fence, marker를 그대로 보존한다. 자동 DROP·권한 복구·재시도는 없다. |
| cut-over 이후 release 또는 검증 실패 | 새 `app`, `app_previous_<id>`, active fence, marker와 receipt archive를 그대로 보존한다. 이전 schema를 `app`으로 rename하지 않는다. |
| `fence_released` 뒤 발견한 audit chain 이상 | marker와 catalog evidence를 보존하고 별도 운영 변경 승인 절차로 escalate한다. |

운영자는 root-only status에서 operation UUID와 marker state를 읽고, 안전한 terminal
boundary가 read-only로 입증된 경우에만 acknowledgement를 기록할 수 있다. `fence_release_intent`
는 원칙적으로 forensic incident이며, `0101` receipt의 exact raw marker/history binding, DB canonical
topology, CONNECT state와 switched catalog 전체가 read-only로 일치할 때만 root entrypoint가
`recover --confirm`으로 archive할 수 있다. 이는 receipt commit과 marker 영속 사이 SIGKILL의
좁은 예외이고, latch·re-fence 실패·다른 intermediate state 또는 malformed marker에는 적용하지
않는다.

## 6. 분기 훈련

분기 1회 staging에서 핫스왑 훈련. Sprint 6 종료 시 1회 prod 훈련:

- 사용자 안내 (가족 베타 — Telegram 알림 + 메일)
- read-only mode 30분 (실제로는 핫스왑이라 무중단이지만 안전을 위해)
- 훈련 후 reflection: `docs/journal.md` + 절차 갱신

## 7. RustFS 백업

별 정책 — `docs/runbooks/file-storage.md` 참고. 본 문서는 Postgres만.

## 8. 참조

- ADR-022 (본 결정)
- `docs/runbooks/backup-restore.md` — 운영 절차 + 트러블슈팅
- SPRINT-5.md / SPRINT-6.md
- SPEC V8 §운영 (RTO 1h / RPO 24h)
