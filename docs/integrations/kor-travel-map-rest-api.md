# kor-travel-map REST API 계약 — Pinvi 소비 기준 (붙이는 작업 청사진)

### Map #1755와의 회전 계약 (2027-01-02)

Map 커밋 `dc10bd2ae371e7acfac81abb1717acc280153e6e`에서 `5b7fff5dbdb3f2fc7da5e843fc6e099d8515472c`(#1755)로
옮기며 사용자·관리자 명세를 갱신했다.
서비스 명세와 두 공통 검증 예시는 바이트가 같다. 지운 필드와 경로는 없고 더한 것만 있다.

- 장소 상세 응답의 `supplements`와 `GET /v1/features/{feature_id}/boundaries`
- 관리자 조회 `GET /v1/admin/place-supplements`와 `/v1/admin/place-supplements/{dataset_key}/rows`

이 회전 때 PinVi는 이 필드와 경로를 쓰지 않았다. 지금은 장소 상세의 접는 자료와 국가유산 구역에 쓴다([설계](../design/new-source-data.md)). 관리자 조회는 쓰지 않는다. M05는 관리자와 전체에 같은 원본을 쓰므로 네 표면 중
관리자·전체·사용자의 지문이 바뀐다. 배포 전 Manager의 회전 사전 검사로 실제 병합 커밋 쌍을 다시 확인한다.
공개 경로의 인증 방식은 Map #1751과 같다.

### 명세 갱신 절차

Map의 사용자·서비스 경로 요약에서 코스 번호·이름, 산 이름, 데이터셋과 도형 출처를 선택 문자열로 읽는다.
관리자 지도 필터와 연결 점검 경로는 사용하지 않는다. 공개·서비스·관리자 명세와 M05 네 표면을 함께 검증한다.
Weather의 공개·상세 명세는 하나의 파일을 공유한다.

저장소 루트에서 아래 변수에 각 저장소의 기존 핀과 실제 병합 커밋 전체 SHA를 지정한다.
명세 또는 Map 공통 검증 예시가 다르면 스크립트가 쓰기 전에 중단한다. 이때는 변경된 필드와 클라이언트를
검토하고 명세 원본·SHA-256·서비스 출처·CI·환경 예시를 함께 갱신한 뒤 M05 계약을 다시 생성한다.

```bash
python3 scripts/repin_openapi.py map ../map "$MAP_OLD" "$MAP_MERGE"
python3 scripts/repin_openapi.py weather ../weather "$WEATHER_OLD" "$WEATHER_MERGE"
python3 scripts/generate_m05_pair_contract.py --write
(cd apps/api && python -m pytest -q tests/unit/test_kor_travel_*contract.py tests/unit/test_m05_*.py tests/unit/test_feature_reference_reconciliation_contract.py tests/unit/test_route_summary.py)
```

바이트가 같으면 M05 생성물은 변하지 않는다. 커밋 후 실제 양쪽 커밋으로 짝 검사를 다시 실행한다.
이 검사는 기존 T-VN 인수 기록이나 승인 상태를 바꾸지 않는다.

> 2026-12-26에 Map #1742(`aa5a8bf955db726e7aab82a155ec163bc6099464`)로 커밋 핀과 관리자 명세 사본을 옮겼다. 수집 화면 다섯 경로의 응답 설명에 503이, 그중 하나에 409가 늘었다. 서비스·사용자 명세의 바이트는 같다. PinVi는 이 경로들을 부르지 않는다.
>
> 2026-12-26에 Map #1741(`b5291c6f61e2b4d64c25cdb5c8e3b5ef8b35ed22`, #1740 포함)로 커밋 핀과 관리자·사용자 명세 사본을 옮겼다. 두 명세에서 `/version` 응답의 맨 위에 선택 칸 `commit`이 늘고 설명 문구가 바뀌었다. 값은 `data.commit`과 같다. 서비스 명세의 바이트는 같다. PinVi는 Map의 `/version`을 부르지 않는다.
>
> 2026-12-26에 Map #1738(`83acb01db2588f0a6c3a7bd45255d5f14540002a`)로 커밋 핀과 세 명세 사본을 옮겼다. 관리자 목록 네 곳(중복 검토 두 경로, 정합성 문제, 실행)에 `sort`와 `order`가, 정합성 문제에 `provider`와 `dataset_key`가 늘었다. 참조 정리의 작업자 헤더는 `X-Kor-Travel-Map-Reconciliation-Worker-Id`가 새 이름이고, PinVi는 옛 이름과 함께 보낸다. `/readyz`도 명세에 들어왔다.
>
> 2026-12-25에 Map #1735(`6ae24061a78ba0a04c49f044986af25553e6e40e`)로 커밋 핀과 관리자 명세 사본을 옮겼다. 관리자 명세의 수집, 시간표, 동작 기록에 선택 칸이 늘고 오류 설명 문구 하나가 바뀌었다. 서비스·사용자 명세의 바이트는 같다. PinVi는 이 경로들을 부르지 않는다.
>
> 2026-12-25에 Map #1734(`2e69dbd66305ea72f3b1c444f235ab0e79d60003`)로 커밋 핀과 관리자 명세 사본을 옮겼다. 관리자 명세에 선택 칸 셋(`last_run_unmeasured`, `interval_seconds`, `none_reason`)이 늘었고, 서비스·사용자 명세의 바이트는 같다. PinVi는 이 경로를 부르지 않는다.
>
> 2026-12-24에 Map #1732(`f26dbf7f4a345a24f05c9e55619b611438e3b566`)의 전체(admin/full) 명세와 M05 출처 지문을 동기화했다.
> 수집 목록에 `often`과 `targets`가, 주기 미리 보기에 `often`과 `day_reason`이 늘었다. 서비스와 사용자 명세는 바이트가 같다. PinVi는 이 경로를 부르지 않는다.
>
> 2026-12-24에 Map #1731(`da765bdf1105cda67dad3a36365d13fcee445d03`)의 전체(admin/full) 명세와 M05 출처 지문을 동기화했다.
> `GET /v1/ops/actions`의 설명 한 문장만 바뀌었다. 경로와 필드는 같고 서비스와 사용자 명세는 바이트가 같다. PinVi는 이 경로를 부르지 않는다.
>
> 2026-12-24에 Map #1728(`835f53c6b95441cf5bc2ac52229d6542e4a78cdd`)의 전체(admin/full) 명세와 M05 출처 지문을 동기화했다.
> 관리 명세의 공개 API 키 응답이 `public_api_key_id`→`id`, `state`→`status`, `key`→`api_key`로 바뀌고 수집 화면 경로
> (`/v1/ops/collections*`)가 늘었다. 수집 주기를 바꾸던 `PATCH /v1/ops/pipeline/schedules/{schedule_name}`은 없어졌다.
> `GET`·`PATCH /v1/admin/settings`의 외부 서비스 키 목록은 `provider_credentials`→`provider_keys`로 바뀌었다. PinVi는 바뀌거나 없어진 경로를 부르지 않는다. 서비스와 사용자 명세는 그대로다.

> 2026-12-23에 Map #1720(`004130b3a46538dc21464ba6a9be32707d89c3a6`)의 전체(admin/full)·서비스·사용자 명세와 출처 지문을 동기화했다.
> 사용자 명세에 역 키로 공개 역 장소를 찾는 `GET /v1/features/rail-stations`(Map #1725)가, 관리 명세에
> 외부 서비스 키 설정을 읽고 바꾸는 `GET`·`PATCH /v1/admin/settings`가 늘었다. PinVi는 관리 설정 경로를 부르지 않는다. 나머지는 의존성 갱신에 따른
> 표기 변화다. 캐시 대상 좌표와 반경의 문자열 형식에서 정규식이 빠졌고 파일 업로드에 `format: binary`가 붙었다. PinVi가 보내는
> 고정 소수점 문자열은 그대로 유효하다.

> 2026-12-23에 Map #1723(`9e8d216d4b51244c144f641d3dcd93cab0c5f1ec`)의 전체(admin/full) 명세와 M05 출처 지문을 동기화했다.
> 오프라인 업로드 검증 응답에 `meta.geo_discarded`(주소로 행정코드를 정하지 못한 이유별 건수, null 허용)가 늘었다. PinVi는
> 이 경로를 부르지 않는다. 사용자·서비스 명세는 #1707과 바이트가 같다.

> 2026-12-18에 Map #1685(`b3368302adaed15f216844e751c3533daa203f11`)의 전체(admin/full) 명세와 M05 출처 지문을
> 동기화했다. 추가된 운영 경로(작업 항목·데이터셋 신선도·백업 이력·`/v1/admin/me` 등)와 바뀐 운영 액션·스케줄
> 경로는 PinVi가 호출하지 않는다. 사용자·서비스 명세는 #1679와 바이트가 같다.

> Map #1679(`b4489a1d7f75d4784286048c20edd6677270133b`)의 전체·서비스 명세와 출처 지문을 동기화했다.
> [여행 장소 조사](../kor-travel-map-integration.md#여행에-저장한-장소-조사)는 전용 서비스 자격으로
> 장소 ID만 전달하고 202 접수증을 받는다. 관리 경로는 서비스 명세에서 제외한다.
> 사용자 명세는 #1678과 바이트가 같다.

> 2026-12-17에 Map #1678(`61ee6a9d5848eeb120f3d8a646a61c2448099927`)의 전체·서비스 명세와
> 출처 지문을 갱신했다. 사용자용 명세는 이전과 바이트가 같다. 휴게소와 자동 연결 주유소는
> `RestAreaFoodState.menu_recommendations`로 공식 메뉴 일치 여부를 전달한다.
> 기존 추천명과의 호환 규칙은 [교통 API 상세](../api/transport.md)에 있다.

> 2026-12-16에 Map #1677(`9568b601a24a00d3daa2a0f6ca122e37061e09dd`)의 전체·서비스·사용자 명세를
> 커밋 원본과 바이트 단위로 대조하고 리비전과 SHA-256을 고정했다. 전체·서비스 명세에
> `RestAreaFoodState.recommended_menus`가 추가됐고 사용자용 명세는 기존과 동일하다.
> 휴게소와 연결 주유소 모두 기존 서비스 권한으로 조회한다. 필터링 규칙은 [교통 API 상세](../api/transport.md),
> 명세별 지문은 `contracts/kor-travel-map-m05-pair-provenance-v1.json`을 따른다.
> 운영 Map에서 이 필드가 오기 전에는 빈 배열을 반환한다.

> 2026-12-15에 Map #1671의 공개·서비스·관리자 명세를 반영했다. 한 건짜리 지역은 `ClusterSummary.singleton`에서 개별 마커를 읽고, 휴게소는 `RestAreaFoodState.menus`가 비어 있으면 기존 요약을 사용한다. 세 명세의 지문은 `contracts/kor-travel-map-m05-pair-provenance-v1.json`을 따른다.

> **목적**: Pinvi `apps/api`/`apps/web`가 `kor-travel-map`의 **운영 HTTP API**를
> 실제로 연결(integrate)하기 위한 권위 계약 + Pinvi 측 작업 목록.
> **상태(중대 변화)**: 2026-06-08 기준 **kor-travel-map이 운영급 HTTP API를 이미 구축했다.**
> 더 이상 "목표/aspirational"이 아니라 **실재하는 계약**이다 — ADR-026/027(DEC-01=B)
> 의 전제가 충족됨.
> **2026-12-05 재vendor (user·admin/full, Map #1639 주유소 짝 — T-FUEL-STATION-REF ②)**: Map
> `3799e0d2691f6a7869af0368409b6735f5ca6d6b`. n150 회전(Map 3799e0d2 + PinVi ef4794c0)이 preflight "rotation pair
> contract admin digest differs"(계약 537ac006… ≠ Map b6bfe00e…)로 거절돼 맞춘다. user
> `1210f2af3ab4d99fdb6a477b47f59ed27f3e5a444cb6d34b5c01b2f01999173e`, admin(full)
> `b6bfe00ec741b68743fc819abdea88ab2f714487ab134ea3158303f338009d51`, service `1da81cc1…` 불변(service 핀·revision은
> `acf20df8` 그대로 — #824 선례). `acf20df8..3799e0d2`의 OpenAPI 변경은 additive뿐: `FuelStationTransportRef`가
> `transport_ref` 판별 union에 더해졌고(아래 "재vendor 전" 단언을 뒤집어 union·소비 필드 표에 `fuel_station` 고정),
> `visitor_info_supplements`·`ProviderVisitorSupplement` 설명문 갱신(Map이 provider 보조 안내를 채우기 시작), admin
> dedup 검토 `match_rule` enum에 `score_or_proximity`(PinVi 미소비). 앱 코드 변경 없음.
>
> **2026-12-05 주유소 장소 ↔ transport 주유소 (Map #1639, 재vendor 전)**: Map #1639(#1635 위에 쌓임, open)가
> `FeatureDetailResponse.transport_ref`에 `FuelStationTransportRef`(`kind="fuel_station"`, `natural_key` = OpiNet uni_id,
> `state_feature_id` = Map 주유소 상태 id, extra=forbid)를 더한다. PinVi는 #849 휴게소처럼 vendor 전에 선택으로 먼저 받는다 —
> 모르는 kind는 null이라 Map보다 먼저 배포해도 안전하다(그 칸은 Map이 kind를 낼 때까지 잠든다). 계약 시험에 "아직 vendored 밖"
> 단언(`FuelStationTransportRef not in schemas`)을 두었다 — #1639 머지 뒤 재vendor하면 깨지고, 그때 판별 union·소비 필드 표에
> `fuel_station`을 더한다(`docs/tasks.md` T-FUEL-STATION-REF). 화면·조건은 `docs/api/transport.md` "주유소 장소 상세".
>
> **2026-12-03 재vendor (user·admin/full·service, Map #1604 휴게소 짝 — T-REST-AREA-REF ①)**: Map
> `acf20df859a8181ee1a843b6bc5c10edee65a332`(#1604 머지). user `96aa1522537ac10011edec35da18e0ce6c48f543abdeb52066be5b2bb900a9d7`,
> admin(full) `537ac006b1ff7b1b428c0ee36b47e052aa954eb66a661e56b8d99775d6b05614`, service
> `1da81cc1c8daa2cba8d21f0957e83b65e1207623a00e29c1e8e46bf786ac149e`(service 핀·provenance·cache-target·feature-request·M05
> reconciliation 기대 revision도 `acf20df8`로). `31292c6f` 이후 OpenAPI를 바꾼 Map 커밋은 #1604뿐이다(#1603·#1605는 API 불변).
> 바뀐 것: user·admin — `RestAreaTransportRef`(`kind="rest_area"`, `natural_key`·`state_feature_id`·`std_rest_code`)가
> `FeatureDetailResponse.transport_ref` 판별 union에 더해졌다(PinVi는 #849에서 선택으로 먼저 받았고 이제 계약 시험이 고정한다).
> service·admin — `RestAreaOut.fuel_prices`가 단일 값 → 목록(파괴적, PinVi #848이 목록·옛 객체·null을 받는다), `RestAreaOut.fuel_link`
> (`RestAreaFuelLinkState`)·`TransportFreshness.join`(`TransportJoinStatus`) 추가(PinVi는 읽지 않음), `RestAreaFuelPriceState`의
> `match_key` 제거·`std_rest_code`·`route_code` 추가(PinVi는 `match_key`를 읽지 않았다). admin만 — 휴게소 먹거리 검토 목록
> (`RestAreaFoodReviewData`)에 유가 연결 필드(`fuel_link_reviews`·`unlinked_fuel_prices` 등, `FuelLinkReview`·`UnlinkedFuelPrice`)
> — PinVi 관리 화면은 이 목록을 소비하지 않는다. operation 추가·삭제 없음(operation contract digest 불변).
>
> **2026-12-02 휴게소 장소 ↔ transport 휴게소 (소유자 결정 — 휴게소는 장소 칩, 유가·먹거리는 장소 상세)**: 재vendor 없음(기존
> service 스냅샷의 `GET /v1/service/transport/rest-areas`·`/{feature_id}`만 쓴다). Map 사실(origin/main 확인): 고속도로 휴게소 분류는
> `06040101`(`TRANSPORT_REST_AREA_HIGHWAY_EX`, 부모 `06040100` 고속도로 휴게소 · `06040000` 휴게소)이고 PG place와 Valkey 상태는 같은
> 자연키(`name::::`)로 `make_feature_id`를 부르지만 **id는 같지 않다** — PG는 역지오코딩 `bjd_code`를 해시에 넣고(그리고 rev 309 이후
> PinVi가 보는 id는 PG UUID), 상태는 `bjd_code=None`(`f_global_p_…`)로 고정한다. 그래서 PinVi는 두 id를
> 다른 이름공간으로 다룬다(PinVi ADR-076 D7). Map 공개 상세에 휴게소용 `transport_ref`도 없다. 그래서 PinVi `GET
> /transport/rest-areas/by-place`가 장소 이름·좌표로 근처(500 m) transport 휴게소를 찾아 이름이 같은 곳의 상세를 읽는다(두 값 모두
> Map `krex.rest_area_display_name`·같은 export 좌표에서 나온다). Map #1604(ADR-136, open)는 서비스 `fuel_prices`를 목록으로 바꾼다 —
> 그 해석은 #848(`RestAreaItem.fuel_prices` 정규화)이 소유하고 이 경로는 `/rest-areas/{id}`와 같은 응답을 낸다. 휴게소 이름이 정체라(ADR-136 — 같은 이름 둘이면 Map 적재 실패) 이름 매칭이 안정적이다.
> 2026-12-03 T-REST-AREA-REF ②: Map #1604가 휴게소 place에 `transport_ref.kind="rest_area"`(상태 id)를 내므로 이름 매칭
> (`/by-place`)을 걷었다 — 웹은 `state_feature_id`로 `/transport/rest-areas/{id}`만 부르고, 키가 없으면 칸이 없다. 설계 `docs/architecture/explore-map-category-chips.md` §9.
>
> **2026-12-02 재vendor (user·admin/full, Map transport_ref 짝)**: Map `31292c6fbc121d711ef7daee77f570a8264b35ca`(#1602)
> user `1161301e8366b26c48cc57282e0a9d585b803cc6891aa2786611b13430c2a9e0`, admin(full)
> `320d1dffe5e0a1c77a4d55066907f6512aa4d0eb8baf0939d337d31b76ef88be`(service `a96d7e4f…` 불변 — service 핀·provenance·cache-target·
> M05 reconciliation 기대값은 그대로 `ff54ea04`). 바뀐 것은 additive — `FeatureDetailResponse.transport_ref`(`kind` 판별 union
> `AirportTransportRef`·`RailStationTransportRef`(+`RailStationLineRef`)·`FerryPortTransportRef`, transport 기준정보 place가 아니면 null,
> Map ADR-135 §3·`docs/etl/transport-reference-places-etl.md` "transport 조회 키"). PinVi는 장소 상세 카드가 이 키로 공항 운항·주차와
> 지하철역 시간표를 kor-travel-transport에서 직접 읽는다(ADR-086). 소비 필드 핀은 그 PR이 더한다.
>
> **2026-12-01 재vendor (user·admin/full·service, Map 선택자 필터 짝)**: Map `ff54ea04abae0b768e646e47be8b44d3ef86730d`(#1593)
> user `469b6476ffedfa6846a5832ed4bf7237289c5cee592688f1f430ebd01ab39a5b`, admin(full)
> `13b4231b8c964812f0dbad44ecf496bde4d232f0ae52f705267506d214f6b096`, service
> `a96d7e4f4d7bca1bf489e7b3f1a5dc103f71409d01379e91736a2e0c6ade3312`. 바뀐 것은 additive(Map ADR-134) — `GET /v1/features/in-bounds`
> query `match`·`exclude`(선택자 `<kind>` 또는 `<kind>:<8자리 분류 코드>` 반복, 각 최대 16, 옛 `kind`·`category`와 섞으면 422,
> 제외 우선)와 `Meta.feature_match`(`FeatureMatchMeta` — `match`·`exclude`를 중복 제거·코드포인트 순 원문으로 echo, 선택자를
> 보낸 요청에서만 키가 있다). service는 공유 `Meta`만 바뀌었다. PinVi client는 아직 보내지도 읽지도 않는다(PR-2b).
>
> **2026-12-01 재vendor (user·admin/full·service, Map 2차 회전 짝)**: Map `e80639d5935c9468499dc6d74fd8e65788084f10`(#1591)
> user `08ed021d1fe98df7caca79d05bfe0131cdf8df22bf1cd2ca2f8518b3584a353a`, admin(full)
> `1dc759ad0405ab047f607c22ad71408bd1a7b81438346556aeff7d2f48fdbed0`, service
> `75ff85c1a4e29cffdf882113be3241943e3f5e5dfdfe4183443be6835fa75523`(설명문만). 바뀐 것은 additive — `PlaceVisitorInfo.source`
> 3값·`beach`(`BeachProfile`), `FeatureDetailResponse.visitor_info_supplements`(`WikipediaVisitorSupplement`·
> `ProviderVisitorSupplement`, `TextContentLicense`), dedup 후보의 `eligibility`·`match_rule`·`scored_at`와 목록 `eligibility` 필터.
>
> **2026-11-30 재vendor (user·admin/full, Map #1590 반려동물 필드 제거 짝)**: Map `770cef68fef7b1bbcbe6c34af6e72a4f67f34970`(#1590)
> user `00dbddd8b397ef65f4e765181cfbf3588179a965ba0a4dbf24821e10977c9778`, admin(full)
> `a4ffdd191645442c09daa730c3a9c01713a4e98853901756c13481e7d47d325d`(service `c75e0c54…` 불변). **파괴적 변경**:
> `PlaceVisitorInfo.pet_policy`·스키마 `PetPolicy`·enum 값 `pet_policy`(`truncated_fields`, maxItems 17→16)·`pet`
> (`freshness.section`, maxItems 4→3) 제거(Map ADR-126 개정 2026-11-30). PinVi 소비 코드·소비 필드 핀은 #825에서 이미
> 지웠다 — 이 재vendor는 앱 코드 변경 없음. 회전은 이 PR 머지 뒤(#1590 Map + 이 재vendor 전 PinVi는 rotation-preflight 실패).
>
> **2026-11-30 재vendor (user·admin/full, Map main 짝 맞춤)**: Map `5a2d4fdd8c1b0ed876e30db2d1977012244e3835`(#1582)
> user `6d14dba099b95d3ef5885a6402b9657d3186e1a8bfc4c5338a6c70b6e1df0597`, admin(full)
> `b7955c83e6c89483d2c953fe0472ac1091fc2a67536dfa252b5912fab44119e4`(service `c75e0c54…` 불변). Manager 회전 preflight의
> digest 불일치 해소용 기계적 재vendor다. 바뀐 것은 additive뿐 — `PlaceVisitorInfo.truncated_fields`·`freshness`
> (`VisitorInfoFreshness`)·`unverified_images`(`UnverifiedPlaceImage`, 국가유산·내부 테스트 한정)와 설명문. PinVi는 아직
> 읽지 않는다(모르는 필드 무시 규칙).
>
> **2026-11-28 재vendor (service·admin/full, Map main 짝 맞춤)**: Map `c82af3a1b9a8e2329793c02d46f898549a9038e3`
> service `c75e0c54f7052dbe69e5f0bbcbfdf68156551795b04dbc7440ad4ace528cde0c`, admin(full)
> `324e1e749bd78d4d23dd19719172e09a83734d1b81fa78fefabc87eeecd75897`(user `bcc05c77…` 불변). Manager 회전 preflight의
> admin digest 불일치 해소용 기계적 재vendor다. 바뀐 것은 additive뿐 — service `FeatureTripCard.route`(nullable
> `RouteSummaryOut`, ADR-128), admin `/v1/features/{feature_id}/containing-areas`·`/v1/features/containing-areas`와
> 상세·요약의 visitor_info 계열 스키마(`PlaceVisitorInfo`·`PlaceImage`·`PlaceFee`·`PetPolicy`·`AccessibilityNote`·`ContentLicense`).
>
> **2026-11-27 재vendor (service·admin/full, Map ADR-127 휴게소 먹거리)**: Map `c43bd2bb78833d8bb655abf3bc02cfbe6bc1a2f6`(#1568)
> service `617e33b70f40089136050b599953d489782f21404a7c073830685d8b5cc9f5de`, admin(full)
> `0440a3f633447d4516723051e60210c6d7c9e4d043ac167f0ec09c92d84675db`(user 불변). 바뀐 것은 transport 휴게소·주유소 상세의 nullable
> `food`·`rest_area_food`·`food_freshness`(PinVi `TransportDetailResponse.food`로 투영)와 관리자 `/v1/ops/rest-area-food/review`다.
>
> **2026-11-18 재vendor (service·admin/full, Map T-READ-04)**: Map `8e90e56e21d9170e1dee962a359bc733d1da4461`의
> `openapi.service.json`·`openapi.json`을 byte-exact로 vendor했다 — service SHA-256
> `ed380047bc420e4469bd6f4f88740cfd54c23a50d1a88ccb97215737d76df275`, admin(full)
> `a370f2c9a1abf76dc722560bfd37ee32701fe390d3ab2dad86c44aa7cdf70e46`(user 불변). 바뀐 것은
> `POST /v1/service/transport/{fuel-stations,highway-incidents}/near-batch` 두 operation과 `NearBatchRequest`·
> `NearBatchPoint`뿐이다. service provenance `map_release_revision`·admin 스냅샷 핀·M05 pair 계약을 같이 옮겼다.
> Map과 **한 pair 회전**으로만 배포한다(Map만 먼저 돌리면 pair gate가 digest 불일치로 거부한다).
> **2026-10-02 재vendor (Map ADR-105, weather 삭제 — 본문의 옛 핀·weather 서술보다 우선)**:
> Map main `11b811d91eadf177d2a52319945e6c283b62dbe6`(#1293 머지 커밋)의
> user/service/full OpenAPI를 byte-exact vendor했다 — user SHA-256
> `3a847c8a53f36044080839855d634fbfa2c5b18fa769bcf95bcbbaa614f72da4`, service
> `6677d41f572fe53b24269fc7d0a1f6a216ee774ce6744be0590959d8f8f2ddfb`, admin(full)
> `d2935f46b308de5c71b00b27777d5a32aefca2b7ed5f0be1558d4ebc1f6f0c3a`. Map은 weather 경로 전부
> (`/v1/features/weather/{batch,alerts,forecast}`, `/v1/features/{id}/weather{,/snapshot,/forecast}`,
> `/v1/admin/features/{id}/weather`, `/v1/admin/features/weather/alerts`)와
> `BeachPublicView.latest_weather`·`FeatureSummary`/`AdminFeatureMapItem.weather_summary`를
> 지웠다. Pinvi는 T-365에서 이미 그 경로를 호출하지 않으므로 공개 `PublicBeachView.latest_weather`만
> 함께 걷어냈다. Map이 squash merge하면 핀(`map_release_revision` 등)을 merge commit으로 다시 올린다.
> **2026-11-06 재vendor 확인 (admin/full만)**: Map main `70b86c5234e5f34b623945767e3db563a9edb9ef`(#1451 미확정 명령 reconcile·#1452/#1453 KNPS 포함, alembic head `437_feature_command_fingerprints`)의 `packages/kor-travel-map-api/openapi.json`이 vendored admin(full) 바이트와 같다 — SHA-256 `0027b8e8a6c1c88250ae562bb4ac04fa1b10fd17e278177a4089871dda87a072`. #683은 이 바이트를 #1451 머지 전 브랜치 커밋 `0afad078…`로 핀했으므로 스냅샷 핀만 머지된 main 커밋으로 옮겼다. service(`fd2aaa9e…aaff`)·user는 불변이라 service provenance의 `map_release_revision`(`ad75031a…`)과 M05 pair 계약은 바꾸지 않는다.
> **2026-11-04 재vendor (admin/full만)**: Map `ad75031ad0efe81c269ae334f656f1232000e405`(#1448 MCST 결과·#1449 리뷰 보완 머지)의
> `packages/kor-travel-map-api/openapi.json`을 byte-exact로 vendor했다 — admin(full) SHA-256
> `43df297363745e3c618b0c757caa2e61b3218a5ae8cde4939c9c8938420d97c6`. service(`fd2aaa9e…aaff`)·user(`3a847c8a…2da4`)는 불변,
> service provenance 의 `map_release_revision`·계약 테스트 핀은 같은 커밋으로 올리고 M05 pair 계약은 생성기로 다시 유도했다.
> **2026-10-24 재vendor 4 (service·admin/full)**: Map `e0131ec16547a403e7527e6af369465b5611512b`(#1365 transport T4 가격 추이·
> #1367 ADR-114 2단계 weather service REST)의 `openapi.service.json`·`openapi.json`을 byte-exact로 vendor했다 — service SHA-256
> `3b8503a31d725cc1e6d033ac02edaba5c5fe9539ac448fb37dafb6f8fc51c26b`, admin(full)
> `24b021078eb68dcf20135b2fb120c2b6cec34fd28337080e179e88c94902a546`. 추가: `/v1/service/weather/*` 5 path·schema 23. 변경:
> price-history에 `cursor` query·409 `TRANSPORT_PRICE_HISTORY_CURSOR_EXPIRED`, `PriceHistoryBlock`에 필수
> `source_collected_at`·`source_status`·`has_more`·`next_cursor`와 이유 4개(`upstream_unsupported`·`request_rejected`·
> `upstream_no_collection`·`upstream_timeout`), `PriceHistoryPoint.collected_at` nullable, `limit`은 유종 합계. user 불변(`11b811d9`).
> PinVi는 cursor를 보내지 않고(첫 페이지만) 새 이유를 그대로 전한다. Map 날씨 연동은 ADR-087에서 종료했다.
> **2026-10-23 재vendor 3 (service·admin/full)**: Map `e9d0e53cfa84a1f9bf5079510da7b9b5b4ae21db`(#1355, ADR-114)의
> `openapi.service.json`·`openapi.json`을 byte-exact로 vendor했다 — service SHA-256
> `14f56255a863d20ea9fc18cc44ea026fe31067ac5b7ffb18717768e61ca11a45`, admin(full)
> `996e7c9e5ef385f160b1a06836430c3f27d1222122b12b60ded9a9bbb5089bd3`. 변경은 추가뿐(`/v1/service/transport/*` 10 path·schema 32)이고
> 기존 path·schema는 그대로다. service 핀(`map_release_revision`)을 `e9d0e53c`로 올렸고, user는 불변이라 `11b811d9` 핀을 유지한다.
> PinVi는 2026-10-23(ADR-076)부터 이 transport 경로를 `app/clients/kor_travel_map_transport.py`로 호출한다 — 계약 게이트는
> `tests/unit/test_kor_travel_map_transport_contract.py`, PinVi 표면은 `docs/api/transport.md`.
> **2026-10-16 재vendor 2 (admin/full만)**: Map `2324d9d275e216fde2943fc87879d36903b8bd62`(#1332, T-GR-05)의 admin(full)
> SHA-256 `acd3f0b11121f7bd057027203e73ebedd172311e280731cad9feb71c0c9d4814` — geo-release item `state_reason` enum에
> `superseded`·`canceled` 두 값 추가뿐. user/service 불변, PinVi는 이 ops를 호출하지 않는다.
> **2026-10-16 재vendor (admin/full만)**: Map `origin/main` `e179dcf1e4f15f146afbecb9f2140e7d3ff85add`(#1331, T-GR-04)의
> `packages/kor-travel-map-api/openapi.json`을 byte-exact로 다시 vendor했다 — admin(full) SHA-256
> `ce178a70dc6c6a5c32f1e4abef8b0b6186b39f1dff78317b534fd6647479878b`. 변경은 추가뿐(`/v1/ops/geo-releases` 5 ops·schema 10)이고
> 기존 path·schema는 그대로, user/service는 불변이라 핀을 유지한다. PinVi는 새 ops를 호출하지 않는다.
> **2026-10-13 재vendor (admin/full만)**: Map `origin/main` head `c4d17343e976fec38196438ad45480fc0cbd9e57`(#1314)의
> `packages/kor-travel-map-api/openapi.json`을 byte-exact로 다시 vendor했다 — admin(full) SHA-256
> `54dbc8b1c07cfc80662dd97c550438a5d97fb52d1349841546c236907a1be693`. 바이트를 바꾼 것은 Map #1312(ADR-108,
> `f81611dc`)의 `POST /v1/ops/pipeline/requests` 409·502·503 description 3건뿐이고 user/service는 불변이라
> `11b811d9` 핀을 유지한다. 계기: Manager pinned-pair 회전 preflight가 pair contract의
> `map.admin.openapi_sha256`(옛 `ccec0fd0…`)과 Map blob의 불일치로 회전을 거부했다(2026-10-12 t1013b). 위
> 2026-10-02 메모의 admin sha `d2935f46…`과 그 뒤 #576의 `ccec0fd0…`은 역사 기록이다 — **admin 핀의 단일 정본은
> `apps/api/tests/unit/_kor_travel_map_snapshot_pin.py`**이고 pair contract는
> `scripts/generate_m05_pair_contract.py --write`로 그 핀에서 파생한다(아래 갱신 절차 6).
> **검증 기준선**: `kor-travel-map` `origin/main` `HEAD=f442bd0`
> (`packages/kor-travel-map-admin/openapi.user.json`, title `kor-travel-map-user` v0.2.0-dev) +
> Pinvi `origin/main` `HEAD=0485974`(#87 feature_id opaque string 반영)을 2026-06-08 대조.
> **2026-06-10 재대조 (kor_travel_map `origin/main` `0e45bd7`)**: kor_travel_map **ADR-048/T-216a~g 전부
> 머지 완료** — RFC7807 problem+json, envelope payload/meta 분리(`meta.page.next_cursor`),
> batch `data.found`(§7 잔여 1 우리 제안 **수용됨**), in-bounds `max_items`,
> `meta.cluster.cluster_unit`(§7 잔여 2 수용됨). → **T-181 잔여 lockstep 대기 해제,
> 실행 가능**. 본문 중 "미머지/대기" 표기는 이 노트가 우선한다.
> 추가 정정: **kor_travel_map admin API는 :12701 `/v1/admin/*`**이다. 본문/`config.py`는
> admin API base도 `12701`을 기본값으로 둔다.
> 결정 반영: 재적재 vs 사용자 제안 분리 흐름(§2.8/2.9)은 kor_travel_map **ADR-051(2026-06-10)**로
> 공식 승인됐고, 잔여 합의 5건(§7)은 kor_travel_map T-217c가 확정해 회신 예정.
> **2026-06-12 추가**: kor-travel-map `curated_features`는 Pinvi
> `curated_trip_plans`의 추가 import 소스다. Pinvi-native 큐레이션을 대체하지 않는다.
> 상세 REST 계약은 아직 미확정이므로 §2.11은 후속 소비 설계로만 기록한다.
> **2026-06-24 재대조 (kor_travel_map `feat/admin-auth-api-keys` `ae86783`)**:
> REST backend 패키지 정본 경로가 `packages/kor-travel-map-api/openapi.user.json`으로
> 이동했다. 당시 public REST 인증은 `key` query였으나, kor-travel-map PR #794에서
> `X-Kor-Travel-Map-Api-Key` header-only로 clean-cut됐다(service token 요청은 우회).
> `curated_features`의 item 포함 snapshot 경로는 이후 kor_travel_map
> PR #533으로 admin `/v1/admin/features/curated/{id}/detail-snapshot`으로 이관됐다(ADR-049, §2.11).
> **정본 소스**: kor-travel-map `packages/kor-travel-map-api/openapi.user.json`(사용자 표면) +
> `docs/architecture/rest-api.md`(prose 계약). 본 문서와 충돌 시 **openapi.user.json 우선**.
> vendored 정본은 **2026-08-05(T-VN-32C PR-2) 기준 kor-travel-map
> merge commit `8c5bdcf8ce892439a8bb8e0013edf74127bf076a`**(read 응답 feature_id
> UUID 정본화 — 스펙 자체는 description-only 변경)의
> 전체 파일이며 SHA-256은
> `66fc83b3ae918b2f82ae9cf02bea162d8fa84967567e2a450493d93b1953e801`다.
> (직전 핀 `94ace1a9…`(T-VN-16C)는 spec-touching 4 commits 뒤처져 있었다. 재동기화
> 실제 drift는 ① Map `96814b2a`("split service openapi profile")가 ServiceToken 전용
> batch 2경로(`/v1/features/batch`·`/v1/features/weather/batch`)와 batch schema를
> user profile에서 `openapi.service.json`으로 분리 — user 게이트가 해당 경로·schema를
> vendored **service** 스냅샷 기준으로 검증하도록 재배선했다(§8) — 와 ② admin subset의
> `curation_status`/`reuse_policy`/`relation` enum 명시 additive 추가이며, Pinvi가
> 소비하는 필드 타입 계약 자체는 무변경이었다.)
> Pinvi contract gate는 이 pinned hash와 선택적 live 전체
> 파일 equality를 검사하므로 일부 필드만 수기로 graft하지 않는다.
> **2026-08-17 재vendor (kor-travel-map `origin/main` `95d2c128a8d0613c719eafdb5419c4b76dbcc21f`,
> 스냅샷 SHA-256 `6a2ee0f94ffded691f5d169ef1914144eecdf1f4170226c8bc5e963e972403c1`)**:
> 위 `8c5bdcf8`/`66fc83b3…` 핀은 이 재vendor로 대체됐다. consumer-visible drift 2건 —
> ① **3축 feature state cutover(`1f2bdc3a`)**: user 표면 `FeatureSummary`/
> `NearbyFeatureSummary`/`FeatureDetailResponse`에서 `status`가 **삭제**되고 대체 필드가
> 없다(state 축은 user profile 비노출). nearby의 `status` query filter도 없다. Pinvi는
> `status` **소비를 끊었고**(`features.py`·`services/feature_detail.py`), 한동안 web/mobile
> 계약 때문에 남겨 두었던 항상 None인 공개 필드도 **T-VN-42에서 제거**했다(2026-08-21, breaking).
> ② **bitemporal weather(`6650aa71`)**: `WeatherCardData.asof` → `selected_at`(+`refresh_after`),
> 시점 조회는 새 경로 `GET /v1/features/{id}/weather/snapshot`(§2.6b). §2.6/§2.6b 참조.
>
> ③ **admin 표면도 같은 3축 cutover(`1f2bdc3a`)를 받았다**: `AdminFeatureRecord` =
> `{address_label, category, created_at, feature_id, feature_uuid, issue_count, issues, kind,
lat, lifecycle_state, lon, name, primary_dataset_key, primary_provider, publication_state,
quality_state, updated_at}` — **`status` 없음**(`AdminFeatureDetailFeatureRecord`도 동일하게
> 3축 + `marker_*`/`row_revision`/`sibling_group_id` 등). `GET /v1/admin/features`의 query는
> `[q, kind, category, lifecycle_state, publication_state, quality_state, provider_dataset_id,
has_coord, has_issue, issue_type, updated_from, updated_to, include_ended, page_size, cursor,
sort, order]`이며 `status`·`provider`·`dataset_key`는 **없다**(보내면 조용히 버려진다).
> admin 전용 weather 경로 `GET /v1/admin/features/{feature_id}/weather`도 **존재한다**
> (query 없음, 응답 `FeatureWeatherResponse`/`WeatherCardData`; user 경로는 `public_features`
> 기반이라 비공개 feature가 404지만 admin 경로는 base `features`(lifecycle=active) 기반이다).
>
> **2026-08-22 M05 service 계약 재핀 준비**: Map PR #1051 merge
> `db319a4798229098d04e68e3ac64338183ad547f`의 service OpenAPI를
> `apps/api/tests/contract/kor-travel-map-openapi-service.json`
> (SHA-256 `99ba6c178bf55401d3e1bb638a01b96f66bbac38d604534aa126a70f4be53d3d`)으로 byte-exact
> vendor한다. admin snapshot SHA-256은
> `6419c1332ba95ab03b8ec794d9d2e7c2a6f2e6da012d23118708e4e4bc5343bb`, user SHA-256은
> `489b05d3e62e3531233e3e7eb8c97f9ddf92aa1ecf1573b7557a5951e7f6a61b`다. Pinvi의 `new_place`
> 승인은 이제 전용 `ServiceToken`과 동일 UUID body/header로
> `POST /v1/service/feature-requests`만 호출한다. `pending` receipt는 Pinvi `approved`, verified
> `exact_conflict`는 `duplicate`로 전이하며, 409·422·전송/5xx·계약 오류는 local row를 `pending`으로
> 남긴다. Map #1029 구현 merge(`57c9d99a`)와 Pinvi #458은 이미 병합됐지만, 현재 Map #1051 service
> artifact를 PinVi #465에서 재vendor하고 새 exact pair를 검증하기 전 paired completion receipt는
> `pending`이다.
>
> **후속 과제**:
>
> 1. Map이 Admin bitemporal snapshot 계약을 제공하면 비공개 feature의 `asof` 조회를 복원한다.
> 2. 필요하면 `refresh_after` 소비(카드 캐시 TTL)를 검토한다.
>    **관계**: 능력 격차 분석은 `docs/kor-travel-map-requirements.md`(이제 대부분 해소),
>    통합 패턴 개요는 `docs/kor-travel-map-integration.md`(본 문서가 구체 계약으로 대체/보강).
>
> **2026-07-18 T-ADM-C6c clean cut**: admin ops 소비는
> `/v1/ops/datasets`·`/v1/ops/pipeline/{overview,executions}`·pipeline cancellation이 정본이다.
> 삭제된 `/v1/ops/dagster/summary`·`/v1/ops/providers*`·`/v1/ops/import-jobs*`를 호출하거나
> alias로 복구하지 않는다. Pinvi server는 ops 호출에 frontend BFF secret을 쓰지 않고,
> map 전용 service/operator token과 method별 scope만 보낸다.
> import-job 목록의 `load_batch_id`/`parent_job_id`는 Pinvi 경계에서 UUID 정규형으로 고정한다.
> cancellation POST가 dispatch된 뒤 invalid JSON·envelope drift·비계약 5xx 또는 projection drift가
> 발생하면 실패로 단정하지 않고 503 `PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN`과 canonical detail GET
> reconciliation으로 수렴한다. Map의 typed 502는 `DAGSTER_TERMINATE_FAILED`, typed 503은
> `DAGSTER_UNAVAILABLE|DAGSTER_TERMINATION_TIMEOUT` status/code 쌍만 그대로 보존한다.
> Admin UI는 409·5xx·전송 오류처럼 결과가 불확실할 때만 job별 reconciliation을 잠근다.
> 400/401/403/422/429와 exact `404 PIPELINE_EXECUTION_NOT_FOUND`의 확정 거절은 polling 없이 form과
> 입력을 보존해 수정·재시도한다. code 누락·불일치·route drift 404는 미확정 reconciliation을 유지하며,
> 두 사유는 Pinvi body 계약과 같은 최대 500자다.
> update request는 생성 시 고정한 `dataset_memberships` 삼중항을 root membership과 대조한다.
> `provider_dataset` scope도 같은 삼중항을 노출하며 폐기된 provider/dataset vector는 허용하지 않는다.
> non-exact request의 membership은 비어 있을 수 있다. root는 child membership을 함께 가질 수 있고
> 상세 요청 job은 anchor/대표가 아닌 same-root child일 수 있다.
> 모든 ops 성공의 `meta.duration_ms/request_id`와 전달 `X-Request-Id` 상관관계를 검증한다. typed
> cancellation problem은 전체 detail과 member/run 불변식을 통과해야 하며, 404는 정확한
> `PIPELINE_EXECUTION_NOT_FOUND`만 보존한다. grid는 canonical detail URL, preview/scope-refresh,
> canonical/orphan 조합과 membership 기준 active/latest를 정본으로 검증한다. null operation 행은
> scope rollup으로 실행을 포함할 수 있으며 실제 실행 member operation을 대조한다. standalone
> child lookup은 recursive lineage이므로 직계 parent만으로 제한하지 않는다. 409 `IN_PROGRESS`는 full
> `in_progress` detail/root-only, `UNSAFE`는 full `failed` detail/root-only/detail 없음 shape만 보존한다.
> attempt `failed`의 member `cancel_failed`는 frozen base mismatch가 근거이므로 모든 canonical run
> 결과와 조합될 수 있다. `retryable`은 run-backed failed member와 matching run이 모두
> `cancel_failed`이고 세 error가 retry-capable code인 exact 조합만 허용한다. resolved member 불가능
> 전이와 noncanonical run enum은 허용하지 않는다. attempt `failed`의 attempt error는 failed canonical
> code여야 하지만 exact-base retryable member/run evidence와 definitive failed evidence는 섞일 수 있다.
> `cancel_failed` run error는 retryable/failed canonical code만 허용한다. 최초 attempt만 full root
> topology를 요구하고 retry lineage는 unresolved subset에서 resolved root/requested member 누락을
> 허용한다. attempt/run timestamp와 termination flag, resolved member/Dagster terminal mapping은 Map DB
> lifecycle을 따른다. typed 502/503은 detail `status=retryable`과 outer/detail attempt error code exact
> 일치까지 검증한다. 409 in-progress와 typed 502/503의 `Retry-After`는 digit-only 1..300이 필수이며
> 409 unsafe에는 header가 없어야 한다. Python/TS relay도 같은 범위만 파싱한다. attempt finish 전
> `in_progress/error=null`에서 member `cancel_failed`와 terminal run이 잠시 공존하는 CAS snapshot은
> 허용하지만 pending run·unknown error policy는 거부한다. error code/message와 member operation kind는
> 각각 Map invariant와 DB의 trim/non-empty 제약을 따른다.

---

## 0. 한눈에 — 무엇이 바뀌었나

`docs/kor-travel-map-requirements.md`(2026-06-06)가 "kor-travel-map에 없다"고 한 능력 대부분이
**구현 완료**됐다. kor-travel-map은 `packages/kor-travel-map-api`(FastAPI, 포트 **12701**)에
Pinvi-facing `openapi.user.json`을 export하고, 다음 사용자 표면 엔드포인트를 제공한다:

| 능력             | 엔드포인트                                                                                   | 직전 상태 → 현재                                         |
| ---------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| bbox + 클러스터  | `GET /features/in-bounds`                                                                    | 클러스터 미지원 → **서버 클러스터(`cluster_unit`) 지원** |
| 단건 상세        | `GET /features/{feature_id}`                                                                 | ✅                                                       |
| **배치**         | `POST /v1/features/batch` (구 `/pinvi/features/batch`)                                       | ❌ → **✅(cap ≤200, 5-state `data.items`)**              |
| 반경             | `GET /features/nearby` / `/nearby/by-target`                                                 | ❌ → **✅(cursor)**                                      |
| 텍스트 검색      | `GET /features/search`                                                                       | ❌ → **✅(cursor)**                                      |
| 날씨 카드        | `GET /features/{feature_id}/weather`                                                         | 미구현 → **✅(metric 목록)**                             |
| 카테고리         | `GET /categories`                                                                            | export만 → **✅ HTTP**                                   |
| 공개 해수욕장    | `GET /v1/public/beaches*`                                                                    | kor_travel_map T-222b → **✅(목록·상세·marker)**         |
| 공개 축제        | `GET /v1/public/festivals*`                                                                  | kor_travel_map T-222b → **✅(월별 목록·상세·marker)**    |
| feature 갱신요청 | `POST /v1/admin/feature-update-requests` + `GET .../{id}` (kor_travel_map 운영자 전용, §2.8) | ❌ → **✅**                                              |
| provider 신선도  | `GET /providers/{provider}/last-sync`                                                        | — → ✅                                                   |
| health/version   | `GET /health`, `GET /version`                                                                | — → ✅                                                   |

Pinvi는 feature read cutover와 drift gate를 완료했고, 2026-06-12에는 public
beach/festival 표면도 소비 측에서 연결했다(T-130). 남은 큰 cross-repo 소비 작업은 kor_travel_map
`curated_features` REST 계약 확정 후 Pinvi `curated_trip_plans` 1:1 import(T-211)다.

---

## 1. 연결 규약 (전 엔드포인트 공통)

- **Base URL**: 로컬 `http://127.0.0.1:12701` — **admin/ops API 포함 전 표면이 :12701**
  (`/v1/admin/*`·`/v1/ops/*` path로 구분, Pinvi Admin 프록시 전용·사용자 경로 미노출).
  Pinvi 설정은 `PINVI_KOR_TRAVEL_MAP_API_BASE_URL`과
  `PINVI_KOR_TRAVEL_MAP_ADMIN_BASE_URL` 모두 기본값을 `12701`로 둔다.
- **버전 prefix**: **외부 전 표면 `/v1` (라이브, 2026-06-09)** — kor_travel_map PR #318/#319/#321이 `/v1`
  clean cut + batch `/pinvi/features/batch`→`/v1/features/batch` + 파라미터 개명을 머지
  (`openapi.user.json` `kor-travel-map-user 0.2.0-dev`). `/health`·`/version`만 비버전. **Pinvi T-170
  client는 `/v1`로 hard cutover 완료**(T-181) — 전 feature/category 경로 `/v1`, batch 경로/검색
  파라미터(`min_lon/min_lat/max_lon/max_lat`+`page_size`) 갱신. 구 unprefixed alias 미유지(ADR-046).
  ※ ~~problem+json 에러 + envelope payload/meta 분리는 kor_travel_map 미머지~~ → **2026-06-10
  kor_travel_map `0e45bd7`에서 머지 완료** — client의 `{error:{code}}`·`data.next_cursor` 파싱은
  이제 실계약과 불일치, **T-181 잔여 즉시 실행 대상**(problem+json `code`,
  `meta.page.next_cursor`, batch `found`, in-bounds `max_items`).
- **인증**: Map #1751의 공개 GET은 표준 헤더 `X-KTM-API-Key`(`PublicApiKey`),
  전환용 헤더 `X-Kor-Travel-Map-Api-Key`(`LegacyPublicApiKey`), 브라우저용 주소의
  `key`(`PublicBrowserKey`), 서비스 토큰(`ServiceToken`)을 대안으로 선언한다.
  PinVi는 `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN`이 있으면 `X-Kor-Travel-Map-Service-Token`만 보낸다.
  없으면 공개 조회에 한해 `PINVI_KOR_TRAVEL_MAP_PUBLIC_API_KEY`(미설정 시
  `PINVI_VWORLD_API_KEY`)를 이전 판과 호환되는 전환용 헤더 하나에만 보낸다.
  주소에 키를 넣거나 두 키 헤더를 함께 보내지 않는다.
  `POST /v1/features/batch`는 서비스 토큰 전용으로 공개 키를 보내지 않는다.
  **사용자 토큰을 kor_travel_map로
  전달하지 않는다.** `/v1/admin/*`는 운영에서
  `X-Kor-Travel-Map-Admin-Proxy-Secret` + `X-Kor-Travel-Map-Actor`가 필요할 수 있으며,
  Pinvi admin client는 `PINVI_KOR_TRAVEL_MAP_ADMIN_PROXY_SECRET`/`..._ACTOR`로 전송한다.
  단, canonical `/v1/ops/datasets*`·`/v1/ops/pipeline*`와 관측 read
  (`/v1/ops/consistency/*`, `/v1/ops/system-logs`, `/v1/ops/api-call-logs`)의
  server-to-server 호출은 이 frontend 자격을 전송하지 않는다. GET은
  `PINVI_KOR_TRAVEL_MAP_OPS_READ_TOKEN`,
  canonical cancellation은 별도 `PINVI_KOR_TRAVEL_MAP_OPS_CANCEL_TOKEN`을
  `X-Kor-Travel-Map-Ops-Token`으로 보내고, 각각
  `X-Kor-Travel-Map-Ops-Scope: ops:read`와 `ops:cancel`을 보낸다. cancel token은 pipeline
  cancellation POST 이외의 mutation에는 사용할 수 없다. 두 token은 서로 달라야
  하며 한 token과 caller가 주장한 scope를 조합하는 방식으로 대체할 수 없다. actor는
  kor_travel_map 서버 설정의 `service:pinvi`로 고정해 요청 header로 위조할 수 없게 한다.
  비운영에서는 두 token이 모두 비어 있을 때만 local-dev opt-out을 허용한다. 하나라도 설정하면
  두 token을 모두 설정해야 하고, 각각 32자 이상, 모든 Unicode whitespace 금지, 서로 다름을
  동일하게 강제한다. production은 opt-out을 허용하지 않는다. 운영 admin base URL은 HTTP(S),
  host `127.0.0.1|host.docker.internal`, port `12701`, root path만 허용한다. cross-repo smoke는
  반드시 두 service principal 경로를 각각 사용한다. `/v1/ops/metrics`와
  `/v1/ops/health-deep`는 현재 PinVi runtime direct caller가 없으며 새 caller도 같은
  `ops:read` 계약 없이는 추가하지 않는다.
  이 전환의 source 정본은 PinVi [PR #393](https://github.com/digitie/pinvi/pull/393)와
  kor-travel-map [PR #782](https://github.com/digitie/kor-travel-map/pull/782)의 exact head pair이며,
  docker-manager C6c manifest v4에 동일 배포 단위로 기록한다.
  Pinvi cancellation relay는 POST 전에 운영자·`access_reason`·`request_id` intent를 감사 원장에
  commit하고 결과를 같은 `request_id`로 추가 기록한다. 응답 성공/typed 실패/network loss 모두
  canonical detail과 import-job/provider grid 목록 GET으로 재조정하며 blind POST retry는 하지 않는다.
  detail의 요청 job id, execution/import job, standalone 또는 update-request root, frozen cancellation
  member identity가 서로 맞지 않으면 502로 fail-close한다. 취소 typed 409는
  `PIPELINE_CANCELLATION_IN_PROGRESS|PIPELINE_CANCELLATION_UNSAFE`만 보존하고, 404
  `PIPELINE_EXECUTION_NOT_FOUND`의 code/details도 그대로 보존한다.
- **응답 envelope (확정 — kor_travel_map 0e45bd7 라이브)**: 성공 = `{ "data": <payload>, "meta": <Meta> }`.
  `data`는 **payload만** — 단건 `<object>`, 목록 `{items:[]}`, in-bounds `{clusters:[],items:[]}`,
  batch `{items:[FeatureBatchFoundItem|FeatureBatchRetiredItem|FeatureBatchSuppressedItem|
FeatureBatchMissingItem|FeatureBatchUnchangedItem]}`. pagination·추적은 `meta`로 일원화:
  `meta = { duration_ms, request_id, page?:{page_size, next_cursor, total}, cluster?:{cluster_unit} }`
  (`page`는 pageable 목록에만, `total`은 `?include_total=true` opt-in 기본 `null`,
  `cluster`는 in-bounds 클러스터 응답에만 — optional 취급). `meta`/`request_id`는 전 응답
  항상 present, `next_cursor` 소진 시 `null` (불변식 §1.4/E). `data.next_cursor`/
  `data.total_count`/`count`는 **폐기됨** — **T-170 client list 메서드의
  `meta.page.next_cursor` threading 교체 = T-181 잔여**(현재 `data`만 반환·`meta` 폐기).
  canonical ops client는 `meta`를 선택값으로 완화하지 않는다. `duration_ms` 누락/음수, non-string
  `request_id`, 전달한 `X-Request-Id`와 다른 응답 ID는 upstream 성공으로 인정하지 않는다.
  dataset `sync_scope`는 `dataset_wide|target_grids|external_system:<name>`만 허용하고,
  `poi_cache_targets.allowed_sync_scopes`에는 `dataset_wide`를 섞지 않는다.
- **에러 envelope (확정 — RFC7807 라이브)**: `Content-Type: application/problem+json`,
  body = `{ type, title, status, detail, code, request_id }` — 머신 코드는 **top-level 확장
  멤버 `code`**. 표준 코드: `FEATURE_NOT_FOUND`(404), `INVALID_BBOX`(422),
  `TOO_MANY_IDS`(422, 배치>200), `VALIDATION_ERROR`(422), `RATE_LIMITED`(429),
  `LOCK_BUSY`(409 + `Retry-After`), `UPSTREAM_UNAVAILABLE`(503). Pinvi client
  `_error_code`는 현재 `payload["error"]["code"]`를 읽으므로 **problem+json top-level
  `code` 파싱으로 교체 = T-181 잔여**.
- **좌표**: WGS84, 순서 **lon, lat**. bbox = `min_lon, min_lat, max_lon, max_lat`.
  목록/요약 응답의 좌표는 **평면 `lon`/`lat` 숫자**(중첩 `coord{}` 객체 아님).
- **datetime**: ISO 8601(KST-aware). **Pinvi는 자기 외부 응답에서 `+09:00`로
  재투영**(ADR-030) — kor_travel_map 원본 그대로 사용자에게 흘리지 않는다.
- **Pinvi 응답 셰입은 Pinvi 소유**. kor_travel_map 응답을 받아 Pinvi `{data,meta}`로
  다시 감싸고 필요한 필드만 투영한다. 원천 필드명 의미는 바꾸지 않는다.

---

## 2. 엔드포인트 계약

각 항목: 호출 형태 → 응답 핵심 셰입 → Pinvi 소비처 → 매핑/주의.

### 2.1 `GET /v1/features/in-bounds` — 지도 viewport

- **params**: `min_lon* min_lat* max_lon* max_lat*`(number), `kind`(repeat), `category`,
  `zoom`, `cluster_unit`, `max_items`(≤2000, 기본 1000 — 구 `limit` 폐기).
- **200 `FeaturesInBoundsResponse`**: `data:{ clusters:[ClusterSummary], items:[FeatureSummary] }, meta:{duration_ms, request_id, cluster?:{cluster_unit}}`
  (`count`/`data.cluster_unit` 폐기 — granularity는 `meta.cluster`).
  - `ClusterSummary` = `{ cluster_key, feature_count, lon, lat }`.
  - `FeatureSummary` = `{ feature_id, kind, name, category, lon|null, lat|null, marker_color|null, marker_icon|null }`.
    (`status`는 Map 3축 feature state cutover `1f2bdc3a`로 **삭제** — 아래 2026-08-17 노트.)
- **소비처**: Pinvi `GET /features/in-bounds`(features.py). 지도 마커/클러스터.
- **주의**: **클러스터링은 kor_travel_map 서버가 한다**(`cluster_unit`/`zoom`). Pinvi
  `services/cluster_query.py`(직접 `feature` schema SQL 조인)는 **경계 위반 + 중복** —
  제거하고 서버 cluster로 대체(§6-E). 응답 클러스터 셰입(`cluster_key/feature_count/lon/lat`)이
  Pinvi 현재 schema(`cluster_id/center/feature_count/sample_kinds/bbox`)와 다름 → 정렬 필요.

### 2.2 `GET /v1/features/{feature_id}` — 단건 상세

- **params**: `feature_id*`(**string** path).
- **200 `FeatureDetailEnvelopeResponse`**: `data:FeatureDetailResponse` =
  `{ feature_id, kind, name, category, lon|null, lat|null, address(object), legal_dong_code|null,
sido_code|null, sigungu_code|null, marker_color|null, marker_icon|null, urls(object),
detail(object), updated_at }` (`status` 삭제 — Map `1f2bdc3a`).
- **소비처**: 마커 클릭 상세, POI 추가 시 검증. 404 = `FEATURE_NOT_FOUND`.
- **주의**: `name`(Pinvi 코드의 `title` 아님), `address`는 **구조화 객체**(평면
  `address_road/address_jibun` 아님) → schema 정렬(§6-D).

### 2.3 `POST /v1/features/batch` — 5상태 service batch (성능 핵심)

- **body `FeatureBatchRequest`**:
  `{items:[{feature_id:string, known_row_revision?:integer}], projection:"trip_card"}`.
  item은 1~200개이며 ID 중복은 422다. projection은 공개-안전 고정 `trip_card` 하나뿐이다.
- **200 `FeatureBatchResponse`**:
  `data:{items:[found|retired|suppressed|missing|unchanged]}`. 응답은 요청 ID와 순서를 정확히
  보존한다. `found`만 `row_revision + trip_card`를 포함하고, `retired|suppressed|unchanged`는
  `row_revision`, `missing`은 ID만 포함한다. 일치하는 `known_row_revision`의 공개 feature는
  `unchanged`로 payload를 생략한다.
- **소비처**: `GET /trips/{id}`의 `trip_view_builder` — trip POI들의 `feature_id[]`로 최신
  feature 일괄 조회(N+1 방지). PinVi는 `unchanged`를 유효한 stale cache와 결합해 `found`로
  투영하고, 나머지를 `retired|suppressed|missing`으로 보존한다.
  transport/rate-limit/contract 실패는 snapshot을 유지한 `unverified`다.
- **broken count**: `retired|missing` POI만 포함한다. `suppressed`와 `unverified`는 포함하지 않는다.
- **fail-closed(의미) / additive 허용(셰입)**: decoder는 state별 **필수·금지 키**(missing에는
  `row_revision`·`trip_card` 없음, found에는 `trip_card` 필수 등), 양의 revision, `trip_card`의 필수
  필드와 유한 좌표, 요청 ID·순서를 검증하고 알 수 없는 미래 state와 JSON 중복 member를 거부한다.
  **모르는(더해진) 키는 무시**하고 (위치, 키 집합)당 한 번 warning으로 남긴다 — decode는 알려진
  필드만 복사하므로 더해진 값은 snapshot에 들어가지 않는다. 2026-11-02 prod e2e에서 Map이 item에
  `feature_uuid`를 더하자 예전 exact field 집합 검사가 batch 전체를 거부해 모든 trip POI가
  `unverified`가 됐다(내부 소비자 정책: 정확한 셰입 핀이 아니라 런타임 검증).
- **주의**: 200개 초과 trip은 **client에서 청크 분할** 호출.
- **식별자**: `feature_id`는 `@` 같은 문자를 포함할 수 있는 불투명 문자열이다. PinVi는 suffix를
  분리하거나 포맷을 해석하지 않고 저장값과 응답 key를 exact 비교한다.

### 2.4 `GET /v1/features/nearby` — 반경 + `…/nearby/by-target`

- **nearby params**: `lon* lat* radius_m*`, `kind` `category` `provider`,
  `page_size`, `cursor`, `sort`(기본 distance).
- **200 `FeaturesNearbyResponse`**: `data:{ origin:NearbyOriginSummary, items:[NearbyFeatureSummary] }, meta:{..., page:{page_size, next_cursor, total}}`.
  `NearbyFeatureSummary` = FeatureSummary + `distance_m`. (`data.next_cursor` 폐기 →
  `meta.page.next_cursor`.)
- **by-target**: `external_system* target_key*`(등록된 POI cache target) + `radius_km`.
  Pinvi POI를 cache target으로 등록하면(kor_travel_map `PUT /v1/admin/poi-cache-targets/...`,
  admin 표면) "이 POI 주변" 질의 가능 — Sprint 후순위.
- **소비처**: "내 위치/POI 주변 N km". cursor 페이지네이션.

### 2.5 `GET /v1/features/search` — 텍스트 검색

- **params**: `q`, `kind`, `category`, 분리 4-float bbox(`min_lon/min_lat/max_lon/max_lat`),
  `page_size`, `cursor`, `include_total`(opt-in) — q 또는 bbox 필요. (구 `limit`/CSV bbox 폐기.)
- **200 `FeatureSearchResponse`**: `data:{ items:[FeatureSummary] }, meta:{..., page:{page_size, next_cursor, total|null}}`.
- **소비처**: 통합 검색(`GET /search`)의 **feature 파트만**. 주소 후보는 Pinvi가
  **kor-travel-geo v2 직접**(ADR-025), 내 POI는 Pinvi 로컬 — 합쳐서 응답.

### 2.5a `GET /v1/features/rail-stations` — 역 식별자로 장소 찾기

- **params**: `identity_key`(1~20번 반복, 각 400자까지). transport의 역 식별자다.
- **200**: `data:{ items:[{ identity_key, feature_id, name, lon, lat }] }`. 찾지 못한 키는 빠진다.
- **소비처**: 지하철역 상세의 앞뒤 역. 한 역의 이웃을 모두 모아 한 번 부르고 worker 안에 1시간 보관한다. 이 경로가 없는 옛 Map의 404는 5분만
  보관해, Map을 나중에 배포해도 곧 다시 묻는다. 다시 보내지 않고 0.4초 안에 끝내며, 회로는 이 조회만 따로 쓴다. 5xx와 0.4초를 넘긴 호출도 실패로 세고, 회로가 열리면 30초 뒤 다시 묻는다. 그 밖의 실패는 보관하지 않고
  역 이름만 보인다.

> **§2.6 / §2.6a / §2.6b는 이관 예정이다 (ADR-068)**. Pinvi의 날씨 소스를 형제 저장소
> `kor-travel-weather`의 공개 REST로 옮긴다. 아래 세 절은 **전환 완료 전까지 현행
> 계약**이며, 전환 후(T-365/P6) Pinvi 소비 경로에서 제거된다. `kor-travel-map`은 다른
> 소비자를 위해 이 표면을 계속 제공한다 — 생산 중단이 아니라 **소비자 하나가 빠지는
> 것**이다. 설계 = [`kor-travel-weather.md`](kor-travel-weather.md).

### 2.6 `GET /v1/features/{feature_id}/weather` — 날씨 카드(최신)

- **params**: `feature_id*` **뿐**. query parameter는 하나도 없다 — 시점 조회는 §2.6b.
- **200 `FeatureWeatherResponse`**: `data:WeatherCardData` =
  `{ feature_id, selected_at|null, refresh_after|null, latest_at|null, is_stale,
source_styles:[string], metrics:[WeatherMetricOut] }`.
  (구 `asof`는 Map bitemporal cutover `6650aa71`에서 `selected_at`으로 대체됐다.
  Pinvi 공개 필드 이름 `asof`는 web/mobile 계약이라 유지하고 **소스만** `selected_at`으로
  갈아끼웠다 — `features.py _weather_from_kor_travel_map`,
  `admin/features.py _weather_values_from_payload`.)
  `WeatherMetricOut` = `{ metric_key, metric_name|null, forecast_style, timeline_bucket|null,
provider|null, weather_domain|null, valid_at|null, valid_from|null, valid_until|null, effective_at|null,
issued_at|null, observed_at|null, value_number|null, value_text|null, unit|null, severity|null }`.
- **소비처**: feature 상세 날씨, 텔레그램 brief.
- **주의(셰입 대수술)**: kor_travel_map는 **평탄한 metric 목록 + forecast_style 태그**를 준다.
  Pinvi 현재 schema는 `{short_term[], daily[], sources[]}`, features.md는
  `{nowcast, ultra_short, short, mid, advisories}`. → Pinvi가 `forecast_style`
  (nowcast/ultra_short/short/mid/observed/index/advisory)별로 metric을 **그룹핑해 카드 구성**
  (변환은 Pinvi 표현 계층, KMA provider 변환 직접 작성 아님 — 금지룰 준수)(§6-D).

### 2.6b `GET /v1/features/{feature_id}/weather/snapshot` — 날씨 시점 조회

- **params**: `feature_id*`(path), `target_at*`·`known_at*`(query, 둘 다 **required**,
  `format: date-time`). `target_at` = 원하는 관측/예보 시각(valid time),
  `known_at` = 그 시점에 알려진 response cutoff(knowledge time).
- **200 `FeatureWeatherSnapshotResponse`**: `data:WeatherSnapshotData` = `WeatherCardData`의
  **상위집합**(같은 필드 + `target_at`, `known_at`) → Pinvi 소비 매핑을 그대로 재사용한다.
- **소비처**: Pinvi public `GET /features/{id}/weather?asof=`. user client
  (`feature_weather`)가 `asof` 유무로 §2.6 / §2.6b를 고른다. Admin
  `weather-values`는 Map Admin snapshot 계약이 추가될 때까지 `asof`를 지원하지 않고
  422로 거부한다.
- **주의(과거 silent drift)**: `asof`가 §2.6에서 사라진 뒤에도 client는 `/weather?asof=`를
  계속 보냈다. FastAPI는 모르는 query를 조용히 버리므로 **시점과 무관하게 늘 최신 카드**가
  돌아왔다(오류 없음 = 무증상 버그). 계약 게이트가 §2.6의 query 집합을 **빈 집합**으로,
  §2.6b의 두 query를 required로 고정해 재발을 막는다.
- **시간대 정책(단일)**: 두 query는 `format: date-time`이라 offset 없는 값을 보내면 안 된다.
  Pinvi transport(`clients/kor_travel_map.py`)는 **aware datetime만 받고 naive는 거절한다**
  (`_require_aware_datetime`). naive → aware 보정은 시간대 의미를 아는 HTTP 경계가 하며,
  `api/v1/features.py normalize_asof_query()`가 **KST(Asia/Seoul)**로 해석한다. 예전
  transport는 naive를 UTC로 간주해(`_as_aware_utc`, 제거됨) 한국 벽시계 시각을 9시간 어긋난
  시점으로 조회했다. `known_at`은 사용자에게 노출하지 않고 호출 시각(=최신 지식)을 쓴다.

### 2.6a `POST /v1/features/weather/batch` — 여행 일자 날씨

- **인증**: `ServiceToken` 전용. 브라우저가 Map 자격을 가지지 않고 PinVi API만 호출한다.
- **요청**: `{ known_at, targets:[{target_at, feature_ids:[1..200 unique]}] }`. 두 시각은
  UTC offset이 필수다. target은 최대 366개, 전체 `target × feature` pair는 2,000개,
  planning work `pair + 5 × unique feature`는 2,500, ID는 256자까지다. target은
  `target_at` 오름차순이어야 하고 시각 중복은 허용하지 않는다. PinVi는 여행
  `effective_date`의 한국 시각 자정을 `target_at`으로, 한 Trip view를 만드는 시각을
  단일 `known_at`으로 보낸다.
- **200**: `data:{ known_at, targets:[{target_at, timeline_until, items, cards}] }`.
  target과 item은 요청 순서대로이며 item은 `found|no_data|retired` discriminated union이다.
  `found` item은 target-local `card_key`를 참조한다. card는
  `{card_key, source_styles, current:[WeatherMetricOut], timeline:[WeatherMetricOut],
latest_at, is_stale}`이고, 나머지 두 item arm은 `{state, feature_id}`다. card는 같은
  target 안의 중복 payload만 공유하며 target 경계를 넘어 참조하지 않는다.
- **413**: target·ID·pair·planning work 또는 예상 metric row budget 초과다. 소비자는
  producer가 거절하기 전에 같은 공개 상한을 검증한다.
- **PinVi 투영**: `TripViewDay.weather_by_feature_id`에는
  `found(card_key)|no_data|retired|suppressed|missing|unavailable`을 저장하고,
  일자별 `weather_cards`에는 feature ID가 없는 card 본문을 한 번만 둔다. 같은
  일자·기상 격자의 여러 feature는 같은 `card_key`를 참조하며, 누락·고아 card를
  Python과 Zod 경계에서 거부한다.
  `suppressed|missing`은 선행 feature batch의 parent 상태를 보존하며 weather 요청에 넣지 않는다.
  같은 날짜의 중복 feature는 한 번만 요청한다. 한 view의 모든 날짜를 한 요청으로 보내며
  전체 10초 budget을 적용한다. transport·인증·입력·계약 실패와 시간 budget 미결은 parent
  상태로 추측하지 않고 미결 weather 전체를 `unavailable`로 둔다. 성공 응답도 target/card/item
  전체가 strict decode된 뒤에만 투영해 부분 결과를 섞지 않는다. 부모 요청 cancellation은
  단일 outbound 요청으로 전파된다.
- **UI**: 소유자·공유 여행의 `TripWeatherSummary`는 Trip view만 렌더하며 단건
  `GET /features/{feature_id}/weather`를 호출하지 않는다. weather 없음, parent lifecycle,
  transport 실패를 서로 다르게 표시한다.

### 2.7 `GET /v1/categories` — 카테고리 카탈로그

- **params**: `include_counts` **하나뿐**. 옛 `active_only`는 kor_travel_map T-VN-04 F-1에서
  제거됐다(비공개 draft/hidden/inactive 분포가 공개 표면에 노출돼서). 삭제 전에도 그 스위치는
  item 목록이 아니라 `db_feature_count`/`db_active` 집계 기준만 바꿨고, 지금 그 집계는 항상
  ADR-067 공개 projection(`public_features`) 기준이다. Pinvi client는 이 query를 보내지 않으며
  (`test_kor_travel_map_contract.py` `_CLIENT_QUERY_PARAMETERS`가 exact로 핀), Pinvi 표면의
  `active_only`는 응답 `is_active`로 소비 계층에서 직접 거른다.
- **200 `CategoriesResponse`**: `data:{ items:[CategorySummary] }` (+`include_counts` 관련
  필드는 최신 `openapi.user.json` 확인 — `count`류는 envelope 표준화로 폐기 계열).
  `CategorySummary` = `{ code(8자리), label, parent_code|null, depth, path:[str], maki_icon,
tier1..4_code/name, is_active, sort_order, db_active|null, db_feature_count|null }`.
- **소비처**: 마커 범례, 필터 칩, Admin 카테고리 매핑. 저빈도 → 클라이언트 캐시(긴 TTL).

### 2.8 재적재 vs 사용자 제안 — 완전히 별개 (DEC-05 확정, 2026-06-08)

**둘은 다른 작업이고 서로 연결되지 않는다.**

**(A) 재적재(feature-update-request) = kor-travel-map Admin — Pinvi 제품 무관**

- **경로 변경(kor_travel_map PR #317)**: `/pinvi/feature-update-requests*` alias **제거** →
  **`/v1/admin/feature-update-requests*`** 로 고정(admin spec — **API는 :12701**).
  `POST`(create/dry-run) / `GET /{id}` / `POST /{id}/cancel` / `POST /{id}/run-now`.
- "특정 scope를 다시 적재(Dagster job)"하는 **kor-travel-map 운영자 기능**. kor-travel-map admin
  콘솔에서 운영. **Pinvi 일반 사용자 비노출, 사용자 제안 흐름과 무관.**
  Pinvi 제품은 surface하지 않는다.

**(B) 사용자 feature 제안 = Pinvi 소유 → 유형별 승인 경계 분리**

- ① **사용자 제안 큐** (user 도메인, T-177 완료): `app.feature_suggestions` +
  `POST /features/requests`(즉시 201) + `GET /features/requests/{id}`.
  rate-limit/dedup. **kor_travel_map 직접 호출 X.**
- ② **Pinvi Admin 검사/승인/거절** (admin 도메인): `/admin/feature-requests` +
  목록(RBAC admin/operator), approve/reject(RBAC admin + audit).
  - `new_place` approve는 전용 service 자격으로 `POST /v1/service/feature-requests`에 immutable body를
    제출한다. Pinvi request UUID는 body `request_id`와 `Idempotency-Key`가 같다. 성공 `pending`은 local
    `approved`, verified `exact_conflict`는 `duplicate`다. Map의 확정 409·422 또는 outcome-uncertain
    503에서는 local status/ref/audit를 바꾸지 않아 재시도한다.
  - `correction`/`closure` approve만 §2.9의 `PATCH`/`DELETE` feature change API를 호출한다.

### 2.9 Feature 직접 수정·폐쇄

신규 장소는 `POST /v1/service/feature-requests`만 사용한다. 직접 생성 producer는 열지 않는다.
수정은 `PATCH /v1/admin/features/{id}`, 폐쇄는 `DELETE /v1/admin/features/{id}`를 호출한다.

- 관리자 proxy 자격·actor를 사용한다. 별도 service Feature 읽기 자격이나 public token 권한을 확장하지 않는다.
- `GET /v1/admin/features/{id}/revision`의 strong ETag와 immutable 입력을 PinVi dispatch에 선저장한다.
  suggestion UUID `Idempotency-Key`와 동일 `If-Match`로 재시도한다. Map fingerprint가 If-Match를 포함하므로
  응답 유실 뒤 최신 revision으로 바꿔 재요청하지 않는다.
- PATCH `data`: `feature_id, row_revision, command_id, applied_field_count`.
- DELETE `data`: `feature_id, lifecycle_state, publication_state, quality_state, row_revision, audit_transition_id`.
- 성공은 직접 commit receipt이며 PinVi는 `added`와 receipt를 보존한다.
  `data.request`, change-requests list/approve/reject, require_review 모드는 폐기됐다.
- 미확정 intent는 원래 입력으로 재생하고 거절·삭제하지 않는다. 확정 4xx는 새 검토를 허용한다.
  API·dry-run·정리 정책은 [Admin API §9.6](../api/admin.md#96-사용자-feature-제안-검토-큐)를 따른다.

### 2.10 `GET /v1/providers/{provider}/last-sync`, `GET /health`, `GET /version`

- provider 신선도(brief/Admin 상태판), liveness, 버전. Pinvi Admin 상태판·헬스 체크용.
  `/health`·`/version`만 비버전 경로 (구 `/debug/health|version`은 kor_travel_map T-214h로 제거).

### 2.11 canonical curation collection snapshot

**상태**: PinVi는 Map admin `curated_features` detail snapshot을 소비하지 않는다. service scope의
collection/item snapshot만 HTTP로 읽고, collection UUID 하나를 curated plan 하나에, item UUID 하나를
POI 하나에 대응한다. 모든 page의 revision·ETag·item-set receipt를 검증한 뒤 한 local transaction에서
plan·POI·immutable import receipt·admin audit를 함께 확정한다.

legacy Map plan은 새 admin snapshot으로 갱신하지 않는다. sealed mapping receipt와 typed backfill
command가 canonical identity를 재검증한 다음 source-derived legacy POI를 soft delete하고 canonical
POI를 만든다. 수동 POI는 보존한다. Map Python package import와 Map DB 직접 접근은 계속 금지한다.

정확한 service path, token scope, pagination, `304`/`409`/`413`, idempotency 및 cutover choreography는
[`t-vn-40-curation-consumer.md`](../execplan/t-vn-40-curation-consumer.md)가 정본이다.

---

## 3. 데이터 계약 (반드시 맞출 것)

| 항목           | kor_travel_map 실제(정본)                                                                                        | Pinvi 현재                                                | 조치                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------- |
| **feature_id** | `f_{bjd\|global}_{kind[0]}_{sha1[:16]}` **문자열**(예 `f_1168010100_p_3c0c2820e96d28d3`) — UUID 아님             | #87로 opaque string 1차 반영                              | 잔여 `uuid.UUID(...)` 캐스트 전수 제거 확인(§6-C)                    |
| 표시명         | `name`                                                                                                           | 일부 `title`                                              | `name`으로 통일                                                      |
| 좌표(목록)     | 평면 `lon`/`lat`                                                                                                 | ✅ T-182 완료(2026-06-09) — Pinvi 정본도 `lon`/`lat` 채택 | 잔여: 구모델 매핑(`coord.longitude`) 제거는 T-173 라우터 cutover에서 |
| 주소           | 구조화 `address` 객체 + `legal_dong_code/sido_code/sigungu_code`                                                 | 평면 `address_road/jibun`                                 | schema 정렬                                                          |
| category       | 8자리 코드(`"01070100"`) + 카탈로그 label                                                                        | 한글명 가정 흔적                                          | 코드 저장 + `/categories` label 조회                                 |
| marker         | `marker_icon`(maki), `marker_color`(`P-01`~`P-16`)                                                               | 동일                                                      | OK                                                                   |
| 클러스터       | `{cluster_key, feature_count, lon, lat}`                                                                         | `{cluster_id, center, feature_count, sample_kinds, bbox}` | 서버 셰입으로 정렬                                                   |
| 날씨           | metric 목록 + `forecast_style` 태그                                                                              | `{short_term,daily}` / `{nowcast,…}`                      | 그룹핑 변환                                                          |
| envelope       | `{data, meta}` — `data`=payload만(목록 `{items}`, batch 5-state `{items}`), pagination은 `meta.page.next_cursor` | 자체 `{data}` + client가 `data`만 반환                    | batch는 typed union, pageable read는 `meta.page`를 재투영            |

---

## 4. Pinvi 현재 연결 상태 (진행)

- ✅ **T-170/T-171 완료(PR #102)**: `apps/api/app/clients/kor_travel_map.py` httpx client(계약
  메서드 + 도메인 예외 + 재시도 + 서비스 토큰 + lifespan/dependency) + `Settings`
  `pinvi_kor_travel_map_*` 배선. user API(12701) 소비 준비됨.
- 레거시 `apps/api/app/etl_bridge/kor_travel_map.py`(in-process Protocol stub) + `features.py`
  라우터는 아직 stub을 사용 → `/features/*` 503. **라우터 cutover/셰입 정렬은 T-173/T-124**.
- `trip_view_builder`/`cluster_query`는 완성됐으나 미연결(T-175/T-174).
- ✅ admin 도메인 feature correction/closure client는 구현돼 있다. **base는 API 12701
  `/v1/admin/*`** 이며, `pinvi_kor_travel_map_admin_base_url`도 같은 기본값을 사용한다.
  `new_place` direct create caller는 T-VN-M01 선행 cutover에서 제거했다.

---

## 5. 인증·경계 확인 필요 (kor_travel_map와 합의)

1. **서비스 토큰 메커니즘**: `X-Kor-Travel-Map-Service-Token` 헤더 값/발급 주체/검증 위치(프록시).
   운영 배포에서 Pinvi→kor_travel_map 호출이 인증되는 구체 방식.
2. ~~**`/v1` prefix 시점**~~ → **해소(2026-06-10)**: `/v1` 라이브, unprefixed alias 없음.
3. **cache-target write 위치**: `/v1/admin/poi-cache-targets/*`(admin 표면)로 확정 —
   `/pinvi/*` namespace는 kor_travel_map에서 **제거됨**(kor_travel_map는 Pinvi 전용이 아님).
   by-target nearby 쓸 때 등록 흐름은 admin flow로 협의.
4. **DEC-05 — K-15 해소(kor_travel_map PR #317)**: feature change API(`POST/PATCH/DELETE
/v1/admin/features*`) 신설됨 → T-179 완료. **§7 합의 5건 ✅ 확정(kor_travel_map T-217c, 2026-06-11,
   kor_travel_map `decisions.md` ADR-051)** + Pinvi 반영 완료:
   - **현재 override(T-VN-M04, 2026-08-20)**: 아래 합의 다섯 항목은 역사 기록이다. 현행 직접 수정·폐쇄의 receipt·idempotency는 §2.9가 정본이다.
     `new_place`는 service request queue로 immutable UUID를 제출하고, correction/closure만 기존
     PATCH/DELETE 전송을 유지한다.
   1. **review_mode**: 기본 `require_review` 2단 검토(Pinvi 1차 + kor_travel_map 운영자 최종). →
      Pinvi는 record status `applied`→`added`, 그 외→`approved`.
   2. **idempotency_key** = `suggestion_id`(request_id) → kor_travel_map `make_feature_id(user_request,
idempotency_key)`로 결정적 feature_id, 재시도 동일.
   3. **출처 태깅**: operator 고정 `"pinvi-admin"`(admin id 미노출, 익명 D-11) + reason
      `[suggestion:<request_id>]` prefix(change-requests 큐가 출처 표시).
   4. **admin 인증**: 12701 `/v1/admin/*`, 코드 인증은 kor_travel_map `admin_destructive_enabled`
      kill-switch뿐 — 호출자 인증은 인프라 계층(SSO/IP allowlist). service token은 선택 pass-through.
   5. **closure**: 영구 폐업 = soft `DELETE`(`user_deleted_*`, provider 재적재 부활 차단) /
      일시 비활성 = `deactivate`(미사용).
5. **rate limit**: `RATE_LIMITED` 정책값(분당 한도) 확인 → Pinvi 디바운스/캐시 정합.

---

## 6. Pinvi 측 작업 목록 (붙이는 작업)

> 권장 순서: A→B→C 먼저(연결 토대), 이후 D~H 병행. 각 항목 제안 Task.

- **[A] ✅ T-170 — httpx client 신설** (완료 PR #102): `apps/api/app/clients/kor_travel_map.py`
  - lifespan/dependency + MockTransport 계약 테스트.
- **[B] ✅ T-171 — config 배선** (완료 PR #102): `Settings` `pinvi_kor_travel_map_*` + `.env.example`.
- **[C] ✅ T-172/T-VN-08 — feature_id 문자열 정합·false-broken 방지**:
  batch 요청/응답 key를 불투명 문자열로 처리하고 transport/contract 실패를 `unverified`로
  분리했다(PR #409).
- **[D] T-173 — 응답 셰입 정렬**: `schemas/feature.py` + `docs/api/features.md`를 kor_travel_map
  실제 계약(`name`/평면 lon,lat/구조화 address/weather metric 그룹핑/cluster 셰입)에 맞춤.
- **[E] T-174 — 클러스터링 서버 위임**: `/features/in-bounds`가 kor_travel_map `cluster_unit` 결과를
  쓰도록 변경. `services/cluster_query.py`(직접 `feature` schema SQL — 경계 위반) **제거**.
- **[F] ✅ T-175 + T-VN-11-P — trip view 5상태 batch 연결**:
  `GET /trips/{id}`의 `trip_view_builder`가 cap 200 typed batch와 revision-aware cache를 사용한다.
  상태·fallback 매핑은 §2.3과 ADR-057이 정본이다.
- **[G] T-176 — 검색/날씨/카테고리/근접 라우터 실연결**: `/features/{id}/weather`(metric 그룹핑),
  `/search`(feature=kor_travel_map + 주소=kor-travel-geo + 내 POI), `/features/nearby`, `/categories` 캐시.
- **[H1 완료] T-177 — 사용자 feature 제안 큐(DEC-05, user 도메인)**:
  `app.feature_suggestions`
  테이블 + `POST /features/requests`(즉시 201) + `GET /features/requests/{id}` 실구현
  (감사 C-12 미존재 테이블 실체화), per-user rate-limit + dedup. **kor_travel_map 직접 호출 X.**
- **[H2] ✅ T-179/M04 백엔드 — Admin 검사/승인 → 범용 Map Feature 요청 큐(DEC-05, admin 도메인)**:
  `apps/api/app/api/v1/admin/feature_requests.py` — `GET /admin/feature-requests` 목록(RBAC
  admin/operator, 이메일 마스킹) + `approve`/`reject`(admin + audit). `new_place`는
  **`POST /v1/service/feature-requests`**에 request UUID를 body/header로 결박해 제출하고, `pending`
  receipt 뒤에만 `approved`, verified `exact_conflict` 뒤에만 `duplicate`/feature ref/audit를 commit한다.
  409·422·503에서는 local row가 `pending`으로 남는다. correction/closure만 §2.9
  **`PATCH/DELETE /v1/admin/features*`**를 호출한다. 출처 태깅 operator 고정 `"pinvi-admin"` + reason
  `[suggestion:<id>]` prefix는 correction/closure에만 적용한다.
  ⚠️ 재적재(feature-update-request)와 **무관**. **web 검토 UI 완료**
  (`apps/web/app/(admin)/admin/feature-requests/page.tsx` — 검토 큐 + 승인/거절 패널).
  **§7 합의 5건 ✅ 확정(kor_travel_map T-217c, 2026-06-11) + Pinvi 반영 완료** — §7 참조.
- **[admin client] ✅ T-180 — kor_travel_map admin HTTP client(API 12701 `/v1/admin/*`)** (완료 2026-06-11):
  `apps/api/app/clients/kor_travel_map_admin.py` — `KorTravelMapAdminClient` (patch/delete_feature →
  현행 직접 command receipt, 폐기된 큐 메서드는 #631에서 제거).
  direct `create_feature`는 T-VN-M01 선행 cutover에서 제거했다.
  base = :12701 `/v1/admin/*` (`pinvi_kor_travel_map_admin_base_url` 기본값도 12701),
  `X-Kor-Travel-Map-Service-Token`(`pinvi_kor_travel_map_admin_service_token`, 미설정 시 공용 토큰 fallback).
  lifespan/`get_kor_travel_map_admin_client` 의존성 + MockTransport 계약 테스트. **승인 시 호출 배선은 T-179.**
- **[공통] T-178 — 에러/저하 정책**: kor_travel_map 5xx/timeout → Pinvi `503 FEATURE_SERVICE_UNAVAILABLE`
  - POI snapshot fallback(read), `LOCK_BUSY`/`RATE_LIMITED`는 Retry-After 존중.
- **[표준 추종] T-181 — ADR-048(kor_travel_map PR #316) 표준 추종 (hard cutover lockstep)**: kor_travel_map
  외부 표면 `/v1` + RFC7807 + 파라미터/좌표명 정렬이 안정되는 **cut commit에 맞춰 T-170 client를
  lockstep 일괄 교체** — (1) base path `/v1`(config-driven, **이중지원 의존 안 함**), (2)
  `_error_code`를 problem+json **top-level 확장 `code`** 파싱으로, (3) 쿼리 빌더 개명 대응
  (`search` bbox CSV→4 float, in-bounds `limit`→`max_items`, `total_count` opt-in
  `?include_total=true`), (4) 좌표 필드명 정렬 결과 반영(§7-B, DEC-07 하위결정), (5) **envelope
  payload/meta 분리 대응** — client list 메서드가 `data.next_cursor` 대신 `meta.page.next_cursor`를
  threading(현재 `data`만 반환·`meta` 폐기 → page 메서드는 작은 page 객체 반환으로 변경), `meta`/
  `request_id` 항상 present·`next_cursor` null 계약 테스트. frontend는 T-210e codegen이 신 spec pin.
  **선행**: §7 ADR-048 A~F 수렴 완료(df69057) + 잔여 1(batch `items`→`found`) — **kor_travel_map
  `0e45bd7`(2026-06-10)에서 전부 머지·해소됨 → 대기 해제, 즉시 실행 가능.**
  ※ 2026-06-09 재리뷰로 "무중단 이중지원" 전제 **철회**.
  ✅ **2026-06-10 완료(client 계층)**: `apps/api/app/clients/kor_travel_map.py` — (2) `_error_code`
  problem+json top-level `code`(구 `error.code` fallback), (3) in-bounds `limit`→`max_items` +
  `search` `include_total` opt-in, (5) `_payload`로 `(data, meta)` 분리 + nearby/search
  `meta.page.next_cursor`/`total` threading + in-bounds `meta.cluster.cluster_unit` re-projection,
  batch `data.found` 파싱. 계약 테스트 `tests/unit/test_kor_travel_map_client.py`(15). **이 client는 아직
  feature 라우터에 미배선(라우터는 레거시 Protocol stub 사용) — 라우터 cutover는 T-173.** (1)
  base path `/v1`는 기존 반영, (4) 좌표 평면 lon/lat은 기존 반영.

---

## 7. 미해결 / 사용자 결정 후보

- DEC-05 — **확정(2026-06-08)**: 재적재(kor_travel_map admin, 비노출)와 사용자 제안 완전 분리.
  K-15 feature change API는 **kor_travel_map PR #317로 구현 완료**.
- **PR #317 연동 합의 대기(kor_travel_map PR #317 코멘트로 질의)**:
  1. **review_mode**: Pinvi가 자기 Admin에서 이미 검수하므로 이중 검수 방지 —
     kor_travel_map `immediate` 운영 / Pinvi `create→approve` 2-step / 요청 단위 override 중 합의.
  2. **idempotency_key 멱등**: 같은 제안 재시도 시 동일 feature_id 반환 여부.
  3. **출처 태깅**: Pinvi + suggestion_id 추적(operator/reason vs 전용 source 필드).
  4. **admin 인증**: `/v1/admin/features*`(`require_admin_destructive_enabled`, **API 12701**) 호출 토큰 방식.
  5. **closure**: 영구 폐업 = `DELETE`(soft) vs `/{id}/deactivate` 권장.
- **ADR-048 재리뷰 A–F — 수렴 완료(kor_travel_map df69057에서 6건 전부 수용, 2026-06-09)**:
  소유자 지시(호환성 무시, 일관성/확장성/안정성 우선)로 1차 "무중단/동결"을 철회한 재리뷰를
  kor_travel_map가 **전부 반영**. 합의 결과(이제 kor_travel_map `docs/rest-api.md` + ADR-048 #2~#13에 박힘):
  - **A. hard cutover ✅**: 외부 `/v1` clean cut, 구 unprefixed/alias 미유지(ADR-046 무-shim 정합).
    `Deprecation`/`Sunset`은 GA 후 `/v2` 거버넌스에만 귀속.
  - **B. 좌표명 = `lon`/`lat` ✅(ADR-048 #10)**: kor_travel_map 정본 유지, **Pinvi DEC-07을 `lon`/`lat`로
    하향 정렬**(경계 매핑 0). → 우리측 T-182.
  - **C. `cluster_key` 유지 ✅**: 코드 확인 결과 행정구역 코드(sido/sigungu/eupmyeondong) =
    **자연키**라 §3.1 규칙상 `cluster_key`가 맞음(kor_travel_map 2차의 `cluster_id` 개명 철회).
  - **D. `feature_id` 값 불변식 ✅(§3.2/#11)**: 재적재·편집·버전승급·soft delete에 값 불변,
    정체성 변경 = 새 feature+link. FK·snapshot 영속 보장.
  - **E. envelope 불변식 ✅(§3.3/#12)**: `meta`/`request_id` 전 응답 present, `meta.page.next_cursor`
    항상 키 존재·소진 시 `null`.
  - **F. `/vN` 거버넌스 ✅(#13)**: pre-1.0 in-place break → v1.0.0 GA에 `/v1` 동결 → `/v2`+N-1.
  - **추가 수용**: kor_travel_map 2차의 **envelope payload/meta 완전 분리(#2)** — `data`=payload만
    (목록 `{items:[]}`), pagination/추적은 `meta{duration_ms,request_id,page{page_size,next_cursor,
total}}`로 일원화. **소비자 관점 endorse**(확장성·일관성↑). + action sub-resource 규약(#8) +
    단일 정본 수렴(#9, `rest-api.md`=전 표면 정본 / `pinvi-rest-api.md`=소비 매핑 view).
- **ADR-048 3차 검토 — 잔여 정합성 2건 → ✅ 전부 수용·머지됨(kor_travel_map 0e45bd7, 2026-06-10)**:
  1. **batch `found` 채택**: `POST /v1/features/batch` 응답이 `data={found{}, missing[]}`로
     확정 (우리 제안 그대로). → T-181에서 client 파싱 교체.
  2. **`cluster_unit` → `meta.cluster.cluster_unit`** 채택 (cluster 응답 경로에서만 존재,
     optional 취급).
- **DEC-07 좌표명 하위결정(신규, B 선결)**: Pinvi 정본 좌표 필드를 `lon`/`lat`(kor_travel_map 정렬,
  terse) vs `longitude`/`latitude`(현 DEC-07 유지, kor_travel_map가 맞춤) 중 택1. 권고: **`lon`/`lat`로
  정렬**(kor_travel_map가 대용량 feature read 소유 + 바이트·파싱 유리). 결정 시 DEC-07 + `schemas/feature`
  - web Zod 정렬.
- frontend codegen(T-210e): kor_travel_map `openapi.user.json` → `openapi-typescript` + Zod mirror +
  CI drift gate. (백엔드 client는 수기 httpx로 충분, kor_travel_map 권고.)
- `docs/kor-travel-map-integration.md`의 "목표(미존재)" 표현을 "구현됨"으로 갱신(후속 문서 PR) —
  본 문서가 구체 계약을 가지므로 거기로 포인터.

---

## 8. 드리프트 게이트 (T-210e, 2026-06-11)

수기 httpx client(kor_travel_map 권고)가 kor_travel_map OpenAPI profile과 silent drift하는 것을 막는다.

- **vendor 스냅샷**: `apps/api/tests/contract/kor-travel-map-openapi-user.json` — Pinvi가 구현 기준으로
  삼은 kor_travel_map의 **전체 파일**(현 source pin은 Map PR #1029 artifact commit
  `037e24698f74e2067ea7c8572b044076dc0ac89c`; bytes는 2026-08-22 재대조에서 동일). 실제 consumer
  drift를 반영한 최초 재vendor는 `95d2c128`(2026-08-17, 직전 `8c5bdcf8`)이며 상세는 본 문서 상단
  2026-08-17 노트다.
  pinned SHA-256은 본 문서 상단과 `test_kor_travel_map_contract.py`가 함께 고정한다.
  **profile 분리(Map `96814b2a`)**: ServiceToken 전용 batch 2경로
  (`/v1/features/batch`·`/v1/features/weather/batch`)는 user profile에서 분리돼
  `openapi.service.json` 소속이다. user client는 여전히 두 경로를 호출하므로 같은 테스트가
  해당 경로·batch schema 계약을 vendored `kor-travel-map-openapi-service.json`
  (byte-핀 소유는 `test_kor_travel_map_cache_target_contract.py`) 기준으로 검증하고,
  두 profile에 겹치는 schema(`Meta`/`WeatherMetricOut` 등)는 양쪽 모두에서 고정한다.
- **Admin/ops 스냅샷**: `apps/api/tests/contract/kor-travel-map-openapi-admin.json` — 핀된 Map 커밋의
  `packages/kor-travel-map-api/openapi.json` 전체 원본(byte-exact). 커밋·SHA-256의 단일 정본은
  `apps/api/tests/unit/_kor_travel_map_snapshot_pin.py`(`UPSTREAM_COMMIT`/`SNAPSHOT_SHA256`)이며 이 문서는
  리터럴 사본을 두지 않는다(변경 이력은 상단 날짜별 메모).
  `test_kor_travel_map_ops_contract.py`는
  provider ETL이 소비하는 ops 경로·인증·query·응답 schema 연결과 폐기 필드 부재를 고정한다.
  Admin feature 소비 필드/query 게이트와 M04 request queue 후보 계약은 같은 source revision을 사용한다.
  M05 provenance reader는 최상위 opaque `feature_id`와 별도 `feature_uuid`를 함께 읽어 M04 resolved
  reference 및 M05 manual/old UUID 양쪽에 각각 대조한다. user/service pin은 기존 artifact source를
  유지하며, 새 Map runtime image digest와 paired completion receipt는 별도 gate다.
- **계약 테스트**: `apps/api/tests/unit/test_kor_travel_map_contract.py` (CI `pytest tests/unit`에서 실행) —
  (1) user client 경로(`/v1/features/*`·`/v1/categories`·`/v1/public/*`) ⊆ 스냅샷 paths,
  (2) 매핑(`features.py`/`public.py`가 읽는 FeatureSummary/ClusterSummary/
  FeatureDetailResponse/WeatherCardData/WeatherMetricOut/CategorySummary/FeatureBatchData/
  BeachPublicView/FestivalPublicView/PublicMapMarkerLayerData 등) ⊆ 스냅샷 component schemas,
  (3) public beach 업무 query의 exact shape, weather 2경로의 query 계약(`/weather`는
  **query 없음** / `/weather/snapshot`은 `target_at`·`known_at` **둘 다 required** —
  `test_weather_snapshot_route_requires_the_bitemporal_query_pair`, §2.6b silent drift 재발
  방지선), 인증 `key` query 부재,
  (4) 공개 GET의 네 인증 방식과 일괄 조회의 서비스 토큰 전용 계약,
  (5) pinned SHA-256 및 표준 workspace sibling `kor-travel-map-*` 전체 파일 byte equality
  (sibling이 없는 CI에서는 pinned hash는 항상 실행, live equality만 skip —
  `PINVI_KOR_TRAVEL_MAP_OPENAPI_USER_PATH`로 override 가능),
  (6) **(T-VN-H07B) typed consumer contract** — `_CONSUMED_FIELD_CONTRACTS`가 **단일 정본**이며,
  Pinvi가 읽는 각 필드의 JSON type·format·enum·array item(type/`$ref`)·map value
  (`additionalProperties.$ref`)·required/nullable을 스냅샷 기준으로 고정한다. 존재 검사용
  `_SCHEMA_FIELDS`는 이 표에서 **파생**되므로 두 표가 어긋날 수 없다. 응답 컨테이너
  (`PublicFeatureListData`/`FeaturesNearbyData`/`FeatureSearchData`/`CategoriesData`/
  `FeatureBatchData`)의 item·map value `$ref`와 경로→컨테이너 link(`_ENDPOINT_DATA_SCHEMAS`)를
  함께 고정해 경로부터 필드까지 하나의 사슬로 묶는다. envelope `meta`의 `ClusterMeta.cluster_unit`·
  `PageMeta.next_cursor`/`total`도 client가 `data`로 re-projection해 소비하므로 함께 고정한다.
  `model_validate`로 객체 전체를 검증하는 `/v1/public/*`는
  `test_public_view_contracts_cover_every_validated_model_field`가 `app/schemas/public.py`
  모델의 `model_fields` ⊆ 계약을 강제한다(모델에 필드를 추가하면 타입 계약도 함께 적어야 통과).
- **Admin vendor 스냅샷**: `apps/api/tests/contract/kor-travel-map-openapi-admin.json` — 핀된 Map 커밋의
  `packages/kor-travel-map-api/openapi.json` 전체 파일(byte-exact; 커밋·SHA-256은
  `_kor_travel_map_snapshot_pin.py`가 소유).
  `test_kor_travel_map_admin_contract.py`가 Admin feature 목록/상세/weather의 path·AdminBFF security,
  query exact 집합, 응답 container `$ref`, 3축·state transition·curation·weather 소비 shape를 고정한다.
  feature request service gate는 별도 service vendor의 `ServiceToken`, UUID `Idempotency-Key`, request
  body/coordinate, 201 envelope와 failure policy를 검증한다. Admin provenance의 opaque ID/UUID 분리도
  별도 contract test로 고정한다. user pin은 #1029/#458, service pin은 #465의 exact artifact를 유지하며,
  새 Map runtime image와 paired live receipt를 확인하기 전에는 completion receipt를 허용하지 않는다.

  > **의도적 비대상**: consumer 쪽에서는 exact property 집합·`additionalProperties`를 고정하지
  > 않는다. producer(Map) 쪽 exact 고정은 T-VN-H07A(Map PR #814)가 소유하며, consumer가 이를
  > 중복 고정하면 Map의 무해한 additive 변경마다 Pinvi가 false-red가 된다(Map 0066의
  > `external_component_id` 추가가 실제 사례). 공개 curated 표면(`PublicCurated*`/
  > `PublicCuration*`)도 user client가 호출하지 않으므로 본 gate 대상이 아니다 — Pinvi의 실제
  > 큐레이션 runtime은 user profile 대상이 아니다. 별도 service OpenAPI provenance가
  > canonical collection/item snapshot 계약을 소유한다.

- **갱신 절차** (kor_travel_map 스펙 변경 시):
  1. 검토한 upstream exact commit에서 `cp ../kor-travel-map/packages/kor-travel-map-api/openapi.user.json
apps/api/tests/contract/kor-travel-map-openapi-user.json`
  2. `_UPSTREAM_COMMIT`과 `_SNAPSHOT_SHA256`을 같은 원본으로 갱신한다.
  3. `pytest apps/api/tests/unit/test_kor_travel_map_contract.py`를 실행한다.
  4. 실패하면 사라진/바뀐 경로·필드·타입·query/security를 `clients/kor_travel_map.py` +
     `features.py`/`public.py` 매핑 + `_CLIENT_PATHS`/`_CLIENT_QUERY_PARAMETERS`/
     `_CONSUMED_FIELD_CONTRACTS`에 맞춰 갱신(= kor_travel_map drift 대응 PR).
     `_SCHEMA_FIELDS`는 파생 집합이므로 직접 편집하지 않는다.
  5. Admin feature 계약이 바뀌면 같은 exact commit의 `openapi.json` 전체 파일을
     `kor-travel-map-openapi-admin.json`으로 교체하고, 단일 핀
     `tests/unit/_kor_travel_map_snapshot_pin.py`(commit/hash 소유)와
     `test_kor_travel_map_admin_contract.py`의 이중 핀 리터럴·소비 가정을 함께
     갱신한다. admin/ops 두 게이트 모두 이 핀 모듈에서 import하므로 다른 곳에
     리터럴 사본을 만들지 않는다.
  6. admin/full·service·user 스냅샷 중 하나라도 바뀌면 `python3 scripts/generate_m05_pair_contract.py --write`로
     `contracts/kor-travel-map-m05-pair-provenance-v1.json`을 재생성한다. Manager `rotate-pinned-pair`의
     preflight가 `map.<surface>.openapi_sha256`을 대상 Map revision의 원본 blob과 exact 대조하므로, 이 단계를
     빠뜨리면 `test_m05_pair_admin_and_full_are_bound_to_the_admin_vendor`·
     `test_the_generator_reproduces_the_committed_contract_exactly`가 빨갛고 회전도 거부된다
     (2026-10-12 t1013b 사례). 응답 description도 operation contract 다이제스트에 들어가므로
     "설명만 바뀐" Map 변경에도 이 단계가 필요하다.
- **codegen(선택)**: frontend `openapi-typescript` + Zod mirror는 미도입(후속). 백엔드는 본
  스냅샷 게이트로 충분(kor_travel_map 권고: 수기 httpx 유지).


### 관리자 읽기 연결 (#648/#651)

관리자 Feature 목록은 `GET /v1/service/admin-features?search_scope=feature`로 이름·주소·UUID/별칭 ID를
검색한다. 전용 Feature 읽기 token을 사용하며 원천 JSON 내용 검색은 하지 않는다. Map 기본 `all`은
기존 소비자 동작을 보존한다.

중복 검토 목록은 `GET /v1/ops/dedup-reviews`와 `ops:read` token·scope만 사용한다.
public service token·admin proxy secret·actor를 함께 전송하거나 자격 실패 시 fallback하지 않는다.
판정은 `PATCH /v1/admin/features/dedup-reviews/{id}`와 기존 관리자 BFF 정책을 따른다.
UUID 명령 키는 관리자·후보·전체 검토 입력으로 결정해 응답 유실 뒤에도 같은 명령을 재생한다.
Map actor는 인증 principal에서 파생하므로 deprecated `reviewed_by`는 전송하지 않는다.
감사에는 명령 키를 보존하며 Map 효과의 중복 실행을 성공 요청별 감사와 구분한다.
전체 필터는 Map 기본 pending과 구분하여 다섯 상태를 명시한다. 상류 401/403은 PinVi 503으로 전달하고 조회 실패 시
표는 오류·재시도를 보여 준다. 이전 후보·판정 UI나 0행 성공 표시로 장애를 가리지 않는다.

Map [PR #1445](https://github.com/digitie/kor-travel-map/pull/1445)의 머지 커밋 `b8f88c518aaeea76bcd6a0b31734838a775183f4`에서
full/service OpenAPI를 원본 bytes 그대로 갱신했다. 현재 서비스 핀과 M05 pair 계약도 함께 갱신하며,
실제 배포는 같은 Map/PinVi 쌍으로 진행해야 한다. 과거 운영 receipt는 변경하지 않는다. 운영 활성화 및 실제 데이터의
검색 지연·후보 조회는 Claude Code의 최종 prod 검증 항목이며 이번 WSL 검증과 구분한다.
