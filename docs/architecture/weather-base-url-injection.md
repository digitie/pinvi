# `kor-travel-weather` 호출은 ETL과 API 두 경로이며 base URL은 Manager compose가 두 블록에 주입한다 — odroid(192.168.1.13) 전환 대응

> 이 문서는 종전 **ADR-074**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-074 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/integrations/kor-travel-weather.md` §8](../integrations/kor-travel-weather.md)이고 변경도 거기에 쓴다.

- **상태**: proposed — **부분 구현(2026-10-15)**: 결정 1·2(Manager 주입)는 Manager #476으로 배포됐고
  (아래 "구현 현황"), 결정 4(T-374)는 PR `feat/track2-weather-odroid`에서 구현 중이다. 원래 순서
  "T-374 → 플립"은 지켜지지 않았다 — weather가 먼저 odroid로 옮겼다. accepted 조건은 '결과' 절 그대로.
- **날짜**: 2026-10-13 (구현 현황 갱신 2026-10-15)
- **결정자**: 사용자(소유자) + Claude (제안)
- **관련**: ADR-067(odroid 실행 환경 퇴역) **유지** — Pinvi 실행 노드는 그대로 N150이고
  odroid는 Pinvi가 REST로 부르는 피호출자의 호스트일 뿐이다, supersede 아님. ADR-068(유일 날씨
  소스)·ADR-073(보존 7일·가드 6일) 불변. 교차 저장소: Manager **ADR-58**(proposed, 호스트
  프로필·`hosts:`·R1~R7·배포 순서), weather 저장소 `deploy/n150.md`·`docs/integration-map.md`
  (Track 2 문서 PR), Map ADR-110·geo ADR-070·concierge ADR-50(같은 프로그램). Track 1(geo
  주소 갱신 대응: geo ADR-069·Map ADR-109)의 두 상호작용 — geo 이전 직후 Map·concierge 센서의
  전량 재계획·재지오코딩, 센서 ≤5분 LAN 폴링 — 은 Map·concierge 몫이며 Pinvi에는 센서가 없어
  영향 0이다; Pinvi 쪽 접점은 §열린 결정 1(geo base URL)뿐이다.
- **참조**: `docs/integrations/kor-travel-weather.md` §8(사실·표·T-374 사양), T-373·T-374·T-375,
  Manager `docs/prod-deployment.md`(플립 절차)·`docs/bindings.md` B-6(consumer origin 결박).
  **Manager 쪽 식별자 주의**: ADR-58·registry `hosts:`·`prod-deployment.md` 플립 절·B-6·T-MGR-01c/06·
  Prometheus federate는 전부 Track 2 **설계** 항목이라 Manager Track 2 문서 PR 머지 전에는 Manager
  main(2026-10-13 `094d397`: `bindings.md`는 B-1~B-4까지, registry에 `hosts:` 없음, tasks에 T-MGR-*
  없음)에 **없다** — 아래에서는 반복하지 않는다.

### 컨텍스트

Track 2 프로그램(소유자 지시 2026-10-13)은 geo·weather·transport를 n150에서 odroid
(192.168.1.13)로 옮긴다. 포트·URL·이름은 n150과 같고 호스트만 `.14 → .13`이다. Pinvi는
옮기지 않는다 — `kor-travel-weather`를 REST로 부르는 소비자로서 영향만 받는다.

사실(worktree head 97f2baf2; Manager origin/main@094d397 compose 기준):

1. **호출 경로가 둘인데 값의 자리가 다르다.** ETL code-server는 Manager compose 리터럴
   `PINVI_KOR_TRAVEL_WEATHER_BASE_URL: http://127.0.0.1:14101`(`:2134`)을 받는다
   (`apps/etl/pinvi/etl/definitions.py:66-68`). **pinvi-api는 아무것도 받지 않는다** — Manager
   `pinvi-api` 블록(`:1935-2010`)에 그 변수가 없어 코드 기본값 `http://localhost:14101`
   (`apps/api/app/core/config.py:903`)로 trip view 날씨·단건 카드·resolver·Admin weather-values·
   지도 마커를 부른다(`clients/kor_travel_weather.py:649-660`, lifespan `:663-682`). 오늘은
   loopback이라 우연히 맞다. 저장소 안 세 번째 loopback 소비자는 live-mutating e2e의 weather
   프록시(`apps/web/e2e/trip-feature-resolution-live-mutating.live.ts:509-513`, upstream 호스트
   `127.0.0.1` 리터럴 + 포트 변수만)다 — 운영 경로가 아니라 T-375로 분리(`kor-travel-weather.md`
   §8.1).
2. **4단계 조회의 `KorTravelWeatherError`는 삼켜져 빈 날씨가 된다**
   (`services/trip_weather_batch.py:206`, `services/weather_card.py:89`; §3.5의 `unavailable`
   설계). 그래서 1의 누락은 weather 플립 뒤 오류 없이 "날씨 없음"으로만 보인다 — 조용한 회귀.
3. **장애 의미가 바뀐다.** 같은 호스트에서는 피호출자 다운이 RST라 ≈0.6 s(3회 시도+backoff)에
   드러나지만 odroid 전원·링크 장애는 SYN 타임아웃까지 간다. client는 `httpx.AsyncClient(timeout=10.0)`
   한 값(`clients/kor_travel_weather.py:651-653`, connect 미분리) + 3회 재시도(`:480-501`) = 호출당
   ≈30.6 s. **location 캐시 적중**이면 trip view는 view 예산 10 s(`trip_view_builder.py:46,280`;
   `trip_weather_batch.py:191`)에 잘려 `unavailable`, 단건 카드는 ≈30.6 s 뒤 빈 카드다. **캐시
   미스**(새 POI·좌표 변경)면 resolver 호출이 예산·try 밖이라(`trip_weather_batch.py:151-157`;
   `weather_card.py:119-121`; `weather_location_resolver.py:74-82`는 `NotFound`만 잡음) POI당
   ≈30.6 s 순차 블록 뒤 `KorTravelWeatherUnavailable`이 catch-all 500(`main.py:117`)으로 떨어진다
   — 상세 표는 `kor-travel-weather.md` §8.3.
4. 공개 read 무인증(`config.py:898-899`), 보존 7일·가드 6일(ADR-073)은 호스트와 무관하다.

### 구현 현황 (2026-10-15 — 사실 갱신, 아래 컨텍스트·결정 본문은 2026-10-13 작성 그대로)

- **weather 이전 완료**: `kor-travel-weather`는 odroid `192.168.1.13`에서 돈다. **포트는 14101이 아니라
  `12201`이다**(소유자가 포트 체계를 통일 — 2026-10-13 본문의 "포트·URL·이름 동일"은 포트에 대해서는 더
  맞지 않는다). n150의 옛 `14101` 리스너는 없다. weather 저장소 standalone compose(개발)는 여전히
  `14101`이라 Pinvi 코드 기본값 `localhost:14101`은 개발용으로 맞다.
- **결정 1·2 실현**: Manager #476(T-MGR-06i, merged)이 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL` 기본값
  `http://192.168.1.13:12201`을 `pinvi-dagster-code-server`**와** `pinvi-api` 두 블록에 주입한다(compose
  `${PINVI_KOR_TRAVEL_WEATHER_BASE_URL:-…}` 형식 — 값의 정본은 Manager). `.env` 재정의의 validate 거부
  (B-6)는 이 ADR이 확인하지 않았다 — Manager 쪽 사실로 둔다.
- **열린 결정 1 해소**: geo도 같은 PR에서 `PINVI_KOR_TRAVEL_GEO_BASE_URL`(`http://192.168.1.13:12501`)·
  `PINVI_KOR_TRAVEL_GEO_API_KEY`가 `pinvi-api` 블록에 주입된다; 키 정책은 ADR-075(geo 전용 키, VWorld
  fallback 없음 — ADR-048 대체).
- **배포 검증**: 핀 PinVi `44d8ecc8` 배포에서 D1/D2 통과, pinvi-api → weather `/health` 200, geo reverse
  정상(2026-10-15 운영자 확인). 이 배포에는 T-374가 **없다** — odroid 전원·링크 장애 시 §'결과'의 지연·
  캐시 미스 500이 지금 운영에 열려 있다. 그래서 T-374를 다음 배포에 싣는다.
- **결정 3(게이트)·전원 off drill**: 기록 없음(미수행). T-374 배포 뒤 §8.2-3대로 한다.
- 코드 정리: T-373(`.env.example`·`runbooks/etl.md` 서술), T-374(결정 4), T-375(e2e 프록시 upstream 호스트
  변수) — 한 PR(`feat/track2-weather-odroid`).

### 결정

1. **운영 base URL의 정본은 Manager registry `hosts:`+`host:`(Manager ADR-58 R1/R2)이며, Pinvi
   두 블록이 받는 값은 그로부터 파생된 커밋 compose 기본값이다.** root `.env` 재정의가 registry와
   다르면 Manager `targets validate`가 거부하도록 **예정**이다(T-MGR-01c 산출물, `bindings.md` B-6 —
   **계획·미구현**, 오늘 validate는 그 불일치를 보지 않는다) — `.env`는 값의 두 번째 자리가 아니다.
   Pinvi 코드 기본값 `localhost:14101`(`config.py:903`)과 `.env.example:204`는 **개발용으로
   유지**하고, Pinvi 저장소에 `192.168.1.13` 리터럴을 박지 않는다.
   `.env.example:201-203`의 "N150 고정 포트" 주석은 "포트 14101 불변·호스트는 Manager registry"로
   고친다(T-373). **2026-10-15 대체**: "포트 14101 불변"은 틀렸다 — 운영 포트는 `12201`이다(위
   "구현 현황"). T-373은 주석을 "운영 값은 Manager compose 기본값(`192.168.1.13:12201`), `localhost:14101`은
   개발용"으로 고쳤다; 코드 기본값·리터럴 금지 원칙은 그대로다.
2. **Pinvi 요구: pinvi-api 블록도 ETL과 같은 변수 이름 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`을
   받는다.** 형식·기본값·결박은 Manager 소유(ADR-58 R2, T-MGR-01c, `bindings.md` B-6). Pinvi는
   변수 이름을 바꾸지 않는다.
3. **전환 게이트는 효과로 검사한다**: n150 weather-api stop 상태에서 ETL 보존 지평 가드 1 run
   SUCCESS + trip view weather card `found` ≥ 1 + odroid access log peer `192.168.1.14`. "HTTP
   200"만으로 통과시키지 않는다. 선행 조건·순서는 `kor-travel-weather.md` §8.2.
4. **connect 분리 + resolver 예외 투영 + 짧은 회로차단**(T-374, 코드 — **플립 전에 머지·배포**,
   설계 §13 "(PNV) → OPS"; 단위·통합 수용은 mock이라 의존 없음). 결정은 셋이고 수치·키
   이름·수용 기준의 정본은 `kor-travel-weather.md` §8.3 "대응" 한 곳이다(여기 복제하지 않는다):
   (a) pinvi-api weather client의 connect timeout을 read와 분리한다. (b) resolver 단계의
   `Unavailable`은 호출자가 `unavailable`(trip view, `no_data` 아님)·빈 카드(단건)로 투영한다 —
   500 금지. (c) 짧은 회로차단은 `found`를 지어내지 않고 `unavailable`을 더 빨리 낸다; 기본값은
   모듈 상수(env 노출 없음), ETL 제외. 수용 테스트 전제는 SYN을 버리는 호스트(지연
   `ConnectTimeout` mock)다 — RST 호스트는 변경 전에도 초록이라 검사가 아니다. live 수용(trip view
   p95 < 3 s)은 플립 뒤 **odroid 전원 off drill**(§8.2-3; weather-api `stop`은 RST라 검사가 아니다).
5. **인증은 추가하지 않는다.** 공개 read 무인증은 이미 공개 인터넷 상태라 별도 과제로 둔다.
   Map 핀 bump·M05 pair 회전과 무관하다(계약 파일 불변).

### 결과

- 긍정: 값의 자리가 한 곳(Manager registry → compose 파생물)이라 호스트가 또 바뀌어도 Pinvi
  변경은 0이다. 플립 뒤 "날씨가 조용히 빈다"를 게이트 3이 잡는다.
- 부정: T-374 없이 플립하면 odroid 장애 시 캐시 적중 trip view ≈10 s·단건 ≈30 s 지연, **캐시 미스면
  N×30.6 s 뒤 500**이다(500은 오늘 RST에서도 나는 기존 결함 — 호스트 이동이 지연만 키운다). 그래서
  T-374를 플립 전에 넣는다; 플립 뒤에만 의미 있는 것은 live drill(전원 off)뿐이다.
- 이 ADR이 accepted가 되는 조건: T-374 머지·배포 + Manager T-MGR-01c 머지 + 게이트 3 통과 기록 +
  전원 off drill 기록.

### 열린 결정(소유자)

1. **Pinvi → `kor-travel-geo` base URL도 같은 공백이다.** `pinvi_kor_travel_geo_base_url`
   (`config.py:894`, 기본 `localhost:12501`; `clients/kor_travel_geo.py:195-206`; `api/v1/search.py:110`)
   는 Manager `pinvi-api` 블록에 주입되지 않는다(compose에 `PINVI_KOR_TRAVEL_GEO_*` 0건) —
   Manager ADR-58 consumer origin 목록(B-6)에 없는 행. geo 플립 전에 T-MGR-01c 범위에 넣을지
   (추천), 별도 T로 할지. 또 loopback 면제 소멸로 `key=PINVI_VWORLD_API_KEY`(ADR-048)가 실제로
   대조된다 — geo 키 정책(geo ADR-070)의 소비자에 Pinvi를 포함할 것.
2. 결정 4(c)의 회로차단 기본값(§8.3: 3회·30 s·공유)을 바꿀지(바꾸면 그때 settings로 승격),
   geo client에도 같은 connect 분리를 적용할지(추천: 적용, T-374에 포함), ETL
   `KorTravelWeatherResource`에도 `connect_timeout` 필드를 둘지(설계 T-PNV-02 범위 밖 — 하루
   1회라 효과가 작아 선택).
3. weather 장애 알람을 Pinvi 쪽에 둘지(지금은 ETL 가드 하루 1회뿐) — Manager Prometheus
   federate의 `up`에 맡기는 것을 추천(Pinvi 변경 0).

### 후속

- 문서: `docs/integrations/kor-travel-weather.md` §8(이 PR). `.env.example` 주석은 T-373.
- 코드: T-374(`apps/api/app/core/config.py:903-905`, `apps/api/app/clients/kor_travel_weather.py`,
  `services/trip_weather_batch.py`, `services/weather_card.py`, `.env.example` 새 키 줄;
  `apps/etl/pinvi/etl/resources.py`는 열린 결정 2). T-375(live-mutating e2e 프록시 upstream 호스트
  변수 + `docs/runbooks/live-mutating-e2e.md`).
- 순서(값·절차는 복제하지 않고 포인터만): **T-374 머지·배포**(의존 없음) → odroid 초기화(Manager
  ADR-58 §11.1/T-OPS-01 — 2026-10-13 현재 NTP 드롭인·compose v2/buildx·방화벽·fstab bind·swapfile
  **미완**) → Manager T-MGR-01c(pinvi-api 블록 변수) → weather 플립 PR(T-MGR-06) → odroid `ensure
weather`(6b) → n150 `ensure pinvi`(7) → 게이트 3(§8.2-2) → 전원 off drill(§8.2-3).
