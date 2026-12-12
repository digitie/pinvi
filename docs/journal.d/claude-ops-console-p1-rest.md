## 2026-12-13 (claude) — 공용 운영 콘솔 P1-2: `{ops}` 로그·호출·요청 타임라인 REST와 WS live(T-OPS-CONSOLE, #874)

- `/admin/ops`(PinVi `{ops}`): `capabilities`, `logs`(system·request·audit — 서명 keyset cursor, 같은 REPEATABLE READ snapshot의
  `meta.live_cursor`·`ledger_id`), `timeline/{request_id}`(PinVi 요청·호출·로그·동작 + 관리자 감사·위치 감사·메일 대기열, Map으로 간
  호출이 있을 때만 Map `/v1/ops/timeline/{id}?local_only=true` — 깊이 1, 2초/4초 예산, Map 미배포·자격 없음은 Map 원천만 `unavailable`),
  `calls/outbound`(집계)·`calls/outbound/list`(PinVi 확장)·`calls/inbound`·`calls/{call_id}`. 응답 모델은 common dev10 `Ops*`.
- `WS /admin/ops/live`·`POST live/ticket`·`GET live/events`: common `LiveHub`·`build_live_router`. ticket 비밀은 JWT 비밀 파생,
  Origin 허용 목록은 Manager canonical env `KT_OPS_LIVE_ALLOWED_ORIGINS`(비면 웹 origin), 앱 이름 `KT_OPS_APP`.
- Map admin client: `ops:logs` 자격(`PINVI_KOR_TRAVEL_MAP_OPS_LOGS_TOKEN`)이 있으면 system 로그는 `GET /v1/ops/logs?source=system`, 인바운드
  요청은 `GET /v1/ops/calls/inbound` — Map #1650 배포 전(404·405)에는 deprecated `system-logs`·`api-call-logs`로 내려가고 옛 화면 모양으로 바꿔 준다.
- #873 리뷰에서 넘긴 P3: 0112 DDL 지문 시험(common 핀이 생성기 출력을 바꾸면 새 migration을 강제), `ops_action` 읽기 모델 dev10 열,
  `build_error` 지표를 scrape 시점에도 게시, system 로그 가림 실패 시 줄 보존, 가림 실패의 stream·전송 오류 경로 시험.

- 리뷰 반영: PinVi 타임라인 감사 원천 세 곳을 명시적 열로 조회하고, Map 옛 로그 화면의 정확 단계 필터를 유지한다.
