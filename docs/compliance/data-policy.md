# 외부 Provider 데이터 정책

VWorld / Naver / Google / Juso / Kakao OAuth 등 외부 provider TOS 준수 정책.
v1 `docs/data-sources.md` + `skills/data-policy.ko.md` 정리.

> **scope 주의**: 한국 공공 API 데이터(KMA/KHOA/OpiNet/KREX/KRMOIS 등) ETL 적재
> 정책은 **`kor-travel-map`이 소유** (ADR-003 / ADR-005). 본 문서는 Pinvi가
> 직접 호출하는 provider (소셜 OAuth / 지도 SDK / Local API / Gemini / Resend /
> Telegram)에 한정.

## 1. 일반 원칙

- provider TOS 준수 (회의 시점 확인)
- raw 응답 long-term 저장 X (필요 시 라이브러리 측 source_records에만)
- 다른 지도/검색 결합 표시 금지 사항 준수
- 같은 region + time window 데이터가 있으면 외부 API 반복 호출 X
- 키는 환경변수 + 마스킹, raw 로그 X
- 사용자 가시 결과는 provider 라벨 명시

## 2. Provider별 정책

### 2.1 VWorld 지도 (`vworld-map-web` 경유, ADR-046)

- 지도 클라이언트는 내부 라이브러리 `maplibre-vworld-react`의 `vworld-map-web` 사용
  (Kakao Maps SDK 폐기 — ADR-015, 웹 패키지 전환 — ADR-046)
- Web VWorld API 키는 `NEXT_PUBLIC_VWORLD_API_KEY` (브라우저 노출, origin 화이트리스트로 보호)
- Mobile Expo 앱에는 `EXPO_PUBLIC_VWORLD_API_KEY`를 두지 않는다. 앱 설정에는 Pinvi API의
  server-issued token endpoint만 두고 실제 key/token은 서버에서 발급한다(ADR-043).
- VWorld 개발자 센터 (`www.vworld.kr`)에서 허용 도메인 등록 필수
- 일 호출 한도는 VWorld 콘솔에서 확인 — 클라이언트 viewport 250ms 디바운스 + 1분 캐시
- 로그에 키 미포함 — 라이브러리의 `redactVWorldUrl()` 헬퍼 사용
  (`docs/integrations/maplibre-vworld.md` §3.3)
- Pinvi 자체 wrapper 만들지 않음 (ADR-005) — 부족 기능은 라이브러리에 PR

### 2.2 Naver / Google / Kakao OAuth

- access / refresh / id token **장기 저장 X**
- profile fetch 즉시 폐기
- 이메일 자동 연결 X — provider_user_id (`sub` / `response.id` / `id`)만 식별자
- Google `email_verified=true` / Kakao `is_email_valid && is_email_verified` 필수
- Naver는 별도 verify 발송
- 자세히는 `docs/integrations/social-login.md`

### 2.3 Google Gemini API

- 사용자 개인 API 키 (시스템 키 별도)
- 키 원본 DB/로그 저장 X — `secret_ref` + `masked_fingerprint`
- YouTube URL passthrough만 (다운로드 X)
- private/unlisted 영상 skip
- 결과는 별도 테이블 + "Gemini 생성" 라벨 + 출처 인용
- 자세히는 `docs/integrations/gemini.md`

### 2.4 Resend 이메일

- 도메인 인증 (SPF/DKIM/DMARC) 없이 발송 금지
- bounce / complaint / provider suppression → 발송 차단
- suppression source는 `app.email_suppressions`에 normalized email SHA-256 hash와 reason만 저장하고
  raw webhook payload는 `app.resend_webhook_events.payload_summary`의 bounded metadata로만 보존
- 마케팅 발송은 별도 동의 (`marketing` consent)
- 자세히는 `docs/integrations/resend.md`

### 2.5 Telegram Bot

- bot token 원본 DB 저장 X — `telegram_bot_token_ref` (env name 또는 vault ref)
- target 등록 시 `getChat` 또는 `sendMessage` 검증
- 일반 user 알림에 stack trace / dataset key / 키 포함 X
- 자세히는 `docs/integrations/telegram.md`

### 2.6 Sentry SaaS

- `before_send` PII 마스킹 (이메일 / 좌표 / 토큰 정규식)
- DSN 노출 가능 (security X)
- 처리방침에 위탁자 명시 (미국)
- 자세히는 `docs/integrations/sentry.md`

### 2.7 KASI / data.go.kr

- `python-kasi-api`로 특일 정보와 POI별 위치별 해·달 출몰시각을 조회한다.
- 서비스키는 `DATA_GO_KR_SERVICE_KEY`를 사용한다. 별도 `KASI_API_KEY`를 만들지 않는다.
- 특일 정보 raw payload는 `app.kasi_special_days`에 보존한다. 해·달 출몰은 2026-11-17(0109)부터 KASI를 부르지
  않고 응답 때 계산하며 저장하지 않는다(`app.trip_poi_rise_sets` 삭제).
- 자세히는 `docs/integrations/kasi.md`.

### 2.7 현대자동차 블루링크

- 허용한 계정이 직접 연결한 차의 마지막 값만 저장한다. 위치와 운행 기록은 읽지 않는다
- 토큰은 전용 키로 암호화하고 차 ID는 해시만 둔다. 로그·응답에 적지 않는다
- 연결 끊기, 탈퇴, 관리자의 중지와 삭제 때 모두 지운다
- 자세히는 `docs/integrations/my-car.md`

## 3. 라이브러리 위임 provider (`kor-travel-map` 소유)

다음 provider는 본 저장소가 직접 호출하지 않음 — `kor-travel-map.providers`가
호출 + raw 적재:

- 한국관광공사 (`python-visitkorea-api`): 축제 / 관광지 / 국가유산 후보
- 한국석유공사 (`python-opinet-api`): 유가
- 한국도로공사 (`python-krex-api`): 휴게소
- 환경공단 (`python-airkorea-api`): 대기질(장소 상세 표시)
- 행정안전부 (`python-krmois-api`): 인허가 LOCALDATA
- 국립해양조사원 (`python-khoa-api`): 해양 지수 / 해수욕장
- 국립공원공단 (`python-knps-api`): 트래킹 / 안전
- 산림청 (`python-krforest-api`): 휴양림
- 국가유산청 (`python-krheritage-api`): 문화재
- VWorld (`python-vworld-api`): 경계 / 지오코딩
- Juso.go.kr (`kor-travel-geo` 경유): 도로명/지번

본 저장소는 kor-travel-map OpenAPI 결과 또는 Pinvi 직접 통합 결과를 사용자에게
제공한다. kor-travel-map provider TOS 준수는 kor-travel-map 책임이고, KASI 직접 호출은
Pinvi 책임이다.

### 3-1. 날씨 (`kor-travel-weather` 소유, ADR-068 — 2026-09-17 이관 완료, T-360~365)

**날씨는 더 이상 `kor-travel-map`을 경유하지 않는다.** `kor-travel-weather`
공개 REST(`docs/integrations/kor-travel-weather.md`)가 아래 provider를 직접
호출·정규화하며, 본 저장소는 그 결과값만 소비한다(원천 raw 파싱을 직접
작성하지 않는다 — 금지룰 3과 동일한 위임 구조, 위임처만 바뀌었다).

provider 우선순위(동률 시 기상청 계열 우선, ADR-068 결정 10 —
`docs/architecture/weather-source-kor-travel-weather.md`):

| 순위 | 기관/서비스                       | provider key           | 소재            | 용도                       |
| ---- | ---------------------------------- | ----------------------- | --------------- | -------------------------- |
| 1    | 기상청                             | `python-kma-api`        | 국내(공공기관)  | 단기/중기/실황/특보        |
| 2    | 환경공단                           | `python-airkorea-api`   | 국내(공공기관)  | 대기질(습도 등 보조 지표)  |
| 3    | 국립해양조사원                     | `python-khoa-api`       | 국내(공공기관)  | 해양 지수                  |
| 4    | 산림청                             | `python-krforest-api`   | 국내(공공기관)  | 산악/휴양림 인근 관측      |
| 5    | 한국도로공사                       | `python-krex-api`       | 국내(공공기관)  | 휴게소 인근 관측           |
| 6    | OpenWeatherMap                     | `openweathermap`        | **국외(상용)**  | 기상청 격자 밖 지점 예보   |
| 7    | WeatherAPI.com                     | `weatherapi`             | **국외(상용)**  | 기상청 격자 밖 지점 예보   |
| 8    | Open-Meteo                         | `open_meteo`             | **국외(상용)**  | 기상청 격자 밖 지점 예보   |
| 9    | wttr.in                            | `wttr_in`                 | **국외(상용)**  | 기상청 격자 밖 지점 예보   |

> **소재국 표기에 대한 주의**: 위 국외 상용 4개 provider의 정확한 데이터
> 처리 법인·소재국은 각 서비스 자체 약관/개인정보처리방침을 원문으로 대조해
> 확정해야 한다(변호사 검토 필요 — `docs/legal/privacy-policy.md`의 다른
> 위탁자 항목과 동일한 원칙). 이 표는 "국내 공공기관이 아니다 = 국외 이전이
> 발생한다"는 사실만 확정하며, 국가명을 단정하지 않는다.

**2026-09-17 실측**: 전국 KMA 격자 앵커가 `e2e-seoul` 1개뿐이라, 대부분 지점의
현재 날씨는 1~5(국내 공공기관)가 아니라 6~9(국외 상용)에서 온다. 순위 1~5가
비어 있을 때만 6~9가 노출되는 게 아니라, **1~5가 애초에 그 지점에 커버리지가
없어** 사실상 6~9가 기본값이 되는 지점이 대다수다(게이트 G-1, T-365 cutover
차단 사유로 남아 있음 — provider 구성 자체는 이미 확정).

**2026-09-17 사용자 결정으로 추가 확정**: `kor-travel-map`은 weather 관련
기능을 `kind='weather'` feature type 포함해 완전히 제거할 예정이다 —
weather는 이 표(§3-1)가 유일한 정본이 되고, §3의 `kor-travel-map` 목록에는
더 이상 날씨가 등장하지 않는다(ADR-068 결정 11).

**표시 정책(사용자 결정 2026-09-17)**: 국외 상용 provider 값도 표시하되,
**weather 카드에 출처(provider)를 명시**해 사용자가 기상청 계열 값과 상용
값을 구분할 수 있게 한다 — `WeatherMetric.provider` 필드를 그대로 UI에
노출한다(`TripWeatherSummary.tsx`, `docs/integrations/kor-travel-weather.md`
§7-2).

처리방침에는 위탁자 명시:

- "지도 / 행정구역 데이터: 한국토지정보공사 (VWorld), 행정안전부 (도로명주소
  Juso)"
- "여행 정보: 한국관광공사 (TourAPI), 문화체육관광부, 산림청, 국가유산청, 국립공원공단"
- "날씨: 기상청, 환경공단, 국립해양조사원, 산림청, 한국도로공사(이상 국내
  공공기관) + OpenWeatherMap, WeatherAPI.com, Open-Meteo, wttr.in(국외 상용,
  §3-1 표 참조) — 모두 `kor-travel-weather` 경유"
- "유가: 한국석유공사"
- "휴게소: 한국도로공사"
- "해양: 국립해양조사원"
- "대기질: 환경공단"
- "천문/특일: 한국천문연구원"

(날씨의 국외 상용 provider 4개를 **제외**하면 모두 국내 정부/공공기관 —
국외 이전 의무 발생 안 함. **날씨는 국외 이전이 발생한다** — 국외 이전
위탁자 표는 `docs/compliance/pipa.md` §4.3에 별도 기재.)

## 4. 데이터 캐싱 정책

- 같은 (region, time window) 외부 API 반복 호출 X — TTL 캐시
- 클라이언트 (TanStack Query): 1분 staleTime (viewport)
- 백엔드 process LRU: 5분 (provider별 차등)
- 라이브러리 측: 별도 정책 (provider_sync_state로 증분 동기)

## 5. 다중 provider 결합 금지

- **Google Maps Content와 VWorld 지도 결합 X** (Google TOS)
- Naver 검색 결과와 다른 지도 결합은 케이스별 검토
- 위탁자 별 응답은 사용자에 명시 (예: "VWorld 지도 — 국토교통부")

## 6. 로깅 / 마스킹

| 키 패턴                                        | 마스킹                      |
| ---------------------------------------------- | --------------------------- |
| `re_*`                                         | `[redacted-resend-key]`     |
| `AIza*`                                        | `[redacted-google-key]`     |
| `\d{8,}:[A-Za-z0-9_-]{20,}`                    | `[redacted-telegram-token]` |
| `service[_-]?key=...` (query)                  | `service_key=[f]`           |
| `apikey=...`                                   | `apikey=[f]`                |
| 위도/경도 정규식 (`3[3-8]\.\d+, 12[4-9]\.\d+`) | `[coord]`                   |

Sentry / Loki / structlog 모두 동일.

## 7. AI agent 작업 체크리스트

새 provider 통합 시:

- [ ] TOS 회의 시점 확인 + URL 메모 (PR description)
- [ ] 환경변수 + 마스킹 적용
- [ ] 본 문서에 §추가
- [ ] 처리방침 위탁자 명시 (`docs/legal/privacy-policy.md`)
- [ ] 라이브러리 위임 vs Pinvi 직접 호출 결정 (ADR-005 룰)
- [ ] 캐시 정책 (TTL + 동일 region 반복 호출 차단)
- [ ] 사용자 가시 결과에 provider 라벨
- [ ] 로그 마스킹 정규식 추가
