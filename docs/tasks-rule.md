# tasks-rule.md — Task 문서 작성·유지 규칙

`docs/tasks.md` / `docs/tasks-done.md` 작성 규약의 정본이다. `kor-travel-map`
저장소의 task 분리 정책을 Pinvi 작업 흐름에 맞춰 적용한다.

## 1. 세 문서의 역할

| 문서                 | 역할                                                |
| -------------------- | --------------------------------------------------- |
| `docs/tasks.md`      | 열린 `[ ]` 진행/예정/보류 백로그와 현재 선점 인덱스 |
| `docs/tasks-done.md` | 완료 `[x]`, 폐기, 머지 history 아카이브             |
| `docs/resume.md`     | 현재 진척과 "다음 한 작업" 정본(PR마다 고치지 않음, §11.3) |

## 2. 분리 규칙

- 완료 task, 머지 이력, 완료 PR 요약, 검증 evidence, 과거 감사 설명은 `tasks.md`에 남기지
  않는다. 완료 후 `tasks-done.md` 상단에 요약 아카이브를 추가하고 `tasks.md`에서는 제거한다.
- 열린 `[ ]`가 하나라도 남은 섹션은 `tasks.md`에 둔다. 전부 닫힌 섹션은
  `tasks-done.md`로 옮긴다.
- 이미 완료·보류가 섞인 legacy 섹션은 별도 정리 task로 나누어 단계적으로 옮긴다.
- 진척 서술은 `resume.md`가 정본이다. `tasks.md`에는 현재 상태 스냅샷을 중복하지
  않고 다음에 실행할 열린 task만 남긴다.
- 현재 진행 중 task도 `tasks.md`에는 task id, 소유자, 브랜치, 충돌 회피 범위만 짧게 남긴다.
  상세 구현 계획과 검증 로그는 journal 조각(`docs/journal.d/`, §11)과 PR 본문에 둔다.
- `tasks.md`에는 완료 항목, 머지 결과, 검증 명령, 장문 계획, 새 task 착수 체크리스트를 두지
  않는다. 반복 적용되는 계획은 본 파일에, 이번 작업의 구체 범위는 journal 조각(§11)에 둔다.
- 보류 task는 열린 항목으로 유지하되 보류 사유를 한 줄로만 남긴다.

## 3. Task ID 스킴

- 기본: `T-NNN`
- 하위 작업: `T-NNN<letter>`
- 파생/잔여 작업: `T-NNN-<slug>`
- 이미 `journal.md` / PR / issue에서 참조된 ID는 재번호하지 않는다.

## 4. Status 마커

- `[ ]` 미완료
- `[x]` 완료
- `[~]` 부분 완료
- 완료 항목 안의 해소/철회 표기는 `✅`, `~~취소선~~`을 허용한다.

## 5. Task 분리 기준

다음 중 하나에 해당하면 기존 task를 키우지 말고 새 task로 분리한다.

- API, Web, ETL, infra 중 둘 이상의 경계를 크게 건드린다.
- 별도 ADR 또는 cross-repo 계약 확인이 필요하다.
- 단일 PR에서 검증 시간이 과도하게 길어져 다음 작업 진입을 막는다.
- 구현 중 새 법무/보안/운영 의무가 드러난다.
- N150 live/mutating e2e와 로컬 단위 구현을 분리하는 편이 더 안전하다.

## 6. 신규 Task 진입 전 리뷰 확인

신규 task 진입 전에는 최근 2일 범위의 과거 PR에서 사람 리뷰 코멘트와 inline review
thread를 확인한다. 조치할 코멘트가 있으면 새 task보다 먼저 반영한다.

## 7. 완료 처리 워크플로

Task 완료 기준은 다음 순서다.

1. 구현 또는 문서 변경 완료
2. 로컬 검증과 해당 시 e2e 완료
3. PR 생성
4. PR CI / 필요한 live e2e 확인
5. 머지
6. `docs/tasks-done.md` 갱신 — journal은 PR 안의 조각(`docs/journal.d/`)으로 이미 남았고,
   `journal.md`·`resume.md`·`CHANGELOG.md` 정본은 docs 전용 접기 PR만 고친다(§11)
7. 다음 task 진입 전 최근 PR 리뷰 코멘트 재확인

## 8. 병행 작업 기록과 충돌 회피

- 신규 task 시작 전 반드시 `git fetch origin main`, `docs/tasks.md`의 `현재 선점 / 충돌 회피` /
  `다음 우선순위` / 열린 후속 섹션, `docs/resume.md`, 최신 journal(접히지 않은 조각 → `docs/journal.md` 상단, §11.4), 열린
  PR/브랜치를 확인한다.
- 다른 에이전트가 특정 task, 파일, 도메인, PR을 선점 또는 진행 중으로 기록한 경우 같은
  파일/도메인을 바로 수정하지 않는다. 충돌 가능성이 있으면 사용자에게 확인하거나 non-overlap
  task로 전환한다.
- Codex는 새 task 착수 전에 `tasks.md`에 선점 사실과 충돌 회피 범위를 남긴다. 예상 변경 범위와
  검증 계획은 아래 §9 체크리스트를 기준으로 자기 journal 조각(§11)에 작성하고,
  `tasks.md`에는 예외·충돌 가능성이 있을 때만 짧게 반영한다.
- 완료 후에는 해당 task를 `tasks-done.md`로 옮기고 `tasks.md`에는 열린 항목만 남긴다.
  다음 작업과 검증 결과는 journal 조각의 `- 다음:` 줄에 쓴다(`resume.md`는 PR마다 고치지 않는다, §11.3).
- 병행 PR이 main에 머지되면 다음 작업 시작 전 `tasks.md` 진행 표기를 최신 main 상태로 갱신한다.
- 문서 운영 규칙처럼 반복 적용되는 내용은 `tasks.md`에 장문으로 두지 않고 본 파일에 옮긴다.
- `tasks.md`의 `현재 선점 / 충돌 회피`는 활성 선점, 열린 충돌 PR, 같은 파일/도메인 충돌 가능성이
  있는 task만 적는다. PR이 머지됐거나 해당 task가 완료되면 다음 task 진입 전 즉시 제거한다.

## 9. 새 Task 착수 체크리스트

새 task에 들어갈 때 반복 적용하는 계획 항목은 이 절을 기준으로 한다.

1. 최신 main fetch/rebase 가능 여부와 열린 PR/브랜치 확인.
2. `tasks.md` 현재 선점 / 충돌 회피 섹션 확인 및 선점 기록.
3. `docs/resume.md`, 최신 journal(`python3 ../kor-travel-common/tools/fragments.py --root . print journal` → `docs/journal.md` 상단) 확인.
4. 관련 ADR/런북/도메인 문서 확인.
5. 코드 수정 전 CodeGraph 영향도 확인.
6. 구현 범위와 검증 계획을 자기 journal 조각 `docs/journal.d/<브랜치>.md`에 기록(§11).
7. Linux git/개발 환경만 사용하고, Playwright는 N150 runner를 먼저 사용.
8. 완료된 task는 다음 task 진입 전에 `tasks-done.md`로 옮기고 `tasks.md`에서는 언급을 제거한다.

## 10. AI companion / `kor-travel-concierge` 범위

- T-113(`kor-travel-concierge` 별 repo 신설)은 2026-06-29 사용자 지시로 backlog에서 제거했다.
  다시 열린 task로 만들지 않는다.
- Pinvi에서 AI companion 연동이 필요하면 신규 repo를 만들지 않고, 이미 존재하는
  `kor-travel-concierge` API 계약을 확인한 뒤 consumer/client 통합 task로 정의한다.
- Pinvi 저장소에서는 AI provider 내부 구현, `kor-travel-concierge` repo scaffold, 독립 서비스 내부
  로직 구현을 하지 않는다.

## 11. journal·CHANGELOG 조각과 접기 (2026-12-12 도입)

PR마다 `journal.md`·`resume.md`·`CHANGELOG.md` **맨 위**에 항목을 끼워 넣던 방식은 모든 PR이 같은 줄을
다퉈, 하나가 머지될 때마다 열린 PR 전부가 충돌하고 해소 push가 CI를 다시 돌렸다. 그래서 PR은 정본을
고치지 않고 **자기 이름의 조각 파일**을 더한다(towncrier 방식, `kor-travel-map` `docs/tasks-rule.md` §9와
같은 규칙을 PinVi 형식에 맞췄다).

### 11.1 조각 쓰기 (모든 PR — Claude·Codex·Antigravity 공통)

- journal: `docs/journal.d/<이름>.md`, 사용자 가시 변경이면 CHANGELOG: `changelog.d/<이름>.md`.
- `<이름>` = 브랜치 이름의 `/`를 `-`로 바꾼 것(예: `agent/claude-foo` → `agent-claude-foo.md`) 또는 task ID.
  `[A-Za-z0-9][A-Za-z0-9._-]*.md`. **PR마다 새 이름** — main에 이미 있는 조각은 고치지 않는다
  (접기 PR이 그 파일을 지우면 modify/delete 충돌이 나고, 고친 내용은 옛 머지 시각 자리에 접힌다).
  같은 브랜치로 후속 PR을 열면 `-<PR번호>`(또는 `-YYYYMMDD`)를 붙인다. 같은 PR 안에서는 자기 조각을
  얼마든지 고친다.
- **journal 조각** 내용은 종전 `journal.md` 맨 위 항목과 같다: 첫 줄 `## YYYY-MM-DD (agent) — 제목`,
  `# ` 제목·충돌 마커·CRLF·BOM 금지, 한 조각에 `## ` 항목 여러 개 가능. 상대 링크는 접혀 들어갈
  `docs/journal.md` 기준으로 쓴다(조각 자리에서는 어긋나 보이는 것이 정상).
- **CHANGELOG 조각** 내용은 종전 `## 개발 중 — …` 절에 쓰던 사용자 대상 한국어 불릿 그대로다: 첫 줄 `- `,
  제목(`#`)·빈 줄 금지. 접기가 그 절 맨 위에 얹는다.
- 형식은 CI `doc-fragments`(common 재사용 workflow `fragments-check.yml` — `tools/fragments.py check`,
  설정 `docs/fragments.toml`)가 PR에서 본다. 로컬은 `python3 ../kor-travel-common/tools/fragments.py --root . check`.

### 11.2 접기 (어디서·언제·어떤 순서로)

- **docs 전용 PR에서만** 접는다: `git fetch origin main` 직후 **갓 받은 `origin/main`에서 브랜치를 새로 따고**
  `python3 ../kor-travel-common/tools/fragments.py --root . apply` → 커밋 → PR → 머지(docs 전용 PR 규칙).
  **접기 브랜치에 main을 동기화 merge하지 않는다** — 그 사이 들어온 조각이 모두 merge 커밋 하나의 시각을 받아
  순서가 뭉개진다. main이 움직였으면 브랜치를 버리고 새로 딴다. 스크립트는 shallow clone이거나 HEAD의
  first-parent에 `--base`(기본 `origin/main`) 밖 merge 커밋이 있으면 `--apply`를 거절한다(읽기 모드는 경고).
- **접는 사람은 Claude**다(Codex·Antigravity는 접지 않는다 — 두 에이전트가 동시에 접으면 같은 조각을 두 번
  지우려 다툰다). 시작 전에 열린 접기 PR이 없는지 본다:
  `gh pr list --state open --search "fold journal fragments in:title"`. 접기 PR 제목은
  `docs: fold journal fragments (YYYY-MM-DD)`로 고정한다. main 직접 push·봇 커밋은 쓰지 않는다. 이 PR은
  정본·`resume.md`와 조각 **삭제**만 바꾸고, 열린 PR은 **새 조각 추가**만 하므로 서로 충돌하지 않는다.
- 주기: 아무 때나(권장 주 1회 또는 조각이 10개를 넘을 때). 접지 않아도 정확성은 깨지지 않는다 —
  아직 접히지 않은 최신 기록은 조각에 있다(§11.4).
- **순서 = main에 들어온 순번**, 최신이 위: `git log --first-parent`에서 조각을 더한 커밋(PinVi는 squash
  머지라 squash 커밋)의 순번(커밋 시각은 쓰지 않는다 — common `tools/fragments.py`). 같은 커밋이면 이름 순.
  접기는 가장 오래된 조각부터 연속이어야 하고, 접기 PR의 정본은 그 조각을 머지 순서대로 접은 결과와 같아야 한다.
- journal 조각은 `docs/journal.md` 맨 위에, CHANGELOG 조각은 `CHANGELOG.md` 첫 `## 개발 중 — …` 절 맨 위에
  얹는다. 그 절이 첫 `## ` 절이 아니면(릴리스를 자른 직후) 스크립트가 **아무것도 쓰지 않고** 거절한다 —
  새 `## 개발 중 — …` 절을 먼저 만든다. 대상 하나라도 실패하면 전부 쓰지 않는다.
- 조각 본문은 바이트 그대로 옮긴다(앞뒤 빈 줄만 정리). journal은 항목 사이·기존 본문 앞에 빈 줄 하나,
  CHANGELOG는 불릿을 빈 줄 없이 잇는다.

### 11.3 resume.md는 PR마다 고치지 않는다

`resume.md`는 상태 문서("현재 상태·다음 한 작업")다. 그런데 PR마다 상단에 "브랜치·다음 한 작업" 블록을 쌓아
journal의 복제가 됐고, 충돌의 상당수가 여기서 났다. 조각을 하나 더 두지 않고 **PR별 갱신을 없앤다**:

- PR이 남긴 후속 단계는 journal 조각의 `- 다음:` 줄에 쓴다. 열린 후속 작업은 종전대로 `docs/tasks.md`.
- `resume.md`는 (1) 접기 PR에서 접힌 조각의 `다음:`을 보고 "현재 상태·다음 한 작업"을 다시 쓸 때,
  (2) 소유자 우선순위가 바뀔 때만 고친다. 옛 per-PR 블록은 옮기지 않는다(역사 이관 없음).
- CI는 접기 PR이 아닌 PR이 `resume.md`에 `## ` 제목을 더하면 거절한다. 기존 절의 본문 수정은 막지 않는다.

### 11.4 읽기

최신 맥락 = **접히지 않은 조각 + 정본 상단**. `python3 ../kor-travel-common/tools/fragments.py --root . print journal`이
조각을 머지 순서로 보여 준다(쓰지 않음). 인수 에이전트의 "journal 최신 3건"은 이 출력 → `journal.md` 상단 순이다.

### 11.5 이행과 게이트

- CI `doc-fragments`(`.github/workflows/doc-fragments.yml`, path filter 없음 — `Aggregate CI gate`가 늘 기다린다)의
  common `tools/fragments.py policy --base <PR base>`(설정 `docs/fragments.toml`)가 PR diff(`merge-base..HEAD`)에서
  거절하는 것:
  `docs/journal.md`에 **항목 제목 줄(`## `)을 더한 것**, `CHANGELOG.md`의 **최상위 불릿(`- `) 순증가**,
  `docs/resume.md`에 **`## ` 제목을 더한 것**, main에 있는 조각의 수정(`M`), 접기 PR이 아닌 PR의 조각 삭제(`D`).
  같은 job이 `tools/fragments.py check`로 조각 형식을 본다(도구 단위 시험은 common 저장소가 돈다).
- 예외는 **접기 PR**뿐이다 = 조각을 하나 이상 지우고 diff의 **모든** 경로가 세 정본(`docs/journal.md`·
  `CHANGELOG.md`·`docs/resume.md`)·지운 조각뿐인 PR. 그래서 접기 PR에는 다른 변경을 섞지 않는다.
- **옛 항목 정정**: 제목·불릿을 새로 더하지 않는 본문 편집(오탈자·끊어진 링크 정정, CHANGELOG 불릿 문구 정정,
  릴리스 절 자르기)은 아무 PR에서나 된다. 항목을 새로 끼워야 하면 조각으로 쓴다.
- **이미 열려 있던 PR**(2026-12-12 이전 착수)은 다음 main 동기화 때 정본에 더했던 항목을 자기 조각
  (`docs/journal.d/<브랜치>.md`, `changelog.d/<브랜치>.md`)으로 옮기고 정본·`resume.md` 편집을 되돌린다 —
  그러지 않으면 위 게이트가 빨갛다. 옛 per-PR resume 블록은 옮기지 않는다(`- 다음:` 줄 하나로 충분).
- PinVi에는 pre-commit hook이 없으므로 `kor-travel-map`의 `check_journal_update.py`(src/tests 변경 커밋에 조각을
  요구)는 옮기지 않았다. 조각을 빠뜨린 PR은 리뷰에서 잡는다.
