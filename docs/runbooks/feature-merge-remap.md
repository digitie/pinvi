# Map이 중복 장소를 합친 뒤 PinVi 장소 참조 옮기기

Map은 중복 장소를 합치면서 내린 장소를 `retired`라고만 답한다. PinVi에 저장된 여행이 그 장소를 가리키면 화면에 종료된
장소로 보인다. 이 안내서는 Map이 낸 옛→새 UUID 짝 파일로 PinVi 참조를 옮기고, 그 기록으로 되돌리는 방법이다. 명령은
`python -m app.commands.feature_merge_remap`이고, 옮기는 규칙은 [휴게소 재매핑](rest-area-identity-remap.md)과 같다.

순서: Map 합치기 → Map 짝 파일 내보내기 → PinVi 미리보기 → PinVi 옮기기. 되돌릴 때는 Map 되돌리기 → PinVi 되돌리기다.

## 1. 무엇을 옮기나

| 저장 위치 | 옮기나 | 까닭 |
| --- | --- | --- |
| `trip_day_pois.feature_id`, `feature_uuid`(지우지 않은 행, 휴지통의 여행 포함) | 옮긴다 | 이용자 여행의 장소 참조 |
| `curated_plan_pois`(큐레이션 영수증이 없는 행) | 옮긴다 | 관리자가 만든 추천 여행 |
| `curated_plan_pois`(큐레이션 영수증에 묶인 행) | 안 옮긴다(`curation_bound`로 센다) | 외래 키가 영수증의 UUID와 묶는다. Map이 큐레이션 항목을 옮긴 뒤 다시 가져오면 새 UUID가 된다 |
| `feature_suggestions` | 안 옮긴다(`feature_suggestion_refs`로 센다) | 끝난 제안은 기록이고, 진행 중 제안은 사람이 본다 |
| `trip_day_pois.feature_snapshot`, `trip_poi_place_details` | 안 옮긴다 | 담을 때의 사본이고 장소 번호가 없다. 영업 정보는 "다시 읽어오기"로 새 장소에서 받는다 |
| `poi_research_requests` | 안 옮긴다 | 장소별 요청 기록이다. 새 장소는 필요할 때 따로 요청한다 |
| `weather_location_links`, 프로세스의 장소 캐시 | 안 옮긴다 | 캐시다. 새 장소를 처음 볼 때 채운다 |
| `ktm_curation_import_receipt_items`, `ktm_curation_cutover_*`, `ktm_feature_reference_reconciliation_*`, `admin_audit_log`, `content_moderation_actions` | 안 옮긴다 | 바꾸지 않는 기록 |
| 댓글, 첨부, 공유 링크, 알림 | 해당 없음 | 여행이나 여행 장소의 번호만 가진다 |
| `external_ref`, `users.map_recommendations`, `trip_day_pois.cache_target_*` | 해당 없음 | 외부 제공자의 번호, 고른 추천 종류, 좌표뿐이다 |

장소 참조와 `version`, 끊긴 연결 표시(`feature_link_broken_at`)만 바뀐다. 이름, 메모, 차례, 날짜는 그대로다. 한 여행에 옛
장소와 새 장소가 함께 있거나 옛 장소 둘이 같은 새 장소로 모이면 항목을 합치지 않고 둘 다 남긴다. `feature_uuid`가 비고
`feature_id`가 `f_*`인 옛 행은 짝으로 가릴 수 없어 대상이 아니다.

## 2. 짝 파일

```json
{
  "format": "kor-travel-map.feature-merge-pairs.v1",
  "generated_at": "2026-12-25T12:00:00Z",
  "plan_sha256": "<소문자 SHA-256>",
  "pair_count": 1,
  "pairs_sha256": "<소문자 SHA-256>",
  "pairs": [{"old_feature_uuid": "…", "new_feature_uuid": "…"}]
}
```

`pairs`는 옛 UUID 차례이고 `pairs_sha256`은 짝마다 `<옛>\t<새>\n`을 이은 UTF-8 글의 SHA-256이다. 이름이 더 있거나 빠지면,
수나 SHA-256이 다르면, 옛 UUID가 두 번 나오면, 새 UUID가 옛 목록에도 있으면 거부한다. 짝 파일은 저장소에 넣지 않는다.

## 3. 옮기기

```sh
docker cp pairs.json <pinvi-api-container>:/tmp/pairs.json
# 미리보기
docker exec <pinvi-api-container> python -m app.commands.feature_merge_remap --pairs /tmp/pairs.json
# 옮기기
docker exec <pinvi-api-container> python -m app.commands.feature_merge_remap --pairs /tmp/pairs.json --apply \
  --expect-pairs <pair_count> --expect-sha256 <pairs_sha256> \
  --actor-user-id <관리자 UUID> --access-reason "<사유>"
```

기대값은 Map이 따로 알려 준 값을 넣는다. 다르면 DB에 닿기 전에 종료 코드 2로 멈춘다. 모두 한 transaction이라 도중에
실패하면 아무것도 바뀌지 않는다. 출력의 `request_id`를 적어 둔다. 다시 미리보기를 돌려 `remappable`이 0인지 본다. 0이
아니면 그사이 여행을 복사한 것이니 같은 명령을 한 번 더 돌린다. 그때는 `request_id`도 하나 더 생긴다.

## 4. 되돌리기

```sh
docker exec <pinvi-api-container> python -m app.commands.feature_merge_remap --rollback <request_id>
docker exec <pinvi-api-container> python -m app.commands.feature_merge_remap --rollback <request_id> --apply \
  --expect-rows <recorded_rows> --actor-user-id <관리자 UUID> --access-reason "<사유>"
```

옮길 때 남긴 감사 기록의 앞 값만 쓴다. 처음부터 새 장소를 가리키던 항목은 기록이 없어 그대로다. 나머지는 이렇게 센다.

| 이름 | 뜻 | 되돌리나 |
| --- | --- | --- |
| `restorable` | 옮긴 뒤 그대로다 | 되돌린다 |
| `edited` | 장소는 그대로인데 메모, 차례 등을 고쳤다 | 장소 참조만 되돌린다. 고친 내용은 그대로다 |
| `moved_on` | 다른 장소로 바뀌었다 | 그대로 둔다 |
| `deleted` | 지웠다 | 그대로 둔다 |
| `already_restored` | 이미 앞 값이다 | 할 일이 없다 |

그대로 둔 항목은 `skipped`에 표 종류와 번호로 나온다. 되돌린 행도 감사 기록(`feature.merge_remap_rollback`)에 남는다.
옮기기를 두 번 돌렸으면 `request_id`마다 되돌린다. **나중에 옮긴 것부터** 되돌린다. A를 B로, 이어서 B를 C로 옮겼으면 먼저 것부터
되돌릴 때 모두 `moved_on`으로 남고 아무것도 바뀌지 않는다.

되돌릴 항목이 하나도 없으면 결과 뒤에 까닭을 알리고 종료 코드 3으로 끝난다. 일부만 되돌렸으면 0이므로 `skipped`가
비었는지 꼭 본다. 순서는 명령이 막지 않는다. 순서가 틀렸으면 나중 것을 되돌린 뒤 먼저 것을 다시 실행한다.

**PinVi 이미지도 되돌릴 때는 장소 참조를 먼저 되돌린다.** 이전 이미지에는 이 명령이 없다.
