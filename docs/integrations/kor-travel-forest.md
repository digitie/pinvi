# kor-travel-forest 연동

숲·산 장소를 PinVi 서버가 kor-travel-forest에서 직접 읽는다([ADR-088](../decisions.md)). 코드는 `apps/api/app/clients/kor_travel_forest.py`(호출)와
`apps/api/app/services/forest_places.py`(Map 모양으로 바꾸고 합치기)에 있다.

## 1. 설정

| 환경변수                                | 뜻                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `PINVI_KOR_TRAVEL_FOREST_BASE_URL`      | forest API 주소                                                                                |
| `PINVI_KOR_TRAVEL_FOREST_SERVICE_TOKEN` | forest의 `FOREST_SERVICE_EXPORT_TOKEN`과 같은 값. 32자 이상이고 다른 서비스 토큰과 달라야 한다 |
| `PINVI_LANDSLIDE_NOTICE_ENABLED`        | 산사태 예보 안내를 켠다. 기본은 `false`다. 켜는 순서는 6절에 있다                              |

주소와 토큰 가운데 하나라도 비면 꺼지고 Map만 쓴다. 하나만 있으면 `kor_travel_forest.half_configured` 경고를 남긴다. 토큰이 32자보다 짧거나 다른 서비스 토큰과 같으면 API가 뜨지
않는다. 켜졌는지는 API 시작 로그의 `kor_travel_forest.ready`로 본다(꺼졌으면 `kor_travel_forest.disabled`).

### 배포 순서

1. forest를 배포하고 Map 번호를 모두 이어받는다.
2. Manager에서 주소와 토큰을 넣는다.
3. PinVi API를 배포하고 시작 로그를 본다. `kor_travel_forest.disabled`면 Manager 문서 `docs/docker-management.md` 7.3대로 `pinvi-api`를 `recreate`한다.
4. PinVi 웹을 배포한다.
5. 화면에서 확인한다. forest에만 있는 장소도 하나 열어 본다.
6. Map에서 숲·산을 지운다. 조건은 5절에 있다.

### 되돌리기

- **Map에서 지우기 전:** 주소와 토큰을 둘 다 비우고 `pinvi-api`를 같은 방법으로 다시 만든다(`recreate`). Map 값으로 보인다. forest가 새로 만든 번호는 Map에 없어, 그 번호를 담은 여행에는 "장소 정보 사용 불가"로 나온다.
- **Map에서 지운 뒤:** 주소와 토큰을 비우거나 forest를 읽지 않던 이미지로 내리면 숲·산이 지도, 검색, 상세, 여행에서 사라진다. 이때는 forest를 켠 채로 고친다.

## 2. 부르는 조회

| 경로                                                                     | 쓰는 곳                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `/v1/service/exports/places/batch`                                       | 저장된 여행, 장소 상세, 일정 장소 정보                                                                       |
| `/v1/service/exports/places/search`                                      | 통합 검색, MCP `search_features`                                                                             |
| `/v1/service/exports/places`                                             | 지도에서 장소를 하나씩 보여 주는 확대(줌 14부터), 추천여행지 보기, `/features/nearby`, 추천 여행의 주변 추천 |
| `/v1/service/exports/places/containing`                                  | 상세의 "국립공원 안" 표시                                                                                    |
| `/v1/service/exports/places/lists/{list_id}`                             | 추천 여행 가져오기와 새로고침(관리자)                                                                        |
| `/v1/service/exports/places/{place_id}`                                  | 산사태 예보가 있을 때 등산로의 선                                                                            |
| `/v1/service/exports/source-features/krforest_landslide_forecast_issues` | 산사태 예보. 서버가 5분마다 읽는다                                                                           |

`apps/api/tests/contract/kor-travel-forest-openapi.json`은 forest `docs/openapi.json`에서 이 일곱 경로와 모델만 옮긴 것이다. forest 계약이 바뀌면 다시 옮기고
`tests/unit/test_forest_places.py`, `tests/unit/test_landslide_notices.py`, `tests/unit/test_curation_forest_items.py`를 돌린다.

## 3. 두 곳의 값을 합치는 규칙

장소 번호는 두 곳이 같다. forest가 Map 번호를 이어받았고, forest가 새로 만든 번호는 Map에 없다. 여행 항목이 옛 글자 번호(`f_…`)로 저장돼 있으면 함께 저장된
`feature_uuid`로 묻는다.

| 화면            | 규칙                                                                                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 상세            | 이름, 위치, 주소, 연락처, 이용 안내, 길이·시간은 forest 값. 관광사진은 forest 것을 쓰고 위키백과는 Map 것을 남긴다. 추천 명단은 둘을 합친다. Map의 답은 1초까지만 기다린다 |
| 저장된 여행     | forest에 먼저 묻고, 숲·산이 아닌 번호만 Map에 묻는다                                                                                                                       |
| 검색            | 함께 묻는다. Map 순서는 그대로 두고, forest에만 있는 곳을 이름이 맞는 정도에 따라 끼운다                                                                                   |
| 지도            | 같은 번호는 forest 값으로 바꾸고 없는 곳은 더한다. 고른 분류를 똑같이 적용한다                                                                                             |
| 추천여행지 보기 | 명단은 Map과 forest를 함께 읽는다. "숲"은 forest의 휴양림·수목원·산림복지만 보이고, forest가 답하지 않으면 Map에 묻는다. 어느 확대에서나 하나씩 보인다                     |
| 속한 구역       | 국립공원과 보호지역은 forest, 위험지역은 Map. 번호나 이름이 같으면 한 번만 보인다                                                                                          |

### 같은 곳의 다른 자료

휴양림 하나가 관광공사, 고캠핑, 무장애 여행지 자료로 Map에 따로 있기도 하다. forest가 확인한 짝을 `map_place_ids`로 준다. 이름과 거리로 짐작해
합치지 않는다.

- 지도, 검색, 가까운 장소, 추천에는 숲·산 장소 하나만 나온다. 자리는 둘 가운데 앞쪽이다. 같은 응답에 숲·산 장소가 없으면(forest 장애, 분류 조건) Map 장소가 그대로
  나온다.
- 숲·산 장소의 상세에는 짝이 된 Map 장소의 사진, 소개, 이용시간·휴무, 무장애 시설, 예약을 이어 붙인다. 출처는 자료마다 적는다. 이미 있는 항목은 빼고 관광공사,
  고캠핑, 나머지 순서로 채운다. 코드는 `services/same_places.py`다.
- 1초 안에 오지 않은 짝은 빼고 보이며 `degraded_providers`에 `same_places`를 넣는다.
- 저장된 여행과 직접 연 주소는 어느 번호든 그대로 열린다. Map 번호로 열면 그 자료만 보인다.
- 산림청의 두 자료(휴양림, 수목원)에 함께 있는 곳은 forest가 지도와 검색에 대표 하나만 준다(forest #58). 다른 번호로 읽으면
  `attributes.duplicate_of.place_id`가 대표의 번호이고, 대표의 `map_place_ids`에 그 번호가 들어 있다. 여행 조회는 저장된 번호를 바꾸지 않고
  같은 곳의 번호를 `same_feature_ids`로 함께 준다. 웹과 앱은 그 번호의 표시를 이미 담은 곳으로 보고 지도에 겹쳐 그리지 않는다. #58이 없는
  forest에서는 이 칸이 없어 지금과 같다.
- 지도 범위 조회의 표시도 자기가 대신하는 번호(`map_place_ids`)를 `same_feature_ids`로 준다. 관광공사나 고캠핑 번호로 담은 곳 옆에 숲·산 표시가 또
  나오지 않는다. 지도가 이미 받은 값만 쓰므로 새로 묻지 않는다.
- 대표의 `attributes.also_listed`에 있는 이름도 검색 순위에서는 이름이 맞은 것으로 친다. 화면에는 대표의 이름만 나온다.
- 추천 여행을 다시 가져올 때 항목의 번호가 대표로 바뀌어도, 사용자가 이미 복사한 여행은 바뀌지 않는다.
- 한쪽만 야영장이면(휴양림과 그 안의 야영장) 이용시간, 휴무, 휴장은 야영장만의 것이다. 안내에 `hours_apply=false`를 달아 상세에는 출처와 함께 보이고, 작은 카드와
  여행 목록에는 쓰지 않는다. 휴장 표시도 하지 않는다.
- 짝은 상세 하나가 한 번에 둘씩 읽는다. 자리와 회로는 다른 상세와 따로다.

### 추천 여행 가져오기

한 추천 명단이 두 곳에 나뉘어 있다. 숲·산 장소는 forest에, 나머지는 Map에 있고 명단 번호, 항목 번호, 순서가 같다. 코드는 `services/curation_forest_items.py`다.

- Map에 있는 항목은 Map 값을 쓰고, Map에 없는 항목만 forest에서 더한다. 항목 번호가 같아, Map에서 지운 뒤 새로고침해도 추천 여행의 같은 장소로 남는다.
- 은퇴한 장소는 뺀다.
- forest가 답하지 않거나, 명단 조회가 없는 옛 forest이거나, forest에 명단을 아직 넣지 않았으면 가져오기가 503(`CURATION_FOREST_LIST_UNAVAILABLE`)으로 멈추고 아무것도 바뀌지
  않는다. forest를 읽어 만든 추천 여행은 forest 설정이 비어 있거나 forest가 그 명단을 모른다고 해도 같다. 숲·산을 뺀 채 고치지 않기 위해서다.
- 더한 항목 수는 `source_forest_item_count`에, 읽은 명단의 해시는 `source_forest_items_hash`에 적는다. 명단이 바뀌면 Map이 그대로여도 다시 만든다.

명단 조회가 있는 forest를 먼저 배포하고 명단을 넣은 뒤 PinVi를 배포한다. 순서가 바뀌면 그동안 가져오기만 503이다.

forest 명단을 읽지 않던 이미지로 되돌려도 DB는 그대로 둔다. 이미 가져온 추천 여행은 숲·산까지 그대로 보이고 여행에 담을 수 있다. forest 명단을 읽어 만든 추천 여행의 새로고침은 409로 거절되어 숲·산 장소가 지워지지
않는다. 그동안 처음 가져온 추천 여행에는 숲·산이 빠진다. 새 이미지로 돌아온 뒤 새로고침하면 채워진다.

원천에서 사라진 장소는 forest가 마지막 내용과 확인한 날을 준다. 상세는 `closed_on`과 "종료된 장소입니다"를 보이고, 여행 항목은 `retired`다.
옛 기록만 빠지고 같은 곳의 다른 기록이 남아 있으면(`attributes.duplicate_of`) 그 기록을 한 번 더 읽어 내용을 보이고 사라진 곳으로 보지 않는다. 저장된 번호는 그대로다. 남은 기록도 빠졌으면 옛 기록의 마지막 내용과 종료를 보인다.
남은 기록을 읽지 못한 것뿐이면 옛 기록의 내용을 보이되 종료로 단정하지 않는다. 여행 항목은 `unverified`("최신 상태 확인 실패")이고 상세에는 종료 안내를 내지 않는다.

추천 명단의 출처는 상세의 `collection_sources`로 준다. 명단 이름 아래에 적는다.

날씨는 장소 번호가 아니라 좌표로 묻는다. forest 장소도 상세, 지도의 작은 카드, 저장된 여행에서 그대로 나온다.

숲길 지점과 전국 주요 봉우리 코스는 forest에 있어도 화면에 내지 않는다. 화면에 내는 자료 이름은 `forest_places.py`에 적혀 있다.

## 4. forest가 느리거나 멈출 때

- 한 번에 1.5초, 여행 하나의 번호를 모두 묻는 데 2초까지 기다린다. 다시 시도하지 않는다. 잇따라 실패하면 차단 장치가 잠시 막는다. 번호 조회,
  지도·검색, 산사태 안내는 자리(4개씩)와 차단 장치가 따로다. 지도나 산사태 조회가 느려도 상세와 여행은 열린다. 모두 Map과도 따로다.
- 찾은 장소는 5분, 숲·산이 아닌 번호는 30분 기억한다. 묻지 못하면 기억한 값을 쓴다. 100곳씩 나눠 묻고 묶음마다 기억하므로, 긴 여행을 다시 열면
  남은 것만 묻는다.
- 상세와 여행은 Map 값으로 보인다. Map이 그 번호를 모르면 상세는 503, 여행 항목은 `unverified`(저장된 정보)다. 404나 `missing`으로 단정하지 않는다.
- 검색은 Map 결과를 보이고 `degraded_sources`에 `features`를 넣는다. 지도와 추천여행지 보기도 같다. 웹은 이런 지도 응답을 기억하지 않고 다음에 다시
  묻는다. 가까운 장소, 추천 여행의 주변 추천, 속한 구역은 Map 결과만 보인다.
- 지도에서 forest가 상한(500곳)까지만 주면 응답의 `truncated`가 참이다.
- 반대로 Map이 멈춰도 숲·산 장소의 상세, 저장된 여행, 검색은 보인다. 지도는 503이다.
- 토큰이 틀리면 forest는 404를 준다. 1분 동안 다시 부르지 않고 `kor_travel_forest.access_refused`를 남긴다.

## 5. Map에서 숲·산을 지우기 전에

지금은 두 곳에 같은 자료가 있어 아래가 빠져도 화면이 그대로다. Map에서 지우면 드러난다.

1. forest가 운영에서 켜져 있다. 시작 로그에 `kor_travel_forest.ready`가 있고, forest에만 있는 장소가 실제로 열린다.
2. 저장된 숲·산 번호가 모두 forest에 있다. 지우기 직전에 다시 센다.
3. 옛 글자 번호가 남아 있지 않다. 지우기 직전에 `trip_day_pois`, `curated_plan_pois`, `feature_suggestions`, `poi_research_requests`에서 UUID가 아닌 번호를 센다. 여행이나
   추천 여행에 `feature_uuid`가 빈 행이 있으면 Map이 옛 번호를 풀 수 있는 동안 `python -m app.commands.feature_uuid_cutover`로 채운다(`--dry-run` 먼저). Map에서 지우면
   풀 곳이 없다.
4. 산림청 등산로와 둘레길의 Map 번호를 forest가 이어받는다. 그 전에 지우면 저장된 여행의 등산로가 없는 장소가 된다.
5. forest 명단을 읽는 가져오기(3절)가 아직 배포되지 않았으면, `curated_trip_plans`, `curated_plan_pois`, `ktm_curation_import_receipts`가 모두 0건이다. 지우기 직전에 다시 세고, 있으면
   멈추고 그 배포를 먼저 한다. 지운 뒤 그 배포까지는 추천 여행을 가져오지 않는다. 숲·산이 빠진 채로 들어온다.
6. 운영 forest에 추천 명단, 관광사진, 같은 곳 번호를 넣고 화면에서 확인한다. Map의 것은 장소와 함께 사라진다. 위키백과 소개가 붙은 숲·산 장소는 없다.

아래는 고치지 않고 지운다.

- 넓게 줄인 지도의 묶음 수는 Map이 센다. 전국 합계에서 숲·산이 덜 세지고, 확대하면 모두 나온다.
- 지도의 경로와 경계 도형(`include_geometry`)에는 숲·산이 나오지 않는다. 지금 쓰는 화면이 없다.
- 옛 글자 번호를 직접 적은 장소 주소는 열리지 않는다. 공유 링크는 여행을 여는 것이라 영향이 없다.

아래는 지운 뒤에도 Map만 읽는다.

- 관리 화면의 장소 목록과 상세: 숲·산은 forest 관리 화면에서 본다.
- 장소 수정·폐쇄 제안: 접수는 되지만 Map으로 보내면 "대상 feature를 찾을 수 없습니다"가 된다. 거절로 처리하고 forest에서 고친다.
- AI 조사 요청: 숲·산은 실패로 끝난다. 장소를 여행에 담는 것은 그대로 된다.

## 6. 산사태 예보 안내 켜기

등산로, 휴양림, 야영장, 국립공원 대피소, 수목원의 상세에 그 시군구에 발효 중인 산사태 예보를 보인다. 규칙은 [설계](../design/landslide-notice.md)에 있다.
꺼져 있으면 forest의 예보와 geo를 부르지 않고 화면에도 나오지 않는다.

forest의 산사태 수집이 한 번도 성공하지 않았을 때 켜면 대상 장소마다 "산사태 정보를 확인하지 못했습니다."가 나온다. 그래서 순서를 지킨다.

1. PinVi를 끈 채로 배포한다. 운영 구성에 `PINVI_LANDSLIDE_NOTICE_ENABLED`가 `pinvi-api`로 전달되는지 확인한다.
2. forest에서 `landslide_forecast_collection_job`이 성공하고 일정이 켜졌는지 확인한다. 0건도 성공이다.
3. `PINVI_LANDSLIDE_NOTICE_ENABLED=true`로 바꾸고 1절 배포 순서 3번과 같은 방법으로 `pinvi-api`를 다시 만든다(`recreate`). 웹은 다시 띄우지 않아도 된다.
4. API 로그에서 `landslide.read`를 확인한다. `rows`는 받은 예보, `in_effect`는 지금 발효 중인 것, `unread`는 읽지 못한 것의 수다.
5. 등산로 하나를 연다. 발효 중인 것이 없으면 아무것도 보이지 않아야 한다. "확인하지 못했습니다"가 나오면 아래를 본다.

| 로그                              | 뜻                                                                                                                                      |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `landslide.read_failed`           | forest에서 읽지 못했다. `code`가 `EXPORT_NO_HISTORY`면 첫 수집 전, `EXPORT_SOURCE_NOT_CURRENT`면 수집이 밀린 것이다. 1분 뒤 다시 읽는다 |
| `landslide.forest_not_configured` | forest 주소나 토큰이 비어 켜지지 않았다                                                                                                 |
| `landslide.region_slow`           | geo가 늦어 장소의 시군구를 제때 찾지 못했다. 뒤에서 마저 찾고 다음에 쓴다                                                               |

되돌릴 때는 `false`로 바꾸고 같은 방법으로 `pinvi-api`를 다시 만든다.
