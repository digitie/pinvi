## 2026-12-18 (claude) — 2단계 공용화: `/admin/etl`·`/admin/system`을 공용 `{ops}` 카탈로그·패널·의존성·자원으로, store patch migration 0117

- **migration `20261218_0117`**: common `store_patch_sql`(통합 b260b923, #249)을 역할 없이 실행해 `ops_console.ops_action`에
  운영자 확정 열(`resolution_actor`·`resolution_reason`, `resolved_by` 검사 `requery`·`operator`)·대상별 이력 색인
  `ops_action_target_idx`를 더하고 감사 보호 함수를 새 정의로 바꾼다. runtime 역할에는 새 두 열 UPDATE만 준다(0113과 같은
  방식). bootstrap `apply_ops_console_acl_repair`(열 있을 때만 `\if`)·`deploy-node.sh` canonical head·cache-target 경계
  CHECK/`FINALIZE_SCHEMA_REVISIONS`·M05 head 기대값에 0117을 더했다. 0113 동결 patch는 고치지 않고 지문으로 고정,
  0112 DDL 지문(0112는 실행 시 생성기를 부른다)은 b260b923 출력으로 갱신, 0117 지문 시험을 더했다
  (pin 상향으로 빨개졌던 `test_ops_console_acl_repair` 2건·`test_ops_console_ddl_fingerprint` 복구).
- **`/admin/etl`**: PinVi Dagster 상태·정적 등록부 비교를 공용 카탈로그 reader로 옮겼다 — 등록부는
  `services/ops_registry.py`(옛 `admin_etl.PINVI_ETL_*` 사본), 카탈로그가 `OpsCatalogJob.registered`·`OpsCodeLocation.missing`·
  `dagster_version`(`KtOpsLocation`에 `version` 추가)을 채우고 화면은 공용 `DagsterCatalog`가 그린다. outbox(Email·Telegram —
  Telegram은 `ops_console.ops_outbox` + 일정 알림 전달)·PII·감사 보존·위치 로그 archive 요약 카드는 `GET {ops}/panels`
  (`build_ops_read_router`, `denied_status=404`, 값은 `services/ops_panels.py`) + 공용 `OpsStatusPanels`다. 옛 `admin_etl`
  live probe(`/server_info` + `_PINVI_DAGSTER_LIVE_QUERY`)·`AdminPinviEtlSummary`·`AdminEtlDefinition*`·`AdminDagster*`(run 제외)
  DTO·zod·`docs/api/admin-dagster-openapi.json`을 지웠다. `etl-summary`는 Map 요약만 낸다.
- **`/admin/system`·대시보드 시스템 상태**: `GET {ops}/dependencies`(`OpsDependencyStatus` `label`·`latency_ms`·`detail`, Docker
  수집 상태 포함) + `DependencyHealthList`, 컨테이너는 `{ops}/resources`(`ops_system.PinviResourceReader` — Prometheus 표본에
  Docker socket `container_id`·`image`·`service`·`status_text`를 채우고 표본 밖 컨테이너는 `sampled=false`로 덧붙임, 원천
  `docker`) + `ResourceBoard`. `api/v1/admin/system.py`·`AdminSystem*` DTO·zod·api-client `getSystemSummary/Detail`을 지웠다.
- **센서 다음 tick**: 등록부 비교를 카탈로그 조회로 합치며 옮긴 ETL tick 창 시험(`test_ops_dagster_tick_window.py`)이
  `KtOpsLocation`의 센서 `nextTick`이 창 없이 tick 이력을 읽는 것을 잡았다(공유 `job_ticks` statement timeout 위험, 2026-10-13
  사고와 같은 종류). `nextTick`을 빼고 마지막 tick + `minIntervalSeconds`로 계산한다.
- **동작 차이**: 상태 문구가 공용 `source` domain(정상·확인 불가)으로 바뀌었다 — 옛 `degraded`(HTTP 오류)·`unknown`(미설정)은
  `unavailable` + 분류 코드다. Dagster가 죽으면 카탈로그는 비고(마지막 정상 카탈로그 유지) 정적 등록부만 따로 보이지 않는다.
  공용 `ResourceBoard`는 `prometheus` 원천이 `unavailable`이면 컨테이너 절을 숨긴다(Docker 메타데이터만으로는 안 보인다 —
  common 공백). 공용 `opsResourcesSchema`가 G9 컨테이너 필드를 버려 PinVi는 모양 확인만 하는 schema를 쓴다(common 공백).
  등록부 asset 설명·job trigger 문구는 화면에서 빠졌다. plain-http 관측 시험의 `dagster` probe 사례는 probe와 함께 지웠다.
- **남긴 것**: provider import job 표 — Map이 공용 `{ops}/work-items`를 아직 내지 않아 옛 Map 투영(`/admin/provider-sync/import-jobs`)을
  그대로 쓴다(`WorkItemList` 중계는 Map 이관 뒤). Map ETL 요약 절(`etl-summary`)도 Map `{ops}/overview` 중계 전까지 둔다.
  `{ops}/actions/{id}/resolve`·`ActionHistory` 채택과 `services/admin_request_timeline.py` 삭제는 이 조각 밖이다. PinVi는
  데이터셋 신선도 행을 그리지 않아 `never_run`·`disabled` 상태 적용 대상이 없다.
