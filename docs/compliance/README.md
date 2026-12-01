# 컴플라이언스

위치정보법 + PIPA 2024 + 외부 provider TOS 점검 매트릭스. SPEC V8 #0 O장 정합.

## 1. 인덱스

| 파일                                                                                       | 범위                                                                                                        |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| [lbs-act.md](./lbs-act.md)                                                                 | 위치정보법 (LBS 신고 + 별도 동의 + 6개월 감사 로그)                                                         |
| [pipa.md](./pipa.md)                                                                       | 개인정보보호법 2024 (과징금 + 침해 통지 + Privacy by Design)                                                |
| [data-policy.md](./data-policy.md)                                                         | 외부 provider 데이터 정책 (VWorld/Naver/Google/Juso 등)                                                     |
| [legal-ops-review-gap-crosswalk.md](../execplan/legal-ops-review-gap-crosswalk.md)         | PR 리뷰 legal/ops gap → Task 매핑 정본                                                                      |
| [legal-ops-implementation-prep-gate.md](../execplan/legal-ops-implementation-prep-gate.md) | Sprint 6 legal/ops 구현 표면·상태·증거·테스트 gate                                                          |
| [place-source-image-license-display.md](./place-source-image-license-display.md)           | 장소 출처 이미지 공공누리 유형별 표시·크롭 금지 정책 (종전 ADR-080)                                         |
| [unverified-heritage-images.md](./unverified-heritage-images.md)                           | 공공누리 유형 미확인 국가유산 이미지 — 내부 테스트 단계 한정 정책 (종전 ADR-081)                            |
| [data-sources-license-notice.md](./data-sources-license-notice.md)                         | 데이터 출처·라이선스 고지와 이용약관 제3자 콘텐츠 조항 결정 (종전 ADR-084) — 고지 본문 정본은 `docs/legal/` |

## 2. 책임 / 출시 직전 체크 (Sprint 6)

- [ ] **LBS 사업자 신고** 완료 (방통위 LBSC) — `lbs-act.md`
- [ ] **법무 4 문서**: 이용약관 / 처리방침 / LBS 약관 / 위치 동의 — 변호사 검토
- [ ] PIPA 침해 자동 트리거 가동 — `pipa.md`
- [ ] provider 위탁자 명시 처리방침에 포함
- [ ] Privacy by Design 체크리스트 PR 템플릿 통합
- [ ] CPO 역할 부여 + `location_access_log` SELECT 권한
- [ ] T-258 legal/ops 구현 매트릭스 최신성 재확인 — incident 72시간 신고, DSR 10일,
      mobile/AI 제외 gate

## 3. Daily

- `app.admin_audit_log` chain 점검 (스크립트화 — `docs/runbooks/admin.md` §5)
- `app.location_access_log` chain
- Sentry/Loki PII 마스킹 동작 확인 (`docs/integrations/sentry.md`)
