# 역 상세: 앞뒤 역 표시

`mobile-map-detail-polish.md` 9번의 2단계 가운데 앞뒤 역만 만든다. 이름만 보이고 누를 수 없다(아래 A).
라이브 확인은 transport가 노선 순서를 처음 수집한 뒤에 한다.

## 만들 것

지하철역 상세의 노선 전환 단추 아래, 방향 카드 위에 앞뒤 역 띠를 한 줄 넣는다.

- 가운데는 이 역, 왼쪽은 `previous`, 오른쪽은 `next`의 역 이름이다.
- 여행 장소 상세와 지도 상세가 같은 `StationTimetables`를 쓰므로 두 화면에 함께 들어간다.
- 고른 노선이 바뀌면 띠도 그 노선 것으로 바뀐다.

## 쓸 자료

transport `GET /v1/service/exports/rail-stations/{identity_key}/detail`(transport main 79e85f93, 계약은
`docs/service-rail-station-detail.md`의 "역 상세"). 새 수집이나 transport 변경은 필요 없다.

| 자료 | 이번에 쓰나 | 이유 |
|---|---|---|
| `routes[].previous`·`next` | 쓴다 | 시간표로 실제 이웃임을 확인한 구간만 `known`이다 |
| `routes[].stops`(노선 전체 역) | 쓰지 않는다 | 지선이 한 목록에 섞여 그대로 보이면 순서가 틀려 보인다 |
| `facilities` 5개(환승, 유실물, 안전발판, 스크린도어, 연결) | 쓰지 않는다 | 지금도 받을 수 있지만 화장실·승강기와 함께 탭 하나로 연다 |
| 노선 색 | 응답에 없음 | PinVi의 고정 목록으로 그린다(`packages/domain/src/railLineColor.ts`). 목록에 없으면 검은색이다 |

## 표시 규칙

| 응답 | 화면 |
|---|---|
| 양쪽 `known` | 양쪽 이름 |
| 한쪽만 `known` | 그쪽 이름만. 다른 쪽은 비운다 |
| 양쪽 모두 `known`이 아님, 또는 `routes.status`가 `stored`가 아님 | 띠를 그리지 않는다 |
| 404, 503, 꺼짐 | 띠를 그리지 않는다. 다시 시도 단추도 두지 않는다. 시간표는 그대로 보인다 |

- 빈 쪽에 "종점"이나 "자료 없음"을 쓰지 않는다. `list_end`는 순환선의 이음매일 수도 있다(2호선 시청·을지로입구).
- `previous`·`next`는 원천 순번의 앞뒤일 뿐 상행·하행이 아니다. 방향 카드에 "○○ 방면"을 붙이는 데 쓰지 않는다.
- `교대(법원.검찰청)`처럼 괄호가 있으면 띠에는 `교대`만, 화면 낭독기에는 전체 이름을 준다.
- 한 역에 `routes`가 둘 이상이면 이웃을 아는 것마다 한 줄씩 그리고 `route_name`을 붙인다.
- 지선이 갈라지는 자리(신도림, 성수, 구로, 강동, 가좌 부근)는 `routes`가 나뉘지 않고 `branched`로 온다. 그쪽은 비우고, 양쪽 다 그러면 띠를 그리지 않는다.
- `stale`(14일 초과)이어도 그대로 보인다. 역 순서는 거의 바뀌지 않는다.
- 불러오는 동안 한 줄 높이를 비워 두지 않는다. 방향 카드와 같은 때에 그려 카드가 밀리지 않게 한다. 시간표가 먼저 오면 0.5초까지
  기다린다. 그보다 늦으면 카드만 그리고, 그 노선을 보는 동안은 띠를 넣지 않는다. 노선을 바꾸거나 상세를 다시 열면 다시 함께 그린다.
- 이름이 길거나 글자를 키워 넘치면 자르지 않고 줄을 바꾼다. 가운데 칸은 띠 너비의 48%까지다.

## 서버와 client

- `GET /transport/rail-stations/detail?identity_key=`를 더한다. 키 검사와 일반철도 거르기는 `/rail-stations/timetable`의 것을 함께 쓴다.
- 시간표와 합치지 않는다. 시간표는 1분마다 다시 부르고 역 순서는 일주일에 한 번 바뀐다. 한쪽 실패가 다른 쪽을 지우지도 않는다.
- 응답은 화면이 쓰는 것만 낸다: `identity_key`, `station_name`, `status`, `stale`, `collected_at`, `source_name`,
  `routes[]`(`route_code`, `route_name`, `previous`, `next`). 이웃은 `status`, `station_name`, `identity_key`다.
- 404는 `RAIL_STATION_DETAIL_UNAVAILABLE`, reason은 `station_not_found`·`detail_unsupported`. 503은 시간표와 같다.
- client는 시간표와 다른 lane(`rail_detail`)을 쓴다. PinVi worker 안에서는 역 상세가 느리거나 실패해도 시간표의 자리와
  회로를 쓰지 않는다. transport gateway의 상세 경로 동시 상한은 두 요청이 함께 쓴다.
- client가 앞뒤 역만 뽑아 확인한 뒤 1시간 보관한다. `status`가 `stored`가 아니면 첫 수집 뒤 곧 보이게 5분만 둔다. 404·503과 계약이
  어긋난 응답(요청한 역과 `identity_key`가 다른 것 포함)은 보관하지 않는다. 다음 호출에서 바로 회복한다.
- 웹은 상세를 열 때 노선마다 한 번만 부른다.
- 새 설정은 없다. 카드의 `station_timetable_available`과 노선의 `timetable_supported`를 그대로 쓴다.
- code 없는 404는 인증 실패 경보로 이어진다. PinVi 배포 전에 운영 transport에 이 경로가 있는지 확인한다.

## 이웃 역으로 이동

시안의 화살표는 이웃 역 상세로 옮겨 가는 모습이다. 지금은 만들 수 없다. transport는 이웃 역의 `identity_key`를 주지만, Map 공개 API에는 이 키로
Feature를 찾는 방법이 없다.

| 방법 | 장단점 |
|---|---|
| A. 이름만 보인다 | Map 변경이 없다. 화살표를 그리지 않아 누를 수 있어 보이지 않게 한다 |
| B. Map에 철도역 키로 Feature를 찾는 조회를 더한다 | 정확하고 한 번에 찾는다. Map PR과 색인, 계약 갱신이 필요하다 |
| C. PinVi가 이름으로 검색하고 상세의 키로 확인한다 | Map 변경은 없지만 요청이 여러 번이고, 이름이 다르면 놓친다 |

**이번에는 A로 한다.** B는 소유자 승인 뒤 다음 PR로 한다. B를 할 때 뒤로 가기가 이전 역으로 갈지 상세를 닫을지도 함께 정한다.

## 순서와 확인

1. transport를 먼저 배포하고, 첫 수집 뒤 노선이 `stored`인지 본다. 그 전에는 띠가 보이지 않는다.
2. PinVi API, schema, client, 화면을 한 PR로 만든다. OpenAPI와 `docs/integrations/kor-travel-transport.md` §3.3도 고친다.
3. 시험
   - API: 키 인코딩, 일반철도 거르기, 404·503, 캐시 시간, 다섯 이웃 상태
   - 화면: 양쪽·한쪽·없음, 괄호 이름, 320px·글자 200%에서 이름이 잘리지 않음, 노선 전환, 상세 실패 때 시간표 유지, 카드가 밀리지 않음
   - 라이브(배포 뒤): 강남(양쪽), 신도림(지선), 구산(미확인), 부산 1호선 역 하나

## 뒤로 미루는 것

- 시설과 교통약자 탭: KRIC 편의정보 이용 승인과 transport 수집 뒤
- 이웃 역으로 이동(위 B), 모바일 앱
