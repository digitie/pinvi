# POI delete 정책(soft) + `trip_day_pois.feature_id` nullable

> 이 문서는 종전 **ADR-031**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-031 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/api/pois.md`](../api/pois.md)·[`docs/data-model.md`](../data-model.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 권고 기본값 채택 (DEC-08/DEC-09)
- **컨텍스트**: POI delete가 pois.md "미정" vs admin.md "hard"로 충돌(감사 A-15);
  `trip_day_pois.feature_id` NOT NULL이라 kor_travel_map에 없는 자유 메모 장소를 일정에 못
  넣음(감사 D-18).
- **결정**:
  - POI delete는 **soft delete**(`deleted_at`)로 통일한다. 복구·공유 링크 안정성 우선.
  - `app.trip_day_pois.feature_id`를 **nullable**로 하고, feature 없이 사용자 좌표·
    이름만으로 POI를 추가하는 경로를 허용한다.
- **후속**: `docs/api/pois.md`/`admin.md` 정렬(T-126 인접), 스키마 변경(T-138 인접).
- **참조**: 감사 A-15/D-18, `docs/decisions-needed-2026-06-06.md` DEC-08/09.
