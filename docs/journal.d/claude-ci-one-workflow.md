## 2026-12-23 — PR 검사를 집계 workflow 하나로 모음

- `aggregate-ci.yml`이 `api`·`web`·`mobile`·`etl`·`prometheus-rules`·`common-adoption`·`doc-fragments`를 직접 부르고
  결과를 `needs`로 받는다. API를 되풀이해 조회하며 기다리는 단계를 없앴다. 필수 검사 이름 `Aggregate CI gate`는 그대로다.
- 경로 목록은 workflow마다 `on.push.paths` 하나로 줄였다. `scripts/ci_scope.py`가 그 목록으로 PR에서 돌릴지 정한다.
  `scripts/mobile-eas-pre-install.sh`만 바꾸면 집계 job이 mobile 결과를 기다리지 않던 차이도 없어졌다.
- workflow만 바꾼 PR도 API 시험을 돌린다. 그 시험이 workflow의 배선과 경로를 읽기 때문이다.
- 목록끼리 같은지 보던 시험은 비교할 목록이 없어져 지우고, 바꾼 파일에 따른 판정과 gate의 통과 조건을 보는 시험으로
  바꿨다. gate 밖에서 도는 PR 검사가 늘어나는 것도 막는다.
- 공용 `gate`를 더하고 필수 검사를 `gate`로 옮길 준비를 했다. 옮긴 뒤 열린 PR은 새로 push해야 `gate`가 생긴다. 옮기는
  순서와 되돌리는 순서는 `.github/workflows/README.md`에 있다.
- main이 아닌 branch에 쌓은 PR은 `gate`가 실패한다. base를 main으로 옮긴 뒤 닫았다 다시 열면 새로 검사한다.
- API와 화면 시험이 읽는데 경로 목록에 없던 파일을 더했다. 부르는 곳이 없던 `test_container_base_images.py`를 API 검사에 넣었다.
- 집계는 draft에서도 끝까지 판정하고 `ready_for_review`에는 다시 돌지 않는다.
- `common-frontend-policy`는 지금처럼 gate 밖의 권고 검사로 뒀다. 다음에 정책 검사를 job 하나로 묶을 때 넣는다.
