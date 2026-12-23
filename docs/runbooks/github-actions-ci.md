# GitHub Actions CI/CD 재활성화

> 이 문서는 종전 **ADR-021**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-021 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`.github/workflows/README.md`](../../.github/workflows/README.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **amendment (2026-06-02)**: GitHub Actions에서 외부 LLM API key를 사용하지
  않는다. `OPENAI_API_KEY`는 등록하지 않고 앞으로도 쓰지 않는다(사용자 지시).
  `codex-pr-review.yml` / `codex-pr-monitor.yml`은 `openai/codex-action` 호출을
  제거하고, PR마다 리뷰 필요 체크리스트와 head SHA 마커만 남긴다. 실제 리뷰는
  `docs/runbooks/pr-review-sprint4.md` 기준으로 에이전트 또는 사람이 로컬/connector/
  `gh`를 사용해 수행한다.
- **amendment (2026-06-02)**: 프론트엔드 실행(`next dev`), lint/typecheck/build,
  Vitest는 WSL ext4 테스트 미러에서 수행한다. Playwright 기반 브라우저 e2e만
  Windows Node/브라우저에서 실행한다. e2e 대상 dev server는 WSL에서 띄운다.
- **amendment (2026-12-23)**: 필수 검사는 `gate` 하나다. 아래 2026-06-05의 `Aggregate CI gate`를 대신한다.
- **amendment (2026-06-05)**: required status check는 `Aggregate CI gate` 하나로
  강제한다. `api` / `web` / `etl` workflow는 path-filtered 상태를 유지하고,
  aggregate gate가 PR 변경 파일을 기준으로 필요한 check(`lint-typecheck-test`,
  `lint-typecheck-build`, `sanity`)만 기다린다. docs-only PR은 aggregate gate 자체만
  통과하면 된다.
- **amendment (2026-06-07)**: PR review reminder는 `scripts/pr_review_monitor.py`로
  단일화한다. `pull_request` 이벤트는 `opened` / `ready_for_review` / `reopened` /
  `synchronize`에서 즉시 대상 PR을 확인하고, 5분 schedule은 GitHub 지연 가능성을
  감안한 보정 감시로 둔다. 알림 본문은 `kor-travel-map`과 같은 MCP 진입 방식
  (CodeGraph / Playwright / Sequential Thinking / Telegram)을 명시하되, 외부 LLM API
  key와 GitHub secret은 계속 쓰지 않는다.
- **컨텍스트**: Sprint 1~3 진행 중 사용자 지시 "깃헙 ci / cd 쓰지마"로 PR #10
  직전 모든 `.github/workflows/`를 삭제했었다. Sprint 4 진입 시 사용자 결정
  뒤집힘 — 운영 가시화 / 정합성 게이트 / Sprint 4 이후 회귀 방지를 위해
  CI/CD 부활.
- **결정**:
  - **Sprint 4 진입 PR**에서 `.github/workflows/` 5개 workflow 복원:
    - `api.yml` — `apps/api` ruff + mypy --strict + pytest -q + alembic check
    - `web.yml` — `apps/web` lint + typecheck + build
    - `etl.yml` — `apps/etl` ruff + mypy + dagster validate (Sprint 5 본격 활성)
    - `codex-pr-review.yml` — PR review reminder trigger(API key 없음)
    - `codex-pr-monitor.yml` — 5분 주기 PR 감시 + review reminder(API key 없음)
  - **branch protection**: main 직접 push 금지와 PR-only 머지 정책을 적용한다.
    path-filtered workflow를 required status check로 바로 묶으면 docs-only PR이
    대기 상태에 갇힐 수 있으므로, required check는 항상 실행되는 aggregate gate가
    생긴 뒤 추가한다.
  - **secret 관리**: 현재 필수 GitHub Actions secret 없음. `RESEND_API_KEY_TEST` 등
    외부 통합 테스트 secret은 필요 시 별도 카탈로그에 추가한다.
  - **로컬 검증 병행**: WSL에서 `pytest` / `ruff` / `npm run lint`는 계속 1차
    검증. GitHub Actions는 2차 안전망.
  - **AI agent 리뷰 운영**: Actions는 리뷰 필요 알림만 남긴다. 실제 리뷰 코멘트와
    수정·검증·머지는 에이전트 또는 사람이 수행한다.
- **근거**:
  - Sprint 4 이후 산출물이 커지면서 회귀 가능성 ↑
  - 한 명의 AI agent + 사용자만으로는 모든 PR 정합성 검증 어려움
  - GitHub Actions는 무료 플랜 한도 내에서 충분
- **결과 (긍정)**:
  - 모든 PR이 동일 게이트 통과 → 회귀 방지
  - 사용자 + AI agent가 코드 변경에만 집중 가능
- **결과 (부정)**:
  - GitHub Actions 비용 (초기 무료 한도 후 유료 가능)
  - workflow 자체 유지보수 부담
  - secret이 필요한 외부 통합은 별도 등록 절차가 필요
- **후속**:
  - Sprint 4 진입 PR에 `.github/workflows/` 복원
  - `docs/runbooks/pr-review-sprint4.md` 갱신 — workflow status 확인 절차
  - secret 카탈로그 — `docs/runbooks/secrets.md` 신규 (Sprint 5)
- **참조**: ADR-007 (PR-only), `docs/runbooks/pr-review-sprint4.md`
