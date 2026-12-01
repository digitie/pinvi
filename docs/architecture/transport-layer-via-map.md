# 지도 교통 정보(transport) 레이어의 Map REST 경유 읽기·레이어별 강등 — 설계 문서

> 이 문서는 **ADR-076**의 세부 설계다. 결정과 상태는 [ADR-076](../decisions.md#adr-076-지도-교통-정보transport-레이어는-kor-travel-map-rest로만-읽고-레이어별로-강등한다)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-076과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-076 결정 N`·`ADR-076 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 지도 교통 정보(transport) 레이어는 kor-travel-map REST로만 읽고, 레이어별로 강등한다

- **상태**: accepted (구현 PR, 운영 활성화는 Manager 배선 뒤)
- **날짜**: 2026-10-23
- **결정자**: 사용자(소유자, Map ADR-114 "PinVi는 transport·weather를 Map REST로만", 범위 "화면까지") + Claude
- **관련**: kor-travel-map ADR-114, ADR-026(Map OpenAPI 계약), ADR-068(weather는 별도 — 이번 범위 밖), ADR-005(transport-only client)
- **설계·리뷰**: `docs/execplan/map-transport-integration.md`(적대 설계 리뷰 1회 반영 §7)

### 결정

1. 주유소·휴게소(유가 포함)·고속도로 돌발·공항은 Map `/v1/service/transport/*`(service token)로만 읽는다. kor-travel-transport를
   직접 부르지 않는다. client는 `app/clients/kor_travel_map_transport.py`로 따로 두되 `KorTravelMapClient`의 연결·토큰·로깅·엄격한
   JSON 해석을 공유한다. 재시도는 0회(503 `NOT_LOADED`는 결정적), 409는 cursor 세대 만료, 401/403은 `UPSTREAM_AUTH`.
2. PinVi 표면은 `/transport/status`·`/transport/markers-in-bounds`(로그인 필요, **5xx 없음** — 레이어별 `ok|unavailable|disabled`)와
   상세 4종·주유소 가격 추이(404/503을 그대로 낸다)다. Map 원문 오류는 넘기지 않고 enum reason만 노출한다.
3. transport `feature_id`(`make_feature_id`)는 POI·feature 상세가 쓰는 Map PG feature UUID와 다른 이름공간이다 — POI 추가·
   `/features/{id}`로 흘려보내지 않는다(상세는 전용 대화상자).
4. `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`(기본 false)가 꺼져 있으면 Map을 부르지 않고 클라이언트는 컨트롤을 숨긴다. 비로그인
   공유 여행 화면은 켜지 않는다.
5. 신선도는 Map `age_seconds` + 응답 이후 경과로 세고(기기 시계 무관), 오래됨은 Map `stale`만 따른다.

### 결과

- 운영에서 켜려면 Manager pinvi-api 블록에 `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN`(Map `KOR_TRAVEL_MAP_API_SERVICE_TOKEN`과 같은 값)과
  플래그를 넘겨야 한다 — 지금 운영 pinvi-api에는 Map service token이 없다.
- 서버 캐시는 두지 않는다(Map이 Valkey에서 읽고, 캐시는 신선도 문구를 거짓으로 만든다). weather의 Map 경유 전환은 Map 2단계 뒤 별도.

### 보강 D6 (2026-11-27) — 장소 layer와 겹치지 않는다, 표시는 transport 공개 화면을 따른다

- 소유자 요청: "주유소"·"교통 돌발" 토글을 끄면 그 항목이 일반 장소 마커·주변 목록에도 없어야 하고, 켜면 한 번만 보여야 한다.
  Map PG에 남은 주유소 장소(카테고리 `0602` 계층)·krex 교통 notice(`99000000`+`roadblock`)를 `/features/in-bounds`·
  `/features/nearby`가 **서버에서** 뺀다(`app/services/transport_place_overlap.py`). Map에는 제외 필터가 없어 PinVi가 거른다.
  주유소 계층을 `category`로 명시한 요청, 통합 검색, 여행 장소(POI)는 거르지 않는다(사용자의 명시적 선택). Map 서버 클러스터 개수는
  이 항목을 포함한다 — 정확히 하려면 Map in-bounds에 제외 필터가 필요하다(후속). 거른 몫은 Map에 여유분을 더 청해 채운다.
- 여행 지도의 transport 레이어는 여행 장소 반경(주유소 10 km)만 그리므로, 화면 안이라도 반경 밖 주유소는 이제 보이지 않는다
  (전에는 일반 장소 마커로 보였다). 여행 지도는 여행 장소 주변을 보는 화면이라 의도한 결과로 받아들인다. 탐색 지도도 transport 조회
  상한(웹 200·모바일 100)을 넘는 밀집 화면에서는 상한 밖 주유소가 보이지 않는다(상한 문구 "일부만 표시 — 확대하세요"가 알린다).
- 주유소·교통 돌발 상세와 지도 마커는 kor-travel-transport 공개 유가 화면과 같은 정보·모양으로 그린다(규칙은 `docs/api/transport.md`
  "표시 규칙"). 취급하지 않는 유종은 그리지 않는다. 원천이 주지 않는 값(품질인증 등)은 만들지 않는다.
