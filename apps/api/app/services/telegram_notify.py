"""Telegram 일정 알림 전송 client 생성 — T-106.

일정 알림 큐(`telegram_notifications.process_one`)가 `_make_client`로 시스템 봇 client를 만든다.
시스템 알림 outbox는 common `kortravelcommon.ops.outbox`로 옮겼다(`telegram_outbox`, 공용화 2단계 B18).
"""

from __future__ import annotations

from app.clients.telegram import TelegramClient
from app.core.config import settings
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks


def _make_client() -> TelegramClient:
    """실 전송용 client. 테스트는 이 함수를 monkeypatch한다."""
    http = ApiCallLoggingClient(
        base_url=settings.pinvi_telegram_api_base,
        event_hooks=api_call_event_hooks(provider="telegram"),
    )
    return TelegramClient(http, timeout_seconds=settings.pinvi_telegram_timeout_seconds)
