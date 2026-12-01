# Trip 실시간 협업의 단일 프로세스 in-memory broker — 설계 문서

> 이 문서는 **ADR-035**의 세부 설계다. 결정과 상태는 [ADR-035](../decisions.md#adr-035-trip-실시간-협업은-단일-프로세스-in-memory-websocket-broker로-시작한다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-035과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-035 결정 N`·`ADR-035 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: Trip 실시간 협업은 단일 프로세스 in-memory WebSocket broker로 시작한다

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-128)
- **컨텍스트**: Sprint 5 DoD는 `WS /ws/trips/{trip_id}` 기반 POI CRUD/reorder
  broadcast와 presence를 요구한다. 현재 운영 모델은 N150 단일 노드 가족
  베타이며, WebSocket 수평 확장보다 빠른 vertical slice와 명확한 HTTP optimistic lock
  계약이 우선이다.
- **결정**:
  - `apps/api/app/services/realtime_broker.py`에 process-local in-memory broker를 둔다.
    broker는 `trip_id -> connection set`을 관리한다.
  - `WS /ws/trips/{trip_id}`는 access JWT cookie 또는 query token으로 인증하고,
    `app.trips.owner_user_id` / `app.trip_companions.user_id` DB 조회로 권한을 확인한다.
  - Trip/POI HTTP mutation은 DB commit 후 `trip.updated`, `poi.created`,
    `poi.updated`, `poi.deleted`, `poi.reordered`, `poi.moved`(2026-11-27 `POST /pois/{id}/move`)를
    같은 trip 채널에 publish한다.
  - presence는 `presence.heartbeat` 기반으로 `viewing_day`와 online 상태를 broadcast한다.
  - Sprint 5 운영에서는 WebSocket worker 1개 또는 sticky session을 전제로 한다.
  - 다중 worker fan-out, durable replay, restart 이후 presence 보존이 필요해지면 Redis
    Streams 또는 PostgreSQL LISTEN/NOTIFY 기반 broker ADR을 새로 쓴다.
- **결과**:
  - kor-travel-map HTTP feature read와 무관하게 Pinvi 자체 실시간 협업 slice를 검증할 수
    있다.
  - worker 간 broadcast는 아직 보장하지 않는다.
  - offline client replay와 event persistence는 제공하지 않는다.
- **후속**:
  - `apps/web/lib/websocket.ts`와 presence store / conflict dialog 연결.
  - `apps/api/app/services/optimistic_lock.py` 분리 여부는 Trip/POI version 정책이
    복잡해지는 시점에 재검토한다.
- **참조**: `docs/architecture/websocket-broker.md`, `docs/api/websocket.md`,
  `apps/api/app/api/v1/ws.py`, `apps/api/app/services/realtime_broker.py`.
