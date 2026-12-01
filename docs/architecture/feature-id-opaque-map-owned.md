# feature_id는 kor-travel-map이 정하는 불투명 식별자 — 설계 문서

> 이 문서는 **ADR-028**의 세부 설계다. 결정과 상태는 [ADR-028](../decisions.md#adr-028-정규-feature_id-포맷은-kor-travel-map-make_feature_id-출력)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-028과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-028 결정 N`·`ADR-028 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 정규 `feature_id` 포맷은 kor-travel-map `make_feature_id` 출력

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-02)
- **컨텍스트**: `feature_id`가 3곳에서 다름 — Pinvi 문서 `f_{bjd}_{kind[0]}_{sha1[:16]}`,
  kor_travel_map 실제 `core.make_feature_id`(예 `{kind}:{hash}`), Pinvi **코드는 UUID**(버그).
- **결정**: feature 소유자는 kor-travel-map이므로 **`make_feature_id`의 출력이 정본**이다.
  Pinvi는 이를 **불투명 문자열**로 그대로 저장·전달한다. kor-travel-map이 확정 포맷을
  명문화한다(`docs/kor-travel-map-requirements.md` K-13). Pinvi 코드의 UUID 가정은
  제거한다(T-125).
- **참조**: ADR-027, `docs/api/features.md`, `apps/api/app/services/trip_view_builder.py`.
