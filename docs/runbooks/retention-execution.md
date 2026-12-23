# Retention 실행 Runbook

## 1. 목적

`/admin/retention`으로 PII 보존기간 정리와 위치 접근 로그 archive/delete를 운영자가 실행할 때의
사전 점검, 실행, 검증 절차다. T-240/T-241 Dagster job은 후보를 dry-run으로 집계하고, 실제
파괴 작업은 이 runbook과 Admin API의 kill-switch를 통과할 때만 수행한다.

## 2. 사전 조건

- 대상 환경은 명시가 없으면 dev/staging이다. prod 작업은 `docs/deploy-runbook.local.md`를 먼저
  읽고, 실제 도메인·호스트·접속 정보는 tracked 문서에 남기지 않는다.
- 최신 Alembic head가 적용되어 `app.retention_runs`와
  `app.location_access_log_archive`가 있어야 한다.
- `/admin/etl` 또는 `/admin/retention`에서 `location_audit_outbox` cutoff 이전 pending row와
  hash-chain bridge mismatch가 없는지 확인한다.
- 실행자는 `admin` 또는 `cpo` role이어야 하며, 실행 사유를 남긴다.

## 3. Dry-run 확인

Admin UI:

1. `/admin/retention`으로 이동한다.
2. `PII`, `위치 로그 archive`, `실행 이력`을 확인한다.
3. `Dry-run` scope와 사유를 입력하고 dry-run을 기록한다.

API:

```bash
curl -sS -X POST "$PINVI_API_ORIGIN/admin/retention/dry-run" \
  -H "Content-Type: application/json" \
  -H "Cookie: pinvi_access=<admin-cookie>" \
  --data '{"scope":"all","access_reason":"보존기간 후보 점검"}'
```

## 4. Execute

기본값은 꺼짐이다(되돌릴 수 없는 삭제 — ADR-083). Manager root `.env`에서 켠다.

```bash
PINVI_RETENTION_EXECUTE_ENABLED=false        # 관리자·예약 실행 공통 kill switch
PINVI_RETENTION_AUTO_EXECUTE_ENABLED=false   # 매일 KST 04:45 뒤 예약 실행(승인 전에는 dry-run만)
PINVI_RETENTION_EXECUTE_CONFIRM_PHRASE="EXECUTE RETENTION"
```

### 4.1 예약 실행 켜기(첫 배포)

1. Manager root `.env`에서 두 값을 `true`로 켜고 **`run-pinned-rebuild-once`로** `pinvi-api`·Dagster code-server(실패·멈춤
   판정)를 재생성한다. `apply-core-candidate pinvi`는 쓰지 않는다 — 후보 env를 다시 만들어 root `.env`의 값이 보존되지 않는다.
2. KST 04:45 전에 켰으면 그날 04:45 뒤, 04:45 뒤에 켰으면 기동 약 10분 뒤(worker 첫 점검)에 `/admin/retention`의 "예약 파기
   승인"에 그날 dry-run 영수증이 보인다. 건수를 확인한다 —
   `withdrawn_users`(과거 탈퇴자 포함 이번에 처리할 인원), 이전·휴지통 여행 수, 휴지통에 들어갈 첨부, 다른 회원 여행에 남는
   탈퇴자 장소·첨부, 폐기할 공유 링크, 메일·동의·DSR·관리자 로그인 기록(`expired_admin_auth_events`)·위치 파기 건수, 처리 끝난 위치 대기열(`expired_location_outbox`)과
   처리 못 한 대기열. 처음 켤 때는 과거 데이터가 한꺼번에 처리된다.
3. 사유를 적고 승인한다(admin·cpo, 감사 `retention.schedule_approve`). 가장 최근 예약 dry-run만 승인할 수 있다.
4. 승인 24시간 뒤 첫 예약 실행부터 실제로 지운다. 그 실행의 감사 행위자는 승인자다.

승인 없이는(복원·복제 DB 포함) 지우지 않는다. 파기를 멈춰야 하면(사고 조사 등) 두 값을 모두 `false`로 내리고 API를
재생성한다. 예약 실행의 영수증은 `retention_runs.trigger='schedule'`이고 날짜·범위당 1행이다(실행은 `pii`·`location` 두 행,
승인 전·재승인 대기의 dry-run은 `all` 한 행). Dagster `pinvi_pii_retention`(KST 05:30)은 두 스위치가 켜져 있을 때만 판정한다.

- **승인이 유효할 때만**: 가장 최근 예약 날짜(KST 어제 이후)의 영수증을 **범위마다** 보고, 어느 범위든 `failed`이고 그 뒤 같은
  범위의 성공(관리자 수동 포함, 관리자 `all` 실행은 두 범위 모두)이 없으면 실패로 알린다 — PII 실패가 같은 날 위치 성공에
  가려지지 않는다. 원인을 고친 뒤 관리자 실행으로 그 범위의 그날 분을 처리한다.
- **승인과 상관없이**: 마지막 예약 영수증이 2일 넘게 없거나 영수증이 하나도 없으면 실패로 알린다(worker 멈춤 — worker는 승인
  전에도 매일 dry-run 영수증을 남긴다). 켠 직후 첫 점검(기동 약 10분 뒤) 전에 05:30 판정이 돌면 "하나도 없다"가 한 번 날 수
  있고 다음 날 사라진다.
- **승인이 없을 때**: 승인·예약 실행 없이 예약 dry-run만 3일 연속 쌓이면 실패로 알린다("승인 없이 dry-run만 N일째") —
  자동 무효화로 파기가 멈췄는데 아무도 재승인하지 않은 상태다. §4.2대로 원인을 보고 재승인하거나 스위치를 내린다.
- **자동 무효화 알림**: 최근 7일 안에 사람이 누르지 않은 무효화(`approval_revoked_reason`이 `manual`이 아님)가 있으면 그
  영수증마다 한 번 관리자 텔레그램 정보성 알림(system outbox `retention_approval_revoked`)을 보낸다. run은 실패시키지 않는다.

### 4.2 승인 무효화와 해제

승인은 다음 때 자동으로 `revoked`가 되고 예약 실행은 다시 dry-run만 남긴다(재승인 필요): kill switch나 예약 실행을 내린 채
API가 뜸, 예약 영수증이 하루 넘게 빠짐, 기간 파라미터(신고 증거 보존일·토큰 링크 정리 지연 포함)·파기 코드·파기 범주가 승인
때와 다름, 실행 시점 후보가 항목별
`max(2 × 승인 건수, 승인 건수 + 100)`을 넘음(관리자 로그인 기록은 건수 대신 1년이 지났는지로 막으므로 늘어도 승인이 풀리지
않고 API 로그에 `retention.age_guarded_scope_grew`가 남는다), 승인자가 admin·cpo 권한을 잃음. 손으로 멈추려면 관리 화면의 "승인 해제"
(`POST /admin/retention/runs/{id}/revoke`, 감사 `retention.schedule_revoke`)를 누른다. 승인은 KST 어제 이후의 가장 최근 예약
dry-run에만 할 수 있다.

**배포와 재승인**: 승인은 이미지 revision이 아니라 파기 코드 해시·수동 버전·범주·기간에 묶인다
(`app/services/retention_guard.py`의 `RETENTION_LOGIC_SOURCES`·`RETENTION_LOGIC_VERSION`·`retention_params`). 파기와 무관한
배포와 주석·문서만 고친 배포는 승인을 유지한다. **파기 코드(범위 안의 SQL·조건·단계 순서·기한 계산·토큰 링크 키)·범주·기간
기본값이 바뀐 배포마다 재승인이 필요하다**(파기 기준 시각 계산·유예일 상수, 예약 범위 순서 포함) — 배포 전에 diff가
`RETENTION_LOGIC_SOURCES`의 모듈·이름(그 코드가 부르는 같은 모듈 도우미·상수와 import 포함)을 건드리는지 본다. 마이그레이션이
든 배포도 schema head가 바뀌어 승인이 풀린다. 건드리면
배포 다음 날 새 예약 dry-run을 확인·승인한다(그때까지 파기는 멈추고 `app_changed` 정보성 알림, 3일째 경보가 난다). 범위 밖
(모델 정의·설정 기본값 등)에서 파기 동작을 바꿨으면 `RETENTION_LOGIC_VERSION`을 올린다. 지문을 계산하지 못하면(소스·마이그레이션
파일을 못 읽음) API 로그에 `retention.fingerprint_unavailable`이 남고 dry-run이 만들어지지 않아 Dagster "영수증이 없다" 경보로
이어진다. `run-pinned-rebuild-once` 재구축
자체는 스위치가 켜진 채 뜨므로 승인을 풀지 않는다.

수동 실행(`POST /admin/retention/execute`)도 24시간 안에 기록한 같은 범위의 관리자 dry-run `dry_run_id`가 필요하고, 확인 문구는
`<PINVI_RETENTION_EXECUTE_CONFIRM_PHRASE> <dry_run_id 앞 8자리>`다. 그 dry-run보다 후보가 급증하면 409 `RETENTION_SCOPE_GREW`.

### 4.3 백업 복원·DB 복제 전

**복원·복제 전에 `PINVI_RETENTION_EXECUTE_ENABLED=false`로 내리고 재구축한다.** 복원한 DB에는 승인 행이 같이 들어오고, 기동 때
스위치가 꺼져 있으면 그 승인이 무효가 된다. 켠 채 복원하면 복원 시점의 승인으로 예약 파기가 다시 무장될 수 있다.

### 4.4 휴지통에 들어간 탈퇴 회원 여행 되살리기

탈퇴 회원의 단독 여행은 status를 바꾸지 않고 `deleted_at`만 찍는다(30일 유예). 30일 안이고 휴지통 정리가 시작되지 않았으면
(`purge_started_at IS NULL`) 되살릴 수 있다. 소유자는 익명화된 회원이므로 넘겨받을 회원을 함께 정한다.

```sql
BEGIN;
UPDATE app.trips
SET deleted_at = NULL,
    owner_user_id = :new_owner_user_id,   -- 활성 회원
    version = version + 1
WHERE trip_id = :trip_id
  AND deleted_at IS NOT NULL
  AND purge_started_at IS NULL
  AND deleted_at > now() - interval '30 days';
-- 넘겨받은 회원이 동반자였으면 그 동반자 행을 지운다(소유자는 동반자 목록에 두지 않는다).
DELETE FROM app.trip_companions WHERE trip_id = :trip_id AND user_id = :new_owner_user_id;
COMMIT;
```

### 4.5 되돌릴 수 없는 것

- 0111은 **downgrade 금지**다 — 실제로 파기한 실행(`result.destroyed_total > 0`, 관리자·예약 모두)이나 위치 체인 앵커가 생긴
  DB에서는 alembic downgrade가 거부된다.
  문제는 forward-fix로 고친다. 0111은 `pinvi-admin-bootstrap` one-shot이 적용한다(Manager 배포의 normal API는 schema를 바꾸지 않는다).
- 인증·비밀번호 재설정 메일의 토큰 링크는 발송 직후(성공·최종 실패·억제) payload에서 지운다. 그 메일은 `/admin/emails`에서
  재발송할 수 없다(409 `EMAIL_TOKEN_LINK_REMOVED`) — 발송 설정을 고친 뒤 실패 메일을 일괄 재발송할 수 없으니 이용자가 새
  링크를 요청한다. (#720의 실패 초대 메일 7통은 소유자 결정으로 재발송하지 않는다, 2026-11-30 — 30일 뒤 정상 파기된다.)

```bash
curl -sS -X POST "$PINVI_API_ORIGIN/admin/retention/execute" \
  -H "Content-Type: application/json" \
  -H "Cookie: pinvi_access=<admin-cookie>" \
  --data '{
    "scope":"all",
    "access_reason":"보존기간 만료 데이터 정리",
    "confirm_phrase":"EXECUTE RETENTION"
  }'
```

## 5. 검증

```sql
SELECT run_id, mode, scope, status, result, error_message, created_at, completed_at
FROM app.retention_runs
ORDER BY created_at DESC
LIMIT 5;
```

```sql
SELECT count(*) AS archived_rows
FROM app.location_access_log_archive;
```

```sql
SELECT count(*) AS old_active_location_rows
FROM app.location_access_log
WHERE occurred_at <= now() - interval '6 months';
```

```sql
SELECT action, resource_type, resource_id, occurred_at
FROM app.admin_audit_log
WHERE action IN ('retention.dry_run', 'retention.execute', 'retention.execute_failed')
ORDER BY log_id DESC
LIMIT 5;
```

성공 기준:

- 최신 `retention_runs.status = 'completed'`.
- `result.pii`에 익명화/삭제 count가 남는다.
- `result.location.archived_rows`와 `deleted_active_rows`가 기대 범위다.
- `location_access_log_archive`에 archive row가 있고, active table의 6개월 초과 row가 줄었다.
- `admin_audit_log`에 `retention.execute`가 같은 실행 사유로 남는다.

### 5.1 `status`가 뜻하는 것

| 값 | 뜻 |
| --- | --- |
| `dry_run` | dry-run 실행. 파괴적 작업을 하지 않는다. |
| `completed` | 전부 커밋됐다. **요청한 `scope`의** 삭제·익명화·아카이브가 실제로 일어났다(`scope='pii'`는 아카이브를 하지 않고 `scope='location'`은 익명화를 하지 않는다). |
| `failed` | **아무것도 지워지지 않았다.** 시도했고 실패했으며 전부 폐기됐다. |
| `executing` | **아직 커밋되지 않았다 = 아무것도 지워지지 않았다.** 진행 중이거나, 프로세스가 죽었거나, 실패했는데 복구 기록 자체가 실패했다. |
| `rolled_back` | 운영자가 §5.2 절차로 수동 종결한 stale run. 시스템이 스스로 쓰지 않는다. |
| `approved` | CHECK 제약에는 있으나 **현재 코드가 쓰지 않는다.** |

근거: 파괴 SQL·`completed` UPDATE·admin audit 적재가 라우트의 **단일 커밋**에 묶여 있다. 영수증
행만 그 앞에서 따로 커밋되므로(T-338), 영수증이 남아 있다고 해서 작업이 수행된 것은 아니다.

**상태만으로는 "진행 중"과 "죽음"을 구분할 수 없다.** 그 판정은 §5.2다.

**API가 503을 반환했다고 해서 미삭제인 것은 아니다.** 최종 커밋이 서버에서는 성공했는데 응답
ack가 유실되면 클라이언트는 503을 받지만 DB의 영수증은 `completed`이고 작업은 실제로 수행됐다.
그 경우 서버 로그에 `실패를 기록하려 했으나 이미 종결 상태다`가 ERROR로 남는다. **응답이 아니라
영수증을 믿어라.**

**실패한 execute도 `admin_audit_log`에 `retention.execute_failed`로 남는다**(T-342). 파괴 작업
자체의 감사(`retention.execute`)는 성공 트랜잭션 안에 있어 실패 시 함께 폐기되지만, 라우트가 그
실패를 잡아 별도 트랜잭션으로 "시도했고 실패했다"를 추가로 남긴다. kill-switch/confirm-phrase처럼
run조차 만들어지지 않은 채 막힌 경우도 남으며, 그때는 `resource_id`가 없다 — "누가 언제
시도했는가"는 run 생성 여부와 무관하게 감사 가치가 있다. 상세 원인은 이 행이 아니라
`retention_runs.error_message`에 있다 — 실패를 조사할 때는 두 테이블을 함께 본다.

### 5.2 `executing`이 오래 남아 있을 때

예약 실행은 매번 먼저 `pinvi_retention_stale_executing_hours`(기본 6시간) 넘게 `executing`인 영수증을 `failed`
(`error_message='STALE_EXECUTING'`)로 바꾼다 — 프로세스가 파괴 트랜잭션 도중 죽거나 취소되면 남는 행이고, 트랜잭션은 연결과
함께 되돌려졌으므로 "아무것도 지우지 않았다"가 맞다. 그대로 두면 동시 실행 방지가 이후 모든 실행을 막는다. 6시간 전에 손으로
정리해야 하면 아래 절차를 따른다.

```sql
SELECT run_id, started_at, now() - started_at AS age
FROM app.retention_runs
WHERE status = 'executing' AND started_at < now() - interval '15 minutes';
```

**세션이 살아 있는지 실제로 확인할 수 있다**(T-344) — `execute_retention()`이 트랜잭션 진입 직후
`application_name`에 run_id를 싣는다(`'pinvi-retention-execute:' || run_id`, `is_local=true`라 이
트랜잭션이 끝나면 사라진다). `run_id`를 위 쿼리에서 얻은 값으로 바꿔 실행한다:

```sql
SELECT pid, state, wait_event_type, wait_event, query_start, now() - query_start AS duration
FROM pg_stat_activity
WHERE application_name = 'pinvi-retention-execute:<run_id>';
```

- **행이 없으면** 프로세스가 죽은 것이고, 위 표에 따라 **파괴적 작업은 롤백됐다.** 그대로 다시
  실행해도 안전하다. 필요하면 아래로 수동 종결한다.
- **`state = 'active'`면 기다린다.** 큰 배치는 오래 걸릴 수 있다.
- **`state = 'idle in transaction'`이면 기다려도 저절로 안 풀릴 수 있다** — 애플리케이션 코드가
  다음 문장을 실행하지 않고 멈춘 상태다. 다만 T-341의 `idle_in_transaction_session_timeout=60s`가
  있으므로, 이 상태가 60초를 넘겨도 지속된다면 그 자체가 이상 신호다(정상이라면 자동으로 끊긴다).
  `pg_terminate_backend(pid)`로 강제 종료한 뒤 재확인한다.

```sql
UPDATE app.retention_runs
SET status = 'rolled_back',
    error_message = 'stale executing reaped',
    completed_at = now()
WHERE run_id = '<run_id>' AND status = 'executing';
```

자동 정리 작업(reaper)은 **두지 않는다.** heartbeat가 없어 "살아 있는 장기 run"과 "죽은 run"을
구분할 수 없고, 순진한 reaper는 진행 중인 실행을 실패로 오기록해 감사 기록을 오염시킨다.

## 6. 중지 기준

- `RETENTION_PRECHECK_FAILED`: cutoff 이전 pending outbox 또는 chain bridge mismatch를 먼저 해결한다.
- `result.location.outbox_error`: 위치 원본 파기는 끝났고 처리 끝난 대기열 사본의 정리만 멈춘 것이다. 지운 만큼은 그대로이고
  다음 실행이 이어 지운다. 이틀 이상 이어지면 API 로그에서 오류 종류를 본다. 한 실행은 최대 100만 행까지 지운다.
- `RETENTION_KILL_SWITCH_DISABLED`: 환경변수와 재기동 상태를 확인한다.
- `RETENTION_CONFIRM_PHRASE_INVALID`: 요청 body의 confirm phrase를 확인한다.
- execute 중 DB 오류가 발생하면 추가 실행을 멈추고 `retention_runs`, API 로그, DB 트랜잭션 상태를
  확인한다. 운영 incident 가능성이 있으면 `docs/runbooks/security-incidents.md`로 전환한다.

## 7. 참고

- `docs/api/admin.md` §2.2
- `docs/compliance/lbs-act.md` §3.4
- `docs/architecture/user-location.md` §7
- `docs/execplan/retention-execution-dashboard.md`
