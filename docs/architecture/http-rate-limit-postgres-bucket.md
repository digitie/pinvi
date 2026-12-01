# HTTP rate limit의 Postgres 고정-window 버킷 — 설계 문서

> 이 문서는 **ADR-038**의 세부 설계다. 결정과 상태는 [ADR-038](../decisions.md#adr-038-http-rate-limit은-운영에서-postgres-고정-window-버킷을-사용한다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-038과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-038 결정 N`·`ADR-038 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: HTTP rate limit은 운영에서 Postgres 고정-window 버킷을 사용한다

- **상태**: accepted
- **날짜**: 2026-06-13
- **결정자**: Codex
- **컨텍스트**: T-195는 `/public/*`, 인증 사용자 경로, 로그인/가입/재설정 같은 abuse
  표면에 공통 rate-limit를 요구한다. 단순 process-local memory limiter는 Uvicorn worker
  2개에서 한도를 worker 수만큼 늘려 버린다. Redis는
  현재 Pinvi 운영 스택에 없고, Postgres는 이미 필수 의존이다.
- **결정**:
  - FastAPI 전역 `RateLimitMiddleware`를 둔다.
  - `PINVI_RATE_LIMIT_BACKEND=auto` 기본값은 `production`/`staging`에서 Postgres,
    `development`/`test`/`smoke`에서 memory를 사용한다.
  - 운영/staging Postgres backend는 `app.rate_limit_buckets`에 1분 fixed-window counter를
    atomic upsert로 저장한다.
  - bucket key는 정책명과 IP/user/token/email 식별자를 HMAC-SHA256으로 해시해 저장하고,
    원문 IP/email/token은 DB에 저장하지 않는다.
  - rate-limit 저장소 장애는 기본 fail-closed(`503 SERVICE_UNAVAILABLE`)다.
  - `/health`, `/health/db`, `/metrics`, `/docs`, `/redoc`, `/openapi.json`과 `OPTIONS`는
    rate-limit에서 제외한다.
- **2026-11-05 #653 보완**: 검증된 사용자 UUID별 양의 상한을 설정으로 네 사용자 정책에 적용한다. 대상의 유효 blocked가 우선하고 allowed도 상한을 우회하지 않는다. 비대상의 기존 선택 의미와 identity/HMAC 산식은 유지한다. 관리자 관측도 같은 한도를 사용한다. 전역 기본값은 바꾸지 않으며 운영 명단은 코드에 고정하지 않는다.
- **결과**:
  - 운영에서 다중 worker/두 노드가 같은 한도를 공유한다.
  - Redis 없이도 Sprint 6 운영 배포 전 abuse guard를 닫을 수 있다.
  - 모든 요청에 Postgres hit가 생기므로 고트래픽 전환 시 Redis/token-bucket ADR을
    새로 검토한다.
- **후속**:
  - T-195 구현: `app.rate_limit_buckets` migration, `RateLimitMiddleware`, 단위 테스트,
    API 문서 갱신.
  - T-108 운영 배포 문서에서 production/staging은 `PINVI_RATE_LIMIT_BACKEND=postgres` 또는
    `auto` + `PINVI_ENVIRONMENT=production`을 강제한다.
- **참조**: `docs/api/common.md` §8, `docs/api/public.md`, `apps/api/app/middleware/rate_limit.py`.
