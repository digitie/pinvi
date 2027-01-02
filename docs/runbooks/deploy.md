# 운영 배포 Runbook — N150

ADR-067 기준 운영 배포 절차다. N150 16GB/NVMe 1TB가 유일한 실행·운영 노드다.
배포·복구·live UI 검증은 N150의 manager 경로를 정본으로 둔다. 장애 대응은
백업/복구 후 수동 DNS/nginx upstream switch를 N150 안에서 수행한다.

> **이미지는 GHCR에 올리지 않는다.** Pinvi API/Web/Dagster 이미지는 운영 노드에서
> `kor-travel-docker-manager`(`ktdctl`)가 `~/pinvi` 소스로 **로컬 빌드**한다
> (`pinvi-{api,web,dagster}:latest-main`). 이는 `kor-travel-map`/`kor-travel-geo`/
> `kor-travel-concierge` 스택과 같은 방식이다. 과거 `ghcr.io/digitie/pinvi-*` GHCR 경로와
> `Docker Images` push workflow는 폐지했다.

## 1. 배포 도구 / 경로

- 오케스트레이터: `~/kor-travel-docker-manager` (`ktdctl` CLI). 엔트리는
  `backend/ktd_venv/bin/ktdctl`(또는 `poetry run ktdctl`). 사용법은 그 저장소 `README.md`/`SKILL.md`.
- 배포 manifest와 project/env/DB 결박은 manager의 frozen canonical transaction이 소유한다. 운영자는
  Pinvi 저장소의 raw Compose 파일이나 임의 override를 직접 실행하지 않는다.
- Pinvi 빌드 소스: `~/pinvi`. 배포 전 항상 manager가 승인한 Pinvi source revision으로 동기한다.
- 이미지 태그: `.env`의 `PINVI_API_IMAGE`/`PINVI_WEB_IMAGE`/`PINVI_DAGSTER_IMAGE` 기본값은
  각각 `pinvi-api:latest-main` / `pinvi-web:latest-main` / `pinvi-dagster:latest-main`(로컬 빌드).

## 2. N150 배포

> **실제 도메인은 공개 repo에 커밋하지 않는다(ADR-047).** 운영 도메인/시크릿은 gitignore된
> `~/kor-travel-docker-manager/.env`에 둔다.

재구축하기 전에 확인한다.

- **DB 백업과 겹치지 않게 한다.** PinVi DB 백업이 돌고 있으면 끝날 때까지 기다리고, 재구축이 끝나기 전에 다음 백업이 시작하지 않는 때를 고른다.
- **알림 계획 키의 길이.** `PINVI_TELEGRAM_PLANNER_KEY`를 쓰면 32자 이상이어야 한다. 값과 길이를 출력하지 않고 충분한지만 본다. 부족하면 배포하기 전에
  새 키로 바꾼다([telegram.md](../integrations/telegram.md) §3).

  ```bash
  sudo -n awk -F= '$1 == "PINVI_TELEGRAM_PLANNER_KEY" { v = substr($0, index($0, "=") + 1); gsub(/^["\047]|["\047]$/, "", v); r = v == "" ? "비어 있음" : length(v) >= 32 ? "충분" : "부족" } END { print r == "" ? "없음" : r }' ~/kor-travel-docker-manager/.env
  ```

```bash
ssh <user>@<n150>            # n150 LAN 호스트 — 실제 사용자/IP는 docs/deploy-runbook.local.md(gitignore)
# 1) 빌드 소스를 배포 대상 커밋으로 동기
cd ~/pinvi && git fetch origin && git checkout main && git pull --ff-only origin main
# 2) 로컬 빌드 + 재기동 (pinvi-{api,web,dagster}:latest-main)
cd ~/kor-travel-docker-manager
sudo -n backend/.venv/bin/ktdctl pinvi-pair rebuild-pinned --confirm
```

PinVi API 운영 image는 source provenance를 fail-closed로 검증한다. `ktdctl --build`는 PinVi
worktree가 clean 상태인지 확인하고 `git rev-parse --verify HEAD^{commit}`의 40자리 소문자 값을
확정한다. build context는 live worktree가 아니라 그 commit의 `git archive`를 0700 임시 디렉터리에
펼친 값이어야 한다. 따라서 preflight 뒤 파일 변경과 ignored/untracked 파일이 image에 섞이지 않는다.
운영 node의 `deploy/build/pull/migrate/up/dagster/smoke` entry는 resolved `PINVI_ENVIRONMENT`가
명시적 `staging|production`이 아니면 container 또는 DB를 변경하기 전에 중지한다. 누락값을 smoke로
내려 운영 mutation을 계속하지 않는다.
확정 commit은 `PINVI_SOURCE_REVISION` build arg로 전달한다. `apps/api/Dockerfile`은 production에서 누락,
`development`, 대문자/축약 commit을 거부하고 최종 image의
`org.opencontainers.image.revision` label에 같은 값을 기록한다. build 환경은
`io.pinvi.build.environment` label에 별도로 기록하며 deploy 환경과 달라도 거부한다. manager
compose/service는 manager 저장소의 frozen canonical Compose transaction을 사용하고, PinVi exact
archive를 source build context와 Dockerfile로 사용한다. raw/resolved build mapping과 최초 preflight
환경/revision을 검증·고정한다. build 뒤 label과 source `HEAD`가 같은지 확인하고 tag 대신 canonical
image ID를 pin한다. 기동 container가 그 image ID를 실제 사용한 경우에만 C6c compatible pair에 넣으며,
불일치하면 같은 Compose project의 API/Web container를 제거한다.

PinVi 저장소의 fallback 경로도 같은 검증을 포함하지만, manager를 사용할 수 없다는 명시적
`PINVI_DOCKER_MANAGER_UNAVAILABLE=1` 확인과 기존 운영 runtime이 없는 N150의 별도 fresh stack에서만
`PINVI_DEPLOY_FRESH_STACK=1`과 고유한
`PINVI_DOCKER_PROJECT`를 지정해 사용한다. `scripts/deploy-node.sh deploy`는 image를 pull하지
않고 exact archive의 canonical Compose·Dockerfile·Python helper regular file만 허용하며
symlink·외부 override와 기존 API/Web/Dagster runtime 재사용을 거부한다. API를 build하고 API
label/image ID를 확인한 뒤 migration/up/smoke를 진행한다. 임시 archive는 전체 명령이 끝날 때
삭제한다. `deploy-node pull`은 staging/production에서 fail-closed로 비활성화되어 있으며, 이미지
rollback도 manager의 pinned rebuild 또는 승인된 로컬 rollback image만 사용한다. 일반
staging/production 배포는 위 manager pinned pair 경로를 사용한다.

fallback을 단계별로 실행할 때 `migrate`는 성공한 동일 fresh project·root·환경·source revision을
root-owned continuation state로 봉인한다. 그 뒤에만 같은 값으로 `scripts/deploy-node.sh up` 또는
`dagster`를 실행할 수 있으며, state가 없거나 stack identity가 달라지면 중지한다. 초기 fresh
검증을 통과한 뒤 생성된 DB volume/network를 다음 단계에서 다시 “빈 fresh stack”으로 오인하지
않도록 하는 절차다.

```bash
# 값 자체 대신 일치 여부만 확인하는 예시
test "$(docker image inspect --format \
  '{{ index .Config.Labels "org.opencontainers.image.revision" }}' \
  pinvi-api:latest-main)" = "$(git -C ~/pinvi rev-parse --verify HEAD^{commit})"
```

Admin bootstrap은 ordinary API startup/env가 아니라 `pinvi-admin-bootstrap` one-shot으로만
실행한다. Manager는 owner-only `0600` JSON credential file을 만들고
`PINVI_BOOTSTRAP_ADMIN_CREDENTIAL_FILE` path만 one-shot container에 전달한다. API/Web/Dagster
runtime에는 credential file mount나 password 환경변수를 전달하지 않는다.

kor-travel-map canonical ops를 사용하는 배포는 API container에
`PINVI_KOR_TRAVEL_MAP_ADMIN_BASE_URL`과 서로 다른 32자 이상
`PINVI_KOR_TRAVEL_MAP_OPS_READ_TOKEN`/`PINVI_KOR_TRAVEL_MAP_OPS_CANCEL_TOKEN`을 주입한다.
bridge network compose는 `http://host.docker.internal:12701`, docker-manager host network는
`http://127.0.0.1:12701`을 사용한다. 운영 base URL은 HTTP(S), host
`127.0.0.1|host.docker.internal`, port `12701`, root path만 허용한다. 다른 host/port/path와
userinfo/query/fragment는 API startup이 거부한다. 빈 값, Unicode whitespace 포함 token, 같은
read/cancel token도 거부한다. 값 자체를 출력하지 않고 주입 여부만 확인한다.

`PINVI_ENVIRONMENT`는 `development|test|smoke|staging|production` 중 하나만 사용한다. 운영
별칭 `prod`, 대소문자 drift, 앞뒤 공백, 알 수 없는 값은 시작 단계에서 거부한다.

manager의 pinned preflight가 두 token의 길이·공백·상호 불일치와 Map endpoint를 검사한다. 운영자는
container shell에서 환경변수를 직접 검사하거나 주입하지 않는다.

**마이그레이션이 포함된 릴리스**는 manager의 pinned pair transaction이 migration·seal·runtime
writer lifecycle을 함께 소유한다. raw Compose `run ... alembic upgrade head`를 직접 실행하지 않는다.
rebuildable rehearsal에서 DB를 초기화한 뒤:

manager의 pinned rebuild transaction이 migration·seal·runtime writer lifecycle을 수행하고,
transaction 결과의 schema revision과 image provenance를 함께 남긴다. 운영자는 DB container에
직접 `exec`하여 migration을 실행하거나 확인하지 않는다.

검증(smoke):

```bash
curl -fsS http://127.0.0.1:12801/health
curl -fsS http://127.0.0.1:12801/health/db
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:12805/             # web
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:12802/server_info  # dagster
curl -fsS -X POST http://127.0.0.1:12801/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"<bootstrap-admin-email>","password":"<temporary-bootstrap-password>"}' >/dev/null
# 운영 project 상태는 manager의 status 명령으로 확인한다. raw Compose 조회는 하지 않는다.
```

도메인 ↔ 포트(reverse proxy): web `:12805`, api `:12801`, dagster `:12802`,
RustFS API(`s3-api`) `:12101`, RustFS 콘솔(`s3`) `:12105`.

> `ktdctl pinvi-pair rebuild-pinned`는 승인된 paired candidate와 의존 시퀀스를 함께 적용한다.
> 이 경로는 rehearsal/rebuildable 정책의 destructive rebuild이므로, 일반 운영 변경은 manager의
> 별도 승인된 release 절차를 사용한다.

API와 웹을 차례로 바꿀 때는 API를 먼저 올린다. 새 웹이 옛 API를 만나면 새 필드가 무시되어 동선 저장의 409 보호 같은 확인이 빠진다.
되돌릴 때는 웹을 먼저, API를 나중에 바꾼다.

## 3. Rollback

**내 차 도입 직후(0126)**

- **예약 파기 승인이 풀린다.** 새 표를 파기 대상에 넣어 파기 코드와 DB 구조 번호가 바뀐다. 배포 다음 날 새 모의 실행의 결과를
  확인하고 소유자가 [다시 승인한다](retention-execution.md). 그때까지 예약 파기는 돌지 않는다.
- **기능을 켠 뒤에는 연결을 모두 끊고 되돌린다.** 이전 이미지는 내 차 표를 모르므로 탈퇴와 파기가 그 행을 지우지 않는다. 되돌리기 전에
  지금 이미지에서 `PINVI_BLUELINK_ALLOWED_EMAILS`를 비워 다시 시작하고
  `python -m app.commands.my_car_disconnect --all --confirm`을 돌린다. 켠 적이 없으면 할 일이 없다.
- 되돌린 동안에는 cache-target 마감 명령을 쓰지 않는다. 이전 이미지는 새 DB 구조 번호를 몰라 거절한다.

**Telegram 시스템 알림 설정 도입 직후의 복귀 제한(0123 → 0122 이미지)**

- **수신 거부가 한 건이라도 있거나 확인할 수 없으면 워커를 켠 상태로 일반 롤백하지 않는다.** 이전 워커는 거부 설정을 무시하고 기본 대상이 없으면 다른 그룹으로 발송할 수 있다. 기본 대상 정책 때문에 거부 기록이 없어도 이전 워커를 재가동하지 않는다.
- 배포와 복귀 모두 전환 전에 모든 이전 워커를 중지하고 진행 중인 발송이 끝났는지 확인한다. 0123은 이전 워커의 사용자 알림 예약과 갱신을 DB에서 차단하지만 이미 갱신을 마친 발송은 취소하지 못한다. 두 버전의 워커를 함께 실행하지 않는다.
- 복귀 시 DB는 0123에 두고 이전 이미지의 모든 API 인스턴스에 `PINVI_TELEGRAM_OUTBOX_WORKER_ENABLED=false`를 적용한다. 이전 API는 두 열을 보존하지만 수신 설정 변경은 지원하지 않는다. 워커를 끌 수 없으면 복귀를 금지하고 수정한 새 이미지를 배포한다.
- 중지 중에는 관리자·일정·특보 알림도 지연된다. 0123 정책을 지원하는 이미지로 복구한 뒤에만 워커를 다시 켠다. 운영 DB를 downgrade하면 수신 거부 값과 이전 워커 차단 장치가 사라지므로 실행하지 않는다.

**동행 초대 도입 직후의 복귀 제한(0122 → 0121 이미지)**

- 새 배포에서는 탈퇴한 사용자의 동행 초대와 요청 기록을 파기 대상에 추가한다. [보존 정리 승인 절차](retention-execution.md)에 따라 새 모의 실행 결과를 확인하고 운영자가 다시 승인한다.
- 이전 이미지는 링크 동행도 자동 승계 대상으로 본다. 링크 참여자가 있는 상태에서 이전 이미지로 복귀할 때는 먼저 관리자 예약 승인을 해제하고, 실행 중인 탈퇴 정리가 없는지 확인한다. 이전 이미지로 운영하는 동안 탈퇴자 파기를 수동으로 실행하거나 예약 승인하지 않는다. 이 조건을 유지할 수 없으면 수정한 새 이미지로 배포한다.
- 기존 API의 조회·제거와 ETL 호환성은 `scripts/check-previous-image-schema.sh`로 확인한다. 복귀 중에는 새 초대 신청과 승인 기능을 사용할 수 없다.

바로 앞 배포의 이미지로만 되돌린다. API, 웹, ETL을 함께 바꾼다. 하나만 되돌리면 화면과 API가 어긋난다.

```bash
cd ~/kor-travel-docker-manager
sudo -n backend/.venv/bin/ktdctl pinvi-pair rollback-pinvi --confirm
```

- **DB는 그대로 둔다.** migration을 되돌리지도 돌리지도 않는다. 이전 이미지에는 새 revision 파일이 없어 `alembic upgrade head`가 실패한다.
- 되돌릴 수 있는 릴리스인지는 새 API 이미지의 라벨 `io.kor-travel-pinvi.rollback-revision`이 정한다. 값은 새 migration을 모두 적용한 DB에서
  API와 ETL이 그대로 도는 것을 시험한 이전 커밋이다. Manager는 배포할 때 돌던 세 이미지가 그 커밋이면 이미지를 기록해 두고, 기록한
  이미지로만 되돌린다. 라벨이 없으면 배포는 되지만 되돌리지 못한다. 커밋이 다르면 Manager가 이미지를 바꾸기 전에
  멈춘다(사유를 적으면 되돌릴 수 없는 채로 계속한다). 라벨을 고친 커밋으로 이미지를 다시 만든다.
  DB를 바꾸지 않는 릴리스도 라벨을 바꾼다. 병합 직전에 운영 중인 커밋과 같은지 다시 본다(CI는 무엇이 운영 중인지 모른다).
- 새 릴리스에서 더한 명령은 되돌린 이미지에 없다. [합친 장소를 옮긴 것](feature-merge-remap.md#4-되돌리기)을 되돌려야 하면 이미지보다 먼저 한다.
- 되돌리지 못하면 고친 커밋을 새로 배포한다. 데이터를 되돌려야 하면 [backup-restore.md](backup-restore.md)를 따른다.

### 3.1 DB를 바꾸는 PR이 지킬 것

운영에 나간 커밋이 새 구조에서 그대로 돌아야 한다. 표와 열은 더하기만 하고, 이전 코드가 쓰는 열과 값은 지우거나 좁히지 않는다. 지우는 일은 되돌릴
일이 없어진 다음 릴리스에서 한다.

1. `apps/api/Dockerfile`의 라벨을 지금 운영 중인 커밋의 40자로 적는다. 빌드 인자를 쓰지 않는다.
2. 새 코드가 만들 줄을 `apps/api/tests/previous_image/scenarios.py`에 더하고, 이전 코드가 그 줄을 읽는 화면을 부른다.
3. Docker와 uv가 있는 Linux에서 돌린다. 이전 커밋의 코드가 지금 migration 위에서 돈다.

   ```bash
   scripts/check-previous-image-schema.sh          # 되돌린 상황과 ETL의 SQL
   scripts/check-previous-image-schema.sh --all    # 이전 커밋의 통합 시험 전체
   ```

   구조가 달라져서 실패하는 것이 맞는 시험만 스크립트의 목록에 이유와 함께 더한다. 이전 코드가 실행 중에 부르는 일이면 더하지 않고 migration을 고친다.

4. 통과하지 못하면 migration을 고친다. 되돌릴 수 없는 릴리스로 내보내려면 라벨을 빼고 배포를 총괄하는 사람에게 먼저 알린다.

## 4. 운영 체크

- `scripts/n150-docker-doctor.sh`가 arch `x86_64`, OS `26.04`, env/local health를 확인.
- `PINVI_RATE_LIMIT_BACKEND=postgres` 또는 `auto + PINVI_ENVIRONMENT=production`.
- API/Web/Dagster 이미지는 같은 clean `~/pinvi` 커밋에서 빌드한다. API는
  `org.opencontainers.image.revision` label까지 exact `HEAD`와 대조한다.
- Cloudflare/reverse proxy가 origin 직접 접근을 막을 때만
  `PINVI_RATE_LIMIT_CLIENT_IP_HEADER=CF-Connecting-IP` 사용.

## 5. 관련 문서

- [../../infra/n150/README.md](../../infra/n150/README.md)
- [backup-restore.md](./backup-restore.md)
