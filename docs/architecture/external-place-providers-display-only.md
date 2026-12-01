# 외부 장소 provider(Kakao Local·Naver Local)의 서버측 표시 전용 도입 — 설계 문서

> 이 문서는 **ADR-054**의 세부 설계다. 결정과 상태는 [ADR-054](../decisions.md#adr-054-외부-장소-providerkakao-local--naver-local는-서버측-display-only-검색place-link으로-도입한다--adr-015의-local-검색-kor-travel-map-경유-부분을-supersede)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-054과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-054 결정 N`·`ADR-054 §N` 인용은 이 문서의 같은 번호를 가리킨다. 예외: 코드·문서의 `ADR-054 §5.1`·`ADR-054 §9`는 [통합 문서](../integrations/kakao-naver-local.md)의 절 번호이고, `ADR-054 §7`은 이 문서와 통합 문서 어느 쪽 절과도 맞지 않는다(그 인용이 가리키려던 표시 전용 규칙은 이 문서 결정 4·통합 문서 §5.1).
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 외부 장소 provider(Kakao Local + Naver Local)는 서버측 display-only 검색·place-link으로 도입한다 — ADR-015의 "Local 검색 kor-travel-map 경유" 부분을 supersede

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude

### 컨텍스트

ADR-015는 지도 클라이언트를 Kakao Maps SDK → VWorld/MapLibre로 바꾸면서 부수적으로 **Local(장소)
검색도 kor-travel-map 라이브러리 경유로 라우팅**한다고 박았다(`docs/integrations/kakao-map.md` 표
"Local 검색"). 지도 엔진·좌표 순서 결정 자체는 유효하다(ADR-046). 문제는 검색 경로다.

Trip detail 재작성(TDR)의 F3/F4 요구는 두 가지 구체적 gap을 만든다.

- **주소 자동완성 gap**: 현재 `MapSearchBox`는 `GET /features/search`(FeatureSummary: name+category,
  **주소 없음**)만 소비한다. 사용자가 "장소명이 아니라 주소로" 찾을 때, feature 카탈로그에는 없지만
  실제로 존재하는 장소를 찾을 때 결과가 비어 버린다.
- **place-link gap**: kor-travel-geo(주소→좌표)와 kor-travel-map(등록된 feature)만으로는 "지금 카카오/네이버
  지도에 있는 임의의 장소"를 검색·선택·딥링크할 수 없다. kor-travel-map은 **큐레이션된 feature 카탈로그**이지
  전국 POI 검색 인덱스가 아니다(ADR-026/027). 이 gap을 kor-travel-map에 신규 계약으로 요구하는 것은
  그쪽 범위 밖이고, kor-travel-map이 Kakao/Naver를 대신 프록시하게 만드는 책임 전가다.

즉 ADR-015 시점의 "라이브러리 경유" 가정은 **feature 카탈로그 read**에는 맞지만
**주소 자동완성 + 임의 장소 검색/딥링크**에는 애초에 채울 수 없는 계약이었다. 그래서 Kakao Local /
Naver Local(검색)을 Pinvi 서버에서 **직접, 단 display-only로** 호출하는 경로를 다시 연다. ADR-015의
지도 엔진·좌표 순서 결정은 그대로 두고, "Local 검색은 kor-travel-map 경유" 항목만 supersede한다.

### 결정

#### 1. 서버측 provider client 2개 (`clients/kor_travel_geo.py` 패턴)

- `clients/kakao_local.py`, `clients/naver_local.py`를 `KorTravelGeoClient`와 동일 골격으로 만든다:
  단일 `httpx.AsyncClient` 팩토리 + `api_call_event_hooks(async_session_factory, provider=…)` +
  수동 지수 백오프 재시도 + `*_client_lifespan`(app.state 등록) + `Depends` 게이트(503 fallback).
  provider tag는 각각 `"kakao_local"`, `"naver_search"`로 두어 `app.api_call_log`에 집계된다.
- **모든 provider 호출은 서버측 httpx**다. 브라우저는 provider API를 직접 치지 않는다.

#### 2. 시크릿 / 헤더 인증 (M18)

- **Kakao Local: 신규 키를 발급하지 않는다.** 기존 OAuth 앱 키 `pinvi_kakao_oauth_rest_api_key`에
  **로컬(Local) product를 활성화**해 그대로 재사용하고, `Authorization: KakaoAK {REST_API_KEY}`
  헤더로 인증한다. 중복 Kakao 키 발급 금지.
- **Naver는 별도 검색(Search) API 앱 credential이 필요**하다(OAuth 앱과 다른 앱). 신규 설정
  `pinvi_naver_search_client_id` / `pinvi_naver_search_client_secret`를 추가하고
  `X-Naver-Client-Id` / `X-Naver-Client-Secret` 헤더로 인증한다. 기존 `pinvi_naver_oauth_*`(로그인
  전용)와 혼용 금지.
- 신규 시크릿은 `core/config.py`에서 `SecretStr`로 타입한다. Kakao는 **query가 아니라 헤더** 인증이라
  `api_call_logging.sanitize_api_call_endpoint`의 query 마스킹 대상이 아니며, `Authorization`/
  `X-Naver-Client-Secret` 헤더가 로그로 새지 않도록 endpoint 로깅은 URL만 남긴다(헤더 미기록).

#### 3. CSP 정정 (M18) — 서버측 호출이므로 provider host는 connect-src에서 뺀다

- provider API host(`dapi.kakao.com`, `openapi.naver.com`)는 브라우저가 호출하지 않으므로 web
  `connect-src`에 **넣지 않는다**. (ADR-015 이전 문서의 `dapi.kakao.com` CSP 항목은 폐기 상태 유지.)
- 브라우저가 직접 여는 것은 **딥링크 내비게이션 host**뿐이다: `map.kakao.com`, `map.naver.com`.
  이는 새 탭 이동(anchor navigation)이라 `connect-src`가 아니라 필요 시 navigation 허용이면 충분하다.
- **어트리뷰션 로고는 원격 img-src가 아니라 로컬 asset으로 번들**한다(카카오/네이버 CI). 원격
  이미지 host를 CSP에 추가하지 않는다.
- **maki glyph unpkg 문제는 modal PR 전에 self-host로 확정**한다. detail modal이 maki 아이콘을
  unpkg 등 원격에서 끌지 않도록, glyph/sprite를 Pinvi asset으로 self-host해 CSP 원격 host 0을 유지한다.

#### 4. ToS = display-only / 비영속 / 비전달 (M1/D4)

- Kakao/Naver 결과는 **표시 전용**이다. provider 파생 콘텐츠(phone/address/road_address/category/
  rating 등)를 **절대 영속하거나 하류로 전달하지 않는다**.
- 영속 대상은 **사용자 작성 필드**뿐: 사용자가 입력/유지한 name, 사용자가 놓은 좌표, 사용자 note +
  불투명 참조 `{provider, external_id, deep_link_url}`. 상세는 **조회 시 provider를 live 재호출**한다.
- 기본 자동완성 소스는 kor-travel-geo(주소) + kor-travel-map(feature)이며, Kakao/Naver는 display-only
  보강이다(내부 우선, §7).

#### 5. 어트리뷰션 UI (M19) — 하드 요구

- Kakao/Naver 소스가 붙은 **모든 검색 행과 상세 뷰**에 가시적 "카카오" / "네이버 검색" 어트리뷰션 +
  provider 백링크(딥링크)를 표시한다. 어트리뷰션 없는 provider 결과 렌더링 금지.

#### 6. location_audit — 제3자 제공 커버 (M12)

- `/search`의 near-coordinate를 Kakao/Naver로 보내는 것은 **위치정보 제3자 제공**이다(LBS법).
- `/search`(또는 `/v1/search`)를 `middleware/location_audit.py`의 `PURPOSE_BY_PATH`에 purpose
  `"third_party_place_search"`로 등록한다. 핸들러에서 좌표를 `request.state.location_audit_coord`에
  세팅해 `_extract_coord`가 집는다.
- 좌표는 별도 `lat`/`lon` query 파라미터로 받고(문자열/자유형 아님), **위치 동의 플로우** 뒤에
  게이트한다. 사용자가 "내 주변 검색"을 고른 경우에만 provider로 좌표를 전송한다. 동의 없으면
  키워드-only 검색(좌표 미전송, 감사 미기록).

#### 7. 쿼터 / 캐시 / 내부 우선 short-circuit (M20)

- Kakao/Naver는 **내부 결과(feature + my_poi + address)가 K개 미만일 때만** 호출한다(internal-first
  short-circuit). 내부로 충분하면 외부 provider 미호출.
- 서버 short-TTL 캐시를 `(q, 반올림된 coord-cell)` 키로 둔다. 클라이언트 debounce / min query length /
  cancel-in-flight를 유지한다. Naver 오픈 쿼터 ≈25k/day 기준으로 예산을 잡는다.
- **degraded-source 동작**: provider 호출 실패는 검색 전체를 실패시키지 않는다. 내부 결과는 그대로
  반환하고 실패한 소스를 `degraded_sources`에 담아 UI가 "일부 소스 일시 불가"를 표시한다.

#### 8. 통합 검색 계약 — `GET /search` 단일화 (M14/D1, 계약 정본은 검색 doc)

- 경로는 `GET /search` 하나만 유지한다. 응답은 타입드 `{results: PlaceSearchResult[],
degraded_sources: string[]}`. `PlaceSearchResult`는 **source-tagged union**:
  `source ∈ {feature, my_poi, kakao, naver, address}`.
  필드 = `{source, feature_id?, external_id?, name, address, road_address?, coord{lon,lat},
category?, marker_color?, marker_icon?, provider_url?, phone?}` — 단 `phone`은 display-only이며
  절대 영속하지 않는다.
- **ordering**: 내부(feature + my_poi + address) 먼저, 그다음 kakao, 그다음 naver. 부분 degradation
  에서도 순서 안정.
- `address` source는 kor-travel-geo geocode 결과다(주소 자동완성 gap 해결).
- 기존 `unified_search`/`UnifiedSearchResult`가 흘리던 untyped `list[dict]`를 이 타입드 계약으로
  대체한다. **`GET /features/search`는 삭제**한다(그것은 `source=feature` 한 갈래일 뿐).
  **`/search/places`는 만들지 않는다**(경로 분열 방지).

#### 9. feature-request 파이프라인 확장 (M2/M3)

- `source`(`feature|kakao|naver|manual`) + 불투명 `external_ref({provider, external_id,
deep_link_url})`를 **`FeatureSuggestion`과 `trip_day_pois` 둘 다**에 둔다. POI 쪽은 snapshot에
  묻지 않고 **1급 컬럼**으로 둔다(reconciliation·조회 성능).
- **자동 발화(auto-fire)는 best-effort이며 POI 생성과 디커플**한다: 비-feature Kakao/Naver pick으로
  POI를 만들면 POI 생성은 **항상 성공**하고, feature-request enqueue는 rate-limit/중복 시 조용히
  skip한다(사용자 흐름 비차단).
- 자동 발화는 **수동 20/day 한도(`FEATURE_SUGGESTION_DAILY_LIMIT`)와 분리된 비차단 예산**을 쓰고,
  자체 idempotency 키 `(user, provider, external_id)`를 24h 유지해 재클릭/재추가 중복 발화를 막는다.
  (기존 per-user `_find_duplicate_feature_suggestion`과 별개 레이어.)
- **GLOBAL dedup**: 서로 다른 요청자라도 `(provider, external_id)`가 같으면 suggestion 하나로 병합하고
  interested-user count만 증가시킨다.
- **승인 후 reconciliation**: admin 승인 → `KorTravelMapAdminClient.create_feature`가 opaque
  `feature_id`를 mint하면, 그 `(provider, external_id)`와 일치하는 **모든 `trip_day_pois`에
  feature_id를 부착**하고 snapshot-only 상태를 해제한다.
- **create_feature로 전달하는 것은 사용자 작성 name + 좌표 + note + external_ref뿐**이다. provider
  파생 콘텐츠(phone/address/category 등)는 절대 전달하지 않는다(§4 ToS와 정합).

### 근거

- kor-travel-geo/kor-travel-map만으로는 **주소 자동완성 + 임의 장소 place-link**를 채울 수 없다는 것이
  ADR-015 이후 실제 확인된 gap이다. 그 gap을 kor-travel-map 계약으로 밀면 책임 경계(ADR-026/027)를
  침범한다 → Pinvi 서버에서 provider를 직접, 단 display-only로 호출하는 것이 최소 침습 경로다.
- display-only + 사용자 작성 필드만 영속하는 규칙은 Kakao/Naver Local ToS(콘텐츠 재배포/영속 금지)를
  위반하지 않으면서도 사용자 흐름(검색→선택→딥링크→feature-request)을 완결한다.
- 서버측 호출이므로 provider host를 `connect-src`에 넣을 이유가 없다. CSP 표면을 딥링크 navigation
  host + 로컬 asset으로 국한하면 원격 스크립트/이미지/연결 host 0을 유지한다.
- 좌표를 별도 파라미터 + 동의 게이트 + `PURPOSE_BY_PATH` 감사로 다루면 제3자 위치 제공(LBS법)이
  기존 감사 체인에 그대로 편입되고, 동의 없는 사용자는 키워드 검색으로 저하 없이 동작한다.
- 자동 발화를 POI 생성과 20/day 한도에서 디커플하면 "임의 장소를 담았는데 POI가 실패"하는 UX 사고를
  구조적으로 제거하고, GLOBAL dedup + reconciliation이 중복 요청 폭주와 승인 후 수기 재연결을 없앤다.

### 결과

- 신규 client 2개, 신규 `SecretStr` 설정 2개(Naver Search), Kakao 키 재사용(로컬 product 활성화),
  provider 태그 2개가 `api_call_log`에 추가된다. `docs/integrations/kakao-map.md`의 "Local 검색은
  kor-travel-map 경유" 항목은 본 ADR로 superseded(문서에 supersede 주석 추가).
- `GET /search`가 타입드 source-tagged 계약으로 재작성되고 `GET /features/search`는 삭제된다.
  api-client / zod schema / OpenAPI 슬라이스가 T-302 PR과 함께 갱신된다.
- `FeatureSuggestion`·`trip_day_pois`에 `source` + `external_ref` 컬럼이 생긴다(마이그레이션은 T-303).
  자동 발화·GLOBAL dedup·reconciliation은 T-303 범위.
- web은 provider 콘텐츠를 캐시/영속하지 않고 상세를 열 때마다 서버가 live 재호출한다. 어트리뷰션은
  모든 Kakao/Naver 행·상세의 하드 요구.

### 후속

- T-302: client + config + `GET /search` 재작성 + location_audit + quota/cache + api-client (본 ADR 라이딩).
- T-303: feature-request 파이프라인 확장(컬럼/자동 발화/dedup/reconciliation).
- detail-card의 opt-in 외부 enrichment(`?providers=kakao,naver`, display-only, match-confidence
  guard)는 ADR-056(T-304)에서 같은 display-only·어트리뷰션 규칙을 재사용한다.
- 공개 배포 전, VWorld/Kakao 키 런타임 정책(ADR-045)과 정합하게 provider 응답의 opaque token/tile
  proxy 필요성을 재검토한다(현재는 서버측 호출 + 감사 로깅으로 게이트).
