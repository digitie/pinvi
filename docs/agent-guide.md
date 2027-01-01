# agent-guide.md — 에이전트 작업·문서화 가이드

이 문서는 AI 에이전트가 본 저장소에서 작업할 때의 행동 지침이다. `AGENTS.md`,
`SKILL.md`와 함께 읽는다.

> **도구 호환성** (`docs/runbooks/agent-entry-docs-sync.md`, 종전 ADR-016): 본 저장소는
> Claude / Codex / Antigravity / Cursor / Copilot 등 여러 AI 코딩 도구를 지원한다. 각 도구의
> 1차 진입 파일이 다르므로 (`CLAUDE.md` ≠ `AGENTS.md`) **두 파일은 같은 결정·룰·식별자를
> 반영**해야 한다. 한 쪽 갱신 시 다른 쪽도 동기 갱신 — 동기 체크리스트는 본 가이드 §7.1에 있다.

## 1. 첫 5분 진입 프로토콜

새 세션이 들어오면 이 순서로 컨텍스트를 확보한다:

1. 도구별 1차 진입 파일
   - Claude: `CLAUDE.md`
   - Codex / Antigravity / Cursor / Copilot: `AGENTS.md`
2. `AGENTS.md` — 작업 룰
3. `SKILL.md` — DO NOT, 도메인 어휘
4. `docs/sprints/README.md` — Sprint 1~N 계획
5. `docs/resume.md` — 현재 상태와 다음 한 작업
6. 최신 journal 3건 — 직전 컨텍스트: 아직 접히지 않은 조각(`python3 ../kor-travel-common/tools/fragments.py --root . print journal`,
   머지 순서) → `docs/journal.md` 상단 순(`docs/tasks-rule.md` §11.4)
7. `docs/decisions.md` — 관련 ADR
8. `README.md` — 저장소 정체성, 빠른 시작, 문서 지도
9. `docs/architecture.md` — 책임 경계 (Pinvi vs `kor-travel-map`)

5~10분 안에 위 9개를 훑으면 거의 모든 작업의 정합성 판단이 가능하다.

## 2. 결정·기록 5종 (필수 유지)

| 파일                       | 역할                                        | 갱신 시점                      |
| -------------------------- | ------------------------------------------- | ------------------------------ |
| `docs/decisions.md`        | 아키텍처 결정(ADR) + 옮긴 번호 색인         | 아키텍처 결정이 생길 때(§3)    |
| `docs/resume.md`           | 진척도 + "다음 한 작업"                     | 접기 PR·소유자 우선순위 변경 때만(`tasks-rule.md` §11.3) |
| `docs/journal.md` + `docs/journal.d/` | 작업 로그 (역시간순)             | 작업 끝낼 때마다 **조각** — 정본은 접기 PR만(`tasks-rule.md` §11) |
| `docs/tasks.md`            | 열린 진행/예정(`[ ]`) 백로그 + 상단 인덱스  | 작업 추가/시작 시              |
| `docs/tasks-done.md`       | 완료·폐기 아카이브(`[x]`) + 머지 history 표 | 작업 완료/포기 시 + PR 머지 시 |
| `docs/sprints/SPRINT-N.md` | Sprint별 진입/산출물/DoD                    | Sprint 진입/종료 PR마다        |

코드/문서를 바꿨는데 위 5개 중 관련된 것이 하나도 갱신되지 않았다면 그
PR은 불완전하다.

## 3. ADR 작성 규약

ADR에는 **시스템 전반에 영향을 주고 되돌리기 어려운 아키텍처 결정**만 쓴다. 먼저 축 규칙을 본다 —
이미 다른 ADR이 그은 경로·경계·모델 위에 기능·원천·화면·필드·job 하나를 더하는 결정은 ADR이 아니다.
그다음 세 질문(비용·영향 범위·논쟁과 대안) 가운데 하나라도 "예"면 ADR을 쓰고, 애매하면 쓰지 않는다.
세부는 제자리에 쓴다 — 기능의 흐름·세부 스펙·구현 기록은 설계 문서(`docs/architecture/`), 정책은
`docs/compliance/`, 엔드포인트·필드는 `docs/api/`, 운영 절차는 `docs/runbooks/`, 작은 변경의 이유는
PR 본문·커밋 메시지·코드 주석이다. 기준·틀·번호 규칙의 정본은 [`docs/decisions.md`](decisions.md)
머리의 규약이다.

번호: `ADR-NNN` 연번이고 다시 쓰지 않는다. **다음 번호는 `docs/decisions.md`의 "다음 ADR 번호"
절을 본다.** 새 ADR은 그 파일의 번호 색인 절 바로 위에 넣고, 같은 PR에서 "다음 ADR 번호" 절도
갱신한다. ADR 목록에서 빠진 번호(설계·정책 문서로 옮긴 결정)는 그 파일 끝 번호 색인이 옮긴 문서를
가리킨다 — 그 결정을 바꾸려면 그 결정의 현행 정본(옮긴 문서 머리 안내가 따로 가리키면 그 정본, 아니면 옮긴 문서)을 PR로 고쳐 승인받는다.

```markdown
## ADR-NNN: <결정을 한 문장으로>

- **상태**: proposed | accepted | superseded by ADR-XXX
- **날짜**: YYYY-MM-DD
- **결정자**: <누구>
- **관련**: <대체·의존하는 ADR 번호 — 다른 저장소 ADR 포함. 없으면 줄을 뺀다>
- **설계 문서**: <세부가 있는 문서 링크 — 없으면 줄을 뺀다>
- **컨텍스트**: …
- **결정**: …
- **대안과 트레이드오프**: …
- **결과**: …
```

결정이 뒤집힐 때:

- 새 ADR을 추가하고
- 옛 ADR의 상태를 `superseded by ADR-XXX`로 표시
- **옛 ADR 본문은 지우지 않는다** — 결정 이력을 남긴다.

`kor-travel-map`의 ADR과 충돌·연계가 있으면 양쪽 ADR이 서로 참조한다.

## 4. journal 엔트리 형식

PR은 `docs/journal.md`를 직접 고치지 않고 조각 `docs/journal.d/<브랜치의 / 를 - 로>.md`를 더한다.
접기 PR이 머지 순서대로(가장 위가 가장 최근) 정본 상단에 접는다. 규칙은 `docs/tasks-rule.md` §11.

```markdown
## 2026-05-25 (claude) — ADR-002 추가

**작업**: ADR-002 추가 (`kor-travel-map` 함수 호출 경계 명문화)
**변경 파일**:

- docs/decisions.md (ADR-002 추가)
- docs/architecture.md §3 갱신
  **결정**: Pinvi ↔ 라이브러리는 함수 직접 호출. wrapper 추가 금지.
  **발견**: v1에는 `KorTravelMapGateway` 같은 어댑터가 있었으나 ADR-005로 제거.
  **다음**: 코드 작성 단계 진입 전 사용자 검토 받기
```

`작업/변경/결정/발견/다음` 5개 필드를 유지. 빈 필드는 생략 가능.

## 5. resume.md 형식

PR마다 고치지 않는다 — 접기 PR(접힌 조각의 `다음`을 반영)과 소유자 우선순위 변경 때만(`docs/tasks-rule.md` §11.3).

```markdown
# resume.md

## 현재 상태

Sprint 1~3 머지 완료. Sprint 4 릴리즈 게이트 충족, v0.1.0 tag/Release notes 정리 단계.

## 다음 한 작업

Sprint 4 PR-B2 — `kor-travel-map` OpenAPI HTTP client + features read 동작 검증.

## 진척도

- [x] README / AGENTS / CLAUDE / SKILL
- [x] docs/architecture, agent-guide, dev-environment
- [x] docs/decisions(ADR-001~026)
- [x] Sprint 1~3 merge
- [ ] Sprint 4 map UI + `vworld-map-web` integration

## 다음 ADR 후보

- 다음 번호는 `docs/decisions.md`의 "다음 ADR 번호" 절을 본다(여기에 번호를 적지 않는다).

## 차단 사유 / 결정 대기

- GitHub secret / branch protection 실제 적용 상태 미확인
```

## 6. tasks.md / tasks-done.md 형식

Task 문서 작성·유지 규약은 `docs/tasks-rule.md`가 정본이다. 핵심은 다음과 같다.

- `docs/tasks.md`에는 열린 `[ ]` 진행/예정/보류 백로그만 둔다.
- 완료·폐기·머지 history는 `docs/tasks-done.md`에 둔다.
- 현재 진척과 "다음 한 작업"은 `docs/resume.md`가 정본이다.
- 신규 task 진입 전 최근 2일 범위의 PR 리뷰 코멘트를 확인하고, 조치할 코멘트가 있으면
  새 task보다 먼저 반영한다.
- task가 커지면 `T-NNNa` 또는 `T-NNN-<slug>`로 분리한다.

## 7. 변경 분류별 체크리스트

### 7.1 ADR 추가만

- [ ] ADR 대상인지 확인 — `docs/decisions.md` 머리의 축 규칙·세 질문(§3). 아니면 설계 문서·PR
      본문에 쓴다
- [ ] `docs/decisions.md`의 번호 색인 절 바로 위에 추가하고 "다음 ADR 번호" 절 갱신
- [ ] journal 조각(`docs/journal.d/`)
- [ ] (`kor-travel-map`와 경계 변경이면) 그 저장소에 mirror ADR 또는 cross-ref
- [ ] **AGENTS.md / CLAUDE.md 동기** — 진입 가이드·식별자·DO NOT에 영향 있으면
      두 파일 모두 갱신 (종전 ADR-016). 진입 절차 표 / 의존 스택 / 빠른 검색 표 동기 검토

### 7.2 docs 신규/수정

- [ ] 한국어 산문 (코드 식별자만 영문)
- [ ] 관련 ADR·설계 문서 링크
- [ ] journal 조각(`docs/journal.d/`)

### 7.3 백엔드 코드 변경 (코드 작성 단계 진입 후)

- [ ] `apps/api/app/{schemas,models,services,routes}` 의존 방향 준수
- [ ] `tests/test_*.py` 단위 + 통합 (DB 닿는 경우 PostGIS 통합)
- [ ] 관련 OpenAPI export 재실행
- [ ] `docs/data-model.md` / `docs/postgres-schema.md` 갱신 (해당 시)
- [ ] Alembic migration (DB schema 변경 시 — `app` schema에 한정)
- [ ] 아키텍처 결정이면 ADR(§3의 축 규칙·세 질문). 그 밖의 설계 결정은 설계 문서·PR 본문
- [ ] journal 조각(`docs/journal.d/`) (+ ADR을 썼으면 `docs/decisions.md`)

### 7.4 프론트 코드 변경 (코드 작성 단계 진입 후)

- [ ] `npm run lint` / `npm run typecheck` / `npm run build` 통과
- [ ] Playwright smoke (관리자/로그인/지도 등 critical path)
- [ ] `apps/web/tests/*.test.mjs` 갱신/추가
- [ ] 외부 API 직접 호출 없음 확인 (모두 백엔드 경유)
- [ ] 화면, 창, 메뉴, 지도를 옮기는 단추를 더하거나 바꿨으면 [뒤로 가기 표](design/back-navigation.md)와
      뒤로 가기 시험(웹은 e2e, 앱은 화면 시험)을 같은 PR에서 고침
- [ ] 앱 지도 위에 창이나 카드를 더했으면 `useOpened()`를 부름(늦게 온 내 위치가 그 창을 밀어내지 않게)

### 7.5 Dagster ETL 변경 (코드 작성 단계 진입 후)

- [ ] `apps/etl/assets/<name>.py`의 asset이 Pinvi `app` schema 소유 job인지 확인
- [ ] asset 등록 (`definitions.py`)
- [ ] schedule/sensor 정의
- [ ] `docs/runbooks/etl.md` 갱신 (운영 문서)
- [ ] feature provider 추가 시 **`kor-travel-map`에 먼저 PR** — 본 저장소에
      provider 변환/적재 asset을 추가하지 않는다

## 8. PR 워크플로 (필수)

main에 직접 push 금지. 모든 변경은 feature branch + PR.
개발·git·CodeGraph는 Linux worktree에서 수행한다(`docs/runbooks/linux-only-dev-environment.md`,
종전 ADR-051). 기존 worktree에
Windows `F:/...` 포인터가 남아 있으면 Linux에서 `git worktree repair <path>`를
먼저 실행한다.

### 8.1 시작

```bash
cd /mnt/f/dev/pinvi-codex
git fetch origin
git switch -c agent/codex-<task> origin/main
codegraph sync
```

### 8.2 작업

- 짧은 commit + 명확한 메시지. 첫 줄 70자 이내. 형식 권장:

  ```
  <scope>: <verb> <object> (#T-NNN 또는 ADR-NNN 또는 issue)

  본문 — "왜" 위주. 변경 내용은 diff가 알려준다.

  Co-Authored-By: <agent name> <noreply@example.com>
  ```

  - `<scope>`: `api` / `web` / `etl` / `infra` / `docs` / `chore` / `adr` /
    `tests` / `packages/<name>`
  - `<verb>`: `add` / `fix` / `refactor` / `move` / `remove` / `tighten` /
    `rename` / `document`

- 작업 단위로 journal 조각 `docs/journal.d/<브랜치>.md`, (필요 시) `docs/decisions.md`,
  CHANGELOG 조각 `changelog.d/<브랜치>.md` 갱신. 정본 `journal.md`·`resume.md`·`CHANGELOG.md`는
  docs 전용 접기 PR만 고친다(`docs/tasks-rule.md` §11).
- 단위 테스트 + lint + typecheck + import-linter 통과 확인(해당 계층만).

### 8.3 PR 작성

표준 PR 본문:

```bash
git push -u origin feat/<topic>
gh pr create --title "<scope>: <imperative summary (≤70자)>" --body "$(cat <<'EOF'
## 동기 (Motivation)
- 무엇을 바꾸는지 + 왜 바꾸는지 (한 문단)

## 변경 (Changes)
- 파일/모듈별 핵심 변경
- 새 라우터/Dagster asset/UI 화면/스키마/ADR 있으면 명시

## 영향 (Impact)
- BREAKING 여부 (OpenAPI, DB schema, UI 라우트)
- `kor-travel-map` 측 변경 필요 여부 (있으면 그쪽 PR 링크)

## 검증 (Verification)
- [ ] pytest apps/api/tests -q
- [ ] ruff check apps/api / mypy --strict apps/api/app
- [ ] (해당 시) npm run lint / typecheck / build (apps/web)
- [ ] (해당 시) Playwright smoke
- [ ] (해당 시) OpenAPI export check
- [ ] (해당 시) Dagster asset dry-run

## 문서 (Docs)
- [ ] journal 조각 docs/journal.d/<브랜치>.md
- [ ] 아키텍처 결정이면 docs/decisions.md ADR (세부는 설계 문서)
- [ ] 사용자 가시 변경 시 CHANGELOG 조각 changelog.d/<브랜치>.md
- [ ] DB 스키마 변경 시 docs/{data-model,postgres-schema}.md

## 관련 (Related)
- ADR-XXX
- T-NNN
- (외부 issue/spec 링크)
- (`kor-travel-map` 측 mirror PR)

EOF
)"
```

### 8.4 브랜치 명명 규약

| prefix               | 용도                                          |
| -------------------- | --------------------------------------------- |
| `feat/`              | 새 기능 (라우터, 화면, asset, schema 추가 등) |
| `fix/`               | 버그 수정                                     |
| `chore/`             | 의존성, 설정, CI, 빌드 등                     |
| `docs/`              | 문서만                                        |
| `refactor/`          | 동작 변경 없는 재구조화                       |
| `adr/`               | 결정 단독 PR                                  |
| `agent/<id>/<topic>` | 다중 에이전트가 병행 작업할 때                |

### 8.5 리뷰 / merge

- 단일 작성자/검토자라도 PR 페이지에서 변경 한 번 더 확인 후 merge.
- merge 방식: **Squash and merge** 권장 (main 히스토리 깔끔).
- 또는 의미 있는 단위로 commit이 정렬되어 있으면 rebase + merge.
- merge commit 제목: PR 제목과 동일하게.
- merge 후 feature branch는 `gh` UI 또는 `git push origin --delete <branch>`로 삭제.

### 8.5.1 Sprint 4까지 PR 리뷰·수정·머지 운영

Sprint 4 완료 전까지 새 PR 또는 `ready_for_review` 전환 PR은
`docs/runbooks/pr-review-sprint4.md`를 따른다. `.github/workflows/codex-pr-monitor.yml`은
외부 API key 없이 예약/수동으로 열린 PR을 감시하고, `.github/workflows/codex-pr-review.yml`은
PR 생성·전환·새 commit 이벤트에서 같은 로직을 실행한다. 최신 head SHA review reminder
마커가 없는 PR에는 `kor-travel-map`과 같은 MCP 진입 방식의 리뷰 필요 알림을 남긴다.

- review reminder는 1차 신호다. 에이전트는 별도로 변경분을 읽고 상세 리뷰를 남긴다.
- 리뷰에서 끝내지 않고 필요한 코드 수정, 테스트 보강, 문서 갱신까지 수행한다.
- 변경량 최소화보다 장기 설계 정합성을 우선한다. 특히 Sprint 4 지도/UI 작업을
  어렵게 만드는 단기 구조는 PR 안에서 바로잡는다.
- 올바른 수정 위치가 기반 라이브러리라면 Pinvi에 wrapper를 만들지 않는다.
  라이브러리 PR → merge → Pinvi sync 순서로 처리한다.
- 모든 차단 코멘트, 검증 결과, 기반 라이브러리 PR 링크가 정리된 뒤 merge한다.

### 8.6 main 직접 push 차단

GitHub repository ruleset `main-pr-only`:

- Require pull request before merging
- Squash merge만 허용
- Require linear history
- Block force pushes
- Block deletions
- Bypass 없음

required status check는 `gate` 하나다. `aggregate-ci.yml`이 바꾼 파일에 필요한 workflow를
부르고 결과를 모은다([workflow 안내](../.github/workflows/README.md#branch-protection)).

### 8.7 핸드오프

세션이 중단되면 PR 코멘트에 handoff 노트 (자기 journal 조각 `docs/journal.d/<브랜치>.md`를
복사). 다음 에이전트/사람은 PR URL과 `docs/resume.md`만 보면 바로 인수받을 수
있다.

## 9. 현재 단계 정책

초기 v2 bootstrap의 "코드 작성 금지" 규칙은 Sprint 1 진입 전 임시 제약이었다.
현재 기준선은 **Sprint 1~3 머지 완료, Sprint 4 릴리즈 게이트 충족 및 v0.1.0
tag/Release notes 정리 단계**다.

- `apps/`, `packages/`, `infra/`, `docs/` 변경이 가능하다.
- 변경 범위는 accepted ADR(번호 색인에 accepted로 적힌 옮긴 결정 포함), 현재 Sprint 목표,
  Pinvi vs `kor-travel-map` 책임 경계를 넘지 않는다.
- 의미 있는 변경은 테스트와 journal 조각(`docs/journal.d/`) / `docs/tasks.md`
  중 관련 추적 문서 갱신을 포함한다.
- 보안/인증/DB/공간/Dagster/외부 API 변경은 관련 ADR·설계 문서와 도메인 문서를 먼저 읽는다.

## 10. Linux 개발 환경

- **편집 / branch / commit / push / PR**: Linux worktree에서 Linux git으로 수행한다.
- **CodeGraph**: Linux native `codegraph`만 사용한다. `/mnt/c/...`, `.exe`, `.cmd`
  shim으로 잡히면 중지하고 PATH/설치를 고친다.
- **`pytest` / `ruff` / `mypy` / `docker` / `npm` 등 실행**: Linux에서 수행한다.
- **Playwright**: live/UI gate는 N150 x86_64 Docker runner에서만 실행한다. N150을 사용할 수
  없으면 gate를 중단한다.
- "어떤 순서로 무엇을 치는가"는 `docs/agent-workflow.md`(런북), 셋업·함정 전체는
  `docs/dev-environment.md`, 반복 실패는 `docs/agent-failure-patterns.md`. 정책 원문은
  `docs/runbooks/linux-only-dev-environment.md`(종전 ADR-051).

## 11. 도움이 안 될 때

- 사용자 요청이 모호하면 `AskUserQuestion` 사용 (최대 4지선다 + Other).
- 코드 작성 요청이 명백히 `AGENTS.md` 규칙과 충돌하면 충돌을 명시하고 대안을
  제시.
- 모르는 도메인 어휘가 나오면 `SKILL.md` §6 검색 → 없으면 사용자에게 질의.
- 같은 결정이 두 번째로 흔들리면 기록으로 고정한다 — 아키텍처 결정이면 ADR(§3), 아니면 설계
  문서나 규약 문서(`docs/conventions/`)에 쓴다.

## 12. 다른 에이전트와의 핸드오프

세션이 중단되거나 새 에이전트가 인수받을 때 가장 최근 journal 엔트리(아직 접히지 않았으면
`docs/journal.d/` 조각)가 핸드오프 노트 역할을 한다. 다음 단서를 모두 포함:

- 무엇을 했는지
- 무엇이 남았는지
- 어떤 결정이 보류 중인지
- 어떤 파일을 가장 먼저 봐야 하는지

PR 핸드오프 표준 포맷은 본 §8.3 PR 본문.

## 13. 마침

이 가이드는 살아 있는 문서다. 작업하면서 빠진 룰이 발견되면 `agent-guide.md`나 해당 규약
문서(`docs/conventions/`)를 직접 고친다. 구조에 영향을 주는 규칙만 ADR을 함께 쓴다(§3).
