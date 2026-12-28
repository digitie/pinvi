# 서버 설계안 · Telegram과 앱에서 같은 여행 알림 받기

**결정 제안**　서버가 여행별로 알릴 내용과 시점을 한 번 계산한다. Telegram은 연결된 대화방으로, 앱은 사용자가 허용한 각 설치 기기로 보낸다. 한쪽의 동의·실패·재시도가 다른 쪽을 바꾸지 않는다. 앱은 `expo-notifications`로 권한과 수신을 처리하고 서버가 FCM HTTP v1으로 직접 발송한다. Expo Push Service를 거치지 않는다.

Telegram 조사 기준은 #991의 `74a3c64`이며 Android 식별자와 클라이언트 설정은 후속 커밋 `72b445d` 기준이다. 아래 경로는 저장소 루트 기준이며 API 경로 표기는 `apps/api/app/`을 기준으로 한다. **1절만 현재 구현**이고 이후의 테이블·API·문구·운영 수치는 제안이다.

### 1. 현재 Telegram이 보내는 것

| 종류 | 발생 조건과 수신자 | 코드 근거 |
|---|---|---|
| 여행 생성, 동행 초대 | 여행 생성은 소유자에게, 동행 초대는 기존 회원인 초대 대상에게 알린다. 두 설정은 기본 켜짐이다. 시스템 알림은 활성·검증된 명시적 기본 대화방이 정확히 하나일 때만 보낸다. | `api/v1/trips.py`의 두 `enqueue_user_notification` 호출, `services/telegram_outbox.py`의 `_user_notification_enabled`, `_default_target` |
| 동행 참여 요청 결과 | 승인·거절을 요청자에게 보낸다. 현재 생성·초대 두 스위치의 적용 대상에는 들어가지 않는다. | `services/trip_join.py`의 `trip_join_approved`, `trip_join_declined` |
| 일정 직접 전송 | 소유자가 전체 또는 하루를 미리 보고 여행에 연결된 본인 대화방에 보낸다. 요청 ID·수신자·본문 변경을 검사하며 사용자별 대기 상한은 3건이다. | `api/v1/telegram_notifications.py`, `services/telegram_notifications.py`의 `preview_itinerary`, `manual_send`, `linked_targets` |
| 일간 브리프 | 소유 여행의 **각 일정일 전날과 당일**에 일정·날씨·일출 정보를 연결 대화방으로 보낸다. 날짜는 일자별 지정일을 우선하고 없으면 시작일과 일차로 계산한다. | `services/telegram_planner.py`의 `_daily_key`, `daily_context`, `plan_user`, `services/telegram_itinerary.py`의 `effective_date` |
| 주간 요약 | 지정 요일에 오늘부터 6일 뒤까지 시작하는 여행 목록을 별도로 지정한 검증 대화방 하나에 보낸다. 정확히 7일 뒤 출발은 범위 밖이다. | `services/telegram_planner.py`의 `today <= trip.start_date < today + timedelta(days=7)` |
| 기상특보 | 여행 기간 중 대표 지역의 공식 발표를 확인한다. 동의 이후의 신선한 발령·연장·정정·해제·취소 등을 다룬다. 빈 응답을 해제로 해석하지 않는다. | `services/telegram_weather.py`의 `prepare_weather`, `plan_weather`, `models/telegram_notification.py`의 `TelegramWeatherObservation` |

**출발 7일·2일·1일 전 예보는 별도 기능이 필요하다.** 주간 요약은 날짜 목록이고, 특보는 여행 중 발표에 반응한다. 일간 브리프만 첫날 전날과 일부 겹친다. 일간·주간·특보 기본값은 모두 꺼짐이고 예약 시각 기본값은 한국 시간 08:00이다. 근거는 `schemas/telegram_notifications.py`와 `models/telegram_notification.py`다.

- **실시간 이벤트**는 업무 트랜잭션에서 공통 `ops_console.ops_outbox`에 기록한다. `app.telegram_system_notification_outbox`는 구버전 이관용이다. 관리자 보안 경보와 ETL 운영 알림도 있으므로 사용자용 앱 푸시로 일괄 복제하면 안 된다. 근거는 `services/telegram_outbox.py`와 마이그레이션 `0117`이다.
- **일정·예약·특보**는 `app.telegram_notifications`의 사용자·발생키와 `app.telegram_notification_deliveries`의 알림·대상 고유 제약을 쓴다. `main.py`에서 시작한 `telegram_outbox_worker_lifespan`이 시스템 큐와 이 큐를 함께 처리한다. 단일 전송의 성공과 여러 조각의 전체 완료는 구분한다.
- **예약 실행**은 `apps/etl/pinvi/etl/schedules.py`의 `2-59/5,59 * * * *`에 따른다. 매시 02·07·…·57·59분에 `notification_planner_gate.py`가 `GET /internal/telegram/plan/pending`을 확인하고, 필요한 경우 `assets/pinvi_telegram_notification_planner.py`가 `POST /internal/telegram/plan`을 호출한다. 점검 오류 시 실행을 시도하고 전용 키 미설정 시 건너뛴다. API는 DB 자문 잠금, 기본 240초 예산과 오래 기다린 사용자 우선 처리를 쓴다.
- **설정·내역**은 `/users/me/telegram-notification-preferences`, `/users/me/telegram-notifications`, 대상 관리는 `/users/me/telegram-targets`, `/trips/{trip_id}/telegram-targets`에 있다. 계약은 `packages/schemas/src/telegram.ts`, `packages/api-client/src/endpoints/telegram.ts`, 앱 연결점은 `apps/mobile/components/TelegramPreferencesCard.tsx`, `TelegramPreview.tsx`, `TelegramTripTargets.tsx`, `apps/mobile/lib/useTelegramDelivery.ts`다.

### 2. 사용자에게 보일 출발 안내

출발일이 2027년 1월 8일인 여행의 예시다. 표시한 수치는 설명용이다. 두 채널에서 동일한 지역·대상일·발표 기준을 쓰고, 앱에서는 제목과 두 줄 요약을 우선한다.

| 발송일 KST | 알림 제목 | 본문 예시 |
|---|---|---|
| 1월 1일 · D-7 | 제주 여행까지 일주일 | 1월 8일 첫 일정은 성산일출봉이에요. 아직 출발일 예보가 나오지 않았어요. |
| 1월 6일 · D-2 | 제주 여행까지 이틀 | 1월 8일 성산 4~9°C · 오후 비 예보. 접이식 우산을 챙겨 보세요. |
| 1월 7일 · D-1 | 내일 제주로 떠나요 | 오전 9시 성산일출봉 · 아침 4°C. 첫날 일정 3곳을 확인하세요. |

- **첫 줄은 언제·어디로, 둘째 줄은 준비할 일 하나.** 예보가 있다면 D-7에도 제공한다. 비·강풍 등은 실제 신호가 있을 때만 언급한다. 수치·상태·지역명은 색상이나 아이콘 없이도 읽히게 한다. Telegram에는 날짜별 요약과 기준 시각을 덧붙이고, 앱은 탭하면 해당 여행의 예보·일정으로 이동한다.
- **알림 설정**에서 ‘출발 전 여행 날씨’ 아래에 ‘일주일 전 / 이틀 전 / 하루 전’과 다음 발송 예정일을 보여 준다. 채널별로 켜고 끄며 처음 켜면 세 날짜를 제안한다. 기존 사용자에게 자동 구독시키지 않는다. ‘여행 중 기상특보’는 별도 항목으로 둔다. 비활성 이유는 ‘앱 알림 권한 필요’, ‘여행에 연결한 대화방 없음’, ‘출발일 미정’처럼 복구 방법과 함께 표시한다.
- **민감한 내용**은 기기별 미리보기 허용 시에만 잠금 화면용 본문에 담는다. 기본은 ‘내일 출발하는 여행이 있어요 · 날씨와 일정을 확인하세요’처럼 최소화한다. 알림 내역에서 채널별로 대기·발송 요청 성공·일부 실패·만료와 다음 재시도 시간을 구분한다. 공급자 수락을 사용자 열람으로 표시하지 않는다.

### 3. 같은 기능을 두 채널에 연결하는 방식

1. **발생 판단과 전달을 분리한다.** 신규 `services/travel_notifications.py`에서 사용자, 종류, 여행, 기준일, 만료, 대상별 동의 버전, 정규화된 일정·날씨 요약을 만든다. Telegram용 긴 문자열을 다시 파싱하지 않는다. 시스템 이벤트는 생성·초대·참여 결과가 확정되는 기존 업무 트랜잭션에서 전달 의도를 기록한다. Telegram이 꺼져 조기 반환되더라도 앱 작업은 독립적으로 생성한다. 사용자 이벤트만 명시적으로 허용한다.
2. **기존 Telegram 발송기를 유지한다.** 시스템은 공통 outbox, 일정·특보·출발 안내는 기존 `enqueue`를 사용한다. 신규 `departure_brief`는 `_guard`의 동의 분기·날짜 비교·만료·안전한 오류 코드와 내역 번역까지 추가한다. 현재는 알 수 없는 동의 종류를 거부하므로 큐 적재만 추가하면 전송되지 않는다. 기존 PUT에서 누락된 신규 필드를 초기화하지 않도록 별도 PATCH 계약을 둔다.
3. **푸시는 독립된 발송 작업으로 처리한다.** 신규 `services/push_outbox.py`와 `clients/fcm.py`를 두고 `main.py`에서 별도 활성화한다. Telegram 봇 토큰·기본 대화방·워커의 활성 여부에 종속시키지 않는다. 같은 DB에서 발생과 대상 행을 원자적으로 기록하고, 네트워크 오류는 대상 행 안에서만 처리한다. 일부 대상의 렌더링 실패는 해당 대상의 사유로 남긴다.
4. **기능 동등성**은 여행 생성, 동행 초대와 참여 결과, 수동 일정 미리보기·발송, 일간, 주간, 여행 중 특보, 신규 출발 안내, 시험 발송과 내역을 포함한다. 앱은 본인의 활성 기기에만 보낸다. Telegram 그룹의 다른 구성원을 앱 사용자로 추론하지 않는다. 수동 전송은 대상 채널·기기 수·대화방을 확인하고 `request_id`와 미리보기 지문에 채널 및 대상 집합을 포함한다. 긴 일정도 푸시는 한 번만 보내고 전체 일정은 인증 후 조회한다. 기존 Telegram 단독 요청이 앱까지 발송하는 일은 없다.
5. **대상 정책**은 정기 알림의 경우 활성 소유자 본인으로 시작한다. Telegram 출발 안내는 해당 여행에 연결한 검증 대상만 쓴다. 기본방과 주간방으로 대체하지 않는다. 앱은 로그인한 본인의 허용 기기를 사용한다. 참여 결과·초대는 각 이벤트의 원래 수신자를 유지한다. 거절·초대 대기처럼 여행 열람 권한이 없으면 알림 내역으로 안내한다.

### 4. D-7·D-2·D-1 예약과 날씨 판정

**예약 기준**　`출발일 = Trip.start_date`, `발송일 = 출발일 − N일`로 계산한다. 한국 달력 날짜를 기준으로 하며, 시각은 사용자 예약 시각을 사용한다. DB에는 UTC 시각과 KST 기준일을 함께 기록한다. 08:00 예약은 현재 주기라면 보통 08:02에 적재된다. 정확한 분 단위 수신은 보장하지 않는다.

1. 기존 내부 API 이름과 서비스 키를 유지하고 `telegram_planner.py`의 `pending_work`와 `_plan_users`를 함께 확장한다. Telegram 설정 행이 전혀 없는 푸시 전용 사용자까지 두 채널의 활성 구독 합집합에서 찾는다. 새 회차도 `due`에 합산하고 ETL `_COUNT_KEYS`에 `departure`를 추가한다. **점검에서 제외된 사용자는 실제 예약기에도 도달하지 않는다.** 날씨 조회는 점검 단계에서 하지 않는다.
2. 날짜가 정해진 소유 여행만 대상으로 한다. 날짜 미정·삭제·보관 상태의 여행와 비활성 계정은 제외한다. 초안도 날짜와 동의가 있으면 포함하는 안이다. `start_date IN (오늘+7, 오늘+2, 오늘+1)`로 후보를 줄인다. 소유자·시작일 인덱스는 기존 인덱스와 실행 계획을 확인한 뒤 추가한다. 시각을 넘겨 켜도 같은 KST 날짜에는 아직 보내지 않은 회차를 한 번 보낸다. 자정이 지나면 전날 몫을 몰아서 보내지 않는다.
3. `services/telegram_itinerary.py:effective_date`로 실제 방문일을 구한다. 방문일별 모든 장소를 일정 순서대로 수집한다. 표시 키는 여행일과 장소 식별자이고 각 방문 구간을 보존한다. 좌표가 같은 서로 다른 장소도 표시 행은 분리한다. 공급자·예보 지점·발표 회차·대상 날짜가 같은 조회만 공유한다. 첫날에 유효한 장소가 없으면 다음 방문일을 **실제 날짜와 함께** 표시한다. 지역 문자열만으로 임의 좌표나 사용자 현위치를 대신 쓰지 않는다.
4. `services/trip_weather_batch.py:build_trip_weather_via_kor_travel_weather`와 `clients/kor_travel_weather_detail.py`를 재사용한다. 일정별 좌표를 모아 잠금 없는 읽기 단계에서 조회하고, `summaries=False`와 기존 일간 조회의 8초 예산을 출발 안내 한 묶음에 적용한다. 한 여행·회차에서 필요한 날씨는 한 번만 읽고 두 채널이 공유한다. Telegram 전용 `daily_context`는 텍스트로 합쳐 지역 구분을 잃으므로 그 이전의 구조화된 `states`와 `cards`를 사용한다.
5. `_window`의 미래 조회 상한은 14일이다. **조회 가능 범위와 실제 발표된 예보 범위는 다르다.** `forecast_horizon`과 `forecast_until`을 확인하고, `states[day][place].card_key`로 해당 카드에 연결한다. `found`라도 특보만 있으면 예보로 간주하지 않는다. 해당 날짜의 예보 지표·단위만 허용한다. 일 최저·최고가 없으면 일부 시간대 관측값을 하루 범위로 추정하지 않는다. `latest_at`은 자료 갱신 기준으로 표기하고 조회 기준일인 `asof`를 발표 시각으로 쓰지 않는다.
6. 적재 직전에 여행·일자·장소와 권한을 다시 확인한다. 준비 중 변경된 경우 조회 결과를 버리고 다음 주기에 다시 계산한다. 발송 직전에도 날짜·목적지 식별값과 동의 버전을 비교한다. 이전 여행일 작업은 `skipped`로 닫고 새 날짜로 남은 회차만 계산한다. 같은 날짜의 단순 제목 변경이 새 발송을 만들지는 않는다.

| 자료 상태 | 처리와 사용자 문구 |
|---|---|
| 예보 범위 밖 | 일정은 제때 보낸다. ‘출발일 예보가 아직 나오지 않았어요.’ 다음에 켜 둔 회차에서 새로 조회한다. |
| 좌표 없음 또는 지원 범위 밖 | ‘일정에 등록된 장소의 날씨를 확인할 수 없어요.’ 첫 일정과 준비 정보를 대신 표시한다. |
| 일부 지점만 성공 | 성공한 장소·날짜·시간대만 채운다. 다른 칸은 미제공으로 둔다. |
| 일시 장애·`unavailable`·오래된 자료 | 발송 예정 시각부터 최대 15분 동안 다음 주기에 다시 조회한다. 만료가 가까우면 즉시 일정만 보내고 ‘날씨를 불러오지 못했어요’라고 알린다. 예보 복구 시 같은 회차를 또 보내지 않는다. |

**특보는 독립적으로 유지한다.** `telegram_weather.py`의 지역 확인·동의 이후 발표·취소 및 상충 관측 검사를 공통으로 추출한다. 사용자별 Telegram 설정이나 `linked_targets`가 없다는 이유로 앱 특보를 누락하지 않는다. 두 채널에서 같은 관측을 한 번 갱신하고 채널별 동의 시작 시각을 각각 확인한다. 기존 만료값인 계획 후 15분, 발표 후 30분, 여행 종료 다음 날 0시 중 가장 이른 시각을 따른다. 출발 안내의 조회 지연이 특보 처리를 막지 않도록 특보 우선순위와 별도 예산을 둔다.

### 5. 저장 구조와 API 제안

| 새 저장 단위 | 필수 정보와 제약 |
|---|---|
| `push_installations` | 서버 발급 ID, 사용자, 임의 설치 ID, 플랫폼·프로젝트·빌드 환경, 암호화한 FCM 토큰, 중복 조회용 키 기반 지문, 계정 연결 버전, 토큰 버전, 권한 상태, 마지막 확인·해제 시각. 같은 프로젝트·환경의 활성 토큰은 하나의 계정에만 연결한다. |
| `travel_notification_preferences` | 사용자·채널별 출발 안내 날짜 집합과 버전, 앱의 이벤트별 동의·동의 시각·발송 시각·주간 요일. Telegram 기존 설정의 정본은 기존 표로 유지한다. 신규 출발 동의는 기존 특보 동의와 분리한다. |
| `travel_notification_occurrences` | 사용자와 의미상 회차 키를 고유하게 저장한다. 여행 ID·방문일·자료 기준 시각·최소 요약·만료 포함. 대상마다 Telegram 전달 ID 또는 푸시 전달 ID를 연결한다. 한쪽의 기록만 보고 다른 쪽을 완료 처리하지 않는다. |
| `push_deliveries` | 회차·설치 ID 고유, 계정 연결 버전, 동의 버전, 상태, 시도 횟수, 다음 시각, 임대 ID·만료, 공급자 메시지 ID, 안전한 오류 코드. 예약된 대기 행과 만료 행에 부분 인덱스를 둔다. 토큰 원문은 복제하지 않는다. |

**제안 API**　기존 인증 세션에서 사용자 ID를 결정한다. 임의 사용자나 타인의 기기 토큰을 보내는 API는 제공하지 않는다.

- `PUT /users/me/push-installations/{installation_id}`는 등록·갱신을 멱등 처리한다. 로그인·권한 변경·토큰 교체·앱 복귀 때 동기화한다. 설치 ID만 아는 요청으로 다른 계정의 연결을 이전하지 않는다. 기기 보유 확인과 기존 연결 해제 후 새 계정에 귀속한다. 로그아웃 시 세션 폐기와 함께 연결을 끊고 탈퇴 때 토큰과 대기 작업을 제거한다.
- `DELETE /users/me/push-installations/{installation_id}`, `POST /users/me/push-installations/{installation_id}/test`는 본인 기기만 허용한다. 시험 알림은 여행 정보 없는 고정 문구로 제한하고 요청 빈도를 제한한다.
- `GET/PATCH /users/me/travel-notification-preferences`는 두 채널을 묶어 보여 준다. 예를 들어 `{"push":{"departure_days":[7,2,1]},"telegram":{"departure_days":[2,1]}}`에서 빈 배열은 해제, 누락 필드는 기존 값 유지다. PATCH는 변경한 채널·종류만 버전을 올린다. 기존 `send_time`을 Telegram에 재사용하고 앱도 같은 기본값을 제시한다.
- `POST /trips/{id}/notifications/preview`와 `/send`에서 대상과 본문 지문을 재검증한다. `GET /users/me/travel-notifications`는 채널별 상태·시도 시각·오류 사유를 커서로 조회한다. 기존 Telegram API는 유지한다. 클라이언트 계약은 `packages/schemas/src`, `packages/api-client/src/endpoints`에 추가한다.

### 6. Expo 수신과 FCM HTTP v1 직접 발송

- **Android**　현재 `apps/mobile/package.json`은 Expo 58.1.5이고 `expo-notifications` 의존성이 없다. `apps/mobile/app.json`의 Android 패키지는 `org.digitie.pinvi`다. 이 패키지와 일치하는 Firebase 앱 설정, Expo 플러그인, 알림 아이콘과 새 네이티브 빌드가 필요하다. 여행 안내·기상특보 채널을 먼저 만든 후 권한을 요청한다. `getDevicePushTokenAsync()`가 반환하는 Android 네이티브 FCM 토큰을 사용한다. `addPushTokenListener`는 실행 중 교체된 토큰을 서버에 갱신한다. [Expo 직접 발송](https://docs.expo.dev/push-notifications/sending-notifications-custom/) · [Expo 권한·채널·토큰](https://docs.expo.dev/versions/latest/sdk/notifications/)
- **iOS 범위**　Expo의 iOS 네이티브 토큰은 APNs 토큰이다. 같은 FCM v1 발송기를 사용하려면 Firebase Messaging 네이티브 연동, Firebase의 APNs 인증 설정, APNs와 FCM 등록 토큰 연결이 필요하다. Android를 먼저 검증하고 iOS는 별도 완료 조건을 둔다. [Firebase Apple 플랫폼 설정](https://firebase.google.com/docs/cloud-messaging/ios/get-started)
- **서버**　프로젝트별 서비스 계정과 단기 OAuth 2.0 액세스 토큰을 사용한다. 워커가 `POST https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`에 단일 기기별 요청을 보낸다. 인증 정보는 서버의 관리형 자격 증명이나 비밀 마운트로 제공한다. 운영·검증 프로젝트와 토큰을 섞지 않는다. 앱·저장소·로그에 발송 키를 넣지 않는다. [FCM HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- **메시지**　`notification.title/body`는 표시용, 문자열 `data`는 불투명한 회차 ID와 허용된 종류·버전만 포함한다. 좌표·개인 메모·초대 비밀값·원본 URL은 제외한다. UTF-8 페이로드 4,096바이트 이내로 검사한다. Android는 등록된 `channel_id`, 회차별 `tag`, 남은 유효시간을 적용한다. 일반 안내는 보통 우선순위로 둔다. [메시지 종류와 제한](https://firebase.google.com/docs/cloud-messaging/customize-messages/set-message-type) · [메시지 수명](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan)
- **열기**　백그라운드에서 OS가 표시한 알림을 앱이 다시 만들지 않는다. 포그라운드는 배너 한 번만 표시한다. 종료 상태의 최초 응답과 실행 중 탭 이벤트를 회차 ID로 합친다. 서버에서 로그인과 현재 접근 권한을 확인한 뒤 앱 내부 여행 경로로 이동한다. 기기 변경·탈퇴·권한 철회 후에는 다른 계정에 내용을 표시하지 않는다. 이미 공급자에 넘긴 알림은 회수가 보장되지 않으므로 잠금 화면 문구를 최소화한다. [Android 수신 동작](https://firebase.google.com/docs/cloud-messaging/android/receive-messages)

### 7. 재시도와 중복 방지

**회차 키를 먼저 고정한다.** 출발 안내의 논리 키는 사용자별 `departure:{trip_id}:{start_date}:D{7|2|1}`이다. 발송 시각·예보값·선택 변경·실행 횟수를 키에 넣지 않는다. 시스템 알림은 여행 생성 ID, 초대 ID, 참여 요청 ID와 결과를 쓴다. 수동은 사용자와 `request_id`, 특보는 여행·공식 발표 ID·동작을 따른다. DB 고유 제약과 충돌 시 기존 행 조회로 동시 실행과 재기동을 처리한다. 같은 회차에 두 채널을 모두 켜면 각 채널로 한 번씩 받는 것이 의도다.

**D-1 중복 예시**　1월 8일 출발이라면 1월 7일의 첫날 일간 브리프가 이미 `daily:{trip_id}:2027-01-08:eve`를 사용한다. 같은 채널·대상에서 두 구독이 겹치면 이 기존 키를 대표 발송 키로 예약하고 출발 안내와 첫날 일정을 한 본문으로 합친다. 별도 D-1 키는 같은 전달을 가리킨다. 두 경로가 하나의 결정 함수를 거치고 기존 대기·완료 건도 먼저 확인해야 한다. 이미 보낸 경우 다시 보내지 않는다. D-1만 켠 경우에는 별도 출발 동의로 검증하고 일간 동의를 요구하지 않는다. 첫날 일정이 없거나 실제 방문일이 다르면 일간 키를 선점하지 않는다. 다음 날의 당일 브리프와 여행 중 다른 날짜의 전날 안내는 유지한다.

| 상황 | 처리 |
|---|---|
| Telegram 예약·수동 발송 | 기존 `services/telegram_notifications.py:process_one`의 60초 임대와 조각별 최대 5회 시도를 유지한다. 재시도 가능 오류는 30초·5분·30분·1시간과 양의 `retry_after` 중 긴 값을 오류 관측 시점부터 적용한다. 확인한 조각은 건너뛰고 다음 조각은 3초 뒤 처리한다. 봇 차단 시 해당 대상만 비활성화한다. |
| FCM 성공 | HTTP 성공과 응답 메시지 이름을 기록한다. 이미 성공한 기기를 다시 보내지 않는다. 다른 기기와 Telegram 결과는 별개다. |
| FCM 429, 5xx, 일시 네트워크 실패 | 최초 포함 최대 5회, 기본 대기 1·2·4·8분에 양의 무작위 지연을 더한다. `Retry-After`가 더 길면 우선한다. 429는 적어도 1분 기다리고 영향 범위별 발송률을 낮춘다. 남은 유효시간보다 늦으면 만료 처리한다. |
| `UNREGISTERED` | 해당 토큰 버전만 비활성화한다. 전송 중 토큰이 바뀌었다면 새 토큰을 지우지 않는다. 일반 404와 구분한다. |
| 400·401·403 | 400은 요청 구조와 토큰 오류를 구분한다. `INVALID_ARGUMENT`만으로 기기를 삭제하지 않는다. 401은 발송 인증 만료일 때만 한 번 갱신한다. 지속 인증 실패·프로젝트 불일치는 전송을 중지하고 운영에 알린다. |
| 설정 철회·여행 삭제·기기 재귀속 | 발송 직전 계정·동의·연결·대상·일정과 만료를 다시 검사해 `skipped`로 닫는다. 토큰만 갱신되고 소유권이 동일하면 최신 토큰을 다시 읽는다. 다른 계정이나 새 대화방으로 이전 예약을 돌리지 않는다. |

[FCM 오류별 처리](https://firebase.google.com/docs/cloud-messaging/error-codes) · [등록 토큰 관리](https://firebase.google.com/docs/cloud-messaging/manage-tokens)

**워커 장애**　사용자별 순번을 두고 `FOR UPDATE SKIP LOCKED`로 기한이 된 작업을 가져온다. 짧은 트랜잭션에서 고유 임대 ID·만료를 기록하고 커밋한 뒤 외부 HTTP를 호출한다. HTTP 전체 제한은 임대보다 짧게 둔다. 결과는 같은 임대 ID일 때만 반영하고, 중단된 작업은 임대 만료 후 회수한다. 예약은 다음 KST 자정 전에만 발송하며 재시도마다 FCM TTL을 다시 계산한다. 시스템·수동은 별도 유효시간을 둔다. 공급자가 수락한 직후 DB 기록이 끊기면 중복 수신 가능성이 남는다. 동일 Android 알림 태그와 앱 내역의 회차 ID로 중복 노출을 줄이고, 외부 전달을 정확히 한 번으로 보장한다고 표현하지 않는다.

### 8. 예상 질문과 권장 결정

| 질문 | 권장 결정과 근거 |
|---|---|
| Telegram을 연결하지 않아도 앱만 받을 수 있나? | 가능하게 한다. 기존 예약기는 Telegram 설정 행만 읽으므로 후보 조회·특보 조회·전송 워커 세 곳을 모두 분리해야 한다. |
| 동행자에게도 자동으로 보내나? | 최초 범위는 기존 예약과 같이 소유자다. 동행자는 별도 본인 동의와 여행별 구독을 도입한 뒤 추가한다. 초대·승인 결과는 지금처럼 당사자에게 보낸다. |
| 출발 3일 전에 만들면 일주일 전 안내도 오나? | D-2와 D-1만 남는다. 당일 시각이 지나 켠 경우에는 기존 일간 정책처럼 그날 회차만 한 번 허용한다. |
| D-7에 예보가 없으면 기다리나? | 발표 범위 밖이면 일정 중심으로 보낸다. 수집 장애만 짧게 재조회한다. 확인되지 않은 강수 확률·기온은 채우지 않는다. |
| 같은 여행을 여러 기기에서 쓰면? | 허용한 설치마다 한 번이다. 기기별 해제와 전체 앱 알림 끄기를 모두 제공한다. 앱 권한 거부로 Telegram 설정을 바꾸지 않는다. |
| 전국을 순회하거나 여행지를 바꾸면? | 방문일과 실제 일정 장소를 따라간다. 발송 전 바뀐 일정은 재계산하고, 이미 전달한 회차는 다시 보내지 않는다. 여행 중 발표된 공식 특보는 별도로 알린다. |
| 먼저 확정할 제품 결정은? | 날짜가 있는 초안 포함 여부, 동행자 구독 범위, 잠금 화면 상세 기본값, iOS 동시 출시 여부다. 본문은 각각 포함·소유자 우선·최소 표시·Android 우선으로 가정했다. |

### 9. 구현 순서와 완료 기준

1. **호환성부터 확인한다.** 신규 Alembic 리비전과 런타임 권한을 추가한다. 기존 `0104~0106`, `0117`, `0123`은 수정하지 않는다. 구형 Telegram PUT·PATCH와 기존 발송 내역 응답을 회귀 검증한다. 발송을 끈 상태에서 예정 건수와 중복 키를 대조한다.
2. **예약과 날씨를 검증한다.** `apps/api/tests/integration/test_telegram_planner_pending.py`, `test_telegram_notifications.py`, `test_telegram_weather.py`, `apps/api/tests/unit/test_trip_weather_horizon.py`, `apps/etl/tests/test_notification_planner_gate.py`를 기준으로 푸시만 구독한 사용자, 연도 경계, 23:59, 윤일, 일정 수정, 반복 tick, 두 워커 경합, D-1 병합, 예보 미발표·부분 성공·오래된 자료를 검증한다.
3. **전송은 가짜 공급자로 먼저 검증한다.** Telegram 성공과 FCM 429를 동시에 재현해 실패한 기기만 다시 보내는지 확인한다. 401 갱신, 잘못된 본문, 토큰 교체 중 404, 로그아웃 직전, 수락 직후 프로세스 종료, 만료된 임대 회수도 포함한다. 이후 검증용 Firebase 프로젝트와 동의한 실기기에서만 전경·배경·종료·탭·권한 거부를 확인한다.
4. **운영 전환은 채널별로 한다.** `apps/etl/pinvi/etl/sql/outbox.py` 집계, 복원 전 대기 작업 확인, 탈퇴·보존 정리와 경보에 푸시를 포함한다. 기존 일정 본문 기본 보존 30일을 상한으로 맞추고 회차 키·최종 상태와 본문을 분리한다. 채널·종류·결과별 대기 시간, 재시도, 만료, 무효 토큰, 예보 누락을 집계한다. 사용자·여행 ID, 토큰, 좌표·본문은 지표 라벨과 오류 로그에서 제외한다. 채널별 중지 스위치로 신규 적재와 발송을 각각 멈추고 재개 시 만료·철회를 재검사한다.

저장소 운영 근거는 `docs/runbooks/telegram-notifications.md`, `docs/integrations/telegram.md`, `apps/api/app/core/config.py`다. 이 문서는 설계 검토용이며 구현·배포·실제 발송 결과를 포함하지 않는다.


### 장소별 날씨 상세 계약

각 행에 장소 ID, 방문 날짜, 일정 순번, 선택적인 방문 구간 목록을 둔다. 오전·오후는 각각 상태, 현상, 강수확률, 적용 구간, 자료 시각과 출처를 가진다. 일 예보는 별도 필드로 한 번만 표시한다. 한국 일정은 KST 자정~정오, 정오~다음 자정으로 구분한다. 공급자의 해당 구간 예보를 우선한다. 시간별 자료만 있으면 구간 내 제공된 시간만 상세에 표시하고 구간 전체 확률을 임의로 만들지 않는다. 같은 장소의 오전과 오후를 별도 발송으로 쪼개지 않는다.

기존 알림 식별자로 서버에서 여행일을 복원한다. Telegram HTTPS 링크와 앱 푸시는 같은 상세를 연다. 링크에 좌표·주소·인증 정보는 넣지 않는다. 상세는 수신자의 현재 접근 권한과 최신 일정 기준으로 다시 조회한다. 여행 중 일간 알림, 출발 전 회차, 수동 하루 공유에 같은 구조를 사용한다. 특보 구역은 공식 명칭을 유지한다.
