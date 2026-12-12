"""pytest fixture — Sprint 1 단위 테스트 진입점.

PostGIS testcontainer는 Sprint 2 통합 테스트에서 활성화. Sprint 1은 단위만.
"""

from __future__ import annotations

from collections.abc import Iterator

import pytest


@pytest.fixture(scope="session", autouse=True)
def _ops_console_test_settings() -> Iterator[None]:
    """운영 콘솔 관측 설정을 시험용으로 고정한다(T-OPS-CONSOLE).

    - 수신 `X-Request-ID`를 믿는다: 시험이 보낸 UUID가 감사·타임라인 행의 request id로 결정적으로
      남게. 운영 기본값(False)의 동작은 `tests/unit/test_request_id_trust.py`가 따로 본다.
    - 보존 삭제 loop를 끈다: 시험의 app lifespan이 백그라운드 DELETE를 띄우지 않게.
    """
    from app.core.config import settings

    saved_trust = settings.pinvi_ops_trust_incoming_request_id
    saved_interval = settings.pinvi_ops_purge_interval_seconds
    settings.pinvi_ops_trust_incoming_request_id = True
    settings.pinvi_ops_purge_interval_seconds = 0
    yield
    settings.pinvi_ops_trust_incoming_request_id = saved_trust
    settings.pinvi_ops_purge_interval_seconds = saved_interval


@pytest.fixture(autouse=True)
def _reset_ops_console_sinks() -> Iterator[None]:
    """프로세스 전역 관측 큐(호출·요청 로그)에 앞 시험의 기록이 남아 다음 시험으로 새지 않게 비운다."""
    from app.core.ops_console import call_sink, request_sink

    for sink in (call_sink, request_sink):
        sink._queue.clear()
        sink._task = None
        sink._closed = False
    yield


@pytest.fixture(autouse=True)
def _configure_logging() -> None:
    from app.core.logging import configure_logging

    configure_logging(level="WARNING")


@pytest.fixture(autouse=True)
def _reset_category_label_cache() -> Iterator[None]:
    """`category_labels`의 프로세스 캐시가 테스트 사이에 새지 않게 한다."""
    from app.services.category_labels import reset_category_label_cache

    reset_category_label_cache()
    yield
    reset_category_label_cache()


@pytest.fixture(autouse=True)
def _reset_weather_markers_cache() -> Iterator[None]:
    """weather `/markers` 프로세스 캐시(#621)가 테스트 사이에 새지 않게 한다."""
    from app.services.weather_markers_cache import reset_weather_markers_cache

    reset_weather_markers_cache()
    yield
    reset_weather_markers_cache()


@pytest.fixture(autouse=True)
def _reset_email_provider_pause() -> Iterator[None]:
    """email worker의 프로세스 단위 발송 정지(#720)가 테스트 사이에 새지 않게 한다."""
    from app.services.email_service import reset_provider_pause

    reset_provider_pause()
    yield
    reset_provider_pause()
