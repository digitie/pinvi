## 2026-12-12 (claude) — kor-travel-common ui 0.2.10·tokens 0.1.11 채택 + guard·ETL 핀 정렬

- 배경: Common #119가 py 0.1.0.dev8(`060ee84`)을 발행하고 ui 0.2.10·tokens 0.1.11·toast 0.1.10 catalog를 동결했다. 0.2.10이 미발행이던 동안 guard는 dev6 발행 기록 `e6f3d50`에 머물렀다.
- guard: `common-frontend-policy.yml`의 reusable workflow·`common-ref`를 Common 발행 기록 `02d08af`(#119 머지)로.
- web: ui 0.2.9→0.2.10·tokens 0.1.10→0.1.11(mobile은 tokens만). vendor tgz는 main artifact 16603492602(ZIP digest·SHA256SUMS·SRI 일치)에서 받았고, 세 `common-artifacts.json`·root lock·`web.yml` 버전 단언을 맞췄다. dependencies 목록은 0.2.9·0.1.10과 같고 0.2.10은 새 subpath(`ops`·`ops-ticket`)만 더해 화면 코드 변경은 없다. toast는 PinVi가 쓰지 않아 넣지 않는다.
- Python: `apps/etl`의 Common 핀 `088fa94`(dev7) → `060ee84`(dev8), `uv lock` 재생성, `etl.yml` Python 버전 검사기 Common ref도 `d564519`(dev7 기록) → `02d08af`(dev8 packageTree). heartbeat는 dev7과 같다. `apps/api` 핀은 운영 콘솔 P1-1 PR #873(`[http,ops]`, dev8)이 올리므로 이 PR에서 건드리지 않는다(충돌 회피).
- 다음: 머지 뒤 다음 web·ETL 이미지 배포에 함께 실린다(새 env 없음).
