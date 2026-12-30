# 지도 전용 Google 로그인 API

- 기존 Google 설정과 등록된 콜백만 사용한다. 지도에서는 PinVi 가입, 계정 연결, 사용자·관리자 세션, 위치 동의, 토큰 발급 경로를 호출하지 않는다.
- API가 만든 state, Google S256, 클라이언트 S256을 각각 검증한다. PostgreSQL의 원자적 일회 소비와 클라이언트별 브라우저·Android 인증을 실제 통합 시험으로 검증한다.
- PinVi의 배포 전 지도용 리비전을 제거해 기존 Alembic head `20261229_0125`를 유지한다. 사용자·state·교환권·세션과 PostgreSQL 요청 한도는 각 지도 전용 DB에 둔다.
- 실제 Google·운영·프록시 변경은 제외한다. 공개 설정은 기존 콜백의 HTTPS 주소를 기준으로 한다.

## 기존 회원 DB의 CONNECT 점검과 회수

공유 PostgreSQL 18의 **단일 역할 배포**에 한정한다. Manager의
`docs/shared-postgres-onboarding.md` §5.3에 기록된 PinVi 예외를 먼저 닫는다.
일반 지도 설치나 회원 DB 마이그레이션에 권한 변경을 넣지 않는다.
`roles.sql`은 기존 `pinvi`에 PUBLIC CONNECT가 남거나 전용 역할이 해당 DB에
접속 권한을 가지면 중단한다. 전용 역할이 없을 때도 PUBLIC 여부를 확인한다.

### 변경 전 근거와 대상

2026-12-31 00:08~00:14 KST 주 호스트의 유지관리 DB에서 읽기 전용으로
카탈로그와 실행 중인 서비스의 설정 일치 여부를 확인했다. 자격·주소·회원 행은
기록하지 않았다. 이 관찰은 운영 적용 및 변경 후 재접속 시험을 포함하지 않는다.

| 경로                   | 확인된 주체와 근거                                                                                                                                                                                            | 보존 기준                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 기존 API·운영 콘솔     | `pinvi_application_runtime`이 DB 소유자이고 LOGIN 가능, 유효 CONNECT 있음. 실행 API 설정 및 실제 회원 DB 세션 일치                                                                                            | 소유자 권한 그대로 유지. 운영 콘솔의 `kt_ops_monitor`는 NOLOGIN 유지                                                                      |
| 정기 작업              | 실행 중인 PinVi Dagster 코드서버의 DB와 사용자 일치. 설치된 compose·보호 설정과도 일치                                                                                                                        | 실행 컨테이너별 설정을 다시 대조한다. 공용 Dagster 메타 DB에는 변경 없음                                                                  |
| 배포·마이그레이션      | 설치본 `pinvi-admin-bootstrap`은 같은 앱 사용자 사용. 점검 시 일회성 컨테이너 없음                                                                                                                            | 설정 근거만 있음. 배포 직전 실제 렌더를 값 출력 없이 대조한다. 이전 마이그레이션 역할은 NOLOGIN, 옛 DB 사용자 설정에 해당하는 역할은 없음 |
| 앱 백업·복구           | `apps/api/app/services/backup_service.py`의 백업은 앱 DB를 사용한다. 실행 API에서 별도 백업·복구 로그인 미검출                                                                                                | 다른 복구·펜스·백업 DSN이나 별도 보관 도구가 발견되면 중단                                                                                |
| Manager 예약 백업·운영 | 실제 cron에서 설치본 `run-standalone-backup.sh pinvi` 사용 확인. 설치본 `standalone_backup.py`가 PG 컨테이너의 기존 관리자 `shared_admin`을 선택한다. 유지관리 세션과 일치하며 LOGIN·관리자·유효 CONNECT 확인 | 관리자 권한 유지. 실제 덤프는 실행하지 않았다. 다른 예약 백업·정비 명령이 있는지 다시 확인                                                |

기존 DB ACL은 기본값으로 PUBLIC CONNECT가 유효했다. 소유자 이외의 활성 일반
세션, 소유자 멤버십, 다른 PinVi 로그인, 다른 로그인에 연결된 DB 객체 의존성,
DB별 역할 설정, 준비된 트랜잭션은 미검출이었다. 기존 NOLOGIN이나 개발 환경의
기본 사용자에 CONNECT를 추가하지 않는다. 주 호스트 외의 DB에는 실행하지 않는다.

### 실행과 검증

1. 변경 창에서 위 표의 경로를 다시 확인한다. 현재 접속자만으로 미사용을
   추정할 수 없다. cron·타이머·별도 운영 도구·배포·복원 작업이 두 역할 외의
   로그인에 의존하거나 확정할 수 없으면 중단한다. 식별되지 않은 주체를
   자동으로 허용하지 않는다. 역할·ACL 변경과 배포가 겹치지 않게 한다.
2. 아래 명령은 해당 클러스터의 기존 설치 계정으로 신뢰된 로컬 소켓과 포트를
   명시한 보호 환경에서 실행한다. 파일은 같은 리비전의 SQL을 사용한다.
   비밀번호·DSN을 인자로 넘기지 않는다. 각 명령은 새 psql 세션에서 실행한다.
   `inspect`는 기본 읽기 전용이며 PUBLIC이 열려 있을 때만 검토용 지문을 반환한다.

   ```sh
   cd infra/postgres/map-auth
   psql -Xw -d postgres -f pinvi-connect.sql
   ```

3. 검토한 변경 전 지문을 `PINVI_ACL_REVIEW` 셸 변수에 보관한다. 이 값은
   클러스터·DB·역할·멤버십의 변경 감지용이며 승인 자체를 대체하지 않는다.
   두 경로만 사용하는 것을 확인하고 승인된 경우에만 다음을 실행한다.
   `apply`는 PUBLIC의 CONNECT만 회수한다. 기존 세션, TEMP, 소유권, 역할,
   스키마와 회원 데이터는 건드리지 않는다. 예상과 다른 ACL·접속·역할·잠금
   충돌은 오류로 종료한다. 실패 시 연결을 닫아 트랜잭션을 폐기한다.

   ```sh
   psql -Xw -d postgres -v pinvi_action=apply -v pinvi_paths=owner_and_cluster_admin_only \
     -v pinvi_review="$PINVI_ACL_REVIEW" -f pinvi-connect.sql
   psql -Xw -d postgres -v pinvi_action=verify -f pinvi-connect.sql
   ```

4. `owner_connect=yes admin_connect=yes public_connect=f`와 종료 코드 0을
   확인한다. `owner_session`과 `admin_session`은 관찰 시점의 연결 유무다.
   ACL 확인만으로 암호·HBA·네트워크를 검증할 수 없다. 지도 DB를 만들기 전
   기존 앱 및 백업 관리자의 승인된 연결 경로에서 각각 새 연결로
   `SELECT current_database()='pinvi' AND has_database_privilege(current_user,current_database(),'CONNECT');`
   결과가 참인지 확인한다. 기존 세션만 확인하고 넘어가지 않는다.
   이후 전용 DB 설치, 같은 `verify` 재실행, 각 전용 역할의 회원 DB 접근
   거절을 확인한다.

### 복귀와 격리 시험

최초 회수 전 기본 ACL이 확인됐고 **아직 지도 DB와 역할을 만들기 전**이며,
같은 역할 구성에 원래 PUBLIC CONNECT 복구까지 별도 승인된 경우만 다음을
실행한다. 이미 지도 역할을 만들었거나 구성이 달라졌다면 중단한다. 이 경우
새 역할에 전체 접근을 열지 말고 누락된 기존 주체의 개별 복구를 별도로 심사한다.
기존 DB 또는 전용 DB를 삭제하거나 초기화하지 않는다.

```sh
psql -Xw -d postgres -v pinvi_action=rollback -v pinvi_paths=owner_and_cluster_admin_only \
  -v pinvi_restore=approved_original_public -v pinvi_review="$PINVI_ACL_REVIEW" -f pinvi-connect.sql
psql -Xw -d postgres -f pinvi-connect.sql
```

복귀 후 PUBLIC CONNECT와 소유자·관리자의 접속이 원래대로인지 확인한다.
로컬 재현은 저장소 루트에서 `bash infra/postgres/map-auth/test-pinvi-connect.sh`로
수행한다. WSL ext4의 캐시된 PG18 컨테이너에서 네트워크 없이 기본 ACL을
재현하고, 미확인 세션·역할·ACL·DB 설정 거절, 기존 세션 유지, 신규 접속,
반복 적용·복귀, 권한 확대 방지와 전용 DB 설치 후 차단을 검증한다.

2026-12-31 격리 PG18 재현에서 종료 표시를 제외한 판정 29개가 통과했다.
합성 소유자 세션을 유지한 채 두 차례 적용했고 소유자·관리자가 새로 접속해
합성 행을 읽었다. 다른 테넌트의 연결은 거절됐고, 복귀를 두 번 실행한 뒤
다시 회수했다. 전용 DB 설치 뒤에는 전체 복귀가 거절됐다.

## 전용 DB 설치와 연결 조건

1. PostgreSQL 18의 유지관리 DB에서 설치 권한으로 `psql -X -d postgres -f infra/postgres/map-auth/provision.sql`을 실행한다. 이 SQL은 전용 로그인 역할과 DB 두 곳을 만들고 전용 스키마와 권한을 설정한다. 기존 암호와 사용자·세션을 보존한다. 기존 역할이 과도한 권한을 가지거나 다른 서비스의 스키마가 있으면 중단한다.
2. 역할별 접속 자격은 별도의 보안 절차로 관리한다. SQL에는 암호가 없다. API에는 아래 연결 문자열만 환경변수로 주입한다. 각 URL은 `postgresql+asyncpg` 형식으로 사용자, 암호, 호스트, DB를 명시한다. 호스트 대신 절대 경로 Unix 소켓을 쓸 수 있다. 다른 계정으로 바꾸는 쿼리 인자는 허용하지 않는다.

| 환경변수                          | DB와 로그인 역할 | 대상                   |
| --------------------------------- | ---------------- | ---------------------- |
| `PINVI_FUEL_EV_AUTH_DATABASE_URL` | `fuel_ev_auth`   | fuel, ev, fuel-android |
| `PINVI_FOREST_AUTH_DATABASE_URL`  | `forest_auth`    | forest                 |

3. 인증 요청이 들어오면 해당 DB를 연다. 전용 DB 이름·로그인 역할·실제 연결 사용자·저장소 표식·로그 매개변수 가림을 확인한다. 누락·불일치 시 해당 저장소의 인증을 차단한다. 연결 설정을 바꾼 뒤에는 API를 다시 기동한다.
4. 설치 SQL 재실행과 교차 접속 거절, 계정 공유와 분리, PinVi 기존 사용자 보존은 격리 PostgreSQL의 `tests/integration/test_map_auth.py`로 확인한다. 복귀 시 전용 DB를 삭제하지 않는다. PinVi에 지도 자격을 쓰는 중간 개발본은 복귀 대상으로 쓰지 않는다.
