## 2026-12-12 (claude) — journal·CHANGELOG 조각 + 머지 순서 접기 도입(T-JOURNAL-FRAGMENTS)

- 소유자 요청("map과 같이 문서 분리 진행"): PR마다 `journal.md`·`resume.md`·`CHANGELOG.md` 맨 위를 다퉈 열린 PR이 줄줄이
  충돌하던 문제를 `kor-travel-map`의 조각 방식(Map `1c801d2fe` + 후속 #1641)으로 옮겼다. 규칙 정본은 `tasks-rule.md` §11.
- `scripts/assemble_fragments.py`: `docs/journal.d/`·`changelog.d/` 조각을 `git log --first-parent` 머지 시각(최신이 위)으로
  정본에 접는다. PinVi 형식에 맞춰 journal 조각은 `## YYYY-MM-DD (agent) — 제목` 항목으로 `journal.md` 맨 위에, CHANGELOG
  조각은 `- ` 불릿으로 첫 `## 개발 중 — …` 절 맨 위에 얹는다(그 절이 없으면 아무것도 쓰지 않고 거절). Map의 220 KiB 상한은
  PinVi에 해당 규약이 없어(journal 이미 1.3 MB) 뺐다.
- `scripts/check_fragment_policy.py` + CI `doc-fragments`(모든 PR, `Aggregate CI gate`가 늘 기다림): `journal.md`에 `## ` 추가,
  `CHANGELOG.md` 최상위 불릿 순증가, `resume.md`에 `## ` 추가(PR별 '다음 한 작업' 블록), main에 있는 조각 수정, 접기 PR 밖
  조각 삭제를 거절한다. 접기 PR(세 정본 + 조각 삭제만)만 예외. resume 게이트는 Map에 없는 PinVi 추가분이다.
- PinVi에 pre-commit이 없어 Map `check_journal_update.py`는 옮기지 않았다. AGENTS.md·CLAUDE.md(ADR-016 동기)·SKILL.md·
  `agent-guide.md`·`agent-workflow.md`·README의 기록 체크리스트를 조각 기준으로 바꿨다.
- 검증: `scripts/tests/` 접기·게이트·조각 형식 시험 40건 통과, `assemble_fragments.py` 요약 실행이 이 조각 하나만 보고했다.
- 다음: 머지 뒤 열린 PR이 다음 main 동기화 때 정본 편집을 자기 조각으로 옮긴다(§11.5). 첫 접기 PR은 Claude가
  `docs: fold journal fragments (YYYY-MM-DD)`로 연다.
