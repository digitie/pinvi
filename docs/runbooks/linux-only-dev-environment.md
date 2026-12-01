# 개발·git·CodeGraph는 Linux 기준, Playwright는 N150 전용 실행

> 이 문서는 종전 **ADR-051**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-051 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/dev-environment.md`](../dev-environment.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-28
- **결정자**: 사용자 + Codex

### 컨텍스트

ADR-024는 NTFS worktree를 git source of truth로 두고 Windows `git.exe`로 branch/commit/push를
수행하도록 정했다. 그러나 실제 Codex worktree에서 `.git` 포인터가 `F:/...`로 남아 WSL/Linux
git이 `fatal: not a git repository`를 내고, `git worktree list`에서는 정상 worktree가
`prunable`처럼 보이는 문제가 재현됐다. 동시에 CodeGraph도 WSL PATH에서 `/mnt/c/...` Windows npm
shim으로 잡히면 Linux-only 실행 원칙을 깨고, 같은 포인터/경로 혼용 문제를 다시 만든다.

사용자는 2026-06-28에 “모든 개발은 WSL을 포함한 Linux 환경에서만 진행, git/CodeGraph도 Linux에서
실행, Playwright live/UI gate는 N150 환경에서만 실행”으로 운영 기준을 재지정했다.
따라서 ADR-024와 ADR-017의 Windows `git.exe` amendment를 supersede한다.

### 결정

- **모든 개발 작업은 Linux 환경에서 수행한다.** 기본 로컬 실행 위치는 WSL/Linux이며, N150은
  운영/live 검증 위치다. Playwright live/UI gate는 N150에서만 실행하고, N150에서 브라우저
  검증이 불가능하면 gate를 중단한다.
- **git / branch / commit / push / PR은 Linux git으로 수행한다.** NTFS 경로(`/mnt/f/...`)에 있는
  기존 고정 worktree도 Linux git 기준으로 `git worktree repair <path>`를 수행해 `.git`/`gitdir`
  포인터를 `/mnt/...` 경로로 맞춘다. 이후 같은 worktree를 Windows `git.exe`로 조작하지 않는다.
- **CodeGraph는 Linux native 실행만 허용한다.** `command -v codegraph`가 `/mnt/c/...`, `.exe`,
  `.cmd` 같은 Windows shim을 가리키면 중지하고 Linux Node/npm 또는 Linux standalone 설치로
  교정한 뒤 `codegraph status`/`codegraph sync`를 실행한다.
- **의존성 설치, `pytest`, Docker, dev server, lint/typecheck/build/Vitest도 Linux에서 수행한다.**
  기존 “NTFS source + ext4 테스트 미러” 모델은 폐기한다. 필요하면 `/mnt/f/...` 고정 worktree를
  Linux git으로 직접 운용하거나, Linux ext4 worktree를 새로 만들어 그곳을 source of truth로 삼는다.
- **Playwright live/UI gate는 N150 x86_64 전용이다.** N150 Docker runner와 host browser가
  준비되지 않으면 다른 호스트로 우회하지 않고 gate를 중단한다.
- **기록 문서는 실행 위치를 “Linux / N150”으로 구체적으로 적는다.** live/UI gate 중단 시에는
  N150 runner 또는 host browser의 실패 사유와 실행 명령을 남긴다.
  “WSL ext4 미러”, “NTFS git”, “Windows Playwright 기본” 같은 구 문구는 새 PR에서 발견되는 대로
  ADR-051 기준으로 정정한다.

### 근거

- 한 worktree를 Windows git과 Linux git이 번갈아 만지는 모델은 `.git` 포인터 drift를 구조적으로
  만든다. 한 환경, 즉 Linux로 통일하는 편이 장애면이 작다.
- 현재 개발·검증 명령 대부분(`pytest`, Docker, npm, dev server, CodeGraph)은 Linux에서 더 자연스럽고
  운영 N150도 Linux라 환경 차이가 줄어든다.
- Playwright는 실제 운영 브라우저 접근성·네트워크·CORS·WebSocket drift를 잡기 위해 N150 live
  검증을 수행한다. Windows runner는 live/UI gate의 실행 경로로 지원하지 않는다.

### 결과 (긍정)

- `fatal: not a git repository ... F:/...`와 `prunable` 오판을 한 환경 기준으로 정리할 수 있다.
- CodeGraph 인덱스와 git 포인터가 같은 Linux 경로 체계를 쓰므로 새 task 진입 절차가 단순해진다.
- N150 전용 Playwright로 운영 drift를 더 빨리 발견한다.

### 결과 (부정)

- 기존 Windows git 기반 worktree는 1회 `git worktree repair`가 필요하다.
- Linux native `codegraph`가 설치되지 않은 WSL은 먼저 PATH/설치를 고쳐야 한다.
- N150 Playwright runtime이 준비되지 않은 기간에는 live/UI gate를 중단하고 사유를 기록한다.

### 후속

- `AGENTS.md`, `CLAUDE.md`, `SKILL.md`의 개발 환경 요약을 ADR-051 기준으로 동기화한다.
- `docs/dev-environment.md`, `docs/agent-workflow.md`,
  `docs/runbooks/codegraph-worktrees.md`, `docs/agent-failure-patterns.md`의 NTFS/Windows git 모델을
  Linux-only 모델로 정정한다.
- `docs/tasks.md`, `docs/tasks-done.md`, `docs/resume.md`, `docs/journal.md`에 본 전환 작업과 후속
  작업 흐름을 반영한다.
