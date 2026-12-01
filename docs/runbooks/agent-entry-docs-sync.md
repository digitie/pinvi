# AI 에이전트 도구 다중 지원 — `AGENTS.md` ↔ `CLAUDE.md` 동기 정책

> 이 문서는 종전 **ADR-016**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-016 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`AGENTS.md`의 "AI 에이전트 도구 지원" 절](../../AGENTS.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-05-26
- **결정자**: 사용자
- **컨텍스트**: 본 저장소는 Claude Code 외에 OpenAI Codex / Google Antigravity /
  Cursor / Copilot 등 여러 AI 코딩 도구로도 작업한다. Claude는 `CLAUDE.md`를
  1차 진입으로 보지만 Codex / Antigravity는 `AGENTS.md`를 1차로 본다. 한 쪽만
  갱신하면 도구별로 다른 결정·식별자가 반영되어 fact drift 발생.
- **결정**:
  - 본 저장소의 진입 가이드는 두 파일 (`AGENTS.md` + `CLAUDE.md`)이 **항상 같은
    결정·룰·식별자를 반영**한다.
  - 한 파일 갱신 시 다른 파일도 같은 PR 내에서 동기 갱신 — `docs/agent-guide.md`
    §7.1 PR 체크리스트에 항목 추가.
  - 도구별 1차 진입:
    - **Claude Code / Claude Agent SDK** — `CLAUDE.md` → `AGENTS.md` → `SKILL.md`
    - **OpenAI Codex (CLI)** — `AGENTS.md` → `SKILL.md`
    - **Google Antigravity (Gemini)** — `AGENTS.md` → `SKILL.md`
    - **Cursor / Copilot** — `AGENTS.md` + `SKILL.md`
  - `SKILL.md`는 도메인 어휘 / DO NOT 카탈로그로 공통 — 두 진입 파일이 모두
    참조.
  - `CLAUDE.md` 첫 줄에 "다른 AI 도구 호환성" 안내 박힘.
  - `AGENTS.md` 진입 절차 첫 섹션에 도구별 1차 진입 표 박힘.
  - 사용자 / 다른 도구가 `.codex/agents/<role>.md` 같은 별도 파일을 두면 본
    저장소의 `AGENTS.md`에 위임하는 1쪽 stub만 둔다 (v1에서 했던 것처럼 별도
    rule 전체를 옮기지 않는다).
- **근거**:
  - 도구 다양화는 막을 수 없음 — Pinvi 자체도 Antigravity로 만든
    `maplibre-vworld-js` (ADR-015)를 사용
  - fact drift는 운영 사고의 흔한 원인 (특히 식별자 / 환경변수 / 정책 충돌)
  - 두 파일 동기는 PR 리뷰 시점에 자연스럽게 강제 가능
- **결과 (긍정)**:
  - 도구 변경 시 새 가이드 작성 비용 없음 — 기존 파일이 모두 호환
  - PR 체크리스트로 동기 강제 — drift 가능성 낮음
- **결과 (부정)**:
  - PR마다 두 파일 함께 갱신해야 함 — 약간의 오버헤드
  - `CLAUDE.md` 1쪽 분량 유지하면서 `AGENTS.md` 본문과 일치해야 — 요약 갱신
    누락 시 drift
- **후속**:
  - `AGENTS.md` 머리에 "AI 에이전트 도구 지원 — `AGENTS.md` 단일 진실" 섹션 박음
  - `CLAUDE.md` 머리에 호환성 안내 박음
  - `SKILL.md` 진입 안내에 도구별 표 박음
  - `docs/agent-guide.md` 머리에 동기 룰 박음 + §7.1 체크리스트
  - 향후 도구 추가 시 본 ADR superseded 또는 항목 추가
