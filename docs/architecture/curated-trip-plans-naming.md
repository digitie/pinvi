# `notice_plans` 명칭 충돌 해소 — 큐레이션은 `curated_trip_plans`

> 이 문서는 종전 **ADR-029**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-029 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/architecture/notice-plans.md`](notice-plans.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-03)
- **컨텍스트**: `app.notice_plans`가 "큐레이션 여행 템플릿"과 "시스템 공지" 두 뜻으로
  동명 충돌(감사 D-01/D-04).
- **결정**: 사용자 대면 "추천/큐레이션 여행"은 **`app.curated_trip_plans`**(하위
  `curated_plan_pois`, `curated_plan_attachments`)로 개명한다. `app.notice_plans`는
  운영 공지 전용으로 한정한다. 스키마 정본화는 T-137.
- **후속**: T-137에서 ORM/Alembic과 `docs/architecture/notice-plans.md`,
  `docs/api/notice-plans.md`, `docs/data-model.md`, `docs/postgres-schema.md`를 정렬했다.
- **참조**: 감사 D-01/D-04.
