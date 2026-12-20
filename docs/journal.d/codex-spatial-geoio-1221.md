## 2026-12-21 (codex) — 지도 도형 전달 경계 확인

- API와 ETL에서 GPX·SHP 파일 해석이나 GeoJSON 파일 입출력이 중복된 곳은 없었다. `_summary_from_kor_travel_map`은 Map이 반환한 선택적 도형을 전달하며 대표점이 없는 경로·영역에 점을 만들지 않는다.
- Common 1.9.0 파일 변환기는 Feature 또는 FeatureCollection을 받는다. 부분 도형을 파일로 재구성하면 속성·크기 제한이 새로 생기므로 기존 DTO 경계를 유지했다. 실행 코드와 의존성 변경은 없다.
- `apps/api/tests/unit/test_feature_geometry.py` 5건을 통과했다. 단선·다중선·내부 고리가 있는 면·다중면의 좌표 보존, 대표점 누락과 잘림 표시를 확인했다. 실제 서버 호출은 하지 않았다.
