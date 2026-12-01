# Pinvi category mapping은 taxonomy가 아니라 Admin presentation override만 저장

> 이 문서는 종전 **ADR-052**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-052 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/api/admin.md` §11](../api/admin.md)·[`docs/data-model.md` §8.8](../data-model.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-29
- **결정자**: 사용자 + Codex

### 컨텍스트

`kor-travel-map`이 category taxonomy와 upstream `maki_icon` 정본을 소유한다는 결정은
ADR-026/027과 marker 팔레트 정책에 이미 박혀 있다. 다만 Pinvi Admin에서는 운영자가 특정 category
code의 표시명, 마커 색, 마커 아이콘을 Pinvi UX에 맞게 보정해야 하는 요구가 생겼다. 이 값을
`kor-travel-map` taxonomy에 다시 쓰면 책임 경계가 흐려지고, 반대로 Pinvi에 category tree를 복제하면
동기화 drift가 생긴다.

### 결정

- Pinvi는 `app.category_mappings`에 **presentation override만** 저장한다.
- `category_key`는 `kor-travel-map` `/v1/categories`의 category code이며 Pinvi FK를 두지 않는다.
  존재 확인은 Admin mutation 시 최신 upstream catalog 조회로 수행한다.
- 저장 가능한 override는 `display_name_ko`, `marker_color`(`P-01`~`P-16`), `marker_icon`(maki id)
  세 필드로 제한한다. category tree, active 여부, sort order, feature count는 계속 upstream 응답을
  따른다.
- `GET /admin/category-mappings`는 upstream item과 Pinvi override를 merge해 `upstream_*`,
  `effective_*`, `has_override`를 함께 반환한다. 응답 `mode`는 `pinvi_override`다.
- `PATCH /admin/category-mappings/{category_key}`와 `DELETE /admin/category-mappings/{category_key}`는
  `admin` 전용이며 `access_reason`과 `admin_audit_log` 기록을 필수로 한다. `operator`는 조회만
  가능하다.
- rollback은 override row 삭제다. upstream taxonomy에는 어떤 mutation도 보내지 않는다.

### 근거

- category code 정본과 Pinvi UX 표시 보정을 분리하면 `kor-travel-map` 계약을 침범하지 않으면서도
  운영자가 즉시 마커 표현을 보정할 수 있다.
- override row를 삭제하는 rollback은 감사와 복구 절차가 단순하고, upstream drift가 있을 때도
  최신 catalog를 기준으로 다시 계산할 수 있다.

### 결과

- `app.category_mappings`는 Pinvi `app` schema 소유 table이지만, category taxonomy table이 아니다.
- Admin category mapping UI는 read-only preview가 아니라 audited override editor를 포함한다.
- JSON export는 upstream/effective/override 값을 함께 내보내 운영자가 적용 상태를 검토할 수 있다.

### 후속

- bulk JSON import가 필요하면 같은 contract 위에 별도 PR로 추가한다. bulk import도 단건 mutation과
  동일하게 `access_reason`, validation, audit 기록을 요구한다.
