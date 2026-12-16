## 2026-12-16 — 관리자 요청 타임라인과 여행 장소 버튼

- [Common #215](https://github.com/digitie/kor-travel-common/pull/215)의 긴 경로와 요청 ID 줄바꿈 수정을 [1.3.1 배포 원장](https://github.com/digitie/kor-travel-common/pull/217)에 맞춰 적용했다. 웹 UI와 공유 토큰의 무결성을 대조했다. Python 1.3.0과 기존 로그인 정책을 유지한다.
- [#905](https://github.com/digitie/pinvi/pull/905)의 지도 사진과 방문일 운영시간·링크·메모 표시를 통합했다. API와 DB 변경은 없다.
- 모바일 여행 일정의 장소 선택과 정보 열기 버튼을 분리했다. 전체 행의 스크롤 측정 범위를 유지한다. 정보 시트만 열면 선택과 지도 위치가 그대로인지 검사하는 회귀 시험을 추가했다.
