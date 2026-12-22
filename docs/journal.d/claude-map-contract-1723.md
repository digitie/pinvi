## 2026-12-23 — Map #1723의 관리자 명세와 M05 지문 재고정

- Map `9e8d216d4b51244c144f641d3dcd93cab0c5f1ec`의 관리자 `openapi.json`을 그대로 옮기고 `scripts/repin_openapi.py`와 `scripts/generate_m05_pair_contract.py --write`로 커밋 핀과 M05 지문을 갱신했다. #1716, #1718, #1722도 이 커밋에 들어 있다.
- 바뀐 것은 오프라인 업로드 검증 응답의 `meta.geo_discarded` 하나이고 PinVi는 이 경로를 부르지 않는다. 사용자·서비스 명세는 바이트가 같다.
- 이 변경이 Map 배포보다 먼저 병합돼야 한다. 그러지 않으면 두 앱을 함께 올릴 때 사전 검사가 관리자 명세의 지문이 다르다며 거부한다.
- 다음: Map과 PinVi를 함께 배포한다.
