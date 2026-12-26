"""뜻이 정해지지 않은 오류의 공통 `code`(API 규약 M3)."""

from __future__ import annotations

#: 앱이 이유를 따로 붙이지 않은 오류에 넣는 값. 읽는 쪽은 `code`가 없는 응답과 똑같이 다룬다.
GENERIC_PROBLEM_CODES = frozenset(
    {
        "UNAUTHORIZED",
        "FORBIDDEN",
        "ROUTE_NOT_FOUND",
        "METHOD_NOT_ALLOWED",
        "CONFLICT",
        "VALIDATION_ERROR",
        "RATE_LIMITED",
        "INTERNAL_ERROR",
        "BAD_GATEWAY",
        "SERVICE_UNAVAILABLE",
        "GATEWAY_TIMEOUT",
        "HTTP_ERROR",
    }
)


def specific_problem_code(value: object) -> str | None:
    """뜻이 있는 `code`만 돌려준다. 비었거나 공통 값이면 None."""
    if isinstance(value, str) and value and value not in GENERIC_PROBLEM_CODES:
        return value
    return None
