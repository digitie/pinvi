# changelog.d — CHANGELOG 조각

사용자 가시 변경이 있는 PR은 `CHANGELOG.md`를 직접 고치지 않고 이 디렉터리에 조각 파일 하나를 더한다.
이름 규칙은 `docs/journal.d/README.md`와 같고(보통 journal 조각과 같은 이름), 정본은 `docs/tasks-rule.md` §11이다.

- **내용**: 종전 `## 개발 중 — …` 절에 쓰던 사용자 대상 한국어 불릿 그대로. 첫 줄은 `- `,
  제목(`#`) 금지, 빈 줄 금지(불릿 여러 개는 줄마다 `- `로 잇는다). 상대 링크는 저장소 루트 `CHANGELOG.md` 기준.
- **접기**: `python3 ../kor-travel-common/tools/fragments.py --root . apply`가 journal과 함께, 머지 순서(최신이 위)로
  `CHANGELOG.md` 첫 `## 개발 중 — …` 절 맨 위에 얹는다. 그 절이 없으면(릴리스를 자른 직후) 거절하므로
  먼저 새 `## 개발 중 — …` 절을 만든다.
- 이 `README.md`는 조각이 아니다.
