## 2026-12-23 (claude) — 공용 UI 1.9.0·Python 1.11.0, Dagster 1.13.35, Node 26.15.1과 나머지 의존성 맞춤

- 앱마다 버전을 한 PR로 맞추는 순서의 PinVi 몫이다. 공용 패키지, Dagster 1.13.35(dagster-postgres 0.29.35), Node 26.15.1·npm 12.2.3, uv 0.14.0, TypeScript 6.0.3, Playwright 1.66.1을 올렸다. React Native와 Expo는 올리지 않고, 모바일 앱이 웹과 함께 쓰는 패키지만 맞췄다.
- Dagster 1.13.35의 GraphQL은 tick을 `get_tick_summaries`로 읽는다. 조회 창 시험이 새 함수와 옛 함수를 모두 보게 했다. 기대값은 그대로다.
- Dagster의 새 상태 `SUSPENDED`는 실행 목록의 GraphQL 조건에 넣지 않았다. host를 되돌리면 모르는 상태라며 조회 전체가 거절되기 때문이다.
- 필수 검사가 `gate` 하나로 바뀌어 `aggregate-ci.yml`의 임시 job `aggregate`를 지웠다. 그 스크립트만 돌리던 시험도 지웠다. 판정 자체는 공용 `gate`의 시험이 확인하고, 여기서는 배선만 본다.
- 공용 Dagster host는 이미 1.13.35라 배포를 기다릴 조건은 없다.
- Map 장소 상세, 이름 검색, 여행에 담은 장소 묶음은 차단 장치(회로와 동시 호출 자리)를 함께 썼다. 하나가 느리면 셋이 함께 끊겨서 따로 나눴다. 자리는 상세 6, 검색 4, 묶음 4이고, Map DB를 읽는 자리는 worker마다 모두 24다(전에는 20).
- 화면 시험 서버는 놀던 연결을 5초 만에 닫았다. 시험이 그 연결을 다시 쓰는 순간과 겹치면 ECONNRESET이 나서, 시험 서버만 한 시간으로 늘렸다. 배포 이미지의 값은 바꾸지 않았다.
- 웹 이미지 검사는 3xx 응답도 통과시켰다. 이미지 HEALTHCHECK처럼 2xx만 통과시킨다.
- 새 SQLAlchemy는 `scalar()`의 반환 타입을 정확히 알려 준다. 필요 없어진 `cast` 네 곳을 지웠다.
