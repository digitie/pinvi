"""외부 HTTP 호출 관측 — common 운영 콘솔 `ops_call_log` 기록(§9.4, ADR-023 결정 4). 손실 허용 관측이다.

기록 모양은 common `kortravelcommon.ops.calllog.build_call_record` 하나(`ops_console.ops_call_log`)이고
큐는 `app.core.ops_console.call_sink`(common `QueueCallSink`, 상한 1024·batch 100·0.25초·일시 오류 재시도,
넘치면 버리고 지표로 센다)다. 이 모듈이 더하는 것은 PinVi 호출 지점의 전송 관측뿐이다:

- event hook에 없는 전송 오류·취소, `stream=True` 응답의 EOF/조기 close를 attempt당 한 번 기록한다
  (`ApiCallLoggingClient` — common `instrument`는 응답을 받은 호출만, transport 래퍼는 헤더 시점만 본다).
- 호출 지점의 provider tag가 `target`이 된다. 상관 키는 common contextvar(`request_id`·`run_id`·`step_key`)이고,
  요청 밖 worker가 `request.extensions["request_id"]`로 넘긴 상관 키가 있으면 그것을 쓴다.

URL은 common 가림 규칙(`redaction.json`)으로 가린 뒤 저장하고, 응답 본문·예외 message는 저장하지 않는다.
"""

from __future__ import annotations

import sys
import time
from collections.abc import AsyncIterator, Callable
from typing import Any

import httpx
from kortravelcommon.ops.calllog import record_call
from kortravelcommon.ops.context import request_id_var
from kortravelcommon.ops.request_id import is_valid_request_id

from app.core.ops_console import OPS_REDACTOR, call_sink

_PROVIDER_EXTENSION = "pinvi_provider"
_REQUEST_ID_EXTENSION = "request_id"
_REQUEST_STARTED_EXTENSION = "pinvi_api_call_started_at"
_TRACKER_EXTENSION = "pinvi_api_call_tracker"
_DEFER_RESPONSE_EXTENSION = "pinvi_api_call_defer_response"
# 가림이 실패한 호출의 URL 자리(원문을 남기지 않는다).
REDACTION_FAILED_URL = "redaction-failed:"


async def close_api_call_logs() -> None:
    """전송 client/업무 worker가 닫힌 뒤 lifespan 바깥에서 호출한다(남은 기록을 비운다)."""
    await call_sink.close()


class ApiCallTracker:
    """request.extensions에 시작 시각을 보관한다. 전역 request 추적표는 없다."""

    async def on_request(self, request: httpx.Request) -> None:
        request.extensions[_REQUEST_STARTED_EXTENSION] = time.time()
        request.extensions[_TRACKER_EXTENSION] = self

    def _record(
        self,
        request: httpx.Request,
        *,
        status_code: int | None,
        error: BaseException | None = None,
        bytes_in: int | None = None,
    ) -> None:
        started = request.extensions.pop(_REQUEST_STARTED_EXTENSION, None)
        request.extensions.pop(_TRACKER_EXTENSION, None)
        if not isinstance(started, float):
            return  # response/예외/취소가 같은 attempt를 중복 기록하지 않는다.
        # 요청 밖 worker가 `request.extensions["request_id"]`로 넘긴 상관 키가 있으면 그것을 쓴다.
        correlation = request.extensions.get(_REQUEST_ID_EXTENSION)
        token = request_id_var.set(correlation) if is_valid_request_id(correlation) else None
        try:
            # common `record_call`: 기록 생성(가림 포함)·제출의 어떤 예외도 호출 경로로 올리지 않는다(세고 버린다).
            record_call(
                call_sink,
                target=str(request.extensions.get(_PROVIDER_EXTENSION, "unknown"))[:64],
                method=request.method,
                url=_redacted_url(request.url),
                started=started,
                ended=time.time(),
                status=status_code,
                bytes_in=bytes_in,
                error=error,
            )
        finally:
            if token is not None:
                request_id_var.reset(token)

    async def on_response(self, response: httpx.Response) -> None:
        if not response.request.extensions.get(_DEFER_RESPONSE_EXTENSION):
            self._record(
                response.request,
                status_code=response.status_code,
                bytes_in=_content_length(response),
            )

    def on_error(self, request: httpx.Request, error: BaseException) -> None:
        self._record(request, status_code=None, error=error)


def _redacted_url(url: httpx.URL) -> str:
    """PinVi 추가 규칙(공유·저장소 경로 token, `sig`)을 얹은 common `Redactor`로 가린다(구조 유지 — 다시 파싱된다).

    `record_call` 안의 common 기본 규칙이 한 번 더 가린다(같은 규칙이라 결과가 같다). 이 함수는 `record_call`의
    예외 격리 **밖**(인자 계산)에서 돌므로 스스로 어떤 예외도 올리지 않는다 — 가림이 실패하면 URL을 남기지 않는다.
    """
    try:
        return OPS_REDACTOR.redact_text(str(url))
    except Exception:
        return REDACTION_FAILED_URL


def _content_length(response: httpx.Response) -> int | None:
    """응답 본문을 읽지 않는다(§9.4) — `Content-Length`가 있을 때만 크기를 남긴다."""
    value = response.headers.get("content-length")
    try:
        return int(value) if value is not None else None
    except ValueError:
        return None


class _ObservedResponseStream(httpx.AsyncByteStream):
    """stream=True 응답은 헤더가 아닌 EOF/실패/취소/조기 close에서 한 번 기록한다."""

    def __init__(
        self,
        stream: httpx.AsyncByteStream,
        request: httpx.Request,
        tracker: ApiCallTracker,
        status_code: int,
    ) -> None:
        self._stream = stream
        self._request = request
        self._tracker = tracker
        self._status_code = status_code

    async def __aiter__(self) -> AsyncIterator[bytes]:
        try:
            async for chunk in self._stream:
                yield chunk
        except BaseException as exc:
            self._tracker.on_error(self._request, exc)
            raise
        else:
            self._tracker._record(self._request, status_code=self._status_code)

    async def aclose(self) -> None:
        # bounded reader의 상한 예외/호출자 취소도 context manager의 close에서 보존한다.
        active_error = sys.exception()
        try:
            await self._stream.aclose()
        except BaseException as exc:
            self._tracker.on_error(self._request, exc)
            raise
        finally:
            self._tracker.on_error(
                self._request,
                active_error if active_error is not None else httpx.ResponseNotRead(),
            )


class ApiCallLoggingClient(httpx.AsyncClient):
    """event hook에 없는 전송·body read 오류/취소도 기록하고 원래 예외를 그대로 올린다."""

    async def send(self, request: httpx.Request, **kwargs: Any) -> httpx.Response:
        request.extensions[_DEFER_RESPONSE_EXTENSION] = True
        try:
            response = await super().send(request, **kwargs)
        except BaseException as exc:
            tracker = request.extensions.get(_TRACKER_EXTENSION)
            if isinstance(tracker, ApiCallTracker):
                tracker.on_error(request, exc)
            raise
        else:
            tracker = request.extensions.get(_TRACKER_EXTENSION)
            if isinstance(tracker, ApiCallTracker):
                if (
                    kwargs.get("stream")
                    and not response.is_stream_consumed
                    and isinstance(response.stream, httpx.AsyncByteStream)
                ):
                    response.stream = _ObservedResponseStream(
                        response.stream, request, tracker, response.status_code
                    )
                else:
                    tracker._record(
                        request,
                        status_code=response.status_code,
                        bytes_in=_content_length(response),
                    )
            return response
        finally:
            request.extensions.pop(_DEFER_RESPONSE_EXTENSION, None)


class ApiCallLoggingTransport(httpx.AsyncBaseTransport):
    """event hook 없이 attempt당 한 번 기록하는 transport 래퍼(응답 헤더 시점·전송 오류·취소).

    hook 있는 client를 거부하는 common 전송 경계(`kortravelcommon.ops.outbox.telegram_send_message`)에 넘기는
    client용이다 — 그 경계 안의 호출도 같은 `ops_call_log`에 남는다. URL은 같은 가림 규칙으로 가린다.
    """

    def __init__(self, inner: httpx.AsyncBaseTransport, *, provider: str) -> None:
        self._inner = inner
        self._provider = (provider.strip() or "unknown")[:64]

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        started = time.time()
        try:
            response = await self._inner.handle_async_request(request)
        except BaseException as exc:
            self._record(request, started, status_code=None, error=exc)
            raise
        self._record(
            request, started, status_code=response.status_code, bytes_in=_content_length(response)
        )
        return response

    def _record(
        self,
        request: httpx.Request,
        started: float,
        *,
        status_code: int | None,
        error: BaseException | None = None,
        bytes_in: int | None = None,
    ) -> None:
        record_call(
            call_sink,
            target=self._provider,
            method=request.method,
            url=_redacted_url(request.url),
            started=started,
            ended=time.time(),
            status=status_code,
            bytes_in=bytes_in,
            error=error,
        )

    async def aclose(self) -> None:
        await self._inner.aclose()


def api_call_event_hooks(*, provider: str) -> dict[str, list[Callable[..., Any]]]:
    """호출 지점의 provider tag(`target`)를 단다. transport 예외 기록은 ApiCallLoggingClient가 맡는다."""
    tracker = ApiCallTracker()
    provider_name = provider.strip() or "unknown"

    async def tag_provider(request: httpx.Request) -> None:
        request.extensions.setdefault(_PROVIDER_EXTENSION, provider_name)

    return {"request": [tag_provider, tracker.on_request], "response": [tracker.on_response]}
