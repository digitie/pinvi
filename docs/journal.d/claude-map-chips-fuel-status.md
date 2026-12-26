## 2026-12-22 (claude) — 지도 칩 비우기, 역·공항과 휴게소 묶음, 교통 레이어 상태 문구

- 주유소·교통 돌발 상태 줄은 처음 읽은 상태보다 실제 조회 결과를 먼저 보인다. 전에는 첫 상태가 준비 전이면 그 뒤 조회가 되어도
  "일시적으로 불러올 수 없음"이 남을 수 있었다. 실패 이유마다 문구를 나누고(연결 끊김·요청 초과·준비 전·서버 무응답 등) 웹에는
  "다시 시도"를 두었다. 문구는 `packages/domain`의 `transportLayerStatusText`이고 모바일 앱도 같은 이유를 쓴다.
- 분류 칩의 '전체'와 아무것도 고르지 않은 상태를 나눴다. 마지막 칩을 끄거나 눌린 '전체'를 다시 누르면 장소를 비우고 조회하지 않는다.
  교통·졸음쉼터만 켠 경우와 늦게 온 추천 복원도 같은 상태로 다룬다. 모바일 칩도 같은 규칙이다.
- 역은 확대 13, 공항은 확대 9부터 묶지 않고 하나씩 그린다(`STATION_MIN_ZOOM`·`AIRPORT_MIN_ZOOM`). 더 낮으면 조회와 묶음 개수에서 뺀다.
  `GET /features/in-bounds`에 `exclude_category_groups`·`unclustered_category_groups`를 더했다. Map의 `exclude` 선택자로 되어 Map 변경은 없다.
- 휴게소만 센 묶음은 개수 거품 대신 휴게소 아이콘이고 접근 이름은 "휴게소 N곳 — 눌러 확대"다. 규칙 정본은
  [`architecture/explore-map-category-chips.md`](architecture/explore-map-category-chips.md) §2.
- `PINVI_PROMETHEUS_PORT` 기본값을 12401에서 12806으로 바꿨다. 12401은 kor-travel-forest가, 12102는 Manager의 Prometheus가 쓴다. 12806은 PinVi 대역(12800-12899)의 빈 번호다. observability 프로필은 스크립트와
  runbook이 쓰고 있어 남겼다.
- 다음: 역·공항 기준 확대는 화면 시안을 본 뒤 정한다. 모바일 앱의 역·공항과 휴게소 묶음은 앱 배포 PR에서 한다. live spec은 배포 뒤 돌린다.
