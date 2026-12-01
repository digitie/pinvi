# Common Dagster 정책과 운영 UI 채택 — 설계 문서

> 이 문서는 **ADR-072**의 세부 설계다. 결정과 상태는 [ADR-072](../decisions.md#adr-072-common-dagster-정책과-운영-ui를-pinvi에-채택한다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-072과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-072 결정 N`·`ADR-072 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: Common Dagster 정책과 운영 UI를 PinVi에 채택한다

- 상태: accepted
- 날짜: 2026-10-05
- 결정자: 사용자(“pinvi 도 반영. 완료 후 pr 머지”) + Codex
- Common exact SHA와 frozen UI artifact를 사용한다. 복구 allowlist는 읽기 전용 job에 한정한다.
- KASI는 bounded streaming/배치 commit을 사용한다. 일부 완료분 보존과 upsert 조건을 명시한다.
- API/JWT/RBAC 및 Map HTTP 소유권을 유지하고 DTO 변경은 OpenAPI·TS/Zod와 함께 한다.
- consumer YAML이 공유 daemon 설정을 자동 적용한다는 가정을 하지 않는다.
- 상세: `docs/runbooks/common-dagster.md`, 계획: `docs/execplan/t-370-common-dagster.md`.
