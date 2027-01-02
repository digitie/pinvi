# kor-travel-weather 연동 (날씨 소스 이관 설계)

## 현재 계약(ADR-087, #946)

장소·관리자 카드는 화면이 넘긴 lat/lon, 여행·공유·일일 안내는 저장 좌표를 사용한다. 서버에 PINVI_KOR_TRAVEL_WEATHER_BASE_URL과 PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN을 설정한다. 브라우저에는 서비스 자격을 전달하지 않는다.
Weather #416의 /v1/service/weather 아래 resolve, resolve/batch, locations/batch, markers를 사용한다. 일괄 해석은 50개씩 순서와 좌표를 확인하고, 미해석만 20→50→100 km로 확장한다. 지도는 별도 표시 설정을 따른다. 지역 특보 발송은 공개 Weather 경로를 유지한다.
산불위험예보는 공개 경로 `/v1/weather/wildfire-risk?bjd_code=`를 시군구 다섯 자리로 부르고 30분 기억한다. 기상특보 수집이 끊겼는지는 `/v1/weather/alert-events`의 `last_success_at`을 5분마다 읽어 판단한다([설계](../design/new-source-data.md)).
Map 날씨 플래그와 해석 작업은 폐기했다. 아래는 이관 이력이며 현재 호출 방법은 docs/api의 features·trips·admin·weather를 따른다.

## 이관 이력

> Weather #394부터 공개·서비스 상세 테스트는 전체 명세 한 벌과 `tests/unit/_kor_travel_weather_snapshot.py`의 핀을 공유한다. 지역명과 특보 범위 확인 여부는 선택 필드로 인식한다.

Pinvi 날씨 데이터 소스를 `kor-travel-map`에서 **`kor-travel-weather`**로 옮기는 설계
정본이다. 결정 근거는 ADR-068, 실행 순서는
[`docs/execplan/t-359-weather-source-cutover.md`](../execplan/t-359-weather-source-cutover.md)에
있다.

> **현재 상태(2026-09-18)**: **이관 완료.** T-362(단건 feature weather) → T-363(trip
> view) → T-364(admin weather-values) → T-365(flag 삭제 + 구 `kor-travel-map` 날씨
> 경로 완전 제거)까지 순서대로 구현·머지됐다. `kor-travel-weather`가 이제 **유일한**
> 날씨 소스이고, `kor-travel-map`에는 날씨 관련 코드가 전혀 남아있지 않다(구
> `feature_weather`/`get_weather_batch` client 메서드, 3개 flag 모두 삭제). **G-1
> (KMA 전국 커버리지)은 원래 기준을 충족하지 못한 채(부분 커버리지 ~9%, §1.2)
> 사용자 결정(2026-09-18)으로 영구 수용하고 진행했다** — 상용 provider 표시는
> G-2(T-366, 처리방침 갱신)로 이미 법적으로 해소됐으므로 막을 이유가 없어졌다.
> G-3(보존 요구)은 **2026-10-13 소유자 결정으로 15일 → 7일**로 바뀌었다(ADR-073,
> §4.2) — `kor-travel-weather` 보존이 16일에서 7일로 줄었다. T-367의 retention-horizon
> guard가 6일 임계(보존 7일에 하루 여유)로 계속 감시한다. T-368(지도 마커)은 별도 flag(`..._map_markers_enabled`,
> 기본 off)로 이 cutover와 독립적으로 존재한다.
> **운영 호스트(Track 2, 2026-10-15 갱신)**: `kor-travel-weather`는 **odroid `192.168.1.13:12201`**에서
> 돈다(포트는 소유자 통일로 14101 → 12201; n150 `14101`은 없다). Pinvi는 base URL을 Manager compose
> 기본값으로 받으며 ETL **과 pinvi-api** 두 블록 모두 주입된다(Manager #476) — §8. Pinvi ADR-074는
> 부분 구현 상태다(T-374 회로차단은 `feat/track2-weather-odroid`).
> **Map 경유 읽기(2026-10-24, Pinvi ADR-077)**: kor-travel-map이 weather를 Valkey 상태로 다시 내기 시작했다(Map
> ADR-114 W7 `/v1/service/weather/*` — ADR-105의 PG weather feature와 다른 표면). `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED`(기본 off)를
> 켜면 카드·trip·지도 marker의 관측·예보를 Map에서 읽고, 특보만 이 서비스를 직접 부른다. #675 보완으로 Admin weather-values도 같은 설정을 따른다 — §9.

---

## 0. 한눈에 — 이 이관의 실제 모양

| 축               | 현재 (`kor-travel-map`)                      | 이관 후 (`kor-travel-weather`)                                   |
| ---------------- | -------------------------------------------- | ---------------------------------------------------------------- |
| 키               | `feature_id`                                 | `location_id` (문자열, 서비스 고유)                              |
| 좌표→날씨 해석   | 생산자가 spatial KNN으로 anchor feature 선택 | **소비자(Pinvi)가** `/v1/weather/resolve`로 해석 후 캐시         |
| Trip 조회        | `POST /v1/features/weather/batch` **1회**    | location별 fanout (`/markers` 1회 + location당 `/forecast` 1회)  |
| 인증             | ServiceToken 필수                            | 내부 서비스 읽기 토큰 (T524)                                        |
| 카드 dedupe      | 서버 계산 `card_key` (anchor bundle ordinal) | **`location_id`가 곧 dedupe 키**                                 |
| 보존             | 3년 immutable                                | **7일**(2026-10-13 소유자 결정, ADR-073 — 16일에서 축소), 가드 임계 6일(하루 여유), T-367 guard가 감시 |
| 기상청(KMA) 예보 | 전국 격자 자동 생성                          | **128/1,432 location(~9%, 수도권·강원 위주)** — §1.2, G-1은 이 부분 상태로 영구 수용 |

**한 줄 요약(2026-09-18 갱신)**: 이관은 완료됐다. G-2(처리방침)는 T-366으로 해소,
G-3(보존)은 2026-10-13부터 7일 기준(ADR-073), **G-1(전국 커버리지)만 원래 기준 미달**이며
사용자 결정으로 그 상태 그대로 cutover했다(§7-4).

---

## 1. 이관 준비 상태 실측 (2026-09-17)

설계 판단을 문서 주장이 아니라 **운영 인스턴스 실측**으로 세웠다. 대상은
`https://weather-api.digitie.mywire.org` (`/version` → `git_commit: 3411ecc`, 로컬
`main` HEAD와 동일).

### 1.1 갖춰진 것

- 서비스는 **운영 중이고 살아 있다**. 141 커밋, 최신 2026-09-16.
- 카탈로그 **1,430개 location**. 실제 관광지 기준 최근접 앵커 거리는 충분히 가깝다:

  | POI             | 최근접 앵커    |   거리 | 종류     |
  | --------------- | -------------- | -----: | -------- |
  | 부산 해운대     | 해운대해수욕장 | 0.1 km | khoa     |
  | 울릉도 도동     | 울릉읍         | 0.4 km | airkorea |
  | 여수 오동도     | 덕충동         | 1.0 km | airkorea |
  | 전주 한옥마을   | 노송동         | 1.6 km | airkorea |
  | 제주 성산일출봉 | 성산읍         | 3.0 km | airkorea |
  | 안동 하회마을   | 예천군         | 5.8 km | airkorea |
  | 설악산 소공원   | 청정넷 0441    | 7.7 km | krforest |

  → **공간 커버리지는 문제가 아니다.**

- 대기질(AirKorea `PM10`/`PM25`/`KHAI` 등) 673개 측정소 — 현재 Pinvi 미세먼지 표시와
  **동등 이상**.
- 해양(KHOA 49) · 산악(krforest 520) · 휴게소(krex 187).
- `{data, meta}` envelope, RFC7807 오류, `X-Request-ID` 왕복 — Pinvi client 관례와 호환.

### 1.2 **차단 사유 — 기상청(KMA) 전국 커버리지 부재**

```
전체 location                 1,430
KMA 격자 앵커(nx/ny 보유)          1   ← e2e-seoul "서울 운영 테스트"
  airkorea 673 / krforest 520 / krex 187 / khoa 49 / e2e 1
```

전국에 **KMA 격자 앵커가 단 하나**이며 그나마 이름이 "서울 운영 테스트"인 픽스처다.
실제 결과:

- 서울시청 `/resolve` → 대표 location은 `airkorea-station-5852754068ed`(중구),
  KMA 단기예보 1,415행은 **다른 location(`e2e-seoul`)**에서 온다.
- 부산 해운대 최근접 앵커(`khoa-BCH001`) `/latest` → `weatherapi` 149행 +
  `openweathermap` 48행. **KMA 행 0건.**

즉 지금 이관하면 전국 대부분 지점에서 **기상청 공식 예보가 아니라 상용 API 예보**
(OpenWeatherMap/WeatherAPI/wttr.in/Open-Meteo)를 표시하게 된다. 한국 여행 앱에서
기상청은 사용자가 기대하는 권위 출처이므로 이는 조용히 넘길 변경이 아니다.

`kor-travel-map`은 POI 좌표에서 `(nx, ny)` 격자를 유도해 격자마다 weather-kind
Feature를 자동 생성한다(`providers/kma.py grid_to_weather_bundle`). `kor-travel-weather`에는
그 자동 provisioning이 아직 없다.

> **게이트 G-1**: `kor-travel-weather`가 요청 좌표에 대해 KMA 격자 앵커를 생성·수집하기
> 전에는 cutover하지 않는다. 이 작업은 `kor-travel-weather` 저장소 소관이며 Pinvi가
> 대신 구현하지 않는다(금지룰 3: provider 원천 변환은 Pinvi 밖).
>
> **→ 2026-09-18 사용자 결정으로 오버라이드**: 재실측 결과 128/1,432(~9%)에서 더는
> 개선되지 않을 것으로 판단해("g1은 더 개선 불가") 이 게이트를 원래 기준(전국)으로
> 통과시키길 기다리지 않고 T-365를 진행했다. `kor-travel-weather` 저장소 쪽 KMA
> anchor 확장이 나중에 진행되면 자동으로 커버리지가 넓어진다(Pinvi 쪽 추가 작업 불필요).

**🟡 2026-09-18 재실측 — 진행 중, 아직 미완료.** N150 `kor-travel-weather-db-1`
직접 조회(`weather_locations` 테이블):

```
전체 location                  1,432
KMA 격자 앵커(nx is not null)     128   (2026-09-17 대비 1 → 128, 128배 증가)
```

`nx`/`ny`가 새로 채워진 128개는 새 location이 아니라 **기존 AirKorea/KHOA
측정소에 KMA 격자 좌표를 소급 부여**한 것이다(`region_code` 컬럼에 담긴 주소를
보면 경기·강원 지역에 집중돼 있다). 서울시청 `/resolve`는 이제 KMA 단기예보
490행을 받는다(2026-09-17에는 다른 location에서만 왔다) — **하지만** 부산
해운대(`khoa-BCH001`)는 여전히 `source_locations`가 자기 자신 하나뿐이고 KMA
행 **0건**이다. 즉 **수도권/강원 일부는 뚫렸지만 전국 커버리지는 아직 아니다**
(128/1,432 ≈ 9%). 경상·전라·충청·제주는 표본 확인 결과 여전히 커버리지가 없다.
**게이트 G-1은 부분 진행 — "임의 좌표"라는 원래 기준으로는 아직 통과하지
못한다.** 이 상태로 영구 고정될 것으로 판단해(사용자 결정, §7-4) T-365를
진행했다 — 더 이상 T-365 착수 전 재검증을 기다리지 않는다.

### 1.2b **차단 사유 2 — 개인정보 처리방침이 사실과 어긋나게 된다 (게이트 G-2)**

`docs/compliance/data-policy.md`는 현재 이렇게 선언한다.

- 날씨 출처 = **기상청**
- 제공 provider가 전부 국내 정부/공공기관이므로 **"국외 이전 의무 발생 안 함"**

G-1이 풀리기 전 상태에서 이관하면 대부분 지점의 날씨가 OpenWeatherMap·WeatherAPI·
wttr.in·Open-Meteo — **국외 사업자**에서 온다. 위 두 문장이 즉시 거짓이 된다.

> **게이트 G-2**: 처리방침·위탁 목록 갱신과 국외 이전 판단을 마치기 전에는 비KMA
> provider 값을 사용자에게 **표시하지 않는다.** 이는 UX 판단이 아니라 법적 의무이며,
> §7-2의 "상용 provider 표시 허용 여부"는 그 판단이 끝난 뒤에야 열리는 질문이다.

### 1.3 그 밖의 실측 제약

- **`/resolve` 응답 3,121,446 bytes (3.1 MB), 1.9초.** 매 조회 경로에 둘 수 없다 —
  **좌표 해석 1회용(discovery)**으로만 쓰고 결과를 캐시한다.
- **ETag/Cache-Control 없음, rate limit 없음.** 캐시는 전적으로 Pinvi 책임이다.
- **보존 기본 2일**(`KOR_TRAVEL_WEATHER_RETENTION_DAYS=2`, `known_at` day partition
  통째 drop). 3년 immutable인 현재 소스와 근본적으로 다르다 → §4.2에서 **15일로 연장
  (C)**하기로 결정했고 게이트 G-3으로 건다. **2026-10-13 소유자 결정으로 보존은 7일,
  T-367 가드 임계는 하루 여유를 둔 6일이다(ADR-073, §4.2).**
- **일출/일몰(KASI) 없음.** 해당 기능은 Pinvi 자체 ETL 소유이므로 이관 영향 없다
  (ADR-055, `app.trip_day_rise_sets`).
- CORS 허용 목록에 Pinvi 브라우저 origin이 없다 → **서버 간 호출만** 한다(현재
  구조와 동일하므로 추가 작업 없음).

---

## 2. 서비스 계약 요약

정본은 `kor-travel-weather`의 `packages/kor-travel-weather-api/openapi.json`
(OpenAPI 3.1)이다. **DTO를 손으로 옮겨 적지 않고 그 문서에서 생성**한다.

### 2.1 Pinvi가 쓰는 엔드포인트

| 용도                       | 호출                                                       | 비용               |
| -------------------------- | ---------------------------------------------------------- | ------------------ |
| 좌표 → location 해석 (1회) | `GET /v1/weather/resolve?lat=&lon=&radius_km=`             | **3.1 MB / 1.9 s** |
| 다지점 현재값 + 특보       | `GET /v1/weather/markers?location_id=…` (≤500)             | ~2 KB/지점         |
| 단일 지점 현재값           | `GET /v1/weather/locations/{id}/latest?limit=`             | ~8 KB              |
| 단일 지점 예보 구간        | `GET /v1/weather/locations/{id}/forecast?from=&to=&limit=` | 구간 비례          |

- `radius_km` 기본 100(과도) / 최대 500. Pinvi는 **명시적으로 좁혀** 보낸다(§3.2).
- `/markers`는 `latest` + `alerts`만 준다 — **예보 없음**.
- `/forecast`는 `from` 없이 부르면 가장 오래된 행부터 연다 → **항상 `from` 필수**.
- 좌표 범위 검증: `lat 33..43`, `lon 124..132` 밖은 422.

### 2.2 사실 DTO — `WeatherValueOut`

Pinvi 현재 `WeatherMetric`과 **거의 1:1**이다. 이관이 쉬운 유일한 축이다.

| `WeatherValueOut`                                                                                      | Pinvi `WeatherMetric` | 비고                                                     |
| ------------------------------------------------------------------------------------------------------ | --------------------- | -------------------------------------------------------- |
| `forecast_style`                                                                                       | `forecast_style`      | 동일 어휘 (`nowcast\|ultra_short\|short\|mid\|observed`) |
| `metric_key` / `metric_name`                                                                           | 동일                  |                                                          |
| `timeline_bucket`                                                                                      | 동일                  |                                                          |
| `value_number` / `value_text` / `unit` / `severity`                                                    | 동일                  | 정확히 하나만 non-null                                   |
| `issued_at` / `valid_at` / `valid_from` / `valid_until` / `observed_at`                                | 동일                  |                                                          |
| `provider` / `weather_domain`                                                                          | 동일                  |                                                          |
| `target_at`(필수) / `known_at`(nullable)                                                               | Pinvi 측 없음         | §4.2                                                     |
| `dataset_key`, `normalization_version`, `collected_at`, `source_record_key`, `value_id`, `location_id` | 없음                  | Admin 표면에서만 노출                                    |

`advisory`/`index`는 `kor-travel-weather`의 `forecast_style`에 없다. 특보는 별도
`alerts[]` 배열 + `weather_domain="weather_alert"` + `metric_key="ALERT"` +
`severity ∈ {warning, watch, advisory}`로 온다 → Pinvi는 이를 `forecast_style="advisory"`로
**투영 계층에서** 정규화한다.

### 2.3 metric 어휘가 둘이다 (신규 부담)

한 `location_id`에 5개 이상 provider의 사실이 **동시에** 담기며 어휘가 다르다.

- KMA 계열: `T1H TMP TMN TMX T3H REH POP WSD VEC RN1 PCP SNO PTY SKY LGT`
- 상용 계열: `TEMP FEELS_LIKE HUMIDITY PRESSURE WIND_SPEED WIND_DIRECTION PRECIP
PRECIP_PROB CLOUD_COVER VISIBILITY UV_INDEX WEATHER_CODE`
- AirKorea: `PM10 PM25 O3 NO2 SO2 CO KHAI`

**단위는 provider마다 다르다 — `unit` 필드를 반드시 읽고 가정하지 않는다.**
현재 `kor-travel-map`은 단일 어휘로 정규화해서 주므로, 이 매핑은 Pinvi가 **새로 지는
책임**이다.

> 금지룰 정합: 이는 provider _원천(raw)_ → DTO 변환이 아니라, 이미 정규화된
> `WeatherValueOut` 두 어휘를 Pinvi **표시 계층**에서 통합하는 작업이다. 원천 파싱은
> 여전히 `kor-travel-weather`가 한다. (§6-A에 이 경계를 테스트로 고정한다.)

### 2.4 provider 선택 정책이 필요하다

같은 `(location_id, metric, target_at)`에 여러 provider가 값을 준다. 현재는
`kor-travel-map`이 tier 규칙으로 하나를 골라줬다. 이관 후에는 Pinvi가 고른다.

**정책(제안)**: `python-kma-api` > `python-airkorea-api`(대기질 전용) > 상용
(`openweathermap` > `weatherapi` > `open_meteo` > `wttr_in`). 동률이면 `known_at` 최신.
이 우선순위는 코드 상수 하나에 두고 **테스트로 고정**한다.

---

## 3. Pinvi 소비 설계

### 3.1 공개 계약 — 경로·셰입은 유지, 예외 셋은 명시한다

Pinvi가 web/mobile에 노출하는 표면의 **경로와 응답 셰입**은 유지한다.

- `GET /features/{feature_id}/weather` → `FeatureWeatherCard`
- `TripViewDay.weather_by_feature_id` (6-상태 union) + `weather_cards`
- `GET /admin/features/{feature_id}/weather-values`

소비자에게 `location_id`를 노출하지 않는다. 즉 **`feature_id` ↔ `location_id` 해석은
Pinvi API 내부에 가둔다.** 되돌리기가 서버 한쪽에서 끝난다.

다만 "변경 0"이라고 적으면 거짓이 된다. **바뀌는 것 셋을 여기 못박는다.**

#### (1) `?asof=` 의미가 좁아진다 — 승계 엔드포인트가 없다

현재 `GET /features/{id}/weather?asof=`는 map의 `/weather/snapshot`
(`target_at` + `known_at`)으로 라우팅된다. **`kor-travel-weather`에는 시점 조회
엔드포인트가 없고**(§2.1) 보존이 2일이라, `target_at`이 과거인 조회는 T-366 스냅샷이
붙기 전까지 `no_data`가 된다.

경로와 파라미터는 남지만 **동작 범위가 줄어드는 공개 계약 변경**이다. 조용히 넘기지
않고 `docs/api/features.md` §2.3에 함께 반영한다.

#### (2) Admin weather-values는 셰입이 바뀐다 — 유지 불가

`AdminFeatureWeatherMetric`은 공개 metric에 **필수·non-null 4개**를 더한다
(`apps/api/app/schemas/admin.py`, `packages/schemas/src/admin.ts` 양쪽 동일).

| 필드                            | `kor-travel-weather` 대응                      |
| ------------------------------- | ---------------------------------------------- |
| `dataset_key` (str)             | ✅ 있음                                        |
| `known_at` (datetime, non-null) | ⚠️ **nullable**                                |
| `provider_dataset_id` (int)     | ❌ **없음** — map의 정수 dataset registry 소유 |
| `dataset_display_name` (str)    | ❌ **없음**                                    |

→ 세 필드를 nullable로 넓히고 Pydantic·Zod·Admin 테이블 렌더러
(`FeatureDetailSubpage.tsx`)를 함께 고친다. **없는 값을 지어내 채우지 않는다** —
provenance 표면에서 거짓 lineage는 금지다. (T-364)

#### (3) web 분류기가 상용 어휘를 인식하지 못한다

`TripWeatherSummary.tsx`의 `WEATHER_LABELS`·`WEATHER_RE`·`DUST_RE`는 **KMA 코드 전용**
이다. `TEMP`/`FEELS_LIKE`/`HUMIDITY`/`PRESSURE`/`WIND_SPEED`/`WIND_DIRECTION`/
`PRECIP`/`PRECIP_PROB`/`CLOUD_COVER`/`VISIBILITY`/`UV_INDEX`/`WEATHER_CODE`와 AirKorea의
`O3`/`NO2`/`SO2`/`CO`는 **어느 정규식에도 걸리지 않아 카드에서 조용히 사라진다.**

두 선택지 중 하나를 택한다.

- **(권장, 채택됨) 서버에서 metric key를 정규화**해 클라이언트에 KMA 어휘로 내려보낸다.
  클라이언트 변경이 0으로 유지되고 분류기 중복도 사라진다.
- 클라이언트 분류기를 상용 어휘까지 확장한다. 변경 면이 web + 테스트로 번진다.

**T-362에서 서버 정규화를 채택했다** (`apps/api/app/services/weather_card.py`
`_normalize_metric`). **단, 완전하지 않다** — 단위 체계가 다르거나 1:1 대응이 없는
것(`CLOUD_COVER`/`VISIBILITY`/`UV_INDEX`/`WEATHER_CODE`, AirKorea `O3`/`NO2`/`SO2`/
`CO`)은 안전하게 매핑할 방법이 없어 **원래 값 그대로 통과**한다 — 잘못된 값을
보여주는 것보다 클라이언트가 인식 못해 카드에서 빠지는 편이 안전하다는 판단이다.
안전하게 정규화되는 것: `TEMP→T1H`(관측)/`TMP`(예보), `HUMIDITY→REH`,
`WIND_SPEED→WSD`(단위가 `km/h`면 `m/s`로 변환), `WIND_DIRECTION→VEC`,
`PRECIP_PROB→POP`, `PRECIP→RN1`(초단기)/`PCP`. 이걸로 "web 변경 0"이 **성립한다**
— `TripWeatherSummary.tsx`/`FeatureMapView.tsx` 어느 쪽도 고치지 않았다.

### 3.2 feature → location 해석과 캐시 (신규)

`/resolve`가 3.1 MB이므로 POI마다 매번 부를 수 없다. 해석 결과를 Pinvi가 소유한다.

```
app.weather_location_links
  feature_id        text PK        -- Pinvi가 아는 feature 식별자
  location_id       text NOT NULL  -- kor-travel-weather canonical key
  source_location_ids text[]       -- 번들 구성원 전체 (§3.3 — 대표 1개로 부족)
  lat, lon          double precision
  distance_km       double precision
  measurement_point jsonb          -- station 표시용 (allow-list된 공개 필드)
  resolved_at       timestamptz
  stale             boolean DEFAULT false
```

- 해석은 **좌표 기준**이므로 feature 좌표가 바뀌면 `stale=true`로 표시하고 재해석한다.
- `radius_km`는 기본 100이 아니라 **20**으로 보내고, 미스 시 50 → 100으로 단계 확대한다.
  (§1.1 실측상 20 km면 표본 전부 적중한다.)
- 해석 실패(반경 내 앵커 없음)는 장애가 아니라 `no_data`다.

### 3.3 **함정 — 대표 `location` 하나로는 부족하다**

실측(§1.2)에서 드러난 사실이다. `/resolve`의 `data.location`은 대표 1개지만, 실제
사실은 `data.source_locations`에 걸쳐 있다. 서울시청 예에서 KMA 예보는 대표
location이 **아닌** 쪽에 있었고, 대표 location만 `/locations/{id}/forecast`로 부르면
`openweathermap`만 돌아온다.

→ **`source_location_ids`를 통째로 캐시하고, 조회 시 그 집합 전체를 합친다.**
이것을 놓치면 "이관했더니 기상청 예보가 사라졌다"가 **조용히** 발생한다. 회귀
테스트로 고정한다(§6-B).

### 3.4 Trip view 호출 계획

현재는 `POST /features/weather/batch` **1회**다. 이관 후에는:

```
1) trip의 POI 좌표 → weather_location_links 조회 (캐시 히트)
2) 미해석 좌표만 /resolve (보통 0건, 신규 POI에서만 발생)
3) 고유 location 집합 L 계산  (POI N개 → 보통 L은 5~20)
4) GET /markers?location_id=… (|L| ≤ 500)              — 현재값 + 특보, 1회
5) location마다 GET /forecast?from=여행시작&to=여행종료  — |L|회, 병렬
6) location_id로 카드 구성 → feature_id로 투영
```

- **`card_key := location_id`**. 같은 location에 걸린 여러 POI가 자연히 한 카드를
  공유하므로 현재의 `weather_cards` 파티션 불변식(Pydantic + Zod 이중 검증)을
  **그대로** 만족한다. 이 축은 오히려 단순해진다.
- 여행 전 구간을 `from`/`to` 한 번으로 덮으므로 **날짜 fanout은 없다**(location fanout만).
- 전체 예산은 현재와 같이 **view당 10초**, 동시성 상한을 두고 부모 취소를 전파한다.
- 부분 실패는 추측하지 않는다 — 미결 location의 weather는 `unavailable`.

> **2026-09-17 방향 전환 — feature batch 파이프라인과 완전히 분리한다(T-363 구현
> 중 사용자 결정).** 위 1)의 "trip의 POI 좌표"는 `kor_travel_map.get_features`
> feature batch가 이번 요청에서 돌려준 좌표가 **아니라**, POI 자신이 이미 들고
> 있는 `feature_snapshot.coord`(POI 추가 시점에 저장된, Pinvi가 소유하는 값)다.
> `trip_view_builder.py`의 feature batch 단계(POI 존재·마커 표시용)와 이 weather
> 단계는 서로의 중간 산출물(`resolved_features`/`resolution_states`)을 **주고받지
> 않는 별도 함수**로 나눈다(`app/services/trip_weather_batch.py`). 결과:
>
> - weather 조회는 그 요청의 feature batch 성공 여부, 그리고 feature의
>   `retired`/`suppressed`/`missing` 여부와 **완전히 무관**하다 — feature 행정
>   상태가 어떻든 POI가 좌표를 들고 있으면 그 물리적 지점의 날씨를 그대로 낸다.
>   feature batch(`get_features`)가 이번 요청에서 실패해도 weather는 영향받지
>   않는다.
> - 이 경로가 내는 상태는 **`found`/`no_data`/`unavailable` 셋뿐**이다.
>   `retired`/`suppressed`/`missing`은 flag off일 때의 구 `kor_travel_map` 경로
>   에서만 나온다(§3.5 개정판 참조). §4.3이 서술했던 "retired는 선행 feature
>   batch에서 가져온다"는 **trip view(P4)에는 더 이상 적용되지 않는다** — 대신
>   "feature batch와 완전히 분리한다"로 대체된다. 단건 `GET /features/{id}/weather`
>   (T-362/P3)는 이 원칙의 적용 대상이 **아니다** — 그 endpoint는 POI 문맥이 없는
>   bare `feature_id` 하나만 받으므로 좌표를 알 방법이 `kor_travel_map.get_feature`
>   뿐이라 완전 분리가 물리적으로 불가능하다(fallback할 Pinvi 소유 snapshot이
>   없다). 분리는 **POI 문맥이 있는 trip view에서만** 성립한다.

### 3.5 상태 모델 매핑

**flag off인 trip view(구 `kor_travel_map` 경로) · Admin weather-values(T-364 예정)**
— 이 두 경로는 `kor_travel_map`의 weather-batch/admin 프로토콜을 그대로 쓴다.
현재 6-상태 union을 유지하되 의미를 다시 건다. (T-362 단건 `GET
/features/{id}/weather`는 discriminated union이 아니라 `FeatureWeatherCard`
하나만 돌려주므로 이 표의 대상이 아니다 — §2.3 참조.)

| 상태                     | 현재 근거                        | 이관 후 근거                     |
| ------------------------ | -------------------------------- | -------------------------------- |
| `found`                  | batch item `found` + card        | location 해석 성공 + 사실 ≥ 1행  |
| `no_data`                | 공개 parent 있으나 weather 없음  | 해석 성공했으나 구간 내 사실 0행 |
| `retired`                | `public_features`에 없음         | **근거 소멸** — §4.3             |
| `suppressed` / `missing` | 선행 feature batch의 parent 상태 | **변화 없음** (Pinvi 자체 판정)  |
| `unavailable`            | transport/계약/예산 실패         | 동일                             |

**Trip view(T-363/P4, flag on)** — 위 표는 적용되지 않는다. feature batch와
완전히 분리되므로 상태는 3개뿐이고 전부 POI 자신의 `feature_snapshot.coord`와
weather 서비스 응답만으로 결정된다.

| 상태          | 근거                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `found`       | `feature_snapshot.coord` 있음 + location 해석 성공 + 그 날짜 사실 ≥ 1행                                    |
| `no_data`     | 좌표 없음(snapshot에 coord 미기록) **또는** location 해석 실패(반경 100km 밖) **또는** 성공한 location 전부의 그 날짜 사실이 0행 |
| `unavailable` | location fanout 중 일부/전부 실패 + 성공한 부분의 그 날짜 사실도 0행, 또는 전체 예산(10초) 초과              |

`retired`/`suppressed`/`missing`은 이 경로에서 **나오지 않는다** — feature의
행정 상태를 참조하지 않기 때문이다(위 방향 전환 참조).

---

## 4. 회귀 — 정직하게 적는다

### 4.1 기상청 예보 상실 (치명, 게이트 G-1)

§1.2 참조. **cutover 차단 사유.** 해소 전에는 flip하지 않는다.

### 4.2 과거 날짜 날씨 상실 (보존 2일 → 15일 목표 → 현재 7일)

> **현재 기준(2026-10-13, ADR-073)**: 소유자가 `kor-travel-weather` 보존을 **16일에서
> 7일로** 줄이기로 결정했다. Pinvi의 요구도 **15일 → 7일**로 낮춘다. 게이트 G-3은
> 보존 **7일** 요구이고, T-367 가드 임계(`DEFAULT_MIN_RETENTION_DAYS`)는 **6일**이다 —
> 보존 7일에 대해 하루 여유를 둔다. 가드는 KST 05:00에 기준 location의 가장 오래된 행까지
> 간격을 재므로 보존이 정확히 7일이어도 측정값은 대략 "7일 + 5시간 − today−7 첫 행 시각"이고,
> 임계 7이면 여유가 몇 시간뿐이라 수집 공백 한 번에 거짓 실패한다.
> **결과: 7일보다 오래된 여행 일자의 날씨는 볼 수 없다.** trip view는 그 날짜를
> `no_data`("이 날짜의 날씨 정보가 없습니다.")로 조용히 표시한다 — 오류가 아니다.
> UI는 보존 일수를 숫자로 표시하지 않는다 — 아래 원안의 "UI 문구에 '최근 N일' 범위를
> 밝힌다"는 약속은 구현된 적이 없고, 지금도 일반 `no_data` 문구만 보여준다.
> 아래의 15일 서술은 2026-09-17 결정 당시 기록으로 남긴다.

Pinvi는 여행 **계획·기록·공유** 앱이다. 지난 여행 상세를 열면 그날 날씨가 보여야
한다. 현재 소스는 3년 보존이라 가능하지만 `kor-travel-weather`는 **기본 2일**이다.

정확히 무엇을 잃는지: Pinvi는 `known_at`을 항상 "지금"으로만 보내므로 **bitemporal
replay는 원래 안 쓰고 있었다.** 실제 손실은 `target_at`이 2일 이전인 과거 구간이다.

**선택지와 결정**

| 안  | 내용                                             | 비용                        | 결과                     |
| --- | ------------------------------------------------ | --------------------------- | ------------------------ |
| A   | 과거 날씨 미지원 (`no_data`)                     | 0                           | 기록 기능 후퇴           |
| B   | Pinvi가 여행 일자 카드를 확정 시점에 스냅샷 저장 | 테이블 1개 + 저장 시점 정의 | 미채택                   |
| C   | **`kor-travel-weather` 보존 연장**               | 외부 저장소 + 스토리지      | **채택 (2026-09-17)** ✅ |

**사용자 결정 = C, 목표치 15일** (2026-09-17, **반영 예정 — 아직 배포되지 않음**).
Pinvi는 `app.trip_day_weather_snapshots` 같은 별도 스냅샷 테이블을 **만들지 않는다.**
보존은 사실을 소유한 서비스가 진다.

**15일은 3년 목표(그쪽 ADR-062)의 일부만 먼저 배포하는 것이며, 여전히 짧다.** 여행
종료 15일이 지난 뒤 상세를 열람·공유하면 그 날짜의 과거 날씨는 계속 `no_data`다. 이
잔여 한계를 "과거 날씨 지원"이라는 말로 감추지 않는다 — UI 문구·문서 모두 "최근 15일"
범위임을 밝힌다.

> **게이트 G-3** (2026-09-17 원안 — **현재 요구 7일·가드 임계 6일, ADR-073**): `kor-travel-weather`의
> 실효 보존이 **15일 이상**일 때만 통과한다.
> 15일 미만이면(아직 미배포 상태 포함) 과거 날짜 날씨를 "지원한다"고 말하지 않는다.
> 해당 저장소 소관이며 현재는 **반영 예정** 단계다.

**🟡 2026-09-18 재실측 — 진행 중, 아직 15일 미달.** T-367 가드와 같은 방법으로
N150 `kor-travel-weather-db-1`을 직접 조회(`weather_values` 파티션, `known_at`
전역 min/max):

```
가장 오래된 살아있는 known_at   2026-09-08 11:18 UTC
지금(N150 서버 시각)            2026-09-18 00:57 UTC
실효 보존                       약 9.6일
```

`weather_values` 파티션이 2026-09-02까지 미리 생성돼 있지만 09-02~09-07은
**0행**(빈 스캐폴드) — 보존 연장 배포가 09-08 무렵 실제로 걸리기 시작했다는
뜻이다(그 이전 데이터는 옛 2일 보존에서 이미 drop돼 소급되지 않는다, §4.2
대가 1과 정확히 일치하는 관측). 매일 자연히 하루씩 늘어나므로 이 추세면
**2026-09-23 무렵 15일에 도달**할 것으로 보인다. **게이트 G-3도 부분 진행 —
목표는 배포됐지만 "15일 이상"이라는 기준은 아직 실측으로 통과하지 못한다.**
T-367 가드(`pinvi_weather_retention_horizon_guard`)가 배포되면 이 판정을 매일
자동으로 대신한다 — 수동 재실측 대신 그 asset의 최신 run을 확인하는 편이
낫다.

**대가 둘을 감수한다 — 문서에 남긴다.**

1. **소급되지 않는다.** 보존을 늘려도 이미 drop된 `known_at` partition은 돌아오지
   않는다. **연장 시점 이전 여행의 날씨는 영구 소실**이며 어떤 후속 작업으로도
   복구할 수 없다. (B였다면 스냅샷 시작 시점부터 쌓였을 것이고, C도 마찬가지로
   연장 시점부터다 — 다만 C는 그 시점이 외부 일정에 달려 있다.)
2. **외부 설정에 종속된다.** 보존이 15일 미만으로 되돌아가거나 스토리지 압박으로
   줄면 과거 여행 날씨가 **조용히** 사라진다. → Pinvi 측에 **보존 지평 가드**를
   둔다(임계 **15일** 미만이면 실패하는 점검, §6-I, T-367 — ✅ 2026-09-17 구현 완료.
   2026-10-13부터 임계 **6일**(보존 7일에 하루 여유), ADR-073).
3. **15일도 완전한 해법이 아니다.** 15일보다 늦게 열람되는 과거 여행은 여전히
   `no_data`다. 더 긴 보존이 필요해지면 이 절을 다시 연다 — 재논의를 막지 않는다.
   **2026-10-13(ADR-073)부터는 7일이다** — 여행 종료 7일이 지난 뒤 열람하면 지난 일자
   날씨는 모두 `no_data`다.

> 참고: `kor-travel-map`의 `docs/etl/weather-feature-normalization.md`는 "PinVi는 별도
> weather DB를 만들지 않는다"고 적고 있다. **C를 택했으므로 이 문장은 계속 유효하다** —
> 소스만 바뀌고 "Pinvi는 날씨를 저장하지 않는다"는 원칙은 유지된다.

### 4.3 `retired` 상태의 근거 소멸

현재 `retired`는 "공개 parent feature가 아님"이라는 `kor-travel-map`의 lifecycle
판정이었다. `kor-travel-weather`는 feature를 모르므로 이 판정을 못 한다.

→ feature lifecycle은 **여전히 `kor-travel-map` feature batch**가 준다(이관 대상
아님). 따라서 `retired`는 weather 응답이 아니라 **선행 feature batch 결과**에서
가져온다. 실제로 `suppressed`/`missing`이 이미 그렇게 동작하므로 같은 자리로 옮기면
된다 — 상태 자체는 보존된다.

> **2026-09-17 개정 — 이 절은 trip view(T-363/P4)에는 더 이상 적용되지 않는다.**
> 사용자 결정으로 weather를 feature batch 파이프라인과 완전히 분리했다(§3.4
> 방향 전환 참조). trip view weather는 `retired`/`suppressed`/`missing`을 아예
> 참조하지 않고 POI의 `feature_snapshot.coord`만 본다 — "근거 소멸을 선행
> batch로 메운다"가 아니라 "애초에 그 근거를 묻지 않는다"로 바뀌었다. 이 절이
> 서술한 원래 접근은 flag off인 구 경로와 Admin weather-values(T-364 예정)에는
> 여전히 유효하다 — 둘 다 `kor_travel_map`의 weather-batch/admin 프로토콜을
> 그대로 쓴다(§3.5 개정판 참조). T-362 단건 `GET /features/{id}/weather`는
> 애초에 discriminated union이 아니라(`retired` 같은 상태 자체가 없다) 이 절의
> 대상이 아니었다.

### 4.4 중기예보(`mid`) · 특보 표면

- `mid`: `forecast_style`에 어휘는 있으나 현재 KMA 커버리지가 없어 사실상 0행. G-1과
  함께 풀린다.
- 특보: `kor-travel-map`도 전용 엔드포인트(`/v1/features/weather/alerts`,
  `/v1/features/{id}/weather/forecast`)를 **이미 갖고 있다** — vendored OpenAPI 스냅샷에
  있다. 다만 Pinvi가 **소비하지 않았을** 뿐이다. 즉 `alerts[]`는 이관이 만들어 주는
  신규 능력이 아니라 **새로 소비하기로 하는 선택**이다(범위 밖, 후속 task).

### 4.5 영향 없음이 확인된 것

- **일출/일몰**: KASI 기반 Pinvi 자체 소유. 무관.
- **모바일**: `apps/mobile`에 날씨 코드가 **없다**. 이관 작업 없음.
- **공개 beach view**: `latest_weather`/`upcoming_index_forecasts`는 불투명
  passthrough라 소스 교체와 독립.

### 4.6 `kind='weather'` feature — (구) 이원 구조 → (신) `kor-travel-weather` 직접 조회로 교체 완료

**2026-09-17 개정 — 사용자 결정으로 이 절의 전제가 바뀌었다.** 원래 서술(T-360~T-362
시점)은 "`kor-travel-map`이 KMA 격자마다 weather-kind feature를 계속 생성하고,
Pinvi 지도는 그것을 `WeatherMarker`로 그리는 이원 구조(존재는 map, 값은 weather
서비스)가 이관 후에도 유지된다"였다. **이제는 아니다**: `kor-travel-map`은
**weather 관련 기능을 `kind='weather'` feature type을 포함해 완전히 제거할
예정**이고, weather feature 개념 자체가 **Pinvi(=kor-travel-weather 소비)에만
존재**하게 된다. **데이터 복원·하위 호환은 고려 대상이 아니다** — map 쪽 weather
데이터/feature는 소급 보존 없이 사라진다.

**✅ 2026-09-18 완료(T-368).** 조사 결과 중요한 사실을 하나 발견했다:
`FeatureMapView.tsx`가 지도 마커를 가져오는 유일한 경로(`GET /features/in-bounds`)는
`_DEFAULT_INBOUNDS_KINDS = ["place", "event", "notice", "price"]`로 `weather`를
**기본에서 이미 제외**하고 있었고, 프론트도 `kinds`를 명시적으로 넘기지 않았다 —
즉 **지금 운영 중인 지도에는 weather marker가 애초에 하나도 표시되지 않고
있었다.** 위에서 우려한 "공백"은 이미 현실이었던 셈이다. 게다가 기존 설계 자체도
미완성이었다: 값(온도)은 마커를 **선택했을 때만** 별도 `/features/{id}/weather`
호출로 채워졌고, 선택 전에는 `temperature={0}`으로 그려졌다.

사용자 판단(2026-09-18): "이번 기회에 제대로 완성" — 단순 원복이 아니라
`kor-travel-weather`의 `GET /v1/weather/nearby?lat=&lon=&radius_km=&limit=`(반경
기반, `NearbyOut`에 위치+현재값이 함께 옴)를 새로 소비하는 **완전히 독립된
경로**를 만들었다:

- 신규 `GET /weather/markers-in-bounds`(`docs/api/weather.md`) — `kor-travel-map`을
  **전혀 참조하지 않는다.** `bbox`/`zoom`은 `/features/in-bounds`와 같은 계약을
  쓰되(프론트 재사용), 백엔드가 내부에서 bbox 중심+반경으로 변환해 `/nearby`를
  호출한다.
- **줌 하한 8** — 전국 스케일(zoom 5)에서는 bbox 대각선이 `kor-travel-weather`
  반경 상한(500km)을 한 번의 원형 쿼리로 못 덮는다. 도시/지역 스케일부터 표시하고
  전국 뷰에서는 마커를 아예 안 띄운다.
- `condition`(맑음/흐림/비/눈)은 provider마다 하늘상태 코드 체계가 달라 안전하게
  정규화 못 한다(`weather_metrics.py`도 `WEATHER_CODE`를 원문 그대로 통과시키고
  매핑 안 함) — 강수량(안전 정규화된 `PRECIP`)이 있을 때만 rainy/snowy로
  판정하고, 신호가 없으면 항상 `cloudy`다. **`sunny`는 절대 반환하지 않는다.**
  근거 없이 "맑음"을 단정하지 않는다는 이 프로젝트의 기존 원칙(§3.1)을 그대로
  따른다.
- 온도를 못 구한 location은 목록에서 뺀다 — 예전처럼 `0`으로 가장하지 않는다.
- `pinvi_kor_travel_weather_map_markers_enabled` flag(기본 `false`) — 지금 켜도
  관측상 아무 변화가 없다(이미 아무도 못 보고 있었으므로). 검증 후 켠다.
- `FeatureMapView.tsx`의 `weatherConditionFromIcon`(marker_icon 문자열 정규식
  분류)과 `featureKind === 'weather'` 특수 분기는 **전부 제거**했다 — 죽은
  코드였다. weather marker는 이제 `featureId`가 아니라 `location_id`로 식별되는
  완전히 별도 `ClusterLayer`/state(`weatherPoints`, `selectedWeatherMarker`)로
  렌더된다. 선택 시 별도 fetch가 필요 없다 — 값이 이미 marker 데이터 자체에
  있다.

`hourlyForecast`(primitive가 이미 지원하는 prop)는 마커당 `/forecast` 추가 호출이
필요해 N+1 확산이라 이번 범위에서 제외했다 — 후속 개선으로 남긴다.

`kind` enum 자체(`feature_suggestion` CHECK, MCP tool registry, Admin kind 필터)는
map 소유이므로 건드리지 않는다 — map이 `weather`를 enum에서 빼는 시점에 맞춰
Pinvi 쪽도 같이 정리한다(잔여 정리, 범위 작음).

### 4.7 영향 받는 파일 (이관 시 반드시 함께 보는 목록)

| 영역      | 파일                                                                                                                | 단계      |
| --------- | ------------------------------------------------------------------------------------------------------------------- | --------- |
| transport | `apps/api/app/clients/kor_travel_map.py` (사용자 3경로 — `get_weather_batch`/`feature_weather` 전량 삭제) — **완료** | T-365     |
| transport | `apps/api/app/clients/kor_travel_map_admin.py` `get_feature_weather` — **완료(삭제)**                              | T-365     |
| 라우터    | `apps/api/app/api/v1/features.py` (`normalize_asof_query`, `_weather_from_kor_travel_map`) — **완료**              | T-362     |
| 라우터    | `apps/api/app/api/v1/admin/features.py` (weather-values, `asof`) — **완료**                                        | T-364     |
| 서비스    | `apps/api/app/services/trip_weather_batch.py`(신설, feature batch와 완전 독립) + `trip_view_builder.py` 배선 — **완료** | T-363     |
| 서비스    | `apps/api/app/services/admin_weather_values.py`(신설) + `weather_card.py`의 `resolve_and_collect_deduped_values` 공유 추출 — **완료** | T-364     |
| 스키마    | `apps/api/app/schemas/{feature,trip,admin}.py` — **완료**(`AdminFeatureWeatherMetric` nullable widening 포함)      | T-362~364 |
| 스키마    | `packages/schemas/src/{feature,trip,admin}.ts` (Zod 미러 + partition superRefine) — **완료**                        | T-362~364 |
| client    | `packages/api-client/src/endpoints/{feature,admin}.ts`, `query-keys.ts`                                             | T-362/364 |
| web       | `apps/web/components/trips/TripWeatherSummary.tsx` (분류기 §3.1-(3) — 서버 정규화로 무변경 확인, T-362/363) + **출처(provider) 표시 배지 신설 — 완료** | T-362/363/366 |
| web       | `apps/web/components/map/FeatureMapView.tsx` (T-362 시점 "경로 동일 확인"은 T-368에서 전면 교체됨, §4.6) | T-362     |
| web       | Admin weather-values 탭 `FeatureDetailSubpage.tsx` — **완료**(dataset 컬럼 null-safe)                               | T-364     |
| client    | `apps/api/app/clients/kor_travel_weather.py` `nearby()`(신설) — **완료**                                           | T-368     |
| 서비스    | `apps/api/app/services/weather_map_markers.py`(신설, bbox→center+radius, 순수 함수) — **완료**                     | T-368     |
| 라우터    | `apps/api/app/api/v1/weather_markers.py`(신설), `app/core/bbox.py`(신설, `features.py`와 공유) — **완료**          | T-368     |
| 스키마    | `apps/api/app/schemas/weather_map.py`, `packages/schemas/src/weather-map.ts`(신설, feature와 완전 분리) — **완료** | T-368     |
| web       | `apps/web/components/map/FeatureMapView.tsx`(`fetchWeatherMarkers`, `weatherPoints`, `selectedWeatherMarker` — `kor-travel-weather` 직접 조회로 전면 교체) + `apps/web/lib/weatherProviderLabels.ts`(신설, `TripWeatherSummary.tsx`와 공유) — **완료** | T-368     |
| 문서      | `docs/api/weather.md`(신설) — **완료**                                                                            | T-368     |
| e2e       | `apps/web/e2e/trip-detail.e2e.ts` (단건 weather 요청 0회 단언) — **검토 결과 무변경**(mock 기반, 응답 셰입 불변) | T-363     |
| e2e       | `trip-feature-resolution-live-mutating.live.ts` + `startWeatherProxy` — **코드 완료, 실행은 T-365 완료 뒤 운영 관측으로 흡수(2026-09-18)**(flag 자체가 삭제돼 "flag-on sub-test"라는 틀은 더 이상 성립하지 않는다) | T-363/365 |
| 런북      | `docs/runbooks/live-mutating-e2e.md` ("T-363 weather flag on 게이트 단건" 절 신설) — **완료**(flag 삭제로 절 제목은 역사적 서술로 남는다) | T-363     |
| 계약      | `apps/api/tests/contract/kor-travel-map-openapi-*.json` (SHA-256 핀) + `tests/unit/test_kor_travel_map_contract.py`(weather 경로·schema 11종 계약 표에서 제거) — **완료** | T-365     |
| 설정      | `pinvi_kor_travel_map_*` / `pinvi_kor_travel_weather_*`, `.env.example` — flag 3개(single_feature/trip_view/admin)는 T-365에서 **완전히 삭제**(기본값 전환이 아니다) | T-360~365 |
| 컴플라이언스 | `docs/compliance/data-policy.md` §3-1(신설) — **완료**                                                            | T-366     |
| 컴플라이언스 | `docs/compliance/pipa.md` §4.3 국외 이전 표(국외 provider 4개 추가) — **완료**                                    | T-366     |
| 컴플라이언스 | `docs/legal/privacy-policy.md` §4 위탁 목록 — **완료**                                                             | T-366     |

> `pinvi_kor_travel_map_service_token`은 **제거하지 않는다** — feature batch가 계속
> 쓴다. weather 경로에서만 빠진다.
>
> **e2e 실행은 kor-travel-map 운영 DB의 fixture 부재로 보류됐다(2026-09-17).**
> N150 SSH 접속과 `kor-travel-map-postgres` 직접 조회로 확인 — 운영 DB에는 `place`
> feature 1047개뿐이고 `retired`/`suppressed` 상태 feature가 **0개**, weather 값도
> **0행**이다. `retired`/`suppressed` fixture를 새로 만들려면 kor-travel-map Admin UI의
> manual-feature-create 토큰이 필요한데 API 컨테이너에는 그 토큰의 **SHA-256 해시만**
> 있고 원문은 admin BFF만 안다 — 의도적으로 프로그램적 우회가 막혀 있는 경로라 임의로
> 뚫지 않았다. 관리자가 Admin UI에서 더미 feature 2개(retired 1·suppressed 1)를 만들어
> feature_id를 주면 그대로 실행 가능하다 — 코드(`startWeatherProxy`, flag-on sub-test,
> 런북 실행 예시)는 이미 완성했다. `trip-detail.e2e.ts`는 실행 없이 코드 검토만으로
> 무변경임을 확인했다(순수 mock, 백엔드 무관 계약).

---

## 5. 단계 전환

되돌릴 수 있는 순서로 쪼갠다. 상세는 execplan.

| 단계 | 내용                                                            | 되돌리기        |
| ---- | --------------------------------------------------------------- | --------------- |
| P0   | 설계·계약 고정 (**본 문서 + ADR-068**)                          | 문서만          |
| P1   | client + DTO 생성 + 계약 테스트. 배선 없음                      | 코드 미사용     |
| P2   | `weather_location_links` + 해석기. feature flag `off`           | 테이블만        |
| P3   | 단건 weather 표면을 flag로 전환                                 | flag `off`      |
| P4   | Trip view 전환                                                  | flag `off`      |
| P5   | Admin weather-values 전환 (셰입 변경 동반 — §3.1-(2))           | flag `off`      |
| P7   | 처리방침 갱신 + 카드 출처 표기 — **G-2를 푸는 작업** (§7-2)     | 문서 + UI       |
| P6   | **G-1 · G-2 · G-3 해소 후** 기본값 `on` + map weather 소비 제거 | flag `off` 복귀 |

**G-1(커버리지) · G-2(처리방침) · G-3(보존)이 P6 진입 게이트**다. P1~P5는 세 게이트와
무관하게 진행 가능하다.

- **G-1 · G-3은 `kor-travel-weather` 소관** — Pinvi가 할 수 있는 건 요청과 가드뿐이다.
- **G-2는 Pinvi 소관**이며 P7(T-366)이 그 작업이다. 번호는 뒤지만 **P6보다 먼저**
  끝나야 한다.
- **G-3은 지금 바로 요청해 두는 편이 낫다** — 보존은 소급되지 않으므로 늦을수록
  잃는 과거 구간이 길어진다(§7-1).

---

## 6. 검증 게이트

- **A. 경계 테스트** — Pinvi가 provider 원천을 파싱하지 않음을 고정. 어휘 통합
  함수의 입력은 `WeatherValueOut`뿐이어야 한다.
- **B. 번들 회귀 테스트** — `source_location_ids` 전체를 합치지 않으면 실패하도록
  고정(§3.3). 서울 좌표에서 KMA 행이 0이면 실패.
- **C. 카드 파티션** — `weather_cards` 키 집합 == `found.card_key` 참조 집합.
  Pydantic + Zod 양쪽 유지.
- **D. 예산** — view당 10초, location fanout 동시성 상한, 부모 취소 전파.
- **E. 계약 스냅샷** — `kor-travel-weather` `openapi.json`을 vendored snapshot으로 두고
  드리프트를 CI에서 깬다(현재 `kor-travel-map`에 적용 중인 방식과 동일).
- **F. 커버리지 게이트(G-1)** — 표본 좌표 집합에서 KMA `forecast_style ∈
{nowcast, ultra_short, short}` 행이 임계치 이상일 때만 통과. 이 자동 게이트 자체는
  구현하지 않았다 — 🟡 2026-09-18 실측(128/1,432, ~9%, 수도권·강원 위주)에서 더
  개선되지 않을 것으로 판단해 사용자 결정으로 이 상태를 영구 수용하고 T-365를
  진행했다(§7-4). 전국 커버리지를 기계적으로 강제하는 CI 게이트는 만들지 않는다.
- **G. e2e** — Playwright는 N150에서만(ADR-051). `trip-detail.e2e.ts`의 "단건 weather
  요청 0회" 단언과 `live-mutating-e2e.md`의 "weather batch POST 정확히 1회" 게이트는
  P4에서 **새 호출 모양으로 다시 쓴다**(삭제가 아니라 재정의).
- **H. 처리방침 정합(G-2)** — 표시되는 provider 집합이 `data-policy.md`의 위탁·국외이전
  기재와 일치하는지 확인. 비KMA provider가 표시 대상에 들어오면 처리방침 갱신 없이는
  통과하지 않는다. **출처 표기가 카드에 실제로 렌더되는지**도 함께 고정한다(§7-2 결정).
- **I. 보존 지평 가드(G-3)** — `kor-travel-weather`의 실효 보존이 **6일 미만**(2026-10-13
  ADR-073 — 보존 7일에 하루 여유. 그 이전에는 15일)이면
  **실패**한다. 외부 설정 회귀로 과거 여행 날씨가 조용히 사라지는 것을 막는 유일한
  장치다(§4.2 대가 2). 배포 전(현재 2일)에는 항상 실패한다 — 의도된 동작이다.
  ✅ **구현 완료(2026-09-17, T-367)**: `pinvi_weather_retention_horizon_guard`
  Dagster asset(`apps/etl`, 매일 KST 05:00). 그 서비스가 공개하는 설정값
  (`KOR_TRAVEL_WEATHER_RETENTION_DAYS`)을 신뢰하지 않고, 서울시청 좌표로
  `GET /v1/weather/resolve`해 대표 anchor `location_id`를 얻은 뒤
  `GET .../forecast`를 **`from` 없이** 호출해 살아남은 가장 오래된 행을 직접
  조회한다(§2 132행의 "`from` 생략 시 최고령 행부터 연다"는 서버 동작을 진단
  목적으로 역이용) — 그 행의 `known_at`(없으면 `collected_at`)과 지금 사이
  간격이 실효 보존 일수다. 6일 미만이거나 데이터가 아예 없으면 asset이
  실패해 `run_failure_sensor`(ADR-050)를 통해 통지된다. 🟡 2026-09-18 수동
  재실측: 실효 보존 약 9.6일 — 진행 중이나 이 게이트를 아직 통과하지 못한다
  (§4.2 참조).
  **2026-12-31 인증 경계 갱신**. ETL은 기존 알림 계획용 내부 키로 PinVi API의
  `POST /internal/weather/retention-horizon`을 한 번 호출한다. API는 쿼리와 본문을 거절한다.
  Weather 서비스 키는 API에만 둔다. 미설정이거나 계획용 키와 같으면 Weather에 요청하지 않는다.
  API는 서울시청 고정 좌표로 지점을 찾고 해당 지점의 이력 50건을 읽는다. 날짜 하한은 생략하며
  외부 요청은 시도당 최대 두 건이다. 지점 ID와 가장 오래된 수신 시각만 반환한다.
  주소·좌표·지점·기간·개수는 실행 설정으로 받지 않는다. 기존 사용자 지정 실행 설정이 있다면
  `min_retention_days`만 남겨야 한다.

  이전에는 지점 ID를 먼저 읽고 실패하면 지점을 다시 찾아 최대 세 건을 보냈다. 이제 매번 지점을
  찾으므로 호출이 한 건 늘 수 있다. 과거 지점 조회에 15~19초가 걸려 생긴 시간 초과를 고려해
  지점 조회 60초, 이력 조회 30초, API 전체 100초, ETL 대기 110초를 적용한다.
  중복 실행은 API 프로세스별로 차단한다. 일시 장애만 Dagster가 최대 세 번 재시도한다.
  인증 오류·계약 위반·자료 없음·임계 미달은 재시도 없이 실패한다.
  배포할 때는 API 경로를 먼저 준비한다. 이전 API에 새 ETL을 연결하면 점검이 차단된다.
  아래 §8의 두 직접 경로와 무인증 설명은 전환 이전 기록이다.


---

## 7. 사용자 결정 (2026-09-17 확정)

### 7-1. 과거 날씨 정책 → **C: `kor-travel-weather` 보존 연장** ✅

Pinvi는 스냅샷 테이블을 **만들지 않는다.** 보존은 사실을 소유한 서비스가 진다.
게이트 **G-3**, 상세와 감수하는 대가는 §4.2. **2026-10-13 개정(ADR-073)**: 보존 요구는
7일이다 — 7일보다 오래된 여행 일자의 날씨는 볼 수 없다.

가장 중요한 실무 함의: **소급되지 않는다.** 연장 시점 이전 여행의 날씨는 영구
소실이므로, 연장이 늦어질수록 잃는 구간이 길어진다. **G-1보다 먼저 요청해 둘수록
손실이 줄어든다** — 커버리지(G-1)를 기다리는 동안에도 보존(G-3)은 병행할 수 있다.

### 7-2. 상용 provider 표시 → **처리방침 갱신 후 표시 + 출처 명시** ✅ (2026-09-17 완료, T-366)

순서를 고정했다. 건너뛰지 않았다.

1. ✅ `docs/compliance/data-policy.md` §3-1 신설 + `docs/compliance/pipa.md` §4.3
   국외 이전 표에 4개 provider 추가 + `docs/legal/privacy-policy.md` §4 위탁
   목록 갱신. "날씨: 기상청" 단독 기재와 "모두 국내 정부/공공기관 — 국외 이전
   의무 발생 안 함" 선언을 실제 provider 구성(국내 5 + 국외 상용 4)에 맞게
   재작성했다. 정확한 소재국은 각 provider 약관 원문 대조가 필요해 **[변호사
   검토 필요]**로 명시적으로 남겼다(국가명을 확정 단정하지 않음).
2. ✅ weather 카드에 **출처(provider) 표시 UI**를 구현했다 — `WeatherMetric.provider`
   필드를 `TripWeatherSummary.tsx`에 노출.
3. → 이제 비KMA provider 값 표시 자체는 게이트 G-2 관점에서 허용된다. 실제
   **노출**(flag 기본값 `on`)은 여전히 G-1(커버리지)·G-3(보존)까지 함께 풀려야
   하는 T-365 몫이다 — G-2 하나만으로 cutover하지 않는다.

→ **T-366**이 1·2를 소유했다(G-2 해소 완료).

### 7-3. `kor-travel-map` 쪽 정합 — 2026-09-17 개정, 결론 확정

원래 서술(§7-3 구판)은 "`kor-travel-map` ADR-062가 'weather는 feature의
속성'이라고 결정했고 weather 투자가 진행 중이다(T-VN-38/39). Pinvi가 소비를
끊는 것은 map의 결정을 되돌리는 게 아니라 소비자 하나가 빠지는 것이며, map에
알려 중복 투자를 막을지는 사용자 판단으로 남긴다"였다.

**이제 판단이 끝났다.** 사용자 결정(2026-09-17): `kor-travel-map`은 weather
관련 기능을 **`kind='weather'` feature type을 포함해 완전히 제거할
예정**이고, weather feature 개념은 **Pinvi(=`kor-travel-weather` 소비)에만
남는다.** 데이터 복원·하위 호환은 고려 대상이 아니다 — map 쪽 weather
데이터/feature는 소급 보존 없이 사라진다(ADR-068 결정 11). map의 T-VN-38/39
weather 투자는 이 결정으로 중복 투자가 되므로 계속하지 않는 쪽으로 정리된다.

**✅ 공백 해소(T-368, 2026-09-18)** — `FeatureMapView.tsx`의 `WeatherMarker`가
`kor-travel-map`의 `kind='weather'` feature inbounds 조회로 위치를 얻던 경로는
조사 결과 **이미 죽은 코드였다**(§4.6 — 기본 kinds가 `weather`를 제외해 마커가
애초에 하나도 안 보이고 있었다). map이 그 feature type을 없애도 잃을 게 없다.
새 경로는 `GET /weather/markers-in-bounds`(`docs/api/weather.md`)로,
`kor-travel-weather`의 `/nearby`(viewport 중심+반경 기준 location 목록 + 현재값)를
직접 조회한다 — map을 전혀 거치지 않으므로 이 정합 문제 자체가 사라졌다. 상세는
§4.6.

### 7-4. T-365 cutover 최종 결정 (2026-09-18) — G-1 부분 상태 그대로 진행

G-2(T-366)·G-3(T-367 guard 배포)까지 소유가 명확한 반면 G-1은 Pinvi가 직접 고칠
수 없는 `kor-travel-weather` 저장소 소관이다(금지룰 3). 2026-09-18 N150 프로덕션
재실측 결과 128/1,432 location(~9%, 수도권·강원 위주)에서 더 넓어지지 않을
것으로 판단해, 사용자가 **"g1은 더 개선 불가"로 명시 승인**하고 G-1의 원래
기준(전국 임의 좌표) 미달을 영구 수용한 채 cutover를 진행했다.

- 세 flag(`pinvi_kor_travel_weather_{single_feature,trip_view,admin}_enabled`)를
  **기본값 전환이 아니라 완전히 삭제**했다 — 구 `kor-travel-map` 날씨 fallback
  경로를 함께 제거하면 대체 코드 경로가 없는 flag는 의미 없는 dead config이기
  때문(프로젝트 anti-backward-compat-shim 원칙).
- `apps/api/app/clients/kor_travel_map.py`에서 `get_weather_batch`/`feature_weather`
  및 관련 dataclass·상수·decode 헬퍼를 전량 삭제했다.
  `kor_travel_map_admin.py`의 `get_feature_weather`도 삭제했다.
- `build_trip_view`의 `weather_client`는 계속 Optional이다 — MCP 도구
  레지스트리(`apps/api/app/mcp/tools/registry.py`)가 weather client를 전혀 주입하지
  않으므로, 미주입 시 POI마다 균일하게 `unavailable`로 표시하는 fallback을
  유지한다(§3.5의 "완전 분리" 원칙을 fallback 경로에도 동일 적용).
- `kor-travel-weather` 저장소 쪽에서 KMA anchor를 더 넓히면 Pinvi 쪽 추가 작업
  없이 자동으로 커버리지가 개선된다 — 이 결정은 "영원히 9%"가 아니라 "Pinvi가
  이를 더 밀어붙이지 않는다"는 뜻이다.

---

## 8. 운영 호스트 — `kor-travel-weather`가 odroid(192.168.1.13)로 옮긴다 (Track 2)

> **현황(2026-10-15, 아래 2026-10-13 본문보다 우선)**: 이전은 끝났다. 운영 weather는 odroid
> `http://192.168.1.13:12201`이다 — **포트도 바뀌었다**(14101 → 12201, 소유자 통일; 아래 본문의 "포트
> 동일"·"`.13:14101`"은 `12201`로 읽는다). Manager #476(merged)이 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`
> 기본값 `http://192.168.1.13:12201`을 `pinvi-dagster-code-server`와 `pinvi-api` 두 블록에 주입하고, 같은
> PR이 `PINVI_KOR_TRAVEL_GEO_BASE_URL`(`http://192.168.1.13:12501`)·`PINVI_KOR_TRAVEL_GEO_API_KEY`도
> `pinvi-api`에 주입한다(§8.5 공백 해소, ADR-075). 핀 PinVi `44d8ecc8` 배포에서 pinvi-api → weather
> `/health` 200·geo reverse 정상을 확인했다. 순서는 계획과 달리 **플립이 T-374보다 먼저**였다 — §8.3
> "대응"(T-374)은 `feat/track2-weather-odroid`에서 구현했고 그 배포 전까지는 §8.3 표의 odroid 다운 칸이
> 운영에 열려 있다. §8.2-2 게이트·§8.2-3 전원 off drill 기록은 아직 없다.

> **상태(2026-10-13)**: **proposed, 미구현.** 결정은 Pinvi ADR-074(`docs/architecture/weather-base-url-injection.md`)와
> Manager ADR-58(proposed, `kor-travel-docker-manager` `docs/decisions.md` — Track 2 문서 PR)이
> 갖는다. 포트·URL·컨테이너명은 n150과 **같고 호스트만 `.14 → .13`**이다. 효력은 Manager
> T-MGR-01c(pinvi-api 블록에 변수 추가)와 weather 플립 PR(Manager T-MGR-06) 머지·배포 **뒤에만**
> 생긴다. 오늘 운영은 여전히 n150 loopback `127.0.0.1:14101`이다. 절차·값의 자리·결박의 정본은
> Manager 쪽(ADR-58 배포 순서·R2, `docs/prod-deployment.md` 플립 절차, `docs/bindings.md` B-6)이며
> 이 절은 Pinvi 입장의 요약이다. **Manager 쪽 식별자 주의**: ADR-58·registry `hosts:`·`prod-deployment.md`
> 플립 절·`bindings.md` B-6·T-MGR-01c/06·Prometheus federate는 전부 Track 2 **설계** 항목이라
> Manager Track 2 문서 PR 머지 전에는 Manager main(2026-10-13 `094d397`: `bindings.md`는 B-1~B-4까지,
> registry에 `hosts:` 없음, tasks에 T-MGR-* 없음)에 **없다** — 아래에서는 이 주의를 반복하지 않는다.
> Pinvi 코드 T-374는 플립 **전에** 머지·배포한다(설계 §13 의존 "(PNV) → OPS"; §8.2).

### 8.1 이전 배포의 두 호출 경로와 주소 설정

> 2026-12-31부터 보존 점검의 ETL 직접 호출은 제거됐다. 현행 방식은 §6-I를 따른다.

| 경로 | 코드(worktree head 기준) | base URL 값의 자리(운영 정본) | 지금 값 | 전환 뒤(계획) |
| --- | --- | --- | --- | --- |
| **ETL code-server** — `pinvi_weather_retention_horizon_guard`(T-367, 매일 KST 05:00) | `apps/etl/pinvi/etl/definitions.py:66-68` → `KorTravelWeatherResource`(`apps/etl/pinvi/etl/resources.py:58-72`, httpx timeout 10 s — 필드 `:69`·생성 `:72`) | Manager `docker-compose.yml` `pinvi-dagster-code-server` 블록의 **리터럴** `PINVI_KOR_TRAVEL_WEATHER_BASE_URL: http://127.0.0.1:14101`(origin/main@094d397 `:2134`) | `127.0.0.1:14101` | registry `hosts:`의 weather 호스트에서 **파생한 커밋 compose 기본값**(Manager ADR-58 R2, T-MGR-01c; 형식은 Manager 소유) — weather 플립 뒤 렌더 결과 `http://192.168.1.13:14101` |
| **pinvi-api 런타임** — trip view 날씨(`services/trip_weather_batch.py`), 단건 카드(`services/weather_card.py`), location resolver(`services/weather_location_resolver.py`), Admin weather-values(`services/admin_weather_values.py`), 지도 마커(`services/weather_map_markers.py`, T-368) | `apps/api/app/core/config.py:903-905`(`pinvi_kor_travel_weather_base_url = "http://localhost:14101"`, timeout 10 s, 3회) → `clients/kor_travel_weather.py:649-660`(httpx client 1개) → lifespan `:663-682`(flag와 무관하게 **무조건 생성**, `main.py:75`) | **없음 — 코드 기본값.** Manager `pinvi-api` 블록(094d397 `:1935-2010`)에 `PINVI_KOR_TRAVEL_WEATHER_*`가 한 줄도 없다 | `localhost:14101`(loopback이라 오늘은 우연히 맞다) | ETL과 **같은 변수 이름·같은 파생 기본값**을 pinvi-api 블록에 추가(T-MGR-01c). 이 줄이 빠지면 weather 플립 뒤 여행 날씨가 **오류 없이** `unavailable`/빈 카드가 된다(§8.3) |

- 코드 기본값 `localhost:14101`(`config.py:903`, `.env.example:204`)은 **개발용으로 유지**한다.
  운영 값의 정본은 코드·`.env.example`이 아니라 Manager registry `hosts:`+`host:`이고, 두 블록이
  받는 것은 그 파생물인 커밋 compose 기본값이다(ADR-58 R1/R2). root `.env` 재정의가 registry와
  다르면 Manager `targets validate`가 거부하도록 **예정**이다(Manager T-MGR-01c 산출물, `bindings.md`
  B-6 — 2026-10-13 Manager main에는 아직 없는 **계획·미구현** 동작; 오늘 validate는 그 불일치를
  보지 않는다) — Pinvi 코드에 `192.168.1.13` 리터럴을 박지 않는다(단일 정본; 문서·`.env.example`
  주석의 현황 서술은 예외). `.env.example`의 "N150 고정 포트는 14101" 주석은 T-373에서 "운영 값은
  Manager compose 기본값(2026-10-15 `192.168.1.13:12201`), `localhost:14101`은 개발용"으로 고쳤다.
- 두 경로 모두 공개 read 무인증(§0)이라 전환으로 자격증명이 생기지 않는다.
- **테스트 하네스(운영 경로 아님, 세 번째 loopback 소비자)**: live-mutating e2e의 weather 프록시가
  upstream을 `hostname: '127.0.0.1'` 리터럴 + `PINVI_LIVE_WEATHER_UPSTREAM_PORT`(기본 14101)로
  고정한다(`apps/web/e2e/trip-feature-resolution-live-mutating.live.ts:42,509-513`; runbook
  `docs/runbooks/live-mutating-e2e.md:218,225`). weather 플립 뒤 n150에는 14101 리스너가 없으므로
  이 e2e(및 그것을 포함하는 M05 격리 실행)는 프록시 뒤에서 ECONNREFUSED가 된다 — 호스트 변수가
  없어 env로 우회할 수 없다. **T-375(구현)**: `PINVI_LIVE_WEATHER_UPSTREAM_HOST`(기본 `127.0.0.1`) +
  기존 `PINVI_LIVE_WEATHER_UPSTREAM_PORT`(기본 14101)를 `apps/web/e2e/weather-proxy-upstream.ts`가 읽는다;
  n150에서는 `192.168.1.13`·`12201`을 넘긴다(`docs/runbooks/live-mutating-e2e.md`). 운영 compose·Manager와
  무관하다.

### 8.2 전환에서 Pinvi가 하는 것·보는 것

플립 절차(n150 Manager 재설치 → n150 weather code-server stop → odroid 재설치·`ensure weather`
→ n150 `ensure pinvi`)는 Manager ADR-58 배포 순서·`docs/prod-deployment.md`의 소유다. Pinvi 쪽은:

1. **순서**: T-374(코드, §8.3 "대응")를 **먼저** 머지·배포한다 — 설계 §13 의존 그래프는
   "(MAP, PNV, CNC) → OPS"이고 §11.3 전원 off drill은 회로차단이 들어가 있어야 성립한다. T-374의
   단위·통합 수용은 SYN-drop mock이라 Manager·odroid 상태와 무관하게 오늘 돌릴 수 있다(의존 없음).
   그 뒤 Manager T-MGR-01c → weather 플립 PR → odroid `ensure weather` → n150 `ensure pinvi` →
   아래 게이트 → 전원 off drill. **플립 절차 자체에는 Pinvi 코드 변경이 없다**(T-374는 선행 완료
   상태; e2e 하네스는 T-375, §8.1). `.env` 편집도 없다 — compose 기본값이 바뀐 **파생물**이라 n150
   `ensure pinvi`가 **ETL code-server와 pinvi-api 둘 다 재생성**한다.
2. **게이트(효과 기반, "200이면 통과" 금지)**: n150 weather-api **stop 상태**에서 (a) ETL
   `pinvi_weather_retention_horizon_guard` 1 run SUCCESS, (b) trip view weather card가 비어 있지
   않음(`found` ≥ 1), (c) odroid weather-api access log의 peer가 `192.168.1.14`. (b)(c)는 Pinvi가
   관측한다. 선행: odroid 초기화(Manager ADR-58 §11.1/T-OPS-01 — 2026-10-13 현재 NTP 드롭인·compose
   v2/buildx·방화벽·fstab bind·swapfile **미완**)와 odroid에서 weather-api가 실제로 도는 것(6b
   `ensure weather`·migrate·적재 재개) — 절차·값은 Manager 몫, 여기는 포인터만.
3. **live 수용(T-374 회로차단, 게이트 뒤 같은 자리)**: **odroid 전원 off**(또는 n150에서
   `.13:12201`행 SYN을 버리는 nft 규칙 — 2026-10-15 포트 기준) 상태에서 trip view p95 < 3 s. **부하는
   꾸준히 건다**(예: 1초에 몇 건씩 30 s 이상) — 회로는 30 s open 뒤 half-open 시험 1회를 내보내므로,
   요청이 드문드문하면 거의 모든 요청이 시험 호출이 되어 매번 connect 상한(≈6.6 s 이하, trip view는
   예산 10 s)을 기다리고 p95가 회로 효과를 보여 주지 못한다. **odroid weather-api `stop`은
   검사가 아니다** — 호스트가 살아 있으면 커널이 LAN 너머로 RST를 돌려주어 T-374 없이도 ≈0.6 s라
   초록이 난다(§8.3 첫 단락). 단위 테스트로는 잴 수 없는 기준이라 여기 둔다(설계 §11.3 전원 off drill).
4. Map 핀 bump·M05 pair 회전과 **무관**하다 — pair 계약 파일(`contracts/`)은 바뀌지 않는다.

### 8.3 장애 의미가 바뀐다 — RST에서 타임아웃으로

오늘은 피호출자가 같은 호스트라 weather-api가 죽으면 커널이 RST를 즉시 돌려주고 client는
3회 시도 + backoff 0.2·0.4 s를 거쳐 **≈0.6 s 안에** `KorTravelWeatherUnavailable`이다
(`clients/kor_travel_weather.py:480-501`). odroid 전원·링크 장애에서는 SYN이 응답 없이
**타임아웃까지** 간다. `create_kor_travel_weather_client`는 `httpx.AsyncClient(timeout=10.0)`
한 값(`:651-653`)이라 connect가 분리돼 있지 않고, 같은 3회 재시도가 붙어 → 호출 하나가 최대
**≈30.6 s**(3×10 + 0.6).

여기에 **location 캐시(`WeatherLocationLink`) 적중 여부**가 결과를 가른다. resolver
(`weather_location_resolver.py:74-82`)는 `KorTravelWeatherNotFound`만 잡고 `Unavailable`은
전파하며, 그 호출은 trip view·단건 카드 모두 **예산·try 밖**에 있다:

| 표면 | 오늘(RST) | odroid 다운(타임아웃) | 사용자 가시 결과 |
| --- | --- | --- | --- |
| trip view, **캐시 적중**(모든 POI에 fresh `WeatherLocationLink` 행) | ≈0.6 s 뒤 `unavailable` | 4단계만 감싸는 view 예산 10 s(`trip_view_builder.py:46,280`; `asyncio.timeout` `trip_weather_batch.py:191`)에 잘려 **≈10 s 뒤** 미결 전부 `unavailable`(`:214-222`) | 여행 상세가 ≈10 s 느려지고 날씨 카드 없음(200) |
| trip view, **캐시 미스**(새 POI·좌표 변경·stale 행) | ≈0.6 s 뒤 **500** | 2단계 `resolve_weather_location`은 feature마다 **순차 `await`이고 예산 밖**(`trip_weather_batch.py:151-157`; try는 `:190`부터 4단계만) → 미스 POI당 ≈30.6 s 블록 뒤 `KorTravelWeatherUnavailable`이 `trip_view_builder.py:271-281`·`api/v1/trips.py:433,787` 어디서도 잡히지 않고 catch-all 500(`main.py:117` → `middleware/security_headers.py:45-55`) | **N×30.6 s 뒤 여행 상세 전체 500** — 설계가 말한 "≈30.6 s 블록"은 이 경로에 맞다(오늘 RST에서도 500이라는 점은 호스트와 무관한 기존 결함) |
| 단건 `GET /features/{id}/weather`, 캐시 적중 | ≈0.6 s 뒤 빈 카드 | `_fetch_location_values`가 예외를 삼킨다(`weather_card.py:84-93`) → location당 ≈30.6 s 뒤 `[]` | 빈 카드(200) |
| 단건, 캐시 미스 | ≈0.6 s 뒤 **500** | `weather_card.py:119-121`이 같은 resolver를 try 없이 호출(`features.py:609-655`에도 없음) → ≈30.6 s 뒤 500 | 500 |
| Admin weather-values(`admin_weather_values.py:58`, 단건과 같은 pipeline) | 단건과 같음 | 단건과 같음(캐시 미스면 500) | |
| 지도 마커(T-368) | ≈0.6 s 뒤 503 | ≈30.6 s 뒤 503 — 라우트가 `KorTravelWeatherError`를 잡는다(`api/v1/weather_markers.py:61`) | `WEATHER_SERVICE_UNAVAILABLE` |
| ETL 보존 지평 가드(T-367) | 즉시 예외(resource에 재시도 루프 없음, `resources.py:71-72`) → asset `RetryPolicy(max_retries=3, delay=60, backoff=EXPONENTIAL)`(`assets/pinvi_weather_retention_horizon.py:157`) — 지수 백오프 3회 뒤 FAILURE, 합계 **≈7~14분**(Dagster `calculate_delay` 인자가 0부터면 60·120·240 s, 1부터면 120·240·480 s — 로컬에 dagster가 없어 미확정, plane 1.13.24에서 확인할 것) | attempt당 ≤ 10 s(httpx 단일 timeout `resources.py:72`; 첫 호출 `/resolve`에서 끊긴다) × 4 = **≤ 40 s가 더해진** 같은 FAILURE → `pinvi_run_failure_sensor` 통지(`definitions.py:56`); `pinvi_infra_retry_*` 센서(`definitions.py:74-84`, `run_tags.py:44`)가 failure_kind에 따라 재실행을 더 얹을 수 있다. 두 칸의 차이는 attempt당 대기(0 → ≤10 s)뿐이다 | weather 장애의 **ETL 쪽 첫 신호**(하루 1회라 늦다) |

서비스 코드가 **4단계** 조회의 `KorTravelWeatherError`를 삼켜 빈 날씨로 응답하는 설계(§3.5;
`trip_weather_batch.py:206`, `weather_card.py:89`)는 그대로다 — 그래서 §8.1의 변수 누락과
odroid 장애는 캐시 적중 경로에서 "오류 없이 날씨가 없다"로 보인다. 드러내는 장치는 (ⅰ) §8.2
게이트 (b)(c), (ⅱ) T-367 가드, (ⅲ) Manager Prometheus federate의 weather `up`(Manager 몫,
T-MGR-04 계획)뿐이다.

**대응(T-374, 코드 — 구현 `feat/track2-weather-odroid`, 2026-10-15; 원래 순서는 플립 **전**이었으나 플립이
먼저 났다, §8 현황). 구현 자리: settings `pinvi_kor_travel_weather_connect_timeout_seconds`,
`clients/kor_travel_weather.py`의 `kor_travel_weather_timeout()`·`_CircuitBreaker`(`_send` 래핑),
`trip_weather_batch.py` 2단계 개별 try + 2·4단계 공유 deadline(`asyncio.timeout_at`), `weather_card.py`
resolver `Unavailable` → 빈 카드. 이 절이
T-374 사양의 단일 정본이다 — ADR-074 결정 4와 `tasks.md` T-374는 여기를 가리키고 수치를 복제하지
않는다.**

- **connect 분리**: settings `pinvi_kor_travel_weather_connect_timeout_seconds`(env
  `PINVI_KOR_TRAVEL_WEATHER_CONNECT_TIMEOUT_SECONDS`, 기본 2.0; `.env.example` 줄은 T-374가 추가)
  → `httpx.Timeout(timeout=10.0, connect=2.0)`. attempt당 connect ≤ 2 s, 호출당 ≤
  3×2 + 0.6 = **6.6 s**(재시도 횟수는 유지). ETL `KorTravelWeatherResource`의 `connect_timeout`
  필드는 설계 T-PNV-02 범위 밖이라 **선택**(ADR-074 열린 결정 2 — asset `RetryPolicy`가 지배해
  FAILURE까지 ≤ 40 s 차이뿐).
- **resolver 예외 투영**: resolver 자체는 사실만 돌려주므로 그대로 두고, 호출자가 잡는다. 두 층이다 —
  (ⅰ) `trip_weather_batch.py` 2단계의 **resolve 호출마다** `(KorTravelWeatherError, TimeoutError)`를
  **개별 try**로 잡아 그 feature만 `unavailable`(**`no_data` 아님** — 관측소 없음을 지어내지 않는다)로
  두고 **계속 진행**한다(미스 1건이 적중 N건의 날씨를 빼앗지 않는다); (ⅱ) 2단계 전체를 4단계와
  **같은 예산을 공유**하는 바깥 `asyncio.timeout(budget)`에 두되, 그 except 분기는
  `pending_feature_days` **전체**(found 여부 무관)에 `unavailable`을 찍는다 — 오늘의 except
  (`:214-222`)는 `found_resolutions`만 돌아 2단계에서 끊기면 미결 feature에 키가 안 찍힌다. 둘 다
  필요한 이유: 미스 1건 = 6.6 s라 2건이면 13.2 s > 10 s이므로 (ⅰ)만으로는 예산을 못 지키고,
  (ⅱ)만으로는 피호출자가 살아 있는데 한 feature의 resolve만 실패한 경우(5xx)까지 전부 `unavailable`이
  된다. resolve는 오늘처럼 **순차**로 둔다(한 `AsyncSession`을 쓰므로 동시 실행 금지). `weather_card.py`
  `resolve_and_collect_deduped_values`는 `KorTravelWeatherUnavailable` → `([], None)`(빈 카드).
  수용 기준(둘 다 통합 테스트): **(A) 피호출자 off(SYN drop)** — 캐시 미스 2건 + 적중 1건에서 trip
  view **200**, 세 POI 모두 `unavailable`(적중 POI도 4단계 값 조회가 같은 피호출자라 `found`가 될 수
  없다), 미스 feature의 키 누락 없음, 500 없음, 전체 ≤ 예산 10 s; 단건은 **빈 카드**(500 아님).
  **(B) 피호출자 up, 한 feature의 resolve만 `Unavailable`(5xx mock)** — 그 feature만 `unavailable`,
  나머지 적중 POI는 `found`, 200. (A)에서 논리 호출 3회가 실패하면 회로가 열려 그 뒤 요청은 즉시
  `unavailable`이다(아래).
- **구현 보강(2026-10-15 리뷰)**: (1) **호출 deadline** — trip view는 2·4단계를
  `kor_travel_weather_call_deadline(view deadline − min(0.1 s, 예산/10))` 안에서 부른다. client는 attempt마다
  timeout을 남은 시간으로 깎고, attempt 전체를 `asyncio.timeout(남은 시간)`으로 묶는다(찔끔 오는 본문도
  deadline을 넘지 않게). 연결은 받고 응답하지 않는 피호출자는 호출당 read 10 s x 3회 ≈ 30.6 s라 바깥 예산
  취소(결과 없음 → 회로 실패로 세지 않음)로만 끝나 trip view 트래픽으로는 회로가 열리지 않았다 — 이제 예산
  안의 attempt timeout으로 끝나 실패로 센다(첫 호출이 ≈9.9 s를 받는다). **집계 규칙**: (a) deadline이 깎은
  timeout은 그 attempt 예산이 정상 read의 50%(운영 5 s) 이상일 때만 실패이고, 그보다 짧으면 "호출자 예산
  소진"(`KorTravelWeatherDeadlineExhausted`, 미집계)이다 — 느리지만 살아 있는 피호출자(odroid 1~9 s)에서 한
  view의 병렬 forecast 10개가 예산 끝에 함께 끊겨 회로를 여는 일을 막는다. 같은 범위에서 **같은 엔드포인트의**
  성공만 보호한다(그 엔드포인트가 살아 있다는 증거, 예: forecast(loc A) 성공 뒤 forecast(loc B)가 예산 끝에서 끊김) —
  그때 deadline이 깎은 timeout은 예산 길이와 무관하게 소진이다. 다른 엔드포인트(markers 등)의 성공은 보호하지 않는다(T-378).
  (b) deadline 범위 하나(= trip view 1회)는 엔드포인트마다 회로 실패를 **최대 1회** 센다. (c) **backoff가 남은 시간 이상이면 자지 않고** 마지막 실패를 올린다 — 운영 backoff
  0.2 s가 client 여유 0.1 s보다 길어, 자다가 바깥 취소(미집계)를 맞으면 회로가 영영 열리지 않는다.
  (d) 중첩 deadline은 더 이른 쪽이고 집계 상태(엔드포인트별 실패 1회·성공 관측)는 바깥과 공유한다. 보내지도 않은 호출(`KorTravelWeatherDeadlineExhausted`)은 세지 않는다.
  남는 대가: 의미 있는 예산(≥5 s)을 받고도 응답이 없으면 느린 피호출자라도 실패로 센다(trip view 경로, view당
  1회). **엔드포인트별 회로(T-378, 2026-10-17)**: 종전에는 같은 view 범위에서 한 엔드포인트가 성공하고(예: markers,
  캐시 미스 resolve) 다른 엔드포인트만 멈추면(예: forecast 정지) 범위 전체의 성공 관측이 forecast의 deadline timeout을
  "소진"으로 바꾸고 그 성공이 공유 회로의 연속 실패 수를 되돌려 회로가 열리지 않았다(view마다 ≈9.9 s). 이제 성공 관측·
  실패 집계·회로가 전부 **엔드포인트별**이다(엔드포인트 = 호출부가 넘기는 리터럴 이름 `resolve`·`markers`·`nearby`·`latest`·`forecast` — `location_id`와 무관하고, id는
  `quote(location_id, safe="")`로 한 경로 세그먼트가 된다):
  (i) 같은 엔드포인트의 성공만 그 엔드포인트 timeout을 소진으로 본다(`_ScopeState.succeeded_endpoints`), (ii) (b)의
  "범위당 최대 1회"는 엔드포인트마다다(`counted_endpoints`), (iii) 회로(연속 실패 수·open·half-open 시험 자리)도
  엔드포인트마다 하나다 — forecast가 3 view 연속 예산 안에 응답하지 않으면 **forecast 회로만** 열리고 markers·
  resolve·latest는 계속 transport에 닿는다. **대가**: view 예산(운영 ≈9.9 s) 안에 **한 번도** 응답하지 않는 엔드포인트는
  죽은 것이 아니라 예산보다 느릴 뿐이어도 실패로 센다 — 예산(≈9.9 s)보다 느린 forecast는 실패로 집계되고 3 view 연속이면
  forecast 회로가 30 s 열린다(같은 view에서 그 엔드포인트가 한 번이라도 응답했으면 보호). 전면 장애(모든 엔드포인트 실패)
  에서는 엔드포인트마다 3회씩 실패해야 각자 열린다. trip view 경로에서는 캐시 미스 resolve가 예산 대부분을 쓰고 뒤의
  markers가 같은 view에서 세질지는 남은 예산·실패 단계에 달렸다(connect 실패는 상한이 깎이지 않아 짧은 예산에서도 세지고,
  read hang은 깎여 소진이 될 수 있다) — 공유 회로는 view 3개면 다 막혔지만 이제 캐시 미스가 섞인 view는 3~6개(최악
  resolve 3 + markers 3) 동안 예산(≈9.9 s)을 썼다 — 아래 host 회로(T-379)가 이것을 view 3개로 되돌린다. 이후 open 동안은
  엔드포인트마다 30 s에 시험 1회다. **host 회로(T-379, 2026-10-20)**: 엔드포인트 회로 **앞에** `_CircuitBreaker` 하나를 더
  둔다(`KorTravelWeatherClient._host_circuit`, 같은 임계 3·open 30 s·half-open 1회). `_send`는 host 회로를 먼저, 그다음
  엔드포인트 회로를 본다 — host가 열려 있으면 모든 엔드포인트가 transport 0회로 즉시 `Unavailable`이다. host 실패로
  세는 것은 **connect 단계 실패**뿐이다: 마지막 attempt가 `httpx.ConnectError`(거부)이거나, deadline이 깎지 **않은**
  connect 상한(운영 2 s)에서 난 `httpx.ConnectTimeout`(SYN drop)이면 client가 `KorTravelWeatherConnectFailed`
  (`KorTravelWeatherUnavailable`의 하위 — 호출자는 바뀌지 않는다)를 올린다. 연결조차 안 되는 것은 엔드포인트가 아니라
  서비스 전체 장애의 증거이기 때문이다. read timeout·찔끔 오는 본문·5xx는 연결이 됐다는 뜻이라 host에 세지도 되돌리지도
  않는다(엔드포인트 회로 몫, 종전 그대로). deadline이 깎은 connect timeout도 세지 않는다(남은 예산이 짧았을 뿐). 응답을
  받은 호출(`_send` 성공, 4xx 포함)이 host 연속 수를 0으로 되돌린다. (b)의 "범위당 최대 1회"는 host에도 걸린다
  (`_ScopeState.host_counted`) — 한 view에서 resolve·markers가 함께 연결 실패해도 host 실패는 1회다. 그래서 blackhole·
  연결 거부 전면 장애에서는 캐시 미스가 섞인 trip view도 **view 3개째에** host가 열려 이후 모든 엔드포인트가 막힌다
  (축척 통합 테스트: T-378 4개 → 3개). host half-open 시험이 연결 실패면 다시 30 s, **연결이 된 결과**(응답, read timeout·5xx)면
  닫힌다 — 연결은 되지만 오류를 내는 서비스에서 슬롯만 돌려주면 host가 half-open에 머물러 호출이 하나씩 줄 섰다(#590 리뷰). 그
  오류 자체는 엔드포인트 회로가 센다. 결과 없이 끝난 시험(취소·예산 소진)은 시험 자리만 돌려준다. 앞 attempt가 정상 상한에서 연결
  실패했고 마지막 attempt만 deadline에 잘렸으면 호출 결과는 연결 실패로 남는다(잘린 attempt가 증거를 덮어쓰지 않는다). **한계**:
  host 회로는 TCP 연결 실패만 본다 — 프록시(HAProxy 등) 뒤의 backend가 죽으면 프록시가 연결을 받고 503을 돌려주므로 host 회로는
  열리지 않고 엔드포인트 회로만 동작한다(T-378과 같은 view 3~6개). (2) half-open
  시험 자리는 **시험 호출 자신**의 결과만 비운다(옛 호출의 늦은 실패가 비우면 시험이 둘이 된다). (3) 회로는
  client 인스턴스(lifespan당 1개)에 있으므로 **worker 프로세스마다 따로**다. (4) 단건·Admin은 resolve의
  `KorTravelWeatherError` 전체를 빈 카드로 투영하고 `weather_card.resolve_failed`/`location_fetch_failed`
  경고 로그로 장애와 "데이터 없음"을 가른다(응답 스키마에 구분 필드 없음).
- **회로차단(기본값, 열린 결정 2는 이 값의 변경 여부)**: 단위는 **논리 호출**(`_send` 1회,
  attempt 아님); 연속 3회 호출 실패 → 30 s open(즉시 `Unavailable`), half-open 1회; 상태는
  `KorTravelWeatherClient` 인스턴스에 두어(엔드포인트별 + connect 실패 전용 host 회로 1개, T-378·T-379) trip/card/resolver/Admin/마커가 **공유**(client는 1개,
  `:651-660`); ETL resource는 제외. 회로차단은 `found`를 지어내지 않고 `unavailable`을 더 빨리
  낸다. 세 값의 자리는 `clients/kor_travel_weather.py` **모듈 상수**(`_CIRCUIT_FAILURE_THRESHOLD = 3`,
  `_CIRCUIT_OPEN_SECONDS = 30.0`, half-open 1회), env·settings 노출 없음 — 열린 결정 2로 값이
  바뀌면 그때 settings로 승격한다.
- **수용 테스트 전제 = SYN을 버리는 호스트**(mock transport로 `httpx.ConnectTimeout`을 지연
  발생). "연결을 받지 않는 호스트"는 RST라 변경 전에도 0.6 s 안에 예외여서 검사가 되지 않는다.
  단위 기대: 회로 닫힘 첫 호출 — attempt ≤ 2 s·호출 ≤ 6.6 s; 회로 열림 상태의 호출 — transport
  호출 **0회**·즉시 `Unavailable`. 통합 기대: 위 (A)(B). 테스트 자리: client는
  `apps/api/tests/unit/test_kor_travel_weather_client.py`, trip view·단건은
  `apps/api/tests/integration/test_trip_view_weather_cutover.py`·`test_features_weather_cutover.py`.
  전부 mock이라 Manager·odroid 상태와 무관하다. "회로 열림 뒤 trip view p95 < 3 s"는 live 기준이라
  §8.2-3 전원 off drill 자리에 둔다.
- **복원력 보강(2026-11-02 prod 점검, issue #621)**: weather `/resolve`가 17~22 s로 느려지자 단건 카드가
  예산 없이 read 10 s x 3회 + backoff ≈ 31 s를 붙잡았다. 요청 세션은 그동안 커넥션을 idle-in-transaction으로
  쥐었고, 프론트엔드는 마커를 바꿔 골라도 직전 요청을 취소하지 않았다. 그래서 브라우저 연결 슬롯이 막혀 다른
  요청이 줄을 섰다.
  - **read 무재시도**: 연결 뒤에 난 timeout(read·write·pool·attempt 전체)은 재시도하지 않는다. 연결 실패·5xx는 계속 재시도한다.
  - **단건 카드 예산**: 직접 경로 4 s.
    - 카드 범위는 `/resolve`만 센다(`count_short_timeouts_for=("resolve",)`). 예산의 절반 이상을 받고도 응답하지 않은 attempt를 **카드 전용 회로**(`resolve@short`)에 실패로 쌓는다. 응답하지 않는 `/resolve`는 카드 3회 뒤 카드 쪽에서 끊긴다.
    - trip view와 공유하는 `resolve`·latest·forecast 회로는 카드가 열지 않는다. 카드 예산으로는 '느리지만 살아 있음'과 '응답 없음'을 가를 수 없기 때문이다.
    - httpx 연결 풀 대기(`PoolTimeout`)는 세지 않는다. pool 단계 timeout을 attempt 예산보다 50 ms 짧게 둬서 이 경우가 따로 드러난다.
  - **커넥션 반환**: 다음 자리에서 읽기 트랜잭션을 닫고(`release_read_connection`) 외부 호출 동안 커넥션을 쥐지 않는다. flush된 쓰기가 있으면 닫지 않는다.
    - 인증 의존성 끝
    - trip view의 Map 호출 직전
    - resolver의 캐시 조회 뒤(직접·Map 경로)
  - **프론트엔드**: 상세·날씨를 따로 로드하고, 선택이 바뀌면 직전 요청을 abort한다.
  - **#621 WSL 보완**: 직접 요청은 캐시만 읽고 미스는 즉시 빈 카드/trip unavailable로 끝낸다. 별도 세션·독립 context의 배경 worker(실행2/대기128, feature별 single-flight)가 resolve에만 read45초를 사용해 채운다. 실패/반경 없음은30초 음성 캐시를 쓰고 좌표/Map/로컬 삭제 경합은 version으로 차단한다. 직접 카드4초/관리자10초는 각각 설정이며 긴 resolve timeout을 요청에 상속하지 않는다. 플래그를 켜면 해석은 계속 Map 경로가 맡는다. 운영 flag/latency 검증은 Claude Code 담당이다.

### 8.4 바뀌지 않는 것

- 공개 read 무인증(§0, `config.py:898-899`): 인증은 추가되지 않는다(별도 과제). 14101의 소스
  제한은 odroid 호스트 방화벽의 몫이다(**계획** — Manager ADR-58 방화벽 정책 (가) "우리 포트만
  제한" 기본, 소유자 결정 대기; 2026-10-13 현재 odroid에 호스트 정책 규칙 **없음** — ufw 미설치·
  nftables disabled, Docker 자체 iptables-nft 규칙만, Manager ADR-58 실측 절).
- 보존 7일·가드 임계 6일(ADR-073)은 호스트 이동과 무관하다. 단 odroid 시계가 틀리면
  `known_at`이 DEFAULT 파티션으로 들어가거나 forward window 밖으로 거부돼 가드 측정이
  흔들린다(weather 저장소 몫; Manager ADR-58의 NTP·부팅 순서 전제 — 2026-10-13 현재 시계
  동기화는 완료, 부팅 순서 사이클 영속화(drop-in)는 미완).
- **Pinvi 자체는 n150에 남는다 — ADR-067(odroid 실행 환경 퇴역) 유지.** odroid는 Pinvi가
  REST로 부르는 피호출자의 호스트일 뿐이다.
- `/resolve` 3.1 MB(§1.3)·지도 마커 `/nearby`(T-368)도 같은 base URL이다. LAN RTT 9.7 ms
  (실측)라 체감 차이는 없을 것으로 본다(가정, 미측정).

### 8.5 같은 모양의 공백 — Pinvi → `kor-travel-geo`

Track 2는 geo도 odroid로 옮긴다(Manager ADR-58 배포 순서의 geo 단계). Pinvi
`pinvi_kor_travel_geo_base_url`(`config.py:894`, 기본 `localhost:12501`;
`clients/kor_travel_geo.py:195-206`, lifespan `main.py:71`; 사용자 경로 `api/v1/search.py:110` 등)도
Manager `pinvi-api` 블록에 **주입되지 않는다**(origin/main@094d397 compose에
`PINVI_KOR_TRAVEL_GEO_*` 0건). Manager ADR-58의 consumer origin 목록(B-6)에는 이 행이 **없다**
→ ADR-074 열린 결정 1. geo 플립 전에 같은 변수 주입(T-MGR-01c 범위 확장) 없이는 Pinvi 사용자
geocoding이 조용히 깨진다. 또 loopback 면제가 사라져 `key=PINVI_VWORLD_API_KEY`(ADR-048,
`kor-travel-geo.md`)가 실제로 대조된다 — geo 키 정책은 geo ADR-070(proposed)의 키 정책 절
(VWorld 공용 키 폴백 유지 추천, DB에 키가 하나라도 발급되면 폴백이 꺼지는 all-or-nothing).

---

## 9. Map 경유 읽기 — `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED` (Pinvi ADR-077, Map ADR-114 W7)

kor-travel-map이 weather export(W1~W5)를 Valkey 세대로 적재하고 `/v1/service/weather/*`(service token)로 낸다(Map #1367,
PinVi #599가 Map `e0131ec1` service OpenAPI를 vendor). 플래그(기본 `false`)를 켜면 아래 세 경로가 kor-travel-weather 대신 Map을
읽는다. **공개 응답 셰입은 그대로다** — web·mobile 변경 없음.

| PinVi 경로 | 플래그 off(지금) | 플래그 on |
| --- | --- | --- |
| 위치 해석 | `/v1/weather/resolve` 20→50→100 km | Map `GET /nearest` 20→50→100 km + `GET /locations?near=` — 같은 캐시 표, 서로의 행은 쓰지 않음(§9.1) |
| 단건 카드 `GET /features/{id}/weather` | `latest` + `forecast` × source 위치 | Map `POST /locations/batch`(`current`·`forecasts`, `asof` 창) + 특보 `/markers` |
| trip view weather | `/markers` + `forecast` × source 위치 | Map `POST /locations/batch`(`current`·`forecasts`) + 특보 `/markers` + **세 구간 요약은 weather service 표면 직접**(§10.6 — Map에 `daily_summaries`를 묻지 않는다) |
| 지도 marker `GET /weather/markers-in-bounds` | `/nearby`(center+radius) | Map `GET /locations`(bbox ∩ 국내 범위, `include_current=true`) |
| Admin weather-values | 직접 | **Map 관측·예보 + 직접 특보**(#675, Map에 없는 원천 dataset_key는 null) |
| 특보 | `/markers`·`latest`의 alert | **직접 그대로** — Map에 특보 데이터셋이 없다(W7 범위 밖) |

### 9.1 해석 — 직접 `/resolve`와 같은 위치 집합 + 부분별 source (`app/services/weather_map_resolver.py`)

직접 `/resolve`는 가장 가까운 **측정소**(AirKorea·KHOA·KREX·산림청 산악기상·산림 미세먼지 — weather가 `measurement_point` 메타를
붙이는 위치)를 대표로 고르고,
`max(5 km, d + 5 km)` 안의 **측정소가 아닌** 위치(KMA 격자·외부 provider 앵커)를 함께 묶는다. Map 위치에는 메타가 없어 측정소 여부를
weather location_id 접두어(`airkorea-`·`khoa-`·`krex-`·`krforest-` — `krforest-dust-` 포함, weather `providers/*.py`가 만든다)로
가린다(Map 위치 payload·weather W1 export 어디에도 측정소 표시가 없다 — weather가 새 측정소 provider를 더하면 이 목록도 고친다). Map 경로는

1. `GET /nearest`(20 → 50 → 100 km, `sections=current,forecasts`·`forecast_styles` 넷 명시 — 2026-12-05부터 `daily_summaries`는 묻지 않는다,
   §10.6)로 반경과 **부분마다** 값이 있는
   가장 가까운 위치(`source.location_id`)를 얻고,
2. 같은 반경의 `GET /locations?near=`(가까운 순, ≤ 500)에 직접 경로와 같은 대표·둘레 규칙을 적용한 뒤,
3. 둘을 합친다 — 직접 경로 집합의 **상위 집합**이다(대표 측정소의 미세먼지도, 예보 없는 측정소 옆 KMA 격자 예보도 빠지지 않는다).

**캐시** — 표(`weather_location_links`)는 같지만 두 경로는 **서로의 행을 쓰지 않는다**. Map 경로 행은
`measurement_point = {"resolved_via": "kor_travel_map"}` 표식을 단다(이 열을 읽는 코드는 없다 — 스키마 변경·migration 없이 표식). 플래그를
끄면 직접 경로가 표식 있는 행을 미스로 보고 `/resolve`로 다시 해석해 덮어쓰고, 켜면 Map 경로가 표식 없는 행을 다시 해석한다(행마다 한 번).
쓰기는 upsert라 같은 feature의 첫 해석이 동시에 와도 PK 충돌이 없다.

**재해석** — 좌표가 바뀌었거나 `resolved_at`이 7일을 넘었으면 다시 해석한다(해석 때 없던 source가 영영 빠지지 않게). 핵심 부분
(`current`·`forecasts.ultra_short`·`forecasts.short`)이 `not_loaded`·`unavailable`이면 그 source를 모르므로 `stale=True`로 쓰되, stale 행도
**15분 동안은 그대로 쓰고** 그 뒤에 다시 해석한다 — 적재 전 데이터셋 하나가 요청마다 재해석(반경 셋 + 쓰기)을 만들지 않게. 중기·외부
실패는 stale로 치지 않는다(TTL이 거둔다). 2026-12-05 전에 쓴 행은 Map이 고른 요약 위치를 하나 더 담을 수 있다 — 집합이 넓을 뿐
틀리지 않아 `selection_version`을 올리지 않았고(올리면 배포 직후 모든 행이 한꺼번에 재해석된다) 7일 TTL이 거둔다. 반경 안에 위치가 없으면 행을 쓰지 않는다(다음 요청이 다시 묻는다).

**trip view** — 캐시는 한 쿼리로 읽고 미스만 동시성 4로 Map에 묻는다(쓰기는 한 세션에서 순차). 직접 경로처럼 feature마다 순차로 묻지 않아
10초 예산 안에 끝난다.

### 9.2 평탄화 — Map 묶음 → 직접 경로와 같은 행

`app/services/weather_map_state.py`가 Map 묶음을 kor-travel-weather `WeatherValueOut`과 같은 축의 행(`MapWeatherValue`)으로 편다. 그 뒤는
직접 경로와 **같은 함수**(`weather_metrics.py`의 provider 우선순위 dedupe·안전 정규화·`to_weather_metric`)다.

- 관측(`current.observations`): 값 하나 = 행 하나. `valid_at = target_at`, `observed`면 `observed_at = target_at`.
- 예보(`forecasts.<style>.groups`): `target_at[i]` × metric마다 행 하나, `null` 자리는 버린다(Map 배열의 정렬용 null). `issued_at =
  published_at`. Map이 지난 시각을 떼고 주며(W5) PinVi는 `asof` 창을 `forecast_from`·`forecast_to`로 보낸다(지난 `to`는 Map이 422라
  trip은 창이 이미 지났으면 예보를 요청하지 않는다).
- `external` 묶음 → `forecast_style="short"`: weather는 외부 provider(OpenWeatherMap 등)·KHOA 예보를 `short` 사실로 저장하고 직접
  경로도 그 값을 줬다. Map은 export 묶음 이름으로만 나눈다.
- 단위·이름: Map 예보에는 단위가 없고 관측·예보 모두 `metric_name`이 없다. weather provider 코드의 고정 표로 채운다 —
  `python-kma-api`는 `providers/kma.py` `KMA_METRIC_UNITS`·`KMA_METRIC_NAMES`, KHOA는 `providers/khoa.py`, 외부 provider는
  `providers/external.py`의 metric별 단위(전 provider 공통: `TEMP`·`FEELS_LIKE` deg_c, `HUMIDITY`·`PRECIP_PROB`·`CLOUD_COVER` %,
  `PRECIP` mm, `PRESSURE` hPa, `VISIBILITY` km, `UV_INDEX` index, `WEATHER_CODE` code, `WIND_DIRECTION` deg). `WIND_SPEED`만 provider마다
  다르다 — km/h(weatherapi·open_meteo·visual_crossing·weatherstack·accuweather·wttr_in), m/s(openweathermap·tomorrow_io·weatherbit·KHOA).
  이 표에 없는 provider의 풍속 예보는 **버린다**(§3.1-(3) "잘못된 값보다 빠지는 편이 안전"). 그 밖 모르는 key는 단위 `null`.
- `weather_domain`·`timeline_bucket`·`valid_from/until`은 Map에 없어 `null`이다(지어내지 않는다). web은 이 필드를 표시에 쓰지 않는다
  (`TripWeatherSummary`는 `metric_key`·`metric_name`·`forecast_style`·`unit`과 시각만 본다).
- 지난 trip 일자·오늘의 지난 시간대: Map에는 과거 timeline이 없고, 지금보다 이른 `from`은 Map이 지금으로 당긴다(지난 예보 시각은 주지
  않는다, W5 — 직접 경로는 그날의 지난 예보 행도 줬다). 대신 세 구간 요약(`daily_summaries`, KST 아침 [05,11)·점심 [11,17)·저녁 [17,23),
  기본 14일 — **2026-12-05부터 Map이 아니라 weather service 표면에서 직접 읽는다**, §10.6. 묶음 모양이 같아 평탄화는 이 함수 그대로다)을
  지난 일자는 전부, 오늘은 끝난 구간(`partial=false`)만 행으로 편다 — `forecast_style="daily_summary"`, key는 KMA 일
  최저/최고와 겹치지 않는 `SLOT_TEMP_MIN`·`SLOT_TEMP_MAX`·`SLOT_HUMIDITY_AVG`·`SLOT_PRECIP_SUM`, `metric_name="아침 최저기온"` 등,
  `timeline_bucket`=구간, `valid_from/until`=구간 경계. 표본 0인 구간은 건너뛴다. web `TripWeatherSummary`는 이 style을 현재·예보와
  섞지 않고 "시간대별" 묶음으로 세 구간(최저~최고·습도·강수)을 모두 보인다. 단건 카드는 요약을 싣지 않는다. `vs_previous_day`(전날 같은 구간 대비, 어느 쪽이든 partial이면 Map이 null)는
  해석 모델이 그대로 보존한다 — 공개 응답에 싣는 것은 별도 결정이다.

### 9.3 강등

| 상황 | 카드 | trip view | marker |
| --- | --- | --- | --- |
| 부분 하나가 `not_loaded`·`unavailable` | 그 부분만 빠진 카드 | 그 위치를 "실패"로 셈(값 있으면 `found`, 없으면 `unavailable`) | 관측 없는 위치는 빠짐 |
| 부분이 `no_data` | 그 부분만 빈 카드 | 확인된 없음(`no_data` 가능) | 빠짐 |
| 배치 청크 호출 실패(503·timeout·계약 위반) | 그 청크 위치 값 없음 | 그 청크 위치 "실패" | — |
| `/nearest`·Map 전체 장애·회로 열림·요청 예산 초과 | 빈 카드(200) | `unavailable` | 503 `WEATHER_SERVICE_UNAVAILABLE` |
| 위치는 있으나 관측 데이터셋을 못 읽음(`current_freshness` 없음) | — | — | 503(빈 목록 아님). 영역에 위치가 하나도 없으면 관측 상태와 무관하게 200 빈 목록 |
| Map `missing`(지금 세대에 없는 위치) | 값 없음 | 확인된 없음 | — |
| service token 없음(설정 검사가 기동을 막지만 방어) | 503 `WEATHER_SERVICE_UNAVAILABLE`(직접 경로의 client 없음과 같다) | `unavailable` | 503 |
| Map location_id 계약 밖 id(`|`·제어 문자·120자 초과) | 보내지 않음(값 없음) | 확인된 없음 | — |

Map client는 재시도 0회다(503 `WEATHER_STATE_NOT_LOADED`는 결정적). 호출마다 read 3초·connect 1초
(`PINVI_KOR_TRAVEL_MAP_WEATHER_{TIMEOUT,CONNECT_TIMEOUT}_SECONDS`), 카드·marker 요청 하나는 전체 5초
(`PINVI_KOR_TRAVEL_MAP_WEATHER_REQUEST_BUDGET_SECONDS`), trip view는 기존 view 예산(10초)이다. **회로차단**: timeout·연결 실패·5xx
(`NOT_LOADED` 제외)가 연속 3번이면 30초 동안 Map을 부르지 않고 즉시 실패한 뒤 시험 호출 하나만 보낸다(worker 프로세스마다 하나, 직접 경로
회로와 같은 상태 기계). `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED=true`인데 `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN`이 비어 있으면 설정 검사가
기동을 거부한다.

### 9.4 켜는 순서

1. Map 쪽: weather 배포(W1~W5 export)·`KOR_TRAVEL_WEATHER_SERVICE_EXPORTS_ENABLED=true` → Map Dagster `weather_state_*` job·schedule 7개
   활성화(기본 STOPPED) → `GET /v1/service/weather/status`에서 일곱 데이터셋 `loaded=true`.
2. Manager pinvi-api 블록에 `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED`(Map service token은 ADR-076 때 이미 배선됨 —
   `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN: ${KOR_TRAVEL_MAP_API_SERVICE_TOKEN:?…}`).
3. 플래그 on → 로그인 후 아무 장소의 weather 카드·지도 marker 확인. 특보는 계속 kor-travel-weather(odroid)에서 온다.

---

## 10. 장소 날씨 상세 — kor-travel-weather service 표면 직접 (Pinvi ADR-086, weather ADR-107)

사용자가 **열어서 보는** 장소 날씨 상세는 PinVi 서버가 kor-travel-weather의 token 보호 표면 `/v1/service/weather/*`에서 직접
읽는다(ADR-086 — 원천이 계산·저장한 값을 Map 중계 없이). **늘 보이는 기본 화면은 그대로**다(Map 경유 또는 공개 weather — §9 플래그).
계약 정본은 weather `docs/architecture/weather-api.md` "소비자 상세 읽기 (ADR-107)"(배포 커밋 `46e67fcd`), vendored 스냅샷은
`apps/api/tests/contract/kor-travel-weather-openapi.json`(SHA 핀 — `test_kor_travel_weather_detail_contract.py`).

### 10.1 어느 화면이 어디를 읽는가

| 화면 | 읽는 곳 | PinVi 경로 |
| --- | --- | --- |
| 장소 목록 날씨 배지·장소 정보 패널 요약 줄·특보 아이콘 | **기본(그대로)** | `GET /trips/{t}/pois/{p}/weather` |
| 일정의 장소 줄에 적는 그 날짜 날씨, 공유 일정의 장소 날씨 | **기본(그대로)** | trip view `weather_cards` |
| 지도 팝업 한 줄 날씨·지도 weather 마커 | **기본(그대로)** | `GET /features/{id}/weather`·`/weather/markers-in-bounds` |
| 배지를 눌러 여는 예보 팝업 | **weather 직접** | `GET /trips/{t}/pois/{p}/weather/detail` |
| 장소 정보 패널 날씨 칸(접지 않음, 장소 카드가 온 뒤 화면에 들어왔을 때 한 번) | **weather 직접** — 그 전과 실패 때는 기본 카드 | 같음 |
| 관리자 weather-values | **weather 직접** | `GET /admin/features/{id}/weather-values` |

일자마다 두던 날씨 단추는 2027-01-01에 없앴다(웹·앱). `?date=`와 아래 지난 날 상세는 API에 남아 있고 지금 부르는 화면은 없다.

지난 날의 시간대별은 **상세**다(소유자 결정, 2026-12-02). 일자 날씨가 있을 때는 지난 날을 고르면 그 날짜의 상세를 바로
읽었다. trip view 기본 카드의 지난 날 요약도 2026-12-05부터 Map이 아니라 weather에서 직접 읽는다(§10.6). 공유 화면(링크로 보는 여행)은 기본 카드만 쓴다(상세는 여행 멤버 전용). 모바일 앱은 아직 기본 카드다(후속).

### 10.2 설정 — token이 기능 스위치, 웹은 trip view로 안다

- `PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN`(새, secret — 서버에만, 브라우저·앱에 싣지 않는다) + 기존 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`.
  운영 값은 Manager compose가 pinvi-api 블록에 넣는다(Manager #672가 같은 이름으로 배선).
- token이 비었거나 공백뿐이면 **기능 꺼짐 — 지금과 동작이 같다**: trip view(`GET /trips/{id}`)가 `weather_detail_available=false`를
  주고 웹은 상세 요청을 **한 건도 보내지 않는다**(실패하는 요청으로 배우지 않는다). 상세 라우트를 직접 부르면 404
  `WEATHER_DETAIL_DISABLED`다. 관리자 weather-values는 §9의 기존 경로다.
- 켜졌다고 들었는데 404 `WEATHER_DETAIL_DISABLED`가 오면(설정을 바꾼 직후 등) 그 탭에서는 다시 묻지 않는다.
- token은 Map·VWorld·geo·transport 자격증명과 달라야 하고 공백이 없어야 한다(설정 검사가 기동을 막는다).

### 10.3 흐름 (`app/services/weather_detail.py`, client `app/clients/kor_travel_weather_detail.py`)

1. `GET /v1/service/weather/resolve?lat=&lon=&radius_m=` — 20 → 50 → 100 km(공개·Map 경로와 같은 단계). `source_location_ids`(가장
   가까운 측정소 + 주변 격자 + 부분마다 값이 있는 가장 가까운 위치)와 **부분별 선택**(`current`·`forecasts.<style>`·`daily_summaries`마다
   상태와 고른 위치)을 쓴다. PinVi DB 캐시(`weather_location_links`)는 쓰지 않고, client가 (좌표, 반경)별로 **위치 집합과 선택만** 10분
   process 캐시한다. 어느 부분이든 `not_loaded`·`unavailable`인 해석은 캐시하지 않는다(적재 전·장애 중 선택을 붙잡지 않게). 어느
   반경에도 없으면 확인된 "없음". weather 좌표 범위 밖(해외에 직접 추가한 장소)은 부르지 않고 빈 카드.
2. `POST /v1/service/weather/locations/batch` — 50곳씩 청크(동시 2). 응답은 Map 묶음과 같은 모양(Map 전용 `feature_id`만 없음)이라
   `weather_map_state.py` 모델로 그대로 해석한다 — `MapWeatherLocation.feature_id`·`MapWeatherSource.feature_id`를 선택으로 바꿨고
   매칭은 `location_id`다. 특보는 같은 묶음의 `alerts`(`WeatherValueOut` 행 — 공개 경로 디코더 재사용)로 받는다.
3. 평탄화·provider 우선순위 dedupe·정규화는 §9.2와 같은 함수다. 대상 날짜가 있으면 그 KST 날짜로 자른다. 값은 캐시하지 않는다
   (weather가 Valkey 세대를 읽는다 — PinVi가 한 겹 더 두면 신선도 문구가 거짓이 된다).

**날짜 창.** `date` 없음 = 기본 카드와 같은 창(관측 + 지금부터 3일 예보 + 특보). 지난 날 = 세 구간 요약만(weather 보존 14일 밖이면 호출
없이 빈 카드). 오늘 = 관측 + 남은 예보 + 끝난 구간 요약 + 특보. 앞날 = 그날 예보(지금부터 13일 뒤까지). `daily_days`는 그날부터 오늘까지에
**하루 여유**를 더한다(상한 14) — 자정 무렵 PinVi와 weather의 "오늘"이 하루 어긋나도 대상 날짜가 창에 든다.

### 10.4 "모른다"는 "없다"가 아니다 — 오류 의미·강등

상세는 **확신할 수 있을 때만** 카드를 낸다. 아래 중 하나면 카드를 만들지 않고 503 `WEATHER_DETAIL_UNAVAILABLE`이다(웹은 기본 카드를
그대로 보인다).

- 청크 하나라도 실패했다(나머지 청크 값으로 채운 카드를 내지 않는다).
- 요청한 비특보 부분(`current`·`forecasts.<style>` 넷·`daily_summaries` 중 창이 요청한 것) 하나라도 **그 부분을 맡은 위치**(resolve가
  고른 위치)에서 "모른다": resolve가 그 부분을 `not_loaded`·`unavailable`로 답했거나, 고른 위치가 배치에서 `missing`(resolve는 값이
  있다고 했는데 지금 세대에 없다 — 세대 어긋남)이거나 묶음도 `missing`도 아니거나, 그 위치의 그 부분이 `not_loaded`·`unavailable`이다.
  다른 위치의 실패(예: 측정소의 요약이 `not_loaded`인데 요약은 KMA 격자가 맡음)는 무관하다.
- 요청한 위치 **전부**가 `missing`이다(확정된 없음이 아니라 세대 어긋남).

resolve가 `no_data`로 답한 부분(어느 위치에도 값이 없다)은 확인된 없음이다. 전부 확인됐는데 값이 없을 때만 빈 카드(200)다. 특보
`alerts.status=unavailable`은 특보만 빼고 카드를 낸다 — 특보를 모르는 것이 "특보 없음"처럼 보인다(기존 소유자 결정, 그대로 둔다).

| weather 응답 | client | PinVi 상세 라우트 |
| --- | --- | --- |
| 앞뒤 공백 제거 후 전송 불가한 헤더 문자(출력 가능한 ASCII `!`부터 `~`까지 외) | 전송·슬롯·회로 진입 전 `UPSTREAM_AUTH` | 여행 조회는 유지하고 해당 날씨만 `unavailable`, 활성 마커 조회는 503 |
| 401·403 | `UPSTREAM_AUTH`, **60초 기억**(그동안 부르지 않고 같은 오류) | 503, `Retry-After` = 남은 초 |
| 404 `Not Found`(운영 weather token 미설정·옛 weather)·problem 본문 없는 404 | `UPSTREAM_DISABLED`, 60초 기억 | 503, `Retry-After` = 남은 초 |
| `/resolve` 404(반경 안 위치 없음) | 다음 반경, 끝까지 없으면 확인된 없음 | 빈 카드(200) |
| 503 `DETAIL_UNAVAILABLE` + `retry-after: 5` | 그 code + `retry_after` | 503, `Retry-After: 5` |
| code 없는 5xx·timeout·연결 실패 | 회로 집계(3회 → 120초) | 503, `Retry-After: 5` |
| 회로 열림 | `CIRCUIT_OPEN` | 503, `Retry-After` = 회로가 시험 호출을 받기까지 남은 초 |
| 422·304 등 | `UPSTREAM_REJECTED`(PinVi가 입력을 먼저 검증) | 503, `Retry-After: 5` |
| 위 "모른다" 규칙 | `DETAIL_PARTIAL` | 503, `Retry-After`(청크 오류가 준 값, 없으면 5) |

503의 화면용 `details.reason`은 늘 `temporarily_unavailable` 하나다 — 화면은 이유와 무관하게 기본 카드로 남는다. 구체적인 code는
서버 로그(`weather_detail.unavailable`)에만 남긴다. `Retry-After`는 늘 싣는다.

**후속 — 404 구분.** weather는 "반경 안 위치 없음"과 "표면 꺼짐(운영 token 미설정)"에 같은 problem code(`HTTP_ERROR`)를 준다. client는
`detail` 문장(`Not Found` = 라우트·표면 없음)으로 가른다. weather가 그 문장을 바꾸면 꺼진 표면이 "위치 없음"(빈 카드)으로 보일 수 있다
— weather에 구분되는 code(예: `NO_LOCATION_IN_RADIUS`)를 요청할 후속이다.

**시간·동시성.** 재시도 0회, connect 2초·read 20초(weather 권장 — DB 경로 마감 15초보다 길게), 상세 요청 하나 전체 25초. worker당 동시 4,
꽉 차면 1.5초 기다리고 `BULKHEAD_FULL`(503). code 없는 5xx·전송 실패가 연속 3번이면 120초 회로 열림(`_resilience.TransportCircuit` —
transport client와 같다). code 있는 503은 weather가 살아 있다는 뜻이라 회로에 세지 않는다.

**전송.** n150 → odroid는 신뢰 LAN 안의 평문 http다(transport·공개 weather와 같은 경계 — token이 평문으로 지나간다). https로 바꾸는 것은
이 PR 범위 밖이다.

**관리자 weather-values.** token이 있으면 위 흐름으로 읽는다(특보도 같은 묶음이라 캐시 없음). 일시 장애·"모른다"는 빈 결과다(Map·공개
weather로 숨은 fallback을 하지 않는다 — §9의 원칙). 단 인증 거절·표면 꺼짐(`UPSTREAM_AUTH`·`UPSTREAM_DISABLED` — weather 쪽 설정
문제)은 기존 경로(§9)로 읽는다. `asof` 창은 사용자 상세와 같아 지난 날짜(14일 안)는 세 구간 요약이 나온다(기존 경로는 빈 결과였다).

### 10.5 켜는 순서

1. weather: `46e67fcd` 이상 배포 + `KOR_TRAVEL_WEATHER_SERVICE_READ_TOKEN` 설정(운영에서 없으면 표면 404) → `GET /v1/service/weather/status`
   200(token 헤더)과 데이터셋 `loaded`.
2. Manager: pinvi-api에 `PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN`(Manager #672). base URL은 기존 값을 쓴다.
3. 확인: `GET /trips/{id}`의 `weather_detail_available=true` → 여행 장소 배지를 눌러 예보 팝업 → API 호출 로그에
   `kor_travel_weather_detail` provider 행(`/v1/service/weather/resolve`·`/locations/batch`). 끄려면 token을 비운다(재기동).

### 10.6 trip view 세 구간 요약 — Map `daily_summaries` 퇴역 1단계 (2026-12-05)

weather `docs/design/weather-detail-state-cache.md` §9(digitie/kor-travel-weather#341)의 **1단계**다. trip view(Map 경로, 플래그 on)의
지난 일자와 오늘의 끝난 구간은 세 구간 요약으로 채운다. 그 요약을 Map `weather.daily_summaries`(weather W5 → Map Valkey 사본)가 아니라
kor-travel-weather service 표면에서 직접 읽는다(`app/services/trip_weather_summaries.py`). 관측·예보(`current`·`forecasts`)와 특보는
그대로다(Map 배치 + weather `/markers`). 단건 카드(`weather_card.py`)는 원래 요약을 읽지 않는다.

- **위치 선택**: 좌표마다 `GET /v1/service/weather/resolve`(20 → 50 → 100 km, client의 10분 캐시)의 **`daily_summaries` 선택**(요약이
  실제로 있는 가장 가까운 위치) 하나 — 상세(§10.3)와 같은 resolve다. 같은 좌표는 한 view에서 한 번만 묻는다. 고른 위치는 Map 해석
  캐시 행(`weather_location_links.measurement_point["daily_summary"] = {location_id, resolved_at}`, 7일, 좌표 일치)에 남겨 다음 view —
  차가운 worker 포함 — 는 resolve 없이 배치만 부른다. resolve의 다른 부분이 "모른다"여도 요약 선택이 `ok`면 남긴다(client의 10분
  캐시는 그런 해석을 캐시하지 않는다). 선택은 그 view의 Map 해석이 행을 쓴 뒤에 남긴다(행이 없으면 다음 view). Map 해석이 행을 다시
  쓰면(7일 TTL·좌표 변경, 그리고 핵심 부분이 `not_loaded`·`unavailable`이라 `stale`인 행은 15분(`STALE_RETRY`)마다) `_persist`가
  `measurement_point`를 통째로 새로 써서 남긴 선택도 사라지고, 다음 view가 다시 고른다. 배치가 고른 위치를 `missing`으로 답하거나
  그 위치의 요약 부분이 `ok`가 아니면(`no_data` 포함 — 다시 만든 세대에서 같은 id가 남았지만 요약이 없어졌다) 그 위치로는 "없음"을
  말할 수 없으므로 그 view는 "모른다"이고, 그 좌표의 resolve 캐시와 **그 위치를 가리키는** 남긴 선택만 지운다(그 사이 더 새 선택이
  써졌으면 남긴다).
- **값**: 고른 위치들(중복 제거, 50곳씩)을 `POST /v1/service/weather/locations/batch`(`sections=["daily_summaries"]`, `daily_days` = 가장 이른
  지난 일자부터 오늘 + 하루 여유, 상한 14)로 읽는다. 오늘 포함 14일보다 오래된 일자는 weather 보존 밖이라 묻지 않는다(확인된 없음 —
  종전 Map 14일과 같다).
- **예산·동시성**: 요약은 좌표만 있으면 되므로 Map 해석과 **동시에** 자기 task로 시작한다. view는 자기 예산(기본 1.5초)만큼만
  기다리고, 늦은 조회는 상한 25초까지 뒤에서 끝나 resolve 캐시와 남긴 선택을 채운다(다음 view가 쓴다). trip 요약은 weather 상세
  client의 worker당 동시 4자리 중 **worker 전체에서 2자리**만 쓴다(모든 view·task가 나누는 semaphore) — 나머지는 사용자가 연 상세의
  몫이라 요약이 몰려도 상세가 `BULKHEAD_FULL`이 되지 않는다. 결과는 지표 `pinvi_trip_weather_summary_features_total{outcome}`
  (`persisted`·`resolved`·`none`·`unknown`·`budget_exceeded`·`no_client`)와 로그 `trip_weather_batch.summary_budget_exceeded`로 본다. 지난 여행(오늘 이후 일자 없음)은 관측·예보·특보가
  어느 날짜에도 들지 않으므로 Map 배치와 `/markers`를 부르지 않는다.
- **"모른다"**(그 날 다른 값이 없으면 `unavailable`, 앞날에는 영향 없음): weather 상세 client 없음(token 미설정), resolve 실패, 선택이
  `not_loaded`·`unavailable`, 그 위치의 청크 실패·`missing`(세대 어긋남)·요약 부분 `not_loaded`·`unavailable`, view 예산 초과.
  **Map으로 되돌아가지 않는다**(단일 원천). 반경 안 위치 없음·선택 `no_data`·요약 슬롯 없음은 확인된 없음(`no_data`)이다.
- **Map에 요약 0건 보장**: `kor_travel_map_weather.WeatherSection`이 `current`·`forecasts`뿐이고, Map client는 `sections`를 늘 명시해서
  보낸다(인자 생략 = `current,forecasts`; Map은 생략을 "전부"로 읽으므로 빈 목록·생략을 보내지 않는다, 다른 값은 `ValueError`).
  해석기(`weather_map_resolver.RESOLVER_SECTIONS`)도 같은 둘만 묻는다. 계약 시험이 PinVi 부분 = `{current, forecasts}` ⊂ Map 계약을 핀한다.
- 공유 화면(링크로 보는 여행)도 같은 경로다(서버가 읽는다 — 상세 라우트는 여전히 멤버 전용). Telegram 일일 안내는 요약을 읽지
  않는다(`summary_client=None` — 오늘·내일 예보용이고 아침 발송 때는 끝난 구간이 없다. 오늘은 관측·예보가 있어 내용이 같다).
- **Map 묶음 해석은 `daily_summaries`·`current` 키가 없어도 된다**(`MapWeatherBundle`의 두 필드 `= None`). 2단계가 Map 묶음에서
  `daily_summaries` 키를 지워도 PinVi 해석이 깨지지 않는다 — 계약 시험이 키 없는 묶음을 해석하고, 재vendor 때 그 필드가 Map 계약에서
  빠져도 통과하게(`_MAP_OPTIONAL_FIELDS`) 핀했다. 같은 모델을 쓰는 weather 상세 묶음은 계속 요약을 준다.
- vendored weather service OpenAPI(`kor-travel-weather-openapi.json`)는 그대로다 — 상세가 이미 `daily_summaries`·`daily_days`를 쓴다.

**배포 뒤 확인**(PinVi 배포 절차는 [runbooks/deploy.md](../runbooks/deploy.md)):

1. 전제: pinvi-api에 `PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN`이 있어야 한다(§10.2). 없으면 지난 일자 요약이 `unavailable`로 보인다 —
   `GET /trips/{id}`의 `weather_detail_available=true`로 확인.
2. PinVi API 호출 로그(관리자 화면, provider `kor_travel_weather_detail`)에 지난 일자가 있는 여행을 연 뒤 `/v1/service/weather/resolve`·
   `/v1/service/weather/locations/batch` 행이 생긴다.
3. **Map이 PinVi로부터 받는 `daily_summaries` 요청 0건**(Map 쪽은 읽기만 — Map `/v1/service/weather/*`의 소비자는 PinVi뿐이다, 설계 §9 표):
   - GET 표면(`/nearest`·`/locations/{id}`)은 `sections`가 query라 Map API 컨테이너의 uvicorn 접근 로그(Map entrypoint는 끄지 않는다 —
     기본 켜짐, 2026-12-05 Map `origin/main` `docker/api-entrypoint.sh` 기준, 형식 `"GET /경로?query HTTP/1.1" 200`)에 남는다. n150에서
     읽기만 한다(`/locations?near=`·`?bbox=` 목록과 `POST /locations/batch`는 `sections`가 없는 것이 정상이라 대상에서 뺀다):

     ```bash
     C="$(docker ps --format '{{.Names}}' | grep -iE 'map.*api' | head -n1)"   # Manager registry의 Map API 컨테이너
     SINCE='2026-12-06T00:00:00'                                               # PinVi 배포 시각(UTC)
     get_lines() {   # Map에 온 GET /nearest·/locations/{id} 접근 로그 줄만
       docker logs --since "$SINCE" "$C" 2>&1 |
         grep -E '"GET /v1/service/weather/(nearest|locations/[^/?" ]+)(\?[^" ]*)? HTTP'
     }
     get_lines | wc -l                              # 표본 수(0이면 그 사이 GET 요청이 없었다 — 판정 보류)
     get_lines | grep -c 'sections=daily_summaries' || true # 0이어야 한다(0건이면 grep이 1로 끝난다)
     get_lines | grep -vc 'sections=' || true               # 0이어야 한다(생략 = Map에서 "전부" = 요약 포함)
     ```

     `locations/[^/?" ]+`는 `/locations/{id}`만 맞는다(`/locations?near=`·`/locations/batch`(POST)는 맞지 않는다).
   - `POST /v1/service/weather/locations/batch`는 `sections`가 본문이라 Map 접근 로그로는 가를 수 없다. 배포한 PinVi revision(Manager
     `.env`의 `PINVI_SOURCE_REVISION`)이 이 변경을 담는지로 판정한다 — 이 revision의 PinVi는 타입·client 검사로 Map에 요약을 보낼 수 없다.
   - 2단계(Map `T-STATE-WEATHER-DAILY-RETIRE`)가 Map에서 `daily_summaries` 부분을 없애면 옛 PinVi의 요청은 422로 드러난다 — 그 전에 이
     배포가 운영에 있어야 한다(설계 §9 순서).

---

## 11. 참고

- 서비스 정본 문서: `kor-travel-weather` `docs/weather-api.md`,
  `docs/architecture/rest-api.md`, `docs/integration-map.md`
- **`kor-travel-weather` ADR**: 072(bitemporal), 089(fact 식별), 074(append-only),
  062(보존)
- Pinvi 현재 계약: [`kor-travel-map-rest-api.md`](kor-travel-map-rest-api.md) §2.6/2.6a/2.6b
- 결정: **Pinvi ADR-068** (`docs/decisions.md`), Map 경유 읽기 **Pinvi ADR-077**·**kor-travel-map ADR-114** W7 — §9,
  장소 날씨 상세 직접 읽기 **Pinvi ADR-086**·**kor-travel-weather ADR-107**·**kor-travel-map ADR-135** — §10
- 운영 호스트 전환(계획·미구현): **Pinvi ADR-074**(proposed) · **Manager ADR-58**(proposed,
  `kor-travel-docker-manager` `docs/decisions.md`) — §8

> ⚠️ **ADR 번호는 저장소마다 독립이다.** 이 문서에는 세 저장소의 ADR이 등장하며
> `ADR-062`만 해도 셋이 서로 다르다 — Pinvi 062(동의 이력), `kor-travel-map`
> 062(weather 공개 API), `kor-travel-weather` 062(보존). **항상 저장소 이름을 앞에
> 붙여 적는다**(`AGENTS.md` 관례).

- 실행: [`docs/execplan/t-359-weather-source-cutover.md`](../execplan/t-359-weather-source-cutover.md)

## 2026-11-04 — Map 수집 상태의 카드 전달과 후보 선택 캐시

Map의 freshness.stale(SLA 초과)와 source_status=stale(원천의 지연된 성공 집합 재사용)는 다른 상태다. Pinvi는 둘 중 하나라도 해당하면 그 부분에서 실제 생성한 WeatherFact에 source_stale를 붙인다. provider 중복 제거·일자 필터 후 선택된 사실만 카드 is_stale에 집계한다. 위치 roster와 좌표 해석 캐시 stale는 이 판단에 쓰지 않는다. 빈/실패 부분은 기존 no_data/not_loaded/unavailable 규칙을 유지한다.

여행·공유 공통 요약과 장소 기온 팝업은 오래된 정보 포함을 카드 범위의 경고로 표시한다. fresh 관측과 지연된 예보가 함께 있어도 현재기온 한 값이 오래됐다고 표현하지 않는다. 직접 weather 응답에는 수집 SLA 근거가 없어 내부 기본값을 유지하며 wire 허용 필드에 source_stale를 추가하지 않는다.

이전 source 목록 캐시에 Map 후보 수정이 가려지지 않도록 measurement_point.selection_version=2를 기록한다. 구버전 캐시는 재해석 성공 후 새 버전으로 재사용하며 실패·동시 요청에서는 재시도가 가능하다. 7일 TTL·stale 행 15분 재시도와 resolved_via 소유 경계를 유지한다. 플래그를 끄면 신·구 Map 행 모두 직접 경로의 캐시로 쓰지 않는다.

운영 후속 담당자는 Map #1446 수정이 실제 모든 요청 처리 인스턴스에 반영된 뒤 Pinvi 소비자를 배포해야 한다. OpenAPI bytes만으로 런타임 코드 반영을 증명할 수 없다. 이 작업에서는 운영 접속·배포·검증을 하지 않으며 최종 운영 확인은 사용자 지시에 따라 Claude Code 담당이다.

Map #1446 병합본은 a69d188d8c78ea573afc6e862f8ec9e0aa423ec0이다. 소비자 service provenance와 예제의 expected source revision은 이 버전으로 결박한다. admin/service/user wire bytes와 capability generation은 그대로이며 과거 receipt·pair source 선언을 새 실행 증거로 바꾸지 않는다. 최종 운영 확인에서는 기존 Map weather 플래그와 Valkey의 과거 요약 적재 상태를 함께 확인해야 한다.


## #673/#675 보완 — 요약·관리자 소스·신선도

날짜 요약은 기온·최저/최고·하늘·강수 종류/확률/양을 앞세운 최대8개 대표 사실을 보여준다. 같은 물리량·표시 단위에서 관측은 가장 최신, 예보는 날짜 안 가장 이른 유효 시각을 선택하고, 같은 시각은 서버 provider 우선순위를 따른다. 평균·범위를 계산하지 않는다. 체감온도는 기온이 아니며 1시간 강수량은 기간 강수량과 합치지 않는다. deg_c/deg_f/ug/m3는 표시 기호만 바꾸고 단위 누락을 추측하거나 WEATHER_CODE를 SKY로 변환하지 않는다. 실제로 선택한 사실의 출처만 표시하고 카드 전체 stale 경고는 보존한다. 항목·출처는 모바일에서 줄바꿈한다.

관리자는 사용자와 같은 플래그의 소스를 공통 collect_weather_values로 읽는다. 기존 admin/operator 권한과 비공개 feature의 admin 상세 좌표를 유지하며 숨은 direct fallback은 없다. Map의 원천 dataset_key/정수 registry 정보는 없으므로 null이고 known_at은 실제 값을 보존한다. stale는 선택된 사실의 source_stale에서만 얻는다. 로딩은 확인 중, 실패·빈 결과·최신 메타 부재는 판정 불가, 값과 메타가 있고 false이면 지연 신호 없음으로 표시한다. false만으로 fresh를 단정하지 않는다. 기존 단건 collector는 장애와 무자료를 빈 결과로 축약하므로 관리자도 이를 거짓으로 구별하지 않는다.

직접 경로 latest/forecast는 TaskGroup으로 실패·호출자 취소 때 형제 작업의 cleanup까지 회수한다. source 선택·예산은 관리자와 사용자에 공통이며 좌표 상세 조회 시간까지 포함하는 endpoint 전체 예산은 아니다. WSL 검증만 수행하며 최종 prod 확인은 Claude Code가 담당한다.


기상청 provider의 SKY만 [기상자료개방포털 코드표](https://data.kma.go.kr/data/rmt/rmtList.do?code=400&pgmNo=570&tabNo=2)의 설명으로 표시한다(과거 자료 코드도 보존). 다른 provider의 SKY와 WEATHER_CODE는 이 표로 해석하지 않는다. 원천 설명이 있으면 그대로 우선하며 모르는 코드는 추측하지 않는다.


최종 리뷰 보완: 알려진 SKY 코드가 숫자 또는 문자열이면 같은 설명을 표시하고 실제 설명·미지 문자열은 원문 우선이다. 관리자 행의 식별자는 provider·단위를 포함해 null dataset의 정규화 alias가 충돌하지 않게 하며 provider도 화면에 표시한다.

## #637 공식 발표 관측 계약 동기화

Weather201의 실제 병합 d8534aeae8852f9c514e39d625ea7dded956f3ed에서 OpenAPI 전체 bytes를 재동기화했다. SHA256은63ff8f07c0d51cfec7011f3f470f0ffc27392c0d8832b388d5368199ba645273이다. 기존 LocationOut/WeatherValueOut/MeasurementPointOut/NearbyOut 필드 계약은 같으며 별도 alert_events 공개 method와 DTO만 추가한다. 운영의 구형 weather에는 새 경로가 없을 수 있으므로 안전한 확인 실패로 표시하고 원천 API 직접 호출로 우회하지 않는다.

소비자는 namespace/BJD·timezone-aware 시각·strict bool·완결성/최신성을 검증한다. absence_is_clear=false만 허용한다. 원천 회차는 unresolved이며 공식 발표·action 단위로만 중복을 제어한다. [알림 경계](telegram.md) §11을 따른다.

### #621 WSL 재개 보완의 검증 경계

직접 해석 첫 미스의 빈 응답→별도 배경 채움→다음 hit를 실제 소유 PG/API/loopback HTTP로
확인했다. 같은 feature의 중복 예약·좌표 변경·commit 중 새 예약·Map/로컬 행 삭제 뒤 늦은
완료·30초 음성 캐시·종료 취소를 회귀로 고정한다. 외부 feature 삭제는 캐시 표에 FK/삭제
marker가 없으므로 추정하지 않는다.

resolve 전용 read45초 override는 client 기본 timeout을 수정하지 않는다. 느린5xx의 재시도
임계는 기본/override read 중 짧은 값의 절반이며, 실제 전송 trace로 풀 대기 뒤 남은 원격
예산을 판정한다. 기존 host/endpoint·짧은 budget·세대·half-open·취소 계약을 유지한다.
API 생성부와 독립 CLI의 실패/취소 관측도 공통 bounded queue로 연결했다. 공개 오류
응답과 schema는 바뀌지 않는다. 정확 source hash·명령별 증거는
`docs/reviews/pinvi-616-621-wsl-resilience.json`이 정본이다.
