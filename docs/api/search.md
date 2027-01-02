# `GET /search` — 통합 장소 검색 (source-tagged)

ADR-054의 통합 검색 계약 정본. feature(kor-travel-map) + address(kor-travel-geo) + 내
POI(Pinvi) + Kakao/Naver Local(표시 전용)을 **단일 `PlaceSearchResult[]`**로 합쳐 반환한다.
provider 계약·약관은 `docs/integrations/kakao-naver-local.md`, feature 경계는
`docs/integrations/kor-travel-map-rest-api.md`, 주소는 `docs/integrations/kor-travel-geo.md`.

> `/features/search`(feature-only)는 이 엔드포인트로 **대체·삭제**됐다. feature 텍스트 검색은
> 이제 `source=feature` 행으로 나온다.

## 요청

```
GET /search?q=<검색어>&limit=<n>&lat=<위도>&lon=<경도>
```

| 파라미터      | 타입          | 필수   | 비고                                                                            |
| ------------- | ------------- | ------ | ------------------------------------------------------------------------------- |
| `q`           | string(2–120) | 필수   | 검색어(최소 2자). 클라이언트는 디바운스·in-flight 취소 유지                     |
| `limit`       | int(1–50)     | 아니오 | 소스별 상한(기본 10). Naver는 자체 상한 5로 clamp                               |
| `lat` / `lon` | float         | 아니오 | **"내 주변 검색"일 때만**. 함께 와야 하며 좌표를 **Kakao에만** 전달(§위치 감사) |
| 지도 범위     | float 네 개   | 아니오 | 지역 **편향** `min_lon`, `min_lat`, `max_lon`, `max_lat` (또는 옛 `bbox` 한 문자열) — 여행 장소 범위(웹은 여백 0.25°) 또는 지금 지도 화면(웹은 소수 2자리). Map `/v1/features/search`에 `min_lon/min_lat/max_lon/max_lat`로 넘겨 Map이 일치 단계 안에서만 범위 안을 앞에 둔다(필터 아님). 한국 범위로 좁히고 겹치지 않으면 무시, 형식 오류는 400. Kakao/Naver에는 보내지 않는다. 탐색 지도 화면은 동의 후 기기 위치로 자동 센터링될 수 있으나 `/features/in-bounds`와 같은 수준의 화면 범위다 |

인증 필요(로그인 쿠키). 좌표가 오면 위치정보 제3자 제공으로 감사된다(아래).

## 응답 — `Envelope<PlaceSearchResponse>`

```jsonc
{
  "data": {
    "results": [
      /* PlaceSearchResult, internal → kakao → naver 순 */
    ],
    "degraded_sources": ["kakao"], // 5xx/타임아웃/키 미설정/쿼터로 비운 소스
  },
}
```

### `PlaceSearchResult`

| 필드                            | 타입                                     | 채워지는 source                | 비고                                                             |
| ------------------------------- | ---------------------------------------- | ------------------------------ | ---------------------------------------------------------------- |
| `source`                        | `feature\|my_poi\|address\|kakao\|naver` | 전부                           | 결과 출처 태그                                                   |
| `name`                          | string                                   | 전부                           | 표시명(Naver는 `<b>` 태그 strip 후)                              |
| `coord`                         | `{lon,lat}\|null`                        | 대부분                         | 좌표 미상이면 리스트 표시만(지도 핀 불가)                        |
| `feature_id`                    | string\|null                             | feature, feature-linked my_poi | 정본 feature 참조                                                |
| `poi_id`·`trip_id`·`trip_title` | string\|null                             | my_poi                         | 내 POI 역참조                                                    |
| `external_id`                   | string\|null                             | kakao, naver                   | provider opaque id(Naver는 `link` 정규화). 저장은 external_ref만 |
| `address`·`road_address`        | string\|null                             | address, kakao, naver          | 지번/도로명                                                      |
| `category`                      | string\|null                             | feature, kakao, naver          | feature는 Map 코드(`01070300`), kakao/naver는 provider 이름      |
| `category_label`                | string\|null                             | feature                        | 사람이 읽는 이름(코드의 잎 단계, 예 `사적·기념물`). 화면은 이것만 |
| `marker_color`·`marker_icon`    | string\|null                             | feature                        | 팔레트/maki                                                      |
| `provider_url`                  | string\|null                             | kakao, naver                   | 카카오맵/네이버 지도 back-link(attribution 필수)                 |
| `operation_unconfirmed`         | boolean                                  | feature-linked my_poi          | 90일 넘게 유가 자료에 없는 주유소. 화면은 "운영 여부 확인 필요" |
| `phone`                         | string\|null                             | kakao, naver                   | **표시 전용, 절대 저장 금지**(ADR-054 §7)                        |

## 동작

- **정렬**: internal(feature → address → my_poi) → **kakao** → **naver**. 부분 degrade에도 안정적.
- **오래 관측되지 않은 주유소**: 90일 넘게 유가 자료에 나오지 않은 주유소는 feature 결과에서 뺀다. 내 POI는 빼지 않고
  `operation_unconfirmed`를 싣는다. Kakao·Naver 결과는 이을 키가 없어 그대로다. [`docs/api/transport.md`](transport.md)
  "오래 관측되지 않은 주유소".
- **공중화장실**: 검색어에 "화장실"이 있을 때만 feature 결과에 든다(띄어쓰기 무시). 넉넉히 받아 뺀 뒤에도 `limit`에 못 미치면 Map을
  한 번만 크게(200건) 다시 부른다. 내 POI는 빼지 않는다.
- **지역 편향(`bbox`)**: `bbox`가 오면 한국 범위로 좁혀 Map `/v1/features/search`에 `min_lon/min_lat/max_lon/max_lat`로
  그대로 넘기고(`page_size`는 `limit`에 뺄 몫을 더한 값), **Map이 준 순서를 바꾸지 않는다**. Map은 bbox를 필터가 아니라 **일치 단계 안의
  가중**으로 쓴다 — 범위 밖 이름 일치는 범위 안의 trigram 유사도만 행보다 늘 앞이고, 같은 단계 안에서만 범위 안이
  앞선다(Map `test_bbox_never_lifts_a_similarity_only_row_over_a_name_match`, Map #1500). 한국과 겹치지 않는 범위는
  무시한다. 예전(#615~2026-11-16)에는 bbox 없이 전국 40건을 받아 범위 안 행을 목록 절반까지 클라이언트에서 앞으로
  당겼는데, 일치 단계를 몰라 서울 화면의 "안동하회마을" 검색에서 서울 식당 "안동장"(유사도만)이 안동하회마을보다
  먼저 나왔다(live e2e SRCH-002).
- **feature·address 동시 조회**: 두 소스는 독립 HTTP라 동시에 보낸다. address(kor-travel-geo
  `/v2/search`)는 **1회·3초**만 기다린다 — 짧은 검색어에서 geo가 504(DB statement timeout)를 내면
  재시도해도 같으므로 `addresses`를 degrade로 둔다(2026-11-02 prod e2e: "하회"가 5초×3회로 16초).
  geo가 429(동시 조회 제한)로 거절해도 degrade다. 결과가 하나도 없고 `degraded_sources`에 `features`나 `addresses`가 있으면 웹은 "검색 결과가 없습니다" 대신
  결과를 확인하지 못했다고 안내한다. geo 키가 없을 때도 실리므로 다시 하면 된다고 하지는 않는다.
- **address 후보 매핑**: geo v2 후보 `{match_kind, address: {full}, point: {lon, lat}}`에서
  `name`=`address.full`, `match_kind=road`면 `road_address`, 그 밖이면 `address`, 좌표는 `point`.
  `address.full`이 없는 후보(`sppn` 등)는 버린다.
- **카테고리 이름**: feature `category_label`은 Map `/v1/categories` 카탈로그로 채운다(프로세스 캐시
  1시간·조회 예산 2초·single-flight; 만료 뒤에는 직전 값을 바로 쓰고 뒤에서 한 번 갱신, 실패하면
  직전 정상값 유지·1분 뒤 재시도). 모르는 코드는 상위 계층 이름, 그래도 없으면 `null` — 숫자 코드를 보이지
  않는다.
- **internal-first short-circuit**: 내부 **장소** 결과 수(feature + 내 POI) ≥
  `PINVI_PLACE_SEARCH_INTERNAL_THRESHOLD`(K, 기본 5)이면 Kakao/Naver를 **호출하지 않는다**(쿼터 방어,
  §쿼터). 주소 후보는 K에 세지 않는다 — 도로명만 여러 개 맞는 검색어가 장소 0건인데도 provider
  보강을 막지 않게.
- **degraded_sources**: 한 소스가 5xx/타임아웃/키 미설정/쿼터/비활성이면 해당 소스명만 담고
  나머지로 `200`을 반환한다. 검색 전체를 실패시키지 않는다. provider 비활성(`*_ENABLED=false`)도
  `kakao`/`naver`를 degraded에 넣는다.
- **표시 전용**: Kakao/Naver 응답의 provider 파생 콘텐츠(phone/address/category/title)는 DB에
  persist하거나 다른 서비스로 forward하지 않는다. POI/feature-request로 저장되는 것은
  user-authored name+coord+note + opaque `external_ref{provider,external_id,deep_link_url}`뿐이다.

## 위치 감사 (위치정보 제3자 제공, ADR-054 §9)

`lat`/`lon`이 함께 오면(=“내 주변 검색”) 핸들러가 `request.state.location_audit_coord`를 세팅하고,
`middleware/location_audit.py`가 `/search` → `third_party_place_search`로 적재한다. 좌표는
Kakao에만 전달하며(Naver는 좌표 파라미터 없음), 좌표 없는 키워드 검색은 감사 대상이 아니다.
좌표 전달은 기존 위치 동의 flow 뒤에 게이트한다(`docs/compliance/lbs-act.md`).

## 관련

- `docs/integrations/kakao-naver-local.md` — Kakao/Naver Local provider 계약·약관·attribution·쿼터.
- `docs/decisions.md` — ADR-054(외부 provider 표시 전용), ADR-056(detail-card enrichment).
