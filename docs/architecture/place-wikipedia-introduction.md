# 장소 상세의 위키백과 소개 — 원천 소개를 덮지 않는 보조 칸, 보여 준 판 출처·발췌 표시, fail-closed, kill switch

> 이 문서는 종전 **ADR-082**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-082 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/api/pois.md`](../api/pois.md)이고 변경도 거기에 쓴다.

- 상태: proposed (2026-11-29, 내부 테스트 단계 — 소유자 요청 "장소 상세 정보 원천에 위키백과를 추가", 비상업. Map ADR-131와
  함께 정식 공개 전 재검토: 매칭 정확도 표본 감사·라이선스 표시 점검 뒤 accepted 또는 철회). 2026-11-30 적대 리뷰 2인 반영.
- 관계: Map ADR-131·ADR-133(`visitor_info_supplements` — `source` 판별 union, Map PR #1587)의 소비. ADR-080(공공누리
  이미지)·ADR-081·Map ADR-126(`visitor_info`)을 바꾸지 않는다.

### 배경

Map은 관광 소개 원천이 primary인 장소에 한국어 위키백과 문서 도입부(평문 원문, 8,000 코드포인트 상한)를 매칭 규칙
(`wikipedia-match-v1`, 모호하면 담지 않음)으로 붙여 공개 상세 `visitor_info_supplements`로 낸다. 본문 라이선스는 CC BY-SA 4.0
(저작자 표시·동일조건변경허락)이고 공공누리가 아니다. 원천 소개문(`visitor_info.description`)이 없는 장소가 많다.

### 결정

1. **투영** — detail-card `PlaceDetailCard.introduction_supplements: list[IntroductionSupplement]`(기본 `[]`, 최대 1건, place만).
   Map `visitor_info_supplements` 항목은 `source`로 갈리는 판별 union이다(Map ADR-133 뒤 모양):
   - `source="wikipedia"` — `language`·`title`·`source_url`(문서 최신판)·`revision_id`·`revision_url`(보여 주는 판 `?oldid=`)·
     `revision_timestamp`·`wikidata_id`·`attribution`·`license`(`TextContentLicense`)·`description`·`truncated_fields`·`retrieved_at`.
   - `source="provider"` — `{"visitor_info": PlaceVisitorInfo}`, 대표가 아닌 provider(공공누리) 원천의 방문 안내(Map ADR-133
     결정 3). **Map이 아직 채우지 않는다**(Map 후속 T-SECONDARY-VISITOR-INFO). PinVi는 이 항목을 알아보고 **지금은 건너뛴다**
     — 표시 설계는 Map이 채우기 시작할 때의 후속(T-WIKIPEDIA ⑤)이다. 모르는 `source`도 건너뛴다.
   Map PR이 머지 전이라 vendored Map OpenAPI 스냅샷(`apps/api/tests/contract/`)은 이 PR에서 다시 vendor하지 않는다. 그래서
   PinVi는 Map 모양을 typed로 묶지 않고 **항목마다** 필요한 키만 관용 있게 읽는다 — 한 항목이 어긋나면 그 항목만 버리고
   목록 전체를 버리지 않는다(필드가 없으면 빈 목록). 위키백과는 첫 유효 1건만 보인다. Map 머지 뒤 스냅샷 재vendor와
   `_SCHEMA_FIELDS` 고정은 후속 PR이다(T-WIKIPEDIA ①). `revision_id`·`revision_timestamp`·`wikidata_id`·`retrieved_at`은
   화면에 쓰지 않아 싣지 않는다(판 식별은 `revision_url`이 한다).
2. **fail-closed** — `source == "wikipedia"`, `language == "ko"`, `license.kind == "cc_by_sa_4_0"`이고 조건 값 4개가 모두
   `true`, 문서 링크가 `https://ko.wikipedia.org/…`, **판 링크가 같은 호스트이면서 `oldid`(양의 정수 — `revision_id`가 오면 그와
   같은 값)를 가진 영구 링크**, 제목·출처 문구·본문이 비지 않을 때만 싣는다. 모르는 원천·라이선스 종류(열린 enum)는 버린다.
   라이선스 이름·링크는 PinVi가 고정한다(`CC BY-SA 4.0`, creativecommons.org `deed.ko`). 본문은 소개문과 같은 평문 정리
   (알려진 태그·제어 문자만)만 하고, 8,000자(유니코드 코드포인트 — Map과 같은 셈)를 넘으면 자르지 않고 뺀다(자르는 곳은
   Map 하나 — `truncated_fields`로 전달). 화면(`@pinvi/domain` `cardWikipedia`)도 같은 원천·라이선스·링크 규칙으로 한 번 더 거른다.
3. **표시 규칙(Map ADR-131와 같음)** — 원천 소개문이 있으면 그것이 소개이고 위키백과는 섞지 않는 별도 `위키백과`
   칸(지도 상세 카드: 이용 안내 뒤 구역, 여행 패널·모바일 시트: `소개` 뒤 항목 — 패널 항목 버튼은 다른 항목과 같은 아이콘
   전용 규칙). 원천 소개문이 없으면 위키백과를 소개 자리에 둔다(원천 이미지가 있으면 그 아래). 어느 쪽이든 제목
   **`위키백과 · 도입부 발췌`**를 붙여(웹 `h3`, 모바일 `accessibilityRole="header"`) 원천 소개와 구분하고 문서 전체가 아닌
   발췌임을 보이며, 다른 글과 한 문단으로 합치지 않는다.
4. **CC BY-SA 의무** — 본문과 함께 출처와 라이선스 링크를 늘 보인다. 출처 링크는 **보여 준 판**(`revision_url`, `?oldid=`)으로
   건다(최신판 `source_url`은 지금 보이는 글과 다를 수 있다). 링크 글자는 Map `attribution` 그대로다 — `위키백과 '<제목>'
   문서 도입부 발췌(평문) · CC BY-SA 4.0`으로 변경 표시(발췌·평문)가 들어 있다. 잘린 본문의 `위키백과에서 전체 읽기`만 문서
   최신판(`source_url`)으로 보낸다. 공공누리 표시를 붙이지 않는다. 위키백과 이미지는 없다(Map 범위 밖, 파일별 라이선스).
5. **클라이언트 스키마** — zod `IntroductionSupplementSchema`의 `description`·`title`·`attribution` 상한은 UTF-16 단위가 아니라
   **코드포인트**로 센다(Map·서버의 Python `len`과 같다 — 보조 평면 문자가 든 정상 8,000자를 버리지 않게).
   `introduction_supplements`는 항목마다 따로 검증해 어긋난 항목만 버린다(목록 상한 3건·기본 `[]`는 그대로).
6. **kill switch** — `PINVI_WIKIPEDIA_ENABLED`(기본 `true` — 내부 테스트 단계 결정값). false면 Map이 보내도 상세 카드에서
   통째로 뺀다(코드 수정 없이 env만). `infra/docker-compose.app.yml`·`.env.example`에는 배선했지만 **운영(Manager compose)의
   pinvi-api `environment`에는 아직 없다 — kor-travel-docker-manager 짝 PR로 배선해야** root `.env`로 끌 수 있다(배선 전에는
   코드 기본값 true로만 돈다). Map 쪽 `KOR_TRAVEL_MAP_WIKIPEDIA_ENABLED`(Map api와 Map Dagster code-server 둘 다)는 Map 응답·
   적재에서 빼는 별도 스위치로, 같은 Manager 배선 대상이다.

### 재검토 조건

- 정식 공개 전: Map 매칭 표본 감사 결과와 라이선스 표시(출처·판 링크·발췌 표시·동일조건)를 다시 본다. 오매칭이 보이면 먼저
  kill switch.
- Map이 `source="provider"` 보조 안내를 채우기 시작하면 표시 위치·출처·공공누리 규칙(ADR-080/081)을 정해 이 ADR을 갱신한다.
- PinVi 상용화는 이 결정을 바꾸지 않는다(CC BY-SA 4.0은 상업 이용 허용) — 단, 위키백과 본문을 고쳐 싣거나 다른 글과
  합치는 기능을 만들면 동일조건(SA) 의무를 다시 본다.

### 결과

- 원천 소개문이 없는 장소에 소개가 생긴다. 원천 소개가 있는 장소는 원천 소개를 그대로 두고 위키백과를 따로 보인다.
- 서버가 위키백과를 직접 부르지 않는다(Map이 받아 둔 판을 읽는다). 이용자 기기도 본문을 받으려고 외부 서버에 요청하지
  않는다 — 링크를 누를 때만 위키백과·Creative Commons로 간다(개인정보처리방침 외부 직접 요청 목록에 더할 것 없음).
