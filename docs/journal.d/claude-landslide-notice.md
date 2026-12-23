## 2026-12-23 (Claude) — 산사태 예보 안내

- 소유자가 시안을 승인해 웹에 구현했다([설계](../design/landslide-notice.md)). 대상에 국립공원 대피소와 수목원을 더했다. 휴대전화 앱은 이번에 넣지 않았다.
- `PINVI_LANDSLIDE_NOTICE_ENABLED`로 켜고 기본은 꺼져 있다. forest의 산사태 첫 수집이 성공한 뒤 켠다. 순서는 [forest 연동](../integrations/kor-travel-forest.md) 5절에 있다.
- 발령 기관 이름은 이력 10,371건을 세어 확인했다. 시도와 시군구가 함께 적혀 있어 이름만으로 지역이 정해진다.
