# Curated trip plan은 자체 큐레이션과 kor_travel_map curated_features import를 모두 지원한다

> 이 문서는 종전 **ADR-036**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-036 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/architecture/notice-plans.md`](notice-plans.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-12
- **결정자**: 사용자
- **컨텍스트**: ADR-029는 추천 여행 템플릿의 이름을 `curated_trip_plans` 계열로
  정리했지만, curated POI와 kor_travel_map feature의 연결 정책은 모호하게 남았다. 특히
  Pinvi 내부에서 자유 메모/임시 장소 POI는 `feature_id` 없이 존재할 수 있어야
  하지만, kor-travel-map import처럼 이미 알고 있는 kor_travel_map `feature_id`가 함께 들어오는
  경우에는 POI를 feature-backed로 연결할 수 있다.
  또한 2026-06-12 기준 `kor-travel-map`에 `curated_features` 기능이 추가되어,
  Pinvi가 해당 REST API를 호출해 `curated_features`를 Pinvi
  `curated_trip_plans`로 1:1 복사하는 후속 흐름을 설계에 포함해야 한다. 단,
  `curated_features`의 상세 REST 계약과 구현은 아직 Pinvi에 붙지 않았다.
- **결정**:
  - Curated trip plan의 생성 소스는 둘 다 정식이다.
    1. **Pinvi-native 큐레이션**: Admin/운영자가 Pinvi 안에서 직접 기획/생성하는
       추천 plan.
    2. **kor_travel_map `curated_features` import**: Pinvi가 kor-travel-map REST API로
       curated feature 정보를 조회해 Pinvi `curated_trip_plans` /
       `curated_plan_pois`로 1:1 복사하는 추천 plan.
  - `app.trip_day_pois.feature_id`와 `app.curated_plan_pois.feature_id`는 nullable이다.
    POI는 feature 없이도 존재할 수 있다(ADR-031 유지).
  - Curated trip plan은 POI 묶음이며, 각 POI는 선택적으로 kor_travel_map feature에 연결된다.
    외래키는 두지 않고 `feature_id` 문자열만 저장한다(Pinvi ↔ kor_travel_map 책임 분리).
  - kor-travel-map import가 `feature_id`를 제공하는 경우 Pinvi는 같은 curated plan 안에서 해당
    feature-backed POI를 먼저 찾고, 없으면 새 `curated_plan_pois` row를 생성해 plan에
    연결한다. 이미 있으면 기존 POI를 재사용한다.
  - kor_travel_map `curated_features` import에서는 kor_travel_map curated feature 1건을 Pinvi
    curated trip plan 1건으로, 그 하위 항목/POI를 `curated_plan_pois`로 복사한다.
    kor_travel_map 항목이 `feature_id`를 제공하면 feature-backed POI로 저장하고, 제공하지 않거나
    Pinvi-native로 만든 자유 장소는 `feature_id = null`로 저장한다.
  - feature 없는 curated POI는 copy 시 feature 없는 사용자 `trip_day_pois`로 복사된다.
    임시 `curated:<id>` 같은 가짜 feature id를 만들지 않는다.
- **결과**: Pinvi가 자체적으로 만든 추천 plan과 kor_travel_map `curated_features`에서 가져온
  추천 plan이 같은 Pinvi 도메인 모델을 공유한다. 사람/Admin이 만든 자유 POI와
  kor-travel-map import가 만든 feature-backed POI가 같은 curated plan 안에 공존할 수 있고,
  kor_travel_map feature 표준화가 가능한 import 경로는 feature-backed 경로를 사용해 중복 POI 생성을
  줄인다.
- **후속**:
  - kor_travel_map `curated_features` import endpoint와 client를 유지하고, source version/etag
    provenance 컬럼을 갱신한다.
- **참조**: ADR-029, ADR-031, `docs/architecture/notice-plans.md`,
  `apps/api/app/services/notice_plan.py`.
