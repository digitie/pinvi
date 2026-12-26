## 2026-12-17 (claude) — 쓰이지 않던 옛 요청 타임라인 빌더 삭제

- `app/services/admin_request_timeline.py`(`build_request_timeline`)는 라우터·호출자가 없었다. `/admin/debug/request/{id}`는
  common `OpsRequestTimelineScreen` + `GET /admin/ops/timeline/{id}`(common `merge_timeline`, `ops_console_read.build_timeline`)가
  맡는다. 빌더·단위 시험과 그것만 쓰던 `AdminRequestTimeline*` 스키마(Python·`@pinvi/schemas`)·`queryKeys.admin.requestTimeline`을 지웠다.
- 옛 빌더에만 있던 원천: 위치 감사 outbox 이벤트(이미 운영에서 쓰이지 않던 경로라 새로 잃는 것은 없다).
