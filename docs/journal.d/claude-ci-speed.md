## 2026-12-17 (claude) — CI 임계 경로 단축: 통합 shard duration 분할·Web e2e 2-shard·공통 정책 PR path filter

- 실측(2026-12-14~17 성공 run 446회, job 실행 시간 중앙값 — 큐 대기 제외): Web 임계 경로는
  `frontend-static` 1.8분 → `e2e` 8.1분(mocked 234초 + VWorld canvas 150초 + restore 35초 순차)으로 약 10분.
  API는 개수 균등 분할 `integration-test` shard가 3.1 / 3.6 / **8.2** / 3.6분으로 shard 3이 임계 경로였다.
  `doc-fragments` 22분·공통 프론트엔드 정책 22분은 실행 12초·1.1분에 나머지가 **큐 대기**였다(계정 동시 실행
  한도 포화 — 같은 시각 계정 전체 queued run 약 135개). 그래서 job 수·러너 분도 같이 줄인다.
- `api.yml`: `integration-test`가 커밋된 실측 duration(`apps/api/tests/integration/.test_durations`, 1,372건,
  합계 952초)과 `--splitting-algorithm least_duration`으로 나뉜다. 측정 run(workflow_dispatch)에서 shard별 합은
  235 / 161 / 430 / 125초였다. 새 시험은 평균 duration으로 배정되므로 파일이 낡아도 빠지는 시험은 없다.
  갱신은 `gh workflow run api.yml --ref <branch> -f store_integration_durations=true` → artifact 4개 합집합.
- `web.yml`: `e2e`를 matrix `suite: [mocked, canvas]`로 나누고 `needs: frontend-static`을 뺐다(정적 검사 실패
  PR에서도 e2e는 끝까지 돈다 — 그 대신 정상 PR의 임계 경로가 줄어든다). `lint-typecheck-build`·`docker-image`는
  계속 `frontend-static` 뒤에 돈다. `aggregate-ci.yml`은 `e2e (mocked)`·`e2e (canvas)`를 기다린다.
- `common-frontend-policy.yml`: PR에서는 중앙 검사기가 읽는 입력(frontend manifest·lock·`.npmrc`·`.nvmrc`·
  `.node-version`·`apps/web/Dockerfile`·common-ref)이 바뀔 때만 돈다. main push는 그대로 항상 돈다.
  Aggregate gate가 기다리지 않는 권고 check다.
- concurrency: `api`·`web`·`mobile`·`etl`·`공통 프론트엔드 정책`은 PR에서만 같은 PR의 이전 run을 취소하고
  (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`), main push·schedule·dispatch는 `run_id`
  그룹으로 떼어 취소되지 않는다. 종전에는 `공통 프론트엔드 정책`에 concurrency가 없어 superseded PR run이 큐에
  남았고, 나머지 넷은 main push끼리도 서로 취소했다.
- 새 `apps/api/tests/unit/test_ci_shard_checks.py`: integration matrix group ↔ `--splits` ↔ gate check 이름,
  e2e suite ↔ gate check 이름 ↔ Playwright step 배정, duration 파일 경로·형식을 묶는다.
- 다음: 머지 뒤 run 시간 재측정. 남은 후보 — web `docker-image` 빌드 187초(GHA layer cache), `mobile-lint`·
  `mobile-doctor`(각 30초대, 대부분 설치)를 `mobile-typecheck`에 합쳐 job 2개 절감, `Aggregate CI gate`가
  대상 check를 폴링하는 동안 러너 1개를 점유하는 구조.
