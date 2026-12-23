## 2026-12-23 (claude) — 관리자 로그인 분리 1단계 (T-ADMIN-LOGIN, ADR-089)

- 관리 화면은 관리자 전용 계정(kor-travel-common T-523)으로 로그인하고, 관리 API는 웹 서버를 거쳐 부른다. 일반 사용자, 앱, 소셜 세션으로는
  관리 API가 열리지 않고 관리자 세션으로는 사용자 API가 열리지 않는다. 라우터 전체를 도는 시험으로 지킨다.
- migration `20261223_0118`: `app.admin_accounts`와 `app.admin_auth_events`를 더하고, 관리자가 채우는 열의 외래 키를 옮겼다. 기록의 값은
  바꾸지 않았다.
- 사용자에게 관리자 역할을 주고 빼는 API와 화면을 없앴다. 이미 준 권한은 `pinvi-admin-roles`로 뺀다.
- 관리자용 설정이 없거나 쓸 수 없으면 관리 API만 503으로 닫고 나머지는 그대로 연다. 배포한 쪽은 이미지 안의 `pinvi-deploy-check`로 비밀번호
  없이 확인한다.
- 알림 계획 작업의 키도 공용 서버 사이 키로 읽는다. 키를 바꾸는 동안에는 `PINVI_TELEGRAM_PLANNER_KEY_NEXT`를 함께 받는다.
- common 릴리스 후보로 맞췄다. 라이브 시험은 관리자 아이디(`PINVI_E2E_ADMIN_USERNAME`, `PINVI_ADMIN_LIVE_USERNAME`,
  `PINVI_BACKUP_LIVE_USERNAME`)로 로그인한다. 전환 증명 도구(`scripts/m05_activation_attestation.py`)와 그 시험은 바꾸지 않았다.
- 백업 복원 검사(`scripts/restore-hotswap.sh`, `scripts/m05_restore_drill.py`)는 작업 기록의 외래 키가 `admin_accounts`를 가리키는지 본다.
  분리 전의 백업은 지금처럼 `users`로 본다.
- 배포와 전환 순서: [admin-login.md](runbooks/admin-login.md).
- 다음: 소유자가 새 로그인을 확인한 뒤 일반 계정의 관리자 권한을 뺀다. 그 뒤 관리 화면을 별도 주소로 옮긴다.
- 배포 전 이미지로 되돌릴 수 있게 했다. API 이미지의 `io.kor-travel-pinvi.rollback-revision` 라벨이 되돌릴 커밋을 적고, `scripts/check-previous-image-schema.sh`가
  그 커밋의 API와 ETL을 지금 migration 위에서 돌린다. 되돌린 동안 일반 계정에 준 관리자 역할도 기록할 수 있게 migration에 트리거를 더했다.
  절차: [deploy.md](runbooks/deploy.md) §3.
