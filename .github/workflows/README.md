# GitHub Actions Workflows (ADR-021)

> Sprint 4 진입과 함께 부활 (ADR-021). Sprint 1~3 동안 사용자 지시로 비활성이었음.

## 인덱스

| Workflow                                       | 트리거                                                | 목적                                                                                         | Sprint |
| ---------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------ |
| [api.yml](./api.yml)                           | aggregate-ci가 호출 / `apps/api/**` 등 push·매일·수동 | ruff + ruff format check + mypy --strict + pytest (unit) + alembic upgrade (PostGIS service) | 4+     |
| [web.yml](./web.yml)                           | aggregate-ci가 호출 / `apps/web/**`·`packages/**` push | lint (next + ESLint) + tsc --noEmit + next build + Playwright E2E                            | 4+     |
| [etl.yml](./etl.yml)                           | aggregate-ci가 호출 / `apps/etl/**` push | ruff check + Dagster definitions load test (placeholder, Sprint 5 본격)                      | 5+     |
| [aggregate-ci.yml](./aggregate-ci.yml)         | 모든 PR | PR 검사를 직접 부르고 결과를 모으는 required gate | 4+     |
| [doc-fragments.yml](./doc-fragments.yml)       | aggregate-ci가 호출 | journal·CHANGELOG 조각 규칙·형식 — common `fragments-check.yml` 재사용 (`docs/tasks-rule.md` §11) | -      |
| [mobile.yml](./mobile.yml)                     | aggregate-ci가 호출 / `apps/mobile/**`·`packages/**` 등 push | 모바일 lint·type·시험, `mobile-doctor`, Linux·macOS export                          | -      |
| [prometheus-rules.yml](./prometheus-rules.yml) | aggregate-ci가 호출 / `infra/prometheus/**` 등 push | 경보 규칙 검사와 규칙 시험                                                                      | -      |
| [common-adoption.yml](./common-adoption.yml)   | aggregate-ci가 호출 / main push                       | 공용 의존성 기준, migration, 할 일, 문서 검사                                                | -      |
| [common-frontend-policy.yml](./common-frontend-policy.yml) | 화면 의존성을 바꾼 PR·main push·수동 | 공용 화면 정책. gate 밖의 권고 검사                                                | -      |
| [uv-lock-refresh.yml](./uv-lock-refresh.yml)   | 매주 월요일 / 수동 실행                               | `uv.lock` 갱신 branch 만들기                                                                 | -      |
| [codex-pr-review.yml](./codex-pr-review.yml)   | PR opened / ready_for_review / reopened / synchronize | 외부 API key 없이 MCP 기반 review 필요 알림 + head SHA 마커 댓글                             | 4+     |
| [codex-pr-monitor.yml](./codex-pr-monitor.yml) | 5분 cron / 수동 실행                                  | 머지되지 않은 PR 중 최신 head SHA에 review reminder 마커가 없으면 MCP 기반 알림 댓글         | 4+     |

## 필요 secret

`docs/runbooks/secrets.md` 참고. 2026-06-02 현재 외부 API용 필수 GitHub Actions secret은 없다.

- GitHub Actions에서 외부 LLM API key를 사용하지 않는다.
- `OPENAI_API_KEY`는 등록하지 않으며 앞으로도 사용하지 않는다.
- CI postgres 인스턴스는 service container라 secret이 필요 없다.
- Docker image push는 `GITHUB_TOKEN`의 `packages:write` 권한으로 GHCR에 올린다.

## T-062 실제 점검 (2026-06-02)

`gh`로 확인한 실제 상태:

- Actions repository secret: `0`개.
- classic `main` branch protection: 없음 (`GET /branches/main/protection` → 404).
- repository ruleset: `main-pr-only` 적용됨(id `17146781`, enforcement `active`,
  `current_user_can_bypass=never`).
  - PR 필수, 승인 수 0, squash merge만 허용
  - required linear history
  - force push 차단
  - branch deletion 차단
- 최근 `api` / `web` / `etl` workflow는 PR 또는 push에서 성공 이력이 있음.
- 기존 `Codex PR Review` 실패 원인은 `openai/codex-action@v1`의 server info 파일
  누락이며, API key를 쓰지 않는 방침과도 충돌했다. 본 PR에서 외부 API 호출을 제거.

## branch protection

main에 다음 정책을 박는다 (GitHub Settings → Rulesets 또는 Branches):

- **Require a pull request before merging** — ON
- **Require linear history** — ON (squash merge 기본)
- **Block force pushes** — ON
- **Block deletions** — ON
- **Do not allow bypassing the above settings** — ON (가능하면 admin 포함)

required status check는 **`gate` 하나만** 둔다. 옮기는 순서는 다음과 같다.

1. `gate`를 더한 PR에 main을 반영하고, 그 head에서 `gate`와 `Aggregate CI gate`가 모두 성공하는지 본다.
2. 필수 검사에 `gate`(출처 GitHub Actions)를 추가한다. 이때부터 다른 PR은 막히므로 급한 PR을 먼저 병합해 둔다.
3. 그 PR을 병합한다.
4. 필수 검사에서 `Aggregate CI gate`를 뺀다. 열린 PR은 새로 push해야 `gate`가 생긴다.
5. 다음 PR에서 `aggregate-ci.yml`의 `aggregate` job을 지운다. 4보다 먼저 지우면 모든 PR이 막힌다.

되돌릴 때는 이 순서로 한다. 다른 이유로 이 변경이 든 PR 전체를 되돌릴 때도 `gate`가 사라지므로 1과 2를 먼저 한다.

1. 옛 job을 이미 지웠으면 `gate`를 둔 채 `aggregate` job을 되살리는 PR을 먼저 병합한다.
2. 필수 검사를 `Aggregate CI gate`로 되돌리고 `gate`를 뺀다.
3. CI 파일만 이전 내용으로 되돌리는 PR을 만들어 병합한다. 여러 기능이 한 PR에 함께 들어갔으면 `git revert`가 그 기능까지
   되돌린다. PR에는 `docs/journal.d/` 조각을 남긴다. 없으면 `doc-fragments`가 막는다.
4. 열린 PR은 새로 push한다.

`aggregate-ci.yml`이 PR의 검사를 직접 부르고
(`workflow_call`) 결과를 `needs`로 받는다. 건너뛴 required check는 GitHub이 통과로 보므로 gate는 항상 돈다.

- 모든 PR: `common-adoption.yml`, `doc-fragments.yml`
- 바꾼 파일에 따라: `api.yml`, `web.yml`, `mobile.yml`, `etl.yml`, `prometheus-rules.yml`의 모든 job.
  `scripts/ci_scope.py`가 각 workflow의 `on.push.paths`로 정한다. PR용 경로를 따로 적지 않는다.
- 실패, 취소, 이유 없는 건너뜀은 막는다. 건너뜀은 위 판정이 필요 없다고 했을 때만 인정한다.
- base가 main이 아닌 PR은 시험을 다 돌리되 `base-branch`가 실패해 막는다. base를 main으로 옮긴 뒤 PR을 닫았다가 다시
  열면 main과 비교해 새로 검사한다.
- 일부만 실패했으면 그 실행에서 실패한 것만 다시 돌린다. 뒤의 `gate`도 함께 다시 판정한다. 실행이 끝난 뒤에만 되므로 macOS
  job(`mobile-wasm-macos`)이 기다리는 중이면 끝나기를 기다린다.

  ```bash
  gh run rerun <실행 번호> --failed
  ```
- `common-frontend-policy.yml`은 gate 밖의 권고 검사다.

PR 검사를 새로 만들 때는 `workflow_call`로 만들고 `aggregate-ci.yml`에서 부른다. `pull_request`로 따로 돌리면
실패해도 병합되므로 `test_ci_scope.py`가 막는다.

필요 시 추가 정책:

- **Require branches to be up to date before merging** — aggregate gate 도입 뒤 ON 검토

설정 변경 이력은 `docs/journal.md`와 본 파일의 T-062/T-065 섹션에 기록한다.

## 운영

- workflow 실패 → 머지 차단. 절대 `--no-verify` / hook 우회 금지 (AGENTS.md Git
  Safety Protocol).
- review reminder는 자동 — 실제 리뷰는 사용자 / 에이전트가 `kor-travel-map`과 같은
  MCP 설정(CodeGraph / Playwright / Sequential Thinking / Telegram)으로
  `docs/runbooks/pr-review-sprint4.md` 기준에 따라 수행하고 PR에 결과를 남긴다.
- GitHub Actions 무료 한도 초과 시 알림 (사용자 결정 — 유료 전환 또는 self-hosted
  runner).

## 참조

- ADR-021 — CI/CD 재활성
- ADR-016 — AI 에이전트 동기
- `docs/runbooks/pr-review-sprint4.md` — PR 리뷰 운영
- `docs/runbooks/secrets.md` — secret 카탈로그
