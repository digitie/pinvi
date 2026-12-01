# 운영 도메인은 gitignore된 `.env`로만 주입(공개 repo 비노출) + Dagster webserver는 12802

> 이 문서는 종전 **ADR-047**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-047 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`AGENTS.md`](../../AGENTS.md)·[`docs/runbooks/local-dev.md` §4.1](local-dev.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-20
- **결정자**: 사용자 + Claude

### 컨텍스트

`digitie/pinvi`는 **공개 repo**다. 그런데 운영 도메인(개인 dynamic-DNS 도메인)이
`.env.example`·런북·API 예시 문서 등 추적 파일 23곳에 하드코딩되어 외부에 노출되어
있었고, 일부는 구 표기(`pinviapi`, 하이픈 없음)였다. 또한
`infra/docker-compose.app.yml`은 `PINVI_ENVIRONMENT: smoke`·CORS·web build arg를
하드코딩해 운영 `.env`가 도메인을 override할 수 없었다. Dagster는 `apps/etl/Dockerfile`이
없어 컨테이너 경로가 미완성이었고, dev compose는 `12802:3000`(컨테이너 3000)으로
webserver 포트가 호스트 매핑과 불일치했다.

사용자 운영 주소(실값은 비공개 `infra/.env.prod`에만; 여기 표기는 placeholder):
web `pinvi.example.com`, api `pinvi-api.example.com`, dagster
`pinvi-dagster.example.com`, RustFS API `s3-api.example.com`, RustFS 콘솔
`s3.example.com`. 모두 reverse proxy → 로컬 고정 포트.

### 결정

- **실제 운영 도메인/시크릿은 공개 repo에 커밋하지 않는다.** gitignore된
  `infra/.env.prod`(템플릿 `infra/.env.prod.example`, placeholder `*.example.com`)에만
  두고, compose `--env-file`(scripts의 `PINVI_ENV_FILE`, 기본 `.env`)로 주입한다.
  추적 문서/예시의 실도메인은 모두 `*.example.com` placeholder로 치환한다.
- CI(`docker-images.yml`)의 빌드타임 `NEXT_PUBLIC_PINVI_API_URL`은
  `secrets.NEXT_PUBLIC_PINVI_API_URL`(또는 manual dispatch input)에서 받고, 코드에는
  placeholder fallback만 둔다.
- `infra/docker-compose.app.yml`의 운영 민감 값(ENVIRONMENT/DATABASE_URL/JWT/CORS/
  WEB_BASE_URL/OAUTH_CALLBACK/RUSTFS public/SENTRY env, web build arg)은
  `${VAR:-smoke기본값}`으로 override 가능하게 한다. 모바일 app bundle id(`app.json`)는
  앱 정체성(스토어/딥링크)이라 비노출 대상이 아니다(유지).
- **Dagster webserver는 컨테이너/호스트 모두 12802로 바인딩한다.** `apps/etl/Dockerfile`을
  신설(`dagster-webserver -h 0.0.0.0 -p 12802 -m pinvi.etl.definitions`)하고, dev/prod
  compose 모두 `12802:12802` + profile `etl`로 서비스를 둔다. `pinvi-dagster.<domain>`은
  reverse proxy → `:12802`.

### 근거

- 공개 repo에서 개인 운영 도메인 비노출은 기본 보안 위생이며, 단일 `.env` 진입은 운영자가
  도메인/시크릿을 한곳에서 관리하게 한다.
- presigned 서명 host(`PINVI_RUSTFS_PUBLIC_ENDPOINT_URL`)는 브라우저 접근 도메인(`s3-api`)과
  일치해야 유효하므로 server→RustFS 내부 endpoint(`app-rustfs:9000`)와 분리한다.
- Dagster 포트를 12802로 통일하면 CLAUDE.md 로컬 고정 포트 정책과 dev/prod가 일치한다.

### dev/prod 운영 모델

- **별도 지시가 없으면 작업 대상은 dev.** dev/prod는 같은 12xxx 고정 포트를 쓴다.
- **dev**: 이 worktree에서 직접 띄운다 — native `scripts/dev-up.sh`(uvicorn/next/dagster를
  `127.0.0.1`의 12xxx로 bind) 또는 dev Docker(`infra/docker-compose.yml`). **dev Docker의
  기본 네트워크는 host 모드**: 컨테이너가 호스트 net을 공유해 `127.0.0.1`의 12xxx로 직접
  bind하고(remap·서비스 DNS 없음), 내부 참조는 `127.0.0.1:port`를 쓴다. RustFS는 host
  모드라 `RUSTFS_ADDRESS=:12101`/`:12105`로 직접 bind한다. observability profile은 metric
  스크레이프 타겟 때문에 bridge 유지.
- **prod**: `kor-travel-docker-manager`(`ktdctl`)로 컨테이너를 올리고 **공식 도메인**
  (gitignore `infra/.env.prod`, reverse proxy → 12xxx)을 적용한다.
- **포트 충돌 정책**: 고정 포트가 이미 점유돼 있으면 **새 포트로 바꾸지 않는다.** prod/dev
  무관하게 **강제종료 여부를 사용자에게 묻고**, 거부하면(또는 비대화형 기본) **작업을 중지**
  한다. `scripts/dev-up.sh`는 자동 종료하지 않으며 `PINVI_DEV_FORCE_KILL=1`로만 비대화형
  강제종료한다. `scripts/dev-down.sh`는 명시적 종료 경로다.

### 결과

- 신규: `infra/.env.prod.example`(추적), `infra/.env.prod`(gitignore), `apps/etl/Dockerfile`.
- 변경: `infra/docker-compose.app.yml`(parameterize + `app-dagster` 서비스),
  `infra/docker-compose.yml`(dev 기본 host 네트워크 + RustFS 12101/12105 직접 bind + dagster
  12802), `scripts/dev-up.sh`(127.0.0.1 bind + 포트 점유 시 ask-before-kill),
  `scripts/{deploy-node,docker-app}.sh`(`PINVI_ENV_FILE`/`PINVI_ENABLE_DAGSTER`),
  `.gitignore`(`.env.prod`/`.env.production`), `.github/workflows/docker-images.yml`(secret 주입),
  `CLAUDE.md`/`AGENTS.md` 포트·dev/prod 정책, 추적 문서 23곳 도메인 placeholder화.

### 참조

- ADR-024(NTFS/ext4), ADR-040/042(Docker/포트), ADR-038(rate-limit), `docs/runbooks/deploy.md`,
  `docs/runbooks/docker-app.md`, `docs/runbooks/local-dev.md`
