# PR-only workflow + main branch protection

> 이 문서는 종전 **ADR-007**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-007 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/agent-guide.md` §8](../agent-guide.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자
- **컨텍스트**: v1은 일부 직접 push와 일부 PR이 섞여 있었다. 운영자/에이전트가
  실수로 main에 push하는 경우가 발생.
- **결정**: 모든 변경은 feature branch + PR. main 직접 push 금지. GitHub branch
  protection으로 서버에서도 거부.
- **근거**:
  - 단일 작성자라도 PR 페이지에서 한 번 더 변경 확인.
  - 자동 status check(lint, test, import-linter, openapi drift)를 강제할 수 있다.
  - `kor-travel-map`과 동일 패턴(ADR-021).
- **결과 (긍정)**: 회귀 방지 + 자동 게이트 + 일관된 워크플로.
- **결과 (부정)**: 작은 docs 변경도 PR을 거쳐야 한다 — 약간의 오버헤드.
- **후속**:
  - 운영자가 GitHub branch protection 설정 (Require PR, Require approvals,
    Require status checks).
  - `docs/agent-guide.md` §8에 PR 워크플로 박힘.
