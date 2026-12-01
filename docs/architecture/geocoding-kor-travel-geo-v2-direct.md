# 사용자 대면 geocoding의 kor-travel-geo v2 REST 직접 호출 — 설계 문서

> 이 문서는 **ADR-025**의 세부 설계다. 결정과 상태는 [ADR-025](../decisions.md#adr-025-사용자-대면-geocoding은-kor-travel-geo-v2-rest-api-직접-호출)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-025과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-025 결정 N`·`ADR-025 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 사용자 대면 geocoding은 `kor-travel-geo` v2 REST API 직접 호출

- **상태**: accepted
- **날짜**: 2026-06-02
- **결정자**: 사용자 + Claude
- **컨텍스트**: Pinvi는 두 종류의 외부 도메인 데이터를 쓴다.
  1. **Feature 데이터**(place/event/notice/price/weather/route/area) — 당시 기준은
     `kor-travel-map` 함수 직접 호출(ADR-002)이었으나, 이후 ADR-026으로
     OpenAPI HTTP 계약으로 전환.
  2. **Geocoding/주소**(주소→좌표 geocode, 좌표→주소 reverse, 주소/장소 search,
     행정구역 region 조회) — 사용자가 "geocoding 관련 기능은 kor-travel-geo v2 API에
     직접 접근"하라고 지시.
     그런데 기존 문서(`docs/api/regions.md`, `docs/kor-travel-map-integration.md`)는
     region/주소 조회를 **kor-travel-map 함수 호출 경유**로 서술해, 지시와 어긋났다.
     한편 `kor-travel-geo`는 이미 v2 REST API(`POST /v2/geocode|reverse|search`,
     candidate 목록 표면)를 제공하고, kor-travel-map도 자기 ETL 적재 시 이 v2 REST를
     HTTP로 호출한다(kor-travel-map `address-geocoding.md`, ADR-006). 즉 v2 REST가
     geocoding의 공식 표면이다.
- **결정**:
  - **Pinvi 사용자 대면 geocoding은 `kor-travel-geo` v2 REST API를 직접 HTTP 호출**
    한다. `apps/api`가 `httpx.AsyncClient`로 `POST /v2/geocode|reverse|search`를
    부른다. kor-travel-map을 경유하지 않는다.
    - 신설 endpoint(예): `GET /geo/search`, `GET /geo/reverse`, `GET /geo/geocode`
      — Pinvi가 v2 candidate를 자기 응답 셰입(`{data, meta}`)으로 래핑.
  - **Feature 데이터는 kor-travel-map 계약** — 본 결정은 geocoding 경계만 다루며,
    feature 데이터 경계는 이후 ADR-026의 OpenAPI HTTP 계약을 따른다.
  - **경계**: Pinvi는 kor-travel-geo의 **v2 REST 표면만** 의존한다. python 패키지
    (`kor_travel_geo`) in-process import나 DB 직접 접근을 사용자 대면 경로에서 쓰지
    않는다(kor-travel-map이 ETL 내부에서 쓰는 것과 별개). v1 vworld-호환 표면(`/v1/
address/*`)도 신규 사용하지 않는다 — candidate 중심 v2만.
  - **region 조회**(시도/시군구/법정동)도 v2로 수렴: 좌표→행정구역은 `POST
/v2/reverse`(`include_region=true`)의 `candidates[].region`, 행정구역 검색은
    `POST /v2/search`(`type="district"`)로 처리한다. 기존 `regions.md`의 kor-travel-map
    경유 서술은 본 ADR로 정정한다.
  - **VWorld/juso/epost 등 외부 API 직접 호출 금지** — 모두 kor-travel-geo REST 내부
    책임(`fallback="api"`). Pinvi는 v2 응답만 신뢰.
- **근거**:
  - 사용자 지시 + kor-travel-geo가 이미 v2 REST를 공식 표면으로 제공.
  - geocoding은 feature 적재와 lifecycle/배포가 다르다(별 서비스로 기동 가능,
    HTTP 경계가 자연스럽다). 함수 호출로 묶으면 kor-travel-map에 불필요한 결합.
  - kor-travel-map과 동일한 v2 표면을 공유 → 좌표·코드 해석 일관(같은 `(lon,lat)`,
    같은 region 코드 체계).
- **결과 (긍정)**: geocoding 의존이 명확한 HTTP 경계 1개로 단순화. kor-travel-map
  버전과 독립적으로 geocoding 진화. 캐싱/rate-limit을 Pinvi가 자기 경계에서 관리.
- **결과 (부정)**: in-process 함수 호출 대비 HTTP hop(직렬화·네트워크). 단 같은
  호스트(docker network)면 무시 가능. kor-travel-geo REST 서비스가 reachable해야 함
  (healthz 의존).
- **후속**:
  - `docs/integrations/kor-travel-geo.md` 신규 — v2 endpoint 계약 + httpx client 주입 +
    환경변수 + 캐싱 + 에러 매핑 + 위치 감사 + 사용처 + AI agent 체크리스트 (본 PR).
  - `docs/api/regions.md` 정정 — kor-travel-map 경유 → kor-travel-geo v2 직접.
  - `docs/architecture/user-location.md` — 역지오코딩 region label 경로를 v2 reverse로.
  - `docs/kor-travel-map-integration.md` — geocoding은 본 경계 밖임을 명시.
  - 열린 결정은 `docs/architecture/geocoding-open-decisions.md`에 별도 정리(본 PR).
- **참조**: ADR-002(superseded), ADR-026(kor-travel-map OpenAPI HTTP), ADR-003(schema
  책임), `kor-travel-map` `docs/address-geocoding.md`·ADR-006,
  `kor-travel-geo` `docs/api-reference/v2/*`.
