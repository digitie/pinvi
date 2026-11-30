# docs/legal — 법무 문서 (초안, 변호사 검토 전)

> **내부 테스트 단계 — 정식 공개 전 개인정보 보호책임자(CPO)·시행일 확정 필요.** (소유자 결정 2026-11-29:
> 지금은 비워 두고 '미정'으로 표기한다. 서비스는 비상업·상용화 계획 없음.)

Pinvi v1.0 출시에 필요한 법무 문서의 **초안(placeholder)**이다. 동의를 받는 4문서와 동의 없이 게시하는
데이터 출처·라이선스 고지 1건이다. 모든 문서는 **변호사 검토 전**이며 법적 효력이 없다. 시행일·사업자 정보·관할은
출시 직전 확정한다(T-274).

| 문서                        | 파일                  | 동의 type             | 웹 경로                   |
| --------------------------- | --------------------- | --------------------- | ------------------------- |
| 이용약관                    | `terms-of-service.md` | `tos`                 | `/legal/terms-of-service` |
| 개인정보 처리방침           | `privacy-policy.md`   | `privacy`             | `/legal/privacy-policy`   |
| 위치기반서비스 이용약관     | `lbs-terms.md`        | `lbs_tos`             | `/legal/lbs-terms`        |
| 개인위치정보 수집·이용 동의 | `location-consent.md` | `location_collection` | `/legal/location-consent` |
| 데이터 출처·라이선스 고지   | `data-sources.md`     | (동의 없음)           | `/legal/data-sources`     |

이 표의 웹 경로 목록은 웹 게시본 문서 목록(`LEGAL_SLUGS`)과 같아야 한다 — `apps/web/tests/legalDocsSync.test.ts`가
검사하고, 웹 colophon(공개 화면 바닥글)의 법무 링크도 같은 목록에서 만든다.

## 정본 / 동기

- 본 `.md`가 법무 검토용 **작업 정본**이다.
- 웹 렌더 콘텐츠는 `apps/web/lib/legalDocs.ts`(구조화 데이터)로, 동의 UX(`settings/consents`,
  `profile-complete`)가 `/legal/<slug>`로 링크한다. 초안 단계에서는 두 곳을 함께 갱신하고,
  변호사 확정본이 나오면 본 `.md`를 기준으로 웹 콘텐츠를 일괄 교체한다.
- 운영 표면(PIPA incident/DSR/retention/suppression/moderation, 동의 기록/철회)은 T-275~282로
  이미 구현됐다. 본 task(T-269)는 **문서 + 동의 UX 링크**다.

## 검토 체크리스트 (출시 전)

- [ ] 변호사 검토 완료 (각 문서 `[변호사 검토 필요]` 마커 제거)
- [ ] 사업자/대표/주소/연락처/CPO 실제 정보 기입 (공개 repo에는 placeholder 유지 — ADR-047)
- [ ] 시행일 확정 + 공지(개정 시 7일/불리한 변경 30일 사전 공지)
- [ ] 위치기반서비스사업 신고(방통위) 번호 기입 (`docs/compliance/lbs-act.md`)
- [x] 개인정보 처리방침 ↔ 실제 처리 항목/보유기간/수탁사 정합 — 2026-11-29 코드 전수 조사로 draft-0.2(`docs/compliance/pipa.md` §9)
- [ ] 처리방침 `[공개 전 확정: …]` 칸(보유기간 미정 항목) 값 결정 + 코드 갭 해소(`docs/compliance/pipa.md` §9.2, `docs/tasks.md` T-PRIVACY-GAPS)
- [ ] 처리방침 정본(`privacy-policy.md`) ↔ 웹 게시본(`apps/web/lib/legalDocs.ts`)은 절 제목·버전·시행일이 같아야 한다 — `apps/web/tests/legalDocsSync.test.ts`가 검사
- [ ] 이용약관 정본 ↔ 웹 게시본은 조 제목·순서·버전·시행일이 같아야 한다(draft-0.2부터, 같은 시험). 위치기반서비스 이용약관·개인위치정보 동의의 웹 게시본은 아직 정본을 줄인 요약본이다 — 버전·시행일만 검사
- [ ] 데이터 출처·라이선스 고지 정본(`data-sources.md`) ↔ 웹 게시본(`apps/web/lib/legalDataSources.ts`)은 요약·절·문단·참고 링크·출처 항목이 글자까지 같아야 한다(같은 시험). 출처를 화면에 새로 붙이는 PR은 두 곳에 항목을 함께 더한다 — 화면이 붙이는 출처 문구(원천 이름표·날씨 제공자·검색·교통·지도·위키백과)가 고지 3절 표기 방법에 없으면 `apps/web/tests/dataSourcesCoverage.test.ts`가 실패한다. 상태("보여 주는 중")의 기준은 그 원천을 내보내는 Map 배포다
- [ ] 로그인한 웹 앱에서는 설정 화면 아래 "약관·정책"(`lib/legalDocLinks.ts`)으로 다섯 문서에 닿는다 — 문서를 더하면 이 목록도 더한다(시험이 `LEGAL_SLUGS`와 대조)
- [ ] 데이터 출처 고지의 `[공개 전 확정: …]`(원 제공자 이용 조건 미확인) 해소 — 확인되지 않은 출처는 정식 공개 때 끈다(`docs/tasks.md` T-DATA-SOURCES)

## 처리방침 작성 근거(웹 출처, 2026-11-29 확인)

- 개인정보 보호법 제30조(처리방침)·제28조의8(국외 이전)·제26조(위탁): https://casenote.kr/법령/개인정보_보호법/제30조 , https://casenote.kr/법령/개인정보_보호법/제28조의8 , https://casenote.kr/법령/개인정보_보호법/제26조 (국가법령정보센터 원문 대조 필요)
- 개인정보 처리방침 작성지침(2024판 원문 기재항목 표·항목 14·15 제3자 수집 안내): https://www.shinkim.com/newsletter/2024/Healthcare/2024061/02.pdf , 2026년 4월 개정(온디바이스 처리 안내 권장): https://mobile.newsis.com/view/NISX20260424_0003604909 — 위원회 원문 PDF로 최종 대조 필요
- 위치정보법 제9조(신고, 개인위치정보 비대상 제외)·제9조의2(소상공인 사후 신고): https://casenote.kr/법령/위치정보의_보호_및_이용_등에_관한_법률/제9조 , https://casenote.kr/법령/위치정보의_보호_및_이용_등에_관한_법률/제9조의2
- 정보통신망법 제22조의2(앱 접근권한)·제50조(광고성 정보): https://casenote.kr/법령/정보통신망_이용촉진_및_정보보호_등에_관한_법률/제22조의2 , https://casenote.kr/법령/정보통신망_이용촉진_및_정보보호_등에_관한_법률/제50조
- Resend: 발송 리전과 미국 저장 https://resend.com/docs/dashboard/domains/regions , DPA https://resend.com/legal/dpa , 하위 처리자 https://resend.com/legal/subprocessors
- Telegram: https://telegram.org/privacy / Google: https://policies.google.com/privacy/additional?gl=kr&hl=ko

## 데이터 출처 고지 작성 근거(웹 출처, 2026-11-30 확인)

- 공공데이터포털 데이터셋 이용허락범위: 한국관광공사 국문 관광정보 서비스 "이용허락범위 제한 없음"(사진은 공공누리
  유형별, 기업 CI·BI 이용 금지) https://www.data.go.kr/data/15101578/openapi.do , 기상청 단기예보 조회서비스
  "공공저작물 : 출처표시 (제 1유형)" https://www.data.go.kr/data/15084084/openapi.do , 한국환경공단 에어코리아
  대기오염정보 "공공저작물 : 출처표시, 변경금지 (제 3유형)" https://www.data.go.kr/data/15073861/openapi.do ,
  전국박물관미술관정보표준데이터(공공누리 유형 없이 포털 이용허락범위 안내만) https://www.data.go.kr/data/15017323/standard.do
- 공공누리 유형 안내: https://www.kogl.or.kr/info/licenseType0.do ~ `licenseType4.do` (제1유형: 온라인에서 가능하면 출처
  웹사이트 하이퍼링크 제공)
- 위키백과 저작권(CC BY-SA 4.0 — 저작자 표시·동일조건): https://ko.wikipedia.org/wiki/%EC%9C%84%ED%82%A4%EB%B0%B1%EA%B3%BC:%EC%A0%80%EC%9E%91%EA%B6%8C
- Maki 아이콘(CC0 1.0): https://github.com/mapbox/maki
- 확인하지 못한 것(본문 `[공개 전 확정]`): 브이월드·오피넷·국가유산청 저작권정책(누리집 첫 화면만 읽혔다), Open-Meteo
  라이선스 페이지(빈 응답), 전국휴양림표준데이터 데이터셋 번호, 그 밖의 데이터셋별 이용허락범위. 국가유산청 저작권정책의
  "공공누리 마크가 붙은 저작물만 자유이용"은 Map ADR-126 조사 결과를 옮겼다.

## 참조

- `docs/compliance/lbs-act.md` (위치정보법 신고·의무)
- `docs/compliance/pipa.md` (개인정보보호법 점검)
- `docs/compliance/data-policy.md`
