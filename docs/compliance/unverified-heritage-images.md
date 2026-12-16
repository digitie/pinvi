# 공공누리 유형 미확인 국가유산 이미지는 내부 테스트 단계에서만, 별도 목록·출처·변경 없이 보인다

> 이 문서는 종전 **ADR-081**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-081 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 결정을 바꾸려면 이 문서를 고친다.

- 상태: accepted (2026-11-29 소유자 결정 — 원문 "테스트용이니 이미지까지 담아"), **내부 테스트 단계 한정**
- 관계: Map ADR-126 개정(2026-11-29) — Map `visitor_info.unverified_images`의 소비. ADR-080(공공누리 0·2·4유형 표시)과
  독립이다(이 ADR은 유형을 **모르는** 이미지다).

국가유산청 이미지 API의 이용 조건 코드(`imageNuri` — `A/F`·`B/F`·`C/F`·`D/F`)가 어떤 공공누리 유형인지 확인되지 않았다.
그래도 내부 테스트 동안 국가유산 장소 사진을 보인다. 상세 카드 `introduction`에 `images`(유형 확인)와 **따로**
`unverified_images[]`(`url`·`alt`·`attribution`·`notice`·`source_license_code`·`no_derivatives=true`)를 둔다 — 섞으면
`images`를 읽는 화면(옛 앱 포함)이 유형 확인된 사진으로 그리므로, 모르는 클라이언트는 새 필드를 무시해 그리지 않게
한다. 허용 원천은 `krheritage`, 호스트는 `www.khs.go.kr` https(정확 일치)다(원천 `http://www.khs.go.kr/…`는 같은 경로 https로 올린다 —
https 200, http는 https로 302). 출처는 PinVi 고정 "국가유산청, www.khs.go.kr"을 이미지마다 붙이고 "공공누리 유형 확인
중(내부 테스트용)"을 함께 적는다. 조건을 모르므로 가장 엄격하게(공공누리 제4유형처럼) 다룬다 — 크롭·필터·오버레이 없이
원본 비율(`object-contain`/`resizeMode="contain"`)로만, 캡션은 이미지 밖, 공공누리 링크 없음. Map 값이 변경·상업 허용을
주장하면 모순이라 그 이미지를 뺀다.

설정 `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`(기본 true, compose 전달)로 끈다 — 끄면 그 이미지만 상세에서 빠지고
소개문·확인된 이미지는 그대로다. **정식 공개 전 국가유산청 질의(① `imageNuri` 코드표 ② 원본 URL 직접 표시 허용)
회신으로 재검토한다. 회신 전에 정식 공개하면 이 설정과 Map `KOR_TRAVEL_MAP_ALLOW_UNVERIFIED_HERITAGE_IMAGES`를 false로
내린다.** 회신이 공공누리 유형을 주면 Map이 그 이미지를 `images`(유형 확인)로 옮기고 이 목록은 빈다. 개인정보 처리방침
§8에 국가유산청 이미지 서버(`www.khs.go.kr`, 이용자 기기 직접 요청)를 더했다.

그리는 규칙은 ADR-080의 "모든 표시 지점" 규칙(`@pinvi/domain` `SOURCE_IMAGE_FIT`)을 그대로 따른다. 지도 마커 팝업
(`apps/web/lib/featurePopupMedia.ts`, #820)은 공공누리 유형 확인 사진이 없을 때만 유형 미확인 첫 장을 쓴다
(`unverifiedIntroductionThumbnail`). 웹에서는 이 사진을 ⓘ 안에서만 보여 준다. 사진 곁에 출처 줄("출처: 국가유산청, www.khs.go.kr")과 "공공누리 유형 확인 중" 안내를
말줄임 없이 붙이고 공공누리 링크는 없다. 서버 설정이 꺼지면 목록이 비어 팝업에도 사진이 없다.
Map은 이미지 호스트를 제한하지 않고 원천 URL을 그대로 내므로 호스트 허용(정확 일치 `www.khs.go.kr`, https 올림)은 PinVi 서버와
화면이 이중으로 한다. 계약: Map user·admin OpenAPI 재vendor와 `_CONSUMED_FIELD_CONTRACTS`(`PlaceVisitorInfo.unverified_images`·
`UnverifiedPlaceImage`) 추가가 **필요하다** — Map 머지 → PinVi 재vendor → pair 회전 순서로, 다른 Map PR들과 한 회차로 묶는다
(T-VISITOR-INFO ⑤).
