# Notice plan (추천 여행) 도메인 v1에서 v2로 이전 + "notice" 명명 분리

> 이 문서는 종전 **ADR-013**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-013 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/architecture/notice-plans.md`](notice-plans.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1 (`v1` 브랜치 마지막)에 9개월 운영한 추천 여행 plan 도메인이
  존재:
  - `notice_plans` (Admin이 작성한 추천 여행)
  - `notice_pois` (해당 plan의 POI)
  - `plan_poi_attachments` (단일 테이블 4 대상 — trip / trip_poi / notice_plan /
    notice_poi 첨부)
  - `POST /notice-plans/{id}/copy` (사용자 trip으로 복사)
  - `docs/architecture/plan-poi-attachments.md`
  - **2026-06-06 보정**: 아래 v1 명칭(`notice_plans`, `notice_pois`,
    `plan_poi_attachments`)은 ADR-029가 DB/ORM 정본을 `curated_trip_plans`,
    `curated_plan_pois`, `curated_plan_attachments`로 개명하면서 supersede했다.
    `/notice-plans` API 경로와 `notice_plan_id` 응답 필드는 Sprint 4 호환 alias로
    유지한다.
    사용자가 "v1에서 notice poi 관련 문서/코드 확인해서 보강할 것" 요청. 또한
    같은 단어 "notice"가 두 개의 별개 개념에 쓰여 혼동:
  1. **notice feature** — 지도 위 공지/자연현상 (SPEC V8 D-10, kind=notice,
     `kor-travel-map` 소유)
  2. **notice plan** — Admin이 작성한 추천 여행 plan (Pinvi `app` schema)
- **결정**:
  - v1의 추천 여행 plan 도메인을 v2로 가져온다. 초기 도입 이름은
    `app.notice_plans` + `app.notice_pois` + `app.plan_poi_attachments`였으나,
    ADR-029 이후 DB/ORM 정본은 `app.curated_trip_plans` +
    `app.curated_plan_pois` + `app.curated_plan_attachments`다.
  - **v1 코드를 cherry-pick하지 않고 본 저장소의 schema 정합성 + SPEC V8 E-6
    (COLLATE "C") + import-linter 계약에 맞춰 재작성**한다.
  - 명명 정정: "notice plan" (Pinvi 도메인) vs "notice feature" (라이브러리
    도메인) — 모든 신규 문서에서 두 개념을 명시적으로 구분.
  - v1 컬럼 `position INT` (trip_pois)는 v2의 `sort_order TEXT COLLATE "C"`로
    교체 (SPEC V8 E-6 Critical).
  - v1의 `map_feature_id UUID` 컬럼은 v2에서 제거 후보 (라이브러리 `feature_id
TEXT`만 reference).
  - 단일 테이블 4 대상 모델은 v1과 동일하게 유지 (`num_nonnulls(...) = 1`
    CHECK).
  - RustFS 설정은 v1 환경변수 패턴 그대로 유지.
- **근거**:
  - v1에서 사용자 가시 동작이 안정적 — 운영 검증된 도메인
  - 코드 재작성이 cherry-pick보다 schema 정합성 안전
  - 명명 분리로 향후 혼동 비용 절감 (notice feature와 직관적으로 구분)
- **결과 (긍정)**: v1 자산의 가치 보존 + v2 schema 정합
- **결과 (부정)**: v1 → v2 재작성 비용 (Sprint 2에서 박음)
- **후속**:
  - `docs/architecture/notice-plans.md` 신규 (본 PR)
  - `docs/data-model.md` § (Trip / POI 다음에) curated trip plan 도메인 추가
  - Sprint 2 Alembic `20260602_0005_notice_plans_and_attachments.py` +
    T-137 rename migration `20260607_0011_curated_trip_plans.py`
  - Sprint 4에 사용자 listing + copy 다이얼로그 UI
  - Sprint 6에 Admin notice plan 작성기 UI
