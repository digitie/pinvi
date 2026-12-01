# 외부 API 규약 정본 — 설계 문서

> 이 문서는 **ADR-030**의 세부 설계다. 결정과 상태는 [ADR-030](../decisions.md#adr-030-외부-api-규약-정본)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-030과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-030 결정 N`·`ADR-030 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 외부 API 규약 정본

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-07)
- **컨텍스트**: envelope 4종·pagination 4종·좌표 4종·datetime 2종·버전 prefix 미확정이
  도메인마다 혼재(감사 A-03/04/07/08/10).
- **결정** (이후 모든 외부 API의 정본; `docs/api/common.md`가 단일 출처):
  - list 응답 = `{"data": [...], "meta": {...}}`(data는 배열). 단건 = `{"data": {...}}`.
  - 사용자 대면 list 페이지네이션 = **cursor**. Admin/S3 continuation은 예외로 명문.
  - 좌표 = `{"longitude": .., "latitude": ..}`(lng-first, 6자리). WS 포함 전 구간 동일.
  - datetime = ISO 8601 `+09:00`(KST). admin 포함 통일.
  - id 필드 = `<entity>_id`. 현재 사용자 객체는 `data.user`로 통일.
  - **URL 버전 prefix = `/v1` 노출**(라우터가 이미 `api/v1`).
  - 생성 성공 status = 영속 리소스 생성 시 `201`, 그 외 `200`.
  - 에러는 `common.md` 표준 taxonomy만 사용. 누락 코드(`DB_UNAVAILABLE`,
    `TRIPS_OWNED` 등)는 표에 등록하거나 표준 코드로 대체.
- **후속**: `common.md`/`api-contract.md` 정본화(본 PR 1차) + per-domain 일괄 정렬
  (T-123/T-124/T-126 등).
- **참조**: 감사 A-03/04/07/08/09/10/16/22, `docs/decisions-needed-2026-06-06.md` DEC-07.
