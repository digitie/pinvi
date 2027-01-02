"""URL·로그의 비밀값 가리기 — 외부 API key·토큰이 로그나 ops_call_log에 남지 않게.

2026-11-02 prod 점검: httpx의 INFO 줄(`HTTP Request: POST http://…/v2/geocode?key=…`)이 컨테이너
stdout에 kor-travel-geo 공개 API key를 그대로 찍었다. 이 모듈이 stdout 로그·호출 로그·운영 콘솔이
함께 쓰는 단일 규칙이다.

규칙 정본은 common `kortravelcommon.ops.redaction`(`redaction.json`)이다(공용화 2단계, 2026-12-17).
PinVi는 고유 자격 증명 경로(여행 공유 링크·서명 저장소 토큰·웹 공유 화면)와 query `sig`만
`Redactor(extra_...)`로 더한다 — common 규칙은 더할 수만 있고 뺄 수 없다.

옛 자체 규칙과 달라진 점: 치환 문자열 `***` → `[REDACTED]`, `Authorization:` 값은 줄 끝까지,
query `code`는 OAuth callback 밖에서도 가린다(common `query_param_exact`), 자유 텍스트의 이메일·전화·
공인 IPv4도 가린다(common 개인정보 규칙).
"""

from __future__ import annotations

import ipaddress
import json
import logging
import re
from collections.abc import Mapping
from typing import Any

from kortravelcommon.ops.redaction import Redactor
from kortravelcommon.pii_masking import mask_ip

# structlog event-dict·OAuth `return_to` 검사가 쓰는 비밀 이름(소문자, 정확히 일치).
# 텍스트 가림은 아래 `PINVI_REDACTOR`(common 규칙)가 맡고, 이 목록은 키 이름 판정에만 쓴다.
SENSITIVE_QUERY_KEYS = frozenset(
    {
        "access_token",
        "api_key",
        "apikey",
        "appkey",
        "authkey",
        "client_secret",
        "confmkey",
        "crtfc_key",
        "id_token",
        "key",
        "password",
        "refresh_token",
        "secret",
        "service_key",
        "servicekey",
        "sig",
        "signature",
        "token",
        "x-amz-credential",
        "x-amz-security-token",
        "x-amz-signature",
        "x-api-key",
    }
)

# PinVi 자체 자격 증명이 실린 경로 — 여행 공유 링크(API `/trips/{id}/shared/{token}`·웹 `/shared/{id}/{token}`)와
# 서명 저장소 토큰(`/storage/{uploads,downloads}/{token}`). `/`가 `%2F`(이중 `%252F`)로 인코딩된 꼴도 잡는다(#671).
_SLASH = "(?:/|%2[Ff]|%252[Ff])"
_SEG = r"[^/?%&;\s\"'<>#\\]+"
# API 공유·저장소 token은 percent-escape를 담을 수 있다 — `%`에서 멈추면 꼬리가 샌다.
_TOKEN = r"[^/?&;\s\"'<>#\\]+"  # noqa: S105 - 정규식(비밀 아님)

# 위치와 검색어. 검색 중심은 사용자가 있는 곳일 수 있다. URL의 매개변수일 때만 가린다(`x`·`y`는 Kakao의 좌표 이름).
LOCATION_AND_SEARCH_PARAMS = (
    *("lat", "lon", "lng", "latitude", "longitude", "x", "y"),
    *("min_lat", "max_lat", "min_lon", "max_lon", "min_lng", "max_lng", "bbox", "points"),
    *("q", "query", "keyword", "address"),
)

PINVI_REDACTOR = Redactor(
    extra_query_params=("sig", *LOCATION_AND_SEARCH_PARAMS),
    extra_value_patterns=(
        (rf"({_SLASH}trips{_SLASH}{_SEG}{_SLASH}shared{_SLASH}){_TOKEN}", "{1}[REDACTED]"),
        (rf"({_SLASH}storage{_SLASH}(?:uploads|downloads){_SLASH}){_TOKEN}", "{1}[REDACTED]"),
        (
            rf"((?<!trips){_SLASH}(?:shared|join){_SLASH}(?!\[REDACTED\]){_SEG}{_SLASH}){_SEG}",
            "{1}[REDACTED]",
        ),
        # 블루링크 차 ID(`/car/status/{차 ID}/…`, `/car/status/warning/{차 ID}/…`).
        (
            rf"({_SLASH}car{_SLASH}status{_SLASH}(?:warning{_SLASH})?)(?!warning{_SLASH}|\[REDACTED\]){_TOKEN}",
            "{1}[REDACTED]",
        ),
    ),
)
REDACTED = PINVI_REDACTOR.replacement


def is_secret_key_name(key: object, value: object = "") -> bool:
    """키 이름이 비밀 값을 담는가.

    PinVi 정확 이름 목록(`api_key`·`token` …)은 값 형식과 무관하게, common 키 규칙(부분 문자열 —
    `session`·`ticket`·`credential` …)은 값이 문자열·bytes일 때만 맞춘다. common 규칙은 넓어서
    `revoked_sessions=3` 같은 개수 필드까지 걸린다.
    """

    if not isinstance(key, str):
        return False
    if key.lower() in SENSITIVE_QUERY_KEYS:
        return True
    return isinstance(value, (str, bytes)) and PINVI_REDACTOR.is_sensitive_key(key)


# common 규칙 앞뒤로 보는 PinVi 잔여 규칙 — common이 아직 덮지 않는 꼴(2026-12-17 실측·적대 리뷰):
# - 앞(`_TELEGRAM_TOKEN_RE`): `/bot` 밖 Telegram bot token. common은 id 8~10자리·`AA` 시작·35자만 본다 —
#   id 6~12자리, 대문자가 하나 이상인 30자 이상 꼴까지(옛 PinVi 규칙). common의 `token <값>` 규칙보다
#   먼저 걸어야 id만 가려지고 token이 남는 일이 없다.
# - 뒤(`_RESIDUAL_SECRET_RE`): 맨 앞·`,`·`[`·`:` 뒤의 맨 `key=`, percent-encoding된 중첩 URL의 이름
#   (`%3Ftoken%3D…`·이중 `%253D`), 따옴표 값(`sig='…'`·`key="…"`), 따옴표 없는 값 안의 `)` 꼬리.
#   비밀 **이름만** 맞추고(`monkey=`·`obj.key=`·`Idempotency-Key=`는 제외) 따옴표 없는 값은
#   `_VALUE_END`(JSON escape 포함) 앞에서 멈춘다 — JSON 줄을 깨지 않는다.
_TELEGRAM_TOKEN_RE = re.compile(
    r"(?<!\d)(?P<id>\d{6,12})(?P<sep>:|%3[Aa])(?=[A-Za-z0-9_-]*[A-Z])[A-Za-z0-9_-]{30,}"
)
_VALUE_END = "&;\\s\"'<>#\\\\"
_SENSITIVE_NAMES = "|".join(
    sorted((re.escape(name) for name in SENSITIVE_QUERY_KEYS), key=len, reverse=True)
)
# 값: 작은따옴표로 열었으면 작은따옴표까지, 큰따옴표로 열었으면(`\"` 또는 바로 뒤가 JSON 구조가 아닌
# 날 `"`) 큰따옴표까지, 따옴표가 없으면 `_VALUE_END` 또는 다음 비밀 이름 앞까지(옛 PinVi 규칙 그대로).
_RESIDUAL_SECRET_RE = re.compile(
    r"(?:(?<![A-Za-z0-9_.-])|(?<=\\[nrt])|(?<=%[0-9A-Fa-f]{2})|(?<=%25[0-9A-Fa-f]{2})"
    r"|(?<=\\u[0-9A-Fa-f]{4}))"
    rf"(?P<name>{_SENSITIVE_NAMES})(?P<eq>=|%3[Dd]|%253[Dd])"
    r"(?:(?P<q>\\?')(?:\\u[0-9A-Fa-f]{4}|\\\\|\\\"|[^'\"\\\n])+"
    r"|(?P<q2>\\\"|\"(?![,:}\]]))(?:\\u[0-9A-Fa-f]{4}|\\\\|[^\"\\\n])+"
    rf"|(?:(?!(?<![A-Za-z0-9_.-])(?:{_SENSITIVE_NAMES})(?:=|%3[Dd]))"
    rf"(?:\\u[0-9A-Fa-f]{{4}}|\\\\|[^{_VALUE_END}]))+)",
    re.IGNORECASE,
)


def _replace_residual(match: re.Match[str]) -> str:
    quote = match.group("q") or match.group("q2") or ""
    return f"{match.group('name')}{match.group('eq')}{quote}{REDACTED}"


def _redact_text(text: str) -> str:
    text = _TELEGRAM_TOKEN_RE.sub(rf"\g<id>\g<sep>{REDACTED}", text)
    return _RESIDUAL_SECRET_RE.sub(_replace_residual, PINVI_REDACTOR.redact_text(text))


def is_masked_address(value: object) -> bool:
    """이미 대역까지 가린 클라이언트 주소(`203.0.113.0`·`2001:db8:1::`)인가 — 다시 가리지 않는다.

    접근 기록 IP는 ADR-083에 따라 `/24`·`/48` 대역을 남긴다(`AccessLogIpMaskingFilter`). common 개인정보
    규칙은 IPv4를 통째로 가리므로 그 결과를 다시 가리면 대역 분석이 사라진다.
    """

    if not isinstance(value, str):
        return False
    try:
        ipaddress.ip_address(value)
    except ValueError:
        return False
    return mask_ip(value) == value


class _DuplicateKeyError(ValueError):
    pass


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    keys = [key for key, _ in pairs]
    if len(keys) != len(set(keys)):
        # `json.loads`는 마지막 값만 남긴다 — 앞 값의 비밀을 못 보므로 문자열 경로로 간다.
        raise _DuplicateKeyError
    return dict(pairs)


def _redact_json_line(text: str) -> str | None:
    """JSON 객체·배열 한 줄(structlog 출력)이면 값을 풀어 가린 뒤 다시 쓴다 — 가린 줄도 JSON이다.

    문자열 정규식은 JSON escape(`\\"`)를 값의 일부로 먹어 줄을 깰 수 있다. 원문이 ASCII만이면
    `ensure_ascii=True`(structlog 기본)로, 아니면 원문 문자를 유지해 다시 쓴다. 키가 겹치거나
    중첩이 너무 깊으면 None(문자열 경로로 가린다).
    """

    stripped = text.strip()
    if not (
        (stripped.startswith("{") and stripped.endswith("}"))
        or (stripped.startswith("[") and stripped.endswith("]"))
    ):
        return None
    try:
        payload = json.loads(stripped, object_pairs_hook=_reject_duplicate_keys)
    except ValueError, RecursionError:
        return None
    try:
        redacted = _redact_json_value(payload)
    except RecursionError:
        return None
    if redacted == payload:
        return text
    return json.dumps(redacted, ensure_ascii=text.isascii())


def _redact_json_value(value: Any) -> Any:
    if isinstance(value, str):
        return value if is_masked_address(value) else _redact_text(value)
    if isinstance(value, dict):
        return {
            _redact_text(key): REDACTED
            if is_secret_key_name(key, item) and item is not None
            else _redact_json_value(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_redact_json_value(item) for item in value]
    return value


def redact_secrets(text: str) -> str:
    """자유 텍스트(로그 줄·예외 메시지·URL)에서 비밀값을 가린다.

    PinVi Telegram token 규칙 → common `redact_text`(+ PinVi 경로 토큰) → PinVi 잔여 규칙 순이다.
    JSON 객체·배열 한 줄은 키·값 단위로 가려 다시 쓴다(줄이 JSON으로 남는다). structlog event-dict의
    비밀 이름 키는 `app.core.logging.redact_event_dict`가 렌더 전에 따로 가린다.
    """

    as_json = _redact_json_line(text)
    if as_json is not None:
        return as_json
    return _redact_text(text)


def sanitize_url(url: object) -> str:
    """URL 하나를 가린다(운영 콘솔 `ops_call_log` url 기록용) — common `redact_url` + PinVi 잔여 규칙."""

    text = _TELEGRAM_TOKEN_RE.sub(rf"\g<id>\g<sep>{REDACTED}", str(url))
    return _RESIDUAL_SECRET_RE.sub(_replace_residual, PINVI_REDACTOR.redact_url(text))


def _redact_arg(value: object) -> object:
    if value is None or isinstance(value, (bool, int, float)) or is_masked_address(value):
        return value
    text = str(value)
    redacted = redact_secrets(text)
    return redacted if redacted != text else value


_UNREDACTABLE = "[log message dropped: secret redaction failed]"


class SecretRedactingFilter(logging.Filter):
    """LogRecord의 msg·args·예외 문자열에서 비밀값을 가린다.

    args는 모양을 유지한 채 원소만 바꾼다 — uvicorn AccessFormatter처럼 args를 튜플로
    풀어 쓰는 formatter가 있어서다. httpx는 URL을 `httpx.URL` 객체로 넘기므로 문자열이
    아닌 원소도 문자열로 바꿔 검사한다(가릴 것이 있을 때만 교체).

    filter는 logging이 예외를 잡아 주지 않는 자리다(`Filterer.filter`) — 여기서 난 예외는
    로그를 남긴 앱 코드로 샌다. 그래서 실패하면 **fail-closed**로 통과시킨다:
    - 메시지 단계 실패: msg를 고정 문구로, args를 None으로. 5개 인자가 필수인 접근 기록은 버린다.
    - 예외 단계 실패: exc_info를 지우고 exc_text를 고정 문구로. 로거 단위 filter라면 뒤의 모든
      handler가 traceback 없이 받는다.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            if (
                record.name == "uvicorn.access"
                and isinstance(record.args, tuple)
                and len(record.args) >= 3
            ):
                path = str(record.args[2]).split("?", 1)[0].rstrip("/")
                if path.startswith("/auth/oauth/") and path.endswith("/callback"):
                    return False
            self._redact_message(record)
        except Exception:
            record.msg = _UNREDACTABLE
            record.args = None
        if record.name == "uvicorn.access" and record.args is None:
            return False
        try:
            if record.exc_info and not record.exc_text:
                record.exc_text = logging.Formatter().formatException(record.exc_info)
            if record.exc_text:
                record.exc_text = redact_secrets(record.exc_text)
            if record.stack_info:
                record.stack_info = redact_secrets(record.stack_info)
        except Exception:
            record.exc_info = None
            record.exc_text = _UNREDACTABLE
            record.stack_info = None
        return True

    @staticmethod
    def _redact_message(record: logging.LogRecord) -> None:
        args: Any = record.args
        if isinstance(args, tuple):
            record.args = tuple(_redact_arg(arg) for arg in args)
        elif isinstance(args, Mapping):
            record.args = {key: _redact_arg(value) for key, value in args.items()}
        # 비밀값이 format 문자열 자체(또는 msg 객체)에 있으면 완성된 메시지로 바꿔 끼운다.
        # args 원소만 고친 경우(uvicorn access 줄)는 여기서 바뀌는 것이 없어 모양이 유지된다.
        # 이미 대역까지 가린 주소 원소는 자리표시자로 바꿔 메시지를 가린다 — common 개인정보 규칙이
        # 대역(`203.0.113.0`)까지 지우지 않게(ADR-083).
        addresses: dict[str, str] = {}
        if isinstance(record.args, tuple):
            masked_args: list[object] = []
            for index, arg in enumerate(record.args):
                if is_masked_address(arg):
                    marker = f"PINVIMASKEDADDR{index}X"
                    addresses[marker] = str(arg)
                    masked_args.append(marker)
                else:
                    masked_args.append(arg)
        try:
            if addresses:
                message = str(record.msg) % tuple(masked_args)
            else:
                message = record.getMessage()
        except TypeError, ValueError, KeyError:
            # 깨진 format — logging은 handleError에서 raw msg를 stderr로 찍으므로 그것도 가린다.
            raw = str(record.msg)
            redacted_raw = redact_secrets(raw)
            if redacted_raw != raw:
                record.msg = redacted_raw
            return
        redacted = redact_secrets(message)
        if redacted != message:
            # 경로가 token으로 끝나면 공통 규칙이 뒤의 HTTP/1.1까지 비밀값으로 본다.
            # 인자별 마스킹 후 표준 프로토콜 표기만 바뀐 경우에는 5개 인자를 그대로 둔다.
            if (
                record.name == "uvicorn.access"
                and record.msg == '%s - "%s %s HTTP/%s" %d'
                and isinstance(record.args, tuple)
                and len(record.args) == 5
                and record.args[3] in ("1.0", "1.1", "2", "3")
                and redacted == f'{message.rpartition(" HTTP/")[0]} {REDACTED}" {record.args[4]}'
            ):
                return
            for marker, address in addresses.items():
                redacted = redacted.replace(marker, address)
            record.msg = redacted
            record.args = None
