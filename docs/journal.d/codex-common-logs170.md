## 2026-12-14 (Codex) — 관리자 로그와 API 호출 화면 검증 강화

- [Common #170](https://github.com/digitie/kor-travel-common/pull/170#issuecomment-7688933954)의 UI 0.2.24·토큰 0.1.25·토스트 0.1.24, Python dev16과 정책 `4da82514e3ff`을 고정했다.
- `/admin/debug/logs`과 API 호출 화면에 공용 세션 검증과 좁은 화면용 호출 표를 적용했다. 기존 원천별 최대 100건 표본과 실시간 조회를 유지한다. 공용 어댑터를 연결하고 가린 메시지로 검색하며 필터가 다른 커서는 거부한다.
- 웹과 모바일의 토큰 파일을 함께 갱신했다. 계정과 역할을 다시 확인하고 다른 탭의 로그아웃을 반영한다. 개별 호출 첫 오류 시 빈 안내를 숨기는 스타일은 [Common #173](https://github.com/digitie/kor-travel-common/pull/173)을 포함한 버전 채택 시 제거한다.
- 로컬 빌드·타입·정적 검사·React Doctor·단위 시험을 통과했다. 실제 API를 연결해 320·390·1440px에서 로그 조회와 타임라인, 기존 탭 이동을 확인했다.
