# Pinvi Alembic 이력은 0100 기준선과 0101 현재 main·M05 통합 revision으로 재기준화한다

> 이 문서는 종전 **ADR-065**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-065 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 결정을 바꾸려면 이 문서를 고친다.

- **상태**: accepted
- **날짜**: 2026-08-24
- **결정자**: 사용자 + Codex

### 컨텍스트

Pinvi의 active Alembic graph는 `20260601_0001`부터 `20260821_0061`까지 긴
forward-only 이력을 갖고 있다. 현재 N150 운영 DB는 PostgreSQL 16에서 정확히
`20260821_0061`을 가리키며, `app` schema에 실제 데이터가 있다. 최신 `main`은 그 뒤
location-audit purpose·동의 이벤트/backfill·좌표 출처를 `0062`~`0065`에 추가했다. M05 branch도
`0062`·`0063`·`0064` revision 번호를 독립적으로 사용했으므로, 두 계보를 그대로 합치면 Alembic
revision ID 충돌과 `0061` parent가 없는 분기 그래프가 된다.

사용자는 과거 revision별 in-place upgrade 호환을 더 이상 유지하지 않기로 했다. 다만
이 결정은 운영 데이터 삭제 권한을 주지 않는다. 따라서 새 설치는 간결한 기준선으로
시작하되, 현재 N150의 `0061` 데이터는 한 번의 검증된 전환으로 보존해야 한다.

### 결정

- active Alembic graph는 다음 두 revision만 유지한다.
  - `20260824_0100`: `down_revision = None`인 Pinvi `app` schema의 새 설치 기준선.
    기존 `0001`부터 `0061`까지의 최종 catalog를 재현한다.
  - `20260824_0101`: `down_revision = 20260824_0100`이며 current main의
    location-audit purpose·좌표 출처, 동의 이벤트 table/backfill과 M05의 anchor·audit guard·receipt
    DDL/권한 계약을 하나로 통합한다.
- 과거 revision 파일은 active graph에서 제거한다. 과거 DB의 일반
  `alembic upgrade head`는 지원하지 않는다.
- 새 DB는 빈 catalog에서 `alembic upgrade head`로 `0100 → 0101`을 적용한다.
- 현재 N150 운영 DB만 별도 root-only rebaseline 도구로 지원한다. 이 도구는 다음을
  모두 확인한 뒤 하나의 transaction에서 legacy provenance comment와
  `app.alembic_version`을 함께 `0100` handoff로 기록한다. 이 단계는 사용자 데이터나
  `app` 객체 DDL을 변경하지 않는다.
  - version row가 정확히 하나이고 `20260821_0061`이다.
  - M05 `ops` anchor/receipt 객체가 아직 없다.
  - shared structural catalog fingerprint와 final-boundary/M05 security·trigger sentinel이
    모두 일치한다. fingerprint line의 정렬은 PostgreSQL locale 차이를 없애기 위해
    `COLLATE "C"`로 고정한다.
  - root-only producer가 만든 새 backup의 checksum 검증 결과가 명시적으로 주어진다.
- rebaseline 뒤에만 표준 `alembic upgrade 20260824_0101`을 실행한다. 이 단계가 N150의
  `0061` data에 동의 이벤트 backfill·location-audit 좌표 출처 계약을 적용한 뒤 M05 object를 만든다.
  실패 시 version을 임의로 stamp하거나 이전 migration을 되살리지 않고, 검증한 backup으로 복구한
  뒤 원인을 수정한다.
- `0061`이 아닌 기존 DB, fingerprint가 다른 DB, backup이 확인되지 않은 DB는
  rebaseline을 거부한다. 해당 DB는 검증된 backup을 새 `0101` DB로 복구하는 별도
  절차만 허용한다.
- `0101`의 `ops` receipt object owner는 app runtime·schema-swap executor·fence database
  owner와 분리된 migration owner다. fresh topology의 app schema owner·migration owner는 모두
  non-login이며, one-shot migrator login은 두 역할에 `INHERIT FALSE, SET TRUE`로만 membership을
  받고 database 기본 role은 app schema owner로 고정한다. `0101`은 기존 app DDL을 owner로 끝낸
  뒤 M05 object만 `SET LOCAL ROLE migration_owner`로 만들고 Alembic version row 전에는 app owner로
  복귀한다. migration owner는 database `CREATE`를 받지 않고, `x_extension` `USAGE`와 필요한
  function `EXECUTE`만 받으며 runtime/fence/hotswap의 membership·CONNECT surface를 갖지 않는다. 일반
  Compose 재기동은 migrator를 처음부터 `NOLOGIN`·database `CONNECT` 없음으로 둔다. wrapper는
  migration 직전에만 이를 열고 dependency 재실행 없이 one-shot을 수행하며, 성공·실패 뒤 모두
  `CONNECT` revoke·기존 migrator backend 종료·`NOLOGIN` 검증으로 다시 봉인한다.
- 현재 N150 `0061` DB는 **rebaseline helper (`0100`) 자체에서는** 기존 app object owner를 바꾸지
  않는다. fresh backup·read-only preflight·별도 운영 승인이 모두 끝난 한 번의 root-only legacy
  profile에서만 기존 app owner가 app portion을 수행하고 같은 transaction에서 M05 부분만 migration
  owner로 전환한다. 이어지는 legacy 전용 `0101` tail은 receipt의 DB identity·`0100` handoff row뿐
  아니라 post-stamp app data/catalog fingerprint를 다시 검증하고 regular/partitioned app table의
  writer lock을 잡는다. 검증 뒤에만 `app` schema와 그 안의 `pg_class`·`pg_proc`·`pg_type` owner를
  `PINVI_APP_SCHEMA_OWNER` 하나로 수렴한다. `REASSIGN OWNED`나 `app` 밖 catalog 변경은 허용하지
  않는다. 이 profile은 일반 deploy에 사용하지 않는다. legacy는 일반 migrator URL을 재사용하지 않고
  별도 Compose profile의 root-only URL로만 실행한다. `0101` 시작 전에는 rebaseline helper가 만든
  root-owned `0600` applied receipt를 read-only로 전달한다.
- M05 activation은 이 revision 전환만으로 켜지지 않으며 계속 `false`다.

### 근거

옛 M05와 최신 main이 같은 `0062`·`0063`·`0064` 식별자를 사용하고, 최신 main의 `0065`도
최종 head 계약에 포함해야 하므로 두 계보를 유지한 채 병합하는 것은 불가능하다. history 호환을
종료한 이상, N150의 실제 기준점인 `0061`을 `0100`으로
보존하고 그 뒤의 현재 기능을 `0101` 하나에 명시적으로 합치는 편이 가장 작고 검증 가능하다.
반면 N150 DB에는 실제 데이터가 있으므로 단순 drop/recreate나 무검증 `alembic stamp`는 데이터
보존과 audit chain 신뢰를 훼손한다. locale-independent structural fingerprint와 fresh backup을 함께
요구하면 history 유지 비용은 끝내면서도 현재 운영 catalog를 fail-closed로 전환할 수 있다.

### 결과 (긍정)

- 새 설치와 CI는 `0100 → 0101` 두 단계만 검증한다.
- current main의 post-`0061` data contract와 M05의 DDL·ACL·append-only receipt,
  owner-bound verification 계약은 하나의 reviewable revision에 모인다.
- 운영 `0061` 데이터는 재생성 없이 명시적·감사 가능한 전환 경로를 가진다.

### 결과 (부정)

- 과거 revision에서의 일반 forward upgrade는 더 이상 지원하지 않는다.
- `0100` baseline과 catalog fingerprint를 생성·검증하는 일회성 구현 비용이 든다.
- 운영 rebaseline은 fresh backup과 root-only 실행 권한이 없으면 진행할 수 없다.

### 후속

- `docs/execplan/t-vn-m05-alembic-rebaseline.md`의 구현·검증·운영 전환 절차를 따른다.
- `0100` fresh bootstrap과 N150 `0061 → 0100 → 0101` disposable rehearsal을 PostgreSQL 16에서
  검증한다.
- production rebaseline은 PR merge 뒤에도 별도 운영 변경 승인과 fresh backup 검증이 있어야 한다.
