"""provider 라이브러리(`python-*-api`)의 결정적 실패를 Dagster 재시도에서 뺀다.

모든 `python-*-api` 라이브러리는 검증된 필드가 응답의 모든 행에서 통째로 사라지면
`*SchemaDriftError`(`retryable=False`, 라이브러리에 따라 `result_code="SCHEMA_DRIFT"`)를 낸다.
원천의 형식 변경이라 같은 요청을 다시 보내도 같은 답이다 — asset `RetryPolicy`가 60s/180s/420s를
기다리며 세 번 더 부르는 것은 할당량과 시간만 쓴다.

`fail_fast_on_provider_drift()`는 예외 사슬(`__cause__`/`__context__`, ExceptionGroup 포함)에서
그런 오류를 찾으면 `dagster.Failure(allow_retries=False)`로 바꿔 올린다. 그 밖의 예외(5xx·timeout·
rate limit 등 재시도할 만한 실패)는 그대로 통과시켜 기존 `RetryPolicy`를 따른다.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from dagster import Failure, MetadataValue

SCHEMA_DRIFT_RESULT_CODE = "SCHEMA_DRIFT"
_MAX_CHAIN = 64


def find_provider_drift_error(exc: BaseException) -> BaseException | None:
    """예외 사슬에서 재시도 불가 provider 형식 변경 오류를 찾는다(없으면 None)."""

    seen: set[int] = set()
    stack: list[BaseException] = [exc]
    while stack and len(seen) < _MAX_CHAIN:
        current = stack.pop()
        if id(current) in seen:
            continue
        seen.add(id(current))
        if _is_provider_drift(current):
            return current
        if isinstance(current, BaseExceptionGroup):
            stack.extend(current.exceptions)
        for linked in (current.__cause__, current.__context__):
            if linked is not None:
                stack.append(linked)
    return None


def _is_provider_drift(exc: BaseException) -> bool:
    if getattr(exc, "retryable", None) is not False:
        return False
    if type(exc).__name__.endswith("SchemaDriftError"):
        return True
    return getattr(exc, "result_code", None) == SCHEMA_DRIFT_RESULT_CODE


def drift_failure(drift: BaseException, *, provider: str) -> Failure:
    """형식 변경 오류를 재시도 없는 Dagster `Failure`로 만든다. 값은 담지 않는다."""

    metadata: dict[str, Any] = {
        "provider": provider,
        "error_type": type(drift).__name__,
        "retryable": False,
    }
    for attr in ("endpoint", "service_name", "result_code"):
        value = getattr(drift, attr, None)
        if isinstance(value, str) and value:
            metadata[attr] = value
    missing = getattr(drift, "missing_fields", None)
    if isinstance(missing, tuple) and missing:
        # 필드 이름만 남긴다 — 라이브러리 계약상 값은 예외에 들어 있지 않다.
        names = [str(item[0]) if isinstance(item, tuple) and item else str(item) for item in missing]
        metadata["missing_fields"] = MetadataValue.text(", ".join(names))
    return Failure(
        description=(
            f"{provider} 응답 형식 변경(schema drift) — 재시도해도 같은 결과라 재시도하지 않는다: "
            f"{type(drift).__name__}: {drift}"
        ),
        metadata=metadata,
        allow_retries=False,
    )


@contextmanager
def fail_fast_on_provider_drift(provider: str) -> Iterator[None]:
    """블록 안에서 provider 형식 변경 오류가 나면 재시도 없는 `Failure`로 바꾼다."""

    try:
        yield
    except Failure:
        raise
    except Exception as exc:
        drift = find_provider_drift_error(exc)
        if drift is None:
            raise
        raise drift_failure(drift, provider=provider) from exc
