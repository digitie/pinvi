## 2026-12-12 (claude) — n150 Playwright 러너 node_modules 재사용(설치 키)·IO 게이트(T-E2E-NPM-CACHE)

- 원인: `scripts/n150-playwright-runner.sh`가 매 실행 fresh `npm ci`(+ Node tarball 압축 해제·npm 전역 설치)를 했다.
  n150 실측(`CORE-008` desktop 1건, 같은 volume): 실행 197초 동안 PSI io full 평균 69.3%·avg10 정점 86.2%,
  avg10 > 20%인 시간 154초, sda 쓰기 2,515MB·읽기 1,347MB. IO 게이트 상한은 20%.
- 변경: 호스트가 설치 키(package-lock.json + 추적되는 모든 package.json·.npmrc·vendor .tgz + Node/npm 버전 +
  이미지 + arch의 sha256)를 넘기고, 컨테이너는 volume stamp(`node_modules/.pinvi-install-key`)가 같고
  `scripts/verify-node-modules-lock.mjs`(누락·버전·extraneous·workspace link)가 통과하면 `npm ci`를 건너뛴다.
  설치가 필요하면 `nice -n 19 ionice -c 3 -t npm ci --prefer-offline` 후 같은 검사를 통과해야 stamp를 쓴다.
  exact Node+npm은 npm cache volume에 한 번만 만든다. 같은 volume 러너끼리 테스트 종료까지 배타 잠금을 유지한다.
  docker 시작 전 `~/io-guard.sh --wait`(`PINVI_PLAYWRIGHT_RUNNER_IO_GUARD`, `off`). `FORCE_NPM_CI=1`로 강제 재설치.
- 결과(n150, 같은 spec): 재사용 실행 12초·PSI full 평균 0.3–0.4%·avg10 정점 0.2%·쓰기 19–20MB(−99%).
  lockfile이 바뀐 첫 실행은 176초·평균 66.9%·쓰기 2,244MB로 fresh와 비슷하다 — ionice는 버퍼 쓰기(writeback)에
  거의 듣지 않는다. 그 경우는 IO 가드가 시작 시점만 늦춘다.
- 다음: 머지 뒤 n150 `~/pinvi`(live catalog 체크아웃)를 이 커밋 이상으로 올리면 첫 실행이 stamp를 쓰고 이후 `reuse`.
  lockfile 변경 실행의 쓰기 자체를 줄이려면 설치 컨테이너에 cgroup io.max(`--device-write-bps`) 상한을 검토.

M04·M05 서명 검증은 매번 새로 설치한다. 일반 실행은 workspace 링크가 실제 대상과 일치할 때만 재사용한다.
