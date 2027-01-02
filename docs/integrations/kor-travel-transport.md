# kor-travel-transport service export — 장소 상세 직접 읽기 (ADR-086)

PinVi **서버**가 kor-travel-transport의 token 보호 service export(`/v1/service/exports/*`)를 Map을 거치지 않고
직접 읽는다. 결정은 [ADR-086](../decisions.md)(Map 쪽 짝은 kor-travel-map ADR-135)이고, 이 문서는 그 결정 위의
연결 세부(설정·client·오류 매핑·화면)다. 지도 레이어·마커·주유소 현재가·편의시설도 Transport의 상태 API에서 읽는다.

첫 적용은 주유소 상세 시트(가격 등급·지역 비교·시군구 분포·30일 이력)이고, 이어서 장소 상세 카드의 공항(오늘 운항·주차장
현황·주차 통계, §3.2)과 지하철역(노선별 시간표, §3.3)이 같은 client를 쓴다(2026-12-02). 공항·역 조회 키는 Map 공개 상세의
`transport_ref`(Map #1602, ADR-135 §3)다.

## 1. 설정

| 환경 변수 | 뜻 |
| --- | --- |
| `PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL` | transport API origin(운영은 transport API gateway). `http://`·`https://`만(기동 검증). 비우면 기능 꺼짐 |
| `PINVI_KOR_TRAVEL_TRANSPORT_SERVICE_TOKEN` | `X-Kor-Travel-Transport-Service-Token` 값. 비거나 공백뿐이면 기능 꺼짐. 앞뒤 공백 제거 후 공백 없는 출력 가능 ASCII만 전송. 중간 공백 금지, Map·VWorld·geo 자격증명과 달라야 한다(기동 검증) |

- 둘 중 하나만 있으면 기능은 꺼진 채 기동 경고(`kor_travel_transport.half_configured`)를 남긴다 — 배선 실수다. 켜지면
  `kor_travel_transport.client_ready`에 base URL과 scheme을 남긴다.
- **전송 보안**: 운영의 n150(pinvi-api) → odroid(transport API gateway 12301)는 같은 집 LAN 안의 **평문 http**다. 신뢰 경계는
  LAN + gateway의 export 접속 주소 allowlist(`TRANSPORT_EXPORT_CONSUMER_CIDR`) + service token이다. https를 강제하지 않는다
  (gateway에 TLS 종단이 없다). LAN 밖으로 나가는 배치가 되면 https로 바꾸고 이 절을 고친다.

- 운영 값은 Manager compose가 pinvi-api 블록에 넣는다(Manager #670). 저장소 `infra/docker-compose.app.yml`은 같은 이름을
  그대로 넘긴다(기본 빈 값 = 꺼짐).
- 토큰은 **서버에만** 둔다. 브라우저·앱 응답·로그에 싣지 않는다(API 호출 로그는 URL만 남긴다).
- 운영 transport gateway는 export 경로를 접속 주소 allowlist(`TRANSPORT_EXPORT_CONSUMER_CIDR`)로도 막는다 — PinVi 호스트가
  그 안에 있어야 한다. 밖이면 gateway 403 → PinVi 503 `upstream_auth`.

## 2. client — `apps/api/app/clients/kor_travel_transport.py`

- `KorTravelTransportClient(http, service_token=…)` — httpx client 1개, lifespan이 만든다(`kor_travel_transport_client_lifespan`).
  설정이 없으면 client를 만들지 않고 dependency(`get_optional_kor_travel_transport_client`)가 `None`이다.
- 공통 전송 `_get_export(path, params=, read_timeout=, lane=)`: 재시도 0회, connect 2초, read는 export마다(가격 분포 30초 —
  transport 권장, 가격 이력 10초, 공항 출도착·주차 30초 — transport handler 상한 25초보다 길게, 역 시간표·역 상세 10초).
- **동시 상한·회로는 lane마다 따로**다(worker당 주유소 4 · 출도착 2 · 주차 2 · 역 시간표 2 · 역 상세 2 · 미관측 주유소 목록 1). 제공기관을 최대 20초 기다리는 출도착이
  주유소·주차·시간표의 자리를 잡거나 그 회로를 열지 않게 한다. 꽉 차면 1.5초까지 자리를 기다리고 그래도 없으면 `BULKHEAD_FULL`
  (지표 `pinvi_api_outbound_bulkhead_rejections_total{provider="kor_travel_transport", scope=<lane>}`). 연결 실패·timeout·code 없는 5xx가
  이어지면 그 lane의 회로를 연다(`_resilience.TransportCircuit`). code 있는 503은 연결 장애가 아니라 회로를 열지 않는다. 운영 gateway는
  상세 경로 전체에 동시 8(`transport_export_detail`)을 두고 넘으면 503 `EXPORT_BUSY`(Retry-After 10)다.
- 성공 본문만 process-local TTL 캐시(512개). 404·503은 캐시하지 않는다. 넣을 때와 꺼낼 때 모두 사본이라 호출자가 본문을 고쳐도
  캐시가 오염되지 않는다. TTL은 export마다 다르다:

  | export | 캐시 키 | TTL | 이유 |
  | --- | --- | --- | --- |
  | 주유소 가격 분포·이력 | uni_id(+ 유종) | 5분 | 가격 통계 세대가 약 8시간 주기 |
  | 공항 출도착 | IATA + 한국 날짜(transport가 답한 `local_date`가 PinVi 오늘과 같을 때만 넣는다 — 자정 무렵 어긋나면 캐시하지 않는다) | 60초 | transport가 제공기관 응답을 이미 5분 캐시·single-flight로 공개 화면과 나눠 쓴다 — PinVi는 같은 worker의 연달은 열기만 흡수하고 그 위에 지연을 거의 더하지 않는다 |
  | 공항 주차 | IATA | 120초 | 공항 주차 수집 주기가 5분 — 그보다 짧게 둬 새 관측이 화면에 늦게 닿는 시간을 줄인다 |
  | 역 시간표 | identity_key + 한국 날짜 | 60초 | 응답의 "다음 열차 3개"는 열차가 지나가면 바뀐다(transport ETag도 그때 바뀐다). 도시철도 배차가 수 분이라 길게 두면 떠난 열차를 "다음 열차"로 보인다 |
  | 역 상세(앞뒤 역, 편의시설) | identity_key | 1시간(`stored`가 아니면 5분) | 노선의 역 순서는 일주일에 한 번 받는다. 아직 받지 않은 노선은 수집된 뒤 곧 보이게 짧게 둔다 |

- 출도착은 worker 안에서 **같은 공항·날짜 요청을 하나로 합친다**(진행 중인 조회 하나를 함께 기다린다, 대기자마다 사본, 대기자가 끊겨도
  조회는 끝까지 돈다, 실패는 남기지 않는다). 여러 사용자가 같은 공항 시트를 동시에 열어도 출도착 lane 2자리를 같은 요청으로 다 쓰지 않는다.
- PinVi 쪽 동시 상한(`BULKHEAD_FULL`)의 503에는 `Retry-After: 5`를 싣는다(transport 값이 없으므로).
- 역 키의 `.`도 `%2E`로 인코딩하고, 점으로만 된 키(`.`·`..`)는 route가 422로 막는다 — httpx가 dot segment를 접어 다른 경로를 부르면
  transport가 code 없는 404를 내고 PinVi가 그것을 인증 실패(`upstream_auth`)로 경보한다.
- 출도착·역 시간표는 **날짜·방향을 보내지 않는다** — transport가 자기 한국 날짜(오늘), 두 방향 전체로 답한다. PinVi 시계로 날짜를
  정해 보내면 자정 무렵 두 시계가 어긋날 때 422가 될 수 있다. 날짜는 캐시 키에만 쓴다. 어제·내일·다른 공항을 미리 부르지 않는다
  (출도착은 공개 앱과 같은 data.go.kr 키를 쓴다 — transport `docs/service-airport-detail.md` "공유 키 호출량").
- 새 export를 붙일 때: 경로 문자열 리터럴 상수 + 메서드 하나(입력 검증 → 캐시 키 → `_get_export`). 오류 의미는 아래 표를 그대로 쓴다.

| transport 응답 | client 예외 |
| --- | --- |
| 200 JSON 객체 | 본문 dict |
| 404(code 있음/없음) | `KorTravelTransportNotFound(code=…)` — code 없는 404는 모르는 키 **또는** 인증 실패(경로 은닉)다. 뜻은 route가 정한다 |
| 401·403 | `KorTravelTransportUnavailable(code="UPSTREAM_AUTH")`(경고 로그, 토큰 비노출) |
| 5xx | `…Unavailable(code=problem code 또는 UPSTREAM_UNAVAILABLE/UPSTREAM_TIMEOUT(504), retry_after=Retry-After 1~3600초)` |
| 그 밖 4xx·304 | `…Unavailable(code="UPSTREAM_REJECTED")` — PinVi가 입력을 먼저 검증하므로 계약 어긋남 |
| timeout·연결 실패 | `…Unavailable(code="UPSTREAM_TIMEOUT"/"UPSTREAM_UNAVAILABLE")` |

## 3. PinVi 표면 — 주유소 상세

키는 Transport 주유소 상세의 `natural_key`(오피넷 uni_id, `FuelStationItem.natural_key`로 통과)다. 상태 feature_id 경로와
섞이지 않게 `opinet/` 아래에 둔다. 주유소 상세(`GET /transport/fuel-stations/{feature_id}`) 응답의 `fuel_insights_available`은
서버 설정(client 있음) + `natural_key`가 있을 때만 true다 — 웹은 이 값으로 첫 화면부터 새/예전 시트를 고르고, false면 아래 두
경로를 부르지 않는다. 계약 정본: transport `docs/service-fuel-station-detail.md`(PR #322). 엔드포인트 표는
[`docs/api/transport.md`](../api/transport.md) "주유소 가격 비교·30일 이력".

| PinVi | transport |
| --- | --- |
| `GET /transport/fuel-stations/opinet/{station_id}/price-distribution?product_code=` | `GET /v1/service/exports/fuel-stations/{uni_id}/price-distribution` |
| `GET /transport/fuel-stations/opinet/{station_id}/price-history` | `GET /v1/service/exports/fuel-stations/{uni_id}/price-history?limit=1000`(기본 최근 30일, 모든 유종) |

오류 매핑(PinVi 오류 봉투 `{error: {code, message, details}}`):

| 상황 | PinVi |
| --- | --- |
| 설정 없음 | 404 `TRANSPORT_EXPORT_DISABLED` — 상태 상세도 사용할 수 없다 |
| 분포 404 `STATION_NOT_FOUND`·`STATION_REGION_UNKNOWN`·`STATION_NOT_PRICED` | 404 `FUEL_STATION_COMPARISON_UNAVAILABLE`, `details.reason` = 소문자 code |
| 분포 code 없는 404 | 503 `TRANSPORT_EXPORT_UNAVAILABLE` `upstream_auth`(이 경로의 주유소 404는 모두 code가 있다) |
| 이력 404 | 404 `FUEL_STATION_HISTORY_NOT_FOUND`(code 없는 404는 모르는 주유소 **또는** 인증 거절이라 경고 로그를 남긴다) |
| 503 `EXPORT_NO_PUBLISHED_STATISTICS`·`EXPORT_NO_HISTORY`·`EXPORT_QUERY_TIMEOUT`·`EXPORT_BUSY`·`TRANSIENT_DB` | 503 `TRANSPORT_EXPORT_UNAVAILABLE`, `details.reason` = `no_published_statistics`·`no_history`·`query_timeout`·`busy`·`transient_db`, `Retry-After` 그대로 |
| 인증·timeout·연결·계약 어긋남·동시 상한·회로 열림 | 503 같은 code, reason `upstream_auth`·`upstream_timeout`·`upstream_unavailable`·`upstream_contract`·`busy` |
| 잘못된 `product_code`(다섯 값 밖)·uni_id 형식 | 422(transport를 부르지 않는다) |

응답은 transport 본문을 투영한다(읽는 필드만, `extra="ignore"`). transport 내부 정수 id(`distribution.station.station_id`)는 싣지
않는다. `meta.source_status=stale`은 `stale: true`, 이력의 `has_more`는 `truncated`.

## 3.2 PinVi 표면 — 공항 상세(오늘 운항·주차장 현황·통계)

키는 장소 상세 카드(`GET /features/{id}/detail-card`)의 `transport_ref.iata_code`(Map 공개 상세, 대문자 3자)다. 카드의
`airport_insights_available`은 서버 설정(client 있음) + `transport_ref.kind == "airport"` + IATA가 영문 3자(transport 경로 패턴)일
때만 true다 — 웹은 false면 칸을 그리지도 부르지도 않는다. 카드 경로 자체는 transport를 부르지 않는다. 계약 정본: transport main
158e9ad3 `docs/service-airport-detail.md`. 엔드포인트 표는 [`docs/api/transport.md`](../api/transport.md) "공항·지하철역 상세".

| PinVi | transport |
| --- | --- |
| `GET /transport/airports/iata/{iata}/flights` | `GET /v1/service/exports/airports/{IATA}/flights`(날짜·방향 생략 = 오늘, 전체) |
| `GET /transport/airports/iata/{iata}/parking` | `GET /v1/service/exports/airports/{IATA}/parking` |
| `GET /transport/airports/iata/{iata}/departure` | `GET /v1/service/exports/airports/{IATA}/departure` |
| `GET /transport/airports/iata/{iata}/buses` | `GET /v1/service/exports/airports/{IATA}/buses` |
| `GET /transport/ferry-ports/supplement?port_key=` | `GET /v1/service/transport/ferry-ports/{port_key}/supplement` |
| `GET /transport/national-parks/parking?park_id=` | `GET /v1/service/exports/mobility/park-parking?q={park_id}`(번호가 똑같은 것만) |

위의 아래쪽 네 경로와 남은 자리(`parking-spaces`)는 저장된 값만 읽는다. 읽기 상한은 3초이고 회로도 따로다. 늦거나 끊기면 그 칸 없이 나머지를 보인다.

`/airports/iata/…`는 상태 feature_id 경로(`/airports/{feature_id}`, 교통 레이어 상세)와 섞이지 않게 둔 이름이다(주유소 `opinet/`과 같은
방식). IATA는 `^[A-Za-z]{3}$`(422)이고 client가 다시 검사해 대문자로 보낸다.

| 상황 | PinVi |
| --- | --- |
| 설정 없음 | 404 `TRANSPORT_EXPORT_DISABLED` |
| 출도착 404 `AIRPORT_NOT_FOUND`·`AIRPORT_FLIGHTS_UNSUPPORTED` | 404 `AIRPORT_FLIGHTS_UNAVAILABLE`, reason `airport_not_found`·`flights_unsupported` |
| 출도착 503 `EXPORT_DISABLED`(transport 운영 설정으로 꺼짐, Retry-After 3600) | 404 `AIRPORT_FLIGHTS_UNAVAILABLE` reason `flights_disabled` — 재시도가 아니라 칸을 숨긴다 |
| 출도착 503 `FLIGHTS_UPSTREAM_UNAVAILABLE`·`FLIGHTS_RATE_LIMITED` | 503 `TRANSPORT_EXPORT_UNAVAILABLE` reason `flights_upstream_unavailable`·`flights_rate_limited`, `Retry-After` 그대로(호출 제한이면 보류가 풀릴 때까지) |
| 주차 404 `AIRPORT_NOT_FOUND`·`AIRPORT_NO_PARKING_DATA` | 404 `AIRPORT_PARKING_UNAVAILABLE`, reason `airport_not_found`·`no_parking_data` |
| code 없는 404(인증 실패·경로 은닉) | 503 `upstream_auth`(경고 로그) |
| 503 `EXPORT_QUERY_TIMEOUT`·`EXPORT_BUSY`·`TRANSIENT_DB`, 전송·계약·동시 상한·회로 | §3과 같은 503 reason |

투영: 출도착은 예정 시각 순으로 정렬하고 `marker_at`·`airport_code`는 버린다. `status=sample`은 `sample: true`. 주차는 주차장 내부 정수
id·`status_level`을 버리고 `typical`은 `sample_days`·`occupancy_ratio`만 남긴다. `weekday_hour_available`은 transport 값이 true이고
`weekday_hour`가 있을 때만 true다(사전집계가 없으면 패턴 칸만 숨긴다). `meta.source_status=stale`은 `stale: true`.

## 3.3 PinVi 표면 — 지하철역 시간표, 앞뒤 역, 편의시설

키는 카드 `transport_ref.lines[].identity_key`(transport 형식 `운영기관|노선|역번호|역명`, `|` 유지 — Map 자연키 `::` 형식이 아니다)다.
서버는 노선마다 `timetable_supported`를 더한다 — `source == "kric_general_portal"`이거나 키가 `kric_general_portal:`로 시작하면(일반철도·
KTX, transport에 역 하나의 시간표 원천이 없다) false. 카드의 `station_timetable_available`은 서버 설정 + 그런 노선이 하나 이상일 때만
true다. 계약 정본: transport main 158e9ad3 `docs/service-rail-station-detail.md`.

| PinVi | transport |
| --- | --- |
| `GET /transport/rail-stations/timetable?identity_key=` | `GET /v1/service/exports/rail-stations/{identity_key 전체 인코딩}/timetable`(날짜·방향 생략 = 오늘, 전체) |
| `GET /transport/rail-stations/detail?identity_key=` | `GET /v1/service/exports/rail-stations/{identity_key 전체 인코딩}/detail` |

- 키는 **query**로 받는다 — 한글·공백·괄호·`/`가 든 원문이라 경로로 받으면 프록시가 `%2F`를 풀어 경로가 깨질 수 있다. 검증은 길이
  1~400(transport 열 상한)과 제어 문자 금지(422). client가 `quote(key, safe="")`로 transport 경로 한 마디로 만든다.
- 일반철도 키는 transport를 부르지 않고 404 `RAIL_STATION_TIMETABLE_UNAVAILABLE` reason `timetable_unsupported`다.
- transport 404 `RAIL_STATION_NOT_FOUND`·`RAIL_STATION_TIMETABLE_UNSUPPORTED` → 404 `RAIL_STATION_TIMETABLE_UNAVAILABLE`, reason
  `station_not_found`·`timetable_unsupported`. code 없는 404는 503 `upstream_auth`. 503은 §3과 같다.
- 시간표가 없는 상태(`not_collected`·`unlinked`·`day_unresolved`)는 200이다. 시각(`first_time`·`last_time`·`departure_time`·
  `arrival_time`)은 원문 `HHMMSS`·`HHMM`·`HH:MM[:SS]`을 `HH:MM`으로 맞춘다(모르는 형식은 원문). `stale`은 transport `stale` 또는
  `meta.source_status=stale`.
- 역 상세는 키 검사와 일반철도 거르기를 시간표와 함께 쓰고, transport 응답 가운데 앞뒤 역과 편의시설(`amenities`)만 낸다. 이웃은 `status`가
  `known`이거나 `branched`일 때만 이름이 있다. `amenities`가 없는 옛 transport면 빈 배열로 낸다. 노선 전체 순서(`stops`)는 지선이 섞여 있어 내지 않는다. 노선 순서가 없는 상태(`not_collected`·`no_data`·`not_listed`·
  `unlinked`)는 200이다. 404는 `RAIL_STATION_DETAIL_UNAVAILABLE`, reason `station_not_found`·`detail_unsupported`다.
- 이웃 역의 장소는 Map `GET /v1/features/rail-stations`에서 한 번에 찾아 1시간 보관한다(`kor-travel-map-rest-api.md` §2.5a). 찾지 못하거나
  Map이 실패하거나 0.4초 안에 답하지 않으면 이름만 낸다. 형식이 다른 시설 종류는 그것만 빼고 앞뒤 역은 그대로 낸다.

## 4. 웹 — 주유소 상세 시트

`apps/web/components/map/TransportDetailDialog.tsx`(주유소 분기). 틀(모바일 아래 시트·제목/분류·닫기·주소/전화·데이터 출처·"N시간 전
갱신"+출처 footer)은 그대로이고 내용은 transport 공개 유가 화면의 장소 상세와 같은 순서다.

1. 상표 + `FuelCertificationBadges`(전산보고·품질인증 — `true`일 때만, null/false는 그리지 않는다)
2. 유종별 현재가(Map) + `FuelProductGradeBadge`("B+ 조금 싸요", 표본 부족이면 "비교 부족")
3. 비교 유종 선택(파는 유종이 둘 이상일 때) + `FuelGradeRings` — 이 주유소 가격, 시군구·시도·전국 등급과 "평균 -11원". 링은
   `aria-hidden`이고 링마다 화면 읽기 문장("전국 10곳 중 B 평범해요. 평균 1,711원 대비 -11원, 낮은 가격부터 50%.")
4. "<시군구> 가격 분포" → `FuelDistributionDialog`(구간 막대, 이 주유소 구간 강조, 요약 문장, 같은 내용의 표)
5. 편의시설(Map) → "최근 30일 유가" `FuelPriceTrendChart`(요약 문장을 `role="img"` 이름으로, 관측값 표) — 예전 "가격 추이 보기"
   7행 목록을 대신한다. 가로축은 받은 시각까지의 30일 창 전체, 세로축 최고·최저 라벨. 관측 없는 한국 날짜가 끼면 선을 끊는다
   (transport `fuelLineValues` maxGapDays=1). **transport와 다른 점**: transport는 모든 유종을 한 그래프에 그리지만 PinVi는 고른
   비교 유종 한 줄만 그린다 — 토큰 색만으로 유종 다섯을 구분하지 않으려고. 유종은 위 "비교 유종"으로 바꾼다
6. 데이터 출처(Map)

두 요청은 `fuel_insights_available=true`일 때만 시트를 열면서 병렬로 보낸다(`lib/useFuelStationInsights.ts`). 상태: 불러오는 중 문구 →
정상 / 404 조용한 안내(재시도 없음) / 503 "다시 시도"(서버 `Retry-After`, 화면은 최대 60초 잠금, 누르면 초점을 구역 제목으로).
유종을 바꾸는 동안은 이전 링을 `aria-busy`로 남긴다. false이거나(첫 화면부터) 설정이 바뀐 직후 404 `TRANSPORT_EXPORT_DISABLED`가
오면 예전 시트 그대로다. 색은 토큰만: A=채운 success(`bg-success-text text-on-primary`, 12px 배지 AA — `success-bg` 위
`success-text`는 약 4.0:1이라 쓰지 않는다), B=ink, C=warning, D=error, 등급 없음=muted, 가격 링=primary. 분포 막대는 `muted`(비텍스트
3:1 이상). 시군구 이름은 링 아래 두 줄까지 감싸고 title로 전체를 준다. 평균과 차이가 0원이면 "평균과 같음".

## 4.2 웹 — 장소 상세 카드의 공항·역 칸

`FeatureDetailCardBody`(지도 마커·검색 → "상세보기"로 여는 상세 시트)의 전화·영업시간 아래에 `TransportPlaceInsights`가 붙는다. 틀은
다른 상세 칸(이용 안내·위키백과)과 같다 — 위 hairline + h3 제목 + 본문(`TransportInsightSection.tsx`). 칸마다 따로 강등된다: 불러오는 중
문구 → 정상 / 404·꺼짐이면 칸 전체(제목 포함)가 없다 / 503이면 "다시 시도"(서버 `Retry-After`, 화면 최대 60초 잠금, 누르면 초점을 칸
제목으로). 카드 플래그가 false거나 옛 서버(필드 없음)면 칸도 요청도 없다 — 꺼진 배포의 첫 화면은 예전 카드 그대로다.

- **시계**: 공항 칸은 30초, 역 칸은 1분 간격의 화면 시계(`lib/useNowTick.ts` — 탭이 숨으면 멈추고 다시 보이면 바로 갱신)를 쓴다.
  지난 편 접기·지금 시각 칸이 따라가고, 출도착 요청 키에 한국 날짜를 넣어 자정을 넘기면 새 날 목록을 다시 부른다. 역 시간표는 "다음
  열차"를 서버가 부른 때 계산하므로 1분마다(탭이 다시 보일 때도) 다시 부르고, 새 응답이 올 때까지 앞 응답을 남긴다(깜빡이지 않는다,
  다시 부르다 실패해도 앞 응답 유지). 다음 열차 옆에 "HH:MM 기준"(받은 시각)을 붙인다. 키가 바뀐 뒤 늦게 온 앞 장소의 응답은 버린다.
- **공항**(`AirportInsights.tsx`): 시트를 열 때 출도착·주차를 병렬로 한 번씩(`lib/useTransportPlaceInsights.ts`).
  - "오늘 운항"(`AirportFlights.tsx`): 출발·도착 두 버튼(`aria-pressed`, 한 응답 안에서 고른다 — 요청이 늘지 않는다), 열었을 때를
    기준으로 변경 시각 + 30분 유예보다 지난 편은 접고("지난 출발 n편 보기"로 펼침, `aria-expanded`) 앞으로의 편 10개 + "더 보기"
    (10개씩). 방향 버튼 숫자는 남은 편 수("출발 · 남은 12편"). 행은 한국 시각(변경이면 예정 시각에 줄을 긋고 변경 시각 — 변경 여부는
    전체 시각으로 비교, 목록 날짜가 아닌 날이면 "+1일"; 보이는 시각은 `aria-hidden`이고 화면 읽기는 "예정 hh:mm, 변경 1일 뒤 hh:mm" 한
    문장) · 상대 공항 · 편명·항공사 · 제공기관 상태 원문(결항만 error 색). 아래 "hh:mm 기준 · 출처"(목록 날짜가 오늘이 아니면 그 날짜).
  - "주차장 현황"(`AirportParking.tsx`): 합계(신선한 주차장만) · "지금 평소보다 붐빔/여유/평소와 비슷"(+ "지금 87% · 평소 75% · +12.5%p",
    같은 요일·시간대 최근 28일; `insufficient`면 숨김) · 주차장마다 "여유 n / 전체 m면 · 점유 p%" + 점유 막대(장식, ≥90 error · ≥75 warning
    · 그 밖 success 토큰) + 관측 시각(30분 넘으면 경고 문구) + 평소 대비 칩. 수집 지연(`stale`)이면 경고 한 줄.
  - "주차 통계"(`ParkingPattern.tsx`, `weekday_hour_available=false`면 없음): 요일 버튼(기본 오늘, 한국 시각) + 24칸 회색 농도 띠(공항 전체
    최소~최대 안 상대값, 진할수록 붐빔, 오늘이면 지금 시각 칸 테두리, `aria-hidden`) + 접은 "시간대별 숫자 보기" 공통 `VirtualTable`. 값은
    주차장 관측 하나당 평균 여유 면(공항 합계 아님)이라 문구에 그렇게 적는다.
- **지하철역**(`StationTimetables.tsx`): `timetable_supported` 노선만(최대 8) 다루고, 둘 이상이면 노선 버튼으로 고른다(이름이 겹칠 때만 운영기관을 붙인다). **고른 노선만**
  읽는다. 방향마다 카드 하나 — "○○행"(h4) · 다음 열차 2편("HH:MM", "N분 뒤") · "첫차 · 막차". 전체 시간표는 동작 줄의 "전체 시간표"를
  누른 뒤에만 방향마다 공통 `VirtualTable`로 그린다(시각 칸은 "출발", 도착 전용 묶음만 "도착", 서로 대신 채우지 않는다).
  `not_collected`·`unlinked`·`day_unresolved`·심야·`no_data`는 상태 안내 한 줄. `next_departures_available=false`면 "전체 시간표를
  확인해 주세요.", true인데 남은 열차가 없으면 "오늘 운행이 끝났어요.".
  받은 때는 오늘이면 "오늘 12:38 수집", 아니면 "12월 20일 수집"(한국 시간)이다. `stale`이면 "오래된 시간표"를 붙인다. 기준 기간은 transport가 정하므로 문구에 적지 않는다. "시간표 기준 예정 시각 · 실시간 아님"은 시간표를 보일 때만
  붙는다. 404면 다른 노선은 고를 수 있게 두고 "이 노선은 시간표가 없어요."를 보이며, 하나뿐인 노선이면 칸을 숨긴다. 노선 이름표,
  고른 노선 버튼, 앞뒤 역 띠는 노선 색으로 그린다(아래 표). 노선 버튼 아래에 앞뒤 역 이름을 한 줄로 보인다(`StationNeighbors.tsx`). 확인된 쪽만 보이고, 갈라지는
  쪽은 두 역을 모두 보인다. 지도에 있는 역은 누르면 같은 상세 안에서 그 역으로 바뀐다. 뒤로 가기는 앞에 보던 역으로 돌아가고 X는 상세를
  닫는다(`useStationTrail`). 보던 노선은 옮긴 역에서도 이어지고, 그 역에 없을 때만 대표 노선으로 연다. 뒤로 가면 그 역에서 마지막에
  고른 노선이 나온다. 모르거나 실패하면 줄이 없다. 시간표보다 0.5초 넘게 늦으면 그 노선을 보는 동안은 넣지 않는다(노선을 바꾸거나 상세를 다시 열면 넣는다). 옮겨 온 역은 늦어도 이 역만 있는 띠를 먼저 그리고, 오면 옆 역을 채운다. 일반철도·KTX 노선은 그리지도 부르지도 않는다. 400·422는 칸 숨김(끝없는 "다시 시도"를 만들지 않는다).
- 편의시설(`StationAmenities.tsx`)은 시간표 아래에 이어 보인다. 엘리베이터·화장실·수유실·고객센터·휠체어 충전기를 먼저 보이고 나머지는
  접는다. 승강기류의 `operation_status`가 운행하지 않는다는 값이면 "자료 기준 미운행"을 붙이고, 처음 보는 값은 표시하지 않는다. 자료 기준일은 이 역에 자료가 있는 시설 가운데 가장 이른 날이다. 이 역의 자료가 하나도 없으면 칸이 없다.
- 노선 색을 빼면 색은 토큰만, 컨트롤 44px(`min-h-11`), 390px에서 행은 `grid`·`truncate`로 감싼다. 계산은 `lib/airportInsights.ts`·`lib/stationTimetable.ts`.

### 노선 색

응답에 색이 없어 `packages/domain/src/railLineColor.ts`에 고정 목록을 둔다. 이름이 같은 다른 지역 노선(서울·부산·대구의 1호선)과 섞이지 않게
역 `identity_key`의 앞 두 칸(`운영기관|노선`)으로 찾는다. 목록에 없으면 검은색이다. 색 위의 글자는 흰색과 검은색 가운데 대비가 큰 쪽을 쓰고(4.5:1 이상),
흰 바탕과 구분이 약한 밝은 색은 테두리만 3:1까지 어둡게 한다. 확인한 날은 2026-12-23이다.

| 노선 | 참고한 곳 |
|---|---|
| 서울 1~9호선(진접선 포함), 경의중앙, 수인분당(분당선·수인선 포함), 신분당, 인천 1·2, 공항철도, 우이신설, 신림, 의정부, 에버라인, 김포골드, 경춘, 경강, 서해 | [서울시 노선명 색상표](https://news.seoul.go.kr/culture/archives/522224)(2025-05) |
| GTX-A, 자기부상, 부산 1~4호선, 대구 1~3호선, 광주 1호선, 대전 1호선 | 영어 위키백과의 노선 색 모듈([부산](https://en.wikipedia.org/wiki/Module:Adjacent_stations/Busan_Metro) 등)과 [IT위키의 노선 색 표](https://www.itwiki.kr/w/%ED%8B%80:%ED%95%9C%EA%B5%AD_%EC%B2%A0%EB%8F%84_%EB%85%B8%EC%84%A0%EC%83%89)가 같은 값이다. 공식 수치 아님 |
| 부산김해경전철, 동해선, 대경선 | 두 곳의 값이 달라 운영기관의 노선도·대표색을 따른 IT위키의 값을 쓴다. 공식 수치 아님 |

## 5. 교통 레이어 전환

- 기존 배포 이름 `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`(기본 꺼짐)와 `PINVI_KOR_TRAVEL_MAP_TRANSPORT_MAX_CONCURRENCY`(기본 16)를 유지한다. 둘 다 Transport 상태 요청에만 적용한다. 기존 export와 인증을 공유하되 회로와 동시 상한은 분리한다. 프록시 환경 변수나 리다이렉트를 따라가지 않는다.
- Transport gateway에서 Pinvi 서버에 상태 13경로와 기존 export를 허용한 뒤 상태 6종, 목록·단건·근처 묶음·가격 이력, 옛 휴게소 별칭과 저장 여행을 대조한다. 브라우저와 모바일은 서버 인증 정보를 받지 않는다.
- 서버 설정이 빠지거나 상태가 미적재면 가용하지 않은 레이어로 표시한다. 404 중 `NOT_FOUND`만 실제 항목 없음이다. 405에 한해 같은 서버의 중심별 근처 조회를 허용한다.
- 오래 관측되지 않은 주유소 목록(`/fuel-stations/unobserved`, Transport #465)은 `services/fuel_unobserved.py`가 6시간마다 읽는다. 실패하면 10분 뒤 다시 읽고, 마지막 성공에서 24시간이 지나면 버린다. Transport 저장소의 gateway 설정은 `/v1/service/transport/` 아래 경로를 이미 모두 허용하므로 따로 추가할 것은 없다. 운영에 적용됐는지는 배포할 때 확인한다. 규칙은 [`docs/api/transport.md`](../api/transport.md) "오래 관측되지 않은 주유소".
- 검증 후에만 기존 Map 경로와 수집을 종료한다. 실패하면 종료를 보류하고 이전 호환 버전 조합을 유지한다. Pinvi에는 Map 재시도 분기가 없다.
- `apps/api/tests/contract/transport-state-v1.json`은 Transport #453(오래 관측되지 않은 주유소는 #465 병합본 `7abf4b42`)의 `docs/openapi.json`에서 `/v1/service/transport/` 아래 경로와 참조하는 스키마를 추출한 소비자 시험 기준이다. 문서용 설명·예시·헤더는 제외하고 인증은 MockTransport에서 검증한다. 제공자 변경 시 실제 명세로 재대조한다.

## 6. 여객선 항구

여객선 항구의 정본은 transport다. Map은 교통 장소를 더 받지 않는다. 코드는 `clients/kor_travel_transport_ferry.py`(목록과 시간표 읽기), `services/ferry_ports.py`(메모리에 두고 찾기), `services/direct_places.py`(forest와 묶기)다. Map 모양으로 바꾸고 합치는 함수는 숲·산 장소와 같은 것(`services/forest_places.py`)을 쓴다.

- **목록**: `GET /v1/service/transport/ferry-ports`를 500곳씩 끝까지 읽어 worker 메모리에 둔다. 3시간마다 새로 읽고, 실패하면 5분 뒤 다시 읽는다. 개수가 맞지 않거나, 번호가 겹치거나, 있던 번호가 빠진 목록은 쓰지 않는다. 사용자 요청은 이 조회를 기다리지 않는다.
- **번호**: `feature_id`는 바뀌지 않는다. Map에 있던 항구는 Map 번호를 물려받고, 옛 번호(`f_…` 모양도 있다)는 `previous_feature_ids`로 찾는다. 원천에서 사라진 항구(`retired_at`)도 목록에 남아 저장된 여행에서 마지막 이름과 위치로 열린다.
- **지도**: 같은 번호는 transport 값(위치 포함)으로 바꾼다. 출발편이 없는 항구(`has_departures: false`)와 사라진 항구는 Map이 주더라도 지도에 보이지 않는다. 아직 받지 못한 곳(`null`)은 보인다. 넓은 지도에서는 `unclustered_category_groups=06060000`으로 고를 때만 하나씩 나온다.
- **검색**: Map 결과는 그대로 두고, Map에 없는 항구를 이름으로 찾아 더한다. 출발편이 없는 항구도 나오지만 뒤에 둔다. 사라진 항구는 더하지 않는다.
- **이름**: Map이 저장한 이름과 같은 규칙으로 만든다. "백령도"는 "백령도 여객선터미널"이고, 항·터미널·선착장·포구·부두·나루로 끝나면 그대로다. 밑줄은 띄어쓰기로 바꾼다.
- **시간표**: 상세를 열 때 `GET /v1/service/transport/ferry-ports/{port_key}/timetable`을 읽고 5분 동안 둔다. 화면 규칙은 [`docs/api/transport.md`](../api/transport.md)에 있다.
- **결항**: 시간표에 붙어 오는 운항예보(`forecast_status`, `forecast_reason`)를 쓴다. transport가 예보와 확실히 이은 편에만 값이 있다. 옛 transport는 이 값을 주지 않고, 그때 화면은 어느 배에도 결항을 표시하지 않는다. PinVi가 먼저 배포돼도 된다.
- **막혔을 때**: 마지막 목록을 계속 쓴다. 다시 뜬 뒤 한 번도 읽지 못했으면 Map에 묻고, Map도 모르는 번호는 "없음"이 아니라 "확인하지 못함"이다. transport가 이 경로(404)나 `feature_id`를 아직 주지 않으면 장애로 보지 않고 항구도 Map의 것을 그대로 쓴다.

계약 사본(`transport-state-v1.json`)의 항구 두 경로는 transport #476의 `b9ff4265`에서 옮겼다. 병합된 뒤 최종 커밋과 다시 대조한다. 시간표의 예보 필드는 transport #481의 `18316cdd`에서 옮겼다.
