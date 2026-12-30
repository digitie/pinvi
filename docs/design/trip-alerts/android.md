# Android 수신과 FCM 발송 계약

## 1. Android 권한과 기기 등록

- 앱 설정에서 ‘이 휴대폰으로 받기’를 누를 때 목적과 예시를 보여 준다. Android 8 이상에서 `trip_brief`(여행 일정·예보), `trip_alert`(기상 특보), `trip_updates`(여행 소식) 채널을 먼저 만든다. 일반은 기본 중요도, 긴급한 특보만 높은 중요도를 제안한다. 생성 후 중요도는 사용자 설정을 존중한다. [Android 채널](https://developer.android.com/develop/ui/views/notifications/channels)
- Android 13 이상은 병합된 매니페스트에 `POST_NOTIFICATIONS`가 필요하다. 채널 생성 후 `getPermissionsAsync()`로 확인하고 필요할 때만 `requestPermissionsAsync()`를 호출한다. 거절·재요청 불가·채널 차단을 구분해 시스템 설정으로 안내한다. 거절해도 Telegram과 여행 화면은 정상 동작한다. 서버 예약이므로 정확한 알람 권한은 요청하지 않는다. [Android 권한](https://developer.android.com/develop/ui/views/notifications/notification-permission) · [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/)
- 허용 후 `getDevicePushTokenAsync()`의 Android `data` 문자열을 인증된 API에 등록한다. `getExpoPushTokenAsync()`로 받은 Expo 토큰은 FCM 수신 주소로 쓸 수 없다. 실행 중 `addPushTokenListener`가 넘긴 새 토큰을 바로 등록하고 로그인·앱 복귀·주기적 갱신 때 재확인한다. 리스너 안에서 토큰을 다시 요청하지 않는다. [Expo 직접 발송](https://docs.expo.dev/push-notifications/sending-notifications-custom/) · [Firebase 토큰 관리](https://firebase.google.com/docs/cloud-messaging/manage-tokens)
- 사용자 계정에 여러 설치를 연결한다. 설치별 임의 ID, 서버가 검증한 환경·Firebase 프로젝트·앱 ID, 암호화한 토큰, 중복 확인용 지문, 권한 상태, 마지막 확인 시각과 연결 세대를 저장한다. 로그아웃·계정 변경·탈퇴·수신 해제 때 연결을 폐기하고 대기 건을 무효화한다. 오프라인 해제는 다음 연결 때 동기화하며 이미 전송된 알림을 고려해 탭 시 계정을 재검증한다. 토큰 원문과 민감한 일정은 로그에서 제외한다.

## 2. 패키지와 인증

- #991 기준 정식 Android 패키지는 `org.digitie.pinvi`, 링크는 `pinvi://`로 통일한다. 별도 테스트 패키지는 만들지 않는다. QA는 같은 앱의 전용 계정과 허용된 기기를 사용한다.
- Expo에는 비공개 파일 환경변수 `PINVI_GOOGLE_SERVICES_FILE` 경로만 제공한다. 빌드마다 실제 APK 패키지와 Firebase 등록, 발신자 일치를 검증한다. 클라이언트 구성만으로 알림 수신이 활성화되지 않는다.
- FCM v1은 운영자 확인상 활성화됐다. 서버 서비스 계정 파일은 로컬 보관 단계다. 이 문서로 발송 권한이나 운영 반영을 가정하지 않는다. 구현 시 서버에서만 단기 인증을 이용하고 대상 프로젝트 전송 권한으로 제한한다.
- Expo SDK에 맞는 `expo-notifications`와 플러그인, 투명 배경 단색 작은 아이콘, 채널 지정과 네이티브 재빌드가 필요하다. Expo Push Service는 경유하지 않는다.

## 3. 직접 발송 계약

서버가 설치별로 `POST https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`에 `Authorization: Bearer {access_token}`, `Content-Type: application/json`으로 요청한다. 아래는 상세 미리보기를 허용한 테스트 기기의 D-2 예시다. 토큰·사건 ID는 예시 값이며 TTL은 남은 유효 시간이 6시간 이상일 때의 값이다.

```json
{
  "message": {
    "token": "<FCM_DEVICE_TOKEN>",
    "notification": {
      "title": "출발 2일 전 · 안목해변 오후 비",
      "body": "안목해변은 오전 맑음, 오후 비. 오죽헌은 오전 구름, 오후 흐림."
    },
    "data": {
      "v": "1",
      "kind": "departure_brief",
      "event_id": "evt_example_02",
      "trip_id": "67a85cab-1ad6-42f5-8628-2e40785c6097",
      "days_before": "2"
    },
    "android": {
      "priority": "NORMAL",
      "ttl": "21600s",
      "notification": {
        "channel_id": "trip_brief",
        "tag": "evt_example_02",
        "visibility": "PRIVATE"
      }
    }
  }
}
```

표시용 `notification`과 이동용 `data`를 함께 쓴다. `data`는 UTF-8 문자열 키와 값만 사용하며 예약 키와 Expo가 별도로 해석하는 `body`를 피한다. 제목·본문·데이터를 합쳐 FCM의 4,096바이트 한도에 여유를 둔다. 인증 토큰, 초대 비밀값, 정확한 위치, 개인 연락처, 임의 URL은 넣지 않는다. `tag`는 같은 사건의 표시 교체용이다. [FCM 필드 명세](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages) · [메시지 유형과 크기](https://firebase.google.com/docs/cloud-messaging/customize-messages/set-message-type) · [Expo 58 Android 데이터 변환](https://github.com/expo/expo/blob/sdk-58/packages/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/NotificationSerializer.java)

### 수신 상태와 딥링크

| 상태 | 처리 |
| --- | --- |
| 화면 사용 중 | 앱 시작 시 `setNotificationHandler`를 등록한다. 3초 안에 배너·목록·소리 정책을 반환한다. 같은 여행을 보고 있으면 인앱 안내와 시스템 배너 중 하나만 선택한다. 수신만으로 화면을 이동하지 않는다. |
| 백그라운드·일반 종료 | OS가 표시하는 혼합 메시지를 사용한다. JS가 실행돼야만 본문이 완성되는 구조나 같은 알림의 로컬 재발행을 피한다. |
| 알림 탭 | 루트에 `addNotificationResponseReceivedListener`를 등록하고 최초 실행은 `getLastNotificationResponse()`로 보완한다. 두 경로를 같은 처리기로 모으고 사건 ID와 액션으로 중복을 제거한다. 처리 후 `clearLastNotificationResponse()`로 이전 응답을 지운다. |
| 강제 중지·권한 거절·지원 환경 밖 | 시스템 설정에서 강제 중지하면 직접 다시 열 때까지 수신을 기대할 수 없다. Google Play 서비스가 없는 환경은 지원 대상으로 약속하지 않는다. 사용자가 별도로 동의한 Telegram과 앱 내 이력을 유지한다. |

탭 시 `notification.request.content.data`의 버전·종류·ID 형식을 검증한다. 로그인과 Expo Router 준비가 끝난 뒤 서버에서 본인 사건과 최신 여행 접근권을 확인한다. 여행 알림은 내부 `/trips/[tripId]`, 주간 요약은 `/trips`로 이동한다. 로그인 전에는 사건 ID만 보류하고 계정 불일치·삭제·권한 상실이면 내용을 노출하지 않고 여행 목록으로 돌아간다. 외부 URL을 그대로 실행하거나 기존 [OAuth 인텐트](../../../apps/mobile/app/+native-intent.tsx)를 재사용하지 않는다.

근거는 [Expo SDK 58 알림 응답 API](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/), [Expo 앱 상태별 동작](https://docs.expo.dev/push-notifications/what-you-need-to-know/), [Firebase Android 수신](https://firebase.google.com/docs/cloud-messaging/android/receive-messages), [기기 요구 사항](https://firebase.google.com/docs/cloud-messaging/android/get-started)이다.

## 4. 확장 알림의 지원 범위

| 판정 | 설계 판단과 근거 |
| --- | --- |
| 기본 지원 | 제목·본문·작은 아이콘·채널·탭을 기본으로 한다. [Expo 58 Android 빌더](https://github.com/expo/expo/blob/sdk-58/packages/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/presentation/builders/ExpoNotificationBuilder.kt)는 긴 본문에 BigTextStyle을 사용한다. 사용자 확장 여부와 제조사·글자 크기에 따라 잘리므로 첫 문장만으로도 의미가 통해야 한다. |
| 조건부 지원 | FCM Android의 `android.notification.image`는 1MB 이하 이미지를 지원한다. 공개 가능한 목적지 사진만 선택적으로 사용하고 다운로드 실패 시에도 텍스트로 완결한다. 앱 상태마다 동일한 큰 사진 표시를 보장하지 않는다. [Firebase 이미지 제한](https://firebase.google.com/docs/cloud-messaging/customize-messages/cross-platform) |
| 추가 검증 필요 | Expo는 알림 카테고리와 액션을 제공한다. 다만 직접 보낸 표준 FCM 표시 메시지에 원하는 버튼 배열·여러 행 카드·항상 펼침을 지정하는 계약은 없다. 초기 버전은 본문 탭 한 가지로 통일한다. 별도 네이티브 표시나 데이터 전용 처리는 후속 검토한다. [Android 확장 스타일](https://developer.android.com/develop/ui/views/notifications/expanded) · [Expo 카테고리 API](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/#setnotificationcategoryasyncidentifier-actions-options) |
| 보장 불가 | 일반 우선순위는 절전 중 지연될 수 있다. 높은 우선순위는 즉시 표시할 긴급 특보에 한정한다. 알림 메시지는 미전달 상태에서 합쳐질 수 있어 전 회차 표시를 보장하지 못한다. [전송 우선순위](https://firebase.google.com/docs/cloud-messaging/android-message-priority) · [FCM 메시지 병합](https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types) |

## 5. 운영과 출시 판정

- FCM 성공 응답은 **발송 접수**로 기록한다. 단말 표시·열람과 구분한다. 응답 유실에 대비해 대상별 시도와 메시지 ID를 추적한다. `UNREGISTERED`는 해당 토큰만 폐기한다. `INVALID_ARGUMENT`는 요청 본문 오류를 배제한 뒤 무효 토큰일 때만 폐기한다. 401·403은 자격 증명과 프로젝트를 점검하고 429·5xx는 Retry-After와 지수 백오프·무작위 지연을 적용해 유효 시간 안에서만 재시도한다. [오류 코드](https://firebase.google.com/docs/cloud-messaging/error-codes) · [수명과 접수 의미](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan)
- 먼저 [HTTP v1 검증 전용 요청](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages/send)의 최상위 `validate_only: true`로 형식을 확인한다. 이후 비운영 기기에서 실제 수신·탭을 검증한다. 형식 검증만으로 전달 성공을 판정하지 않는다.
- 인수 조건은 Android 13 전후 권한과 채널 차단, 전경·백그라운드·종료·강제 중지, 한글 큰 글씨·잠금 화면, 기기 2대·토큰 교체·재로그인, 시험 기기 제한, D-7 예보 부재, D-1 중복, 일정 변경·삭제, 한 채널 장애와 자정 만료다. 채널별 중지 스위치를 두고 시험 계정부터 순차 적용한다.

## 2026-12-30 · 여행 날씨 알림 1안

| 상황 | 제목 | 첫 줄 |
| --- | --- | --- |
| 내일 오후 눈 | 내일 오후 눈 · 청송 얼음골 | 🌨️ 강수 확률 60% · 오후 -1° |
| 출발 7일 또는 2일 전 | 1/5 출발일 오후 비 · 공원 | 🌧️ 강수 확률 80% · 15:00 5° |
| 상세 표시 끔 | Pinvi 여행 알림 | 새로운 소식이 있어요. 앱에서 확인하세요. |

- 위 수치는 합성 예시다. 제목에 쓴 현상과 첫 줄의 확률·기온은 반드시 같은 장소의 같은 예보에서 가져온다. POP는 강수 확률로 쓴다.
- 내용을 펼치면 날짜·여행명 아래 최대 세 곳을 일정 순으로 표시한다. 우선순위는 비·눈·안개가 있는 곳, 예보가 있는 곳 순이다. 방문 시간을 입력하지 않아도 오전과 오후 예보는 유지한다. 하루치 자료만 있을 때는 반일 예보를 추정하지 않는다. 미제공은 해당 시간대에만 표시한다.
- 발송 직전 각 기기의 미리보기 설정을 다시 읽는다. 임의 URL이나 연락처로 보이는 이름은 목록에서 일반 표현으로 대체한다. 발송 대기 중인 방문이 삭제·이동·수정됐거나 대조할 이전 기록이 없으면 날짜가 지정된 예약 날씨 알림 발송을 건너뛴다. 이미 전송된 알림은 회수하지 않는다.
- 앱의 알림 상세 열기 경로와 기존 발송 주기를 유지한다. Telegram의 메시지 형식은 변경하지 않는다.
