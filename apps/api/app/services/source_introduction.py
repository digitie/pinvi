"""장소 상세의 출처 소개·이용 안내 투영 — 소개문·원본 이미지(갤러리)·출처/공공누리 + 이용시간·요금·무장애·반려동물.

정본 입력은 Map 공개 `GET /v1/features/{id}`의 최상위 `visitor_info`(`PlaceVisitorInfo`, Map ADR-126)다.
Map은 TourAPI(관광지·문화시설·레포츠·축제)·국가유산청 설명문·박물관/미술관 표준데이터·휴양림 표준데이터의
방문 안내를 이 typed 묶음 하나로 준다(원천 문장 그대로, 이미지마다 공공누리 유형). `visitor_info`가 없는
옛 Map 응답이면 #809의 평면 키(`detail.facility_info.overview`/`image_url`/`license`, TourAPI 행만)로 대신한다.

규칙(원천 이용약관 + 공공누리):

- 출처 문구는 원천마다 PinVi가 고정한다(`SOURCE_ATTRIBUTION`) — Map 값으로 바꿔 달지 않는다. 모르는 원천
  (`source`)은 출처 표시 조건을 알 수 없으므로 통째로 싣지 않는다(fail-closed).
- 이미지는 이미지마다 공공누리 유형(0~4)이 확인된 것만 싣는다. 유형·변경/상업 허용 값이 서로 맞지
  않거나 유형을 모르면 싣지 않는다. 제0유형(자유이용, 2026-01-28 신설)·제1·3유형은 늘 싣는다.
  상업적 이용금지(제2·4유형)는 `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED`(기본 true — 소유자 결정
  2026-11-29 "상용서비스 예정 없음", ADR-080)가 켜져 있을 때만 싣는다. **PinVi를 상용화하면 이 값을
  false로 내려 제2·4유형을 다시 숨긴다**(코드 수정 없이 env만).
- 변경금지(제3·4유형)는 `no_derivatives=true`. 화면은 유형과 상관없이 모든 출처 이미지를 크롭·필터·
  오버레이 없이 원본 비율로만 그린다(`@pinvi/domain` `SOURCE_IMAGE_FIT='contain'`). 서버는 이미지를
  내려받거나 줄이지 않고 원본 URL을 그대로 넘긴다(원천 썸네일 `thumbnail_url`도 쓰지 않는다).
- 이미지 주소는 원천별로 아는 호스트의 https만 허용한다(TourAPI `*.visitkorea.or.kr`). `http://`면 같은 주소의
  https로 올린다(같은 파일을 받는 경로만 바꿀 뿐 이미지 변경이 아니다). 국가유산 이미지는 공공누리 유형이
  확인되지 않아 `images`(유형 확인)로는 받지 않는다(옛 `image_url`·파일 이미지 포함).
- 예외 — 공공누리 유형 **미확인** 국가유산 이미지(Map `visitor_info.unverified_images`, Map ADR-126 개정
  2026-11-29 소유자 결정, **내부 테스트 단계 한정**): `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`(기본 true)가 켜져
  있을 때만 `unverified_images`로 따로 싣는다. 허용 호스트는 `www.khs.go.kr` https 정확 일치(원천 URL은 `http://www.khs.go.kr/…`
  — 같은 경로 https가 같은 파일을 준다). 출처는 PinVi 고정 문구, 이미지마다 "공공누리 유형 확인 중" 안내를 붙이고,
  조건을 모르므로 변경금지로 다룬다(Map 값이 변경·상업 허용을 주장하면 모순이라 뺀다). 정식 공개 전 국가유산청
  회신이 없으면 이 설정을 끈다.
- 문장은 남은 태그 꼴·제어 문자만 걷은 평문이다(줄바꿈 보존, 요약·재작성 없음). 너무 길면 자르지 않고 뺀다.
  화면은 텍스트로만 그린다(HTML로 해석하지 않는다).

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

import re
import unicodedata
from collections.abc import Callable
from datetime import date
from typing import Any, Final, cast, get_args
from urllib.parse import parse_qs, urlsplit, urlunsplit

from app.core.config import settings
from app.schemas.feature import (
    AccessibilityGroup,
    AccessibilityItem,
    FeeAudience,
    IntroductionProvider,
    IntroductionSupplement,
    KoglType,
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
}
"""원천별 출처 표시 문구(Map ADR-126 `attribution`과 같은 값을 PinVi가 고정)."""

_IMAGE_HOST_SUFFIX: Final[dict[IntroductionProvider, str]] = {"tourapi": ".visitkorea.or.kr"}
"""원천별 이미지 허용 호스트. 여기 없는 원천의 이미지는 받지 않는다(국가유산 — 라이선스 코드 미확인)."""

_UNVERIFIED_IMAGE_HOST: Final[dict[IntroductionProvider, str]] = {"krheritage": "www.khs.go.kr"}
"""공공누리 유형 미확인 이미지를 받는 원천과 그 허용 호스트 — **정확 일치**(실측 호스트, 내부 테스트 단계 —
Map ADR-126 개정 2026-11-29). Map은 호스트를 제한하지 않고 원천 URL을 그대로 낸다 — 거르는 것은 PinVi다."""

UNVERIFIED_IMAGE_NOTICE: Final = "공공누리 유형 확인 중(내부 테스트용)"
"""유형 미확인 이미지마다 붙는 화면 문구 — 공공누리 마크 대신 이용 조건을 아직 모른다는 사실을 밝힌다."""

_IMAGES_MAX: Final = 10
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
    return _plain(value, _GUIDE_TEXT_MAX)


def source_image_url(provider: IntroductionProvider, value: Any) -> str | None:
    """원천 이미지 URL → https 원본 URL. 그 원천의 허용 호스트가 아니거나 모양이 이상하면 None."""
    suffix = _IMAGE_HOST_SUFFIX.get(provider)
    if suffix is None:
        return None
    return _https_image_url(value, lambda host: host.endswith(suffix))


def unverified_image_url(provider: IntroductionProvider, value: Any) -> str | None:
    """유형 미확인 이미지 URL → https 원본 URL(그 원천의 미확인 이미지 허용 호스트 정확 일치만, 아니면 None)."""
    expected = _UNVERIFIED_IMAGE_HOST.get(provider)
    if expected is None:
        return None
    return _https_image_url(value, lambda host: host == expected)


def _https_image_url(value: Any, host_allowed: Callable[[str], bool]) -> str | None:
    text = _text(value)
    if text is None or len(text) > 2048 or any(ch.isspace() for ch in text):
        return None
    try:
        parts = urlsplit(text)
        port = parts.port
    except ValueError:
        return None
    host = (parts.hostname or "").lower()
    if parts.scheme.lower() not in ("http", "https") or not host_allowed(host):
        return None
    if parts.username or parts.password or port not in (None, 80, 443):
        return None
    return urlunsplit(("https", host, parts.path, parts.query, ""))


def tourapi_image_url(value: Any) -> str | None:
    """TourAPI 이미지 URL → https 원본 URL(`*.visitkorea.or.kr`만)."""
    return source_image_url("tourapi", value)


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


def _image(url: str, alt: str, license_type: KoglType) -> SourceImage:
    return SourceImage(
        url=url,
        alt=alt,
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
) -> SourceIntroduction:
    first = images[0] if images else None
    return SourceIntroduction(
        provider=provider,
        attribution=SOURCE_ATTRIBUTION[provider],
        reference_date=reference_date,
        overview=overview,
        images=images,
        unverified_images=unverified_images or [],
        # deprecated(#809 클라이언트 호환) — 첫 이미지의 공공누리 표시. 새 화면은 이미지마다의 값을 쓴다.
        kogl_type=first.kogl_type if first else None,
        license_label=first.license_label if first else None,
        license_url=first.license_url if first else None,
    )


def visitor_introduction(info: Any, *, name: str) -> SourceIntroduction | None:
    """Map `visitor_info` → 출처 소개(소개문 + 원본 이미지 갤러리). 보여 줄 값이 없으면 None."""
    if not isinstance(info, dict):
        return None
    provider = _provider(info)
    if provider is None:
        return None
    overview = plain_overview(info.get("description"))
    images: list[SourceImage] = []
    seen: set[str] = set()
    raw_images = info.get("images")
    for raw in raw_images if isinstance(raw_images, list) else []:
        if len(images) >= _IMAGES_MAX:
            break
        if not isinstance(raw, dict):
            continue
        url = source_image_url(provider, raw.get("url"))
        license_type = image_license_type(raw.get("license"))
        if url is None or license_type is None or url in seen:
            continue
        seen.add(url)
        images.append(_image(url, _alt(name, raw.get("caption"), len(images)), license_type))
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
        }
    )
    has_value = (
        any(texts.values())
        or bool(guide.fees)
        or guide.accommodation_available is not None
        or bool(guide.accessibility)
    )
    return guide if has_value else None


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
        images.append(_image(image_url, _alt(name, None, 0), license_type))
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


def _single_line(value: Any, max_length: int) -> str | None:
    """제목·출처 문구 → 제어 문자를 지우고 공백을 하나로 접은 한 줄. 비었거나 너무 길면 None."""
    text = _text(value)
    if text is None:
        return None
    line = " ".join(_drop_control(text).split())
    if not line or len(line) > max_length:
        return None
    return line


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
