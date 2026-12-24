# Trip day 경로 최적화는 순수 Python nearest-neighbor + 2-opt(haversine)로 한다 — OR-Tools/실도로 거리 보류

> 이 문서는 종전 **ADR-053**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-053 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 결정을 바꾸려면 이 문서를 고친다.

- **상태**: accepted
- **날짜**: 2026-06-29
- **결정자**: 사용자 + Claude

### 컨텍스트

Sprint 6 일정 최적화(T-261~263, SPEC H-8/I-8)는 trip day의 POI 순서를 최단 동선으로 재정렬한다.
초안(SPRINT-6 산출물)은 Google OR-Tools(TSP/VRP)를 후보로 적었으나 OR-Tools는 무거운 native
의존성이라 운영 이미지/Odroid M1S(ARM) 빌드 부담이 크다. trip day의 POI 수는 대개 적다(≈≤20).

### 결정

- 최적화 엔진은 **순수 Python**: nearest-neighbor seed → **2-opt** open-path local search
  (`services/trip.py` `_optimize_day_order`/`_two_opt_improve`). 신규 의존성을 추가하지 않는다.
- 거리 기준은 **haversine 직선거리**를 유지한다. 카카오 모빌리티 실도로 거리는 도입하지 않는다
  (쿼터/비용/캐시 인프라 부담).
- `start_poi_id` 지정 시 index 0을 고정한다. 좌표 없는 POI는 기존 순서로 뒤에 둔다.
- POI 수가 `_TWO_OPT_MAX_POIS`(기본 60)를 넘으면 2-opt를 생략하고 NN seed만 적용한다
  (full-recompute 기반 2-opt 비용 상한).
- API `strategy`는 `two_opt`(기본)·`nearest_neighbor`(seed만)를 받고, 응답은
  `previous_distance_meters`를 함께 반환해 UI가 단축률을 표시한다.

- 2026-12-24: 2-opt를 근접 순서와 지금 순서 양쪽에서 시작해 짧은 쪽을 고른다. 근접 순서에서만 시작하면
  지역 최적에 멈춰 지금보다 긴 순서가 나왔다. 거리가 줄지 않으면 순서를 바꾸지 않는다. 좌표가 없는
  `start_poi_id`도 맨 앞을 지킨다. 저장할 때 미리 본 순서와 다르면 409로 막는다(`docs/api/trips.md` §10).

### 근거

- trip day 규모에서 NN + 2-opt는 사실상 최적에 근접하며 native 의존성 0으로 N150에서
  동일 동작한다. haversine는 도보/관광 동선 재정렬에 충분하고 외부 호출이 없어 비용/장애 표면이 없다.

### 결과

- `optimize_trip_day(strategy=)`는 `(ordered, moves, total_distance, previous_distance, warnings)`를
  반환한다. 계약 변경은 pydantic/zod/api-client에 반영됐다(PR #315, T-261~263).

### 후속

- 대규모(>60 POI)·실도로 거리·OR-Tools가 실제로 필요해지면 본 ADR을 supersede하는 별도 ADR로
  엔진을 교체한다(`strategy` 확장 또는 distance provider 추가).
