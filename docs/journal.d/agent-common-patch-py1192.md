## 2026-12-30 — 관리자 일반 설정 추가와 수집 주기 편집 개선

- 비밀번호·키 전용 화면과 별도로 시스템 메뉴의 일반 설정에서 표 표시 방식을 조정한다. 지도와 함께 교체하는 API에 직전 버전 #1009를 지정한다. 해당 버전으로 실행한 DB 복귀·ETL 검증 5건이 통과했다. 모바일 코드는 그대로다.
- [Common #388](https://github.com/digitie/kor-travel-common/pull/388)의 Python 1.19.2 제작 커밋 `06c584f6d889920cc1ac115fda8741d6b702e321`과 [검사 기준](https://github.com/digitie/kor-travel-common/commit/9cc2902c0d8eb3f15f148e09b9aed5fdad452b30)을 적용한다. 화면 패키지는 1.18.1을 유지한다.
- DB 스키마와 기존 수집 주기는 변경하지 않는다.
