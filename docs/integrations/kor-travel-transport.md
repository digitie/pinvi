# kor-travel-transport service export — 장소 상세 직접 읽기 (ADR-086)

PinVi **서버**가 kor-travel-transport의 token 보호 service export(`/v1/service/exports/*`)를 Map을 거치지 않고
직접 읽는다. 결정은 [ADR-086](../decisions.md)(Map 쪽 짝은 kor-travel-map ADR-135)이고, 이 문서는 그 결정 위의
연결 세부(설정·client·오류 매핑·화면)다. 지도 레이어·마커·주유소 현재가·편의시설은 지금처럼 Map에서 읽는다(ADR-076).

첫 적용은 주유소 상세 시트(가격 등급·지역 비교·시군구 분포·30일 이력)다. 공항(운항·주차 현황·통계)과 지하철역
시간표 export가 같은 client에 메서드로 붙는다.

## 1. 설정

| 환경 변수 | 뜻 |
| --- | --- |
| `PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL` | transport API origin(운영은 transport API gateway). 비우면 기능 꺼짐 |
| `PINVI_KOR_TRAVEL_TRANSPORT_SERVICE_TOKEN` | `X-Kor-Travel-Transport-Service-Token` 값. 비우면 기능 꺼짐. 공백 금지, Map·VWorld 자격증명과 달라야 한다(기동 검증) |

- 운영 값은 Manager compose가 pinvi-api 블록에 넣는다(Manager #670). 저장소 `infra/docker-compose.app.yml`은 같은 이름을
  그대로 넘긴다(기본 빈 값 = 꺼짐).
- 토큰은 **서버에만** 둔다. 브라우저·앱 응답·로그에 싣지 않는다(API 호출 로그는 URL만 남긴다).
- 운영 transport gateway는 export 경로를 접속 주소 allowlist(`TRANSPORT_EXPORT_CONSUMER_CIDR`)로도 막는다 — PinVi 호스트가
  그 안에 있어야 한다. 밖이면 gateway 403 → PinVi 503 `upstream_auth`.

## 2. client — `apps/api/app/clients/kor_travel_transport.py`

- `KorTravelTransportClient(http, service_token=…)` — httpx client 1개, lifespan이 만든다(`kor_travel_transport_client_lifespan`).
  설정이 없으면 client를 만들지 않고 dependency(`get_optional_kor_travel_transport_client`)가 `None`이다.
- 공통 전송 `_get_export(path, params=, read_timeout=)`: 재시도 0회, connect 2초, read는 export마다(가격 분포 30초 — transport
  권장, 가격 이력 10초). worker당 동시 4건(운영 gateway export 상한 6을 Map과 나눈다) — 꽉 차면 기다리지 않고
  `BULKHEAD_FULL`. 연결 실패·timeout·code 없는 5xx가 이어지면 회로를 연다(`_resilience.TransportCircuit`). code 있는 503은
  연결 장애가 아니라 회로를 열지 않는다.
- 성공 본문만 process-local TTL 캐시(5분, 512개). 키는 export + uni_id(+ 유종). 404·503은 캐시하지 않는다.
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
섞이지 않게 `opinet/` 아래에 둔다. 계약 정본: transport `docs/service-fuel-station-detail.md`(PR #322). 엔드포인트 표는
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
| 이력 404 | 404 `FUEL_STATION_HISTORY_NOT_FOUND` |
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
5. 편의시설(Map) → "최근 30일 유가" `FuelPriceTrendChart`(고른 유종 선 그래프, 요약 문장을 `role="img"` 이름으로, 관측값 표) —
   예전 "가격 추이 보기" 7행 목록을 대신한다
6. 데이터 출처(Map)

두 요청은 시트를 열 때 병렬로 보낸다(`lib/useFuelStationInsights.ts`). 상태: 불러오는 중 문구 → 정상 / 404 조용한 안내(재시도 없음) /
503 "다시 시도"(서버 `Retry-After`, 화면은 최대 60초 잠금). `TRANSPORT_EXPORT_DISABLED`이거나 Map 응답에 `natural_key`가 없으면
예전 시트 그대로다. 색은 토큰만: A=success, B=ink, C=warning, D=error, 등급 없음=muted, 가격 링=primary.

## 5. 남은 것

- transport PR #322(price-distribution export) 배포 + Manager #670 운영 배선 + gateway allowlist 뒤 live NEAR-005·NEAR-045.
- 켜진 배포에서 검증되면 Map 경유 가격 추이(`/transport/fuel-stations/{feature_id}/price-history`, 꺼짐 폴백)를 끊는다(ADR-086 결과).
- 공항 운항·주차, 지하철역 시간표 export를 같은 client에 붙인다.
