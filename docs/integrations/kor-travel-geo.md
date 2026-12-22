# kor-travel-geo 통합 — geocoding (v2 REST API 직접 호출)

본 문서는 Pinvi(`apps/api`)가 **사용자 대면 geocoding**(주소↔좌표, 검색,
행정구역)을 위해 `kor-travel-geo`의 **v2 REST API를 직접 HTTP 호출**하는 표준
패턴이다. ADR-025 기준.

> **경계 한 줄 요약**
>
> - **Feature 데이터**(place/event/weather/...) → `kor-travel-map` **OpenAPI
>   HTTP 계약**(ADR-026). → `docs/kor-travel-map-integration.md`.
> - **Geocoding/주소/행정구역** → `kor-travel-geo` **v2 REST API HTTP 호출**(ADR-025).
>   → 본 문서.
> - kor-travel-map도 자기 ETL 적재 때 kor-travel-geo v2 REST를 쓰지만(그쪽 ADR-006), 그건
>   kor-travel-map 내부 책임이다. Pinvi 사용자 경로는 본 문서 경계만 따른다.

권위 출처는 kor-travel-geo 최신 `main`의 `openapi.json` +
`docs/api-reference/llm-summary.md`다. 본 문서는 Pinvi 입장의 사용 계약이다.

> **v2 공개 API key ([ADR-075](../decisions.md#adr-075-kor-travel-geo-공개-api-key는-geo가-발급한-전용-key이며-vworld-key로-fallback하지-않는다-adr-048-대체))**:
> Pinvi는 Geo가 발급한 `PINVI_KOR_TRAVEL_GEO_API_KEY`를 v2 REST의 `key` query로 보낸다.
> ADR-048의 VWorld 키 재사용 정책은 대체됐다. VWorld 키로 fallback하지 않으며,
> 전용 키 미설정(빈 문자열 포함)은 `KorTravelGeoUnavailable`로 처리해 503으로 degrade한다.
> 키 발급·hash 저장·폐기는 Geo가 소유한다. Pinvi 로그에는 키 원본과 query 포함
> upstream URL을 남기지 않는다.

## 현재 소스와 인증 경계 (2026-10-26)

이 정산은 PinVi main `62e2f294`의 기존 Python HTTP client와
[Geo main `5dec2981`의 공개 인증 구현](https://github.com/digitie/kor-travel-geo/blob/5dec2981ef3842f1eb4e7942b0c58ff5c1cca6ba/src/kortravelgeo/api/public_api_key.py)을 읽어 확인했다.
PinVi의 실제 전송은 여전히 전용 Geo 키의 `key` query다. Geo 서버는
`X-KTG-API-Key` header도 지원하지만 이 문서 수정이 PinVi 전송을 header로 바꾼 것은 아니다.
Geo SDK 도입이나 새로운 인증 adapter를 추가하지 않는다.

Geo의 공개 키는 관리자 권한을 주지 않는다. Geo의
[별도 신뢰 proxy 인증](https://github.com/digitie/kor-travel-geo/blob/5dec2981ef3842f1eb4e7942b0c58ff5c1cca6ba/src/kortravelgeo/api/security.py)은
허용 peer·proxy secret·actor·인식된 role을 검증한다. PinVi의 Geo client는 이 관리자 인증
header를 생성하지 않으며 Map service token이나 VWorld 키를 Geo 관리자 자격으로 재사용하지 않는다.
현재 운영 key·DB·접속·활성화 상태를 새로 조회한 결과가 아니며, 키 발급/회전·운영 주입과
PinVi Weather 설정은 변경하지 않는다.

## 1. 개관

```
┌───────────────────────────────────────────────────────────┐
│ Pinvi apps/api (FastAPI)                                │
│   GET /geo/search · /geo/reverse · /geo/geocode  (사용자)   │
│   clients/kor_travel_geo.py — httpx.AsyncClient                │
└───────────────────────────────────────────────────────────┘
                  │ HTTP  POST /v2/geocode|reverse|search
                  ▼
┌───────────────────────────────────────────────────────────┐
│ kor-travel-geo REST 서비스 (별 프로세스/컨테이너)        │
│   FastAPI :12501  (운영 docker network: http://kor-travel-geo:12501)│
│   1차 로컬 PostGIS(도로명주소 전자지도) → 2차 vworld/juso fallback │
└───────────────────────────────────────────────────────────┘
```

- Pinvi는 **v2 candidate 표면**을 우선 의존한다. python 패키지(`kor_travel_geo`)
  in-process import / DB 직접 접근을 사용자 경로에서 쓰지 않는다(ADR-025).
- v1 vworld-호환 표면(`/v1/address/*`)은 legacy/호환 표면이다. 신규 사용자 경로는
  candidate 중심 v2를 쓴다.
- 외부 API(VWorld/juso/epost)는 Pinvi가 직접 호출하지 않는다 — kor-travel-geo REST
  내부 책임(`fallback="api"`).

## 2. 좌표·코드 규약 (전 구간 공통)

- **좌표는 외부 표면에서 항상 `(lon, lat)`**. v2 후보 좌표는
  `point{lon,lat}`이며, v1 호환 표면만 `Point{x,y}`(`x=lon`, `y=lat`)를 쓴다.
  Pinvi 내부도 `(lon, lat)` — `(lat, lng)` 뒤집기 어댑터를 두지 않는다(ADR-015 mirror).
- `crs` 기본 `EPSG:4326`.
- `sig_cd`: 2자리 시도 또는 5자리 시군구. `bjd_cd`: 8자리 prefix 또는 10자리 법정동.
- `confidence`는 **endpoint-local 점수** — geocode/reverse/search/regions 사이에서 직접
  비교하지 않는다(같은 endpoint 안 정렬/표시 보조값으로만).
- 거리 기반 후보는 `distance_m`이 정식 필드(`metadata.distance_m`보다 우선).
- 현재 published `point_precision`은 `centroid` / `grid_cell`이다. `exact` /
  `interpolated` / `approximate` 등은 예약값이라, UI는 모르는 값을 표시하지 않고
  내부 정렬/품질 보조로만 쓴다.

## 3. v2 endpoint 계약 (Pinvi가 호출하는 것)

아래 curl은 요청 body 설명용이다. 실행 시 인증 전달·키 보관은 위 경계와 실제 client를 따른다.

모두 `POST`, `Content-Type: application/json`. v2 성공 응답은 공통 헤더
`{status, query_id, input}`을 항상 싣는다(search는 `total` 추가). geocode/reverse/search는
그 위에 `candidates[]`를 노출하지만, `within-radius`는 `candidates[]` 대신
level별 그룹 배열(`sido[]`/`sigungu[]`/`emd[]`)을 싣는다(§3.4).
Pinvi의 server-to-server client는 모든 v2 요청에 `?key=<PINVI_KOR_TRAVEL_GEO_API_KEY>`를
붙인다(ADR-075). 이 key는 사용자 클라이언트에 노출하지 않는다. VWorld 키는 대체 값이 아니다.

### 3.1 `POST /v2/reverse` — 좌표 → 주소/행정구역

요청:

| 필드              | 타입   | 기본        | 비고          |
| ----------------- | ------ | ----------- | ------------- |
| `lon`             | float  | 필수        | 경도          |
| `lat`             | float  | 필수        | 위도          |
| `crs`             | string | `EPSG:4326` |               |
| `radius_m`        | int    | `200`       | 검색 반경     |
| `include_region`  | bool   | `true`      | region 보강   |
| `include_zipcode` | bool   | `true`      | 우편번호 보강 |
| `sig_cd`/`bjd_cd` | string | —           | hint          |

응답 `candidates[]` 항목: `match_kind`(`road`/`parcel`/`keyword`/`region`/`sppn`/`poi`),
`address`, `point{lon,lat}`, `region{sig_cd,bjd_cd,...}`, `source`, `distance_m`,
`confidence`.

- `confidence = 1 - distance_m/radius_m` (반경 내 근접도).
- 국가지점번호 의무지역이면 `match_kind="sppn"` 후보가 함께 올 수 있다(`address`
  없을 수 있음). Pinvi region label 용도로는 `sppn`을 무시한다.

```bash
curl -X POST "$KOR_TRAVEL_GEO/v2/reverse" -H 'Content-Type: application/json' \
  -d '{"lon":129.118,"lat":35.155,"radius_m":200}'
```

### 3.2 `POST /v2/search` — 주소/도로명/행정구역/장소 검색 (자동완성)

요청: `query`(필수), `type`(`address`|`place`|`district`|`road`|`category`,
기본 `address`), `page`(1), `size`(10), `sig_cd`/`bjd_cd`/`bbox` hint.

응답: `status`, `total`, `candidates[]`(`match_kind`, `address`, `place`, `point`,
`region`, `source`, ...). `type="district"`는 행정구역 polygon 대표점
(`ST_PointOnSurface`)을 `point`로 준다(예: `수지구` → `용인시 수지구`).

```bash
curl -X POST "$KOR_TRAVEL_GEO/v2/search" -H 'Content-Type: application/json' \
  -d '{"query":"테헤란로","type":"road","sig_cd":"11680","size":20}'
```

### 3.3 `POST /v2/geocode` — 주소 → 좌표

요청: `query` 또는 `road_address`/`jibun_address`/`keyword` 중 하나(필수),
`sig_cd`/`bjd_cd`/`bbox`/`limit`(10)/`fallback`(`none`|`api`)/`include_geometry`(false).

응답: `{status, query_id, input, candidates[]}`. 각 후보 `confidence`, `match_kind`,
`source`, `point{lon,lat}`, `point_precision`(`centroid`/`grid_cell`, 그 외 예약값),
`address{type,full,road_name_code,postal_code}`, `region`.
`include_geometry=true`면 `point + geometry`(GeoJSON, `kind`=building/region/road)
구조로 함께 반환(point가 도형으로 대체되지 않음).

> `fallback="api"`(외부 vworld/juso 결과를 candidate로 감쌈)는 **기본 사용 안 함**.
> 비용·약관·캐시 정책이 얽혀 있어 `docs/architecture/geocoding-open-decisions.md`
> 결정 전까지 `none` 유지.

### 3.4 `POST /v2/regions/within-radius` — 좌표 반경 내 행정구역

최신 kor-travel-geo `openapi.json`에는 `POST /v2/regions/within-radius`가 있다. 좌표
주변 행정구역을 반경 기준으로 level별 그룹으로 받을 때 사용한다.

요청:

| 필드        | 타입     | 기본             | 비고                                          |
| ----------- | -------- | ---------------- | --------------------------------------------- |
| `lon`       | float    | 필수             | 경도                                          |
| `lat`       | float    | 필수             | 위도                                          |
| `radius_km` | float    | `3.0`            | 검색 반경(km), 최대 `500`                     |
| `levels`    | string[] | `[sigungu, emd]` | `sido`\|`sigungu`\|`emd` 중 요청할 level 배열 |

응답: 공통 헤더 `{status, query_id, input}` + `center{lon,lat}` + `radius_km` +
level별 그룹 배열 `sido[]`/`sigungu[]`/`emd[]`. 각 항목은 `{code, name, relation}`이며
`relation`은 `contains`(행정구역 polygon이 중심 좌표를 포함) 또는 `overlaps`(polygon이 반경
원과 교차하지만 중심 좌표는 포함 안 함). 요청하지 않은 level은 빈 배열로 온다.

Pinvi 사용 원칙:

- 여행 목적지/POI 주변 지역 label처럼 **반경 내 행정구역 목록**이 필요할 때만 호출한다.
- 단일 좌표의 대표 주소/행정구역 label은 여전히 `/v2/reverse`를 우선한다.
- 이 endpoint에는 `distance_m`/`confidence`/region code 정렬 필드가 없다. 후보 표시는
  요청한 `levels`와 항목별 `relation`(`contains`/`overlaps`)으로만 구분한다.

```bash
curl -X POST "$KOR_TRAVEL_GEO/v2/regions/within-radius" -H 'Content-Type: application/json' \
  -d '{"lon":129.118,"lat":35.155,"radius_km":2.0,"levels":["sigungu","emd"]}'
```

## 3.5 v1 및 admin 표면 확인

최신 `openapi.json`의 public v1 legacy 표면:

| 메서드 | 경로                  |
| ------ | --------------------- |
| `GET`  | `/v1/healthz`         |
| `GET`  | `/v1/address/geocode` |
| `GET`  | `/v1/address/reverse` |
| `GET`  | `/v1/address/search`  |
| `GET`  | `/v1/address/zipcode` |
| `GET`  | `/v1/address/pobox`   |

Admin/ops 표면에는 uploads/jobs/tables/logs/normalize/explain/load-sources,
backup/restore, consistency, audit/snapshot/release/maintenance, cache metrics,
RustFS storage 경로가 포함된다. 특히 RustFS 운영 확인 경로는
`/v1/admin/storage/rustfs/check`, 설정 조회는 `/v1/admin/storage/rustfs/config`다.
Pinvi는 이 admin 표면을 사용자 API에서 호출하지 않는다. kor-travel-geo 운영 콘솔이나
별도 runbook이 소유한다.

## 4. Pinvi 기존 노출 endpoint

v2 candidate를 Pinvi 표준 응답 `{data, meta}`(`docs/api/common.md`)로 래핑한다.
라우터: [`apps/api/app/api/v1/geo.py`](../../apps/api/app/api/v1/geo.py). 아래 경로는 API의 `/v1` prefix를 생략했다.

| Pinvi endpoint                         | 호출               | 용도                                                         |
| -------------------------------------- | ------------------ | ------------------------------------------------------------ |
| `GET /geo/search?query=&type=&size=`       | `POST /v2/search`  | 주소/장소 자동완성 (Trip 만들 때 목적지 검색, POI 수동 추가) |
| `GET /geo/reverse?lon=&lat=&radius_m=` | `POST /v2/reverse` | 지도 클릭/내 위치 → 주소·행정구역 label                      |
| `GET /geo/geocode?query=`                  | `POST /v2/geocode` | 주소 문자열 → 좌표 (공유 링크/딥링크 주소 입력)              |

GET 쿼리스트링 → 서비스에서 v2 POST body로 변환한다(클라이언트는 GET이 캐시·
링크 친화적). 좌표를 받는 `/geo/reverse`는 **위치 감사 대상**(§8).

## 5. 기존 client factory·lifespan·DI 사용

구현 정본은 [`apps/api/app/clients/kor_travel_geo.py`](../../apps/api/app/clients/kor_travel_geo.py)다.
Geo용 httpx client는 kor-travel-map client와 분리하며 기존 factory와 lifespan을 사용한다.

- `create_kor_travel_geo_client(settings)`가 Geo base URL·timeout·재시도 설정을 받아
  `KorTravelGeoClient`를 만든다. `pinvi_kor_travel_geo_api_key`의
  `SecretStr.get_secret_value()`만 전달하며 미설정이면 빈 문자열을 전달한다.
- `KorTravelGeoClient._auth_params()`는 빈 키를 HTTP 요청 전에
  `KorTravelGeoUnavailable`로 거절한다. VWorld 키를 읽거나 대신 보내지 않는다.
- `kor_travel_geo_client_lifespan(app)`은 client를 `app.state.kor_travel_geo_client`에
  두고 종료 시 닫는다. 라우터는 `get_kor_travel_geo_client` /
  `KorTravelGeoClientDep`로 같은 client를 주입받는다.

[`Settings`](../../apps/api/app/core/config.py)의 전용 키 필드는 다음과 같다.

```python
from pydantic import SecretStr

pinvi_kor_travel_geo_api_key: SecretStr | None = None
```

미설정·빈 문자열은 Geo 호출 시 503 degrade, 공백 포함 또는 서버 VWorld 키와 같은 값은
설정 검증에서 거절한다. 키 원본을 repr·로그·클라이언트 응답에 싣지 않는다.
검증 정본은 [전용 키 테스트](../../apps/api/tests/unit/test_kor_travel_geo_api_key.py)다.
별도 `GeocodingClient`나 VWorld fallback adapter를 추가하지 않는다.

## 6. 실제 라우터와 위치 감사

기존 [`geo.py`](../../apps/api/app/api/v1/geo.py)의 `geocode`·`reverse`·`search`가
`CurrentUserId`와 `KorTravelGeoClientDep`를 주입받아 기존 client를 호출한다.
응답은 `Envelope[GeoCandidateList]`이며 가상의 별도 `GeocodingClient`나 region 단건 DTO를
구현하는 예제로 바꾸지 않는다. 실제 입력 이름·범위·응답은 해당 라우터와 OpenAPI가 정본이다.

`reverse`는 기존 `DbSession`·`coord_source` 경계를 유지한다. `device` 출처의 위치 동의와
`declare_location_audit`를 통과한 뒤 호출하며, 지도 클릭과 장치 위치를 같은 출처로 취급하지
않는다. candidate 선택·표시는 기존 서비스/응답 계약을 따른다.

## 7. 캐싱 / rate-limit

- **검색 자동완성**(`/geo/search`)은 호출량이 많다 — 디바운스(클라이언트 250ms) +
  동일 `(q,type,sig_cd)` 단기 캐시(서버 TanStack 아님, in-process TTL 60s 또는
  Redis는 후속). 구체 정책은 open-decisions 문서.
- reverse/geocode는 좌표·주소 정규화 후 캐시 키. 좌표는 소수 5자리로 quantize해
  키 폭증 방지(역지오코딩 캐시 키, kor-travel-map `_coord_str` 패턴과 동일 사고).
- rate-limit은 Pinvi의 `slowapi` 미들웨어 경계에서. kor-travel-geo 호출 폭주를
  Pinvi가 막는다(kor-travel-geo는 별 서비스라 Pinvi가 자기 쿼터를 책임).

## 8. 위치 감사 (LBS / PIPA)

`/geo/reverse`는 `PURPOSE_BY_PATH`에 `"reverse_geocode"`로 등록돼 `app.location_access_log`에
적재된다(`docs/architecture/user-location.md` §4.2).

- 이 등록은 T-329에서야 실제로 이뤄졌다. 그 전까지 이 문서와 `user-location.md`는 등록한다고
  적었지만 `_classify_purpose`가 이 경로를 분류한 적이 없었다 — 문서가 틀린 상태로 오래 남아 있었다.
- 등록을 미룬 것이 아니라 **미룰 수밖에 없었다**: 좌표 출처 구분이 없으면 지도 클릭을
  "사용자의 위치"로 기록하게 되어 확인자료가 거짓이 된다. `coord_source`(ADR-063)가 생긴 뒤에야
  `map_pick`으로 정직하게 남길 수 있게 됐다. 기본 출처는 `map_pick`이고, `coord_source=device`로
  호출하면 위치 동의를 요구한다.
- `/geo/search`·`/geo/geocode`는 **주소 문자열** 입력이라 좌표 감사 대상이 아니다.
  단 응답 좌표를 로그(Loki/Sentry)에 평문 적재하지 않는다(PII).
- 좌표 정밀도 노출은 소수 4자리까지(user-location §7).

## 9. 에러 매핑

| 상황                                     | Pinvi 응답                                                    |
| ---------------------------------------- | ------------------------------------------------------------- |
| kor-travel-geo 5xx / 네트워크 / 타임아웃 | `503 GEOCODING_SERVICE_UNAVAILABLE` (degrade — 지도/검색은 빈 결과로) |
| kor-travel-geo 429(동시 조회 제한)      | 최대 1초 기다려 한 번만 다시 보내고, 또 거절되면 `503 GEOCODING_SERVICE_UNAVAILABLE` + `Retry-After`와 "잠시 뒤 다시" 안내. 회로 실패로 세지 않는다 |
| PinVi의 geo 동시 호출 자리가 참          | 보내지 않고 바로 위와 같은 503 + `Retry-After: 1` |
| 정상 HTTP 응답의 candidates 빈          | `200` 응답의 빈 candidates (기존 응답 변환)                |
| 잘못된 좌표/파라미터(한국 범위 밖 등)    | `422 VALIDATION_ERROR` (Pinvi가 먼저 검증)                    |
| 전용 Geo 키 미설정 또는 빈 문자열     | `503 GEOCODING_SERVICE_UNAVAILABLE`                                   |

429 재시도(`clients/kor_travel_geo.py`):

- 기다리는 동안 동시 호출 자리를 놓고, 다시 보낼 때 새로 얻는다.
- geo가 1초보다 오래 기다리라고 했거나 첫 응답까지 2.5초가 넘었으면 다시 보내지 않는다. `Retry-After`는 사용자에게 그대로 준다.
- 429로 난 503도 `PinviApi5xxRatio` 경보의 오류율에 들어간다. 경보가 울리면 로그 `kor_travel_geo.unavailable`의 `code`가
  `UPSTREAM_BUSY`인지 먼저 본다.

geo의 동시 조회 제한을 켤 때는 geo의 대기 상한이 PinVi의 가장 짧은 제한 시간인 **3초보다 확실히 짧은지** 먼저 확인한다
(1.5~2초 후보, 켤 때 측정해 정한다). 3초는 통합 검색의 주소 조회와 장소 시도 배경 조회(`services/poi_region`)가 쓴다. geo가 더 오래
기다리게 하면 429가 오기 전에 시간 초과가 나고, 시간 초과는 회로 실패로 센다. 배경 조회는 화면 조회와 회로를 따로 써서 그
실패가 화면의 주소 조회를 막지 않는다.

geocoding 실패가 지도/여행 핵심 흐름을 막지 않도록 **graceful degrade**가 기본
(검색창은 "검색 일시 불가" 안내, 지도 클릭 label은 좌표만 표시).

## 10. 사용처 (Pinvi 기능 매핑)

| 기능                                      | endpoint                          | 비고                                       |
| ----------------------------------------- | --------------------------------- | ------------------------------------------ |
| Trip 목적지 검색 / POI 수동 추가 자동완성 | `/geo/search?type=address\|place` | 디바운스 + 캐시                            |
| 지도 클릭/우클릭 "이 지점 주소"           | `/geo/reverse`                    | 위치 감사                                  |
| "내 위치" → 현재 행정구역 label           | `/geo/reverse` (`include_region`) | user-location §4.2                         |
| 행정구역 단위 탐색(시군구 선택)           | `/geo/search?type=district`       | 대표점 = `ST_PointOnSurface`               |
| 좌표 주변 행정구역 후보                   | `/regions/within-radius`      | kor-travel-geo `/v2/regions/within-radius` |
| 공유 링크/딥링크 주소 → 지도 이동         | `/geo/geocode`                    |                                            |
| 여행 장소(POI) 시도·시군구(개인 홈 지역 통계) | 서버 내부 `/v2/reverse` (`include_region`) | 장소 좌표라 위치 감사·동의 없음. 장소 추가·좌표 변경 뒤 배경 1회(재시도 없음, 3 s), 장애 시 비워 두고 백필 `python -m app.commands.poi_region_backfill`이 다시 묻는다. 결과는 `feature_snapshot.geo_region`(`services/poi_region.py`) |

> feature(관광지/주유소/날씨 등) 검색은 geocoding이 아니다 — kor-travel-map
> OpenAPI HTTP 계약. 주소·행정구역·장소명만 본 문서 경로.

## 11. 관련 변경 시 재확인 체크리스트

아래는 기존 경로를 변경할 때의 확인 목록이며 미구현 기능 목록이나 이번 문서 작업의 테스트 통과 기록이 아니다.

- [ ] `apps/api/app/core/config.py`의 기존 Geo 설정과
      `pinvi_kor_travel_geo_api_key: SecretStr | None`을 사용한다(ADR-075).
      VWorld 키 재사용·fallback은 금지한다.
- [ ] `apps/api/app/clients/kor_travel_geo.py`의 기존 factory를 사용한다.
      모든 v2 POST의 `key`에는 전용 키만 보내며, 키 원본을 로그에 남기지 않는다.
- [ ] 기존 `kor_travel_geo_client_lifespan`의 생성/close 경로를 유지한다.
- [ ] 기존 `KorTravelGeoClientDep`로 주입하고 미설정·장애 시 503 degrade를 유지한다.
- [ ] `apps/api/tests/unit/test_kor_travel_geo_api_key.py`로 전용 키 전달·
      미설정/빈 문자열·VWorld fallback 금지·공백/동일 키 거절을 확인한다.
- [ ] `apps/api/app/schemas/geo.py` + `packages/schemas/src/geo.ts` (Zod) —
      candidate / region / response (v2 셰입 → Pinvi 셰입 변환 모델).
- [ ] `apps/api/app/api/v1/geo.py` — `/geo/{search,reverse,geocode}` + 라우터 등록.
- [ ] `/regions/within-radius`가 필요하면 kor-travel-geo
      `/v2/regions/within-radius`를 래핑한다.
- [ ] `location_audit.py` `PURPOSE_BY_PATH`에 `/geo/reverse` 등록.
- [ ] 통합 테스트: `httpx.MockTransport`로 v2 응답 stub → 변환·에러·degrade 검증
      (`apps/api/tests/integration/test_geocoding.py`). 실 kor-travel-geo 의존 금지.
- [ ] rate-limit(`slowapi`) + 캐시 정책 (open-decisions 결정 후).
- [ ] `docs/api/regions.md`의 region 조회를 본 경로로 정합(ADR-025).

## 12. 환경변수

```dotenv
PINVI_KOR_TRAVEL_GEO_BASE_URL=http://localhost:12501   # 운영: http://kor-travel-geo:12501
PINVI_KOR_TRAVEL_GEO_TIMEOUT_SECONDS=5.0
PINVI_KOR_TRAVEL_GEO_MAX_ATTEMPTS=3
PINVI_KOR_TRAVEL_GEO_API_KEY=                        # kor-travel-geo가 발급한 공개 API key(v2 `key`, ADR-075)
PINVI_VWORLD_API_KEY=                                # 모바일 token 발급 전용 — geo key로 쓰지 않는다
```

**소유 관계**: Geo 키는 Geo가 발급·hash 저장·폐기하며 PinVi는 전달만 한다.
Geo 서버는 활성 `ops.public_api_keys`가 있으면 그 집합을 사용하고, 비어 있을 때만
Geo 자신의 `KTG_VWORLD_API_KEY` 기본값을 사용할 수 있다. 이 서버 측 호환 동작은 PinVi가
`PINVI_VWORLD_API_KEY`로 fallback한다는 뜻이 아니다. PinVi는 두 값이 같으면 설정 검증에서
거부한다. ADR-075의 2026-10-14 운영 발급 기록은 당시 이력이며 이번 문서 작업의 새 운영 관측이 아니다.

`PINVI_VWORLD_API_KEY`는 PinVi 서버가 모바일 `/mobile/vworld/token` 발급에 사용하는 VWorld
키다. 웹의 `NEXT_PUBLIC_VWORLD_API_KEY`는 별도 빌드 입력이다. 사용자 단말로 전달될 수 있는
VWorld 키를 Geo 서비스의 전용 인증키로 등록하거나 같은 값으로 맞추지 않는다.
VWorld/juso 외부 fallback 실행·Geo key 저장/폐기는 Geo 서비스가 소유한다.
`PINVI_KOR_TRAVEL_GEO_ENABLED`는 현재 `Settings`에 없는 변수이므로 설정 예제로 제공하지 않는다.
전용 키 미설정/빈 값의 기존 503 degrade는 설정 스위치를 추가하는 방식으로 바꾸지 않는다.

## 13. 관련 문서

- `docs/api/regions.md` — 행정구역 endpoint (ADR-025로 kor-travel-geo v2 직접 정합).
- `docs/architecture/user-location.md` — 역지오코딩 region label + 위치 감사.
- `docs/architecture/geocoding-open-decisions.md` — 열린 결정(캐시/fallback/MCP 등).
- `docs/kor-travel-map-integration.md` — feature 데이터 경계(OpenAPI HTTP, 본 문서와 분리).
- kor-travel-geo 저장소 `openapi.json` + `docs/api-reference/llm-summary.md` (권위 출처).
