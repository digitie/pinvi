# 휴게소 정체 변화 뒤 PinVi POI 재매핑 (Map ADR-136)

Map transport#324 배포 뒤 Map PG 휴게소 적재가 옛 휴게소(`이름::::`, 215건)를 퇴역시키고 새 휴게소(`이름::노선::방향`)를
**새 UUID**로 만든다. Map에는 redirect 장치가 없어서 PinVi에 저장된 옛 UUID는 batch 해석에서 `retired`가 되고 여행 화면에
"종료·삭제된 장소"로 보인다. 이 runbook은 Map이 낸 모호하지 않은 옛→새 UUID 짝으로 PinVi 참조를 옮긴다.

정본 순서는 Map `docs/etl/rest-area-fuel-link.md` §5 "배포 순서"다. PinVi 단계는 그 **4a(Map 큐레이션 항목 옮기기) 뒤,
5(확인) 안**에 온다 — 5의 "UUID 짝을 PinVi POI 재매핑에 넘긴다"가 이 문서다.

## 0. 무엇을 옮기나

| PinVi 저장 위치 | 옮기나 | 이유 |
| --- | --- | --- |
| `app.trip_day_pois.feature_id`/`feature_uuid`(여행 POI, `deleted_at IS NULL`) | 옮긴다 | 사용자 여행의 장소 참조 |
| `app.curated_plan_pois`(추천 여행 POI, 영수증 없는 것) | 옮긴다 | 관리자가 만든 추천 여행 |
| `app.curated_plan_pois`(Map 큐레이션 import 영수증에 묶인 것) | 옮기지 않는다(`curation_bound`) | 영수증 FK가 UUID를 묶는다. Map 4a가 큐레이션 항목을 옮긴 뒤 다음 import가 새 UUID로 가져온다 |
| `app.feature_suggestions.target_feature_*` | 옮기지 않는다(수만 보고) | M05 규칙 — 종결 제안은 역사 기록, 진행 중 제안은 사람이 본다 |
| `app.weather_location_links`(feature_id → 날씨 위치 해석 캐시) | 옮기지 않는다 | 캐시 — 새 UUID는 처음 쓰일 때 다시 해석된다 |
| process-local feature 캐시(`feature_cache`) | 옮기지 않는다 | TTL 캐시 — 새 UUID는 miss로 채워진다 |
| `ktm_curation_import_receipt_items`·M05 영수증 등 | 옮기지 않는다 | append-only 증거 |

옮기는 규칙은 M05 reference reconciliation과 같다: canonical 축은 UUID(`feature_uuid`가 차 있으면 그것, 비어 있으면
`feature_id`가 canonical UUID 리터럴일 때 그것). `feature_id`는 새 UUID 문자열로 덮고, `feature_uuid`는 **이동만** 한다
(비어 있던 축은 비워 둔다). 여행 POI의 `feature_link_broken_at`(깨진 링크 표시)은 지운다. `version`을 올리고, 행마다 `admin_audit_log`(action `feature.rest_area_identity_remap`, 같은
실행은 같은 `request_id`, `after_state.pairs_sha256`) 한 줄을 같은 transaction에 남긴다. legacy `f_*`만 있고 shadow가 빈
행은 짝 파일로 가릴 수 없어 대상 밖이다(T-VN-32C cutover가 채운 행은 shadow로 잡힌다).

옮기지 않고 남는 사본(M05 rebind와 같다):

- `feature_snapshot`(이름·좌표 등 담을 때의 사본) — 여행 화면은 `feature_id`로 Map 카드를 다시 읽고(feature 캐시 TTL 뒤 새
  UUID로 채워진다) 사본은 Map 장애 때의 대체 표시다. 새 휴게소는 같은 이름·같은 transport export 좌표라 사본 값이 틀리지
  않는다. 장소를 지우고 다시 담으면 새 사본이 된다.
- `trip_poi_place_details`(장소 영업 정보 사본, POI에 붙음) — 옛 사본을 그대로 둔다. 사용자가 장소 정보의 "다시 읽어오기"
  (`refresh_place_details`)를 누르면 새 UUID로 다시 받는다.

## 1. Map이 내야 하는 입력 — 짝 파일

Map에는 짝을 내는 API·export가 없다(2026-12-03 확인: Map `kortravelmap.api.rest_area_identity_remap`은 같은 짝을 자기 DB에서
계산해 큐레이션만 옮긴다). PinVi는 아래 JSON 파일 하나를 받는다. **권장: Map이 그 module에 `--export-pairs <path>` 같은
읽기 전용 출력을 더해 이 형식을 내게 한다**(짝 계산이 한 곳에 남는다). 그 전까지는 Map 운영자가 아래 SQL을 Map DB에서
읽기 전용으로 돌린다.

형식 `kor-travel-map.rest-area-identity-pairs.v1`:

```json
{
  "format": "kor-travel-map.rest-area-identity-pairs.v1",
  "generated_at": "2026-12-03T05:00:00Z",
  "pairs": [
    {"old_feature_uuid": "…", "new_feature_uuid": "…", "old_natural_key": "강릉(강릉)::::", "new_natural_key": "강릉(강릉)::0050::E"}
  ],
  "ambiguous": [
    {"old_feature_uuid": "…", "old_natural_key": "…::::", "candidate_new_feature_uuids": ["…", "…"]}
  ],
  "retired_rest_area_feature_uuids": ["…"],
  "active_rest_area_feature_uuids": ["…"]
}
```

- `pairs` — Map §5 "UUID 짝 조회" 1)과 같은 모호하지 않은 짝(옛 키 하나에 새 키 하나).
- `ambiguous` — 같은 질의 2)의 모호한 옛 키(새 키 후보 둘 이상). PinVi는 옮기지 않고 센다.
- `retired_rest_area_feature_uuids` — 퇴역한 휴게소 place 전부(`category='06040101' AND lifecycle_state='retired'`). Map 4a의
  `unpaired`와 같은 정의다. 짝이 없는 퇴역 휴게소를 가리키는 PinVi 행을 `unpaired`로 세는 데 쓴다.
- `active_rest_area_feature_uuids` — 살아 있는 휴게소 place 전부(`category='06040101' AND lifecycle_state<>'retired'`). 모든
  `new_feature_uuid`가 여기 있어야 한다.
- UUID는 canonical 소문자 하이픈 표기.

PinVi는 파일을 먼저 검증하고 어긋나면 아무것도 쓰지 않는다: 형식 이름, UUID 표기, 옛 UUID 중복, 짝·모호 겹침, **짝·모호의
옛 UUID가 모두 퇴역 목록에 있음**(PG 적재 전에 뽑은 파일 거부), **모든 새 UUID가 활성 휴게소 목록에 있고 옛 목록에 없음**,
**옛 UUID 둘이 같은 새 UUID로 가지 않음**, 퇴역·활성 목록이 겹치지 않음.

Map DB에서 만드는 SQL(앞 두 CTE는 Map `rest_area_identity_remap._PAIRS_CTE`·설계 §5와 글자 그대로 같다 — 그쪽이 바뀌면
같이 바꾼다):

```sql
WITH dataset AS (
  SELECT provider_dataset_id FROM provider_sync.provider_datasets
   WHERE provider = 'kor-travel-transport' AND dataset_key = 'transport_rest_areas'
), pairs AS (
  SELECT old.feature_id AS old_uuid, new.feature_id AS new_uuid,
         old.natural_key AS old_key, new.natural_key AS new_key
    FROM provider_sync.provider_feature_identities AS old
    JOIN provider_sync.provider_feature_identities AS new
      ON new.provider_dataset_id = old.provider_dataset_id
     AND new.feature_kind = old.feature_kind
     AND new.natural_key <> old.natural_key
     AND regexp_replace(new.natural_key, '::[^:]*::[^:]*$', '')
       = regexp_replace(old.natural_key, '::[^:]*::[^:]*$', '')
   WHERE old.provider_dataset_id = (SELECT provider_dataset_id FROM dataset)
     AND old.feature_kind = 'place'
     AND old.natural_key LIKE '%::::'
     AND new.natural_key NOT LIKE '%::::'
), grouped AS (
  SELECT old_uuid, old_key,
         array_agg(new_uuid ORDER BY new_uuid::text) AS new_uuids,
         array_agg(new_key ORDER BY new_uuid::text) AS new_keys
    FROM pairs GROUP BY old_uuid, old_key
)
SELECT json_build_object(
  'format', 'kor-travel-map.rest-area-identity-pairs.v1',
  'generated_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'pairs', COALESCE((
    SELECT json_agg(json_build_object(
             'old_feature_uuid', old_uuid, 'new_feature_uuid', new_uuids[1],
             'old_natural_key', old_key, 'new_natural_key', new_keys[1])
           ORDER BY old_uuid::text)
      FROM grouped WHERE cardinality(new_uuids) = 1), '[]'::json),
  'ambiguous', COALESCE((
    SELECT json_agg(json_build_object(
             'old_feature_uuid', old_uuid, 'old_natural_key', old_key,
             'candidate_new_feature_uuids', to_json(new_uuids))
           ORDER BY old_uuid::text)
      FROM grouped WHERE cardinality(new_uuids) > 1), '[]'::json),
  'retired_rest_area_feature_uuids', COALESCE((
    SELECT json_agg(feature_id ORDER BY feature_id::text)
      FROM feature.features
     WHERE category = '06040101' AND lifecycle_state = 'retired'), '[]'::json),
  'active_rest_area_feature_uuids', COALESCE((
    SELECT json_agg(feature_id ORDER BY feature_id::text)
      FROM feature.features
     WHERE category = '06040101' AND lifecycle_state <> 'retired'), '[]'::json)
);
```

```sh
# Map DB에 닿는 곳에서(DSN은 Map API 컨테이너의 KOR_TRAVEL_MAP_PG_DSN에서 유도 — 포트를 외워 쓰지 않는다)
psql "$MAP_DSN" -AtX -v ON_ERROR_STOP=1 -f rest-area-pairs.sql > rest-area-pairs.json
```

기대 수(Map 설계 §5 5(d)): `pairs` 215, `ambiguous` 0. 다르면 Map 쪽에서 먼저 멈추고 사람이 본다.

## 2. PinVi 실행

순서(Map 설계 §5): 4 = Map 상태 job(`transport_state_rest_areas` → `transport_state_rest_area_food` →
`transport_state_rest_area_fuel_prices`) **그리고** PG 휴게소 적재 `feature_place_transport_rest_areas_job` 1회(옛 휴게소 퇴역·새
휴게소 생성은 이 PG job이 한다) → 4a(Map 큐레이션 옮기기, dry-run → `--apply`) → **여기**. 짝 파일은 4의 PG job이 끝난 뒤에
뽑는다(그 전 파일은 PinVi 검증이 거부한다).

```sh
docker cp rest-area-pairs.json <pinvi-api-container>:/tmp/rest-area-pairs.json

# 1) dry-run(기본) — 잠금·분류를 거친 뒤 rollback한다. stderr 첫 줄에 `pairs sha256=… pairs=… ambiguous=…`, stdout에 JSON 보고.
docker exec <pinvi-api-container> \
  python -m app.commands.rest_area_identity_remap --pairs /tmp/rest-area-pairs.json

# 2) 적용 — 1)에서 검토한 값에 묶는다. 세 기대값은 모두 필수이고 하나라도 다르면 DB에 닿기 전에 종료 코드 2.
#    --expect-ambiguous: 모호 수를 알고 적용한다는 확인(운영 기대 0 — 0이 아니면 Map 쪽에서 먼저 사람이 본다).
#    감사 행위자는 활성 admin 사용자 UUID.
docker exec <pinvi-api-container> \
  python -m app.commands.rest_area_identity_remap --pairs /tmp/rest-area-pairs.json \
    --apply --expect-pairs 215 --expect-ambiguous 0 --expect-sha256 <1)의 sha256> \
    --actor-user-id <admin-user-uuid> --access-reason "T-REST-AREA-IDENTITY PinVi POI 재매핑"

# 3) 다시 dry-run — 기대: remappable 0, already_new ≥ 2)의 remapped_rows(멱등).
#    remappable > 0이면 2)와 겹쳐 생긴 행(예: 적용 중 여행 복사가 옛 UUID를 복사)이다 — 2)를 같은 인자로 **한 번 더** 돌리고
#    3)을 다시 본다(이미 옮긴 행은 already_new라 건드리지 않는다).
```

보고(`totals`·`relations.<표>`): `found`(옛 휴게소를 가리키는 행 = already_new 외의 합), `remappable`, `ambiguous`, `unpaired`,
`conflict`(legacy 축은 옛 휴게소인데 canonical 축이 다른 Feature — 사람이 본다), `curation_bound`, `already_new`,
`remapped_rows`(적용 때만), 그리고 `feature_suggestion_refs`. `ambiguous`·`unpaired`·`conflict`·`curation_bound`는 표마다
최대 20개 `대상id->옛UUID` 표본을 낸다. 적용 실행의 감사 `request_id`는 3)의 확인 SQL로 찾는다. 파일 검증 실패·기대값 불일치·
행위자 오류는 모두 종료 코드 2이고 아무것도 쓰지 않는다.

## 3. 확인

```sql
-- 옮긴 뒤 옛(퇴역) 휴게소를 가리키는 살아 있는 여행 POI — 기대: dry-run의 ambiguous + unpaired + conflict(trip_day_pois)
SELECT count(*) FROM app.trip_day_pois
 WHERE deleted_at IS NULL
   AND (feature_uuid = ANY(:retired_uuids) OR (feature_uuid IS NULL AND feature_id = ANY(:retired_text)));

-- 감사 기록 — 실행(request_id)마다 한 줄. 되돌리기에 이 request_id를 쓴다.
SELECT request_id, count(*), min(occurred_at), max(occurred_at)
  FROM app.admin_audit_log WHERE action = 'feature.rest_area_identity_remap'
 GROUP BY request_id ORDER BY min(occurred_at);
```

다르면 멈추고 사람이 본다. `curation_bound`가 남아 있으면 Map 4a 뒤 큐레이션 import(관리자 추천 여행 가져오기)를 다시 돌려
새 UUID로 받는다.

## 4. 되돌리기

같은 도구로 되돌리는 경로는 없다(옛 UUID는 퇴역했다). 꼭 필요하면 한 실행(`request_id`)을 감사 기록의 `before_state`로
되돌린다. 아래 블록은 한 transaction이다: 되돌린 행 수가 그 실행의 감사 기록 수와 다르면(그 뒤 사용자가 그 행을 바꿨거나
지운 경우 — 지금 `feature_id`가 그 실행이 쓴 값인 행만 건드린다) 예외로 전부 rollback된다. `<request_id>` 한 곳만 바꾼다.
되돌리기 자체는 감사 hash chain에 남지 않으므로(앱 밖 DB 작업) 운영 기록에 실행자·시각·request_id를 적는다. 같은 블록을
`tests/integration/test_rest_area_identity_remap.py`가 그대로 읽어 실행한다(표시 줄 사이를 바꾸면 시험이 본다).

```sql
-- ROLLBACK-BEGIN
BEGIN;
DO $rollback$
DECLARE
  run_request_id uuid := '<request_id>';
  expected bigint;
  restored_trip bigint;
  restored_curated bigint;
BEGIN
  SELECT count(*) INTO expected
    FROM app.admin_audit_log
   WHERE action = 'feature.rest_area_identity_remap' AND request_id = run_request_id;
  IF expected = 0 THEN
    RAISE EXCEPTION 'request_id %의 재매핑 감사 기록이 없다', run_request_id;
  END IF;

  WITH undo AS (
    SELECT resource_id::uuid AS target_id,
           before_state ->> 'feature_id' AS feature_id,
           (before_state ->> 'feature_uuid')::uuid AS feature_uuid,
           (before_state ->> 'feature_link_broken_at')::timestamptz AS broken_at,
           after_state ->> 'feature_id' AS applied_feature_id
      FROM app.admin_audit_log
     WHERE action = 'feature.rest_area_identity_remap' AND request_id = run_request_id
       AND resource_type = 'poi'
  )
  UPDATE app.trip_day_pois AS poi
     SET feature_id = undo.feature_id,
         feature_uuid = undo.feature_uuid,
         feature_link_broken_at = undo.broken_at,
         version = poi.version + 1
    FROM undo
   WHERE poi.attachment_id = undo.target_id
     AND poi.deleted_at IS NULL
     AND poi.feature_id IS NOT DISTINCT FROM undo.applied_feature_id;
  GET DIAGNOSTICS restored_trip = ROW_COUNT;

  WITH undo AS (
    SELECT resource_id::uuid AS target_id,
           before_state ->> 'feature_id' AS feature_id,
           (before_state ->> 'feature_uuid')::uuid AS feature_uuid,
           after_state ->> 'feature_id' AS applied_feature_id
      FROM app.admin_audit_log
     WHERE action = 'feature.rest_area_identity_remap' AND request_id = run_request_id
       AND resource_type = 'curated_plan_poi'
  )
  UPDATE app.curated_plan_pois AS poi
     SET feature_id = undo.feature_id,
         feature_uuid = undo.feature_uuid,
         version = poi.version + 1
    FROM undo
   WHERE poi.curated_poi_id = undo.target_id
     AND poi.deleted_at IS NULL
     AND poi.feature_id IS NOT DISTINCT FROM undo.applied_feature_id;
  GET DIAGNOSTICS restored_curated = ROW_COUNT;

  IF restored_trip + restored_curated <> expected THEN
    RAISE EXCEPTION '되돌린 행 %(여행 %, 추천 %) <> 감사 기록 % — 전부 rollback',
      restored_trip + restored_curated, restored_trip, restored_curated, expected;
  END IF;
  RAISE NOTICE '되돌림: 여행 %, 추천 %', restored_trip, restored_curated;
END
$rollback$;
COMMIT;
-- ROLLBACK-END
```
