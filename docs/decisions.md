# decisions.md — ADR (Architecture Decision Records)

이 문서는 `Pinvi`의 아키텍처 결정 기록(ADR)이다. ADR에는 중요한 설계 결정만 둔다 — 아래 규약.
기능의 세부 설계는 `docs/architecture/`, 정책은 `docs/compliance/`, 운영 절차는 `docs/runbooks/`에 있다.

## 규약 — ADR에 쓰는 것과 쓰지 않는 것

ADR의 목적은 미래의 나나 동료가 코드를 봤을 때 **왜 이런 구조인지 — 맥락과 트레이드오프 —** 를 이해하게 하는 것이다.
그래서 ADR에는 **시스템 전반에 영향을 주고 되돌리기 어려운 아키텍처 결정**만 쓴다. 세부 구현은 쓰지 않는다. **ADR 목록은 짧아야 한다.**

| | ADR에 쓴다 (아키텍처) | ADR에 쓰지 않는다 (구현 세부) |
|---|---|---|
| 기준 | 나중에 바꾸려면 대규모 리팩토링이나 마이그레이션이 필요한 결정 | 코드 리뷰·리팩토링 수준에서 언제든 고칠 수 있는 결정 |
| 예 | DB 선정, 통신 프로토콜, 인증 방식, 상태 관리 구조와 데이터 흐름, 핵심 프레임워크·라이브러리 도입, 서비스 간 소유 경계와 계약 방식, 식별자·데이터 모델의 축 | 함수·클래스의 내부 알고리즘과 이름, 표의 개별 컬럼 타입·인덱스 튜닝, API의 세부 JSON 필드명·파라미터 이름, UI 컴포넌트 배치, 예외 처리 분기, 임계값·예산 숫자, 롤아웃 단계·측정 기록, 리뷰 반영 이력 |

**먼저 축 규칙을 본다.** 이미 다른 ADR이 그은 경로·경계·모델 위에 기능·원천·화면·필드·job 하나를 더하는 결정은 ADR이 아니다 —
설계 문서에 쓴다. 축을 처음 긋거나 바꾸는 결정만 ADR이다.

**그다음 세 질문 — 하나라도 "예"면 ADR을 쓴다. 셋 다 "아니오"면 쓰지 않는다.**

1. **비용** — 이 결정을 뒤집는 비용이 큰가? 운영 데이터 재이관이나 공개 동작 변화가 따르거나, 다른 서비스(kor-travel-map·Manager 등)와
   계약·식별자를 함께 바꾸거나, 둘 이상의 저장소를 순서 맞춰 바꿔야 하면 "예"다. PR·migration 개수는 기준이 아니다.
2. **영향 범위** — 모든 API·ETL·웹·모바일 코드가 지켜야 하는 구조 불변식(서비스 호출 경계, 인증 경계, migration 방식, 쓰기 권한)이거나,
   다른 서비스와의 계약 방식이면 "예"다. 한 기능·한 원천·한 화면 안의 규칙은 "아니오"다.
3. **논쟁과 대안** — 이 결정이 새로 그은 구조·기술·소유 경계의 대안(A vs B)이 있었고, 단점을 감수하고 골랐는가? 한 모듈 안의 방법 비교는 "아니오"다.

**애매하면 ADR로 쓰지 않는다.**

**세부는 제자리에 쓴다.**

| 내용 | 자리 |
|---|---|
| 기능의 전체 흐름·세부 스펙·구현 기록·열린 질문 | 설계 문서 — `docs/architecture/` |
| 라이선스·법무·개인정보 정책 | `docs/compliance/` |
| 엔드포인트·필드·파라미터 | API 명세(OpenAPI)와 `docs/api/` |
| 운영 절차 | `docs/runbooks/` |
| 개발 규칙(작업 절차·도구·표기 규약·버전 핀) | `docs/conventions/`, [`AGENTS.md`](../AGENTS.md) |
| 작은 변경의 이유 | PR 본문, 커밋 메시지, 코드 주석 |

- **큰 기능은 설계 문서를 먼저 쓴다.** 전체 흐름과 세부 스펙은 설계 문서에 담고, 그중 핵심 분기점 1~2개만 ADR로 뗀다.
  ADR은 설계 문서를 링크하고, 세부가 바뀌면 설계 문서만 고친다.
- ADR 본문은 **컨텍스트 / 결정 / 대안과 트레이드오프 / 결과** 네 가지뿐이다. 보통 한 쪽이면 된다.
  구현 기록, 후속 목록, 열린 질문, 개정 이력, 세부 번호 색인 같은 항목을 ADR에 만들지 않는다(설계 문서에 둔다).
- **리뷰에서 나온 세부 수정을 ADR에 쌓지 않는다.** 결정 자체가 부분적으로 바뀌면 ADR의 결정 문장을 고쳐 쓴다. 결정이 뒤집히면 새 ADR을 쓰고
  옛 ADR은 지우지 않고 `superseded by ADR-XXX`로 표시한다.
- **번호는 다시 쓰지 않는다.** ADR 목록에서 빠진 번호(이 파일 끝의 번호 색인)도 그 번호 그대로 남는다. 다음 번호 = (이 파일의 ADR ∪ 번호 색인)의
  최대 + 1. 새 ADR은 번호 색인 절 바로 위에 넣는다.
- **번호 인용.** 코드와 문서는 결정을 `ADR-NNN`, `ADR-NNN 결정 N`, `ADR-NNN §N`으로 인용한다. 2026-12-01 범위 재정리에서 세부를 설계 문서로
  옮기면서 **번호와 절 제목은 바꾸지 않았다**. ADR 본문에 그 번호가 없으면 그 ADR의 "설계 문서" 항목이 가리키는 문서의 같은 번호를 뜻하고,
  이 파일에 그 ADR이 없으면 끝의 번호 색인이 가리키는 문서를 뜻한다.
- **옮긴 결정의 효력.**
  - ADR의 설계 문서(그 ADR에서 옮긴 원문)에 있는 **번호 붙은 결정(`결정 N`·`§N`의 결정 항목)은 그 ADR과 같은 효력·상태를 가진다.**
    설계 문서의 스펙·구현 기록 부분만 일반 설계 문서처럼, 바꾸는 PR에서 함께 고치고 PR 본문에 적는다.
  - 번호 색인으로 옮긴 결정의 효력도 그대로다. 구속력은 옮긴 문서의 머리 안내가 가리키는 **현행 정본**에 있다(안내가 현행 정본을 따로
    가리키지 않으면 옮긴 문서 자체가 정본이다). 결정을 바꾸려면 그 현행 정본을 PR로 고치고, 원래 상태가 accepted였던 결정은 소유자 승인을 받는다.
    현행 정본을 따로 가리키는 "옮긴 날 기준 기록"은 고치지 않는다 — 기록과 현행 정본이 다르면 현행 정본이 이긴다.
  - 옮긴 결정이 나중에 accepted가 되면 번호 색인의 "원래 상태·날짜" 칸에 `→ accepted(YYYY-MM-DD)`를 덧붙인다(옮긴 날 기준 기록은 고치지 않는다).
  - 이런 결정과 충돌하는 작업은 멈추고 소유자에게 묻는다.
- **이 규약이 앞선다.** 앞선 ADR·지침 문서에 "결정마다 ADR로 박는다", "v1 자산을 한 건씩 ADR로 결정", "컨벤션 변경은 PR + ADR" 같은 문장이
  남아 있어도 이 규약을 따른다.
- `kor-travel-map`의 ADR과 충돌·연계가 있으면 양쪽 ADR이 서로 참조한다.
- 이 재정리 전의 파일은 git 이력에 있다: `git show 8648363c:docs/decisions.md`.

### 새 ADR 틀

제목 줄은 `## ADR-NNN: <결정을 한 문장으로>`이고, 그 아래에 다음 항목을 둔다.

```markdown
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

## 다음 ADR 번호

다음 후보는 **ADR-091**이다(이 파일의 ADR과 끝의 번호 색인을 통틀어 마지막이 ADR-090). 새 ADR은 번호 색인 절 바로 위에 넣는다.

## ADR-001: v1은 `v1` 브랜치 보존, main은 v2로 재시작

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **관련**: kor-travel-map ADR-001, ADR-026, ADR-027
- **설계 문서**: [v1 브랜치 보존과 v2 재시작 — 설계 문서](architecture/v2-restart-repository-split.md) — 세부
  스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다.
- **컨텍스트**: v1은 9개월 운영하며 백엔드·프론트·ETL·Admin·provider 어댑터·문서를 쌓았지만, 지도 feature
  도메인이 API 안에 박혀 책임이 흐리고 provider 원천 변환이 여러 곳에 흩어졌으며 작업 흐름과 문서 사이의
  일관성도 흐려졌다.
- **결정**:
  - v1의 모든 commit을 `v1` 브랜치에 보존하고, main은 같은 시점에서 갈라 v2 골격으로 다시 시작한다.
  - 지도 feature 도메인은 별도 저장소 kor-travel-map으로 완전히 분리한다(kor-travel-map ADR-001의 짝). 두
    저장소가 통신하는 방식은 지금 ADR-026·027이 정한다 — 독립 서비스의 OpenAPI HTTP 계약이다(원문의 "함수
    직접 호출"을 대체).
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문이 적은 감수한 것은 둘이다 — main의 작업 트리에서 v1
  코드가 보이지 않아 `v1` 브랜치를 따로 봐야 하고, v1 코드를 v2로 가져올 때 cherry-pick 대신 다시 써야 한다.
- **결과**: 의존 계층·책임 경계·작업 흐름을 처음부터 일관되게 둔다. v1은 버리지 않았으므로 `v1` 브랜치와
  git 이력에서 되살릴 수 있다.

## ADR-002: Pinvi ↔ `kor-travel-map`은 함수 직접 호출 (REST 없음)

- **상태**: superseded by ADR-026
- **날짜**: 2026-05-25
- **결정자**: 사용자
- **컨텍스트**: 지도 feature 도메인을 별 저장소로 분리하기로 했다(ADR-001).
  Pinvi가 그 라이브러리를 어떻게 호출할지 결정 필요. 선택지:
  - (A) HTTP 마이크로서비스로 띄우고 REST 호출
  - (B) 같은 venv에 `pip install`해서 함수 직접 호출
- **결정**: (B) `pip install` + 함수 직접 호출. `kor-travel-map` ADR-003 mirror.
- **근거**:
  - 두 코드베이스가 같은 운영 환경(Odroid 단일 노드)에서 동작 → HTTP overhead 무의미.
  - 직렬화/역직렬화 비용 없음 — Pydantic DTO 직접 전달.
  - DB connection pool/transaction 공유 가능.
- **결과 (긍정)**: 운영 단순화 + 성능 향상 + 디버깅 용이 + 타입 안전성.
- **결과 (부정)**: 라이브러리 변경 시 Pinvi 재배포 필요 (단일 venv).
- **후속**:
  - `kor-travel-map` 의존은 `apps/api/pyproject.toml`에 git URL pin (`@<sha>`).
  - 라이브러리는 자체 client/engine을 생성하지 않고 모두 Pinvi에서 주입.
  - 사용 패턴은 `docs/kor-travel-map-integration.md`.

## ADR-003: `feature` / `provider_sync` schema는 `kor-travel-map`이 소유

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: 같은 PostgreSQL 데이터베이스(`pinvi`)에 두 저장소가 schema를
  나누어 가질 때 DDL/migration 책임을 어디에 두는지 결정 필요.
- **결정**:
  - `feature`, `provider_sync` schema의 DDL + Alembic migration은 `kor-travel-map`
    이 소유.
  - `app`, `ops` schema는 Pinvi가 소유.
  - `x_extension` schema는 운영자가 수동 부트스트랩 (PostGIS / pg_trgm / pgcrypto).
- **근거**:
  - 책임이 한 저장소에 몰리지 않게 분산.
  - Feature 스키마 변경은 라이브러리 PR에서 마이그레이션과 함께 박힌다 — 라이브러리
    버전 핀이 곧 schema 호환성 핀.
- **결과 (긍정)**: schema 책임이 명확. Pinvi가 라이브러리 schema에 함부로 손대지
  못한다.
- **결과 (부정)**:
  - 두 Alembic을 따로 돌려야 한다. 운영 절차에 추가 단계.
  - schema 간 외래키 참조 시 alembic dependency 순서를 잘 정해야 한다.
- **후속**:
  - 운영 절차에 `kor-travel-map alembic upgrade head` → PinVi
    `pinvi-admin-bootstrap` one-shot 순서 박음(2026-08-06 T-VN-41-F1D-C 전환).
  - `docs/postgres-schema.md`에 `app` schema만 기록. `feature` / `provider_sync`는
    그쪽 저장소의 `docs/postgres-schema.md`를 참조.

## ADR-005: provider raw → DTO 변환은 `kor-travel-map`에 위임 (Pinvi 어댑터 제거)

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1에는 `apps/api/app/etl/<provider>/sources.py`, `loaders.py`,
  `opinet_source.py` 등 provider raw → 내부 모델 변환이 직접 박혀 있었다.
- **결정**: v2에서는 그 책임을 모두 `kor-travel-map.providers`로 이전한다.
  Pinvi에는 `KorTravelMapGateway` / `KorTravelMapAdapter` 같은 wrapper class를 두지
  않는다 (`kor-travel-map` ADR-006 mirror).
- **근거**:
  - 같은 provider에 대해 두 곳에서 변환 로직을 유지하지 않는다.
  - dedup / source_link / feature_id 정책이 라이브러리에 일관되게 박혀 있다.
  - 라이브러리 단위 테스트가 fixture 기반으로 가능.
- **결과 (긍정)**: Pinvi `apps/api`의 코드량 감소. provider 추가 시 작업 위치가
  하나.
- **결과 (부정)**: 새 provider는 라이브러리에 PR을 먼저 보내야 함. 두 단계 PR.
- **후속**:
  - Dagster asset 코드 (`apps/etl/assets/<name>.py`)는 얇은 어댑터로만 — provider
    client 주입 + `AsyncKorTravelMapClient` 호출 + 로깅.
  - v1의 provider 어댑터 코드는 cherry-pick하지 않는다 — 라이브러리 ADR-006 후속
    으로 재작성.

## ADR-006: Dagster code location 분리 (`apps/etl` 독립)

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1은 `apps/api/app/dagster_etl/`에 asset/job/schedule이 있었다.
  Dagster 데몬과 FastAPI 프로세스가 같은 코드 위치를 공유했다.
- **결정**: v2에서는 Dagster code location을 `apps/etl/`로 분리한다. FastAPI는
  Dagster 코드를 import하지 않는다.
- **근거**:
  - Dagster 데몬 재시작이 FastAPI 재시작과 결합되지 않는다.
  - `apps/etl`의 의존성(`dagster`, `dagit`)이 `apps/api`의 venv에 들어가지 않는다.
  - Dagster code location 표준 패턴.
- **결과 (긍정)**: 분리된 venv + 별도 컨테이너 + 재시작 독립.
- **결과 (부정)**: 두 venv 유지 — `apps/api`와 `apps/etl` 모두 `kor-travel-map`
  의존성을 갖는다.
- **후속**:
  - `infra/docker-compose.yml`에 `dagster` 서비스 정의.
  - `apps/etl/pyproject.toml` 신설 (코드 작성 단계).
  - schedule/sensor는 `apps/etl/definitions.py`에 등록.

## ADR-008: Postgres extension은 `x_extension` schema에 분리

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

## ADR-011: Frontend 스택 + Next.js / Expo 공용 패키지 구조

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **관련**: ADR-015, ADR-043, ADR-044, ADR-046, ADR-079
- **설계 문서**: [Frontend 스택과 Next.js·Expo 공용 패키지 구조 — 설계 문서](architecture/frontend-stack-shared-packages.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [architecture/frontend.md](architecture/frontend.md).
- **컨텍스트**: SPEC V8은 웹 스택을 권장했지만 UI 컴포넌트 라이브러리, 디자인 톤과의 결합 방식, 나중에 붙을
  Expo 모바일 앱을 정하지 않았다. 사용자가 스택 상세와 Next.js·Expo가 함께 쓰는 코드의 구조를 정하라고 했다.
- **결정**:
  - 웹은 Next.js(App Router) + React에 서버 상태 TanStack Query, 클라이언트 상태 Zustand, 폼 React Hook Form +
    Zod, 스타일 Tailwind와 shadcn/ui 계열 컴포넌트를 쓴다. 모바일은 Expo + Expo Router로 같은 상태·검증
    라이브러리를 공유한다. 지도 라이브러리는 ADR-015·046(웹)과 ADR-044(모바일), 모바일 실행·빌드 기준선은
    ADR-043, 관리자 UI와 모바일 스타일은 ADR-079가 이 결정의 해당 항목을 대체했다.
  - 웹·모바일이 함께 쓰는 데이터 정의·API client·상태·디자인 토큰·hook은 공용 패키지에 두고 모든 앱이
    import한다. 공용 패키지는 DOM·Node·Next.js·React Native를 import하지 않고, 저장소·위치·지도 같은 플랫폼
    기능은 앱이 어댑터로 넘겨준다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. shadcn/ui를 고른 근거는 Tailwind 기반 vendoring 모델이라 디자인
  톤에 맞춰 컴포넌트를 직접 고칠 수 있다는 것이다. 감수한 것은 모노레포 패키지 관리 비용과, 초기에는 공용
  패키지를 일부만 쓰는 의도된 과잉 설계다.
- **결과**: 공용 패키지가 처음부터 있어 Expo를 붙일 때 큰 재작성이 없고, Zod schema가 API 응답 파싱·폼 검증·
  타입의 단일 정의가 된다.

## ADR-015: 지도 클라이언트 변경 — Kakao Maps SDK → `maplibre-vworld-js`

- **상태**: superseded by ADR-046 — Kakao 폐기·VWorld + MapLibre 채택은 유효하고 웹 소비 패키지와 핀 방식만 대체
- **날짜**: 2026-05-26
- **결정자**: 사용자
- **관련**: ADR-011, ADR-046, ADR-054, ADR-005
- **설계 문서**: [지도 클라이언트의 Kakao Maps SDK → maplibre-vworld-js 변경 — 설계 문서](archive/adr-015-map-client-kakao-to-maplibre-vworld.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다.
- **컨텍스트**: ADR-011은 웹 지도로 Kakao Maps SDK를 골랐지만, 사용자가 VWorld + MapLibre GL JS를 선언형
  React로 묶은 내부 라이브러리를 이미 갖고 있었다.
- **결정**:
  - 지도 SDK를 Kakao Maps SDK에서 VWorld + MapLibre 기반 내부 라이브러리로 바꾼다. 좌표는 (lng, lat) 한
    순서로 다루고 좌표 변환 어댑터를 두지 않는다.
  - PinVi에 지도 라이브러리 wrapper를 만들지 않는다 — 모자란 기능은 라이브러리 저장소에서 고치고, PinVi
    도메인에 맞춘 마커·팔레트 매핑은 앱 쪽에 둔다(ADR-005와 같은 원칙).
- **대안과 트레이드오프**: Kakao Maps SDK를 계속 쓰는 안 대신 이 라이브러리를 골랐다 — 좌표 순서가 한 가지로
  맞고, 선언형 React이며, 오프라인 캐싱을 막는 Kakao 약관 제약을 피한다. 감수한 것은 Kakao Local 검색과 Kakao
  길찾기를 잃는 것, VWorld 일 호출 한도와 도메인 whitelist를 새로 다뤄야 하는 것이다.
- **결과**: ADR-046이 웹 소비 패키지와 의존성 핀 방식을 대체했고, 장소 검색을 kor-travel-map 경유로 돌린다는
  부분은 ADR-054가 대체했다. Kakao 폐기와 VWorld + MapLibre 채택은 그대로 유효하다.

## ADR-018: 한국 전용 서비스 — geofencing 3중 안전망

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **설계 문서**: [한국 전용 서비스와 geofencing 안전망 — 설계 문서](architecture/korea-only-service-geofencing.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [architecture/korea-only-policy.md](architecture/korea-only-policy.md) §2,
  [runbooks/korea-only.md](runbooks/korea-only.md).
- **컨텍스트**: PinVi는 한국 사용자만 대상으로 한다. 쓰는 한국 공공 API 가운데 국내 도메인·IP로 이용을 제한하는
  약관이 있고, 위치기반서비스 사업자 신고도 국내 대상이다. 해외 접속을 막으면 트래픽·외부 API 한도·법적 위험을
  함께 줄인다.
- **결정**:
  - 서비스 대상은 한국이다. 한국 밖에서 온 요청은 법적 사유의 이용 불가 응답과 안내 화면으로 막는다.
  - 막는 일은 층을 나눠 한다 — edge(Cloudflare WAF)가 먼저 막고 API 미들웨어가 그 뒤의 fallback으로 다시
    막는다. nginx GeoIP 층은 Cloudflare를 거치지 않는 별도 공개 edge를 둘 때만 차단 계층으로 켜고 기본
    배포에서는 켜지 않는다(현행 `korea-only-policy.md` §2·§2.2).
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문이 적은 감수한 것은 해외에 사는 한국인도 막힌다는 것과
  GeoIP DB를 주기적으로 갱신해야 한다는 것이다.
- **결과**: API 호출·DB 부하·보안 위협이 줄고 위치정보·개인정보 규정 준수가 단순해진다. 해외로 서비스를
  넓히려면 이 ADR을 superseded로 바꾸는 결정을 같은 PR에서 함께 내린다.

## ADR-019: Pinvi MCP 외부 인터페이스 서빙 (read-only)

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **설계 문서**: [Pinvi MCP 외부 인터페이스(read-only) — 설계 문서](architecture/mcp-external-interface-read-only.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [architecture/mcp-server.md](architecture/mcp-server.md), [runbooks/mcp-server.md](runbooks/mcp-server.md).
- **컨텍스트**: 사용자가 쓰는 AI 도구가 PinVi 데이터를 직접 조회할 수 있으면 여행 계획 흐름이 짧아진다. 이런
  외부 노출의 사실상 표준은 MCP(Model Context Protocol)다.
- **결정**:
  - PinVi는 외부 AI 도구용 MCP 서버를 노출한다. 첫 단계의 tool은 모두 조회 전용이고, 데이터를 바꾸는 tool은
    인증 보안과 사용 패턴을 검증한 뒤 따로 정한다.
  - MCP 호출은 일반 로그인 세션 cookie와 분리된 전용 MCP 토큰으로 인증하고, 그 토큰은 사용자가 직접 발급·회수한다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 조회 전용으로 먼저 열어 보안·사용성을 검증한 뒤 넓힌다. 감수한
  것은 빠르게 바뀌는 MCP 표준을 따라가는 비용, 토큰이 새면 그 사용자의 여행 전체가 노출된다는 것, 새 도메인·
  포트로 공격 표면이 넓어지는 것이다.
- **결과**: 사용자가 AI 도구에서 자연어로 여행 데이터를 조회하고 외부 자동화를 붙일 수 있다. MCP 토큰을 일반
  세션 토큰과 나눠 사고 범위를 줄인다.

## ADR-020: T-107 (Gemini AI Companion) 별도 서비스 분리

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **관련**: ADR-018, ADR-019
- **설계 문서**: [AI companion의 별도 서비스 분리 — 설계 문서](architecture/ai-companion-separate-service.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다.
- **컨텍스트**: AI companion(Gemini 통합)은 원래 이 저장소의 과제였다. AI provider는 빠르게 바뀌고 모델 교체·
  호출 한도·비용·책임이 PinVi와 수명 주기가 다르다. PinVi는 한국 전용(ADR-018)인데 AI API는 해외에서 호스팅된다.
- **결정**:
  - AI companion은 PinVi 저장소 밖의 별도 서비스 kor-travel-concierge가 맡는다. PinVi에는 AI provider 통합을
    두지 않고, provider 선택은 그 서비스 안의 결정이다.
  - PinVi가 AI companion을 쓸 일이 생기면 새 저장소나 골격을 만들지 않고 기존 kor-travel-concierge API의
    소비자로 붙는다(2026-06-29 보완).
- **대안과 트레이드오프**: 저장소 안에 통합하는 원래 계획 대신 별도 서비스로 갈랐다 — AI provider의 수명 주기·
  비용·법적 책임과 해외 호스팅을 PinVi와 떼고, provider를 바꿔도 PinVi가 영향을 덜 받는다. 감수한 것은 별도
  서비스 운영 부담, 서비스 간 호출 한 단계(지연·장애 경로), 두 저장소의 CI 동기다.
- **결과**: 책임 경계가 분명하고 AI 모델·provider 변경이 PinVi 배포에 영향을 주지 않는다.

## ADR-023: 운영 하드웨어 확장 — Odroid M1S + N150 16GB 병행

- **상태**: superseded by ADR-067 — 노드 간 Postgres streaming replication 가정은 ADR-039가 대체
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **관련**: ADR-067, ADR-039
- **설계 문서**: [운영 하드웨어 Odroid M1S + N150 병행 — 설계 문서](archive/adr-023-odroid-n150-dual-node-operation.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다.
- **컨텍스트**: 운영 노드는 Odroid M1S(ARM64) 하나였고, 사용자가 N150(x86_64) 도입을 검토하면서 Odroid를
  버리지 않고 병행하기로 했다.
- **결정**:
  - N150을 주 운영 노드로 두고 Odroid M1S는 개발·staging·백업 운영과 ARM64 검증용으로 병행한다.
  - 이미지는 x86_64·ARM64 두 플랫폼으로 빌드한다. 노드 간 DB를 실시간으로 동기화하지 않고(ADR-039) 장애
    대응은 백업 복구와 수동 전환으로 한다.
- **대안과 트레이드오프**: Odroid를 폐기하는 안 대신 병행을 골랐다 — 기존 자산을 쓰고 장애 복구 경로를 늘린다.
  감수한 것은 운영·모니터링 복잡도, DB 실시간 동기가 없어 복구 시점이 최신 백업에 달리는 것, 두 노드의 OS·
  패키지 동기, 멀티 플랫폼 빌드 시간이다.
- **결과**: ADR-067이 이 결정을 대체했다 — Odroid 실행 환경을 영구 퇴역시키고 N150 하나로 운영한다. 실행 노드를
  전제하지 않는 ARM64 빌드 자료는 ADR-067도 보존을 허용한다.

## ADR-025: 사용자 대면 geocoding은 `kor-travel-geo` v2 REST API 직접 호출

- **상태**: accepted
- **날짜**: 2026-06-02
- **결정자**: 사용자 + Claude
- **관련**: ADR-026, ADR-075
- **설계 문서**: [사용자 대면 geocoding의 kor-travel-geo v2 REST 직접 호출 — 설계 문서](architecture/geocoding-kor-travel-geo-v2-direct.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [integrations/kor-travel-geo.md](integrations/kor-travel-geo.md).
- **컨텍스트**: 사용자가 geocoding은 kor-travel-geo v2 API에 직접 붙으라고 지시했는데, 기존 문서는 행정구역·
  주소 조회를 kor-travel-map 경유로 적고 있었다. kor-travel-geo는 v2 REST를 공식 표면으로 제공하고
  kor-travel-map도 자기 적재 때 같은 표면을 HTTP로 부른다.
- **결정**:
  - 사용자 대면 geocoding·역지오코딩·주소 검색·행정구역 조회는 kor-travel-geo의 v2 REST 표면을 직접 HTTP로
    부른다. kor-travel-map을 거치지 않고, kor-travel-geo의 패키지 import나 DB 직접 접근, 옛 호환 표면을 쓰지 않는다.
  - 주소 API 제공처를 PinVi가 직접 부르지 않는다 — 그 호출은 kor-travel-geo 안의 책임이고 PinVi는 v2 응답만 믿는다.
- **대안과 트레이드오프**: kor-travel-map 경유 대신 직접 호출을 골랐다 — geocoding은 feature 적재와 수명 주기·
  배포가 다르고, 함수 호출로 묶으면 kor-travel-map에 불필요한 결합이 생기며, 같은 v2 표면을 쓰면 좌표·행정구역
  코드 해석이 kor-travel-map과 일치한다. 감수한 것은 HTTP hop과 kor-travel-geo 서비스가 닿아야 한다는 의존이다.
- **결과**: geocoding 의존이 HTTP 경계 하나로 단순해지고 kor-travel-map 버전과 따로 진화한다. 캐시와 호출 한도는
  PinVi가 자기 경계에서 관리한다. 호출에 쓰는 key는 ADR-075가 정한다.

## ADR-026: Pinvi ↔ `kor-travel-map`은 최신 OpenAPI HTTP 계약으로 전환

- **상태**: accepted
- **날짜**: 2026-06-04
- **결정자**: 사용자 + Codex
- **관련**: ADR-002, ADR-003, ADR-025, ADR-027
- **설계 문서**: [kor-travel-map OpenAPI HTTP 계약 전환 — 설계 문서](architecture/kor-travel-map-openapi-http-contract.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [kor-travel-map-integration.md](kor-travel-map-integration.md),
  [integrations/kor-travel-map-rest-api.md](integrations/kor-travel-map-rest-api.md).
- **컨텍스트**: ADR-002는 kor-travel-map을 같은 venv에서 함수로 직접 부르는 모델이었다. kor-travel-map 쪽
  문서는 PinVi가 import나 DB 직접 접근 없이 OpenAPI HTTP로 불러야 한다고 적었고, 사용자용 부분 계약과 관리·
  운영 표면을 포함한 전체 계약을 OpenAPI로 둔다고 했다(그 HTTP 표면이 당시 아직 없었다는 정정은 ADR-027).
- **결정**:
  - PinVi는 kor-travel-map을 독립 프로그램의 OpenAPI HTTP API로만 부른다. kor-travel-map 코드를 import하지 않고
    그 저장소가 소유한 schema에 직접 SQL·ORM으로 접근하지 않으며, HTTP client는 전송만 맡는다.
  - 계약의 정본은 kor-travel-map이 내는 최신 OpenAPI다 — 사용자 경로는 사용자용 부분 계약을, 관리·운영 경로는
    전체 계약을 따르고, 관리·운영 경로를 PinVi의 일반 사용자 API로 노출하지 않는다.
  - PinVi는 feature 식별자와 snapshot만 자기 schema에 두고 최신 feature 정보는 kor-travel-map API로 조회한다.
- **대안과 트레이드오프**: 같은 venv의 함수 직접 호출(ADR-002)을 버렸다 — 독립 HTTP 경계로 kor-travel-map의
  관리·적재 운영과 PinVi 사용자 앱의 배포·장애·버전을 떼고, PinVi가 feature schema 내부와 provider 변환을 다시
  알 필요가 없어진다. 감수한 것은 HTTP hop과 장애 경계다 — feature 읽기는 kor-travel-map이 닿아야 하고 POI
  snapshot fallback이 필요하다.
- **결과**: 두 저장소의 런타임 결합이 낮아지고 계약 변경을 OpenAPI drift 검증으로 잡는다. 운영급 HTTP 서비스로의
  확정은 ADR-027이 적는다.

## ADR-027: kor-travel-map 통합은 운영급 HTTP 서비스로 확정 (ADR-026 reality-check)

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-01)
- **컨텍스트**: 2026-06-06 문서·구현 정합성 감사
  (`docs/audit/2026-06-06-doc-impl-audit.md`)에서 두 저장소의 통합 모델이 정반대임을
  확인했다. Pinvi는 ADR-026으로 HTTP 계약(포트 12301)을 선언했으나, kor-travel-map은
  9개월간 in-process 함수 라이브러리(kor_travel_map ADR-003)로 만들어졌고 HTTP는 인증 없는
  debug-UI(8087)뿐이며, ADR-026이 참조한 kor_travel_map 산출물은 실재하지 않는다.
- **결정**:
  - 통합 모델은 **운영급 HTTP 서비스(DEC-01 안 B)** 로 확정한다. ADR-026 유지.
  - 이 HTTP 계약(인증 있는 운영 API, 포트 12301, 전 엔드포인트, OpenAPI 생성 +
    drift gate)은 kor-travel-map이 **신규로 구축해야 할 목표**다. 현재 미존재임을 인지한다.
    이 포트 값은 ADR-042에서 docker-manager 대역 정책에 따라 `12701`로 supersede됐다.
  - Pinvi가 kor-travel-map에 필요로 하는 능력의 권위 명세는
    `docs/kor-travel-map-requirements.md`다. kor-travel-map 에이전트가 이를 읽고 우선순위·계약을
    회신한다.
  - **클러스터링(DEC-04)**: 지도 in-bounds 클러스터링은 **kor-travel-map 서버(DB 집계)**
    가 수행한다(단일 노드 대역폭·성능). Pinvi `cluster_query.py`는 fallback 한정.
  - **feature 갱신요청 큐(DEC-05)**: 큐는 Pinvi `app` schema가 소유하고, Admin 승인
    시에만 kor-travel-map 적재 경로를 호출한다. kor_travel_map HTTP 표면 최소화.
- **결과**: feature read 전 경로가 kor_travel_map HTTP 서비스 가용성에 의존한다. v0.1.0은
  이 연동 완료까지 대기한다(DEC-06, `docs/sprints/README.md`).
- **후속**: T-066(HTTP client 구현), T-124(계약 정렬), T-148(SPRINT-4 재작성). kor-travel-map
  측 신규 HTTP 서비스 구축은 kor_travel_map 저장소 백로그.
- **참조**: ADR-026, ADR-002(superseded), `docs/kor-travel-map-requirements.md`,
  `docs/decisions-needed-2026-06-06.md` DEC-01/04/05.

## ADR-028: 정규 `feature_id` 포맷은 kor-travel-map `make_feature_id` 출력

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-02)
- **관련**: ADR-027, kor-travel-map ADR-068
- **설계 문서**: [feature_id는 kor-travel-map이 정하는 불투명 식별자 — 설계 문서](architecture/feature-id-opaque-map-owned.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [api/features.md](api/features.md).
- **컨텍스트**: feature 식별자의 꼴이 PinVi 문서·kor-travel-map 구현·PinVi 코드에서 세 가지로 달랐다.
- **결정**:
  - feature의 소유자는 kor-travel-map이므로 feature 식별자의 꼴과 정본도 kor-travel-map이 정한다. 결정 당시
    정본은 kor-travel-map의 식별자 생성 함수 출력이었고, 지금은 kor-travel-map의 UUID 정본 식별(kor-travel-map
    ADR-068)이다.
  - PinVi는 feature 식별자를 해석하지 않는 불투명 문자열로 저장·전달한다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문은 세 꼴 가운데 소유자(kor-travel-map)의 꼴을 정본으로
  골랐다는 것만 적는다.
- **결과**: 원문에 결과 기록이 없다. 식별 방식의 정본이 바뀌는 결정은 kor-travel-map 쪽에서 내려지고 PinVi는
  그것을 따른다.

## ADR-030: 외부 API 규약 정본

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-07)
- **설계 문서**: [외부 API 규약 정본 — 설계 문서](architecture/external-api-conventions.md) — 세부 스펙·구현
  기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서: [api/common.md](api/common.md)
  — 규약 세부의 단일 출처.
- **컨텍스트**: 응답 봉투·페이지네이션·좌표·시각 표기와 URL 버전 prefix가 도메인마다 여러 꼴로 섞여 있었다
  (문서·구현 정합성 감사).
- **결정**:
  - PinVi의 모든 외부 API(관리 API·WebSocket 포함)는 응답 봉투·목록 페이지네이션·좌표·시각 표기·URL 버전
    prefix·오류 분류를 한 규약으로 통일하고, 그 규약의 단일 출처는 `docs/api/common.md`다. 예외는 그 문서에
    명시한다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문은 도메인마다 섞여 있던 꼴 가운데 하나씩 골랐다는 것만 적는다.
- **결과**: 모든 라우터와 소비자가 같은 꼴을 기대할 수 있다. 원문은 이 규약에 맞춰 도메인별 API를 일괄 정렬하는
  일을 후속으로 남겼다.

## ADR-032: 인증 토큰 기준은 access JWT + httpOnly cookie

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 기록 없음
- **설계 문서**: [인증 토큰 모델(access JWT + httpOnly cookie) — 설계 문서](architecture/auth-token-model.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [`api/auth.md`](api/auth.md), [`integrations/social-login.md`](integrations/social-login.md).
- **컨텍스트**: Sprint 1~2에서 회원가입·로그인·OAuth vertical slice가 먼저 구현됐지만 Sprint 문서에는 인증
  토큰 모델이 번호 없는 placeholder로 남아 있었다. 이 ADR은 이미 구현돼 있던 기준을 뒤에 결정으로 적은
  것이다.
- **결정**:
  - 인증에 성공하면 access JWT를 httpOnly cookie에 담아 준다.
  - 권한은 토큰 claim이 아니라 서버의 DB 조회로 판단한다.
  - refresh token은 opaque 값이고 역시 httpOnly cookie에 담는다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문이 적은 감수한 것은 하나다 — 결정 당시 refresh 쪽의
  서버 저장·회전·폐기를 후속 작업으로 미뤘고, 그 저장소가 완성될 때까지 재발급과 강제 세션 폐기가
  제한된다고 적었다.
- **결과**:
  - 사용자 API는 브라우저 cookie 기반으로 단순하게 시작한다.
  - Admin·RBAC도 access token의 subject로 사용자를 찾은 뒤 DB의 역할을 기준으로 판단한다.

## ADR-033: Admin 권한은 `users.roles[]` + 서버 dependency가 정본

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-151)
- **컨텍스트**: Sprint 3 Admin 콘솔은 RBAC를 구현했지만, Sprint 문서에는 RBAC
  ADR 번호가 배정되지 않았다. 현재 구현은 `users.roles` 배열과 `require_role`
  dependency를 기준으로 한다.
- **결정**:
  - 사용자 권한은 `app.users.roles TEXT[]`에 저장한다. 기본값은 `user`다.
  - Admin API는 `require_role(...)` dependency로 현재 사용자 row를 다시 조회하고,
    허용 role이 없으면 Admin 리소스 존재를 숨기기 위해 404 `RESOURCE_NOT_FOUND`를
    반환한다.
  - 현재 role vocabulary는 `user`, `admin`, `operator`, `cpo`다. endpoint별 허용
    role은 서버 dependency가 정본이며, Next.js Admin guard는 UX 보조 수단이다.
  - 개인정보/위치/감사 관련 action은 role 통과 후에도 별도 사유 입력과 audit log를
    남긴다.
- **결과**: 권한 정책은 token claim이나 frontend route guard에 의존하지 않는다. 권한
  매트릭스 테이블은 아직 만들지 않고, endpoint dependency로 Sprint 3~4 범위를 버틴다.
- **후속**: role이 늘어나거나 세부 scope가 필요해지면 `docs/architecture/admin-rbac.md`
  와 권한 매트릭스 테이블을 별도 ADR로 추가한다.
- **참조**: `docs/api/admin.md`, `docs/runbooks/admin.md`,
  `apps/api/app/core/rbac.py`, `apps/api/app/models/user.py`.

## ADR-034: Admin 감사 로그는 append-only hash chain으로 남긴다

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-151)
- **컨텍스트**: Sprint 3에서 `admin_audit_log` content hash chain과 위험 action
  사유 입력을 구현했으나, 해당 운영 기준의 ADR 번호가 없었다.
- **결정**:
  - Admin mutating action과 개인정보 열람 action은 `app.admin_audit_log`에 append-only로
    기록한다.
  - 각 row는 `prev_hash`와 `content_hash`를 저장한다. 신규 row의 `prev_hash`는 직전
    row의 `content_hash`이며, genesis 값에서 시작한다.
  - 감사 payload는 actor, action, resource type/id, before/after JSON, access reason,
    target PII fields, IP hash, user agent, request id, occurred_at을 포함한다.
  - 감사 로그는 삭제/수정 API를 만들지 않는다. 마스킹된 조회와 hash chain 검증만
    Admin 콘솔에 노출한다.
  - `prev_hash`는 unique constraint로 보호한다. 같은 head에서 두 row가 갈라지는 fork를
    DB가 거부한다.
  - `append_admin_audit()`는 마지막 row 조회 전에 PostgreSQL transaction-level advisory lock을
    획득해 병렬 admin action도 한 체인 head로 직렬화한다.
- **결과**: Admin 운영 행위의 추적성과 변조 감지 기준이 생긴다. 병렬 worker에서도
  app-level append 경로는 한 번에 하나의 head만 확정한다.
- **후속**: T-146의 location-audit async outbox와 함께 장기 보존/partitioning 정책을
  재검토한다.
- **참조**: `docs/api/admin.md`, `docs/compliance/pipa.md`,
  `apps/api/app/models/audit.py`, `apps/api/app/services/admin_audit.py`.

## ADR-035: Trip 실시간 협업은 단일 프로세스 in-memory WebSocket broker로 시작한다

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 기록 없음
- **설계 문서**: [Trip 실시간 협업의 단일 프로세스 in-memory broker — 설계 문서](architecture/trip-realtime-in-memory-broker.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [architecture/websocket-broker.md](architecture/websocket-broker.md), [api/websocket.md](api/websocket.md).
- **컨텍스트**: 여행 화면의 POI 변경을 같은 여행을 보는 사람들에게 실시간으로 알리고 접속 상태를 보여 줘야
  했다. 운영은 단일 노드 가족 베타였고, WebSocket 수평 확장보다 빠른 구현과 HTTP 낙관적 잠금 계약이 먼저였다.
  이 ADR은 이미 구현돼 있던 기준을 뒤에 결정으로 적은 것이다.
- **결정**:
  - 실시간 협업은 API 프로세스 안의 in-memory broker로 한다. 여행·POI를 바꾸는 HTTP 요청이 DB commit을 마친 뒤
    같은 여행 채널에 이벤트를 보낸다.
  - 이 broker는 프로세스를 넘어 이벤트를 전하지 못하므로, shared broker로 바꾸기 전까지 운영 API는 worker
    하나로 둔다. WebSocket만 같은 프로세스로 묶는 sticky session으로는 HTTP 변경 요청의 fan-out이 같은
    프로세스에 닿지 않는다(`websocket-broker.md` §2).
- **대안과 트레이드오프**: Redis Streams나 PostgreSQL LISTEN/NOTIFY 기반 shared broker 대신 프로세스 안 broker로
  시작했다. 감수한 것은 worker 사이 broadcast가 없고, 재시작하면 접속 상태가 사라지며, offline replay와 이벤트
  영속이 없다는 것이다. 여러 worker fan-out·durable replay·재시작 뒤 접속 상태 보존이 필요해지면 shared broker를
  새 ADR로 정한다.
- **결과**: kor-travel-map의 feature 읽기와 상관없이 PinVi 자체 실시간 협업을 운영한다. 운영 API를 여러
  worker로 늘리려면 먼저 broker를 바꿔야 한다.

## ADR-038: HTTP rate limit은 운영에서 Postgres 고정-window 버킷을 사용한다

- **상태**: accepted
- **날짜**: 2026-06-13
- **결정자**: Codex
- **관련**: ADR-067
- **설계 문서**: [HTTP rate limit의 Postgres 고정-window 버킷 — 설계 문서](architecture/http-rate-limit-postgres-bucket.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [`api/common.md`](api/common.md) §8.
- **컨텍스트**: 공개 경로와 인증 사용자 경로, 그리고 로그인·가입·재설정 같은 abuse 표면에 공통 rate limit이
  필요했다. process 안 메모리로만 세는 limiter는 API worker가 둘이면 한도를 worker 수만큼 늘려 버린다.
  Redis는 PinVi 운영 스택에 없었고 Postgres는 이미 필수 의존이었다.
- **결정**:
  - rate limit은 API 전역 미들웨어로 건다.
  - 운영·staging에서 한도 counter의 저장소는 Postgres다 — 고정 window counter를 원자적 upsert로 센다.
    개발·테스트·smoke에서는 process 안 메모리를 쓴다.
- **대안과 트레이드오프**:
  - process 안 메모리 limiter — worker 수만큼 한도가 늘어 운영 저장소로 쓸 수 없다.
  - Redis — 운영 스택에 없는 구성 요소였다. Postgres를 쓰면 새 구성 요소 없이 운영 배포 전에 abuse
    guard를 닫을 수 있다.
- **결과**:
  - 운영에서 여러 API worker가 같은 한도를 공유한다(운영 노드는 하나다 — ADR-067).
  - 감수하는 것: 모든 요청이 Postgres를 한 번 치고, 한도 저장소가 장애를 내면 요청을 통과시키지 않고
    막는다(fail-closed). 고트래픽으로 넘어가면 Redis·token bucket을 새
    ADR로 다시 검토한다.

## ADR-039: 운영 노드 간 Postgres streaming replication은 사용하지 않는다

- **상태**: superseded by ADR-067
- **날짜**: 2026-06-13
- **결정자**: 사용자
- **컨텍스트**: ADR-067 이전 운영 모델에서 N150을 primary, Odroid를 replica/hot-standby로
  두는 안을 검토했다. 이 항목은 당시 streaming replication을 채택하지 않은 역사 기록이다.
- **결정**:
  - 당시 N150/Odroid 병행 운영에서도 Postgres streaming replication은 구성하지 않았다.
  - `pg_basebackup`, physical replication slot, `pg_is_in_recovery()` 기반 doctor,
    `pg_promote()` 기반 failover 절차를 Pinvi 운영 문서와 스크립트에 두지 않는다.
  - 현재 Odroid 실행·복구·대체 배포 경로는 ADR-067에 따라 폐기한다.
  - 장애 대응은 `docs/runbooks/backup-restore.md`의 snapshot/restore 절차와 수동
    Cloudflare/nginx 전환을 따른다.
- **근거**:
  - 현재 운영 규모에서는 live replication의 설정·감시·split-brain 위험이 이득보다 크다.
  - 이미 ADR-022에 backup/restore 핫스왑 정책이 있으므로, 우선 그 절차를 정본으로 삼는다.
- **결과 (긍정)**:
  - (당시) 운영 runbook과 doctor가 streaming replication을 구성하지 않는 방식과 일치했다.
  - replica/promote 오조작으로 인한 split-brain 위험을 줄인다.
- **결과 (부정)**:
  - N150 장애 시 RPO/RTO는 최신 backup과 수동 복구 숙련도에 의존한다.
  - 현재 운영 노드·복구 대상은 ADR-067의 N150 하나다.
- **후속**:
  - T-108 문서/스크립트에서 streaming replication 관련 내용과 코드를 제거한다.
  - 향후 live replication이 다시 필요해지면 ADR-067을 supersede하는 새 ADR로 Patroni/repmgr/managed Postgres 등
    대안을 비교한다.
- **참조**: ADR-022, ADR-023, `docs/runbooks/deploy.md`,
  `docs/runbooks/backup-restore.md`.

## ADR-043: 모바일 앱은 Expo Dev Client와 EAS Build를 기준으로 하고 Expo Go를 사용하지 않는다

- **상태**: accepted
- **날짜**: 2026-06-15
- **결정자**: 사용자 + Codex
- **관련**: ADR-011, ADR-044
- **설계 문서**: [모바일 앱 런타임 기준선(Expo Dev Client + EAS Build) — 설계 문서](architecture/mobile-dev-client-eas-baseline.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [`architecture/frontend.md`](architecture/frontend.md),
  [`architecture/expo-implementation-plan.md`](architecture/expo-implementation-plan.md).
- **컨텍스트**: `apps/mobile` Expo 스캐폴드는 들어왔지만 실제 모바일 실행 경로가 Expo Go인지 Expo Dev
  Client인지 EAS Build인지 정해져 있지 않았다. PinVi 모바일은 위치, 보안 저장소, VWorld 지도와 key 발급,
  native 지도 계층, React Native New Architecture 검증을 포함한다 — Expo Go의 고정된 native runtime에 기대면
  실제 운영 바이너리와 개발 검증이 갈라진다. VWorld API key를 앱에서 어떻게 다룰지도 스캐폴드 단계에서
  기준을 정해 둬야 뒤 구현이 흔들리지 않는다.
- **결정**:
  - 모바일 앱은 Expo Dev Client(development build)로 개발·검증하고 Expo Go는 쓰지 않는다.
  - 모바일 빌드의 정본은 EAS Build다.
  - 모바일 앱에 VWorld API key를 번들하지 않는다. 앱 설정에는 공개해도 되는 값만 두고, key나 token은
    PinVi API가 발급한다 — 앱은 발급 endpoint를 호출해 받아 쓴다.
- **대안과 트레이드오프**:
  - Expo Go — 앱의 native library 구성이 고정돼 있어 native 설정, custom plugin, key 발급형 지도 구조를
    검증하기 어렵다. Expo 공식 문서도 운영 수준 앱에는 Expo Go보다 development build가 맞다고 설명한다.
  - EAS Build를 정본으로 고른 이유 — 기본 development profile이 Dev Client 빌드와 내부 배포를 기준으로 해
    PinVi의 장치 시험·팀 배포 흐름과 맞는다.
  - VWorld key를 앱에 번들하는 안 — native 앱에는 웹의 origin whitelist 같은 보호가 없다. 서버가
    발급하거나 프록시하는 쪽이 보안·폐기·rate limit에 유리하다.
- **결과**:
  - 기본 실행 스크립트와 빌드 profile이 Dev Client 경로를 쓰고, 뒤 단계에서도 Expo Go로 물러서지 않는다.
  - 모바일 지도 엔진은 이 기준선 위에서 ADR-044가 정했다.
  - PinVi API가 key를 어떤 형태로 내주는지 — 현 단계의 운영 제한과 공개 배포 전 게이트 — 는
    [모바일 VWorld 키 런타임 정책](architecture/mobile-vworld-key-runtime-policy.md) 문서가 정한다.

## ADR-044: 모바일 지도 엔진은 `maplibre-vworld-react`(`vworld-map-rn`)이며 vendored tarball로 소비한다

- **상태**: accepted
- **날짜**: 2026-06-16
- **결정자**: 사용자 + Claude
- **관련**: ADR-043, ADR-026
- **설계 문서**: [모바일 지도 엔진 `vworld-map-rn`과 vendored tarball 소비 — 설계 문서](architecture/mobile-map-engine-vworld-map-rn.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [`architecture/expo-implementation-plan.md`](architecture/expo-implementation-plan.md) §4,
  [`integrations/maplibre-vworld.md`](integrations/maplibre-vworld.md).
- **컨텍스트**: ADR-043은 모바일 지도 엔진을 별도 ADR로 확정한다고 남겼다. 모바일 지도는 별도 저장소
  `maplibre-vworld-react`(RN 패키지 `vworld-map-rn`, 공통 `vworld-map-core`)가 갖고 있고,
  `@maplibre/maplibre-react-native` 위에서 VWorld 타일을 그린다. 이 패키지들은 의도적으로 npm에 발행하지
  않으므로 PinVi가 쓰려면 발행 없이 설치할 수 있는 경로가 필요하다.
- **결정**:
  - 모바일 지도 엔진은 `vworld-map-rn`이다. WebView 임베드 안은 버린다.
  - 저장소에 넣어 둔 tarball을 파일 의존으로 고정해 소비한다. RN 패키지와 공통 core를 함께 고정해 CI 설치가
    네트워크나 외부 release asset에 기대지 않게 한다.
- **대안과 트레이드오프**:
  - WebView 임베드 — 버렸다. `vworld-map-rn`을 고른 근거는 key 주입 훅·카메라 제어·도메인 프리미티브·마커
    속성 정합을 제공해 ADR-043의 key 정책과 PinVi 마커 팔레트를 만족한다는 것이다.
  - 외부 release asset URL로 설치하는 안 — 저장소에 넣은 tarball이 CI 재현성이 높다(저장소만으로 닫히고
    lockfile integrity로 고정된다). npm 미발행은 상위 라이브러리의 방침이다.
- **결과**:
  - 지도 라이브러리가 native 모듈이라 지도 화면은 EAS Dev Client 빌드에서만 동작한다(Expo Go를 쓰지 않는
    ADR-043과 맞물린다).
  - 라이브러리에 바꿀 것이 생기면 그 저장소에서 고친 뒤 tarball을 다시 만들어 tarball과 lockfile의 고정을
    함께 갱신한다.

## ADR-046: Web 지도 클라이언트도 `maplibre-vworld-react`의 `vworld-map-web`으로 전환

- **상태**: accepted
- **날짜**: 2026-06-18
- **결정자**: 사용자 + Codex
- **관련**: ADR-015, ADR-044, ADR-005
- **설계 문서**: [Web 지도 클라이언트의 `vworld-map-web` 전환 — 설계 문서](architecture/web-map-client-vworld-map-web.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [`integrations/maplibre-vworld.md`](integrations/maplibre-vworld.md),
  [`architecture/frontend.md`](architecture/frontend.md).
- **컨텍스트**: ADR-015는 Kakao Maps SDK를 버리고 VWorld + MapLibre GL JS 기반 내부 라이브러리를 웹 지도
  클라이언트로 골랐다. 그 뒤 별도 저장소 `maplibre-vworld-react`가 공통 core와 웹·모바일 패키지를 함께
  갖게 됐고, 모바일은 ADR-044에서 그 RN 패키지와 공통 core를 쓰기로 이미 정했다. 사용자가 웹 지도도 같은
  계열로 바꾸고 기존 `maplibre-vworld-js` 의존을 지우라고 지시했다. 이 라이브러리는 npm에 발행하지 않는
  방침이라 웹에도 모바일과 같은, 저장소 안에서 닫히는 설치 경로가 필요하다.
- **결정**:
  - 웹 지도 클라이언트는 `maplibre-vworld-react`의 웹 패키지 `vworld-map-web`과 공통 패키지
    `vworld-map-core`를 쓴다. 종전 `maplibre-vworld`·`maplibre-vworld-js` 의존은 없앤다.
  - 두 패키지는 저장소에 넣어 둔 tarball을 파일 의존으로 고정해 소비한다. 공통 core는 웹과 모바일이 같은
    파일을 가리켜 같은 package instance를 쓴다.
  - 지도 라이브러리에 모자란 기능이나 공통 primitive 변경은 라이브러리 저장소에서 처리하고, PinVi에는
    provider·feature 도메인 wrapper를 만들지 않는다(ADR-005와 같은 원칙). 웹 앱 안의 단일 import 경계는
    SSR·동적 import와 타입 재수출을 모으는 곳이지 도메인 wrapper가 아니다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문은 설치 경로에 대해서만 CI가 외부 release asset이나 git
  archive에 기대지 않는 쪽을 골랐다고 적는다 — 저장소에 넣은 tarball이 npm 미발행 방침을 지키면서 lockfile
  integrity와 저장소만으로 닫히는 빌드를 준다.
- **결과**:
  - 웹과 모바일이 같은 계열(공통 core)을 써서 좌표·마커·클러스터·URL 가림 같은 공통 primitive가 서로
    어긋날 일이 줄어든다.
  - 웹 key 정책은 바뀌지 않는다 — 공개 웹 key와 VWorld origin whitelist 모델(ADR-015)을 그대로 쓴다.
  - 라이브러리를 갱신할 때는 tarball과 lockfile을 함께 바꾸고 출처를 기록한다.

## ADR-048: kor-travel-geo v2 공개 API key는 VWorld key와 동일하게 사용하고 저장 책임은 kor-travel-geo에 둔다

- **상태**: superseded by ADR-075
- **날짜**: 2026-06-24
- **결정자**: 사용자 + Codex
- **관련**: ADR-075, ADR-043
- **설계 문서**: [kor-travel-geo v2 공개 API key의 VWorld key 재사용 — 설계 문서](archive/adr-048-geo-public-api-key-vworld-key.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다.
- **컨텍스트**: kor-travel-geo의 v2 REST 표면이 공개 주소 API를 보호하려고 key를 검증하게 됐다. geo는 공개
  API key를 자기 DB에 저장하고, 활성 key가 없으면 자기 쪽 VWorld key를 기본 공개 key로 검증했다. PinVi는
  모바일 지도용 key 발급 때문에 서버 전용 VWorld key를 이미 갖고 있었다.
- **결정**:
  - PinVi는 kor-travel-geo v2 호출에 서버의 VWorld key를 그대로 보낸다. geo 전용 key를 따로 두지 않고,
    운영자는 두 서비스에 같은 실제 값을 설정한다.
  - 공개 API key의 저장과 활성·폐기 상태 관리는 kor-travel-geo가 소유한다. PinVi는 그 공개 REST 계약을
    부르는 소비자일 뿐 geo의 key 저장소를 직접 다루지 않는다.
- **대안과 트레이드오프**: geo 전용 key를 PinVi에 따로 두는 안 — 같은 실제 값이 두 설정으로 갈라져 drift가
  생긴다고 보아 고르지 않았다. 원문이 적은 감수한 것은 둘이다.
  - 서버 VWorld key가 없는 개발 환경에서는 geocoding 호출이 upstream까지 가지 않고 강등된다.
  - query로 보내는 key는 upstream access log에 남을 수 있어 geo·reverse proxy 쪽 가림이 계속 필요하다.
- **결과**: ADR-075가 이 결정을 대체했다 — geo가 발급한 전용 key를 쓰고 VWorld key로 fallback하지 않는다.
  원문도 geo가 자기 DB에서 만든 key만 받게 되면 key 공급 방식을 별도 ADR로 다시 본다고 적어 두었다.

## ADR-054: 외부 장소 provider(Kakao Local + Naver Local)는 서버측 display-only 검색·place-link으로 도입한다 — ADR-015의 "Local 검색 kor-travel-map 경유" 부분을 supersede

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude
- **관련**: ADR-015, ADR-026, ADR-027, ADR-046, ADR-056
- **설계 문서**: [외부 장소 provider(Kakao Local·Naver Local)의 서버측 표시 전용 도입 — 설계 문서](architecture/external-place-providers-display-only.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [`integrations/kakao-naver-local.md`](integrations/kakao-naver-local.md),
  [`api/search.md`](api/search.md) — 코드의 `ADR-054 §5.1`·`§9` 인용은 이 ADR의 `1`~`9` 절이 아니라
  그 통합 문서(`integrations/kakao-naver-local.md`)의 절 번호다. `ADR-054 §7` 인용은 어느 쪽 절과도 맞지
  않는다(표시 전용 규칙은 설계 문서 결정 4·통합 문서 §5.1).
- **컨텍스트**: ADR-015는 지도 클라이언트를 바꾸면서 장소(Local) 검색도 kor-travel-map 경유로 돌린다고
  정했다. 이 ADR은 그 항목만 대체한다 — 지도 엔진·좌표 순서 결정은 유효하다. 검색 경로에는 ADR-015의
  가정으로 채울 수 없는 gap이 둘 있었다.
  - 주소 자동완성: feature 검색 결과에는 이름과 분류만 있고 주소가 없다. 주소로 찾거나 feature 카탈로그에
    없는 실제 장소를 찾으면 결과가 빈다.
  - place-link: kor-travel-geo(주소→좌표)와 kor-travel-map(등록된 feature)만으로는 지금 카카오·네이버
    지도에 있는 임의의 장소를 검색·선택·딥링크할 수 없다. kor-travel-map은 큐레이션된 feature 카탈로그이지
    전국 POI 검색 인덱스가 아니다.
- **결정**:
  - 호출 경계: PinVi 서버가 Kakao Local·Naver Local 검색을 직접 호출한다. provider 호출은 모두 서버에서
    하고 브라우저는 provider API를 부르지 않는다. 두 provider는 내부 소스(kor-travel-geo 주소,
    kor-travel-map feature)를 보강하는 소스다.
  - 표시 전용: provider 결과는 표시에만 쓴다. provider가 준 콘텐츠(전화·주소·분류·평점 등)는 저장하지
    않고 하류로 넘기지도 않는다 — 승인된 장소를 kor-travel-map에 feature로 등록할 때도 같다. 저장하는 것은
    사용자가 쓴 필드(이름·좌표·메모)와 provider의 불투명 참조뿐이고, 상세는 조회할 때마다 provider를 다시
    부른다.
- **대안과 트레이드오프**:
  - 이 gap을 kor-travel-map의 새 계약으로 요구하는 안 — 그쪽 범위 밖이고, kor-travel-map이 Kakao·Naver를
    대신 프록시하게 만드는 책임 전가라 책임 경계(ADR-026, ADR-027)를 침범한다. PinVi 서버가 직접, 다만
    표시 전용으로 부르는 쪽이 가장 덜 침습적이다.
  - 표시 전용과 "사용자가 쓴 필드만 저장" 규칙은 provider 약관(콘텐츠 재배포·저장 금지)을 어기지 않으면서
    검색→선택→딥링크→feature 등록 요청 흐름을 끝까지 잇기 위한 것이다. 그 대가로 상세를 열 때마다 서버가
    provider를 다시 부른다.
- **결과**:
  - 통합 검색 계약이 소스 표시가 붙은 단일 목록으로 바뀌고 feature 전용 검색 경로는 없어진다. POI와
    feature 제안에 출처와 불투명 참조가 생긴다.
  - Kakao·Naver 결과를 보이는 모든 검색 행과 상세에는 눈에 보이는 출처 표시와 provider로 돌아가는 링크가
    있어야 한다.
  - 사용자 좌표를 provider로 보내는 것은 위치정보 제3자 제공이다. 위치 동의 뒤에서 사용자가 주변 검색을
    골랐을 때만 보내고 기존 위치 감사에 기록한다.
  - 브라우저가 provider API를 부르지 않으므로 웹 CSP에 provider API host를 더하지 않는다.

## ADR-056: Feature 상세는 kind별 투영 `detail-card` + 옵트인 외부 enrichment로 읽는다

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude
- **관련**: ADR-054
- **설계 문서**: [Feature 상세 detail-card 투영과 옵트인 외부 enrichment — 설계 문서](architecture/feature-detail-card-projection.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [execplan/trip-detail-rewrite.md](execplan/trip-detail-rewrite.md) §2.3, [api/features.md](api/features.md).
- **컨텍스트**: 사용자 상세 읽기는 kor-travel-map 원본을 그대로 투영한 불투명 dict 하나뿐이었고, 지도 화면은
  응답 키를 추측하는 클라이언트 방어 파서로 주소·기온을 한 줄씩 뽑아 썼다. 이 구조로는 장소·행사·공지·가격마다
  다른 사용자 표시 필드를 타입 안전하게 노출할 수 없고 풀스크린 상세 요구를 지탱하지 못한다. 카카오·네이버
  실시간 상세를 붙이려면 ADR-054의 표시 전용·비영속 규칙도 상세 읽기에서 지켜야 했다.
- **결정**:
  - 사용자 경로의 feature 상세는 서버가 kind별로 투영한 typed 카드(`detail-card`) 하나로 읽는다. 카드는 kind로
    판별하는 union이고 kind마다 일반 사용자에게 보일 필드만 담는다. Map 원본의 불투명 dict는 사용자 경로에
    그대로 내보내지 않고, 원본을 돌려주는 단건 조회는 디버그·관리 용도로만 남긴다.
  - 외부 장소 정보(카카오·네이버)는 요청할 때만 카드에 덧붙이는 옵트인 보강이다. 보강은 ADR-054대로 표시
    전용·라이브 재조회·비영속이고, 실패해도 카드는 내부 값으로 나온다.
- **대안과 트레이드오프**: 불투명 dict를 클라이언트가 계속 방어적으로 파싱하는 구성은 응답 키를 추측해야 하고
  kind별 필드를 타입으로 드러낼 수 없어 택하지 않았다. 날씨·경로·구역은 kind별 리치 arm 대신 이름·분류·주소만
  담는 공통 fallback으로 덮어 범위를 좁혔다. 보강을 옵트인으로 두어 기본 경로에는 외부 호출이 없고 비용·장애
  표면도 없다.
- **결과**: 클라이언트는 응답 키를 추측하지 않고 kind별 필드를 타입으로 소비한다. kind별 리치 arm이나 보강
  provider는 이 계약을 확장해 더한다.

## ADR-058: POI cache target은 DB source generation과 ServiceToken pull outbox로 동기화한다

- **상태**: accepted
- **날짜**: 2026-07-31
- **결정자**: 사용자 + Codex
- **관련**: kor-travel-map ADR-081
- **설계 문서**: [POI cache target 동기화(DB source generation·ServiceToken pull outbox) — 설계 문서](architecture/poi-cache-target-sync.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [execplan/t-vn-41-cache-target-consumer.md](execplan/t-vn-41-cache-target-consumer.md),
  [kor-travel-map-integration.md](kor-travel-map-integration.md) §2.1.
- **컨텍스트**: PinVi POI는 여러 경로에서 바뀌지만 Map cache target에 transaction 단위로 투영되지 않았다. 이
  프로토콜은 kor-travel-map ADR-081과 짝이고(source serializer·Merkle의 정본은 그쪽이다), 이 ADR은 PinVi가
  스스로 정한 것만 적는다. 사용자 write가 Map 응답을 기다리면 Map 장애가 PinVi transaction으로 번진다.
- **결정**:
  - POI의 의미 있는 변경은 PinVi DB trigger가 source generation을 올리고 같은 transaction에 command outbox를
    남긴다. Map 호출은 worker만 하며 사용자 write는 Map을 기다리지 않는다.
  - Map의 결과는 callback이 아니라 PinVi가 pull해 소비하고 local transaction을 commit한 뒤에만 ACK한다. relay는
    기본 꺼져 있고 계약 pin·복구 세대·snapshot 대조가 모두 맞을 때만 켠다(fail-closed).
  - command·consumer·restore fence·recovery 역할마다 다른 credential을 쓰고 admin credential은 쓰지 않는다.
- **대안과 트레이드오프**: 여러 POI write 경로의 누락을 application hook보다 강하게 막으려고 DB trigger를 골랐다.
  callback push는 별도 inbound 인증·네트워크 경계를 만들어 택하지 않았다. 감수한 것은 source head·outbox·
  inbox/checkpoint·역할별 credential과 reconciliation 운영이 늘고, 전역 prefix의 poison event가 풀릴 때까지
  같은 stream의 뒤 event 전파가 멈추는 것이다.
- **결과**: POI write와 target command가 함께 commit·rollback되고 Map 장애가 사용자 write를 되돌리지 않는다.
  중복·ACK 전 crash·poison event·복구 세대와 checksum 불일치를 재생·감사할 수 있다.

## ADR-062: 동의 이력은 현재 상태 테이블이 아니라 append 전용 이벤트 테이블이 갖는다

- **상태**: 채택 (2026-08-24, T-326)
- **맥락**: `app.user_consents`는 `(user_id, consent_type, version)`이 PK인 현재 상태 테이블이다.
  재동의가 같은 row를 in-place로 되살리고(`withdrawn_at → None`, `agreed_at` 덮어쓰기) 모든 화면이
  같은 버전 상수를 쓰므로, 철회했다는 사실이 남지 않는다. `docs/legal/terms-of-service.md` 제4조가
  이용자에게 "동의 이력은 시점·버전과 함께 기록된다"고 고지하므로 그 진술이 거짓인 상태였다.
- **결정**: 현재 상태 테이블은 **그대로 두고** `app.user_consent_events`(append 전용)를 신설한다.
  동의/철회가 일어날 때마다 같은 트랜잭션에서 이벤트를 남긴다.
- **대안과 기각 사유**:
  - `user_consents`를 다행(多行) append로 전환 — 소비자 계약이 깨진다. 웹·모바일 설정 화면이
    type당 **첫 행**을 고르고, 마케팅 발송 게이트는 `withdrawn_at IS NULL` 행의 **존재**만 본다.
    다행이 되면 유효한 동의가 "철회됨"으로 표시되거나 철회자에게 메일이 나간다.
  - version에 suffix를 붙여 새 row 생성 — 같은 문제에 더해 버전 표기가 오염된다.
- **범위 밖**: hash chain·append-only 트리거. 이 테이블의 목적은 법정 무결성 증명이 아니라 이벤트
  유실 방지이며, 애플리케이션에는 UPDATE/DELETE 경로가 없다. 실제 긴장은 `CASCADE` FK이므로
  사용자 하드 삭제 경로가 생기면 보존 정책을 먼저 정한다.
- **결과**: 백필(`0064`)은 현재 상태에서 복원 가능한 것만 넣는다 — 이미 덮어써진 과거 사이클은
  만들어내지 않는다(없는 이력을 추정해 넣는 것이 더 나쁜 증빙이다). 서버측 동의 게이트(T-327)는
  이 테이블이 아니라 `has_valid_consents`라는 단일 읽기 지점을 통해 현재 상태를 본다.

## ADR-063: 위치 확인자료는 좌표와 함께 **출처**(`device`/`map_pick`)를 기록하고, 동의 게이트는 `device`에만 건다

- **상태**: accepted
- **날짜**: 2026-08-24
- **결정자**: 기록 없음
- **설계 문서**: [위치 확인자료의 좌표 출처 기록과 동의 게이트 — 설계 문서](architecture/location-coord-source-consent-gate.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [architecture/user-location.md](architecture/user-location.md) §4.2, [compliance/lbs-act.md](compliance/lbs-act.md) §3.2.
- **컨텍스트**: 위치 확인자료가 좌표를 적으면서 그것이 사용자 자신의 위치인지 사용자가 지도에서 고른 지점인지
  구분하지 않았다. 그래서 사용자에게 보여 줄 위치 사용 내역이 지도 클릭까지 "당신의 위치를 썼다"고 말했고, 좌표
  endpoint에 동의 게이트를 걸면 지도에서 장소를 고르는 기능이 깨지고 걸지 않으면 동의를 철회한 사용자의 실제
  위치도 통과했다.
- **결정**:
  - 위치 확인자료는 좌표마다 출처(사용자 자신의 단말 위치인지, 지도에서 고른 지점인지)를 함께 기록하고, 위치
    동의 게이트는 단말 위치에만 건다. 지도에서 고른 지점은 개인위치정보가 아니므로 게이트하지 않는다.
  - 출처는 클라이언트가 요청에 선언한다. 내 주변 조회처럼 endpoint의 의미로 출처가 정해지는 경로는 서버가 단말
    위치로 고정하고 클라이언트 선언을 무시한다. 좌표를 받는 새 endpoint는 출처를 선언해야 한다.
- **대안과 트레이드오프**: 모든 좌표 경로를 게이트하면 지도 클릭 기반 장소 생성·역지오코딩이 깨지고, 게이트가
  없으면 철회가 서버에서 무의미하며, 서버가 좌표만으로 출처를 추론할 수는 없다. 감수한 한계는 출처가 클라이언트
  선언이라는 것이다 — 거짓 선언은 게이트를 지나지만 확인자료에 그대로 남아 사후에 드러나고, 게이트가 막으려는
  것은 적대적 클라이언트가 아니라 자사 클라이언트가 철회를 존중하지 않는 것이다.
- **결과**: 확인자료가 "누구의 위치였는가"에 답할 수 있고, 동의 철회가 지도 기능을 깨뜨리지 않으면서 실제 위치
  수집만 막는다. 출처 개념이 없던 시기의 기록은 소급해 판정하지 않는다.

## ADR-067: Odroid 실행 환경 영구 퇴역, N150 단일 운영

- **상태**: accepted
- **날짜**: 2026-08-26
- **결정자**: 사용자 + Codex
- **대체**: ADR-023의 Odroid 실행·대체 운영 범위

### 컨텍스트

Odroid M1S는 더 이상 Pinvi의 실행·배포·복구 환경으로 사용하지 않는다. N150이 유일한 운영
노드이며, 운영 배포와 live UI 검증은 N150의 manager 경로와 N150 Playwright runner만을
정본으로 삼는다. Odroid를 계속 실행 대상으로 남겨 두면 UPS shutdown hook, ARM64 fallback,
대체 DB 복구 절차가 실제 운영 계약처럼 남아 정전·복구 시 잘못된 경로를 선택할 수 있다.

### 결정

- Odroid의 API/Web/Dagster 실행, DB 복구, public traffic 전환, UPS shutdown hook, doctor
  실행을 Pinvi의 지원 범위에서 영구 제거한다.
- `N150 + kor-travel-docker-manager`를 유일한 staging/production 실행·배포 경로로 사용한다.
- `scripts/deploy-node.sh`의 staging/production mutation과 격리 fallback은 N150의
  `unix:///var/run/docker.sock` 로컬 Docker target에서만 허용한다. 직접 `migrate`/`up`/
  `dagster`도 fresh-stack 계약을 우회할 수 없다. Odroid doctor와 Odroid runbook은 실행
  가능한 절차가 아니라 퇴역 안내로 남긴다.
- `linux/arm64` 빌드·패키지 호환성 검증처럼 실행 노드를 전제하지 않는 역사적/CI 자료는
  별도 필요가 있을 때까지 보존할 수 있지만, Odroid runtime을 생성하거나 전환하는 명령은
  제공하지 않는다.

### 결과

- 운영 대상과 장애 전환 대상이 N150 하나로 고정되어 배포·복구·UPS 제어의 책임 경계가
  분명해진다.
- 기존 ADR-023, SPEC V8, Sprint 기록의 Odroid 언급은 역사 기록으로 남고, 현재 진입
  문서·런북·스크립트는 이 ADR을 따른다.
- Odroid 자산을 다시 실행 대상으로 되돌리려면 이 ADR을 superseded로 갱신하고 별도 운영
  검증·복구·전원 정책을 새로 승인해야 한다.

### 후속

- 진입 문서와 N150 배포 런북에서 Odroid active path를 제거한다.
- Odroid doctor는 fail-closed 퇴역 안내만 출력한다.
- PR 검증은 N150 격리 배포와 N150 live UI gate로 완료한다.

## ADR-068: 날씨 소스를 `kor-travel-map`에서 `kor-travel-weather`로 이관한다

- **상태**: accepted
- **날짜**: 2026-09-17
- **결정자**: 사용자 + Claude
- **관련**: ADR-077
- **설계 문서**: [날씨 소스 이관(kor-travel-map → kor-travel-weather) — 설계 문서](architecture/weather-source-kor-travel-weather.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [integrations/kor-travel-weather.md](integrations/kor-travel-weather.md),
  [execplan/t-359-weather-source-cutover.md](execplan/t-359-weather-source-cutover.md).
- **컨텍스트**: PinVi는 날씨를 전량 kor-travel-map의 feature API에서 받아 왔지만 그렇게 정한 ADR은 없었다 —
  관행으로 굳었을 뿐이다. 형제 저장소 kor-travel-weather가 독립 날씨 서비스로 운영되며 PinVi를 1급 소비자로
  적어 두었다. kor-travel-map은 장소·축제·가격 도메인을 갖고, 날씨는 장소에 종속되지 않는 독립 시계열이다.
- **결정**:
  - PinVi 날씨의 소스는 kor-travel-weather다. kor-travel-map의 기존 날씨 소비 경로는 없애고, PinVi는 날씨 원천
    변환을 쓰지 않는다. 읽는 경로는 ADR-077이 바꿨다 — 그 플래그가 켜지면 관측·예보는 kor-travel-map weather
    상태 표면으로 읽고 특보만 kor-travel-weather에서 직접 읽으며, 꺼져 있으면 모두 kor-travel-weather에서 직접 읽는다.
  - 소스가 바뀌어도 PinVi 공개 날씨 계약의 경로·응답 셰입은 바꾸지 않는다. 소스 교체는 API 안에 가둔다.
  - 지난 여행 일자의 날씨는 kor-travel-weather의 보존으로 해결하고 PinVi는 날씨 스냅샷 테이블을 만들지 않는다.
- **대안과 트레이드오프**: 과거 날씨를 PinVi 스냅샷 테이블에 두는 안 대신 kor-travel-weather의 보존 연장을
  골랐다. 감수한 것은 셋이다 — 보존을 늘려도 이미 지워진 날씨는 돌아오지 않고 보존이 외부 설정에 종속된다(PinVi는
  보존 지평을 감시한다), 시점 조회의 동작 범위가 줄어든다, 기상청 격자 커버리지가 전국에 미치지 못한 채로 전환을
  마쳤다.
- **결과**: 전환은 2026-09-18에 끝났다. 기존 kor-travel-map 날씨 경로와 전환 플래그는 모두 지웠고 소급 보존·
  하위 호환은 두지 않았다.

## ADR-069: Dagster를 code-server(gRPC)로 분리한다 — webserver/daemon은 유저 코드를 만지지 않는다

- **상태**: accepted
- **날짜**: 2026-09-19
- **결정자**: 사용자 + Claude
- **설계 문서**: [Dagster code-server(gRPC) 분리 — 설계 문서](architecture/dagster-code-server-split.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [runbooks/etl.md](runbooks/etl.md) §2.0, [architecture/dagster-etl-bridge.md](architecture/dagster-etl-bridge.md).
- **컨텍스트**: PinVi Dagster의 webserver와 daemon은 유저 코드(job/asset/resource 정의)를 각자 프로세스
  안에서 직접 import했다. 그래서 유저 코드의 버그·무거운 import·리소스 누수가 UI 응답성이나 daemon의
  schedule/sensor tick·heartbeat를 끌고 내려갈 수 있다.
  - 형제 프로젝트 `kor-travel-weather`는 같은 형태에서 code-server 자식 프로세스가 "살아있지만 응답
    없음" 상태에 빠진 것을 감시하지 못해 8시간 동안 수집이 멈췄다. PinVi는 `dagster dev`를 프로덕션에
    쓰지 않아 그 사고와 같은 경로는 아니지만 구조적으로 같은 위험이 남는다.
  - Manager의 `platform-topology.md`도 "프로젝트마다 code-server를 분리한다"를 프로젝트 간 공유
    control-plane 전환의 1단계 선행 조건으로 지정해 두었다.
  - 사용자 지시는 weather의 검증된 3-프로세스 분리(code-server/webserver/daemon)를 참조 구현으로
    삼되 PinVi의 실제 배포 모델에 맞게 적용하는 것이다.
- **결정**:
  - 유저 코드를 실제로 import·실행하는 프로세스를 별도 code-server 컨테이너로 분리한다. webserver와
    daemon은 gRPC로 그 컨테이너에 접속할 뿐 유저 코드를 직접 import하지 않는다.
  - compose 배선은 Manager 저장소가 소유한다. 이 ADR은 PinVi가 공급하는 이미지 쪽 계약(code-server
    접속 지점, workspace 설정의 경로와 내용)만 고정하고, 이미지 하나가 command만 바꿔 세 역할을 맡는다.
- **대안과 트레이드오프**:
  - webserver/daemon이 유저 코드를 계속 직접 import하는 구성 — 유저 코드의 어떤 결함도
    UI/schedule/sensor의 가용성과 직접 묶인다. 분리하면 code-server가 죽어도 webserver/daemon은 계속
    뜬 채로 상태를 정확히 보고한다.
  - weather처럼 bridge network + 서비스명 DNS — PinVi만 Manager의 다른 모든 서비스와 다른 네트워크
    모델을 쓰게 되고, 기존 환경변수가 전부 loopback 가정 위에 있어 비용 대비 이득이 없다. 그래서
    컨테이너 간 접속은 host loopback으로 한다.
  - weather처럼 자체 basic-auth 게이트웨이 — PinVi의 Dagster UI는 이미 reverse proxy 뒤에
    있고 Manager가 그 경계를 소유한다. 같은 보호를 이중으로 두지 않는다.
- **결과**:
  - 좋아지는 것: code-server가 죽어도 webserver/daemon이 살아서 상태를 보고한다. Manager
    `platform-topology.md`가 공유 control-plane 전환의 전제로 둔 1단계를 PinVi에서 충족한다.
  - 감수하는 것: 공유 control-plane 자체는 이 ADR이 만들지 않는다 — 여러 프로젝트가 함께 움직여야
    하는 별도 결정이며 그 결정이 내려지면 새 ADR로 갈음한다.

## ADR-070: DB를 `kor-travel-shared-postgres`(:11000)로 옮긴다 — M05 role topology bootstrap의 endpoint allowlist 확장

- **상태**: accepted
- **날짜**: 2026-09-20
- **결정자**: 사용자 + Claude
- **관련**: kor-travel-docker-manager ADR-45, ADR-071
- **설계 문서**: [공용 PostgreSQL instance 이전과 M05 bootstrap endpoint allowlist — 설계 문서](architecture/shared-postgres-bootstrap-endpoint.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다.
- **컨텍스트**: PinVi DB를 전용 PostgreSQL instance에서 Manager의 공용 제어 평면 instance로 옮긴다.
  이 이전을 결정한 정본은 kor-travel-docker-manager ADR-45이고 compose·역할·database provisioning도
  Manager가 소유한다. 이 ADR은 그 이전에서 PinVi가 스스로 정한 것만 적는다.
- **결정**:
  - 이전할 때 옛 데이터는 옮기지 않고 공용 instance에 M05 role topology(4-role 분리, CONNECT 격리)를
    fresh 상태로 다시 세운다. 이 판단은 이관 시점에 한하며 그 뒤의 배포는 DB를 보존한다(ADR-071).
  - PinVi의 bootstrap은 그대로 두고 허용 접속 대상에 공용 instance만 더한다. 접속 대상을 정확히
    열거하는 fail-closed 방어선과 4-role 분리는 바꾸지 않는다.
- **대안과 트레이드오프**: 허용 대상 목록을 없애거나 느슨하게 만드는 안은 임의 endpoint로의 우회를
  막는 방어선을 잃으므로 택하지 않았다. 단일 role로 줄이는 안은 instance 이전의 범위를 넘는 별도의 보안
  결정이라 하지 않았다.
- **결과**: 같은 bootstrap이 공용 instance에서도 동작한다. 옛 전용 instance의 데이터는 따라오지 않으며
  그 폐기 시점은 이 ADR이 정하지 않는다. 실제 전환은 Manager 쪽 배포 단계에서 한다.

## ADR-071: Alembic 이력은 이제 forward-only로 쌓고 운영 DB를 재기준화하지 않는다 — 배포는 DB를 보존한다

- **상태**: accepted
- **날짜**: 2026-09-26
- **결정자**: 사용자("마이그레이션 전진", "PinVi에도 forward-only ADR을 남긴다") + Claude
- **관련**: `kor-travel-docker-manager` ADR-51, `kor-travel-map` ADR-102, 이 문서의 ADR-065(0100/0101
  재기준화)·ADR-070("데이터 보존 불필요")

### 컨텍스트

지금까지 Manager의 pinned-runtime 재구축은 새 pinset마다 PinVi DB를 template0으로 지우고 다시
만들었다. 그래서 PinVi DB는 배포마다 빈 DB에서 `0100 → 0101 → 0102`를 새로 올렸고, ADR-065의
재기준화나 ADR-070의 "데이터 보존 불필요"가 운영 비용 없이 가능했다.

2026-09-26 사용자가 배포 모델을 바꿨다(Manager ADR-51). 배포는 DB를 보존하고 멱등 one-shot으로
head까지 올린다. DB를 지우는 길은 명시적 `rebuild-pinned --restart --reason`뿐이다.

### 결정

1. **새 스키마 변경은 `0102` 위에 revision을 더해 쌓는다.** 이미 head에 있는 운영 DB에서
   `pinvi-admin-bootstrap`의 `alembic upgrade head`가 그대로 올릴 수 있어야 한다. 실데이터 위에서
   돈다는 전제로 쓴다(잠금 시간, backfill, NOT NULL 추가 순서).
2. **운영 DB를 재기준화하지 않는다.** ADR-065 같은 baseline 재접기는 **stamp bridge와 함께일
   때만** 한다 — head `H`에 있는 기존 DB가 새 root로 옮겨 갈 수 있어야 한다. 빈 DB만 올라오는
   재접기는 이제 운영 DB를 해석하지 못해 배포를 막는다.
3. **downgrade는 배포 경로에 없다.** Manager는 downgrade를 실행하지 않는다. 더 낮은 head의
   코드로 되돌리려면 roll-forward(고친 revision을 더함)나 `--restart`(데이터 손실)다.
4. **0101 fresh-install fence는 빈 DB 전용으로 남는다.** Manager는 `app.alembic_version`이 없을
   때만 fence를 세운다. 기존 DB에서는 0101이 다시 돌지 않는다.

### 잃는 것

- 배포가 더는 "빈 DB에서 0100 → head가 동작한다"를 증명하지 않는다. 그 경로는 `--restart`,
  M05 격리 하네스, CI에서만 돈다.
- `pinvi-admin-bootstrap`이 매 배포 bootstrap admin을 "복구"한다 — 의도적으로 비활성화한 admin을
  다시 켜고, `.env`와 비밀번호가 다르면 재설정하고 세션을 폐기한다. 전에는 DB가 늘 새것이라
  문제가 되지 않았다. 이 동작이 운영에서 문제가 되면 bootstrap을 "없을 때만 만든다"로 좁힌다.
- 손으로 고친 행·객체(drift)를 배포가 지워 주지 않는다.

### 결과

- ADR-070의 "데이터 보존 불필요"는 **이관 시점의 판단**으로 남고, 그 뒤의 배포에는 적용되지
  않는다.

## ADR-072: Common Dagster 정책과 운영 UI를 PinVi에 채택한다

- **상태**: accepted
- **날짜**: 2026-10-05
- **결정자**: 사용자 + Codex
- **설계 문서**: [Common Dagster 정책과 운영 UI 채택 — 설계 문서](architecture/common-dagster-policy-ops-ui.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [runbooks/common-dagster.md](runbooks/common-dagster.md), [execplan/t-370-common-dagster.md](execplan/t-370-common-dagster.md).
- **컨텍스트**: 원문에 맥락 기록이 없다. 원문이 적은 것은 kor-travel-common의 Dagster 정책과 운영 UI를 PinVi에도
  반영하라는 사용자 지시뿐이다.
- **결정**:
  - PinVi의 Dagster는 kor-travel-common의 Dagster 정책과 운영 UI를 채택한다. Common은 고정한 커밋으로, 운영 UI는
    고정한 산출물로 소비한다.
  - 채택해도 PinVi의 인증·권한 경계와 kor-travel-map HTTP 소유 경계는 그대로 둔다. 공유 daemon 설정이 PinVi 쪽에
    자동으로 적용된다고 가정하지 않는다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문은 감수한 것도 적지 않았다.
- **결과**: 원문에 결과 기록이 없다. Common의 정책·UI는 고정한 커밋·산출물을 바꿀 때만 PinVi에 들어온다.

## ADR-075: kor-travel-geo 공개 API key는 geo가 발급한 전용 key이며 VWorld key로 fallback하지 않는다 (ADR-048 대체)

- **상태**: accepted
- **날짜**: 2026-10-14
- **결정자**: 사용자(소유자) + Claude
- **관련**: ADR-048, ADR-043
- **설계 문서**: [kor-travel-geo 전용 공개 API key — 설계 문서](architecture/geo-public-api-key-dedicated.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [integrations/kor-travel-geo.md](integrations/kor-travel-geo.md).
- **컨텍스트**: ADR-048은 geo 호출에 서버의 VWorld key를 그대로 쓰기로 했다. 그런데 kor-travel-geo는 자기가
  발급한 활성 key가 하나라도 있으면 그 key만 받고, 운영 geo에는 이미 발급된 key가 있어 VWorld key가 거부됐다 —
  ADR-048이 적어 둔 재검토 조건이 채워졌다. VWorld key는 모바일·브라우저에 노출되므로 그 key를 geo에 등록하면
  geo가 사실상 공개된다.
- **결정**:
  - PinVi는 kor-travel-geo가 발급한 전용 key로 geo를 부르고 VWorld key로 fallback하지 않는다. key가 없으면 geo
    호출은 사용 불가로 강등된다.
  - geo key가 VWorld key와 같으면 기동 검증이 거부하고, geo key를 다른 서비스 간 credential과 같은 값으로 재사용하지
    못하게 막는다.
  - key의 발급·저장·폐기는 kor-travel-geo가 소유하고 PinVi는 key를 저장하지 않는다.
- **대안과 트레이드오프**: VWorld key 재사용(ADR-048)을 대체했다 — 운영 geo가 그 key를 받지 않고, 공개된 key를
  등록하면 geo가 공개되기 때문이다. 원문은 감수한 것을 따로 적지 않았다.
- **결과**: geo 쪽 설정을 PinVi의 VWorld key와 맞출 필요가 없어졌다.

## ADR-076: 지도 교통 정보(transport) 레이어는 kor-travel-map REST로만 읽고, 레이어별로 강등한다

- **상태**: accepted
- **날짜**: 2026-10-23
- **결정자**: 사용자(소유자) + Claude
- **관련**: kor-travel-map ADR-114, ADR-026, ADR-005
- **설계 문서**: [지도 교통 정보(transport) 레이어의 Map REST 경유 읽기·레이어별 강등 — 설계 문서](architecture/transport-layer-via-map.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [execplan/map-transport-integration.md](execplan/map-transport-integration.md) — 코드가 `ADR-076 D2`·`D7`처럼
  인용하는 D 번호는 이 execplan §3의 번호다.
- **컨텍스트**: 소유자가 PinVi는 transport·weather를 Map REST로만 읽는다고 정했다 — 그 경계의 정본은
  kor-travel-map ADR-114다. 이 ADR은 그중 transport(주유소·휴게소·고속도로 돌발·공항)를 PinVi 지도
  화면까지 붙이면서 PinVi가 스스로 정한 것을 적는다.
- **결정**:
  - PinVi는 교통 정보를 Map의 service 표면으로만 읽고 kor-travel-transport를 직접 부르지 않는다. **단 장소 상세 정보는 ADR-086이
    대체한다(2026-12-02) — PinVi 서버가 transport service export에서 직접 읽는다.** 이 ADR은 지도 레이어·마커에 남는다.
  - PinVi의 상태·지도 마커 표면은 서버 오류를 내지 않고 레이어마다 상태(정상·사용 불가·꺼짐)를
    돌려주어 레이어별로 강등한다.
  - transport 항목의 식별자는 POI·feature 상세가 쓰는 Map feature 식별자와 다른 이름공간이다 —
    POI 추가나 feature 상세 경로로 흘려보내지 않는다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 감수한 것은 서버 캐시를 두지 않는 것이다 — Map이
  Valkey에서 읽고, 캐시를 한 겹 더 두면 신선도 문구가 거짓이 된다.
- **결과**: 운영 활성화는 Manager가 pinvi-api에 Map service token과 기능 플래그를 넘기는 배선에 달려
  있다. weather의 Map 경유 전환은 이 ADR의 범위 밖이다.

## ADR-077: weather 관측·예보는 kor-travel-map weather 상태 표면으로 읽는다(플래그), 특보만 kor-travel-weather 직접

> 2026-12-21 ADR-087로 종료했다.

- **상태**: accepted
- **날짜**: 2026-10-24
- **결정자**: 사용자(소유자) + Claude
- **관련**: kor-travel-map ADR-114, ADR-068, ADR-076
- **설계 문서**: [weather 관측·예보의 Map weather 상태 표면 경유 읽기 — 설계 문서](architecture/weather-via-map-status-surface.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [integrations/kor-travel-weather.md](integrations/kor-travel-weather.md) §9.
- **컨텍스트**: 소유자가 PinVi는 transport·weather를 Map REST로만 읽는다고 정했다 — 그 경계의 정본은
  kor-travel-map ADR-114이고, 이 ADR은 그 weather 차례에서 PinVi가 스스로 정한 것을 적는다. 그때까지
  weather는 kor-travel-weather를 직접 읽었고(ADR-068), Map weather 표면에는 특보가 없다.
- **결정**:
  - 플래그가 켜지면 weather 카드·trip view·지도 marker의 관측·예보를 Map의 service weather 표면으로
    읽는다. 꺼져 있으면 kor-travel-weather를 직접 읽고 Map weather 표면은 부르지 않는다.
  - 특보는 Map에 없으므로 플래그를 켜도 kor-travel-weather에서 직접 읽는다.
  - weather가 원천인 장소 상세 정보는 ADR-086(2026-12-02)에 따라 플래그와 무관하게 kor-travel-weather에서 직접 읽는 쪽으로 옮긴다.
  - 관리자 화면의 날씨 값도 같은 플래그를 따른다(2026-11-05 보완 — 직접 경로 고정 예외를 없앴다).
  - 읽는 상대가 바뀌어도 PinVi의 공개 응답 셰입은 바꾸지 않는다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 감수한 것은 플래그를 켜도 kor-travel-weather 의존이
  특보로 남는 것이다 — 직접 호출을 없애는 것은 특보 경로가 Map에 생긴 뒤다.
- **결과**: 플래그 기본값은 꺼짐이라 지금 동작은 바뀌지 않는다. 운영에서 켜려면 Map weather 적재가
  활성화되고 Manager가 플래그를 배선해야 한다.

## ADR-078 — 30일 여행 휴지통과 보존 첨부의 쿼터·객체 정리

- **상태**: accepted
- **날짜**: 2026-11-05
- **결정자**: 사용자
- **관련**: ADR-083
- **설계 문서**: [30일 여행 휴지통과 보존 첨부의 쿼터·객체 정리 — 설계 문서](architecture/trip-trash-attachment-retention.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [execplan/issue-667-attachment-retention.md](execplan/issue-667-attachment-retention.md).
- **컨텍스트**: 사용자가 여행 휴지통 30일 뒤 영구 삭제와 파일 GC까지 확정했다. 파일까지 지우면 되돌릴
  수 없으므로, 삭제된 여행의 첨부를 언제까지 과금하고 물리 객체를 어떤 순서로 지우는지를 정해야 했다 —
  복사·합치기로 같은 객체를 여러 참조가 가리킬 수 있고, 정리하는 동안에도 새 참조와 업로드가 들어온다.
- **결정**:
  - 과금은 객체가 실제로 지워졌다고 확인될 때까지 유지한다. 첨부는 부모가 삭제된 뒤에도 업로더·여행
    총량에 포함하고, 업로드를 예약한 시점부터 용량을 잡으며, 삭제가 확인된 뒤에만 해제한다.
  - 객체를 쓰는 모든 경로(새 참조·복사·업로드)와 정리는 객체 단위로 직렬화하고, 물리 객체는 영구 삭제
    표식이 커밋된 뒤에만 지운다. 지운 키는 다시 쓰지 않으며, 살아 있는 다른 참조나 신고 보존이 붙은
    객체는 지우지 않는다.
  - 여행은 휴지통 기한 안에서만 복원할 수 있고 그 뒤의 영구 정리는 되돌릴 수 없다. 영구 정리를 누가
    언제 실행하는지는 ADR-083의 파기 실행 구조를 따른다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 감수한 것은 둘이다 — 예약·첨부 기록이 없는 과거 객체는
  추측해 지우지 않고, 관리자의 저장소 강제 삭제는 이 보장 밖의 특권 우회로 남는다.
- **결과**: 삭제된 부모의 첨부와 등록하지 않은 업로드 예약도 정리가 확인될 때까지 용량을 차지한다.

## ADR-079: 관리자 공통 Radix UI와 모바일 NativeWind5 RC·Tailwind4 통일

- **상태**: accepted
- **날짜**: 2026-11-11
- **결정자**: 사용자
- **설계 문서**: [관리자 공통 Radix UI와 모바일 스타일 통일 — 설계 문서](architecture/admin-common-radix-mobile-nativewind.md) —
  세부 스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 기록:
  [reports/common-unification-20261111.md](reports/common-unification-20261111.md),
  [reports/mobile-nativewind5-20261111.md](reports/mobile-nativewind5-20261111.md).
- **컨텍스트**: 원문에 맥락 기록이 없다. 원문은 결정 문장과 기록 두 건으로의 링크뿐이다.
- **결정**:
  - 관리자 화면의 표와 overlay는 공통 UI 패키지의 Radix 기반 컴포넌트를 쓰고, 공급받은 산출물이 고정한 것과
    같은지 CI에서 검사한다.
  - 모바일 스타일은 웹·공통 패키지와 같은 Tailwind 계열로 통일한다. 웹 preset이 디자인 토큰의 정본이고 모바일
    스타일은 그 토큰에서 만든다.
- **대안과 트레이드오프**: 대안 비교 기록 없음. 원문이 적은 감수한 것은 모바일 스타일 엔진이 정식판이 아닌 RC라
  실기기 검증에 한계가 있다는 것이고, 그 한계는 따로 기록한다.
- **결과**: 관리자 UI와 웹·모바일 스타일이 공통 패키지와 같은 기준으로 움직인다. 인증·세션 정책은 바뀌지 않는다.

## ADR-083: 개인정보 보존기한 파기 — 승인 후 예약 실행

- **상태**: accepted
- **날짜**: 2026-11-30
- **결정자**: 소유자
- **관련**: ADR-078
- **설계 문서**: [개인정보 보존기한 파기 — 설계 문서](architecture/pii-retention-destruction.md) — 세부
  스펙·구현 기록의 정본. 결정 N·§N 번호와 절 제목은 그 문서에 그대로 있다. 기존 설계 문서:
  [compliance/pipa.md](compliance/pipa.md) §9.2, [runbooks/retention-execution.md](runbooks/retention-execution.md).
- **컨텍스트**: 처리방침 초안은 코드와 운영이 약속을 못 지키는 곳을 드러냈다. 파기는 dry-run 점검만 하고
  실행은 관리자 수동이었다. 파기를 자동으로 돌리려면 누가 실행하고
  무엇이 지워지는지를 정해야 했다 — 파기는 되돌릴 수 없는 삭제다.
- **결정**:
  - 파기는 운영자가 승인한 뒤에만 API 안의 예약 worker가 실행한다. 승인이 없으면 지울 대상을 미리
    보여 주는 dry-run 영수증만 남기고, Dagster는 실행하지 않고 그 영수증을 감시만 한다.
  - 승인은 승인한 시점의 파기 동작에 묶인다. 지울 대상·조건·순서를 정하는 코드나 기간·schema가 바뀌거나
    범위가 급증하면 승인이 풀리고 다시 승인받을 때까지 지우지 않는다.
- **대안과 트레이드오프**:
  - 파기 실행을 Dagster에 두는 안 — 파기 SQL·객체 삭제의 정본이 API에 있고, 내부 경계·공유 비밀이 비면
    조용히 아무것도 지우지 않는다. 그래서 Dagster는 감시만 한다.
  - 승인 지문을 고정 해시 시험과 수동 버전으로 관리하는 안 — "해시만 갱신"으로 동작 변경이 새는 길이
    있다. 그래서 실행 중인 이미지가 파기 코드를 직접 읽어 승인과 대조한다.
- **결과**:
  - 좋아지는 것: 승인 없이는 아무것도 지워지지 않고, 승인 뒤에 파기 동작이 바뀌면 스스로 멈춘다.
  - 감수하는 것: 파기 동작을 바꾸는 배포는 다시 승인받아야 한다.
  - 되돌리려면: 실제로 파기한 실행이 생긴 DB에서는 이 변경의 migration을 downgrade할 수 없다 — 앞으로
    고치는 것만 된다.

## ADR-086: transport·weather가 원천인 장소 상세 정보는 PinVi 서버가 원천 service export에서 직접 읽는다

- **상태**: accepted
- **날짜**: 2026-12-02
- **결정자**: 소유자(정책) + Claude(문서)
- **관련**: ADR-076·ADR-077의 "Map을 통해서만 읽는다"를 장소 상세 정보에 한해 대체한다. kor-travel-map ADR-135(같은 결정의 Map 쪽),
  ADR-114(Map Valkey 상태 — 지도 레이어는 그대로), ADR-026(PinVi ↔ Map HTTP 경계).
- **컨텍스트**: PinVi는 transport·weather를 Map REST로만 읽기로 했다(ADR-076·077, Map ADR-114). 그 뒤 장소를 열었을 때 보여 줄 상세 —
  주유소 등급·지역 비교·가격 분포·30일 이력, 공항 운항·주차 현황과 통계, 지하철역 시간표 — 가 늘었는데, 이 값은 모두 원천 서비스
  (kor-travel-transport·kor-travel-weather)가 계산·저장하고 Map에는 없다. Map을 거치면 상세마다 Map에 중계 계약을 한 벌씩 더 만들고,
  원천 계약이 바뀔 때마다 세 저장소를 순서대로 바꿔야 한다.
- **결정**:
  - transport·weather가 원천인 **장소 상세 정보**(장소 하나를 열었을 때 보여 주는 원천의 값·계산 결과·시계열)는 PinVi **서버**가
    원천의 service export(토큰 인증)에서 직접 읽는다. 브라우저는 원천을 부르지 않는다.
  - 장소의 식별·검색·지도 조회와 지도 레이어·마커(현재값 요약)는 계속 Map에서 읽는다(ADR-076 레이어 강등 규칙 그대로).
  - **사용자가 열지 않아도 늘 보이는 기본 화면**의 값(지도 마커·가격 라벨, 장소 카드·팝업의 간단한 날씨, 날짜 옆 날씨, 주유소 시트의
    현재가·편의시설)은 원천과 겹치더라도 Map에서 읽는다(2026-12-02 소유자). 원천 직결은 열어서 보는 깊은 상세에만 쓴다.
  - 원천을 부르는 키는 Map 장소 상세가 내는 원천 조인 키(오피넷 ID·IATA·transport 역/항구 키 등)다.
  - 원천 주소·토큰은 Manager가 pinvi-api에 배선한다. 토큰이 없거나 원천이 실패하면 그 상세만 숨기거나 강등하고, 장소 카드는 그대로 보인다.
- **대안과 트레이드오프**:
  - Map 중계(종전 ADR-076·077) — 진입점은 하나지만 Map이 계산하지 않는 값의 통로가 되고 계약이 세 겹이 된다. 기각.
  - 브라우저가 원천의 공개 API를 직접 호출 — 배선이 없지만 공개 gateway의 브라우저용 동시 처리 상한을 원천 웹과 나눠 쓰고,
    CORS·CSP와 원천 응답 형태에 화면이 묶인다. 기각.
  - 감수하는 것: PinVi의 외부 의존이 Map·transport·weather 셋이 되고, 원천 장애가 그 상세에 바로 드러나며, 원천 토큰이 pinvi-api에 놓인다.
- **결과**: 상세를 더할 때 원천 export와 PinVi만 바꾼다. 첫 적용은 주유소 상세(transport `docs/service-fuel-station-detail.md`), 이어서
  공항(운항·주차 현황·통계)과 지하철역 시간표다. 이미 Map을 거치던 상세(주유소 상세·가격 이력)는 원천 직결로 옮긴 뒤 Map 경로를 끊는다.
  weather 상세의 직결 이행은 이 결정을 따르는 후속 작업이다. → 2026-12-02 구현: 열어서 보는 weather 상세(예보 팝업·장소 정보 패널
  "날씨·예보"·날짜 날씨 팝업과 "+N" 펼침·지난 날 시간대별·관리자 weather-values)는 kor-travel-weather service 표면(weather ADR-107)에서
  직접 읽고, 기본 화면(배지·날짜 칩·지도 마커·지도 팝업 한 줄)은 그대로다. 지난 날의 아침/점심/저녁은 상세다(소유자) — 지난 날을
  고르면 바로 읽고, 이것이 들어간 뒤 Map 경로의 `daily_summaries`는 걷어 낸다. token(`PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN`)이
  없으면 지금과 같다(trip view `weather_detail_available=false` — 상세 요청 0건). 세부는
  [integrations/kor-travel-weather.md](integrations/kor-travel-weather.md) §10.
  → 2026-12-05 Map `daily_summaries` 퇴역 1단계(weather `docs/design/weather-detail-state-cache.md` §9): trip view 기본 카드의 지난
  일자·오늘 끝난 구간 요약과 해석기도 Map에 `daily_summaries`를 묻지 않고 weather service 표면에서 직접 읽는다(요약 위치 = weather
  `/resolve`의 `daily_summaries` 선택). Map으로 되돌아가지 않는다 — token이 없거나 weather가 실패하면 그 날은 `unavailable`. 세부 §10.6.
  → 2026-12-02 분류(고속도로 휴게소 장소 상세, #849): 휴게소 상세 칸의 **현재 유가·편의시설·먹거리 요약은 "기본 화면 값"**이라
  Map transport 상태 표면에서 읽는다(원천 직결 아님 — 주유소의 가격 비교·30일 이력 같은 원천 계산·시계열이 아니다). 조인 키는 Map
  공개 상세 `transport_ref.kind="rest_area"`의 `state_feature_id`(Map #1604)이고, 그 키가 없는 Map에 한해 장소 이름 + 500 m로
  찾는 **임시 예외**(`/transport/rest-areas/by-place`, `PINVI_REST_AREA_NAME_MATCH_FALLBACK_ENABLED`)를 두었다 — 2026-12-03
  T-REST-AREA-REF ②로 걷었다(키 없는 카드는 칸 없음). 세부 [architecture/explore-map-category-chips.md](architecture/explore-map-category-chips.md) §9.

## ADR-087: Pinvi가 보유한 좌표로 Weather를 직접 조회한다

- 결정일 2026-12-21, 채택(#946). 소유자 요청으로 ADR-077과 ADR-086의 날씨 우회 경로를 종료한다. 교통 계약은 변경하지 않는다.
- 장소 선택 화면은 좌표를 함께 보내고 저장한 여행·공유·Telegram 일일 안내는 POI 생성 열을 쓴다. feature ID가 없어도 조회한다. 독립적인 장소 검색과 Telegram 지역 특보는 유지한다.
- 서버만 Weather 서비스 인증을 사용한다. 동시 조회를 합치고 해석 실패와 자료 없음을 구분한다. 영속 위치 캐시는 날씨 근거로 읽지 않는다. 기존 행은 명시적 새로고침 간격 확인에만 쓴다.
- Weather #416을 먼저 제공해야 한다. 구버전 화면에서 좌표 없이 호출한 카드는 비어 있으므로 화면도 갱신한다. 스키마 변경은 없다. 이전 조합으로 되돌릴 때는 해당 Map 날씨 표면과 설정까지 함께 복원해야 한다.

## ADR-088: 숲·산 장소는 kor-travel-forest에서 직접 읽는다

- 결정일 2026-12-23, 채택. 소유자가 숲·산 자료를 Map에서 forest로 옮기기로 했다(2026-12-22). ADR-086의 "장소의 식별·검색·지도 조회는 Map"을
  숲·산 장소(휴양림, 수목원, 산림복지 시설, 국립공원 시설·탐방로·경계, 등산로, 둘레길)에 한해 바꾼다. 다른 장소는 그대로 Map이다.
- PinVi 서버가 forest의 서비스 조회를 토큰으로 부른다. 브라우저와 앱은 부르지 않는다. 화면이 받는 PinVi 응답 모양은 그대로다.
- **장소 번호는 바뀌지 않는다.** forest가 Map 번호를 이어받았다. 저장된 여행을 고치지 않고, 같은 번호를 두 곳에 물어 forest 값을 앞세운다.
- 추천 명단과 관광사진도 forest가 준다. 위키백과 소개는 Map이 그 장소를 갖고 있는 동안만 함께 보인다.
- **같은 곳은 숲·산 장소를 대표로 하나만 보인다**(소유자 결정, 2026-12-23). 관광공사, 고캠핑 등 Map에 남는 자료의 사진·소개·이용시간은 숲·산 장소의 상세에 출처와
  함께 이어 붙인다. 짝은 forest가 확인한 표로만 정하고 두 번호는 모두 살아 있다.
- **forest가 답하지 않아도 다른 장소는 정상이어야 한다.** 동시 호출 자리와 차단 장치를 따로 두고 다시 시도하지 않는다. 숲·산 장소인지 물어보지 못한
  번호를 Map이 없다고 하면 "없는 장소"가 아니라 "확인하지 못한 장소"로 보인다.
- 버린 방법: Map이 forest에서 받아 PinVi에 넘긴다(Map이 갖지 않는 값의 통로가 되고 계약이 세 겹이 된다). forest가 새 번호를 만들고 PinVi가 저장된
  번호를 한꺼번에 바꾼다(되돌리기 어렵고 얻는 것이 없다).
- 감수하는 것: 바깥 의존이 하나 늘고, 여행을 처음 열 때 forest를 한 번 더 부른다(답은 기억한다). 넓게 줄인 지도의 묶음 수는 계속 Map이 센다.
- 여객선 항구도 같은 방식으로 transport에서 읽는다(2026-12-23). Map에 있던 항구는 Map 번호를 물려받는다. 세부는 [integrations/kor-travel-transport.md](integrations/kor-travel-transport.md) 6절에 있다.
- 주소나 토큰이 비면 꺼지고 Map만 쓴다. 세부는 [integrations/kor-travel-forest.md](integrations/kor-travel-forest.md)에 있다.

## ADR-089: 관리자 로그인을 일반 사용자 로그인과 나눈다

- **상태**: proposed
- **날짜**: 2026-12-23
- **결정자**: 소유자(분리와 두 단계) + Claude(방법)
- **관련**: kor-travel-common ADR-028(관리자 계정 저장소). 설계 문서는 [admin-login.md](architecture/admin-login.md).
- **컨텍스트**: PinVi의 관리자는 일반 사용자 계정에 역할을 더한 것이다. 소유자는 관리자 계정, 비밀번호, 쿠키, 세션을 일반 사용자와 완전히 나누고,
  다른 여섯 앱과 같은 공용 로그인을 쓰기로 했다. 다음 단계에서는 관리 화면을 별도 주소로 옮긴다. 관리자 작업 기록은 사용자 ID를 가리키고
  해시로 이어져 있어 고칠 수 없다.
- **결정**:
  - 관리자 계정은 `app.users`와 별개다. 일반 사용자 세션으로 관리 API를, 관리자 세션으로 사용자 API를 열 수 없다.
  - 관리 화면의 웹 서버가 공용 로그인으로 세션을 확인하고 관리 API를 대신 부른다. API는 웹 서버의 내부 비밀과 관리자 계정의 권한을 확인한다.
  - 관리자 작업 기록은 새 관리자 표를 가리킨다. 이전 관리자는 같은 ID로 로그인할 수 없는 줄을 남겨 기존 기록을 바꾸지 않는다.
  - `admin`, `operator`, `cpo`의 뜻은 유지한다.
- **대안과 트레이드오프**:
  - 일반 계정에 관리자 전용 비밀번호만 더하기: 바꾸는 곳은 적지만 두 세션의 경계가 역할 값 하나에 달리고, 관리 화면을 따로 떼기 어렵다. 기각.
  - API가 관리자 쿠키를 직접 검증하기: 호출이 한 번 줄지만 공용 세션 검증을 Python으로 한 벌 더 유지하고 쿠키 범위를 API까지 넓혀야 한다. 기각.
  - 작업 기록에 새 관리자 열을 더하기: 외래 키는 그대로지만 작업자를 찾는 곳마다 두 열을 보고 해시 계산도 둘로 갈린다. 기각.
  - 감수하는 것: 관리자가 서비스를 쓰려면 따로 로그인한다. 관리 화면의 호출이 웹 서버를 한 번 더 거친다.
- **결과**: 관리 화면과 관리 API를 공개 서비스와 따로 배포할 수 있다. 전환은 새 계정으로 로그인되는 것을 확인한 뒤 일반 계정의 관리자 권한을 빼는
  순서로 하고, 그 전까지는 이전 이미지로 되돌릴 수 있다.

## ADR-090: 여행 공유와 동행 초대를 구분한다

- **상태** accepted
- **날짜** 2026-12-27
- **결정자** 사용자와 Codex
- **관련** ADR-083
- **설계 문서** [여행 API](api/trips.md)
- **컨텍스트** 기존 공유 주소를 받은 사람은 여행을 열 수 있지만 여행 목록에 동행으로 남지 않는다. 전달된 주소를 여는 것만으로 영구 권한을 얻거나 소유권 승계자가 되어서는 안 된다.
- **결정** 소유자가 발급하는 동행 초대를 별도로 둔다. 로그인한 사람이 직접 수락하고, 단체 초대에는 소유자의 승인이 한 번 더 필요하다. 링크로 참여한 동행은 기존 동행과 같은 역할 체계를 사용하되 소유자 탈퇴 시 자동 승계 대상에서 제외한다.
- **대안과 트레이드오프** 공유 주소를 그대로 가입에 쓰면 이전에 전달한 주소까지 권한이 바뀐다. 초대 발급을 따로 두면 한 단계를 더 거치지만 열람과 참여의 차이를 명확히 설명할 수 있다.
- **결과** 모집을 끝내도 기존 동행은 남는다. 기존 참가자의 접근은 동행 관리에서 해제한다. 소유자가 직접 여행을 넘기는 절차는 유지한다.

## 번호 색인(이관)

ADR 기준(중요한 설계 결정)에 들지 않아 2026-12-01에 설계·정책 문서로 옮긴 번호다. 번호는 다시 쓰지 않는다. 옮긴 결정의 효력은 그대로다(위 규약 "옮긴 결정의 효력"). 본문의 `결정 N`·`§N` 번호와 절 제목도 옮긴 문서에 그대로 있다.

| ADR | 원 제목 | 옮긴 문서 | 원래 상태·날짜 |
|---|---|---|---|
| ADR-004 | WSL ext4 미러 단일 모델 (ext4 직접 작업본 vs export 모델 폐기) | [adr-004-wsl-ext4-mirror-model.md](archive/adr-004-wsl-ext4-mirror-model.md) | superseded by ADR-024·ADR-051, 2026-05-25 |
| ADR-007 | PR-only workflow + main branch protection | [pr-only-workflow.md](runbooks/pr-only-workflow.md) | accepted, 2026-05-25 |
| ADR-009 | 한국어 문서 정책 + 코드 식별자 영문 유지 | [documentation-language-policy.md](runbooks/documentation-language-policy.md) | accepted, 2026-05-25 |
| ADR-010 | SPEC V8 6편 채택 + 책임 분담 정정 반영 | [spec-v8-adoption.md](architecture/spec-v8-adoption.md) | accepted, 2026-05-25 |
| ADR-012 | 사용자 위치 정보 획득 — Geolocation + expo-location + 공용 hook | [user-location-acquisition.md](architecture/user-location-acquisition.md) | accepted, 2026-05-25 |
| ADR-013 | Notice plan (추천 여행) 도메인 v1에서 v2로 이전 + "notice" 명명 분리 | [notice-plan-domain-migration.md](architecture/notice-plan-domain-migration.md) | accepted, 2026-05-25 |
| ADR-014 | v1 자산 전수 조사 + 누락 항목 일괄 반영 + 문서 일관성 정리 | [v1-asset-inventory.md](architecture/v1-asset-inventory.md) | accepted, 2026-05-25 |
| ADR-016 | AI 에이전트 도구 다중 지원 — `AGENTS.md` ↔ `CLAUDE.md` 동기 정책 | [agent-entry-docs-sync.md](runbooks/agent-entry-docs-sync.md) | accepted, 2026-05-26 |
| ADR-017 | CodeGraph 인덱스 + agent별 고정 worktree 운영 | [codegraph-agent-worktrees-policy.md](runbooks/codegraph-agent-worktrees-policy.md) | accepted — 2026-05-31 Windows `git.exe` amendment는 ADR-051이 supersede, 2026-05-26 |
| ADR-021 | GitHub Actions CI/CD 재활성화 | [github-actions-ci.md](runbooks/github-actions-ci.md) | accepted, 2026-05-27 |
| ADR-022 | Backup / Restore 핫스왑 정책 | [adr-022-backup-restore-hot-swap-policy.md](archive/adr-022-backup-restore-hot-swap-policy.md) | superseded by ADR-067, 2026-05-27 |
| ADR-024 | NTFS worktree = git source of truth + WSL ext4 일회용 테스트 미러 | [adr-024-ntfs-worktree-git-source-of-truth.md](archive/adr-024-ntfs-worktree-git-source-of-truth.md) | superseded by ADR-051, 2026-06-01 |
| ADR-029 | `notice_plans` 명칭 충돌 해소 — 큐레이션은 `curated_trip_plans` | [curated-trip-plans-naming.md](architecture/curated-trip-plans-naming.md) | accepted, 2026-06-06 |
| ADR-031 | POI delete 정책(soft) + `trip_day_pois.feature_id` nullable | [poi-soft-delete-nullable-feature-id.md](architecture/poi-soft-delete-nullable-feature-id.md) | accepted, 2026-06-06 |
| ADR-036 | Curated trip plan은 자체 큐레이션과 kor_travel_map curated_features import를 모두 지원한다 | [curated-trip-plan-sources.md](architecture/curated-trip-plan-sources.md) | accepted, 2026-06-12 |
| ADR-037 | 로컬 고정 포트는 5432/12101/12105/12301/12501/12505로 재배정한다 | [adr-037-local-fixed-ports.md](archive/adr-037-local-fixed-ports.md) | superseded by ADR-042, 2026-06-12 |
| ADR-040 | Docker 빌드/실행은 kor-travel-docker-manager를 1차 경로로 쓰고 docker-app.sh로 폴백한다 | [docker-manager-primary-build-path.md](runbooks/docker-manager-primary-build-path.md) | accepted, 2026-06-13 |
| ADR-041 | Expo `apps/mobile` 구조 스캐폴드를 추가하고 활성화는 Sprint M-1로 분리한다 | [expo-mobile-scaffold-activation.md](architecture/expo-mobile-scaffold-activation.md) | accepted, 2026-06-13 |
| ADR-042 | 로컬 포트 정책은 `kor-travel-docker-manager` target 대역을 따른다 | [local-port-policy.md](runbooks/local-port-policy.md) | accepted, 2026-06-13 |
| ADR-045 | 모바일 VWorld 키 런타임 정책 — 현 단계는 인증 게이트 + 감사 로깅의 "문서화된 운영 제한", opaque token/tile proxy는 공개 배포 전 게이트 | [mobile-vworld-key-runtime-policy.md](architecture/mobile-vworld-key-runtime-policy.md) | accepted, 2026-06-17 |
| ADR-047 | 운영 도메인은 gitignore된 `.env`로만 주입(공개 repo 비노출) + Dagster webserver는 12802 | [ops-domain-env-injection.md](runbooks/ops-domain-env-injection.md) | accepted, 2026-06-20 |
| ADR-049 | 외부 계약 동기화(2026-06-25) — kor-travel-map 큐레이션 import는 admin detail-snapshot, kor-travel-geo `/v2/regions/within-radius`는 `radius_km`+`levels[]` 그룹 응답 | [external-contract-sync-2026-06-25.md](architecture/external-contract-sync-2026-06-25.md) | accepted, 2026-06-25 |
| ADR-050 | Pinvi app-owned Dagster job 표준 | [app-owned-dagster-job-standard.md](architecture/app-owned-dagster-job-standard.md) | accepted, 2026-06-28 |
| ADR-051 | 개발·git·CodeGraph는 Linux 기준, Playwright는 N150 전용 실행 | [linux-only-dev-environment.md](runbooks/linux-only-dev-environment.md) | accepted, 2026-06-28 |
| ADR-052 | Pinvi category mapping은 taxonomy가 아니라 Admin presentation override만 저장 | [category-mapping-presentation-override.md](architecture/category-mapping-presentation-override.md) | accepted, 2026-06-29 |
| ADR-053 | Trip day 경로 최적화는 순수 Python nearest-neighbor + 2-opt(haversine)로 한다 — OR-Tools/실도로 거리 보류 | [trip-day-route-optimization.md](architecture/trip-day-route-optimization.md) | accepted, 2026-06-29 |
| ADR-055 | Trip-day 표시 모델 — 파생 effective_date + 일자 팔레트 색 + 서버 계산 display_marker_color + 일자 rise/set | [trip-day-display-model.md](architecture/trip-day-display-model.md) | accepted, 2026-07-15 |
| ADR-057 | 여행 POI의 원천 feature 상태는 5상태 batch로 읽고 revision-aware stale cache로 재검증한다 | [trip-poi-feature-resolution-states.md](architecture/trip-poi-feature-resolution-states.md) | accepted, 2026-07-30 |
| ADR-059 | cache target command와 consumer 권한을 generation 7에서 clean-cut 분리한다 | [cache-target-command-consumer-scope-split.md](architecture/cache-target-command-consumer-scope-split.md) | accepted, 2026-08-02 |
| ADR-060 | production causal receipt는 frozen local evidence와 bracketing remote attestation을 결합한다 | [cache-target-production-causal-receipt.md](architecture/cache-target-production-causal-receipt.md) | accepted, 2026-08-02 |
| ADR-061 | Map service provenance는 capability별 metadata가 아닌 단일 vendor artifact로 고정한다 | [map-service-provenance-artifact.md](architecture/map-service-provenance-artifact.md) | accepted, 2026-08-06 |
| ADR-064 | 좌표 범위는 사각형 둘(입력 유효 / 서비스 범위)로 두고 행정구역 폴리곤은 도입하지 않는다 | [coordinate-range-rectangles.md](architecture/coordinate-range-rectangles.md) | accepted, 2026-08-24 |
| ADR-065 | Pinvi Alembic 이력은 0100 기준선과 0101 현재 main·M05 통합 revision으로 재기준화한다 | [alembic-rebaseline-0100-0101.md](architecture/alembic-rebaseline-0100-0101.md) | accepted — 운영 DB 재기준화는 ADR-071이 제약, 2026-08-24 |
| ADR-066 | Next.js 16 프로덕션 빌드는 Turbopack이 아니라 webpack을 쓴다 (지도 청크 런타임 크래시) | [nextjs-production-build-webpack.md](architecture/nextjs-production-build-webpack.md) | accepted, 2026-08-26 |
| ADR-073 | `kor-travel-weather` 보존 요구를 15일에서 7일로 낮춘다 (ADR-068 결정 8·G-3 개정) | [weather-retention-requirement.md](architecture/weather-retention-requirement.md) | accepted, 2026-10-13 |
| ADR-074 | `kor-travel-weather` 호출은 ETL과 API 두 경로이며 base URL은 Manager compose가 두 블록에 주입한다 — odroid 전환 대응 | [weather-base-url-injection.md](architecture/weather-base-url-injection.md) | proposed — 부분 구현(2026-10-15), 2026-10-13 |
| ADR-080 | 장소 출처 이미지 — 공공누리 제0유형 표시, 제2·4유형은 비상업 동안 표시(설정), 모든 유형 크롭 금지 | [place-source-image-license-display.md](compliance/place-source-image-license-display.md) | accepted, 2026-11-29 |
| ADR-081 | 공공누리 유형 미확인 국가유산 이미지는 내부 테스트 단계에서만, 별도 목록·출처·변경 없이 보인다 | [unverified-heritage-images.md](compliance/unverified-heritage-images.md) | accepted — 내부 테스트 단계 한정, 2026-11-29 |
| ADR-082 | 장소 상세의 위키백과 소개 — 원천 소개를 덮지 않는 보조 칸, 보여 준 판 출처·발췌 표시, fail-closed, kill switch | [place-wikipedia-introduction.md](architecture/place-wikipedia-introduction.md) | proposed, 2026-11-29 |
| ADR-084 | 데이터 출처·라이선스 고지 페이지와 이용약관 제3자 콘텐츠 조항 | [data-sources-license-notice.md](compliance/data-sources-license-notice.md) | accepted, 2026-11-30 |
| ADR-085 | Map 2차 원천의 장소 안내 표시 — 관광사진(이미지마다 공공누리 출처표시)·고캠핑(휴장 배지)·해양수산부 해수욕장(안내 칸) | [map-secondary-sources-display.md](architecture/map-secondary-sources-display.md) | proposed, 2026-12-01 |

### ADR-020 보충 결정 (#900, 2026-12-27)

일정에 저장한 공개 장소의 검증 가능한 방문 정보 보강에 한해 PinVi API가 Common 검색을 직접 호출한다. AI 대화와 여행 편집은 기존 분리 결정을 유지한다. 서버는 Map에서 확인한 상호·주소·분류와 조사 필드만 전송한다. 여행자·여행·위치 이력은 보내지 않는다. 국내 운영 DB에 구조화한 검토본·공개본과 근거를 저장하고 외부 처리 지역은 공급자 계약을 따른다. 국내 처리가 필수인 자료나 재저장 권리가 없는 자료는 전송·보관 대상에서 제외한다.

활성화 전까지 PINVI_PLACE_AI_ENABLED는 false다. 키는 API에만 전달하고 KST 기준 월 300회 이내로 제한한다. 원격 호출 직전 예약을 커밋하고 결과가 불확실하면 운영자가 확인할 때까지 다시 과금하지 않는다. 과거 여행을 일괄 조사하지 않는다.

### ADR-020 보충 결정 (2026-12-29)

월간 검색 한도를 한국 시각 기준 2,000회로 변경한다. 웹과 앱은 원천과 보강본을 이용 안내에 함께 표시한다. 기존에 표시한 항목을 우선하며 날짜별 예외는 유지한다. 사용자는 반짝임 아이콘으로 신뢰도, 확인일과 근거를 확인하고 오류를 신고한다. 분류는 기존 공식 출처·지점 일치 및 신뢰도 3점 이상을 충족한 확정값만 적용한다. 관리자 고정값이 우선한다.

Pinvi API는 Map에 연결된 공개 장소의 확정 분류와 공개 가능한 사실을 같은 판으로 전송한다. 개인 장소와 직접 등록한 핀, 메모, 사진, 관리자 판단 및 분류 후보는 보내지 않는다. 전용 자격은 조사 요청 권한과 분리한다. Map 원천 자료는 보존한다. 게시 후 전달하지 못한 판은 다시 시도하며 숨김도 새 판으로 전송한다. 413·422로 거절된 판은 수정한 뒤 새 판으로 전송한다.
