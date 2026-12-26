# Observability 운영 Runbook

Prometheus + cAdvisor + Grafana 기반 성능 측정/모니터링 절차. 포트는
`kor-travel-docker-manager`의 observability 대역을 따른다.

## 1. 포트

| 서비스            | Host 포트 | Container 포트 | URL                      |
| ----------------- | --------: | -------------: | ------------------------ |
| Prometheus        |   `12806` |         `9090` | `http://127.0.0.1:12806` |
| cAdvisor Exporter |   `12301` |         `8080` | `http://127.0.0.1:12301` |
| Blackbox Exporter |         - |         `9115` | compose 내부 전용        |
| Grafana           |   `12205` |         `3000` | `http://127.0.0.1:12205` |

FastAPI는 `GET /metrics`로 Prometheus exposition format을 노출한다. 기본 metric:

- `pinvi_api_http_requests_total`
- `pinvi_api_http_request_duration_seconds`
- `pinvi_api_http_requests_in_progress`
- `pinvi_api_db_pool_connections{state=size|checked_in|checked_out|overflow}`

`/health`, `/health/db`, `/metrics`는 요청 성능 metric에서 기본 제외한다.

Docker 이미지는 Uvicorn worker 1개(`PINVI_API_WORKERS=1`)지만 `docker exec`로 띄운 운영 스크립트도 같은 metric을 쓰므로 `apps/api/Dockerfile`은
`PROMETHEUS_MULTIPROC_DIR=/dev/shm/pinvi-prometheus`(컨테이너 tmpfs — 디스크 overlayfs 위 mmap 쓰기가 ext4 journal을
간헐적으로 기다려 event loop를 세웠다, 2026-12-12 n150. 진입점을 거치지 않으면 `app` import가 디렉터리를 만들고, 만들 수
없으면 임시 디렉터리 `pinvi-prometheus`로 바꾼다 — `app/core/prometheus_dir.py`)를 설정하고 container start 때 기존
multiprocess metric 파일을 비운다. 정리는 이미지 진입점(`apps/api/docker-entrypoint.sh`)이 하므로
배포가 command만 덮어써도(Manager compose의 `uvicorn … --port 12801`) 빠지지 않는다 — 예전에는
CMD 안에 있어 command override와 함께 사라졌다(2026-12-12). 정리는 시작 때 한 번뿐이다 — 컨테이너가 도는 동안 `docker exec`로 띄운 Python 프로세스(백업·운영 스크립트)가 `app` 모듈을 import하면 그 PID 파일이 다음 재시작까지 남아 counter·histogram에 더해진다(2026-12-11 n150 7일 16개·224KB). 그 규모라 주기 정리는 두지 않았다. 늘어나면 Common `kortravelcommon.prometheus_multiprocess.compact_dead_multiprocess_files`를 scrape 경로에 붙인다. 로컬 `uvicorn --reload` dev 실행은 단일 process
기준으로 동작한다.

## 2. 격리 smoke

API/Web을 격리 smoke project로 띄운 뒤 같은 wrapper로 observability profile을 추가한다.
운영·staging은 이 절차를 사용하지 않고 `kor-travel-docker-manager`의 승인된 target을
사용한다.

```bash
cd /mnt/f/dev/pinvi-codex
export PINVI_ENVIRONMENT=smoke
export PINVI_DOCKER_PROJECT=pinvi-app-smoke
scripts/docker-app.sh up
scripts/docker-app.sh observability
```

app smoke compose의 Prometheus scrape target:

- `prometheus:9090`
- `cadvisor:8080`
- `blackbox:9115`
- `host.docker.internal:12801/metrics` (WSL dev FastAPI)
- `pinvi-web-health-dev` → `http://host.docker.internal:12805/`
- `pinvi-dagster-health-dev` → `http://host.docker.internal:12802/server_info`

## 3. App smoke compose

```bash
cd /mnt/f/dev/pinvi-codex
export PINVI_ENVIRONMENT=smoke
export PINVI_DOCKER_PROJECT=pinvi-app-smoke
scripts/docker-app.sh up
scripts/docker-app.sh observability
```

app compose의 Prometheus scrape target:

- `prometheus:9090`
- `cadvisor:8080`
- `blackbox:9115`
- `app-api:8000/metrics`
- `pinvi-web-health` → `http://app-web:3000/`
- `pinvi-dagster-health` → `http://app-dagster:12802/server_info`

## 4. Grafana

Grafana datasource와 기본 dashboard는 provisioning으로 자동 등록된다.

| 파일                                                    | 역할                                  |
| ------------------------------------------------------- | ------------------------------------- |
| `infra/grafana/provisioning/datasources/prometheus.yml` | Prometheus datasource                 |
| `infra/grafana/provisioning/dashboards/default.yml`     | dashboard file provider               |
| `infra/grafana/dashboards/api-performance.json`         | Overview dashboard                    |
| `infra/grafana/dashboards/api-http.json`                | API p95/error/in-flight               |
| `infra/grafana/dashboards/db-pool.json`                 | SQLAlchemy DB pool / DB-facing route  |
| `infra/grafana/dashboards/websocket.json`               | Trip WebSocket connection/message     |
| `infra/grafana/dashboards/etl-backup.json`              | Web/Dagster health + ETL/backup route |

Admin 콘솔 `/admin/grafana` 기본 embed URL은
`http://localhost:12205/d/pinvi/overview?orgId=1&kiosk=tv`다. 운영에서는
`infra/.env.prod`의 `NEXT_PUBLIC_GRAFANA_URL=https://grafana.example.com` 및
`NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH` placeholder를 실제 값으로 바꾼 뒤 Web 이미지를
다시 빌드한다. `GET /admin/grafana/health`는 관리자 로그인이 필요한 PinVi API의 서버사이드 probe이므로 app compose의 API 컨테이너에
`PINVI_GRAFANA_HEALTH_URL=http://grafana:3000`을 사용한다.

## 5. 검증

```bash
# 토큰은 명령 인자로 남기지 않는다.
printf 'header = "Authorization: Bearer %s"\n' "$PINVI_METRICS_TOKEN" | curl -fsS -K - http://127.0.0.1:12801/metrics | grep pinvi_api_http_requests_total
printf 'header = "Authorization: Bearer %s"\n' "$PINVI_METRICS_TOKEN" | curl -fsS -K - http://127.0.0.1:12801/metrics | grep pinvi_api_db_pool_connections
curl -fsS http://127.0.0.1:12806/-/ready
curl -fsS http://127.0.0.1:12205/api/health
```

Prometheus UI의 **Status → Targets**에서 `pinvi-api-dev` 또는 `pinvi-api`가
`UP`인지 확인한다. Web/Dagster는 `pinvi-web-health*`, `pinvi-dagster-health*` target의
`probe_success`가 `1`이면 정상이다. Dagster profile을 올리지 않은 환경에서는 해당 target이
`DOWN`일 수 있으므로, release smoke에서는 `etl`/`observability` profile을 함께 켠 뒤 확인한다.

## 6. 운영 주의

- `/metrics`는 `Authorization: Bearer <PINVI_METRICS_TOKEN>`으로 읽는다. 토큰은 공백 없는 ASCII 32자 이상이다.
  API에 토큰이 없거나 형식이 틀리면 404, 요청의 토큰이 없거나 다르면 401이다. 지표에 PII를 싣지 않는다.
- 토큰을 처음 켜거나 바꿀 때는 Prometheus가 새 토큰을 보내게 한 뒤 API를 바꾼다. API와 Prometheus의 값이 다른 동안 수집이 끊긴다.
- geofence strict 모드에서도 내부 Prometheus scrape가 막히지 않도록 `/metrics`는
  `PINVI_GEOFENCE_BYPASS_PATHS` 기본값에 포함한다.
- Grafana 기본 admin password는 운영 `.env`에서 반드시 교체한다.

## 7. 경보 규칙 (n150 중앙 Prometheus)

정본은 `infra/prometheus/alerts.yml`이다(이 저장소의 dev Prometheus는 읽지 않는다). 동작 시험은
`tests/prometheus/alerts_test.yml`이고, CI `prometheus-rules` job이 운영과 같은 `prom/prometheus:v2.53.1` promtool로
`check rules`·`test rules`를 돌린다. 지표 이름은 `apps/api/tests/unit/test_prometheus_alert_rules.py`가 API 코드와 대조한다.

| 경보 | 식 | for | severity |
|---|---|---|---|
| `PinviWebAdminRolesIssue` | `sum by (issue) (increase(pinvi_web_admin_roles_issues_total{job="pinvi-api"}[1h])) > 0` | 없음 | warning |
| `PinviApiScrapeDown` | `up{job="pinvi-api"} == 0` | 5m | warning |

`pinvi-api`는 Manager `config/prometheus/prometheus.yml`의 registry 파생 job(n150 `127.0.0.1:12801` `/metrics`)이다.

평가·발송은 Manager가 한다(Manager ADR-70). 반영 절차:

1. PinVi를 n150에 배포한다(규칙이 고르는 지표가 운영에 먼저 있어야 한다).
2. Manager 저장소 PR로 `config/prometheus/rules/pinvi.yml`을 이 파일로 **통째로** 바꾸고 머리에
   `# source: pinvi@<n150에 배포된 PinVi sha> infra/prometheus/alerts.yml`을 적는다. 사본은 손으로 고치지 않는다.
3. Manager release 반영 뒤 n150에서 `prometheus`를 `up -d --no-deps --force-recreate`로 다시 만든다
   (lifecycle API가 없어 `/-/reload`는 쓰지 않는다).
4. 확인: 중앙 Prometheus `/api/v1/rules`에 두 규칙이 보이고, `pinvi_web_admin_roles_issues_total{job="pinvi-api"}`가
   issue 다섯 개 0으로 보인다. 발화한 경보는 Alertmanager 없이 Manager 수집 경보(`prometheus_alerts`)가 Telegram으로 보낸다
   (`warning`은 매일 요약, description은 600자 안).

규칙을 바꾸면 여기서 고치고 promtool 시험을 함께 고친 뒤, 배포 → 2~3을 다시 한다.
