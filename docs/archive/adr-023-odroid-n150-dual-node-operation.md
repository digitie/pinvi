# 운영 하드웨어 Odroid M1S + N150 병행 — 설계 문서

> 이 문서는 대체된 **ADR-023**의 세부 기록이다. 결정의 요지와 대체 관계는 [ADR-023](../decisions.md#adr-023-운영-하드웨어-확장--odroid-m1s--n150-16gb-병행)에 있고, 이 문서는 기록용이며 더 고치지 않는다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-023 결정 N`·`ADR-023 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 운영 하드웨어 확장 — Odroid M1S + N150 16GB 병행

- **상태**: superseded by ADR-067 (Postgres streaming replication / hot-standby 가정은 ADR-039가 supersede)
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: 원래 운영 환경은 Odroid M1S (ARM64, Ubuntu 24.04, ADR
  들에서 single node 가정). 사용자가 신규 박스 N150 16GB / NVMe 1TB /
  Ubuntu 26.04 도입 검토. Odroid를 폐기하지 않고 **병행 운영**으로 결정.
- **결정**:
  - **두 노드 병행**:
    - **Odroid M1S** (ARM64) — 기존 위치. dev/staging 또는 백업 운영.
    - **N150 16GB + NVMe 1TB** (x86_64) — primary 운영. Ubuntu 26.04 LTS.
  - **이미지**: `apps/api/Dockerfile`을 multi-platform build로 — `linux/amd64`
    - `linux/arm64`. GitHub Actions에서 `docker buildx`로 두 플랫폼 빌드 후
      GHCR push.
  - **데이터 운영**:
    - Postgres streaming replication은 사용하지 않는다(ADR-039).
    - 장애 대응은 backup/restore 후 수동 DNS / nginx upstream switch로 제한한다.
    - RustFS 동기화는 별도 backup/mirror 절차로 다루고, 본 ADR은 live mirror를 강제하지 않는다.
  - **선택 기준 (사용자 작업 환경에서)**:
    - 평상시 트래픽 / 일 호출 한도 / Dagster ETL 부하 → N150이 처리
    - Odroid는 ARM64 검증, 백업 복구 훈련, 필요 시 수동 대체 운영
  - **운영 비용 / 전력**: Odroid는 저전력 (5W) → 야간 / 비상시 단독 운영도
    가능. N150은 일반 전력.
  - **N150 환경 사전 검토 항목** (사용자가 도입 전 확인할 것):
    - Ubuntu 26.04 (예정 또는 BETA — 시점 따라 24.04 LTS fallback)
    - PostgreSQL 16 + PostGIS 3.5 호환
    - Docker / Compose 24+ 호환
    - NVMe 1TB 가용 IOPS (random 4k 80K+ 권장 — Dagster + Postgres bg)
    - 16GB RAM 사용량 ceiling (api 2GB + web 1GB + postgres 4GB + dagster
      2GB + rustfs 1GB + grafana/loki 1.5GB + 여유 4.5GB)
- **근거**:
  - 운영 안정성 / 장애 복구 시간 ↓
  - Odroid 자산 활용 + N150 신규 자원의 보강 효과
  - 멀티 플랫폼 빌드 = 향후 다른 ARM SBC / x86 NUC 등에도 호환
- **결과 (긍정)**:
  - 단일 플랫폼에 묶이지 않고 x86_64/ARM64 양쪽 배포 경로를 확보
  - 신규 기능 (Dagster ETL / Grafana / MCP 서버) 부하 흡수
- **결과 (부정)**:
  - 운영 / 모니터링 복잡도 ↑
  - DB live sync가 없으므로 장애 시 RPO는 최신 backup/snapshot에 의존
  - 두 노드의 OS / 패키지 / 시간 동기화 부담
  - 멀티 플랫폼 이미지 빌드 CI 시간 ↑
- **후속**:
  - `infra/n150/README.md` 신규 (Sprint 6) — 배포 절차
  - `docs/runbooks/odroid-docker.md` 갱신 — N150 병행 시 변경점
  - `apps/api/Dockerfile` multi-platform (Sprint 4 CI 활성화 시 함께)
  - 사용자 N150 도입 시점 / 사양 확정 후 본 ADR amendment
- **참조**: ADR-022 (백업), `docs/runbooks/odroid-docker.md`
