# dev-environment.md — Linux 전용 개발 환경

본 문서는 `Pinvi`를 개발할 때의 표준 환경 모델과 셋업·작업 절차다. 어느 AI
에이전트(Claude / Codex / Antigravity)든 같은 기준을 따른다.

> **모델 (ADR-051)**
>
> - **모든 개발 작업은 Linux에서 수행한다.** WSL도 Linux 환경으로 본다.
> - **git / branch / commit / push / PR은 Linux git으로 수행한다.**
> - **CodeGraph는 Linux native 실행만 허용한다.** `/mnt/c/...`, `.exe`, `.cmd`
>   Windows shim으로 잡히면 중지하고 PATH/설치를 고친다.
> - **의존성 설치, 테스트, Docker, dev server, lint/typecheck/build/Vitest도
>   Linux에서 수행한다.**
> - **Playwright live/UI gate는 N150에서만 실행한다.** 기본은
>   `scripts/n150-playwright-runner.sh` Docker runner다. N150 Docker runner와 host browser 실행이
>   모두 브라우저/runtime/권한 문제로 불가능하면 다른 호스트로 우회하지 않고 gate를 중단한다.
>
> ADR-024의 "NTFS worktree = git source of truth + Windows git" 모델과 ADR-017의
> 2026-05-31 Windows `git.exe` amendment는 ADR-051이 supersede한다.

## 0. 왜 바꿨나

이전 모델은 NTFS worktree를 Windows `git.exe`로 다루고, WSL ext4 미러를 실행 전용
사본으로 쓰는 방식이었다. 그러나 한 저장소를 Windows git과 Linux git이 번갈아
읽으면 worktree 포인터가 서로 다른 절대경로 체계로 박힌다.

실제 Codex worktree에서 다음 문제가 재현됐다.

- `.git`이 `gitdir: F:/dev/...`를 들고 있어 Linux git이
  `fatal: not a git repository`를 냈다.
- `git worktree list`에서 정상 worktree가 `prunable`처럼 보였다.
- `codegraph`가 WSL에서 `/mnt/c/...` Windows npm shim으로 잡혔다.

한 환경으로 통일하지 않으면 같은 문제가 반복된다. 따라서 개발·git·CodeGraph를 모두
Linux로 고정한다.

## 1. 디렉터리 레이아웃

기존 경로를 즉시 버릴 필요는 없다. 중요한 것은 **그 worktree를 Linux git 기준으로
복구한 뒤 Windows git으로 다시 만지지 않는 것**이다.

```text
/mnt/f/dev/pinvi                  # 사람 trunk 또는 기존 Windows 디스크 checkout
/mnt/f/dev/pinvi-codex            # Codex 고정 worktree, Linux git으로 운용
/mnt/f/dev/pinvi-claude           # Claude 고정 worktree, Linux git으로 운용
/mnt/f/dev/pinvi-antigravity      # Antigravity 고정 worktree, Linux git으로 운용

~/pinvi-workspaces/pinvi-codex    # 선택: Linux ext4 고정 worktree로 새로 만들 때
~/pinvi-workspaces/pinvi-claude
~/pinvi-workspaces/pinvi-antigravity
```

| 종류                                   | 표준 위치                            | 비고                                                              |
| -------------------------------------- | ------------------------------------ | ----------------------------------------------------------------- |
| git / 편집 / commit / PR               | Linux에서 접근 가능한 agent worktree | `/mnt/f/...` 기존 worktree도 Linux git 포인터로 복구 후 사용 가능 |
| 의존성·테스트·Docker·장기 실행         | Linux worktree                       | 별도 rsync 미러를 source of truth로 쓰지 않는다                   |
| 프론트 dev/lint/typecheck/build/Vitest | Linux worktree                       | Linux Node/npm                                                    |
| Playwright 브라우저 e2e                | N150 전용                            | x86_64 Docker runner, 불가 시 live/UI gate 중단                   |
| 데이터 (`dataset/`, `refdocs/`)        | 로컬 원본 또는 symlink               | 변경 금지 데이터는 절대경로/symlink로 참조                        |
| 빌드 산출물 (`.next`, `build`)         | Linux worktree 내부                  | `.gitignore` 대상, 폐기 가능                                      |

## 2. 기존 worktree Linux 포인터 복구

기존 worktree의 `.git` 파일이 `F:/...`를 가리키면 Linux git에서 실패한다. trunk의
공유 `.git` 디렉터리에 Linux 경로로 접근해 repair한다.

```bash
cd /mnt/f/dev/pinvi
git worktree repair /mnt/f/dev/pinvi-codex
git worktree repair /mnt/f/dev/pinvi-claude
git worktree repair /mnt/f/dev/pinvi-antigravity
git worktree list
```

정상 예:

```text
/mnt/f/dev/pinvi-codex  <sha> [agent/codex-idle]
```

금지 예:

```text
/mnt/f/dev/pinvi/.git/worktrees/.../F:/dev/pinvi-codex  <sha> [branch] prunable
```

`prunable`로 보이면 `git worktree prune`을 바로 실행하지 말고, 먼저 `git worktree
repair <worktree>`를 실행한다. 이후 같은 worktree를 Windows `git.exe`로 조작하지
않는다.

## 3. 새 task 시작

```bash
cd /mnt/f/dev/pinvi-codex
git fetch origin
git switch -c agent/codex-<task> origin/main
codegraph status
codegraph sync
```

- 로컬 `main`은 trunk가 점유할 수 있으므로 worktree에서는 `origin/main`을 기준 ref로
  쓴다.
- 브랜치 이름은 `agent/<agent>-<task>`를 기본으로 한다.
- 작업 중 `git status`가 느릴 수 있다. 실패가 아니라 NTFS 마운트 비용일 수 있으므로
  기다리되, `fatal`이 나오면 §2 포인터부터 확인한다.

## 4. Linux 도구 PATH 점검

작업 셸의 첫 확인:

```bash
command -v git rg node npm codegraph
```

허용:

```text
/usr/bin/git
/usr/bin/rg
/home/<user>/.nvm/versions/node/.../bin/node
/home/<user>/.local/bin/codegraph
```

중지해야 하는 예:

```text
/mnt/c/Program Files/Git/cmd/git.exe
/mnt/c/Users/<user>/AppData/Roaming/npm/codegraph
node.exe
npm.cmd
```

Windows shim이 보이면 그 셸에서 개발 명령을 실행하지 않는다. Linux Node/npm 또는
CodeGraph standalone 설치를 PATH 앞에 둔 뒤 다시 확인한다.

## 5. 시스템 패키지

Ubuntu/WSL 기준 1회:

```bash
sudo apt update
sudo apt install -y \
  build-essential python3-dev \
  libpq-dev \
  libgdal-dev gdal-bin \
  libgeos-dev libproj-dev libspatialindex-dev
gdal-config --version
```

## 6. Python / Node 셋업

```bash
cd /mnt/f/dev/pinvi-codex

# Python — uv.lock에서만 설치한다(아래 "Python 의존성 — uv.lock")
cd apps/api
UV_PYTHON=3.12 uv sync --locked --extra dev
. .venv/bin/activate

# Node/npm — root workspace anchor를 선택한다 (아래 참고)
cd /mnt/f/dev/pinvi-codex
nvm install
nvm use
npm install --global npm@12.0.1
npm ci --engine-strict
```

### Python 의존성 — uv.lock

`apps/api`·`apps/etl`의 Python 의존성은 각 `uv.lock`이 정본이다. CI(`api.yml` `uv sync --locked`,
`etl.yml` `uv export --locked`)와 두 Docker 이미지(`uv export --locked` → `pip install --no-deps`)
모두 lock에서만 설치하므로, upstream 릴리스가 코드 변경 없이 CI나 이미지를 바꾸지 않는다
(2026-10-27 pytest 9.2.0이 CI를 깬 일 — #609 — 이 그 반대 경우였다).

- **uv는 0.11.21 하나다.** 두 `pyproject.toml`의 `[tool.uv] required-version`이 다른 버전을
  거부한다(`uv self update 0.11.21` 또는 `pip install uv==0.11.21`).
- **pyproject 의존성을 바꾸면 같은 커밋에 lock도 갱신한다** — `uv lock`(필요한 것만 움직인다).
  잊으면 `--locked`가 CI·이미지 빌드를 실패시킨다.
- **하나만 올릴 때**: `uv lock --upgrade-package <pkg>[==<ver>]`.
- **전부 올릴 때(정기)**: `uv-lock-refresh` workflow가 매주 월요일(KST) `uv lock --upgrade`를 돌려
  `deps/uv-lock-refresh` 브랜치를 민다(수동: Actions → uv-lock-refresh → Run workflow). ETL의
  Dagster 계열은 공유 Dagster host보다 앞서면 안 되므로 그 workflow가 현재 버전에 붙잡아 둔다.
  Actions는 이 저장소에서 PR을 만들 수 없으므로 PR은 사람이 연다 —
  `gh pr create --base main --head deps/uv-lock-refresh --fill`. 사람이 연 PR이라 전체 CI가 돈다.
  workflow는 이 브랜치를 매번 **강제로** 다시 민다 — 갱신 PR에 손으로 고친 커밋은 다음 실행에서 사라지므로,
  고칠 것이 있으면 다른 브랜치로 옮겨 낸다. 변경이 없는 주에는 브랜치를 건드리지 않는다(옛 브랜치는 머지 후 지운다).
  로컬에서 같은 일을 하려면 두 디렉터리에서 `uv lock --upgrade` 후(ETL은 Dagster 계열을
  `uv lock --upgrade-package dagster==<현재 버전> ...`으로 되돌린다) 브랜치·PR로 낸다.

### Node/npm 선택 — root workspace anchor (T-358 후속)

build/test 선택은 Node `26.13.1`·npm `12.0.1`이다. 저장소 root의 `.nvmrc`,
private `package.json`의 `packageManager`·`engines`와 `.npmrc`의
`engine-strict=true`를 함께 사용한다. `apps/web`·`apps/mobile`·`packages/*`는
이 workspace root anchor를 따른다. 공개 library manifest나 native 의존성 목록을
이 선택에 맞춘다는 이유로 변경하지 않는다.

```bash
nvm install
nvm use
node --version                           # v26.13.1
npm install --global npm@12.0.1
npm --version                            # 12.0.1
npm ci --engine-strict
```

CI의 Node job은 npm `12.0.1`을 명시 선택한다. Docker의 fresh build stage도
같은 버전의 CLI로 build한다. `npx npm@12.0.1 ci`는 그 호출만 고정하므로 다른
bare `npm` 명령의 버전을 고정하는 것으로 간주하지 않는다. 기존 Node image의
배포판·libc·digest는 유지한다.

n150 Playwright runner(`scripts/n150-playwright-runner.sh`)의 공식 Playwright 이미지는
digest를 유지하되 자체 Node(v1.65.0-noble = v26)를 쓰지 않는다. 컨테이너 안에서
nodejs.org `node-v26.13.1` tarball을 runner에 고정한 SHA-256으로 검증해 PATH 앞에 두고
npm `12.0.1`을 얹은 Node를 npm cache volume에 한 번 만들어 두고, lockfile 설치 키가 바뀐 실행만
`npm ci --engine-strict --prefer-offline`(nice/ionice)을 한 뒤 테스트 명령을 실행한다
(재사용 조건은 [live catalog 런북](runbooks/live-e2e-catalog.md) §1). `.nvmrc`를
올리면 runner의 Node 버전·SHA-256도 함께 올려야 한다(어긋나면 runner가 시작 전에 멈춘다).

이 toolchain metadata 변경만으로 lock 의존성 graph/version/SRI를 재생성하지 않는다.
NativeWind5 RC·Tailwind4·C11 packages와 physical device/EAS/store `NOT_RUN`은
그대로다. toolchain 실제 설치·native/웹 전체 build 검증은 별도 슬롯에서 수행한다.

### `package-lock.json`을 다시 만들어야 한다면

**`node_modules`를 먼저 치운다.** 남아 있으면 npm이 디스크에서 트리를 읽어
(`loadActual`) `resolved`/`integrity`를 lockfile에 적지 않는다. T-352에서 실제로
무결성 보유율이 **100% → 4.8%** 로 떨어진 채 머지됐고, 그 상태의 `npm ci`는 패키지
대부분을 무결성 검증 없이 설치한다. 전체 `npm install`을 써도 `node_modules`가 있으면
똑같이 재현되므로, 플래그 문제가 아니라 **순서 문제**다.

```bash
# /mnt/f(Windows 마운트)에서 rm -rf는 매우 느리다. rename으로 즉시 비켜 두고 삭제는 뒤로 돌린다.
TRASH=".nm-trash-$(date +%s)" && mkdir -p "$TRASH"
for d in node_modules apps/*/node_modules packages/*/node_modules; do
  [ -d "$d" ] && mv "$d" "$TRASH/$(echo "$d" | tr '/' '_')"
done
setsid nohup rm -rf "$TRASH" >/dev/null 2>&1 </dev/null &   # 셸이 끝나도 안 끊기게

rm -f package-lock.json
npm install --package-lock-only     # node_modules가 없으면 30초 안에 끝난다
npm run check:lockfile              # 무결성 보유율 검사 (하한 99%)
npm ci                              # 트리 실체화
```

`npm run check:lockfile`은 `scripts/check-lockfile-integrity.mjs`이며 CI의
`lint-typecheck-build`에서도 `npm ci` 전에 돈다.

Linux ext4 worktree를 별도로 쓰는 경우 경로만 `~/pinvi-workspaces/pinvi-codex`로
바꾼다. 어떤 경로든 commit/push는 그 **동일 Linux worktree**에서 수행한다.

## 7. 검증 게이트

```bash
cd /mnt/f/dev/pinvi-codex/apps/api
. .venv/bin/activate
export PINVI_JWT_SECRET_KEY='pinvi-test-jwt-secret-32bytes-minimum-aaaa'
export TESTCONTAINERS_RYUK_DISABLED=true
export TMPDIR=/tmp TMP=/tmp TEMP=/tmp

python -m pytest tests/unit -q
python -m pytest tests/integration -q
ruff check app tests
ruff format --check app tests
mypy --strict app
```

프론트:

```bash
cd /mnt/f/dev/pinvi-codex
npm -w @pinvi/web run lint
npm -w @pinvi/web run typecheck
npm -w @pinvi/web run build
npm -w @pinvi/web run test
```

Docker, PostgreSQL/PostGIS, Dagster, dev server도 Linux에서 실행한다. 고정 dev 포트는
ADR-047을 따른다.

## 8. Playwright 실행 우선순위

1. **N150 전용**: live 또는 UI e2e는 N150 x86_64 환경에서만 실행한다. 운영 public
   Web/API, 컨테이너 상태, CORS/WebSocket, reverse proxy drift를 함께 검증한다.
2. **실패 시 중단**: N150 Docker runner 또는 host browser가 준비되지 않으면 live/UI gate를
   다른 호스트로 우회하지 않는다.
3. **기록 필수**: 검증 로그에는 `N150` 실행 여부와 중단 사유를 적는다.

예:

```bash
# N150에서 직접 실행하거나 원격 셸로 실행
npm -w @pinvi/web run test:e2e -- admin-etl-provider-sync.e2e.ts --workers=1
```

N150 gate를 중단했다면 PR 검증에는 다음처럼 남긴다.

```text
Playwright: N150 Docker runner runtime 미준비로 live/UI gate를 중단했다.
```

## 9. 원격/N150 명령

N150 명령은 중첩 quote를 피한다. 가능한 한 스크립트를 stdin으로 한 번만 전달한다.

```bash
ssh -o BatchMode=yes <n150-ssh-target> 'bash -s' <<'SH'
set -euo pipefail
cd ~/pinvi
git fetch origin
git status --short --branch
SH
```

실제 SSH target, 운영 도메인, IP는 추적 문서에 쓰지 않는다. 민감 운영 값은
`docs/deploy-runbook.local.md`에만 둔다.

## 10. 작업 후 체크리스트

- [ ] Linux `git status --short --branch`로 변경 범위 확인
- [ ] Linux `codegraph status` / `codegraph sync` 확인 (`/mnt/c` shim 금지)
- [ ] 관련 Linux 테스트/lint/typecheck 실행
- [ ] UI/e2e면 N150 x86_64 Playwright runner 실행, 불가 시 gate 중단 사유 기록
- [ ] `docs/journal.md`, `docs/resume.md`, 관련 task 문서 갱신
- [ ] push 직전 보안 감사 실행
- [ ] Linux git으로 commit/push/PR 생성

## 참고

- ADR-051 — Linux 전용 개발·git·CodeGraph + N150 전용 Playwright.
- ADR-017 — agent별 고정 worktree + CodeGraph 인덱스. Windows `git.exe` amendment는
  ADR-051이 supersede.
- ADR-024 — 과거 NTFS source / WSL 미러 모델. ADR-051이 supersede.
- `docs/runbooks/codegraph-worktrees.md` — worktree와 CodeGraph 운영.
- `docs/agent-workflow.md` — 에이전트용 붙여넣기 절차.
- `docs/agent-failure-patterns.md` — 반복 실패와 복구.
