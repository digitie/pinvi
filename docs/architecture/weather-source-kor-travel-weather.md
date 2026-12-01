# 날씨 소스 이관(kor-travel-map → kor-travel-weather) — 설계 문서

> 이 문서는 **ADR-068**의 세부 설계다. 결정과 상태는 [ADR-068](../decisions.md#adr-068-날씨-소스를-kor-travel-map에서-kor-travel-weather로-이관한다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-068과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-068 결정 N`·`ADR-068 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 날씨 소스를 `kor-travel-map`에서 `kor-travel-weather`로 이관한다 (기상청 커버리지 게이트 조건부)

- **상태**: accepted (설계 확정, cutover는 게이트 G-1 조건부). 결정 8의 보존 목표치·G-3 임계는
  ADR-073이 개정했다(보존 요구 15일 → 7일, 가드 임계 15일 → 6일)
- **날짜**: 2026-09-17
- **결정자**: 사용자 + Claude
- **참조**: T-359(설계) ~ T-367, `docs/integrations/kor-travel-weather.md`,
  `docs/execplan/t-359-weather-source-cutover.md`
- **대체**: 없음. Pinvi ADR 중 "날씨 소스는 `kor-travel-map`"을 **명시 결정한 ADR은
  존재하지 않는다** — 관행으로 굳었을 뿐이다(ADR-015/026은 지도 클라이언트와 HTTP 계약
  전환이지 날씨 소유권이 아니다). 본 ADR이 그 공백을 처음으로 명문화한다.
  feature/지도 도메인 소유권은 그대로 `kor-travel-map`이다.

### 컨텍스트

Pinvi는 날씨를 전량 `kor-travel-map`의 feature API에서 받는다 — 단건
`GET /v1/features/{id}/weather`, 시점 조회 `…/weather/snapshot`, 여행 일자
`POST /v1/features/weather/batch`, Admin `…/admin/features/{id}/weather`. 진입은
**client 두 파일**이다 — 사용자 경로 3개는 `apps/api/app/clients/kor_travel_map.py`
(`feature_weather`가 `/weather`와 `/weather/snapshot` 둘을 겸한다, `get_weather_batch`),
Admin 1개는 별도 transport인 `apps/api/app/clients/kor_travel_map_admin.py`
(`get_feature_weather`)다.

형제 저장소 `kor-travel-weather`가 독립 날씨 서비스로 운영 중이다(2026-08-30 최초 커밋,
141 커밋, 운영 인스턴스 `git_commit 3411ecc` 확인). 그 저장소의
`docs/integration-map.md`는 Pinvi를 **명시적 1급 소비자**로 적고 호출 순서까지
규정해 뒀으나, 양쪽 어디에도 실제 연동 코드는 없다. Pinvi가 첫 소비자가 된다.

날씨를 전용 서비스가 갖는 편이 경계상 옳다 — `kor-travel-map`은 장소/축제/가격 도메인을
갖고, 날씨는 장소에 종속되지 않는 독립 시계열이다.

### 결정

1. **Pinvi의 날씨 소스를 `kor-travel-weather` 공개 REST(`/v1/weather/*`)로 이관한다.**
   `kor-travel-map`의 weather 4개 소비 경로는 전환 완료 후 제거한다.
2. **Pinvi 공개 계약의 경로·응답 셰입은 바꾸지 않는다.**
   `GET /features/{id}/weather`, `TripViewDay.weather_by_feature_id` + `weather_cards`를
   유지하고 `location_id`를 web/mobile에 노출하지 않는다. 소스 교체를 API 내부에 가둔다.
   **예외 둘을 명시한다.**
   - **`?asof=` 의미가 좁아진다.** 대상 서비스에는 시점 조회 엔드포인트가 없고 보존이
     2일이라, `target_at`이 과거인 조회는 결정 8의 스냅샷이 붙기 전까지 `no_data`가 된다.
     경로·파라미터는 남지만 **동작 범위가 줄어드는 공개 계약 변경**이다.
   - **Admin weather-values는 셰입이 바뀐다.** `AdminFeatureWeatherMetric`의
     `provider_dataset_id`(int)·`dataset_display_name`(str)은 `kor-travel-map`의 정수
     dataset registry에서 오며 `kor-travel-weather`에 **대응물이 없다**. `known_at`도
     nullable이 된다. 세 필드를 nullable로 넓히고 Pydantic·Zod·Admin 테이블 렌더러를
     함께 고친다. 없는 값을 지어내 채우지 않는다 — provenance 표면에서 거짓 lineage는
     금지다.
3. **`feature_id` ↔ `location_id` 해석은 Pinvi가 소유·캐시한다**
   (`app.weather_location_links`). `/v1/weather/resolve`는 응답이 3.1 MB이므로 좌표
   해석 1회용으로만 쓰고 조회 경로에 두지 않는다.
4. **번들 구성원 전체(`source_locations`)를 캐시하고 합산한다.** 대표 `location` 하나만
   쓰면 기상청 예보가 조용히 누락된다(실측 확인).
5. **`card_key := location_id`**. 현재 `weather_cards` 파티션 불변식(Pydantic + Zod)을
   그대로 유지한다.
6. **cutover는 게이트 G-1에 건다** — `kor-travel-weather`가 임의 좌표에 대해 KMA 격자
   앵커를 provisioning하기 전에는 전환하지 않는다. 2026-09-17 실측 기준 전국 KMA 격자
   앵커는 `e2e-seoul` 1개뿐이고, 실제 관광지에서는 상용 provider 예보만 잡힌다.
   G-1은 표본 좌표 커버리지 테스트로 **기계적으로** 강제한다.
   6b. **cutover는 게이트 G-2(개인정보 처리방침 정합)에도 건다.** 현재
   `docs/compliance/data-policy.md`는 날씨 출처를 "기상청"으로 적고 제공 provider가 전부
   국내 공공기관이므로 **국외 이전 의무가 발생하지 않는다**고 선언한다. 상용 provider
   (OpenWeatherMap·WeatherAPI·wttr.in·Open-Meteo 등 국외 사업자)의 값을 표시하는 순간 그
   선언이 사실과 어긋난다. 처리방침·위탁 목록 갱신과 국외 이전 판단을 마치기 전에는
   비KMA provider 값을 사용자에게 **표시하지 않는다**. 이는 UX 판단이 아니라 법적 의무다.
   **갱신을 마친 뒤에는 표시한다** (사용자 결정 2026-09-17) — 단 카드에 **출처(provider)를
   명시**해 사용자가 기상청 값과 상용 값을 구분할 수 있게 한다. 즉 순서가 고정이다:
   처리방침 갱신 → 출처 표기 구현 → 표시 허용.
7. **KMA 격자 provisioning은 `kor-travel-weather`가 구현한다.** Pinvi는 provider 원천
   변환을 작성하지 않는다(금지룰 3 유지).
8. **과거 날씨는 `kor-travel-weather`의 보존 연장으로 해결한다** (사용자 결정
   2026-09-17, 선택지 C). Pinvi는 별도 스냅샷 테이블을 만들지 않는다.
   `kor-travel-weather` 기본 보존은 2일(`known_at` day partition drop)이고 Pinvi는 여행
   기록 앱이므로 지난 여행 일자 날씨가 필요하다. Pinvi는 `known_at`을 항상 "지금"으로만
   보내 왔으므로 bitemporal replay 손실은 없고, 손실 축은 `target_at` 과거 구간 하나다.
   **연장 목표치는 15일로 확정됐다**(사용자 결정 2026-09-17, 반영 예정 — 아직 배포되지
   않음). 그쪽 ADR-062가 선언한 3년 목표의 일부만 먼저 배포하는 것이며, 15일은 **여전히
   짧다** — 여행 종료 15일이 지난 뒤 상세를 열람·공유하면 그 날짜의 과거 날씨는 여전히
   `no_data`다. 이 잔여 한계를 감춘 채로 "과거 날씨 지원"이라고 표기하지 않는다.
   **이는 외부 저장소 소관이며 게이트 G-3으로 건다.** 두 결과를 감수한다:
   - **소급되지 않는다.** 보존을 늘려도 이미 drop된 partition은 돌아오지 않는다.
     연장 시점 이전 여행의 날씨는 영구 소실이다.
   - **외부 설정에 종속된다.** 보존이 되돌아가면(15일 미만으로 후퇴) 과거 여행 날씨가
     조용히 사라진다. Pinvi 측에 보존 지평 가드(**임계 15일** 미만이면 실패하는 점검,
     T-367)를 둔다.
   - **→ 2026-10-13 개정(ADR-073)**: 목표치 15일은 **7일**로, 가드 임계 15일은 하루 여유를
     둔 **6일**로 내려갔다. `kor-travel-weather` 보존이 16일에서 7일로 줄었기 때문이다. 위
     15일 서술은 결정 당시 기록으로 남긴다 — 현재 기준은 ADR-073이다.
9. **`retired` 상태는 선행 feature batch에서 가져온다** — flag off인 구 경로와
   Admin weather-values(T-364)에 적용된다. 날씨 서비스는 feature lifecycle을
   모르므로 판정처를 옮긴다. `suppressed`/`missing`이 이미 그 구조다.
   **9b(2026-09-17, T-363 구현 중 사용자 결정으로 개정)**: **trip view(P4, flag
   on)에는 결정 9를 적용하지 않는다.** weather 조회는 feature batch 파이프라인과
   완전히 분리한다 — `resolved_features`/`resolution_states`를 주고받지 않는
   별도 함수(`app/services/trip_weather_batch.py`)로 두고, POI 자신의
   `feature_snapshot.coord`(POI 추가 시점에 저장된 Pinvi 소유 값)만으로 동작한다.
   그 결과 이 경로는 `retired`/`suppressed`/`missing`을 내지 않고
   `found`/`no_data`/`unavailable` 셋만 낸다 — feature가 관리상 사라졌어도 POI가
   좌표를 들고 있으면 그 물리적 지점의 날씨를 그대로 보여준다(날씨는 장소의 행정
   상태를 모른다는 원칙을 극단까지 적용). 단건(T-362)은 POI 문맥이 없어(bare
   `feature_id`만 받음) 이 분리가 불가능하므로 결정 9의 원 설계 그대로 유지한다.
10. **provider 우선순위를 Pinvi 상수로 고정한다** — KMA > AirKorea(대기질) > 상용,
    동률 시 `known_at` 최신. 한 location에 provider별 어휘 두 벌이 동시에 오므로 `unit`
    필드를 항상 읽고 가정하지 않는다.
11. **(2026-09-17 사용자 결정, T-364 구현 중 추가) `kor-travel-map`은 weather 관련
    기능을 `kind='weather'` feature type을 포함해 완전히 제거할 예정이다 — weather
    feature 개념은 Pinvi(=`kor-travel-weather` 소비)에만 남는다.** 데이터 복원·
    하위 호환은 고려 대상이 아니다(map 쪽 weather 데이터/feature는 소급 보존
    없이 사라진다). 이 결정은 이관 이유(결정 없음)를 강화할 뿐 아니라 새 공백을
    만든다 — `FeatureMapView.tsx`의 `WeatherMarker`는 지금 map의 `kind='weather'`
    feature inbounds 조회로 **위치**를 얻는데, map이 그 feature type을 없애면 이
    marker들이 조용히 0개가 된다. `kor-travel-weather`는 "feature"가 아니라
    "location" 개념만 가지므로 marker 위치 공급에는 **새 경로**(viewport 기준
    location 목록 조회, 해당 서비스가 그런 API를 갖고 있는지부터 확인 필요)가
    필요하다 — 단순 소스 교체가 아니라 별도 설계 대상이다. **범위 밖으로 남기고
    후속 task(T-368, 미정)로 연다** — `docs/integrations/kor-travel-weather.md`
    §4.6 참조.
12. **(2026-09-18, T-368 조사·구현) 위 결정 11의 "공백" 우려는 조사 결과 이미
    현실이었다 — `FeatureMapView.tsx`가 지도 마커를 가져오는 유일한 경로가
    `weather` kind를 기본에서 이미 제외하고 있어 weather marker가 운영에서
    하나도 표시되지 않고 있었다.** 사용자 판단: 단순 원복이 아니라 **이번
    기회에 제대로 완성한다** — `kor-travel-weather`의 `GET /v1/weather/nearby`
    (반경 기반, 위치+현재값을 한 번에 줌)를 직접 조회하는 완전히 독립된 새
    endpoint(`GET /weather/markers-in-bounds`)를 만든다. `kor-travel-map`을
    전혀 참조하지 않으므로 결정 11이 만든 정합 문제 자체가 사라진다. 부수
    결정: (a) 전국 스케일(zoom<8)에서는 표시하지 않는다 — bbox가
    `kor-travel-weather` 반경 상한(500km)을 한 번의 원형 쿼리로 못 덮는다.
    (b) `condition`(맑음/흐림/비/눈)은 provider마다 하늘상태 코드 체계가 달라
    안전하게 정규화 못 하므로, 강수 신호가 있을 때만 rainy/snowy로 판정하고
    없으면 항상 cloudy다 — **sunny는 절대 반환하지 않는다**(결정 없이 "맑음"을
    단정하지 않는다는 기존 원칙의 연장). (c) 온도를 못 구한 location은 목록에서
    뺀다 — 예전처럼 `0`으로 가장하지 않는다. 상세는
    `docs/integrations/kor-travel-weather.md` §4.6/§7-3, `docs/api/weather.md`.
13. **(2026-09-18, T-365 완료) G-1은 원래 기준(전국 임의 좌표) 미달 상태로 영구
    수용하고 cutover를 완료한다.** N150 프로덕션 재실측: KMA 격자 앵커 128/1,432
    location(~9%, 수도권·강원 위주 — 2026-09-17의 1개에서 128배 증가했으나 여전히
    부분적). 사용자 판단: "g1은 더 개선 불가"로 명시 승인 — `kor-travel-weather`
    저장소 쪽 KMA anchor 확장은 Pinvi 소관 밖(금지룰 3)이라 그 완료를 무기한 기다리지
    않는다. G-2(T-366)는 이미 해소, G-3(T-367 guard)은 자연 증가 중(실측 시점 약
    9.6일, 15일 목표를 향해 계속 증가)이라 두 게이트는 이 결정을 막지 않는다. 실행:
    세 flag(`pinvi_kor_travel_weather_{single_feature,trip_view,admin}_enabled`)를
    기본값 전환이 아니라 **완전히 삭제**하고, `kor_travel_map.py`/`kor_travel_map_admin.py`의
    구 날씨 client 메서드(`get_weather_batch`/`feature_weather`/`get_feature_weather`)와
    관련 dataclass·decode 헬퍼·상수를 전량 삭제했다 — 대체 코드 경로가 없는 flag는
    의미 없는 dead config라는 이 프로젝트의 anti-backward-compat-shim 원칙을 그대로
    적용했다. `build_trip_view`의 `weather_client`는 계속 Optional로 남긴다 — MCP
    tool registry(`apps/api/app/mcp/tools/registry.py`)가 weather client를 전혀 주입하지
    않으므로, 미주입 시 POI마다 균일하게 `unavailable`로 표시하는 fallback이
    필요하다(feature 해석 상태와 무관 — 결정 9b "완전 분리"를 fallback 경로에도
    동일 적용). 상세는 `docs/integrations/kor-travel-weather.md` §7-4.

### 근거

- 실측이 문서 주장을 뒤집었다. 서울시청 `/resolve`의 대표 location은 AirKorea
  측정소였고 KMA 예보는 **다른** location에 있었다. 대표 location 단건 조회는
  `openweathermap`만 돌려줬다 — 결정 4는 이 실측에서 나왔다.
- 공간 커버리지 자체는 충분하다(표본 8개 관광지 최근접 앵커 0.1~7.7 km). 막는 것은
  밀도가 아니라 **출처**다 — 결정 6.
- 공개 계약 유지(결정 2)로 web/mobile/`packages` 변경이 사실상 0이 되고, 되돌리기가
  서버 feature flag 하나로 끝난다.

### 결과

- `apps/mobile`에는 날씨 코드가 없으므로 이관 대상이 아니다.
- 일출/일몰(KASI, ADR-055 `app.trip_day_rise_sets`)은 Pinvi 자체 소유라 무관하다.
- 인증이 사라진다 — `kor-travel-weather` 공개 read는 토큰이 없다. ServiceToken 배선이
  weather 경로에서 빠진다.
- 캐싱 책임이 Pinvi로 온다 — 대상 서비스는 ETag/Cache-Control/rate limit이 없다.
- 특보(`alerts[]`)를 직접 받게 되어 신규 표면을 붙일 여지가 생긴다(범위 밖, 후속).
- `kor-travel-map`은 weather 생산을 계속한다. 이 ADR은 map의 ADR-062를 되돌리지 않고
  **소비자 하나가 빠지는 것**이다. map 측 중복 투자 고지 여부는 사용자 판단으로 남긴다.
- `kor-travel-map`의 `weather-feature-normalization.md`에 있는 "PinVi는 별도 weather DB를
  만들지 않는다"는 문장은 map을 소스로 쓰는 전제에서 쓰였다. 결정 8이 그 전제를 대체한다.
- **개인정보 처리방침·위탁 목록이 갱신 대상이 된다** — 결정 6b. `docs/compliance/
data-policy.md`의 "날씨: 기상청"과 "국외 이전 의무 발생 안 함"이 사실과 어긋나게 된다.
- **web 변경은 0이 아니다.** `TripWeatherSummary.tsx`의 `WEATHER_LABELS`·`WEATHER_RE`·
  `DUST_RE`는 KMA 코드 전용이라 상용 어휘(`TEMP`/`HUMIDITY`/`WIND_SPEED`/`PRECIP_PROB`
  등)를 **한 건도 인식하지 못하고 조용히 버린다**. metric key를 서버에서 정규화하거나
  클라이언트 분류기를 함께 고쳐야 한다 — 어느 쪽이든 T-362/T-363 범위다.
- **`kind='weather'` feature 표면은 그대로 남는다.** map이 KMA 격자마다 weather-kind
  feature를 계속 생성하고 Pinvi 지도는 그것을 `WeatherMarker`로 그린다
  (`FeatureMapView.tsx`). 즉 marker의 **존재**는 map feature에서, marker에 채울 **값**은
  weather 서비스에서 오는 이원 구조가 된다. 이 분기를 T-362에서 명시적으로 다룬다.

### 후속

- 설계 정본: `docs/integrations/kor-travel-weather.md`
- 실행: `docs/execplan/t-359-weather-source-cutover.md` — P0~P7, flag 기반
- Task: **T-359**(P0 설계, 완료) · **T-360**(P1 client) · **T-361**(P2 해석·캐시) ·
  **T-362**(P3 단건) · **T-363**(P4 Trip view) · **T-364**(P5 Admin) ·
  **T-365**(P6 기본값 on + 구 경로 제거, G-1·G-2·G-3 게이트) ·
  **T-366**(P7 처리방침 갱신 + 출처 표기 — G-2 해소, T-365보다 선행) ·
  **T-367**(보존 지평 가드 — G-3 회귀 탐지)
- **사용자 결정 완료(2026-09-17)** — 설계 문서 §7에 확정 기록:
  - 과거 날씨 = **C**(`kor-travel-weather` 보존 연장). Pinvi 스냅샷 테이블은 만들지
    않는다 → 게이트 **G-3**.
  - 상용 provider = **처리방침 갱신 후 표시**하되 카드에 출처를 명시한다.
- 남은 외부 의존 둘 다 `kor-travel-weather` 소관: **G-1**(KMA 격자 커버리지),
  **G-3**(보존 연장).
- **T-363 진행 상황(2026-09-17)**: 백엔드(`trip_weather_batch.py` 신설, flag
  `pinvi_kor_travel_weather_trip_view_enabled`, 통합테스트 12건) 완료 — 결정 9b
  (feature batch와 완전 분리)까지 반영. e2e 코드(`startWeatherProxy`, flag-on
  sub-test, `live-mutating-e2e.md` 실행 절)도 완료했으나 **실행은 보류** —
  kor-travel-map 운영 DB에 `retired`/`suppressed` fixture가 0개라 Admin UI에서
  더미 feature를 만들어야 하는데 그 생성 토큰이 서버엔 SHA-256 해시로만 있어
  (원문은 admin BFF만 앎) 의도적으로 프로그램적 우회가 막힌 경로였다.
- **T-367 완료(2026-09-17)**: 보존 지평 가드(`pinvi_weather_retention_horizon_guard`
  Dagster asset, 매일 KST 05:00) — 실효 보존을 직접 측정해 15일 미만이면 실패한다
  (임계는 ADR-073으로 2026-10-13부터 6일 — 보존 7일에 하루 여유).
  게이트 G-3 자체는 해소하지 않는다(외부 선행 조건은 그대로) — 회귀를 잡는 상시
  감시다.
- **T-368 완료(2026-09-18)**: 결정 12 참조 — `kor-travel-map`을 전혀 거치지 않는
  `GET /weather/markers-in-bounds` 신설로 지도 weather marker를 완성했다.
- **T-364 완료(2026-09-17)**: Admin weather-values를 flag
  `pinvi_kor_travel_weather_admin_enabled`(기본 off)로 전환. `AdminFeatureWeatherMetric`의
  `provider_dataset_id`/`dataset_display_name`/`known_at`을 nullable로 넓혔다
  (`dataset_key`는 두 소스 모두 있어 그대로 required). `asof`는 flag on에서
  T-362와 같은 축소 규칙으로 지원(flag off는 기존 422 유지) — T-362와 마찬가지로
  POI 문맥이 없는 bare `feature_id`라 결정 9b(완전 분리)는 적용되지 않는다.
  통합테스트 24건 green.
- **결정 11 후속은 결정 12로 해소됐다(T-368, 2026-09-18)** — 위 참조.
- **T-365 완료(2026-09-18)**: 결정 13 참조 — G-1 부분 상태(~9%)를 영구 수용하고
  세 flag·구 `kor-travel-map` 날씨 경로를 완전히 삭제해 `kor-travel-weather`가
  유일한 날씨 소스가 됐다. T-359~T-368 전체 완료.
