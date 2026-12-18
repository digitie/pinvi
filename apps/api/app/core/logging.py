"""structlog 설정 — JSON 출력 + KST timestamp.

`docs/integrations/loki.md` §3.

외부 호출 URL의 비밀값(kor-travel-geo `?key=`, Telegram `/bot<token>/` 등)이 stdout 로그에
남지 않게 한다(2026-11-02 prod 점검에서 httpx INFO 줄이 geo key를 찍은 것을 확인):

- httpx·httpcore 로거는 WARNING부터만 낸다(요청마다 URL을 찍는 INFO·DEBUG 줄 차단).
- 방어선 2: root·uvicorn handler와 httpx·uvicorn 로거에 `SecretRedactingFilter`를 단다.
- structlog 예외 렌더러는 프레임 지역 변수를 찍지 않는다(`show_locals=False`).
- structlog event-dict의 비밀 이름 키는 렌더 전에 가린다(`redact_event_dict`).
"""

from __future__ import annotations

import logging
import sys
from collections.abc import MutableMapping
from typing import Any, cast

import structlog
from kortravelcommon.pii_masking import AccessLogIpMaskingFilter
from structlog.tracebacks import ExceptionDictTransformer

from app.core.redaction import REDACTED, SecretRedactingFilter, is_secret_key_name

# 요청마다 전체 URL을 INFO/DEBUG로 찍는 HTTP client 로거.
_QUIET_HTTP_LOGGERS = ("httpx", "httpcore")
# 레코드를 직접 내는 로거(로거 단위 filter는 자식 로거에서 전파된 레코드에는 걸리지 않는다).
_FILTERED_LOGGERS = ("httpx", "httpcore", "uvicorn", "uvicorn.access", "uvicorn.error")


def _attach_redaction(target: logging.Logger | logging.Handler) -> None:
    if not any(isinstance(existing, SecretRedactingFilter) for existing in target.filters):
        target.addFilter(SecretRedactingFilter())


def install_secret_redaction() -> None:
    """root·uvicorn의 현재 handler와 직접 내는 로거에 비밀값 필터를 단다(멱등)."""

    # 접근 기록의 클라이언트 IP는 대역(/24·/48)까지만 남긴다(ADR-083) — 컨테이너 로그는 크기 상한 순환이라
    # 원문 IP를 두면 보존기간을 시간으로 보장할 수 없다.
    # `uvicorn.error`도 WebSocket 연결 줄에 클라이언트 주소를 싣는다.
    # 비밀값 필터보다 **먼저** 단다 — 비밀값 필터(common 개인정보 규칙)가 원문 IP를 먼저 지우면
    # 대역 계산이 `0.0.0.0`으로 떨어진다. 비밀값 필터는 이미 가린 대역은 다시 가리지 않는다.
    for name in ("uvicorn.access", "uvicorn.error"):
        named = logging.getLogger(name)
        if not any(isinstance(existing, AccessLogIpMaskingFilter) for existing in named.filters):
            named.filters.insert(0, AccessLogIpMaskingFilter())
    for handler in logging.getLogger().handlers:
        _attach_redaction(handler)
    for name in _FILTERED_LOGGERS:
        named = logging.getLogger(name)
        _attach_redaction(named)
        for handler in named.handlers:
            _attach_redaction(handler)


def redact_event_dict(
    _logger: object, _method_name: str, event_dict: MutableMapping[str, Any]
) -> MutableMapping[str, Any]:
    """structlog event-dict에서 비밀 이름 키(`api_key=…`, `token=…`)의 값을 가린다.

    JSON으로 렌더되면 `"api_key": "…"` 꼴이 되어 문자열 필터(`이름=값`)가 못 본다.
    """

    for key in list(event_dict):
        value = event_dict[key]
        if _is_secret_key(key, value) and value is not None:
            event_dict[key] = REDACTED
        else:
            event_dict[key] = _redacted_copy(value, depth=1)
    return event_dict


def _is_secret_key(key: object, value: object) -> bool:
    return is_secret_key_name(key, value)


def _redacted_copy(value: Any, *, depth: int) -> Any:
    """중첩 dict·list(`params={"serviceKey": …}`, `items=[{"token": …}]`)를 **복사해** 가린다 —
    호출자의 객체를 바꾸지 않는다(3단계까지). 그 밖의 값은 그대로 돌려준다."""

    if depth > 3:
        return value
    if isinstance(value, dict):
        return {
            key: REDACTED
            if _is_secret_key(key, item) and item is not None
            else _redacted_copy(item, depth=depth + 1)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_redacted_copy(item, depth=depth + 1) for item in value]
    if type(value) is tuple:
        return tuple(_redacted_copy(item, depth=depth + 1) for item in value)
    return value


def configure_logging(level: str = "INFO") -> None:
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            redact_event_dict,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=False),
            # `dict_tracebacks`와 같되 프레임 지역 변수는 찍지 않는다 — 지역 변수 repr
            # (`"api_key": "'…'"`, DB 접속 인자의 password)는 URL 모양이 아니라 필터가 못 가린다.
            structlog.processors.ExceptionRenderer(ExceptionDictTransformer(show_locals=False)),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.stdlib.BoundLogger,
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )
    logging.basicConfig(
        level=level,
        format="%(message)s",
        stream=sys.stdout,
    )
    for name in _QUIET_HTTP_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)
    install_secret_redaction()


def get_logger(name: str | None = None) -> structlog.stdlib.BoundLogger:
    return cast(structlog.stdlib.BoundLogger, structlog.get_logger(name))
