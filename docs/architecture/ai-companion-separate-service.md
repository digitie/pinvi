# AI companion의 별도 서비스 분리 — 설계 문서

> 이 문서는 **ADR-020**의 세부 설계다. 결정과 상태는 [ADR-020](../decisions.md#adr-020-t-107-gemini-ai-companion-별도-서비스-분리)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-020과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-020 결정 N`·`ADR-020 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: T-107 (Gemini AI Companion) 별도 서비스 분리

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **amendment (2026-06-29)**: `kor-travel-concierge` API가 이미 존재하므로 T-113
  `kor-travel-concierge` 별 repo 신설 task는 backlog에서 제거한다. 향후 Pinvi의 AI companion
  연동이 필요하면 신규 repo/scaffold를 만들지 않고 기존 `kor-travel-concierge` API를 활용하는
  consumer/client 통합 task로 정의한다.
- **컨텍스트**: 원래 backlog T-107은 본 저장소에 Gemini 통합 (Sprint 4 후보).
  하지만 AI provider (Gemini / Claude / GPT)는 빠르게 진화하고 모델 변경 /
  rate limit / 비용 / 책임 분리 측면에서 본 서비스와 lifecycle이 다르다. 또
  본 저장소가 한국 전용 (ADR-018)인 반면 AI API는 글로벌 (US/EU 호스팅).
- **결정**:
  - T-107을 본 저장소에서 **제거**. 별 repo `kor-travel-concierge` (또는
    사용자 지정 명)로 분리.
  - **통신 패턴**: 로컬 docker-to-docker 호출 — `kor-travel-concierge`이
    별도 컨테이너로 동일 호스트(Odroid / N150)에서 실행, Pinvi API는
    `http://ai-companion:8000/...`으로 호출.
  - **인터페이스**: HTTP API + MCP 토큰 (ADR-019 재사용 가능) 두 가지 지원.
  - **AI provider**: Gemini / Claude / Codex 중 사용자 선택. 별 repo의
    내부 결정.
  - **본 저장소의 통합**: `docs/integrations/ai-companion.md` 신규 — 호출
    컨트랙트 + 헬스체크 + 재시도 / 회로 차단.
  - `apps/api/app/services/ai_companion_client.py` (Sprint 6) — httpx +
    tenacity wrapper.
- **근거**:
  - AI provider lifecycle / 비용 / 법적 책임을 본 서비스와 분리
  - 한국 전용 정책 (ADR-018)과 글로벌 AI API의 호스팅 위치 충돌 회피
  - 사용자가 provider 교체 시 본 저장소 영향 최소화
  - MCP 외부 인터페이스 (ADR-019) 재사용 가능
- **결과 (긍정)**:
  - 책임 경계 명확
  - AI 모델 / provider 변경이 본 서비스 배포에 영향 없음
  - 본 저장소 PR 수 / 복잡도 감소
- **결과 (부정)**:
  - 별도 서비스 운영 부담
  - docker-to-docker 호출 leg 추가 (latency / failure mode)
  - 두 repo CI/CD 동기 필요
- **후속**:
  - 기존 `kor-travel-concierge` API 계약 확인 — Pinvi consumer/client 연동 task 착수 시점
  - `docs/integrations/ai-companion.md` 신규 (Sprint 6 진입 시)
  - `docs/tasks.md`에서 T-107 제거. 후속 T-113 별 repo 신설 task도 2026-06-29 제거.
- **참조**: ADR-019 (MCP), ADR-018 (한국 전용)
