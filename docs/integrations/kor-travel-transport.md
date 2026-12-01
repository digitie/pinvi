# kor-travel-transport service export — 장소 상세 직접 읽기 (ADR-086)

PinVi **서버**가 kor-travel-transport의 token 보호 service export(`/v1/service/exports/*`)를 Map을 거치지 않고
직접 읽는다. 결정은 [ADR-086](../decisions.md)(Map 쪽 짝은 kor-travel-map ADR-135)이고, 이 문서는 그 결정 위의
연결 세부(설정·client·오류 매핑·화면)다. 지도 레이어·마커·주유소 현재가·편의시설은 지금처럼 Map에서 읽는다(ADR-076).

첫 적용은 주유소 상세 시트(가격 등급·지역 비교·시군구 분포·30일 이력)다. 공항(운항·주차 현황·통계)과 지하철역
시간표 export가 같은 client에 메서드로 붙는다.

## 1. 설정

| 환경 변수 | 뜻 |
| --- | --- |
| `PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL` | transport API origin(운영은 transport API gateway). `http://`·`https://`만(기동 검증). 비우면 기능 꺼짐 |
| `PINVI_KOR_TRAVEL_TRANSPORT_SERVICE_TOKEN` | `X-Kor-Travel-Transport-Service-Token` 값. 비거나 공백뿐이면 기능 꺼짐. 중간 공백 금지, Map·VWorld·geo 자격증명과 달라야 한다(기동 검증) |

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
- 공통 전송 `_get_export(path, params=, read_timeout=)`: 재시도 0회, connect 2초, read는 export마다(가격 분포 30초 — transport
  권장, 가격 이력 10초). worker당 동시 4건(운영 gateway export 상한 6을 Map과 나눈다) — 꽉 차면 1.5초까지 자리를 기다리고
  그래도 없으면 `BULKHEAD_FULL`(두 사용자가 식은 cache에서 동시에 시트를 열어도 바로 503이 되지 않게). 연결 실패·timeout·code 없는 5xx가 이어지면 회로를 연다(`_resilience.TransportCircuit`). code 있는 503은
  연결 장애가 아니라 회로를 열지 않는다.
- 성공 본문만 process-local TTL 캐시(5분, 512개). 키는 export + uni_id(+ 유종). 404·503은 캐시하지 않는다. 넣을 때와 꺼낼
  때 모두 사본이라 호출자가 본문을 고쳐도 캐시가 오염되지 않는다.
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

키는 Map 주유소 상세의 `natural_key`(오피넷 uni_id, `FuelStationItem.natural_key`로 통과)다. Map feature_id 경로와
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
| 설정 없음 | 404 `TRANSPORT_EXPORT_DISABLED` — 웹은 예전 시트(Map 경유 "가격 추이 보기")로 남는다 |
| 분포 404 `STATION_NOT_FOUND`·`STATION_REGION_UNKNOWN`·`STATION_NOT_PRICED` | 404 `FUEL_STATION_COMPARISON_UNAVAILABLE`, `details.reason` = 소문자 code |
| 분포 code 없는 404 | 503 `TRANSPORT_EXPORT_UNAVAILABLE` `upstream_auth`(이 경로의 주유소 404는 모두 code가 있다) |
| 이력 404 | 404 `FUEL_STATION_HISTORY_NOT_FOUND`(code 없는 404는 모르는 주유소 **또는** 인증 거절이라 경고 로그를 남긴다) |
| 503 `EXPORT_NO_PUBLISHED_STATISTICS`·`EXPORT_NO_HISTORY`·`EXPORT_QUERY_TIMEOUT`·`EXPORT_BUSY`·`TRANSIENT_DB` | 503 `TRANSPORT_EXPORT_UNAVAILABLE`, `details.reason` = `no_published_statistics`·`no_history`·`query_timeout`·`busy`·`transient_db`, `Retry-After` 그대로 |
| 인증·timeout·연결·계약 어긋남·동시 상한·회로 열림 | 503 같은 code, reason `upstream_auth`·`upstream_timeout`·`upstream_unavailable`·`upstream_contract`·`busy` |
| 잘못된 `product_code`(다섯 값 밖)·uni_id 형식 | 422(transport를 부르지 않는다) |

응답은 transport 본문을 투영한다(읽는 필드만, `extra="ignore"`). transport 내부 정수 id(`distribution.station.station_id`)는 싣지
않는다. `meta.source_status=stale`은 `stale: true`, 이력의 `has_more`는 `truncated`.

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

## 5. 남은 것

- transport PR #322(price-distribution export) 배포 + Manager #670 운영 배선 + gateway allowlist 뒤 live NEAR-005·NEAR-045.
- 켜진 배포에서 검증되면 Map 경유 가격 추이(`/transport/fuel-stations/{feature_id}/price-history`, 꺼짐 폴백)를 끊는다(ADR-086 결과).
- 공항 운항·주차, 지하철역 시간표 export를 같은 client에 붙인다.
