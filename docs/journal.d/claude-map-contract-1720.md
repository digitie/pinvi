## 2026-12-23 (claude) — Map #1720의 명세 세 개와 M05 지문 재고정

- Map `004130b3a46538dc21464ba6a9be32707d89c3a6`의 관리·서비스·사용자 명세를 그대로 옮기고 `scripts/repin_openapi.py`와 `scripts/generate_m05_pair_contract.py --write`로 커밋 핀과 지문을 갱신했다. Map #1721과 #1725도 이 커밋에 들어 있다.
- 사용자 명세에 `GET /v1/features/rail-stations`가 늘었다. 지하철역 상세에서 앞뒤 역으로 옮길 때 쓴다.
- 관리 명세에 `GET`·`PATCH /v1/admin/settings`가 늘었다. PinVi는 이 경로를 부르지 않는다.
- 나머지는 Map의 의존성 갱신에 따른 표기 변화다. 캐시 대상 좌표와 반경의 정규식이 빠졌고 파일 업로드에 `format: binary`가 붙었다. PinVi의 요청 코드는 바꾸지 않았다.
- 이 변경이 Map 배포보다 먼저 병합돼야 한다. 그러지 않으면 두 앱을 함께 올릴 때 사전 검사가 명세의 지문이 다르다며 거부한다.
- 다음: Map과 PinVi를 함께 배포한다.
