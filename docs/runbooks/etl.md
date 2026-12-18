# ETL Runbook (`apps/etl` Dagster)

Dagster code location은 `apps/etl`에 분리 (ADR-006). ADR-026 이후 kor-travel-map
feature provider 적재는 `kor-travel-map` 독립 프로그램이 소유한다. 본 저장소의
Dagster는 Pinvi `app` schema 소유 job(KASI 특일/출몰시각, 알림, 보존정책 등)을
실행한다.

## 1. 책임 분담

| 영역                      | 본 저장소 (`apps/etl`) | `kor-travel-map`     |
| ------------------------- | ---------------------- | -------------------- |
| Dagster code location     | `app` schema job       | feature provider job |
| KASI 특일/출몰시각        | ✓                      | ✗                    |
| 알림/outbox/PII retention | ✓                      | ✗                    |
| Schedule / Sensor         | ✓                      | 자체 운영            |
| 변환 (provider raw → DTO) | ✗                      | ✓                    |
| 적재 (`feature.*` schema) | ✗                      | ✓                    |
| Record Linkage            | ✗                      | ✓                    |

## 2. 구조

> ADR-045 Phase 6(T-210c) 정합: 아래는 **현재 구현된 파일**과 **계획(미구현)**을
> 구분한다. Pinvi `apps/etl`에는 feature/provider 적재 Dagster 코드가 없으며
> (그 책임은 `kor-travel-map` 소유), 따라서 이관할 "레거시 feature provider
> 스켈레톤"은 존재하지 않는다. 신규 asset은 `app` schema 소유 job일 때만 여기 둔다.

현재 구현(2026-09-19):

```
apps/etl/
├── Dockerfile                            # 이미지 하나로 webserver/daemon/code-server 3역 (ADR-069)
├── dagster.yaml                          # instance 설정 — Postgres storage (PR #558)
├── workspace.yaml                        # webserver/daemon → code-server(gRPC) 접속 (ADR-069)
├── pyproject.toml                       # dagster + Pinvi app-owned ETL deps
├── pinvi/
│   ├── __init__.py
│   └── etl/
│       ├── __init__.py
│       ├── definitions.py               # Dagster code location entry (sensors=[pinvi_run_failure_sensor])
│       ├── resources.py                 # PinviDatabaseResource, KasiResource, KorTravelWeatherResource
│       ├── schedules.py                 # KASI cron + email/telegram/retention/location/weather cron
│       ├── jobs.py                      # kasi_poi_rise_set_job (POI 출몰시각 one-shot)
│       ├── sensors.py                   # pinvi_run_failure_sensor (ADR-050 실패 통지, T-291)
│       ├── retention_watch.py           # 예약 파기 영수증 판정(ADR-083, Dagster 비의존 — API 통합 시험이 같은 함수를 쓴다)
│       └── assets/
│           ├── __init__.py
│           ├── pinvi_email_outbox.py
│           ├── pinvi_kasi_special_days.py
│           ├── pinvi_location_log_archive.py
│           ├── pinvi_pii_retention.py
│           ├── pinvi_telegram_system_outbox.py
│           └── pinvi_weather_retention_horizon.py
└── tests/
    ├── test_definitions.py
    ├── test_dagster_topology.py          # dagster.yaml/workspace.yaml 배포 계약 (ADR-069)
    ├── test_run_failure_sensor.py
    ├── test_email_outbox.py
    ├── test_kasi_special_days.py
    ├── test_location_log_archive.py
    ├── test_pii_retention.py
    ├── test_telegram_system_outbox.py
    ├── test_resources.py
    └── test_weather_retention_horizon.py
```

### 2.0 배포 topology — code-server 분리 (ADR-069, 2026-09-19)

같은 이미지를 command만 바꿔 세 역할로 띄운다(Map·kor-travel-weather와 같은 형태):

| 역할 | 포트 | command | 유저 코드 import |
| --- | --- | --- | --- |
| `pinvi-dagster` (webserver) | `12802` | `dagster-webserver -w workspace.yaml` | ✗ |
| `pinvi-dagster-daemon` | 없음(내부) | `dagster-daemon run -w workspace.yaml` | ✗ |
| `pinvi-dagster-code-server` | `12803` | `dagster api grpc -m pinvi.etl.definitions` | ✓ (유일) |

`pinvi.etl.definitions`를 실제로 import하고 매 run의 forked subprocess를 갖는
프로세스는 code-server 하나뿐이다. webserver/daemon은 `workspace.yaml`의
`grpc_server` 항목으로 그 프로세스에 접속만 하므로, job 코드의 버그나 무거운
import가 UI 응답성이나 schedule/sensor tick 자체를 끌고 내려가지 않는다.
`host: 127.0.0.1`인 이유는 PinVi 배포(Manager compose·자체 dev compose 모두)가
`network_mode: host`이기 때문이다 — bridge network 서비스명 DNS가 없다(weather의
`host: dagster-code-server`를 그대로 베끼지 않는 이유).

`dagster.yaml`/`workspace.yaml`은 **마운트가 아니라 이미지에 굽는다** — 마운트가
빠지면 각각 "조용히 SQLite로 대체"·"`-w`가 파일을 못 찾아 즉시 죽음"으로 실패
모드가 갈리지만, 어느 쪽이든 이미지 자체가 자기완결적이어야 로컬 smoke와
프로덕션이 갈리지 않는다.

Manager compose(`kor-travel-docker-manager/docker-compose.yml`)가 세 서비스의
실제 정의(command/depends_on/healthcheck)를 소유한다 — 이 저장소의
`infra/docker-compose*.yml`은 로컬 smoke 전용이며 프로덕션 topology의 정본이
아니다(`docs/runbooks/deploy.md` 참조).

계획(미구현 — `app` schema 소유 job 후보):

```
pinvi/etl/
└── assets/
    └── pinvi_telegram_weekly.py         # (계획) 주간/일간 사용자 브리프 — D-11/D-1
```

## 2.1 App-Owned Job 표준 (ADR-050)

신규 `apps/etl` job은 ADR-050을 기본 게이트로 삼는다.

- Pinvi `app` schema 소유 job만 추가한다. `feature` / `provider_sync` schema,
  provider raw → DTO 변환, dedup, coverage 갱신은 `kor-travel-map`에 먼저 PR.
- import 시점 DB/network/file write side effect 금지. DB engine과 외부 client는 resource에서
  lazy 생성한다.
- schedule은 항상 `execution_timezone="Asia/Seoul"`을 명시한다.
- transient failure가 가능한 job은 기본 `RetryPolicy(max_retries=3, delay=60,
backoff=Backoff.EXPONENTIAL)`를 쓴다. queue worker/provider client가 이미 retry를 하면
  이중 retry를 피한다.
- `python-*-api` client를 부르는 asset은 그 호출 구간을
  common `kortravelcommon.dagster_retry.fail_fast_on_terminal("<provider>")`로 감싼다(2026-12-17 공용화 —
  옛 `pinvi.etl.provider_errors`). 예외 사슬에 형식 변경 오류(`*SchemaDriftError`이고 `retryable`이 True가
  아님, 또는 `result_code="SCHEMA_DRIFT"`)나 일일 한도 소진(`failure_kind="quota"`·`"rate_limit"`, HTTP 429 제외)이
  있으면 `Failure(allow_retries=False)`로 바꿔 RetryPolicy를 건너뛴다(같은 요청은 같은 답 — 대기·할당량만 쓴다).
  5xx·timeout·HTTP 429처럼 재시도할 만한 실패는 그대로 통과한다. `apps/etl/tests/test_provider_errors.py`가 새
  provider resource를 쓰는 asset이 이 helper를 쓰는지 본다.
- mutating job은 idempotency key를 갖는다. 예: daily/month bucket, provider business key,
  `(category, idempotency_key)` unique key, 또는 `FOR UPDATE SKIP LOCKED` queue claim.
- log/run metadata는 bounded summary만 남긴다. PII, secret, raw token, full URL query,
  긴 raw payload 금지.
- retry 소진 실패는 `run_failure_sensor`가 Sentry와
  시스템 Telegram outbox `ops_console.ops_outbox`(channel `telegram`, 0116부터 — 옛 `app.telegram_system_notification_outbox`는 이관 원천)로 전달한다. asset/job에서 Telegram을 직접 호출하지 않는다.
- PII delete/anonymize, location archive/delete, backup/restore 같은 파괴적 작업은 Sprint 5에서
  dry-run만 허용한다. 실제 실행은 kill-switch, `access_reason`, admin audit, staging mutating e2e,
  rollback 절차가 있는 별도 task에서 연다.

## 3. KASI asset 구조

```python
# apps/etl/pinvi/etl/assets/pinvi_kasi_special_days.py
from dagster import asset, AssetExecutionContext, Backoff, RetryPolicy


@asset(
    group_name="pinvi_kasi",
    retry_policy=RetryPolicy(max_retries=3, delay=60, backoff=Backoff.EXPONENTIAL),
    description="KASI 특일 정보를 과거 6개월 ~ 미래 18개월 범위로 upsert",
)
async def pinvi_kasi_special_days(
    ctx: AssetExecutionContext,
    db: PinviEngineResource,
    kasi: KasiResource,
) -> dict:
    # month bucket: today - 6 months through today + 18 months, inclusive
    # call python-kasi-api special day namespaces and upsert app.kasi_special_days
    ...
```

> **2026-11-17 은퇴(0109)**: KASI 해·달 출몰 저장 표(`trip_day_rise_sets`·`trip_poi_rise_sets`)와 그 Dagster job(`pinvi_trip_day_rise_sets`·`kasi_poi_rise_set_job`)은 없어졌다. 일출·일몰·월출·월몰은 API가 응답을 만들 때 `astral`로 계산한다(`apps/api/app/services/sun_times.py`, KASI 고시값과 ±1분). 아래 서술은 은퇴 전 기록이다.

POI 출몰시각은 정기 asset이 아니라 POI 생성 시 enqueue되는 job이다.
`python-kasi-api`의 `rise_set.location`으로 "위치별 해달 출몰시각 정보조회"를
호출하고 `app.trip_poi_rise_sets`에 1회 저장한다.

구현 상태(2026-06-05): `pinvi_kasi_special_days` asset,
`kasi_special_days_job` schedule, `kasi_poi_rise_set_job` one-shot job이 등록되어
있다. 날짜와 좌표가 있는 POI는 API 생성 시 `status='pending_fetch'` row를 만들고,
Dagster job은 해당 row를 `success` 또는 `failed`로 전이한다.

### 3.1 Email outbox asset

구현 상태(2026-06-28, job 통합 2026-12-12): `pinvi_email_outbox` asset은
`pinvi_outbox_watch_job`(telegram system outbox 점검과 한 run, `pinvi_outbox_watch_schedule`)으로
돈다. 15분마다 `app.email_queue`를 읽어 pending due/backoff/stuck, failed,
bounced, complained, retry exhausted, template별 실패율을 PII 없이 bounded metadata로 남긴다.
실제 발송 source of truth는 FastAPI lifespan `email_outbox_worker_lifespan`이며, Dagster asset은
운영 점검과 Admin summary 노출만 담당한다. hard-bounce/complaint suppression 집행은 T-277 범위다.

### 3.2 PII retention asset

구현 상태(2026-06-29): `pinvi_pii_retention` asset과 `pinvi_pii_retention_job` schedule이
등록되어 있다. 매일 KST 05:30(ADR-083 — 예약 파기 04:45 뒤) `app` schema의 삭제 계정 PII, OAuth identity, 만료 verification/reset
token, 오래된 session, 만료 OAuth transient row를 집계한다. 6개월 초과 `location_access_log`는
`pinvi_location_log_archive`가 단독으로 집계하고, `admin_audit_log` PII 후보는 `/admin/etl`과
`/admin/retention`의 별도 `audit_retention` summary로만 집계한다. metadata와 API 응답에는 카운트와
cutoff만 남기고 user id, email, token hash, 원본 위치 좌표는 남기지 않는다.

이 asset은 destructive 작업을 하지 않는 dry-run 전용이다. 실제 delete/anonymize/archive 실행,
kill-switch, evidence log, Admin retention dashboard는 T-276 범위다. `admin` / `operator` /
`cpo` 역할이 있는 삭제 계정은 후보에서 제외하고 `excluded_privileged_deleted_users`로만 보고한다.

### 3.3 Location log archive asset

구현 상태(2026-06-28): `pinvi_location_log_archive` asset과
`pinvi_location_log_archive_job` schedule이 등록되어 있다. 매일 KST 04:30
`app.location_access_log`의 6개월 초과 archive 후보, archive tail `content_hash`와 active head
`prev_hash`의 bridge 상태, 미처리 `app.location_audit_outbox` blocker, purpose별 후보 수를
집계한다.

이 asset은 destructive 작업을 하지 않는 dry-run 전용이다. metadata와 `/admin/etl/summary`
응답에는 row count, log id, hash bridge 상태, cutoff만 남기고 user id, raw coordinate, IP 원문은
남기지 않는다. 실제 archive/delete/anonymize 실행과 archive table/chain tail join 정책은
T-276 kill-switch/dashboard/evidence log 범위다.

### 3.4 Telegram system outbox asset

구현 상태(2026-06-28, job 통합 2026-12-12): `pinvi_telegram_system_outbox` asset은
email outbox 점검과 같은 `pinvi_outbox_watch_job`으로 돈다. 15분마다
시스템 Telegram outbox(`ops_console.ops_outbox`(channel `telegram`, 0116부터 — 옛 `app.telegram_system_notification_outbox`는 이관 원천))의 pending due/backoff/stuck, sent, skipped,
failed, retry exhausted, category별 retry exhausted 비율을 집계한다.

이 asset은 발송을 수행하지 않는 운영 점검 전용이다. 실제 발송 source of truth는 FastAPI
lifespan `telegram_outbox_worker_lifespan`이며, Dagster asset은 retry/backoff 상태와
Admin summary 노출만 담당한다. metadata와 `/admin/etl/summary` 응답에는 category와 count만
남기고 payload, message text, user id, chat id, token, last_error 원문은 넣지 않는다.

### 3.5 Weather retention horizon guard asset (ADR-068 게이트 G-3, T-367)

구현 상태(2026-09-17): `pinvi_weather_retention_horizon_guard` asset과
`pinvi_weather_retention_horizon_job` schedule이 등록되어 있다. 매일 KST 05:00
`kor-travel-weather`의 공개 read 표면(인증 불필요)을 호출해 **실효 보존**을
직접 측정한다 — 그 서비스가 선언하는 설정값을 신뢰하지 않는다.

측정 절차: 서울시청 좌표(37.5665, 126.9780)로 `GET /v1/weather/resolve`해 대표
anchor `location_id`를 얻고, `GET /v1/weather/locations/{id}/forecast`를 **`from`
없이** 호출한다 — 그 endpoint는 `from`을 생략하면 가장 오래된 행부터 열어 주므로
(`docs/integrations/kor-travel-weather.md` §2), 살아남은 가장 오래된 행의
`known_at`(없으면 `collected_at`)과 지금 사이 간격이 곧 실효 보존 일수다. 임계
**6일** 미만이거나 데이터가 아예 없으면 asset이 실패한다 — **의도된 동작**이다.
임계는 2026-10-13 소유자 결정(ADR-073)으로 15일에서 6일로 내려갔다
(`kor-travel-weather` 보존 16일 → 7일, 하루 여유 — 05:00 측정값은 보존이 정확히 7일이어도
대략 7일 + 5시간 − 기준 location의 today−7 첫 행 시각이라 임계 7은 거짓 실패한다). 일회성으로 다른 임계가 필요하면 run config
`min_retention_days`를 넘긴다.

DB에 쓰지 않고 kor-travel-weather의 이미 정규화된 응답 필드 2개만 읽으므로 provider
raw → DTO 변환(ADR-068 관련 금지룰 3)에 해당하지 않는다.

## 4. Resource

```python
# apps/etl/pinvi/etl/resources.py
from dagster import ConfigurableResource, ResourceParam
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from kasi import AsyncKasiClient


class PinviEngineResource(ConfigurableResource):
    dsn: str
    pool_size: int = 10

    def create_engine(self) -> AsyncEngine:
        return create_async_engine(self.dsn, pool_size=self.pool_size, pool_pre_ping=True)


class KasiResource(ConfigurableResource):
    service_key: str
    timeout: float = 10.0

    def create_client(self) -> AsyncKasiClient:
        return AsyncKasiClient(service_key=self.service_key, timeout=self.timeout)


class KorTravelWeatherResource(ConfigurableResource):
    """`kor-travel-weather` 공개 read 전용 최소 httpx client (T-367, 인증 불필요)."""

    base_url: str
    timeout: float = 10.0

    def create_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=self.base_url, timeout=self.timeout)
```

### 4.9 배포 뒤: 은퇴한 instigator 멈추기(2026-12-12, T-DAGSTER-RUN-COST)

인프라 재시도 sensor 5개(`pinvi_infra_retry_<job>`)와 outbox 점검 schedule 2개(`pinvi_email_outbox_schedule`·
`pinvi_telegram_system_outbox_schedule`)는 코드에서 빠졌지만 공유 instance(`dagster_shared.instigators`)에는
RUNNING 상태가 남아 daemon이 tick을 계속 쌓는다. ETL code server를 새 이미지로 띄운 뒤 그 컨테이너에서 한 번
실행한다(미리보기 → 멈춤, 다시 실행해도 안전, 다른 테넌트·현재 instigator는 건드리지 않음):

```bash
docker exec -i pinvi-dagster-code-server-latest python -m pinvi.etl.retired_instigators
docker exec -i pinvi-dagster-code-server-latest python -m pinvi.etl.retired_instigators --apply
```

확인: 같은 명령(미리보기)이 `retired RUNNING: 0`. 상태 행·옛 tick 이력은 지우지 않는다(정리는 instance 보존 정책 몫).

## 5. Schedule

```python
# apps/etl/pinvi/etl/schedules.py
from dagster import ScheduleDefinition, define_asset_job

kasi_special_days_job = define_asset_job("kasi_special_days_job", selection=["pinvi_kasi_special_days"])
# 같은 15분 주기의 읽기 전용 점검 둘을 run 하나로(2026-12-12). in-process executor — 재시도 대기는 op 안.
pinvi_outbox_watch_job = define_asset_job(
    "pinvi_outbox_watch_job",
    selection=["pinvi_email_outbox", "pinvi_telegram_system_outbox"],
    executor_def=executor_for(pinvi_email_outbox.op, pinvi_telegram_system_outbox.op),
)
pinvi_pii_retention_job = define_asset_job("pinvi_pii_retention_job", selection=["pinvi_pii_retention"])
pinvi_location_log_archive_job = define_asset_job(
    "pinvi_location_log_archive_job",
    selection=["pinvi_location_log_archive"],
)
pinvi_weather_retention_horizon_job = define_asset_job(
    "pinvi_weather_retention_horizon_job",
    selection=["pinvi_weather_retention_horizon_guard"],
)

schedules = [
    ScheduleDefinition(job=kasi_special_days_job, cron_schedule="30 3 * * *", execution_timezone="Asia/Seoul"),
    ScheduleDefinition(
        name="pinvi_outbox_watch_schedule",
        job=pinvi_outbox_watch_job,
        cron_schedule="*/15 * * * *",
        execution_timezone="Asia/Seoul",
    ),
    ScheduleDefinition(
        name="pinvi_pii_retention_schedule",
        job=pinvi_pii_retention_job,
        cron_schedule="30 5 * * *",
        execution_timezone="Asia/Seoul",
    ),
    ScheduleDefinition(
        name="pinvi_location_log_archive_schedule",
        job=pinvi_location_log_archive_job,
        cron_schedule="30 4 * * *",
        execution_timezone="Asia/Seoul",
    ),
    ScheduleDefinition(
        name="pinvi_weather_retention_horizon_schedule",
        job=pinvi_weather_retention_horizon_job,
        cron_schedule="0 5 * * *",
        execution_timezone="Asia/Seoul",
    ),
]
```

KST 강제. import 시점 DB / 네트워크 접근 X.

## 6. 환경변수 (Dagster 컨테이너)

| 환경변수                                   | 예시                                                      |
| ------------------------------------------ | --------------------------------------------------------- |
| `DAGSTER_HOME`                             | `/opt/pinvi/.dagster` (이미지 고정값, `dagster.yaml`/`workspace.yaml`을 여기서 읽는다) |
| `PINVI_DAGSTER_PG_URL`                     | `postgresql://pinvi_app@127.0.0.1:12800/pinvi_dagster` (instance storage, ADR-069) |
| `PINVI_DATABASE_URL`                       | `postgresql+asyncpg://pinvi:changeme@postgres:5432/pinvi` |
| `PINVI_RUSTFS_ENDPOINT_URL`                | `http://rustfs:9000`                                      |
| `PINVI_RUSTFS_BUCKET_FEATURE`              | `pinvi-feature-media`                                     |
| `DATA_GO_KR_SERVICE_KEY`                   | KASI 등 data.go.kr 공통 서비스키                          |
| `PINVI_KASI_SPECIAL_DAYS_LOOKBACK_MONTHS`  | `6`                                                       |
| `PINVI_KASI_SPECIAL_DAYS_LOOKAHEAD_MONTHS` | `18`                                                      |
| `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`        | 운영 값은 Manager compose 기본값(2026-10-15 odroid `http://192.168.1.13:12201`, ADR-074), `http://localhost:14101`은 개발 예시 (T-367, 인증 불필요 공개 read) |
| `PINVI_SENTRY_DSN`                         | (선택)                                                    |

`DATA_GO_KR_SERVICE_KEY`가 없으면 KASI live job은 skip/fail-fast 정책 중 하나를
명시한다. OpenAI API key는 사용하지 않는다.

> 이전 판(2026-06-28)에 있던 `PINVI_DAGSTER_DOWNLOAD_DIR`/`PINVI_DAGSTER_LOG_DIR`/
> `PINVI_DAGSTER_HOME`(밑줄 위치가 다른 오기)/`PINVI_ETL_CONFIG_PATH`는 코드
> 어디에서도 읽지 않는다 — 실제로 쓰인 적 없는 계획 문서 잔재였다. 2026-09-19
> ADR-069 갱신에서 제거했다.

## 7. 실행

### 7.1 로컬 dev

```bash
cd ~/pinvi-workspaces/pinvi-codex/apps/etl
UV_PYTHON=3.12 uv sync --locked --extra dev   # uv.lock에서만(uv 0.11.21)
uv run dagster dev --host 0.0.0.0 --port 12802   # UI + daemon http://localhost:12802
```

### 7.2 Docker

로컬 smoke(`infra/docker-compose.yml`/`infra/docker-compose.app.yml`)는 아직
webserver 단일 서비스다 — `apps/etl/Dockerfile`을 빌드하고 host network로
`12802`에 직접 bind한다(ADR-047 dev 운영 모델).

instance storage는 두 compose 모두 PostgreSQL의 **별도 database `pinvi_dagster`**다
(이미지에 구운 `dagster.yaml`이 `PINVI_DAGSTER_PG_URL`을 읽는다 — 이 env가 없으면 webserver가
`DagsterInvalidConfigError: ... "PINVI_DAGSTER_PG_URL" which is not set`으로 기동 중에 죽는다).
앱 DB와 가르는 이유는 테이블 이름 충돌이 아니다(PinVi Alembic 표는 `app.alembic_version`,
Dagster 것은 `public.alembic_version`): Dagster는 첫 기동에 자기 테이블을 스스로 만드는데 M05
runtime login은 `pinvi`에 테이블을 만들 수 없는 non-owner이고, Dagster 테이블을 M05의 소유·백업·
복원·hotswap 범위 밖에 두며, 운영(Manager)도 같은 `pinvi_dagster`로 가른다.

- app compose: `app-dagster`가 `app-dagster-db-init`(profile `etl`, one-shot)의 성공을 기다린다.
  그 one-shot(`infra/postgres/bootstrap-pinvi-dagster-db.sh`)이 `app-db-runtime-role` 뒤에
  `pinvi_dagster`와 그것만 소유하는 login `PINVI_DAGSTER_DB_USER`(기본 `pinvi_dagster_app`)를
  멱등하게 만들고 검증한다 — M05 role이 아니고, 앱 DB에 CONNECT가 없고, 앱 runtime role은
  `pinvi_dagster`에 붙지 못한다. 같은 이름의 role이 이미 있으면 그것이 이미 이 모양(평범한
  login, membership·다른 database 소유·앱 DB CONNECT 없음)일 때만 받고, 아니면 아무것도 바꾸기
  전에 exit 3으로 거부한다. 비밀번호는 `PINVI_DAGSTER_DB_PASSWORD`, 없으면
  `PINVI_APP_DB_PASSWORD`(없으면 smoke 기본값)를 쓴다 — 그때 두 login은 **권한으로만** 갈리고
  자격증명은 같다(app 비밀번호를 가진 쪽은 Dagster login으로도 붙는다). 자격증명까지 가르려면
  `PINVI_DAGSTER_DB_PASSWORD`를 따로 준다. 운영은 Manager의 `kor-travel-shared-db-init-pinvi`가
  app role 자체를 `pinvi_dagster` 소유자로 만든다(`PINVI_DAGSTER_PG_URL`도 app login).
- dev compose: `dagster-db-init`이 dev superuser로 `pinvi_dagster`를 만들고, `dagster`는 이미지의
  `DAGSTER_HOME`(`/opt/pinvi/.dagster`)을 쓴다.
- 두 compose 모두 볼륨은 `DAGSTER_HOME`이 아니라 `DAGSTER_HOME/storage`(compute log·local
  artifact)에만 붙인다 — `DAGSTER_HOME`에 붙이면 볼륨 사본이 구운 `dagster.yaml`을 가린다.

3-역할 분리(§2.0)를 로컬에서도
재현하려면 `command`를 code-server/daemon 각각으로 override하는 서비스를
추가한다:

```yaml
# infra/docker-compose.app.yml 예시 — 3역 재현
services:
  app-dagster-code-server:
    build:
      context: ..
      dockerfile: apps/etl/Dockerfile
    network_mode: host
    command: ['dagster', 'api', 'grpc', '-h', '0.0.0.0', '-p', '12803', '-m', 'pinvi.etl.definitions']
    environment:
      PINVI_DATABASE_URL: postgresql+asyncpg://pinvi:changeme@127.0.0.1:12800/pinvi
      PINVI_DAGSTER_PG_URL: postgresql://pinvi_app@127.0.0.1:12800/pinvi_dagster

  app-dagster:
    build:
      context: ..
      dockerfile: apps/etl/Dockerfile
    network_mode: host
    depends_on: [app-dagster-code-server]
    command: ['dagster-webserver', '-h', '0.0.0.0', '-p', '12802', '-w', '/opt/pinvi/.dagster/workspace.yaml']
    environment:
      PINVI_DATABASE_URL: postgresql+asyncpg://pinvi:changeme@127.0.0.1:12800/pinvi
      PINVI_DAGSTER_PG_URL: postgresql://pinvi_app@127.0.0.1:12800/pinvi_dagster

  app-dagster-daemon:
    build:
      context: ..
      dockerfile: apps/etl/Dockerfile
    network_mode: host
    depends_on: [app-dagster-code-server]
    command: ['dagster-daemon', 'run', '-w', '/opt/pinvi/.dagster/workspace.yaml']
    environment:
      PINVI_DATABASE_URL: postgresql+asyncpg://pinvi:changeme@127.0.0.1:12800/pinvi
      PINVI_DAGSTER_PG_URL: postgresql://pinvi_app@127.0.0.1:12800/pinvi_dagster
```

프로덕션(N150)의 정본은 이 저장소가 아니라 `kor-travel-docker-manager`
`docker-compose.yml`의 `pinvi-dagster`/`pinvi-dagster-daemon`/
`pinvi-dagster-code-server` 서비스다 — 위 예시는 로컬 재현용이다.

## 8. Soak (장시간 검증)

`scripts/etl-soak-*.sh` (v1 자산 일부 재사용 + 라이브러리 분리 반영).

```bash
# 초기화 + 시작
scripts/etl-soak-reset-and-start.sh --yes

# 상태 확인
scripts/etl-soak-status.sh

# 모니터링 (실패 시 alert)
scripts/etl-soak-monitor.sh --strict

# 모든 asset trigger
scripts/etl-soak-trigger-all.sh

# 백그라운드
scripts/etl-soak-background-start.sh
```

soak config: `config/etl-datasets.soak.json` (12시간 이내 schedule로 압축).

마커 파일: `.tmp/etl-soak/started-at`.

## 8.1 Admin live gate

구현 상태(2026-06-28, T-243): `/admin/etl/summary`는 Pinvi Dagster
`/server_info`와 `/graphql`을 읽어 code location repository/job/asset/schedule, 최근 run
상태를 live snapshot으로 반환한다. `server_info` 실패는 `pinvi.status=down`, GraphQL 실패는
`pinvi.status=degraded`로 강등하고, static app-owned registry와 outbox/retention summary는 계속
반환한다.

검증 기준:

- `/server_info`가 `dagster_version`, `dagster_webserver_version`, `dagster_graphql_version`을
  반환한다.
- GraphQL `repositoryOrError`(`pinvi.etl.definitions` location으로 좁힌 조회)에서 app-owned jobs,
  assets, schedules가 보인다.
- 모든 schedule의 `execution_timezone`은 `Asia/Seoul`이다.
- `runsOrError(limit=5, filter=.dagster/repository=__repository__@pinvi.etl.definitions)`의 최신 run status를 `/admin/etl` Pinvi job row에 표시한다.
- run tag 값은 Admin 응답에 싣지 않는다. 최신 run은 `run_id`, `status`, `job_name`,
  timestamp만 노출한다.

## 9. 알림 정책 (Sentry + Telegram)

### 9.1 Dagster `run_failure_sensor`

```python
# apps/etl/pinvi/etl/sensors.py
from dagster import RunFailureSensorContext, run_failure_sensor
import sentry_sdk

@run_failure_sensor
def on_run_failure(context: RunFailureSensorContext):
    sentry_sdk.capture_message(...)
    # admin_notifications row insert
    # ops_console.ops_outbox row insert (channel telegram, 수신자 admin, dedupe run_id)
```

retry 소진된 마지막 시도에서만 발송 (`RetryPolicy(max_retries=3)` 모두 실패 후).

### 9.2 Outbox 발송

API lifespan worker가 common `process_outbox`로 `ops_console.ops_outbox`(channel `telegram`) 대기 행을
전송 한도 안에서 처리한다 — 30초~4시간 backoff, 최대 5회.

## 10. 데이터 정책

- raw provider 응답 long-term 저장은 소유 서비스에서만 한다. kor-travel-map feature
  provider raw는 kor-travel-map `source_records` 책임이고, KASI 특일/출몰시각 raw는
  Pinvi `app` schema의 `raw_payload`에 보존한다.
- 위치 좌표는 외부 표면에서 `(lon, lat)`를 유지한다. kor-travel-map feature 공간 컬럼은
  kor-travel-map이 관리한다.
- KST 시간축 (`Asia/Seoul`). UTC 저장 + 응용 변환
- key 마스킹: `serviceKey`, `certkey`, `apiKey`, `token`

## 11. AI agent 작업 체크리스트

새 asset 추가:

- [ ] Pinvi `app` schema 소유 job인지 확인. feature provider job이면
      `kor-travel-map`에 먼저 PR
- [ ] import 시점 DB/network/file write side effect가 없는지 확인
- [ ] schedule timezone `Asia/Seoul` 명시
- [ ] retry policy 또는 retry를 끄는 이유 명시
- [ ] idempotency key / unique constraint / queue claim 기준 명시
- [ ] PII, secret, raw token, full URL query가 log/run metadata에 남지 않는지 확인
- [ ] 본 저장소 `apps/etl/pinvi/etl/assets/<name>.py` 또는 `jobs.py` 추가
- [ ] `apps/etl/pinvi/etl/resources.py`에 필요한 client resource 추가
- [ ] `apps/etl/pinvi/etl/schedules.py` cron 추가
- [ ] `apps/etl/tests/test_asset_<name>.py`에 해당하는 helper 테스트 추가
- [ ] `run_failure_sensor` → Sentry/outbox 알림 흐름 검증
- [ ] 파괴적 작업은 dry-run 기본값과 실제 실행 gate 문서화
- [ ] 본 runbook + 추적 문서 갱신

## 12. 트러블슈팅

| 증상                                 | 원인                           | 해결                                        |
| ------------------------------------ | ------------------------------ | ------------------------------------------- |
| `dagster dev` 시작 안 됨             | 의존성 누락                    | `uv sync --locked --extra dev` 후 pyproject 확인 |
| Schedule이 cron에 안 맞춰 실행       | timezone 미설정                | `execution_timezone="Asia/Seoul"` 명시      |
| Asset 실패 무한 재시도               | `RetryPolicy` 미설정           | 명시 + Sentry 알림                          |
| `import time DB/network access` 경고 | `definitions.py`에서 직접 호출 | resource로 분리                             |
| Soak `started-at` marker 없음        | `etl-soak-reset` 안 함         | `scripts/etl-soak-reset-and-start.sh --yes` |

## 13. 관련 문서

- `docs/kor-travel-map-integration.md` — kor-travel-map OpenAPI HTTP 호출 패턴
- `docs/integrations/kasi.md` — KASI 특일/출몰시각 계약
- `docs/api/admin.md` §9 — Admin ETL 화면
- `docs/integrations/sentry.md` — Dagster sensor 통합
- `docs/integrations/telegram.md` — Admin 알림
- ADR-006 — Dagster code location 분리
- ADR-050 — Pinvi app-owned Dagster job 표준
- ADR-069 — Dagster code-server(gRPC) 분리, instance storage Postgres 전환
