"""장소 상세의 출처 소개·이용 안내 투영 — 소개문·원본 이미지(갤러리)·출처/공공누리 + 이용시간·요금·무장애·반려동물.

정본 입력은 Map 공개 `GET /v1/features/{id}`의 최상위 `visitor_info`(`PlaceVisitorInfo`, Map ADR-126)다.
Map은 TourAPI(관광지·문화시설·레포츠·축제)·국가유산청 설명문·박물관/미술관 표준데이터·휴양림 표준데이터의
방문 안내를 이 typed 묶음 하나로 준다(원천 문장 그대로, 이미지마다 공공누리 유형). `visitor_info`가 없는
옛 Map 응답이면 #809의 평면 키(`detail.facility_info.overview`/`image_url`/`license`, TourAPI 행만)로 대신한다.

규칙(원천 이용약관 + 공공누리):

- 출처 문구는 원천마다 PinVi가 고정한다(`SOURCE_ATTRIBUTION`) — Map 값으로 바꿔 달지 않는다. 모르는 원천
  (`source`)은 출처 표시 조건을 알 수 없으므로 통째로 싣지 않는다(fail-closed). 2차 원천(ADR-085): 관광사진만 있는
  place(`tourapi_photo_gallery`), 고캠핑(`gocamping`), 해양수산부 해수욕장(`mof_beach`).
- 이미지의 출처는 **이미지마다** 둔다(`SourceImage.attribution`). Map은 관광사진(Map ADR-130 결정 8)을 국가유산·
  박물관·휴양림 place의 원천 이미지 뒤에도 붙이므로, 소개문 출처(국가유산청 등)를 이미지에 쓰면 틀린다. 이미지 출처는
  Map `license.attribution`이 한국관광공사 꼴(`한국관광공사` 또는 관광사진 `한국관광공사 (촬영자)`)일 때만 받고, 기관명은
  PinVi가 고정한 채 촬영자 이름만 살린다 — 공공누리 출처표시는 저작물에 작성자 성명이 표시된 경우 그 성명도 포함한다
  (문체부 공공누리 안내, ADR-085). 꼴이 다르면 그 이미지를 뺀다(fail-closed).
- 이미지는 이미지마다 공공누리 유형(0~4)이 확인된 것만 싣는다. 유형·변경/상업 허용 값이 서로 맞지
  않거나 유형을 모르면 싣지 않는다. 제0유형(자유이용, 2026-01-28 신설)·제1·3유형은 늘 싣는다.
  상업적 이용금지(제2·4유형)는 `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED`(기본 true — 소유자 결정
  2026-11-29 "상용서비스 예정 없음", ADR-080)가 켜져 있을 때만 싣는다. **PinVi를 상용화하면 이 값을
  false로 내려 제2·4유형을 다시 숨긴다**(코드 수정 없이 env만).
- 변경금지(제3·4유형)는 `no_derivatives=true`. 화면은 유형과 상관없이 모든 출처 이미지를 크롭·필터·
  오버레이 없이 원본 비율로만 그린다(`@pinvi/domain` `SOURCE_IMAGE_FIT='contain'`). 서버는 이미지를
  내려받거나 줄이지 않고 원본 URL을 그대로 넘긴다(원천 썸네일 `thumbnail_url`도 쓰지 않는다).
- 유형 확인 이미지(`images`)의 주소는 원천(`source`)이 아니라 **이미지 출처**로 거른다 — 한국관광공사 이미지 서버
  (`*.visitkorea.or.kr`, 실제로는 `tong.visitkorea.or.kr`: TourAPI `cms/resource`·관광사진 `cms2/website`)의 https만
  받는다. `http://`면 같은 주소의 https로 올린다(같은 파일을 받는 경로만 바꿀 뿐 이미지 변경이 아니다). 국가유산
  이미지는 공공누리 유형이 확인되지 않아 `images`(유형 확인)로는 받지 않는다(옛 `image_url`·파일 이미지 포함).
- 예외 — 공공누리 유형 **미확인** 국가유산 이미지(Map `visitor_info.unverified_images`, Map ADR-126 개정
  2026-11-29 소유자 결정, **내부 테스트 단계 한정**): `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`(기본 true)가 켜져
  있을 때만 `unverified_images`로 따로 싣는다. 허용 호스트는 `www.khs.go.kr` https 정확 일치(원천 URL은 `http://www.khs.go.kr/…`
  — 같은 경로 https가 같은 파일을 준다). 출처는 PinVi 고정 문구, 이미지마다 "공공누리 유형 확인 중" 안내를 붙이고,
  조건을 모르므로 변경금지로 다룬다(Map 값이 변경·상업 허용을 주장하면 모순이라 뺀다). 정식 공개 전 국가유산청
  회신이 없으면 이 설정을 끈다.
- 문장은 남은 태그 꼴·제어 문자만 걷은 평문이다(줄바꿈 보존, 요약·재작성 없음). 너무 길면 자르지 않고 뺀다.
  화면은 텍스트로만 그린다(HTML로 해석하지 않는다).
- 해수욕장 안내(`visitor_info.beach`, Map ADR-129)는 `source == "mof_beach"`일 때만 읽는다. Map이 거르는 자리표시
  ("없음"·"미상" 등)·0 이하 폭/길이를 PinVi도 한 번 더 거르고, 관련 사이트는 http(s) 링크만(계정·공백 거부) 받는다.
- 영업 상태(`operating_status`)는 원천이 밝힌 값만 — 고캠핑 `facility_info.manage_status`("운영"·"휴장"), 없으면
  고캠핑 휴무 줄 맨 앞 "현재 휴장"(Map ADR-130 결정 10). 원문을 해석하지 않는다.

보조 소개(위키백과, Map ADR-131·133 `visitor_info_supplements` → `introduction_supplements`, PinVi ADR-082):

- Map 항목은 `source`로 갈리는 판별 union이다 — `wikipedia`(문서 도입부 발췌)와 `provider`(대표가 아닌 provider
  원천의 방문 안내, Map ADR-133 결정 3). Map PR이 아직 머지 전이라 vendored Map OpenAPI 스냅샷에는 이 필드가
  없다 — **항목마다** dict를 관용으로 읽어 어긋난 항목만 버리고, 필드가 없으면 빈 목록.
- `provider` 항목은 Map이 아직 채우지 않는다(Map 후속 T-SECONDARY-VISITOR-INFO). PinVi는 알아보고 **지금은
  건너뛴다** — 공공누리 이미지 규칙(ADR-080/081)과 표시 위치를 정하기 전에 보이지 않게(PinVi T-WIKIPEDIA ⑤).
  모르는 `source`도 건너뛴다(열린 enum).
- fail-closed: `source == "wikipedia"`·`language == "ko"`·`license.kind == "cc_by_sa_4_0"`(조건 값 4개 모두
  true)·`ko.wikipedia.org` https 문서 링크·**보여 주는 판 영구 링크**(`oldid`가 양의 정수, `revision_id`가 오면
  같은 값)·비지 않은 본문/제목/출처 문구일 때만 싣는다. 라이선스 이름·링크는 PinVi가 고정한다(`CC_BY_SA_4_0_URL`).
  출처 문구(`attribution`)는 Map 값 그대로다 — 변경 표시("문서 도입부 발췌(평문)")가 들어 있다.
- 본문은 소개문과 같은 평문 정리(`_plain`)만 하고 8,000자(코드포인트 — Map과 같은 셈)를 넘으면 자르지 않고
  뺀다(자르는 곳은 Map 하나 — 잘렸으면 `truncated_fields`로 알려 온다). `PINVI_WIKIPEDIA_ENABLED=false`면 통째로
  빼는 kill switch다(운영 Manager compose 배선은 별도 — ADR-082 결정 6).
"""

from __future__ import annotations

import math
import re
import unicodedata
from datetime import date
from typing import Any, Final, NamedTuple, cast, get_args
from urllib.parse import parse_qs, urlsplit, urlunsplit

from app.core.config import settings
from app.core.time import KST, parse_iso_datetime
from app.schemas.feature import (
    AccessibilityGroup,
    AccessibilityItem,
    BeachGuide,
    FeeAudience,
    IntroductionProvider,
    IntroductionSupplement,
    KoglType,
    OperatingStatus,
    SourceImage,
    SourceIntroduction,
    UnverifiedSourceImage,
    VisitFee,
    VisitGuide,
)

TOURAPI_ATTRIBUTION: Final = "한국관광공사"

SOURCE_ATTRIBUTION: Final[dict[IntroductionProvider, str]] = {
    "tourapi": TOURAPI_ATTRIBUTION,
    "krheritage": "국가유산청, www.khs.go.kr",
    "datagokr_museum": "공공데이터포털 전국박물관미술관정보표준데이터",
    "krforest_recreation_forest": "공공데이터포털 전국휴양림표준데이터",
    # 2차 원천(ADR-085) — Map `attribution`과 같은 값(Map ADR-130 결정 8·11, ADR-129).
    "tourapi_photo_gallery": "한국관광공사 관광사진 갤러리",
    "gocamping": "한국관광공사 고캠핑",
    "mof_beach": "해양수산부",
}
"""원천별 출처 표시 문구(Map ADR-126 `attribution`과 같은 값을 PinVi가 고정)."""

KTO_IMAGE_HOSTS: Final[frozenset[str]] = frozenset({"tong.visitkorea.or.kr"})
"""공공누리 유형 확인 이미지(`images`)의 허용 호스트 — **정확 일치**(ADR-085). 한국관광공사 이미지 서버의 실측 호스트
하나다: TourAPI 장소 이미지 `cms/resource`(http)·관광사진 갤러리 `cms2/website`(https). 근거 — Map `core.gallery_match.
_TOURAPI_IMAGE_HOSTS`가 같은 한 호스트이고, `python-visitkorea-api` 응답 fixture의 이미지 URL도 모두 이 호스트다(다른
`*.visitkorea.or.kr`는 홈페이지·API 주소뿐). 원천(`source`)과 상관없이 이 호스트만 받는다 — Map이 관광사진을 국가유산·
박물관·휴양림 place의 원천 이미지 뒤에도 붙인다(Map ADR-130 결정 8). 그 밖의 원천은 `images`에 이미지를 싣지 않는다
(국가유산은 유형 미확인 `unverified_images`, 고캠핑·해수욕장은 이용 조건이 없어 Map이 싣지 않는다)."""

_KTO_IMAGE_ATTRIBUTION_RE: Final = re.compile(r"한국관광공사 ?\((?P<name>.+)\)")
"""관광사진 출처 `한국관광공사 (촬영자)`(Map ADR-130 결정 8 `gallery_attribution`). 촬영자는 원문 그대로 둔다."""
_IMAGE_ATTRIBUTION_MAX: Final = 200
"""Map 출처 문구 상한 — `SourceImage` 필드 상한과 같다(짧은 상한으로 정상 사진을 빼지 않는다)."""
_IMAGE_TITLE_MAX: Final = 200

_URL_TEXT_RE: Final = re.compile(r"[!-~]+", re.ASCII)
"""이미지 URL 전체 — 공백·제어 문자·백슬래시 아닌 출력 가능한 ASCII만(아래에서 백슬래시를 따로 거부한다). Python
`urlsplit`과 브라우저 WHATWG URL 파서는 백슬래시·탭·제어 문자·비 ASCII를 서로 다르게 다룬다 — 둘이 다른 호스트를 보지
않게 그런 문자가 든 URL은 통째로 거부한다(ADR-085, 리뷰 B1 `https://evil.com\\.visitkorea.or.kr/`)."""
_AUTHORITY_RE: Final = re.compile(r"(?P<host>[a-z0-9.-]+)(?::(?P<port>[0-9]{1,5}))?", re.ASCII)
"""권한부(netloc) = 호스트[:포트]뿐 — 계정(`@`)·퍼센트 인코딩(`%5c`·`%2f`)·IPv6 괄호·빈 호스트는 맞지 않는다."""

_UNVERIFIED_IMAGE_HOST: Final[dict[IntroductionProvider, str]] = {"krheritage": "www.khs.go.kr"}
"""공공누리 유형 미확인 이미지를 받는 원천과 그 허용 호스트 — **정확 일치**(실측 호스트, 내부 테스트 단계 —
Map ADR-126 개정 2026-11-29). Map은 호스트를 제한하지 않고 원천 URL을 그대로 낸다 — 거르는 것은 PinVi다."""

UNVERIFIED_IMAGE_NOTICE: Final = "공공누리 유형 확인 중(내부 테스트용)"
"""유형 미확인 이미지마다 붙는 화면 문구 — 공공누리 마크 대신 이용 조건을 아직 모른다는 사실을 밝힌다."""

_IMAGES_MAX: Final = 10
_GALLERY_IMAGES_RESERVED: Final = 3
"""유형 확인 이미지 10장 가운데 관광사진에 떼어 두는 몫(ADR-085) — Map은 장소당 관광사진을 최대 5장 붙인다. 원천
대표 사진을 앞세우면서도(7장) 촬영자 표기가 붙은 관광사진이 잘려 나가지 않게 한다."""
_OVERVIEW_MAX: Final = 20000
"""이보다 긴 소개문은 싣지 않는다 — 잘라 내면 변경금지 본문을 바꾸는 셈이다."""
_GUIDE_TEXT_MAX: Final = 2000
_ALT_MAX: Final = 200

_KOGL_LABEL: Final[dict[int, str]] = {
    0: "공공누리 제0유형: 자유이용",
    1: "공공누리 제1유형: 출처표시",
    2: "공공누리 제2유형: 출처표시 + 상업적 이용금지",
    3: "공공누리 제3유형: 출처표시 + 변경금지",
    4: "공공누리 제4유형: 출처표시 + 상업적 이용금지 + 변경금지",
}
_KOGL_URL: Final[dict[int, str]] = {
    kind: f"https://www.kogl.or.kr/info/licenseType{kind}.do" for kind in _KOGL_LABEL
}

_HTML_TAGS: Final = (
    "a|abbr|b|big|blockquote|body|br|button|center|code|col|colgroup|dd|del|div|dl|dt|em|embed|"
    "font|form|h[1-6]|head|hr|html|i|iframe|img|input|ins|label|li|link|meta|noscript|object|ol|"
    "option|p|pre|s|script|section|select|small|source|span|strike|strong|style|sub|sup|svg|"
    "table|tbody|td|textarea|tfoot|th|thead|title|tr|u|ul|video"
)
_ATTR: Final = r"""\s+[A-Za-z_:][-\w:.]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?"""
_TAG_RE: Final = re.compile(rf"</?(?:{_HTML_TAGS})(?:{_ATTR})*\s*/?>", re.IGNORECASE | re.ASCII)
"""알려진 HTML 태그 이름만 지운다. `<A코스>`·`<삼국유사>`·`a < b > c` 같은 본문 꺾쇠는 원문 그대로 둔다
(본문을 바꾸지 않는다 — 화면은 텍스트로 이스케이프해 그린다)."""

_KOGL_BY_VALUE: Final[dict[str, KoglType]] = {
    # 옛 평면 키 경로 — Map `providers/visitkorea_attractions.py` `_KOGL_LICENSE` 값과 원천 코드만 정확히 맞춘다.
    # Map은 이름을 아는 유형(1·3)만 이름으로, 나머지는 원천 코드(`Type0`·`Type2`·`Type4`) 그대로 싣는다.
    "type0": 0,
    "type1": 1,
    "type2": 2,
    "type3": 3,
    "type4": 4,
    "공공누리 제1유형(출처표시)": 1,
    "공공누리 제3유형(출처표시·변경금지)": 3,
}
_BR_RE: Final = re.compile(r"<br\s*/?>", re.IGNORECASE)
_GLUED_LIST_RE: Final = re.compile(r"^- |\]- ")
#: 앞 글자에 붙은 `[`와 `- ` 앞. `09:00- 18:00`과 `월- 금`은 범위라서 나누지 않는다.
_GLUED_ITEM_RE: Final = re.compile(
    r"(?<=\S)(?=\[)|(?<=\S)(?!(?<=\d:\d\d)- \d{1,2}:\d\d)(?!(?<=[월화수목금토일])- [월화수목금토일])(?=- )"
)
_BLOCK_RE: Final = re.compile(
    r"<(script|style)\b[^>]*>.*?</\1\s*>", re.IGNORECASE | re.DOTALL | re.ASCII
)
"""`<script>`·`<style>`은 태그만이 아니라 안의 코드까지 통째로 지운다(본문이 아니다)."""
_SPACE_RE: Final = re.compile("[ \t\u00a0\u3000]+")
_FACILITY_RE: Final = re.compile(r"^[a-z_]{1,64}$")

_GUIDE_TEXT_FIELDS: Final = (
    "usage_hours",
    "rest_days",
    "parking",
    "parking_fee",
    "fee_text",
    "discount",
    "reservation",
    "inquiry",
    "transport",
    "facilities",
    "capacity",
    "pet_note",
)


def _text(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    stripped = value.strip()
    return stripped or None


def _single_line(value: Any, max_length: int) -> str | None:
    """제목·출처 문구 → 제어 문자를 지우고 공백을 하나로 접은 한 줄. 비었거나 너무 길면 None."""
    text = _text(value)
    if text is None:
        return None
    line = " ".join(_drop_control(text).split())
    if not line or len(line) > max_length:
        return None
    return line


def kogl_type(license_value: Any) -> KoglType | None:
    """옛 Map 평면 `license` 값(유형 이름 또는 원천 코드) → 공공누리 유형. 정확히 아는 값만, 나머지는 None."""
    text = _text(license_value)
    if text is None:
        return None
    return _KOGL_BY_VALUE.get(text.lower())


def _drop_control(text: str) -> str:
    """제어·서식 문자(Cc/Cf — 양방향 제어 문자 포함)를 줄바꿈·탭(뒤에서 공백이 된다) 말고 지운다."""
    return "".join(
        ch for ch in text if ch in "\n\t" or unicodedata.category(ch) not in ("Cc", "Cf")
    )


def _plain(value: Any, max_length: int) -> str | None:
    """원천 문장 → 화면용 평문. 태그 꼴과 제어 문자를 지우고 줄바꿈만 남긴다(빈 줄 연속은 하나로).

    `max_length`보다 길면 자르지 않고 None이다(본문을 바꾸지 않는다).
    """
    text = _text(value)
    if text is None:
        return None
    text = _TAG_RE.sub("", _BR_RE.sub("\n", _BLOCK_RE.sub("", text)))
    text = _drop_control(text)
    lines = [_SPACE_RE.sub(" ", line).strip() for line in text.replace("\r", "").split("\n")]
    paragraphs: list[str] = []
    blank = False
    for line in lines:
        if not line:
            blank = bool(paragraphs)
            continue
        if blank:
            paragraphs.append("")
            blank = False
        paragraphs.append(line)
    joined = "\n".join(paragraphs).strip()
    if not joined or len(joined) > max_length:
        return None
    return joined


def plain_overview(value: Any) -> str | None:
    """소개문 → 화면용 평문(20,000자 넘으면 None)."""
    return _plain(value, _OVERVIEW_MAX)


def guide_text(value: Any) -> str | None:
    """이용 안내 문장 1개 → 화면용 평문(2,000자 넘으면 None). 원천 문장 그대로(줄바꿈 보존)."""
    text = _plain(value, _GUIDE_TEXT_MAX)
    return _split_glued_list(text) if text else None


def _split_glued_list(text: str) -> str:
    """`[하절기]- 09:00~18:00[동절기]- …`처럼 원천이 줄바꿈 없이 붙여 보낸 목록을 줄로 나눈다. 글자는 바꾸지 않는다."""
    if "\n" in text or not _GLUED_LIST_RE.search(text):
        return text
    return _GLUED_ITEM_RE.sub("\n", text)


def source_image_url(value: Any) -> str | None:
    """공공누리 유형 확인 이미지 URL → https 원본 URL. 한국관광공사 이미지 서버가 아니거나 모양이 이상하면 None.

    원천(`source`)을 보지 않는다 — 허용은 이미지 출처(호스트 정확 일치, `KTO_IMAGE_HOSTS`)로 정한다.
    """
    return _https_image_url(value, KTO_IMAGE_HOSTS)


def kto_image_credit(raw_license: Any) -> tuple[str, str | None] | None:
    """Map `ContentLicense.attribution` → (출처 기관명, 작성자). 꼴이 다르면 None(그 이미지를 뺀다).

    - `한국관광공사` → ("한국관광공사", None) — TourAPI 장소 이미지, 촬영자 원문이 없는 관광사진.
    - `한국관광공사 (촬영자)` → ("한국관광공사", "촬영자") — 관광사진(Map ADR-130 결정 8). 기관명은 PinVi가 고정하고
      촬영자 이름만 원문 그대로 살린다(제어 문자 제거·공백 접기만). 공공누리 제1유형 출처표시 예시는
      `'저작물명(작성자:OOO)'`이고, 문체부 공공누리 안내는 저작물에 작성자 성명이 표시된 경우 그 성명도 포함하게 한다
      (ADR-085 근거). 관광사진 응답은 촬영자(`galPhotographer`)를 준다.
    """
    if not isinstance(raw_license, dict):
        return None
    text = _single_line(raw_license.get("attribution"), _IMAGE_ATTRIBUTION_MAX)
    if text is None:
        return None
    if text == TOURAPI_ATTRIBUTION:
        return TOURAPI_ATTRIBUTION, None
    match = _KTO_IMAGE_ATTRIBUTION_RE.fullmatch(text)
    if match is None:
        return None
    name = match["name"].strip()
    if not name or name == TOURAPI_ATTRIBUTION:
        return TOURAPI_ATTRIBUTION, None
    return TOURAPI_ATTRIBUTION, name


def image_title(caption: Any) -> str | None:
    """원천 이미지 이름(Map `caption` — 관광사진은 갤러리 제목) → 화면에 보일 저작물명. 없거나 너무 길면 None."""
    return _single_line(caption, _IMAGE_TITLE_MAX)


def unverified_image_url(provider: IntroductionProvider, value: Any) -> str | None:
    """유형 미확인 이미지 URL → https 원본 URL(그 원천의 미확인 이미지 허용 호스트 정확 일치만, 아니면 None)."""
    expected = _UNVERIFIED_IMAGE_HOST.get(provider)
    if expected is None:
        return None
    return _https_image_url(value, frozenset({expected}))


def _https_image_url(value: Any, allowed_hosts: frozenset[str]) -> str | None:
    """원천 이미지 URL → `https://{허용 호스트}{경로}{?쿼리}`. 하나라도 어긋나면 None(fail-closed).

    - URL 전체가 출력 가능한 ASCII이고 백슬래시가 없어야 한다 — Python과 브라우저(WHATWG) 파서가 다른 호스트를 보는
      입력(백슬래시·탭·제어 문자·전각/비 ASCII 문자)을 파싱하기 전에 거부한다.
    - 권한부는 `호스트[:포트]`뿐(계정·퍼센트 인코딩·IPv6 괄호 거부), 호스트는 소문자로 정규화해 **정확 일치**.
    - 포트는 scheme 기본값만(http 80·https 443) — 돌려주는 URL에는 포트를 쓰지 않는다. http는 같은 주소 https로 올린다.
    """
    text = _text(value)
    if text is None or len(text) > 2048 or not _URL_TEXT_RE.fullmatch(text) or "\\" in text:
        return None
    try:
        parts = urlsplit(text)
    except ValueError:
        return None
    scheme = parts.scheme.lower()
    authority = _AUTHORITY_RE.fullmatch(parts.netloc.lower())
    if scheme not in ("http", "https") or authority is None:
        return None
    host: str = authority["host"]
    port: str | None = authority["port"]
    if host not in allowed_hosts or not parts.path.startswith("/"):
        return None
    if port is not None and int(port) != (443 if scheme == "https" else 80):
        return None
    return urlunsplit(("https", host, parts.path, parts.query, ""))


def tourapi_image_url(value: Any) -> str | None:
    """TourAPI 이미지 URL → https 원본 URL(`tong.visitkorea.or.kr`만)."""
    return source_image_url(value)


def is_gallery_image_url(url: str) -> bool:
    """관광사진 갤러리 이미지(`/cms2/website/…`)인지 — TourAPI 장소 이미지(`/cms/resource/…`)와 같은 서버의 다른 경로
    (Map ADR-130 결정 8 `image_identity_key`). 사진 몫 배정(`_select_images`)에만 쓴다."""
    return urlsplit(url).path.startswith("/cms2/website/")


def _alt(name: str, caption: Any, index: int) -> str:
    """대체 텍스트 — 원천 이미지 이름이 있으면 그것, 없으면 장소명 + 대표 사진/사진 N."""
    cleaned = _text(caption)
    if cleaned is not None:
        text = " ".join(_drop_control(cleaned).split())
        if text:
            return text[:_ALT_MAX]
    suffix = " 대표 사진" if index == 0 else f" 사진 {index + 1}"
    base = " ".join(_drop_control(name).split()) or "장소"
    return base[: _ALT_MAX - len(suffix)] + suffix


def kogl_type_shown(kind: KoglType) -> bool:
    """정책상 보여도 되는 공공누리 유형인지.

    제0·1·3유형은 상업적 이용도 허용하므로 늘 보인다. 상업적 이용금지(제2·4유형)는
    `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED`가 켜져 있을 때만 — PinVi가 상업 서비스가 아니라는 소유자
    결정(2026-11-29, ADR-080)에 기댄 값이라, 상용화하면 false로 내려 다시 숨긴다.
    """
    return kind in (0, 1, 3) or settings.pinvi_kogl_noncommercial_images_enabled


def _image(
    url: str,
    alt: str,
    license_type: KoglType,
    *,
    attribution: str,
    author: str | None = None,
    title: str | None = None,
) -> SourceImage:
    return SourceImage(
        url=url,
        alt=alt,
        title=title,
        author=author,
        attribution=attribution,
        kogl_type=license_type,
        no_derivatives=license_type in (3, 4),
        license_label=_KOGL_LABEL[license_type],
        license_url=_KOGL_URL[license_type],
    )


def image_license_type(raw: Any) -> KoglType | None:
    """Map `ContentLicense` → 보여도 되는 공공누리 유형. 모르거나 모순되거나 정책상 뺄 것이면 None.

    변경·상업 허용 값은 유형에서 결정된다(3·4 변경금지, 2·4 상업금지). 둘이 유형과 맞지 않으면 어느 쪽이
    맞는지 단정할 수 없으므로 싣지 않는다.
    """
    if not isinstance(raw, dict):
        return None
    kind = raw.get("kogl_type")
    derivatives = raw.get("derivatives_allowed")
    commercial = raw.get("commercial_allowed")
    if isinstance(kind, bool) or not isinstance(kind, int) or kind not in _KOGL_LABEL:
        return None
    if not isinstance(derivatives, bool) or not isinstance(commercial, bool):
        return None
    if derivatives != (kind in (0, 1, 2)) or commercial != (kind in (0, 1, 3)):
        return None
    license_type = cast(KoglType, kind)
    return license_type if kogl_type_shown(license_type) else None


def visitor_info_source(info: Any) -> IntroductionProvider | None:
    """Map `visitor_info.source` → 아는 원천이면 그 값, 아니면 None(모르는 원천은 통째로 쓰지 않는다)."""
    if not isinstance(info, dict):
        return None
    return _provider(info)


def _provider(info: dict[str, Any]) -> IntroductionProvider | None:
    source = info.get("source")
    if isinstance(source, str) and source in get_args(IntroductionProvider):
        return cast(IntroductionProvider, source)
    return None


def _reference_date(value: Any) -> date | None:
    if not isinstance(value, str):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _unverified_images(
    provider: IntroductionProvider, raw_images: Any, *, name: str, seen: set[str], first_index: int
) -> list[UnverifiedSourceImage]:
    """Map `visitor_info.unverified_images` → 유형 미확인 이미지(설정이 켜져 있고 허용 원천·호스트일 때만).

    Map 값이 변경·상업 허용을 주장하면(유형을 모른다면서 허용) 모순이라 그 이미지를 뺀다(fail-closed). 대체
    텍스트 번호는 `images` 뒤에 이어 센다(`first_index`).
    """
    if not settings.pinvi_unverified_heritage_images_enabled:
        return []
    if provider not in _UNVERIFIED_IMAGE_HOST or not isinstance(raw_images, list):
        return []
    out: list[UnverifiedSourceImage] = []
    for raw in raw_images:
        if len(out) >= _IMAGES_MAX:
            break
        if not isinstance(raw, dict):
            continue
        if raw.get("derivatives_allowed", False) is not False:
            continue
        if raw.get("commercial_allowed", False) is not False:
            continue
        url = unverified_image_url(provider, raw.get("url"))
        if url is None or url in seen:
            continue
        seen.add(url)
        code = _text(raw.get("source_license_code"))
        out.append(
            UnverifiedSourceImage(
                url=url,
                alt=_alt(name, raw.get("caption"), first_index + len(out)),
                attribution=SOURCE_ATTRIBUTION[provider],
                notice=UNVERIFIED_IMAGE_NOTICE,
                source_license_code=code if code is not None and len(code) <= 64 else None,
            )
        )
    return out


def _introduction(
    *,
    provider: IntroductionProvider,
    reference_date: date | None,
    overview: str | None,
    images: list[SourceImage],
    unverified_images: list[UnverifiedSourceImage] | None = None,
    images_omitted: int = 0,
) -> SourceIntroduction:
    first = images[0] if images else None
    return SourceIntroduction(
        provider=provider,
        attribution=SOURCE_ATTRIBUTION[provider],
        reference_date=reference_date,
        overview=overview,
        images=images,
        images_omitted=images_omitted,
        unverified_images=unverified_images or [],
        # deprecated(#809 클라이언트 호환) — 첫 이미지의 공공누리 표시. 새 화면은 이미지마다의 값을 쓴다.
        kogl_type=first.kogl_type if first else None,
        license_label=first.license_label if first else None,
        license_url=first.license_url if first else None,
    )


class _ImageCandidate(NamedTuple):
    """검증을 통과한 유형 확인 이미지 1장(몫 배정 전)."""

    url: str
    license_type: KoglType
    organization: str
    author: str | None
    caption: Any


def _image_candidates(raw_images: Any) -> list[_ImageCandidate]:
    """Map `visitor_info.images` → 검증을 통과한 이미지(원천 순서, 같은 URL은 한 번). 어긋난 항목만 버린다."""
    candidates: list[_ImageCandidate] = []
    seen: set[str] = set()
    for raw in raw_images if isinstance(raw_images, list) else []:
        if not isinstance(raw, dict):
            continue
        url = source_image_url(raw.get("url"))
        license_type = image_license_type(raw.get("license"))
        credit = kto_image_credit(raw.get("license"))
        if url is None or license_type is None or credit is None or url in seen:
            continue
        seen.add(url)
        candidates.append(_ImageCandidate(url, license_type, *credit, raw.get("caption")))
    return candidates


def _select_images(candidates: list[_ImageCandidate]) -> list[_ImageCandidate]:
    """화면에 보낼 이미지 — 합계 `_IMAGES_MAX`장, 그중 관광사진 몫 `_GALLERY_IMAGES_RESERVED`장을 보장한다(ADR-085).

    Map은 원천 이미지(TourAPI 최대 20장) **뒤에** 관광사진(장소당 최대 5장)을 잇는다. 앞에서 10장을 자르면 TourAPI
    사진이 많은 대표 관광지에서 촬영자 표기가 붙은 관광사진이 한 장도 남지 않는다. 그래서 관광사진이 있으면 최대 3장을
    먼저 떼어 두고 나머지 자리를 원천 사진이 원천 순서대로 채운다(원천 사진이 적으면 관광사진이 그 자리도 쓴다). 순서는
    원천 사진 → 관광사진 그대로다(대표 사진이 맨 앞).
    """
    gallery = [item for item in candidates if is_gallery_image_url(item.url)]
    others = [item for item in candidates if not is_gallery_image_url(item.url)]
    reserved = min(_GALLERY_IMAGES_RESERVED, len(gallery))
    take_others = min(len(others), _IMAGES_MAX - reserved)
    take_gallery = min(len(gallery), _IMAGES_MAX - take_others)
    chosen = {item.url for item in (*others[:take_others], *gallery[:take_gallery])}
    return [item for item in candidates if item.url in chosen]


def visitor_introduction(info: Any, *, name: str) -> SourceIntroduction | None:
    """Map `visitor_info` → 출처 소개(소개문 + 원본 이미지 갤러리). 보여 줄 값이 없으면 None."""
    if not isinstance(info, dict):
        return None
    provider = _provider(info)
    if provider is None:
        return None
    overview = plain_overview(info.get("description"))
    candidates = _image_candidates(info.get("images"))
    selected = _select_images(candidates)
    images = [
        _image(
            item.url,
            _alt(name, item.caption, index),
            item.license_type,
            attribution=item.organization,
            author=item.author,
            title=image_title(item.caption),
        )
        for index, item in enumerate(selected)
    ]
    seen = {item.url for item in candidates}
    unverified = _unverified_images(
        provider, info.get("unverified_images"), name=name, seen=seen, first_index=len(images)
    )
    if overview is None and not images and not unverified:
        return None
    return _introduction(
        provider=provider,
        reference_date=_reference_date(info.get("reference_date")),
        overview=overview,
        images=images,
        unverified_images=unverified,
        images_omitted=len(candidates) - len(selected),
    )


def _fees(raw: Any) -> list[VisitFee]:
    fees: list[VisitFee] = []
    audiences = get_args(FeeAudience)
    for entry in raw if isinstance(raw, list) else []:
        if not isinstance(entry, dict) or len(fees) >= 3:
            continue
        audience, amount = entry.get("audience"), entry.get("amount_krw")
        if audience not in audiences or isinstance(amount, bool) or not isinstance(amount, int):
            continue
        if not 0 <= amount <= 10_000_000 or any(fee.audience == audience for fee in fees):
            continue
        fees.append(VisitFee(audience=cast(FeeAudience, audience), amount_krw=amount))
    return fees


def _accessibility(raw: Any) -> list[AccessibilityItem]:
    items: list[AccessibilityItem] = []
    groups = get_args(AccessibilityGroup)
    for entry in raw if isinstance(raw, list) else []:
        if not isinstance(entry, dict) or len(items) >= 40:
            continue
        group, facility = entry.get("group"), entry.get("facility")
        label, text = guide_text(entry.get("label")), guide_text(entry.get("text"))
        # 모르는 분류·시설 코드는 무시한다(원천이 늘면 값이 더해진다 — Map 소비자 규칙).
        if group not in groups or not isinstance(facility, str) or not _FACILITY_RE.match(facility):
            continue
        if label is None or text is None:
            continue
        items.append(
            AccessibilityItem(
                group=cast(AccessibilityGroup, group), facility=facility, label=label, text=text
            )
        )
    return items


_PLACEHOLDER_RE: Final = re.compile(
    r"(?:없음|미상|미정|미확인|확인\s*불가|해당\s*(?:사항\s*)?없음|(?:정보|자료|내용)\s*없음"
    r"|-+|\.+|x|null|none|n/?a)"
    r"(?:\s*\(.*\))?",
    re.IGNORECASE,
)
"""값이 아닌 자리표시(해수욕장 원천 실측 `linkAddr` "없음" — Map ADR-129 결정 5). Map이 "없음"·"미상"·"해당없음"·
"해당 없음"을 이미 거르지만 PinVi는 더 넓게 한 번 더 거른다 — "해당사항 없음"·"정보 없음"·"미정"·"-"·"없음(문의 바람)"처럼
자리표시 뒤에 괄호 덧붙임만 있는 값도(대소문자 무시, 전체 일치). 특징·사이트 이름·비상연락처에만 쓴다 — 휴무 "없음"은
뜻 있는 원문이라 이용 안내 칸에는 쓰지 않는다. 클라이언트(`@pinvi/domain` `PLACEHOLDER_RE`)와 같은 규칙이다."""
_METERS_MAX: Final = 100_000.0
_SITE_NAME_MAX: Final = 200


def is_placeholder_text(text: str) -> bool:
    """값이 아닌 자리표시인지(`_PLACEHOLDER_RE` 전체 일치)."""
    return _PLACEHOLDER_RE.fullmatch(text.strip()) is not None


def _beach_text(value: Any) -> str | None:
    text = guide_text(value)
    return None if text is None or is_placeholder_text(text) else text


def _meters(value: Any) -> float | None:
    """폭·총연장(m) — 0 이하·비정상·100 km 초과는 "모름"이다(Map `_meters`와 같은 경계, 지어내지 않는다)."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    number = float(value)
    if not math.isfinite(number) or not 0 < number <= _METERS_MAX:
        return None
    return number


def external_link_url(value: Any) -> str | None:
    """원천이 단 외부 연결 URL → 그대로(http·https만). 계정·공백·제어 문자·호스트 없음·잘못된 포트는 None.

    이미지가 아니라 사용자가 눌러 가는 링크라 https로 올리지 않는다(원천 사이트 상당수가 http다 — Map ADR-129).
    """
    text = _text(value)
    if text is None or len(text) > 2048 or any(ch.isspace() for ch in text) or "\\" in text:
        return None
    if any(unicodedata.category(ch) in ("Cc", "Cf") for ch in text):
        return None
    if not text.lower().startswith(("http://", "https://")):
        return None
    try:
        parts = urlsplit(text)
        _ = parts.port
    except ValueError:
        return None
    if parts.scheme.lower() not in ("http", "https") or not parts.hostname:
        return None
    if parts.username or parts.password:
        return None
    return text


def beach_guide(info: Any) -> BeachGuide | None:
    """Map `visitor_info.beach`(`BeachProfile`, Map ADR-129) → 해수욕장 안내. 해수욕장 원천이 아니거나 값이 없으면 None.

    - 출처가 틀리지 않게 `source == "mof_beach"`일 때만 읽는다(Map도 모델 검증으로 같은 제약을 건다).
    - 칸마다 따로 거른다(어긋난 칸만 빠지고 나머지는 남는다). 모르는 칸은 무시한다.
    - 사이트 이름은 링크가 있을 때만 — 링크 없는 이름은 연결이 아니다(Map 규칙과 같다).
    """
    if not isinstance(info, dict) or _provider(info) != "mof_beach":
        return None
    raw = info.get("beach")
    if not isinstance(raw, dict):
        return None
    url = external_link_url(raw.get("related_site_url"))
    site_name = _single_line(raw.get("related_site_name"), _SITE_NAME_MAX) if url else None
    if site_name is not None and is_placeholder_text(site_name):
        site_name = None
    fields: dict[str, Any] = {
        "characteristics": _beach_text(raw.get("characteristics")),
        "width_m": _meters(raw.get("width_m")),
        "length_m": _meters(raw.get("length_m")),
        "related_site_name": site_name,
        "related_site_url": url,
        "emergency_contact": _beach_text(raw.get("emergency_contact")),
    }
    if all(value is None for value in fields.values()):
        return None
    return BeachGuide.model_validate(fields)


def visit_guide(info: Any) -> VisitGuide | None:
    """Map `visitor_info` → 이용 안내. 출처 말고 보여 줄 값이 없으면 None."""
    if not isinstance(info, dict):
        return None
    provider = _provider(info)
    if provider is None:
        return None
    texts = {key: guide_text(info.get(key)) for key in _GUIDE_TEXT_FIELDS}
    accommodation = info.get("accommodation_available")
    guide = VisitGuide.model_validate(
        {
            **texts,
            "provider": provider,
            "attribution": SOURCE_ATTRIBUTION[provider],
            "reference_date": _reference_date(info.get("reference_date")),
            "fees": _fees(info.get("fees")),
            "accommodation_available": accommodation if isinstance(accommodation, bool) else None,
            "accessibility": _accessibility(info.get("accessibility")),
            "beach": beach_guide(info),
        }
    )
    has_value = (
        any(texts.values())
        or bool(guide.fees)
        or guide.accommodation_available is not None
        or bool(guide.accessibility)
        or guide.beach is not None
    )
    return guide if has_value else None


_MANAGE_STATUS: Final[dict[str, OperatingStatus]] = {
    "운영": "operating",
    "휴장": "temporarily_closed",
}
"""고캠핑 운영 상태 원문(`manageSttus`) → 영업 상태. Map은 "운영"·"휴장"만 싣는다(그 밖은 은퇴 — ADR-130 결정 10)."""
TEMPORARILY_CLOSED_PREFIX: Final = "현재 휴장"
"""고캠핑 휴무 줄 맨 앞 표시(Map `tourapi_gocamping._rest_period`) — 운영 상태 칸이 없을 때의 대체 근거."""


def _is_gocamping(dto: dict[str, Any], facility: Any) -> bool:
    """고캠핑이 쓴 place인지 — 고캠핑 행의 `facility_info.gocamping_content_id`(Map 변환기가 늘 싣는다) 또는 고캠핑
    방문 안내. 다른 원천이 같은 키 이름(`manage_status`)을 써도 해석하지 않는다(리뷰 B5)."""
    if isinstance(facility, dict) and _text(facility.get("gocamping_content_id")) is not None:
        return True
    info = visitor_info_of(dto)
    return info is not None and _provider(info) == "gocamping"


def place_operating_status(dto: dict[str, Any]) -> OperatingStatus | None:
    """원천(고캠핑)이 밝힌 영업 상태. 모르면 None(추측하지 않는다).

    고캠핑 place일 때만 본다:
    1. `detail.facility_info.manage_status`가 "운영"·"휴장"이면 그것(앞뒤 공백만 무시, 그 밖의 값은 모름).
    2. 없으면 고캠핑 방문 안내의 휴무 줄이 "현재 휴장"으로 시작할 때 휴장.
    """
    detail = dto.get("detail")
    facility = detail.get("facility_info") if isinstance(detail, dict) else None
    if not _is_gocamping(dto, facility):
        return None
    raw_status = facility.get("manage_status") if isinstance(facility, dict) else None
    status = _MANAGE_STATUS.get(raw_status.strip()) if isinstance(raw_status, str) else None
    if status is not None:
        return status
    info = visitor_info_of(dto)
    rest = guide_text(info.get("rest_days")) if info is not None else None
    if rest is not None and rest.startswith(TEMPORARILY_CLOSED_PREFIX):
        return "temporarily_closed"
    return None


def map_recorded_on(dto: dict[str, Any]) -> date | None:
    """Map이 이 feature를 마지막으로 기록한 날(KST, Map 상세 `updated_at`) — 휴장 배지의 기준일(ADR-085).

    Map 적재는 원천 값이 바뀐 행만 다시 쓰므로 이 날은 "이 상태를 Map이 기록한 날"이다(그 뒤 주간 수집에서 같은 값이
    확인돼도 날이 바뀌지 않는다 — 실제보다 이르게 보일 수는 있어도 늦게 보이지는 않는다).
    """
    raw = dto.get("updated_at")
    if not isinstance(raw, str):
        return None
    try:
        moment = parse_iso_datetime(raw)
    except ValueError:
        return None
    if moment.tzinfo is None:
        return None
    return moment.astimezone(KST).date()


def strip_temporarily_closed(rest_days: str | None) -> str | None:
    """고캠핑 휴무 줄에서 "현재 휴장" 시점 표시를 뗀 나머지(휴장기간 등). 저장해 두는 영업 정보용(리뷰 M-3) —
    "현재"는 저장하는 순간 낡는 시점 문장이라 저장값에 두지 않고, 지금 상태는 실시간 상세 카드 배지가 맡는다."""
    if rest_days is None or not rest_days.startswith(TEMPORARILY_CLOSED_PREFIX):
        return rest_days
    rest = rest_days[len(TEMPORARILY_CLOSED_PREFIX) :].lstrip(" ·\n\t")
    return rest or None


def tourapi_introduction(detail: Any, *, name: str) -> SourceIntroduction | None:
    """옛 Map 평면 키(`detail.facility_info`) → TourAPI 출처 소개. `visitor_info`가 없는 Map 응답용 대체 경로."""
    if not isinstance(detail, dict):
        return None
    facility = detail.get("facility_info")
    if not isinstance(facility, dict) or _text(facility.get("tourapi_content_id")) is None:
        return None
    overview = plain_overview(facility.get("overview"))
    license_type = kogl_type(facility.get("license"))
    images: list[SourceImage] = []
    image_url = tourapi_image_url(facility.get("image_url"))
    if image_url is not None and license_type is not None and kogl_type_shown(license_type):
        images.append(
            _image(image_url, _alt(name, None, 0), license_type, attribution=TOURAPI_ATTRIBUTION)
        )
    if overview is None and not images:
        return None
    # TourAPI 행의 출처는 늘 한국관광공사다 — Map 값으로 바꿔 달지 않는다(이용약관 필수 표시).
    return _introduction(provider="tourapi", reference_date=None, overview=overview, images=images)


def visitor_info_of(dto: dict[str, Any]) -> dict[str, Any] | None:
    """Map 상세 dto의 최상위 `visitor_info`(ADR-126). 없거나 객체가 아니면 None."""
    info = dto.get("visitor_info")
    return info if isinstance(info, dict) else None


def source_introduction(dto: dict[str, Any], *, name: str) -> SourceIntroduction | None:
    """Map 상세 dto → 출처 소개. `visitor_info`가 있으면 그것이 정본이고, 없을 때만 옛 평면 키를 읽는다."""
    info = visitor_info_of(dto)
    if info is not None:
        return visitor_introduction(info, name=name)
    return tourapi_introduction(dto.get("detail"), name=name)


def source_visit_guide(dto: dict[str, Any]) -> VisitGuide | None:
    """Map 상세 dto → 이용 안내(`visitor_info`가 있을 때만)."""
    return visit_guide(visitor_info_of(dto))


# ── 보조 소개(위키백과, Map ADR-131 · PinVi ADR-082) ─────────────────────────

CC_BY_SA_4_0_LABEL: Final = "CC BY-SA 4.0"
CC_BY_SA_4_0_URL: Final = "https://creativecommons.org/licenses/by-sa/4.0/deed.ko"
"""CC BY-SA 4.0 라이선스 원문(한국어) 링크 — Map 값으로 바꿔 달지 않는다."""

_WIKIPEDIA_HOST: Final = "ko.wikipedia.org"
_OLDID_RE: Final = re.compile(r"[1-9][0-9]{0,18}", re.ASCII)
"""판 영구 링크의 `oldid` 값 — 양의 정수(위키백과 개정 번호)."""
_SUPPLEMENT_DESCRIPTION_MAX: Final = 8000
"""Map `DESCRIPTION_MAX`와 같다(코드포인트 — Python `len`). 넘으면 PinVi는 자르지 않고 뺀다(자르는 곳은 Map 하나)."""
PROVIDER_SUPPLEMENT_SOURCE: Final = "provider"
"""Map `ProviderVisitorSupplement.source` — 대표가 아닌 provider 원천의 방문 안내(Map ADR-133 결정 3, 아직 미표시)."""
_SUPPLEMENT_TITLE_MAX: Final = 300
_SUPPLEMENT_ATTRIBUTION_MAX: Final = 400
_CC_BY_SA_FLAGS: Final = (
    "attribution_required",
    "share_alike",
    "derivatives_allowed",
    "commercial_allowed",
)


def wikipedia_url(value: Any) -> str | None:
    """`https://ko.wikipedia.org/…` 문서·판 링크면 그대로, 아니면 None(다른 호스트·http·계정·포트 거부)."""
    text = _text(value)
    if text is None or len(text) > 2048 or any(ch.isspace() for ch in text):
        return None
    try:
        parts = urlsplit(text)
        port = parts.port
    except ValueError:
        return None
    if parts.scheme != "https" or (parts.hostname or "") != _WIKIPEDIA_HOST:
        return None
    if parts.username or parts.password or port not in (None, 443) or not parts.path:
        return None
    return text


def wikipedia_revision_url(value: Any, revision_id: Any = None) -> str | None:
    """보여 주는 판 영구 링크(`https://ko.wikipedia.org/…?oldid=<양의 정수>`)면 그대로, 아니면 None.

    출처 링크는 이 판으로 건다(최신판 문서 링크는 지금 보이는 글과 다를 수 있다 — CC BY-SA "보여 준 판" 표시).
    `revision_id`가 오면 정수이고 `oldid`와 같아야 한다(다른 판을 가리키는 링크는 출처가 아니다).
    """
    url = wikipedia_url(value)
    if url is None:
        return None
    oldids = parse_qs(urlsplit(url).query).get("oldid", [])
    if len(oldids) != 1 or not _OLDID_RE.fullmatch(oldids[0]):
        return None
    if revision_id is not None and (type(revision_id) is not int or revision_id != int(oldids[0])):
        return None
    return url


def _cc_by_sa_license(raw: Any) -> bool:
    """Map `TextContentLicense`가 CC BY-SA 4.0이고 조건 값 4개가 모두 true인지. 모르는 종류는 False."""
    if not isinstance(raw, dict) or raw.get("kind") != "cc_by_sa_4_0":
        return False
    return all(raw.get(flag) is True for flag in _CC_BY_SA_FLAGS)


def wikipedia_supplement(raw: Any) -> IntroductionSupplement | None:
    """Map `WikipediaVisitorSupplement` 1건 → 위키백과 보조 소개. 하나라도 어긋나면 None(fail-closed)."""
    if not settings.pinvi_wikipedia_enabled or not isinstance(raw, dict):
        return None
    if raw.get("source") != "wikipedia" or raw.get("language", "ko") != "ko":
        return None
    if not _cc_by_sa_license(raw.get("license")):
        return None
    title = _single_line(raw.get("title"), _SUPPLEMENT_TITLE_MAX)
    attribution = _single_line(raw.get("attribution"), _SUPPLEMENT_ATTRIBUTION_MAX)
    source_url = wikipedia_url(raw.get("source_url"))
    revision_url = wikipedia_revision_url(raw.get("revision_url"), raw.get("revision_id"))
    description = _plain(raw.get("description"), _SUPPLEMENT_DESCRIPTION_MAX)
    if (
        title is None
        or attribution is None
        or source_url is None
        or revision_url is None
        or description is None
    ):
        return None
    truncated_fields = raw.get("truncated_fields")
    return IntroductionSupplement(
        source="wikipedia",
        title=title,
        description=description,
        truncated=isinstance(truncated_fields, list) and "description" in truncated_fields,
        attribution=attribution,
        source_url=source_url,
        revision_url=revision_url,
        license_kind="cc_by_sa_4_0",
        license_label=CC_BY_SA_4_0_LABEL,
        license_url=CC_BY_SA_4_0_URL,
    )


def introduction_supplements(dto: dict[str, Any]) -> list[IntroductionSupplement]:
    """Map 상세 dto의 `visitor_info_supplements` → 보일 보조 소개(위키백과 첫 유효 1건). 꺼져 있으면 빈 목록.

    항목은 `source` 판별 union이다. 항목마다 따로 판정해 어긋난 항목만 버린다(목록 전체를 버리지 않는다).
    Map 필드가 없으면(옛 Map·Map PR 머지 전) 빈 목록이다.

    - `wikipedia` → `wikipedia_supplement()`(fail-closed). 둘째 유효 항목부터는 보이지 않는다.
    - `provider`(Map ADR-133 결정 3 — 대표가 아닌 provider 원천의 방문 안내) → **지금은 건너뛴다**. Map이 아직
      채우지 않고(T-SECONDARY-VISITOR-INFO), 공공누리 이미지 규칙·표시 위치를 정하기 전에는 보이지 않는다.
      이 항목의 `visitor_info`는 장소의 대표 `visitor_info`(소개·이용 안내)로도 새지 않는다.
    - 모르는 `source` → 건너뛴다(열린 enum).
    """
    if not settings.pinvi_wikipedia_enabled:
        return []
    raw = dto.get("visitor_info_supplements")
    for entry in raw if isinstance(raw, list) else []:
        source = entry.get("source") if isinstance(entry, dict) else None
        if source == PROVIDER_SUPPLEMENT_SOURCE:
            continue  # 알아본 원천 — 표시 설계 전(PinVi T-WIKIPEDIA ⑤)
        if source != "wikipedia":
            continue  # 모르는 원천
        supplement = wikipedia_supplement(entry)
        if supplement is not None:
            return [supplement]
    return []
