# 운영 Runbook

Pinvi 로컬 개발 / Docker / ETL / Admin / N150 배포 / 백업 / 파일 저장소 운영
가이드. AI agent + 운영자 모두 이용.

## 1. 인덱스

| 파일                                                           | 범위                                                             | Sprint   |
| -------------------------------------------------------------- | ---------------------------------------------------------------- | -------- |
| [local-dev.md](./local-dev.md)                                 | Linux 개발·git·검증 명령 카탈로그                                | 1        |
| [docker-app.md](./docker-app.md)                               | App 컨테이너 smoke test (`docker-compose.app.yml`)               | 1        |
| [etl.md](./etl.md)                                             | Dagster `apps/etl` 운영 + soak                                   | 5        |
| [admin.md](./admin.md)                                         | Admin 콘솔 운영 (RBAC / seed / 시나리오)                         | 3        |
| [admin-login.md](./admin-login.md)                             | 관리자 로그인 준비, 배포, 권한 전환, 되돌리기                    | 6        |
| [v100-live-gate.md](./v100-live-gate.md)                       | v1.0.0 E2E / live gate 오케스트레이션                            | 6        |
| [admin-live-e2e.md](./admin-live-e2e.md)                       | N150/live Admin UI e2e 매트릭스 실행                             | 4~6      |
| [live-mutating-e2e.md](./live-mutating-e2e.md)                 | N150/live 상태 변경 e2e 실행                                     | 5~6      |
| [live-e2e-catalog.md](./live-e2e-catalog.md)                   | 운영 웹 대상 live UI 케이스 카탈로그(9 영역 346건) 실행          | ops      |
| [file-storage.md](./file-storage.md)                           | RustFS 운영 + kor-travel-map 공유                                | 2        |
| [odroid-docker.md](./odroid-docker.md)                         | Odroid 실행 경로 퇴역 안내                                       | 6        |
| [backup-restore.md](./backup-restore.md)                       | Backup/Restore 핫스왑 (ADR-022) — pg_dump + 신규 schema cut-over | 5~6      |
| [deploy.md](./deploy.md)                                       | N150 배포 절차 + rollback (ADR-067)                              | 6        |
| [observability.md](./observability.md)                         | Prometheus + cAdvisor + Grafana 운영                             | 5        |
| [performance-security-gate.md](./performance-security-gate.md) | 성능 / 부하 / 보안 smoke gate                                    | 6        |
| [security-incidents.md](./security-incidents.md)               | 인시던트 대응 + PIPA 통지                                        | 6        |
| [retention-execution.md](./retention-execution.md)             | PII/위치 로그 보존기간 dry-run/execute                           | 6        |
| [codegraph-worktrees.md](./codegraph-worktrees.md)             | CodeGraph + agent별 고정 worktree (ADR-017)                      | 0 (상시) |
| [pr-review-sprint4.md](./pr-review-sprint4.md)                 | Sprint 4까지 PR 리뷰·머지 운영                                   | 1~4      |
| [mcp-server.md](./mcp-server.md)                               | Pinvi MCP 외부 인터페이스 운영 (ADR-019)                         | 6        |
| [korea-only.md](./korea-only.md)                               | 한국 전용 geofencing 3중 안전망 (ADR-018)                        | 6        |
| [grafana-admin-embed.md](./grafana-admin-embed.md)             | Admin Grafana iframe embed                                       | 5        |
| [secrets.md](./secrets.md)                                     | GitHub Actions secrets 카탈로그 (ADR-021)                        | 4 (상시) |
| [cache-target-causal-canary.md](./cache-target-causal-canary.md) | Map paired PUT/event/ACK/DELETE causal production canary       | 6        |
| [rest-area-identity-remap.md](./rest-area-identity-remap.md)   | Map 휴게소 정체 변화(ADR-136) 뒤 PinVi POI 옛→새 UUID 재매핑      | ops      |
| [feature-merge-remap.md](./feature-merge-remap.md)             | Map이 중복 장소를 합친 뒤 PinVi 장소 참조 옮기기와 되돌리기        | ops      |
| [mobile-eas-build.md](./mobile-eas-build.md)                   | 모바일 설치용 APK EAS 빌드(preview profile·API 주소·npm 고정 훅)  | M-1      |

아래는 2026-12-01 ADR 범위 재정리 때 `docs/decisions.md`에서 옮긴 작업 규칙의 결정 원문이다(번호는
그대로 — 종전 ADR-NNN). 옮긴 날 기준 기록이며, 현행 규칙은 각 문서 머리의 안내가 가리키는 문서에서 고친다.

| 파일                                                           | 범위                                                             | Sprint   |
| -------------------------------------------------------------- | ---------------------------------------------------------------- | -------- |
| [pr-only-workflow.md](./pr-only-workflow.md)                   | PR-only workflow + main branch protection (종전 ADR-007) — 현행 `docs/agent-guide.md` §8 | 0 (상시) |
| [documentation-language-policy.md](./documentation-language-policy.md) | 한국어 문서 + 코드 식별자 영문 유지 (종전 ADR-009) — 현행 `AGENTS.md` "문서 언어 정책" | 0 (상시) |
| [agent-entry-docs-sync.md](./agent-entry-docs-sync.md)         | `AGENTS.md` ↔ `CLAUDE.md` 동기 정책 (종전 ADR-016) — 현행 `AGENTS.md` "AI 에이전트 도구 지원" | 0 (상시) |
| [codegraph-agent-worktrees-policy.md](./codegraph-agent-worktrees-policy.md) | CodeGraph + agent별 고정 worktree 결정 (종전 ADR-017) — 현행 `codegraph-worktrees.md` | 0 (상시) |
| [github-actions-ci.md](./github-actions-ci.md)                 | GitHub Actions CI/CD 재활성화 (종전 ADR-021) — 현행 `.github/workflows/README.md` | 4 (상시) |
| [local-port-policy.md](./local-port-policy.md)                 | 로컬 포트 = docker-manager target 대역 (종전 ADR-042) — 현행 `local-dev.md` §4.1·`docker-app.md` §0 | 상시     |
| [ops-domain-env-injection.md](./ops-domain-env-injection.md)   | 운영 도메인 `.env` 주입·공개 repo 비노출·dev/prod 운영 (종전 ADR-047) — 현행 `AGENTS.md`·`local-dev.md` §4.1 | 상시     |
| [linux-only-dev-environment.md](./linux-only-dev-environment.md) | 개발·git·CodeGraph Linux 기준, Playwright N150 전용 (종전 ADR-051) — 현행 `docs/dev-environment.md` | 상시     |
| [docker-manager-primary-build-path.md](./docker-manager-primary-build-path.md) | Docker 빌드/실행 1차 경로 = kor-travel-docker-manager, 폴백 docker-app.sh (종전 ADR-040) — 현행 `docker-app.md` §0 | 상시     |

[Claude Code 운영 검증 인계](./claude-prod-e2e-handoff.md): #643 후속 머지 내역, #650 주소 검색·Map #1450 경계 적재와 별도 열린 이슈.

## 2. 공통 정책

### 2.1 작업 흐름

git / 편집 / commit / push / PR은 **Linux worktree**에서 Linux `git`으로 실행한다
([linux-only-dev-environment.md](./linux-only-dev-environment.md), 종전 ADR-051).
CodeGraph, 테스트, Docker, 의존성 설치, 장기 실행도 Linux에서 수행한다. Playwright live/UI gate는
N150 x86_64 Docker runner에서만 실행하며, runner 또는 host browser가 불가능하면 gate를 중단한다.
자세한 순서는 [agent-workflow](../agent-workflow.md)와 [local-dev.md](./local-dev.md)를
따른다.

### 2.2 포트 규약

| 포트  | 용도                                            |
| ----- | ----------------------------------------------- |
| 12801 | FastAPI dev / Docker smoke API                  |
| 12805 | Next.js dev / Docker smoke Web                  |
| 12802 | Dagster UI                                      |
| 12701 | kor-travel-map API/Admin API                    |
| 12101 | RustFS S3 endpoint                              |
| 12105 | RustFS console                                  |
| 5432  | PostgreSQL host/container port                  |
| 12806 | Prometheus (옵션, observability profile)        |
| 12301 | cAdvisor Exporter (옵션, observability profile) |
| 12205 | Grafana (옵션, observability profile)           |

### 2.3 환경변수 정책

- Pinvi 소유 값은 `PINVI_*` prefix를 사용하고, 외부 서비스 소유 계약 값은 해당 서비스의
  정본 prefix를 사용한다(Feature request writer는 `KOR_TRAVEL_MAP_FEATURE_REQUEST_TOKEN`).
- `.env`는 로컬 권한 600, 운영은 systemd `EnvironmentFile`
- `docker compose config`는 secret 노출 가능 → 공유 금지
- secret 변경 시 audit log

### 2.4 Docker

- 모든 Docker 명령은 WSL2에서. Windows PowerShell에서 직접 X
- ARM64 multi-arch 빌드 — CI에서 `docker buildx` + QEMU
- 컨테이너 이미지 태그: `pinvi-api:local`, `pinvi-web:local`, 운영은 git short sha

## 3. AI agent 작업 가이드

각 runbook은 다음 구조:

1. **목적** — 무엇을 위한 runbook
2. **사전 조건** — 미리 설치/설정해야 할 것
3. **명령 시퀀스** — 단계별 명령 (복사·실행 가능 형태)
4. **검증** — 동작 확인 방법
5. **트러블슈팅** — 흔한 오류 + 해결
6. **참고 문서** — cross-reference

각 명령은 raw 형태로 (paraphrase X). 환경변수 값도 raw 예시.

## 4. v1 자산 활용

v1 `docs/runbooks/*.md`의 운영 노하우를 본 디렉토리로 가져옴. provider 어댑터
제거(ADR-005), Dagster 위치 변경(ADR-006), Linux 개발·git·CodeGraph 모델(ADR-051)을 반영해
재작성.
