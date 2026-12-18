## 2026-12-18 (claude) — 공용화 2단계: main(#916) 합치기와 common 1.8.x 후속 채택(draft #915)

- **main 합치기**: #916의 `20261218_0116_ops_operator_resolve`(py 1.7.0 `store_patch_sql` 동결)가 브랜치 0117과 같은 일이라
  브랜치 0117을 지우고, outbox migration을 `20261218_0117_common_ops_outbox`(down 0116)로 재번호했다. 경계 CHECK·FINALIZE 목록·
  deploy-node canonical head·bootstrap exact-head·M05 head·ACL 복구 시험을 맞췄다.
- **핀**: 소유자 결정으로 1.8.0을 건너뛰고 common 1.8.1로 정식 고정했다 — Python(API·ETL) `git+…@ca529b50`(`py-v1.8.1`,
  패키지 트리 `62f83c73`) + uv.lock, npm ui·tokens·toast 1.6.1은 GitHub Release 공개 자산을 받아 카탈로그(common #264,
  `16147592`) SHA-256·SRI와 대조해 vendor했다. 루트·웹·모바일 `common-artifacts.json`을 카탈로그와 맞추고(vworld-map 1.1.0
  항목 포함), 정책·조각 검사의 common-ref를 `16147592`로 옮겼다. vworld-map-web·core·rn은 1.1.0 release asset(integrity 대조).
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
- **0116 downgrade**: common py-v1.8.1 `store_patch_downgrade_sql(LEDGER)` 출력을 동결 SQL로 바꿨다(실행 시 생성기를
  부르지 않는다 — #916의 동결 원칙). 운영자 확정 행이 있으면 `ops_action`을 잠근 뒤 55000으로 거절하고 아무것도 바꾸지 않는다
  (감사 기록 보호 — 예전 `NOT VALID` 되살림은 확정 주체·사유를 버렸다). 단위 시험이 설치된 common 출력과 같은지, 통합 시험이
  거절(55000)·0115 모양 복원을 실제 PG로 본다.
- **역할 fail-closed(AC-17)**: 관리자 셸이 `/auth/me`를 역할 값만 느슨하게 받아 `useAdminRoles`(`appRoles` `user`·`cpo`) +
  `hasAdminRole`로 정한다(`lib/admin-identity.ts`). 형식 오류면 로그인 거부로 보내지 않고 셸·로그아웃을 남긴 채 홈 메뉴만
  두고 본문 대신 `AdminRolesNotice`(다시 시도)를 보인다. 운영 메뉴·세션 재확인·실행 강제 종료·공급원 동기화 취소·로그인
  허용도 같은 해석으로 바꿨다(로그인 응답 형식 오류는 세션을 지우고 권한 없음). 앱 전용 링크 그룹 이름은 `extensionsLabel` `수집 도구`.
  형식 오류 때도 읽기 전용 홈(`/admin`)은 그린다. `onIssue` 앱 지표는 PinVi web에 client 지표 수집 경로가 없어 연결하지 않았다
  (common `console.warn` 한 번) — 후속.
- **백업 표(consumers §13)**: 파일 이름을 앱 전용 열(`admin-backup-filename`, 정렬 가능)로 옮기고 열을 파일·생성·크기·상태·
  sha256으로, 행 testid `admin-backup-row-<파일 이름>`, 정렬 버튼 `admin-table-sort-*`, 크기는 예전 KB·MB 표기. 상태 필터
  문구는 표의 한국어 상태 이름과 맞췄다.
- **0117 downgrade(리뷰)**: 0117 경계 감사 이력을 지우지 않고 거부(0114~0116과 같다), outbox를 잠그고 lease 중인 행은 옛 표로
  되돌리지 않는다(중복 발송 방지 — API worker를 멈춘 뒤 실행). admin 알림 payload는 고정 키(`audience`·`text`)가 이긴다.
- **남김**: `OpsStaticLog`는 PinVi에 대체할 정적 로그 화면이 없다.
