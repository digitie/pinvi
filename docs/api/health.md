# Health API (`/health*`)

라이브니스 + DB 연결 + 외부 의존 헬스 체크. 공통 규약 [`common.md`](./common.md).

## 1. Endpoint

### 1.1 `GET /health`

```http
GET /health
```

응답 200:

```jsonc
{ "status": "ok", "service": "pinvi-api", "version": "v1.0.0", "git_sha": "abc123" }
```

- 인증 없음, rate limit 없음
- Loki / Promtail / Sentry transaction 노이즈 제외 대상 (이름이 `/health*`로 시작하면 필터)
- Docker `healthcheck:` 의 진입점

### 1.2 `GET /health/db`

```http
GET /health/db
```

응답 200:

```jsonc
{ "status": "ok", "database": "ok", "latency_ms": 4 }
```

- `SELECT 1` 1회 + 시간 측정
- 실패 → `503 SERVICE_UNAVAILABLE` + `{"error": {"code": "DB_UNAVAILABLE", "details": {"reason": "..."}}}`

### 1.3 `GET /health/admin-login`

관리 API를 열 수 있는 설정인지만 답한다. 이유는 시작 로그(`pinvi.admin_login.unavailable`)와 `pinvi-deploy-check`가 알린다. 배포 이미지의 `healthcheck`에는 쓰지 않는다.

- 정상 → `200` + `{"ready": true}`
- 아니면 → `503` + `{"ready": false}`

### 1.4 `GET /health/cache-target-sync`

Map cache target 동기화가 정상인지만 답한다. 정상이든 아니든 `200`이고, 동기화를 꺼 둔 동안은 `false`다.

- `{"ready": true}` 또는 `{"ready": false}`

자세한 상태는 관리자와 운영자가 `GET /admin/ops/pinvi/cache-target-sync`로 본다. `enabled`, `ready`, `disabled_reason`,
현재 `restore_epoch`, local/remote ACK cursor, 밀린 수, 마지막 snapshot과 대조 상태, 마지막 오류 코드를 준다. 접속 정보와 오류 본문은
담지 않는다. 기본 off는 `disabled_reason=network_disabled_by_default`다.

### 1.4.1 `GET /health/feature-reference-reconciliation`

Map 참조 맞추기가 정상인지만 답한다. 까닭은 서버 로그에 남는다. 배포 이미지의 `healthcheck`가 부른다.

- 정상이거나 꺼 두었으면 → `200` + `{"ready": true}`
- 아니면 → `503` + `{"ready": false}`

### 1.5 `GET /health/external`

```http
GET /health/external
```

응답 200:

```jsonc
{
  "data": {
    "kor_travel_map": { "status": "ok", "latency_ms": 12 },
    "rustfs": { "status": "ok", "latency_ms": 8 },
    "resend": { "status": "ok", "rate_limit_remaining": 95 },
    "kakao_map": { "status": "ok" },
  },
}
```

- `kor_travel_map`: kor-travel-map API `/debug/health` 또는 OpenAPI health 경로 호출
- `rustfs`: HeadBucket 호출
- `resend`: `/domains` GET (선택, rate limit 보호 위해 5분 캐시)
- `kakao_map`: SDK 로드 가능 여부는 클라이언트 측 (서버는 X)
- 각 의존이 down이어도 본 endpoint 자체는 `200`. 개별 status에 `error` 명시

### 1.6 `GET /readyz`

요청을 받을 준비가 됐는지. 지금은 DB만 본다. `/health/db`와 달리 성공과 실패의 본문 모양이 같다.

- 정상 → `200` + `{"status": "ok", "ready": true, "components": [{"name": "db", "status": "ok", "latency_ms": 4.1}]}`
- 아니면 → `503` + `status`는 `degraded`, `ready`는 `false`, 구성 요소의 `status`는 `failed`나 `timeout`

요청 지표에는 세지 않는다(`PINVI_PROMETHEUS_EXCLUDE_PATHS`). 점검이 받은 503이 서버 오류율 경보를 울리지 않게 한다.

### 1.7 `GET /version`

앱의 버전과 이미지를 만든 커밋. 이미지 밖에서 돌면 `commit`은 `null`이다.

```jsonc
{ "service": "pinvi-api", "version": "1.0.0", "commit": "0123456789abcdef0123456789abcdef01234567" }
```

## 2. Uptime 모니터링

UptimeRobot 또는 Better Stack이 `/health`를 5분 주기로 외부에서 ping. 운영 환경
에서만 활성. SPEC V8 N-4 / `docs/spec/v8/00-infrastructure.md` §2.7.

## 3. Prometheus metrics

`GET /metrics`는 Prometheus scrape용 성능 metric endpoint다. `Authorization: Bearer <PINVI_METRICS_TOKEN>`으로
읽는다. API에 토큰이 없거나 형식이 틀리면 404, 요청의 토큰이 없거나 다르면 401이다. PII를 내보내지 않는다.

- `pinvi_api_http_requests_total`
- `pinvi_api_http_request_duration_seconds`
- `pinvi_api_http_requests_in_progress`

자세한 실행 절차는 [`observability.md`](../runbooks/observability.md).

## 4. AI agent 구현 체크리스트

- [ ] `apps/api/app/api/v1/healthz.py` (네이밍은 `health` 모듈)
- [ ] FastAPI Depends 없이 inline 함수 (DB 의존성 없는 `/health`)
- [ ] `apps/api/app/services/health.py` (외부 의존 헬스)
- [x] Docker `HEALTHCHECK` — curl exec 형식(셸 없음), `/health`·`/health/db`·`/health/feature-reference-reconciliation`을 curl 한 번에 `--fail-early`로(`apps/api/Dockerfile`, H1)
- [ ] Sentry / Loki에서 `/health*` transaction 필터
- [ ] (선택) `/health/external` 결과를 Admin 대시보드에 표시
