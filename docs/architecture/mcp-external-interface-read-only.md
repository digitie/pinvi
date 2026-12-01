# Pinvi MCP 외부 인터페이스(read-only) — 설계 문서

> 이 문서는 **ADR-019**의 세부 설계다. 결정과 상태는 [ADR-019](../decisions.md#adr-019-pinvi-mcp-외부-인터페이스-서빙-read-only)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-019과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-019 결정 N`·`ADR-019 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: Pinvi MCP 외부 인터페이스 서빙 (read-only)

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: AI agent (Claude Code / Codex / Antigravity / 사용자 본인의
  Claude Desktop 등)가 Pinvi 데이터를 직접 query할 수 있으면 trip planning
  loop가 짧아진다 — "내 부산 여행에 추가할 카페 추천" / "다음 주 일정 보여줘"
  등을 사용자가 AI 도구에 직접 물어볼 수 있다. MCP (Model Context Protocol,
  Anthropic 표준)는 이런 외부 노출의 사실상 표준 포맷.
- **결정**:
  - Pinvi가 **MCP 서버를 노출**한다 (Sprint 6, v1.0에 포함).
  - **트랜스포트**: stdio + SSE 둘 다 지원. stdio는 Claude Desktop 로컬, SSE
    는 Claude Code remote MCP / web client. (`apps/api/app/mcp/server.py`)
  - **인증**: 전용 MCP 토큰 (JWT scope=`mcp:read`). 일반 `pinvi_access`
    cookie 토큰과 분리 — MCP 토큰은 long-lived (30일 default, 무한대 옵션) +
    사용자가 `/users/me/mcp-tokens`에서 발급 / 회수.
  - **tools (1차)** — 모두 **read-only**:
    - `list_trips` — 본인 trip 목록
    - `get_trip(trip_id)` — trip + POI + day 트리
    - `list_pois(trip_id, day_index?)` — POI 필터
    - `search_features(q, kind?, bounds?)` — feature 검색 (라이브러리 read 위임)
    - `get_user_profile` — 본인 프로필 (마스킹 적용)
  - **mutating tool은 v1.1 이후 검토** — MCP 인증 보안 검증 + 사용자 UX 패턴
    파악 후. (예: `add_poi_to_trip` / `optimize_day`)
  - **rate limit**: 사용자당 60 calls/min — admin_audit_log + api_call_log에
    기록.
  - **scope 확장 정책**: ADR-019 amendment 또는 후속 ADR.
- **근거**:
  - Anthropic MCP 표준 — Claude / Codex 양쪽 지원. (Antigravity / Cursor /
    opencode도 차츰 지원)
  - 본 저장소가 codegraph로 이미 MCP를 사용 중 (ADR-017) → 운영 친숙
  - read-only 1차로 시작 → 보안 / UX 검증 후 확장
- **결과 (긍정)**:
  - 사용자가 AI 도구로 trip planning 자연어 query 가능
  - 외부 챗봇 / 자동화 통합 길 열림
  - MCP token은 일반 cookie 토큰과 분리 → blast radius 제한
- **결과 (부정)**:
  - MCP 표준 자체가 빠르게 진화 — breaking change 추적 비용
  - 토큰 leak 시 사용자 trip 전체 노출 — 사용자 교육 필요
  - 신규 도메인 / port 노출 → 보안 surface 증가
- **후속**:
  - `docs/architecture/mcp-server.md` — 트랜스포트 / 인증 / tool 상세 (본 PR)
  - `docs/runbooks/mcp-server.md` — 토큰 발급 / 회수 / 모니터링 (본 PR)
  - Sprint 6 DoD에 포함. 본격 구현은 별 PR.
  - mutating tool은 v1.1 ADR-019-amend로 결정.
- **참조**: ADR-017 (codegraph MCP), `docs/runbooks/codegraph-worktrees.md`
