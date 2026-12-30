## 2026-12-30 (Codex) — 공개 장소 정보 송신과 지도 상세 조작

- Map에 보낼 공개 항목과 출처를 공용 모델로 검사한다. 장소 조사에서는 공개 HTTPS 링크와 영업시간을 검증하고 분류별 기본 질문에 공용 분류 접두어를 쓴다.
- 웹 지도에서 장소를 바꾸면 이전 상세를 밀던 동작을 취소한다. 유가 지도 범위 밖의 주유소 링크는 만들지 않는다. 첨부 파일 크기는 `KiB`·`MiB` 등으로 표시하고 웹과 모바일의 마커 색표는 `@kor-travel/ui/map-markers`에서 생성한다.
- CI는 변경 경로와 설치 재사용 조건을 검사하고 프론트엔드 공용 정책 검사 결과를 종합 판정에 반영한다.
- [Common #371](https://github.com/digitie/kor-travel-common/pull/371)과 [#372](https://github.com/digitie/kor-travel-common/pull/372)를 통합한 Python 1.19.0과 UI·tokens 1.18.0을 채택했다. 제작 커밋은 `87faca4454f0f3561c6d56c869acbaf27477e60c`이고 중앙 정책과 카탈로그는 [Common #376](https://github.com/digitie/kor-travel-common/pull/376)의 `27b878aba72911037e67d093e4f17a7f1b2ff7be`에 고정했다.
- 웹의 Tailwind 설정을 `@config`에서 `@theme`으로 옮기고 Chromium에서 기존 색·글꼴·간격을 대조했다.
- WSL Ubuntu 26.04에서 `python3 -B ../common/tools/fragments.py --root . check`로 문서 조각을 검사했다(종료 코드 0).
- Ubuntu 26.04 WSL2 ext4에서 프론트엔드 단위 시험 2,296건과 의존성·타입·lint 검사를 통과했다. Chromium에서 지도와 일정 삭제, 첨부 교체, 권한과 충돌 처리를 포함해 최종 고유 357건이 통과했다. API 변경 범위 181건이 통과했다. iPhone·Android의 실제 시스템 손짓과 음성은 별도로 확인해야 한다.
- 관리자 역할 형식 오류를 공용 처리기로 옮겼다. 같은 사용자와 오류가 반복되면 한 번만 집계하며, 새 종류와 기존 종류를 같이 보내도 지원하는 신호는 유지한다. PostgreSQL과 API, Next.js를 연결해 Chromium에서 지표 0 → 1 → 1을 확인했다.
