# `kor-travel-weather` 보존 요구를 15일에서 7일로 낮춘다 (ADR-068 결정 8·G-3 개정)

> 이 문서는 종전 **ADR-073**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-073 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/integrations/kor-travel-weather.md` §4.2](../integrations/kor-travel-weather.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-10-13
- **결정자**: 사용자(소유자)
- **개정 대상**: ADR-068 결정 8(과거 날씨 = `kor-travel-weather` 보존 연장, 목표치 15일)과
  게이트 G-3(실효 보존 15일 이상). ADR-068의 나머지 결정은 그대로다.
- **참조**: T-372, T-367(보존 지평 가드), `docs/integrations/kor-travel-weather.md` §4.2·§6-I·§7-1

### 컨텍스트

ADR-068 결정 8은 과거 여행 날씨를 Pinvi 스냅샷 테이블이 아니라 `kor-travel-weather`의
보존 연장으로 해결하기로 했고 그 목표치를 15일로 잡았다. 그 서비스는 16일 보존으로
운영돼 왔다. 2026-10-13 소유자가 `kor-travel-weather`의 보존을 **7일**로 줄이기로
결정했다. Pinvi의 요구(15일)가 그대로면 T-367 가드가 매일 실패하고, 문서는 사실과 다른
보존 범위를 약속하게 된다.

### 결정

1. **Pinvi의 보존 요구를 7일로 낮춘다.** 게이트 G-3의 요구는 "보존 **7일**"이다.
2. **T-367 가드 임계는 6일로 둔다(보존 7일에 하루 여유)** — `pinvi_weather_retention_horizon_guard`의
   `DEFAULT_MIN_RETENTION_DAYS = 6`. 가드는 KST 05:00에 기준 location의 살아남은 가장 오래된
   행까지의 간격을 재므로, 보존이 정확히 7일이어도 측정값은 대략 "7일 + 5시간 − today−7 첫
   행 시각"이다. 임계를 7로 두면 여유가 몇 시간뿐이라 수집 공백 한 번에 거짓 실패한다.
   다른 값이 필요하면 코드 상수가 아니라 run config `min_retention_days`로 넘긴다(기존
   config schema 그대로).
3. **스냅샷 테이블은 여전히 만들지 않는다.** ADR-068 결정 8의 선택지 C(보존은 사실을
   소유한 서비스가 진다)는 유지한다. 보존 범위만 줄어든다.

### 결과

- **7일보다 오래된 여행 일자의 날씨는 볼 수 없다.** trip view는 그 날짜에 대해 대상
  서비스가 0행을 돌려주므로 `no_data`("이 날짜의 날씨 정보가 없습니다.")로 조용히
  표시한다 — 오류나 `unavailable`이 아니다. 여행 종료 7일이 지난 뒤 상세를 열람·공유하면
  지난 일자의 날씨는 모두 비어 있다. 이전(15일)보다 짧아진 이 한계를 "과거 날씨 지원"으로
  표기하지 않는다.
- **소급되지 않는다.** 보존을 줄이는 시점에 7일보다 오래된 partition은 drop되며 다시
  늘려도 돌아오지 않는다.
- 단건 `GET /features/{id}/weather?asof=`의 동작은 바뀌지 않는다 — 어제(KST) 이전
  `asof`는 원래부터 `no_data`다(현재값 `latest()`를 함께 합치는 경로라 과거 날짜 카드로
  쓰지 않는다).
- **가드 임계는 6일이다 — 보존 7일에 대해 하루 여유를 둔다.** 가드는 실효 보존이 6일
  아래로 내려갈 때만 실패한다. 그래서 보존이 7일에서 6일대로 조금 줄어드는 것은 잡지 않고
  (여유의 대가), 16일 → 7일 축소 자체도 잡지 않는다(새 임계 이상이므로).

### 후속

- 코드: `apps/etl/pinvi/etl/assets/pinvi_weather_retention_horizon.py`,
  `apps/etl/tests/test_weather_retention_horizon.py`.
- 문서: `docs/integrations/kor-travel-weather.md`, `docs/api/features.md`,
  `docs/architecture/dagster-etl-bridge.md`, `docs/runbooks/etl.md`.
