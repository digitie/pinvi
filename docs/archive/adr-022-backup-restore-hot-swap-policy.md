# Backup / Restore 핫스왑 정책

> 이 문서는 종전 **ADR-022**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-022 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/architecture/backup-restore.md`](../architecture/backup-restore.md)이고 변경도 거기에 쓴다.

- **상태**: superseded by ADR-067
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: Sprint 6 DoD에 "백업 + 복구 훈련 1회"가 있고 SPEC V8도 RTO 1h
  / RPO 24h 요구. 단순 pg_restore는 다운타임 발생 — 핫스왑 패턴 (블루-그린
  유사)으로 복구 중 트래픽 무중단을 목표.
- **결정**:
  - **2단계 구현**:
    - **Sprint 5 (1차)**: `scripts/backup-db.sh` + `scripts/restore-db.sh`
      - `POST /admin/backup/snapshot` (manual trigger). UI는 없음.
    - **Sprint 6 (finalize)**: Backup/Restore UI + 핫스왑 워크플로
      (`/admin/backup` 페이지).
  - **Backup**:
    - `pg_dump --format=custom` → `app` + `app.audit` schema만
      (라이브러리 schema는 `kor-travel-map`이 별도 백업).
    - 결과 파일을 RustFS (`backup` 버킷) + 옵션으로 외부 (BackBlaze B2 또는
      NAS) 미러.
    - **자동**: 매일 03:00 KST (Dagster schedule 또는 systemd timer).
    - **수동**: `POST /admin/backup/snapshot` (admin role 전용, audit log).
  - **Restore (핫스왑)**:
    - 1. `pg_restore`를 같은 Postgres database의 임시 schema
         `app_restore_<ts>`에 적용한다. 신규 DB instance 방식은 쓰지 않는다.
    - 2. restored schema가 healthy하면 짧은 write drain 후 schema rename으로
         cut-over한다: `app` → `app_previous_<ts>`,
         `app_restore_<ts>` → `app`.
    - 3. previous schema는 N150/staging 7일 보존 후 자동 삭제한다. (당시 Odroid M1S
         24시간 보존안은 ADR-067에 의해 폐기됐다.)
    - 핫스왑은 무중단이 아니라 near-zero downtime(목표 30~90초) schema-swap이다.
  - **훈련**: 분기 1회 staging에서 핫스왑 PoC. Sprint 6 종료 시 1회 prod에서
    훈련 (read-only mode + 가족 베타 사용자에게 안내).
  - **모니터링**: backup 성공/실패 → admin_audit_log + Grafana 대시보드.
    RPO 위반 시 알림.
- **구현 보정 (2026-06-06)**:
  - PostgreSQL custom format은 단일 파일 artifact라 `pg_dump --jobs`와 함께 쓰지
    않는다. 병렬 처리는 restore 단계의 `pg_restore --jobs`에서만 적용한다.
- **구현 보정 (2026-06-06, T-145)**:
  - Odroid M1S / N150 단일 노드 예산을 고려해 신규 DB instance 방식은 폐기하고,
    동일 database schema-swap으로 확정한다. SQLAlchemy metadata가 `app` schema를 직접
    참조하므로 `DATABASE_URL` 교체가 아니라 schema rename이 cut-over다.
- **근거**:
  - SPEC V8 RTO 1h / RPO 24h 요구
  - 사용자 데이터 (PII / trip / 동의 이력) 보호가 최우선
  - 무중단 복구는 사용자 신뢰 / 운영 부담 모두 줄임
- **결과 (긍정)**:
  - 복구 시 다운타임 최소 (~분 단위)
  - 분기 훈련으로 절차 / 도구 검증
  - admin UI로 운영자가 직접 트리거 가능
- **결과 (부정)**:
  - 구현 복잡도 ↑ (단순 pg_restore 대비)
  - restore schema와 previous schema 보존 중 일시적으로 `app` schema 데이터의 추가
    디스크가 필요
  - cut-over 중 짧은 write drain / API-Web restart가 필요
  - restore는 point-in-time rollback이므로 snapshot 이후 audit row는 previous schema에
    forensic 보존되고 canonical chain에서는 사라짐
- **후속**:
  - `docs/runbooks/backup-restore.md` 신규 (본 PR) — 절차 + 트러블슈팅
  - `docs/architecture/backup-restore.md` 신규 — 핫스왑 아키텍처
  - Sprint 5: 1차 구현. Sprint 6: 핫스왑 finalize + UI + 훈련
- **참조**: SPEC V8 §운영, `docs/runbooks/odroid-docker.md`
