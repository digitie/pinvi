# 사용자 위치 정보 획득 — Geolocation + expo-location + 공용 hook

> 이 문서는 종전 **ADR-012**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-012 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/architecture/user-location.md`](user-location.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: SPEC V8은 위치정보법(O-1 LBS 신고, O-2 4 분리 동의, O-3 감사
  로그 chain)을 명시하지만 클라이언트 측 위치 획득 메커니즘이 구체적이지 않음.
  사용자가 "프론트엔드 웹/앱에서 사용자 위치 정보를 얻어옴을 기능 사양에 명시"
  요청.
- **결정**:
  - 웹: `navigator.geolocation` (HTTPS 필수, Secure Context)
  - 모바일: `expo-location` (foreground only, v1.0 — background는 v2 후보)
  - 공용 hook: `packages/hooks/src/useUserLocation.ts` — `LocationAdapter`를
    인자로 받는 추상화. 웹/모바일이 각자의 어댑터를 주입
  - 동의: `app.user_consents.consent_type = 'location_collection'` (G-5의 4
    필수 동의 중 하나)
  - 권한 prompt: 사용자 명시 액션 (지도 진입 / "내 위치" 버튼) 후에만 호출
  - 좌표 서버 전송 시 `app.location_access_log` content_hash chain 자동 적재
    (`location_audit` 미들웨어)
  - fallback chain: 동의 X → UI 비활성 / 권한 거부 → viewport 중심점 → 거주
    시군구 → 서울 시청
  - 좌표 정밀도 제한: 6자리 → UI 표시는 4자리 (~10m)까지
  - 좌표는 일반 로그(Loki / Sentry)에 적재하지 않고 `location_access_log`에만
  - CPO 권한만 `location_access_log` SELECT
- **근거**:
  - 위치정보법 / PIPA 위반 시 형사 처벌 + 매출 3% (최대 10%) 과징금
  - audit chain (prev_hash + content_hash)으로 변조 검증
  - 공용 hook으로 웹/모바일 동일 사용 패턴 → 추후 코드 중복 회피
- **결과 (긍정)**: 컴플라이언스 정합 + Expo 추가 시 위치 코드 재사용
- **결과 (부정)**: 클라이언트마다 어댑터를 구현해야 함 (cost는 1회성)
- **후속**: `docs/architecture/user-location.md` 신규. Sprint 2 진입 시
  `useUserLocation` 활성화 + `location_audit` 미들웨어 박음.
