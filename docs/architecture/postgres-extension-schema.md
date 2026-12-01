# Postgres extension은 `x_extension` schema에 분리

> 이 문서는 종전 **ADR-008**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-008 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/conventions/database.md` §12](../conventions/database.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: PostGIS / pg_trgm / pgcrypto를 `public`에 설치하면 dump/restore,
  schema 비교, 권한 부여에서 혼선이 생긴다. `kor-travel-map`은 ADR-008로
  `x_extension`을 채택했다.
- **결정**: Pinvi도 동일하게 `x_extension` schema를 사용한다.
- **근거**:
  - `feature`/`provider_sync`/`app`/`ops` schema가 깨끗하게 비즈니스 데이터만 가진다.
  - search_path를 `public, x_extension`으로 두면 호출 측 코드 변경 없음.
- **결과 (긍정)**: 운영 schema dump가 깨끗. 권한 관리 단순.
- **결과 (부정)**: 첫 부트스트랩 시 `CREATE EXTENSION ... SCHEMA x_extension` 한 줄
  추가.
- **후속**:
  - `docs/dev-environment.md` §5에 부트스트랩 SQL 박음.
  - `apps/api/app/core/config.py`의 connect_args에 `search_path` 설정 박음
    (코드 작성 단계).
