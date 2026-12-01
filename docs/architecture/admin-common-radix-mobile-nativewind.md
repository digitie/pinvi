# 관리자 공통 Radix UI와 모바일 스타일 통일 — 설계 문서

> 이 문서는 **ADR-079**의 세부 설계다. 결정과 상태는 [ADR-079](../decisions.md#adr-079-관리자-공통-radix-ui와-모바일-nativewind5-rctailwind4-통일)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-079과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-079 결정 N`·`ADR-079 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 관리자 공통 Radix UI와 모바일 NativeWind5 RC·Tailwind4 통일

- 상태: accepted (2026-11-11 사용자 명시 승인)

관리자 표와 overlay는 common VirtualTable/shadcn Radix를 사용하고 공급 산출물·exact 버전·lock 해시를 CI에서 검사한다. 모바일의 NativeWind4/Tailwind3 구성은 NativeWind5.0.0-rc.1/engine3.1.0-rc.1 및 웹/common과 같은 Tailwind/PostCSS4.3.5로 대체한다. 기존 웹 preset은 토큰 정본으로 유지하고 모바일용 Tailwind4 CSS를 생성한다. RC의 실기기 검증 한계는 별도 기록한다. 인증·세션 정책은 바꾸지 않는다. [공통 UI 기록](../reports/common-unification-20261111.md), [모바일 이관](../reports/mobile-nativewind5-20261111.md).
