## 2026-12-23 — PR 검사를 집계 workflow 하나로 모으기 시작

- `aggregate-ci.yml`이 `web.yml`과 `mobile.yml`을 직접 부른다. `Aggregate CI gate`는 두 결과를 `needs`로 받으므로
  API를 되풀이해 조회하며 기다리지 않는다. 필수 검사 이름은 그대로다.
- 두 workflow의 경로 목록은 `on.push.paths` 하나로 줄였다. `scripts/ci_scope.py`가 그 목록으로 PR에서 돌릴지 정한다.
  `scripts/mobile-eas-pre-install.sh`만 바꾸면 집계 job이 mobile 결과를 기다리지 않던 차이도 없어졌다.
- 집계는 draft에서도 끝까지 판정하고 `ready_for_review`에는 다시 돌지 않는다.
- 다음: #956이 병합되면 그 PR이 고치는 api·etl·common-adoption·common-frontend-policy·doc-fragments·prometheus-rules도
  같은 방법으로 합치고 조회하며 기다리는 단계를 없앤다.
