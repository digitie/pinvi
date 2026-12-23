# kor-travel-forest 연동

숲·산 장소를 PinVi 서버가 kor-travel-forest에서 직접 읽는다([ADR-088](../decisions.md)). 코드는 `apps/api/app/clients/kor_travel_forest.py`(호출)와
`apps/api/app/services/forest_places.py`(Map 모양으로 바꾸고 합치기)에 있다.

## 1. 설정

| 환경변수 | 뜻 |
|---|---|
| `PINVI_KOR_TRAVEL_FOREST_BASE_URL` | forest API 주소 |
| `PINVI_KOR_TRAVEL_FOREST_SERVICE_TOKEN` | forest의 `FOREST_SERVICE_EXPORT_TOKEN`과 같은 값. 32자 이상이고 다른 서비스 토큰과 달라야 한다 |

둘 중 하나라도 비면 꺼지고 Map만 쓴다. 되돌릴 때도 주소를 비우고 API를 다시 띄우면 된다. forest를 먼저 배포하고 켠다.

## 2. 부르는 조회

| 경로 | 쓰는 곳 |
|---|---|
| `/v1/service/exports/places/batch` | 저장된 여행, 장소 상세, 일정 장소 정보 |
| `/v1/service/exports/places/search` | 통합 검색, MCP `search_features` |
| `/v1/service/exports/places` | 지도에서 장소를 하나씩 보여 주는 확대(줌 14부터) |
| `/v1/service/exports/places/containing` | 상세의 "국립공원 안" 표시 |

`apps/api/tests/contract/kor-travel-forest-openapi.json`은 forest `docs/openapi.json`에서 이 네 경로와 모델만 옮긴 것이다. forest 계약이 바뀌면 다시 옮기고
`tests/unit/test_forest_places.py`를 돌린다.

## 3. 두 곳의 값을 합치는 규칙

장소 번호는 두 곳이 같다. forest가 Map 번호를 이어받았고, forest가 새로 만든 번호는 Map에 없다.

| 화면 | 규칙 |
|---|---|
| 상세 | 이름, 위치, 주소, 연락처, 이용 안내, 길이·시간은 forest 값. 관광사진, 위키백과, 추천 명단처럼 Map에만 있는 것은 남긴다. Map의 답은 1초까지만 기다린다 |
| 저장된 여행 | forest에 먼저 묻고, 숲·산이 아닌 번호만 Map에 묻는다 |
| 검색 | 함께 묻는다. Map 순서는 그대로 두고, forest에만 있는 곳을 이름이 맞는 정도에 따라 끼운다 |
| 지도 | 같은 번호는 forest 값으로 바꾸고 없는 곳은 더한다. 고른 분류를 똑같이 적용한다. 추천여행지 보기에는 더하지 않는다 |
| 속한 구역 | 국립공원과 보호지역은 forest, 위험지역은 Map. 번호나 이름이 같으면 한 번만 보인다 |

원천에서 사라진 장소는 forest가 마지막 내용과 확인한 날을 준다. 상세는 `closed_on`과 "종료된 장소입니다"를 보이고, 여행 항목은 `retired`다.

숲길 지점과 전국 주요 봉우리 코스는 forest에 있어도 화면에 내지 않는다. 화면에 내는 자료 이름은 `forest_places.py`에 적혀 있다.

## 4. forest가 느리거나 멈출 때

- 한 번에 1.5초, 여행 하나의 번호를 모두 묻는 데 2초까지 기다린다. 다시 시도하지 않는다. 동시에 6개까지 부르고, 잇따라 실패하면 차단 장치가 잠시 막는다. 모두 Map과 따로다.
- 찾은 장소는 5분, 숲·산이 아닌 번호는 30분 기억한다. 묻지 못하면 기억한 값을 쓴다.
- 상세와 여행은 Map 값으로 보인다. Map이 그 번호를 모르면 상세는 503, 여행 항목은 `unverified`(저장된 정보)다. 404나 `missing`으로 단정하지 않는다.
- 검색은 Map 결과를 보이고 `degraded_sources`에 `features`를 넣는다. 지도와 속한 구역은 Map 결과만 보인다.
- 반대로 Map이 멈춰도 숲·산 장소의 상세, 저장된 여행, 검색은 보인다. 지도는 503이다.
- 토큰이 틀리면 forest는 404를 준다. 1분 동안 다시 부르지 않고 `kor_travel_forest.access_refused`를 남긴다.

## 5. Map에서 숲·산을 지우기 전에

지금은 두 곳에 같은 자료가 있어 아래가 빠져도 화면이 그대로다. Map에서 지우면 드러난다.

1. 산림청 등산로와 둘레길의 Map 번호를 forest가 이어받는다. 그 전에 지우면 저장된 여행의 등산로가 없는 장소가 된다.
2. 관광사진과 추천 명단을 어디서 받을지 정한다. Map의 장소에 붙어 있어 함께 사라진다. 위키백과 소개가 붙은 숲·산 장소는 없다.

아래는 고치지 않고 지운다.

- 넓게 줄인 지도의 묶음 수는 Map이 센다. 전국 합계에서 약 1,100곳이 덜 세지고, 확대하면 모두 나온다.
- 지도의 경로와 경계 도형(`include_geometry`), 좌표로 찾는 `/features/nearby`에는 숲·산이 나오지 않는다. 지금 쓰는 화면이 없다.
