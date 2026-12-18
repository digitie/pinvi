## 2026-12-18 (claude) — 공용화 2단계: main(#916) 합치기와 common 1.8.x 후속 채택(draft #915)

- **main 합치기**: #916의 `20261218_0116_ops_operator_resolve`(py 1.7.0 `store_patch_sql` 동결)가 브랜치 0117과 같은 일이라
  브랜치 0117을 지우고, outbox migration을 `20261218_0117_common_ops_outbox`(down 0116)로 재번호했다. 경계 CHECK·FINALIZE 목록·
  deploy-node canonical head·bootstrap exact-head·M05 head·ACL 복구 시험을 맞췄다.
- **핀**: 소유자 결정으로 1.8.0을 건너뛰고 common 1.8.1(py 1.8.1, ui·tokens·toast 1.6.1)로 정식 고정한다. 그 전까지 Python은
  common main(`06e972e5`)에, npm은 같은 트리에서 만든 1.6.0 tgz에 임시 고정했다(공통 프런트 정책 검사는 정식 핀 전까지 실패).
  vworld-map-web·core·rn은 1.1.0 release asset(integrity 대조)으로 바꿨다.
- **가림**: common 1.8.0부터 따옴표 값은 따옴표를 남기고 안만 가린다 — `test_log_redaction` 기대값을 바꿨다. Telegram
  `/bot<id>:<토큰>`은 토큰만 가리고 공개 봇 id는 남긴다. PinVi 잔여 규칙(대문자만 있는 비-`AA` Telegram 꼴, `password=p)…` 꼬리,
  따옴표 `X-Amz-Signature`)과 대역 IP 재가림 방지(`is_masked_address`)는 유지했다.
- **Telegram**: 시스템 알림 outbox가 `TelegramOutboxSender(api_base=PINVI_TELEGRAM_API_BASE)`로 자체 Bot API 서버·relay를 다시
  따른다. 운영 경보(`KT_OPS_TELEGRAM_*`)는 자체 `TelegramClient` 대신 common `TelegramAlerter.send_text`(UTF-16 4096 자름·재가림·
  httpx 토큰 가림)로 보낸다 — 실패 코드가 `TELEGRAM_HTTP_<status>`·`TELEGRAM_NETWORK` 등 common 코드로 바뀐다.
- **운영자 확정·동작 이력**: `POST {ops}/actions/{id}/resolve`(common `ActionStore.resolve_by_operator`, 지금 실행할 수 있는 동작만,
  사유 5자 이상·PinVi 가림)와 `GET {ops}/actions?target_kind=&target_id=`(서명 keyset cursor, 질의 지문 묶음)를 더했다. 화면은
  Dagster 실행 상세·실패 알림 상세에 공용 `ActionHistory`(+ `createOpsActionAdapter().resolve`, 보내기 직전 세션·권한 재확인).
- **카탈로그**: job 설명(가림·300자)·시작 방식(`schedule`·`sensor`)과 job 상세 asset 설명을 채운다(`KtOpsLocation`에
  `assetNodes.description` 추가).
- **화면**: `ResourceBoard`는 공용 `opsResourcesSchema`(Docker 필드 보존·Prometheus 불가에도 컨테이너 표시)로, 백업 이력은
  `BackupHistoryTable` 백업 ID 열·머리글 정렬·전체 목록 신선도(`freshnessItems` — 필터 중에도 경고 유지)로 바꿨다.
  지도는 `MapStatusOverlay`·`mapStatusFallback`(`errorFallback`, `loadTimeoutMs` 15초)으로 바꾸고 `lib/mapFallback.ts`를 지웠다.
  모바일 웹 지도는 `errorFallback`으로 옮겼다(RN은 공용 오버레이 대상 밖).
- **남김**: `OpsStaticLog`는 PinVi에 대체할 정적 로그 화면이 없다. 0116 downgrade는 동결 SQL(운영자 확정 행이 있어도
  `NOT VALID`로 되살림)을 유지했다 — common `store_patch_downgrade_sql`은 그때 55000으로 거절하고 실행 시 생성기를 불러 #916의
  동결 원칙과 어긋난다.
