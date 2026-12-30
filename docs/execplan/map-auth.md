# 지도 전용 Google 로그인 API

- 기존 Google 설정과 등록된 콜백만 사용한다. 지도에서는 PinVi 가입, 계정 연결, 사용자·관리자 세션, 위치 동의, 토큰 발급 경로를 호출하지 않는다.
- API가 만든 state, Google S256, 클라이언트 S256을 각각 검증한다. PostgreSQL의 원자적 일회 소비와 클라이언트별 브라우저·Android 인증을 실제 통합 시험으로 검증한다.
- PinVi의 배포 전 지도용 리비전을 제거해 기존 Alembic head `20261229_0125`를 유지한다. 사용자·state·교환권·세션과 PostgreSQL 요청 한도는 각 지도 전용 DB에 둔다.
- 실제 Google·운영·프록시 변경은 제외한다. 공개 설정은 기존 콜백의 HTTPS 주소를 기준으로 한다.

## 전용 DB 설치와 연결 조건

1. PostgreSQL 18의 유지관리 DB에서 설치 권한으로 `psql -X -d postgres -f infra/postgres/map-auth/provision.sql`을 실행한다. 이 SQL은 전용 로그인 역할과 DB 두 곳을 만들고 전용 스키마와 권한을 설정한다. 기존 암호와 사용자·세션을 보존한다. 기존 역할이 과도한 권한을 가지거나 다른 서비스의 스키마가 있으면 중단한다.
2. 역할별 접속 자격은 별도의 보안 절차로 관리한다. SQL에는 암호가 없다. API에는 아래 연결 문자열만 환경변수로 주입한다. 각 URL은 `postgresql+asyncpg` 형식으로 사용자, 암호, 호스트, DB를 명시한다. 호스트 대신 절대 경로 Unix 소켓을 쓸 수 있다. 다른 계정으로 바꾸는 쿼리 인자는 허용하지 않는다.

| 환경변수 | DB와 로그인 역할 | 대상 |
|---|---|---|
| `PINVI_FUEL_EV_AUTH_DATABASE_URL` | `fuel_ev_auth` | fuel, ev, fuel-android |
| `PINVI_FOREST_AUTH_DATABASE_URL` | `forest_auth` | forest |

3. 인증 요청이 들어오면 해당 DB를 연다. 전용 DB 이름·로그인 역할·실제 연결 사용자·저장소 표식·로그 매개변수 가림을 확인한다. 누락·불일치 시 해당 저장소의 인증을 차단한다. 연결 설정을 바꾼 뒤에는 API를 다시 기동한다.
4. 설치 SQL 재실행과 교차 접속 거절, 계정 공유와 분리, PinVi 기존 사용자 보존은 격리 PostgreSQL의 `tests/integration/test_map_auth.py`로 확인한다. 복귀 시 전용 DB를 삭제하지 않는다. PinVi에 지도 자격을 쓰는 중간 개발본은 복귀 대상으로 쓰지 않는다.
