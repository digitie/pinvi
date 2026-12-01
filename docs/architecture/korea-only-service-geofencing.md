# 한국 전용 서비스와 geofencing 안전망 — 설계 문서

> 이 문서는 **ADR-018**의 세부 설계다. 결정과 상태는 [ADR-018](../decisions.md#adr-018-한국-전용-서비스--geofencing-3중-안전망)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-018과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-018 결정 N`·`ADR-018 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 한국 전용 서비스 — geofencing 3중 안전망

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: Pinvi v1은 한국 사용자만 대상. 한국 공공 API (VWorld / KMA /
  VisitKorea 등) TOS가 한국 도메인 / IP 제한을 두는 항목이 있고, LBS 사업자
  신고도 국내 대상 한정. 해외 IP는 차단해 트래픽 / API 한도 / 법적 리스크를
  통째로 줄인다.
- **결정**:
  - **3중 안전망** (어느 하나가 뚫려도 다음이 막음):
    1. **Cloudflare WAF rule** — "Country ≠ KR → Block 451". 가장 외곽.
    2. **nginx `geo` 모듈 + GeoIP2 DB** — `infra/nginx/geo-kr.conf`로
       비KR `return 451`. 컨테이너 단계.
    3. **FastAPI middleware** (`apps/api/app/middleware/geofence.py`) —
       `X-Real-IP` 또는 `CF-Connecting-IP` 헤더 기준 MaxMind 또는
       `python-vworld-api`의 행정구역 조회로 검증. 응용 단계 fallback.
  - **차단 응답**: HTTP 451 (Unavailable For Legal Reasons) + landing page
    안내 (한/영) — "Pinvi는 한국 거주자 전용 서비스입니다."
  - **예외**: admin / cpo role 사용자는 비KR에서도 접근 허용 (운영자 출장 등).
    `geofence.py`에서 인증된 사용자 role 확인 후 우회.
  - **VPN / Tor**: Cloudflare WAF에서 known VPN/Tor exit node도 차단 옵션
    적용. 위 3중 안전망 위에서 동작.
  - **모니터링**: 451 응답 카운트 → Loki + Grafana 대시보드.
- **근거**:
  - VWorld TOS: 국내 서비스 한정 권장
  - LBS 사업자 신고: 국내 사용자 대상으로 신청
  - 외부 API 일 호출 한도 보호 (KMA / VisitKorea 등)
  - 결제 / 환불 / 법무 부담 최소화
- **결과 (긍정)**:
  - API 호출 / DB 부하 / 보안 위협 모두 감소
  - PIPA / LBS 컴플라이언스 단순화
  - VWorld / 카카오 / KMA TOS 위반 가능성 차단
- **결과 (부정)**:
  - 해외 거주 한국인 → 차단됨 (불편). 추후 인증 사용자에 한해 IP 무관 허용
    옵션 검토.
  - GeoIP DB 갱신 주기 관리 필요 (월 1회)
  - Cloudflare 무료 플랜 한도 내 운영
- **후속**:
  - `docs/architecture/korea-only-policy.md` — 절차 / 예외 / 모니터링 (본 PR)
  - `docs/runbooks/korea-only.md` — Cloudflare WAF rule 설정 / nginx geo
    설정 / GeoIP DB 갱신 cron (본 PR)
  - Sprint 6에 구현 (DoD에 포함)
  - 해외 진출 결정 시 본 ADR superseded — 동시 결정 PR 필수
- **참조**: SPRINT-6 DoD, `docs/compliance/lbs-act.md`
