## 2026-12-12 (claude) — live e2e: 휠 줌이 정착한 화면을 기다린다(SRCH-043)·빈 검색 진단(SRCH-049/057)

- n150 live E2E(2026-12-12 06:19Z) SRCH-043 실패는 제품이 아니라 테스트 경합이었다. 줌인 스크린숏에 `feature-map-loading`
  ("장소를 불러오는 중…")이 떠 있는 채 줌 13 읍면동 묶음이 남아 있었다(500 m 축척 ≈ 줌 15). `wheelZoom`이 여러 번 굴린 휠의
  **첫** in-bounds 응답(중간 줌)에서 끝나 `loading` 숨김 확인이 두 요청 사이에 통과했다. Map 직접 조회(서울 도심): 줌 13 →
  묶음 278·항목 0, 줌 14/15/16 → 항목 500·묶음 0(40~312 ms).
- `helpers/search.ts` `wheelZoom`: 휠 동안 시작한 in-bounds 요청이 모두 끝나고 1.5초 새 요청이 없을 때까지 기다리고 **마지막**
  응답을 돌려준다(최대 30초). 호출처(SRCH-043·044·048, `zoomToNation`)는 그대로 맞다. SRCH-043은 묶음·marker 수를
  `expect.poll`(soft, 15초)로 본다.
- SRCH-049(하회마을)·SRCH-057(김포국제공항, desktop) 빈 feature 행은 일시적이었다(같은 실행 SRCH-051이 1분 뒤 하회마을 0위,
  SRCH-057 mobile 통과, Map 직접 검색은 지금 둘 다 1위 정상, 컨테이너 재시작으로 당시 로그 없음). 제품은 바꾸지 않고
  `searchDiagnostics`(status·`degraded_sources`·행 출처·시간)를 실패 메시지에 붙였다.
- 다음: Map 검색 순위 수정이 배포되면 SRCH-020·022·NEAR-030의 `test.fail` 표식을 걷는다.

휠 동작 중 시작된 요청만 추적한다. 마지막 요청의 실패와 정착 시간 초과는 테스트 실패로 보고한다.
