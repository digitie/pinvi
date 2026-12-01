# kor-travel-map OpenAPI HTTP 계약 전환 — 설계 문서

> 이 문서는 **ADR-026**의 세부 설계다. 결정과 상태는 [ADR-026](../decisions.md#adr-026-pinvi--kor-travel-map은-최신-openapi-http-계약으로-전환)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-026과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-026 결정 N`·`ADR-026 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: Pinvi ↔ `kor-travel-map`은 최신 OpenAPI HTTP 계약으로 전환

- **상태**: accepted
- **날짜**: 2026-06-04
- **결정자**: 사용자 + Codex
- **컨텍스트**: ADR-002는 `kor-travel-map`을 같은 venv에서 함수 직접 호출하는
  모델로 Pinvi 통합을 정의했다. 그러나 2026-06-04에 최신 `kor-travel-map`
  `main`을 새로 받아 확인한 결과, 그 저장소의 현재 권위 계약은
  `packages/kor-travel-map-admin/openapi.user.json`(Pinvi/user-facing subset)과
  `packages/kor-travel-map-admin/openapi.json`(Admin/ops/debug 포함 전체 OpenAPI)이다.
  `docs/pinvi-rest-api.md`와 `docs/openapi-admin-contract.md`도 Pinvi가
  kor-travel-map을 import/DB 직접 접근하지 않고 OpenAPI HTTP로 호출해야 한다고
  명시한다.
- **결정**:
  - Pinvi는 `kor-travel-map`을 **독립 프로그램의 OpenAPI HTTP API**로
    호출한다. 로컬 고정 포트는 API/Admin API `12301`.
    이 포트 값은 ADR-042에서 docker-manager 대역 정책에 따라 `12701`로 supersede됐다.
  - Pinvi 사용자/서비스 경로에서 `from kor_travel_map.map import ...`,
    `AsyncKorTravelMapClient`, `feature`/`provider_sync` 직접 SQL/ORM 접근을 쓰지
    않는다. HTTP client는 transport wrapper만 허용한다.
  - Pinvi/user-facing 권위 계약은 kor-travel-map 최신 `openapi.user.json`이다.
    현재 주요 경로는 `GET /features/in-bounds`, `GET /features/search`,
    `GET /features/nearby/by-target`, `GET /features/{feature_id}`,
    `POST /pinvi/features/batch`, `POST /admin/feature-update-requests`,
    `GET /admin/feature-update-requests/{request_id}`다.
  - Admin/ops/debug 경로는 최신 `openapi.json`을 따른다. 일반 사용자 API에서는
    admin/offline/dedup/ops/debug 경로를 노출하지 않는다.
  - `feature` / `provider_sync` schema 소유권은 ADR-003 그대로 유지한다. Pinvi는
    `feature_id`와 snapshot만 `app` schema에 저장하고 최신 feature 정보는
    kor-travel-map API로 조회한다.
  - Geocoding/주소/행정구역은 ADR-025 그대로 `kor-travel-geo` v2 REST 직접 호출이다.
- **근거**:
  - 최신 kor-travel-map `main`의 구현 산출물이 OpenAPI를 권위 계약으로 제공한다.
  - 독립 HTTP 경계는 kor-travel-map 자체 Admin/Dagster/ops 운영과 Pinvi 사용자 앱의
    배포·장애·버전 관리를 분리한다.
  - Pinvi가 `feature` schema 내부 모델이나 provider 변환 로직을 다시 알 필요가
    없다.
- **결과 (긍정)**: Pinvi와 kor-travel-map의 런타임 결합이 낮아지고, OpenAPI drift
  검증으로 계약 변경을 잡을 수 있다. 최신 kor-travel-map Admin/ops 표면과 일관된다.
- **결과 (부정)**: 함수 직접 호출 대비 HTTP hop과 장애 경계가 생긴다. Pinvi
  read 경로는 kor-travel-map API reachable 상태를 확인해야 하며, POI snapshot fallback
  정책이 필요하다.
- **후속**:
  - `docs/kor-travel-map-integration.md`를 OpenAPI HTTP 기준으로 전면 갱신.
  - `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `README.md`, API/ETL 문서의 함수 호출
    표현을 OpenAPI HTTP 표현으로 정정.
  - feature read 구현 시 `httpx.MockTransport` 계약 테스트와 kor-travel-map
    `openapi.user.json` drift 확인을 추가.
- **참조**: ADR-002(superseded), ADR-003(schema 책임), ADR-025(kor-travel-geo v2 REST),
  `kor-travel-map` 최신 `packages/kor-travel-map-admin/openapi.user.json`,
  `docs/pinvi-rest-api.md`, `docs/openapi-admin-contract.md`.
- **2026-06-06 정정(ADR-027)**: 위 "근거/참조"가 가정한 kor-travel-map 산출물
  (`kor-travel-map-admin` 패키지, `openapi.user.json`, 포트 12301, `/pinvi/features/batch`)
  은 2026-06-06 `kor-travel-map` `main`(`HEAD=b775c74`) 실측 결과 **존재하지
  않는다.** kor-travel-map의 실제 HTTP 표면은 인증 없는 debug-UI(`kor-travel-map-debug-ui`,
  포트 8087, `GET /features` bbox·`GET /features/{id}`)뿐이다. ADR-026의 HTTP 방향은
  ADR-027에서 유지하되, 그 계약은 kor-travel-map이 **신규로 구축해야 할 목표**임을
  명확히 한다.
