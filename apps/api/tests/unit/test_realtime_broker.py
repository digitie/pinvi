"""Realtime broker unit tests."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

import pytest
from prometheus_client import REGISTRY

from app.services.realtime_broker import RealtimeBroker, RealtimeConnectionLimitError

pytestmark = pytest.mark.asyncio


class FakeSocket:
    def __init__(self) -> None:
        self.messages: list[dict[str, Any]] = []
        self.delay_seconds = 0.0
        self.close_code: int | None = None

    async def close(self, code: int = 1000, reason: str | None = None) -> None:
        self.close_code = code

    async def send_json(self, data: Any) -> None:
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        if not isinstance(data, dict):
            raise TypeError("broker messages must be JSON objects")
        self.messages.append(data)


def _metric_sample(name: str, labels: dict[str, str]) -> float:
    value = REGISTRY.get_sample_value(name, labels)
    if value is None:
        return 0.0
    return float(value)


async def test_broker_broadcasts_event_to_trip_connections() -> None:
    broker = RealtimeBroker()
    trip_id = uuid.uuid4()
    user_id = uuid.uuid4()
    socket_a = FakeSocket()
    socket_b = FakeSocket()

    await broker.connect(socket_a, trip_id=trip_id, user_id=user_id)
    await broker.connect(socket_b, trip_id=trip_id, user_id=uuid.uuid4())
    await broker.publish_event(
        trip_id=trip_id,
        event_type="trip.updated",
        actor_user_id=user_id,
        payload={"changes": {"title": "새 제목"}, "version": 2},
        version=2,
    )

    event_a = socket_a.messages[-1]
    event_b = socket_b.messages[-1]
    assert event_a == event_b
    assert event_a["type"] == "trip.updated"
    assert event_a["trip_id"] == str(trip_id)
    assert event_a["actor_user_id"] == str(user_id)
    assert event_a["version"] == 2
    assert event_a["payload"]["changes"]["title"] == "새 제목"


async def test_broker_updates_presence_and_removes_connection() -> None:
    broker = RealtimeBroker()
    trip_id = uuid.uuid4()
    user_id = uuid.uuid4()
    socket = FakeSocket()

    connection = await broker.connect(socket, trip_id=trip_id, user_id=user_id)
    await broker.mark_seen(connection, viewing_day=3)
    await broker.publish_presence(connection, is_online=True)

    assert await broker.connection_count(trip_id) == 1
    assert socket.messages[-1]["type"] == "presence.update"
    assert socket.messages[-1]["payload"] == {
        "user_id": str(user_id),
        "viewing_day": 3,
        "is_online": True,
    }

    await broker.disconnect(connection)
    assert await broker.connection_count(trip_id) == 0


async def test_broker_rejects_trip_connection_cap() -> None:
    broker = RealtimeBroker(max_connections_per_trip=1, max_connections_total=0)
    trip_id = uuid.uuid4()

    await broker.connect(FakeSocket(), trip_id=trip_id, user_id=uuid.uuid4())

    with pytest.raises(RealtimeConnectionLimitError) as exc_info:
        await broker.connect(FakeSocket(), trip_id=trip_id, user_id=uuid.uuid4())

    assert exc_info.value.reason == "trip_connection_limit_exceeded"
    assert await broker.connection_count(trip_id) == 1


async def test_broker_rejects_process_connection_cap() -> None:
    broker = RealtimeBroker(max_connections_per_trip=10, max_connections_total=1)

    await broker.connect(FakeSocket(), trip_id=uuid.uuid4(), user_id=uuid.uuid4())

    with pytest.raises(RealtimeConnectionLimitError) as exc_info:
        await broker.connect(FakeSocket(), trip_id=uuid.uuid4(), user_id=uuid.uuid4())

    assert exc_info.value.reason == "process_connection_limit_exceeded"
    assert await broker.total_connection_count() == 1


async def test_broker_drops_slow_connection_without_blocking_broadcast() -> None:
    broker = RealtimeBroker(send_timeout_seconds=0.001)
    trip_id = uuid.uuid4()
    actor_id = uuid.uuid4()
    fast_socket = FakeSocket()
    slow_socket = FakeSocket()

    await broker.connect(fast_socket, trip_id=trip_id, user_id=actor_id)
    await broker.connect(slow_socket, trip_id=trip_id, user_id=uuid.uuid4())
    slow_socket.delay_seconds = 0.05

    await broker.publish_event(
        trip_id=trip_id,
        event_type="trip.updated",
        actor_user_id=actor_id,
        payload={"changes": {"title": "새 제목"}},
        version=3,
    )

    assert fast_socket.messages[-1]["type"] == "trip.updated"
    assert await broker.connection_count(trip_id) == 1


async def test_broker_publish_event_nowait_returns_before_slow_broadcast() -> None:
    broker = RealtimeBroker(send_timeout_seconds=1.0)
    trip_id = uuid.uuid4()
    actor_id = uuid.uuid4()
    fast_socket = FakeSocket()
    slow_socket = FakeSocket()

    await broker.connect(fast_socket, trip_id=trip_id, user_id=actor_id)
    await broker.connect(slow_socket, trip_id=trip_id, user_id=uuid.uuid4())
    slow_socket.delay_seconds = 0.05

    task = broker.publish_event_nowait(
        trip_id=trip_id,
        event_type="trip.updated",
        actor_user_id=actor_id,
        payload={"changes": {"title": "느린 전송 분리"}},
        version=4,
    )

    assert not task.done()
    await asyncio.wait_for(task, timeout=1.0)
    assert fast_socket.messages[-1]["type"] == "trip.updated"
    assert slow_socket.messages[-1]["type"] == "trip.updated"


async def test_broker_metrics_track_connections_broadcasts_and_stale_removal() -> None:
    broker = RealtimeBroker(send_timeout_seconds=0.001, metrics_enabled=True)
    trip_id = uuid.uuid4()
    actor_id = uuid.uuid4()
    fast_socket = FakeSocket()
    slow_socket = FakeSocket()

    active_before = _metric_sample(
        "pinvi_api_ws_active_connections",
        {"channel": "trip"},
    )
    accepted_before = _metric_sample(
        "pinvi_api_ws_connections_total",
        {"channel": "trip", "result": "accepted", "reason": "accepted"},
    )
    broadcast_before = _metric_sample(
        "pinvi_api_ws_broadcasts_total",
        {"channel": "trip", "type": "trip.updated", "result": "stale_removed"},
    )
    failure_before = _metric_sample(
        "pinvi_api_ws_send_failures_total",
        {"channel": "trip", "reason": "timeout"},
    )

    await broker.connect(fast_socket, trip_id=trip_id, user_id=actor_id)
    await broker.connect(slow_socket, trip_id=trip_id, user_id=uuid.uuid4())
    assert _metric_sample("pinvi_api_ws_active_connections", {"channel": "trip"}) == (
        active_before + 2
    )
    assert _metric_sample(
        "pinvi_api_ws_connections_total",
        {"channel": "trip", "result": "accepted", "reason": "accepted"},
    ) == (accepted_before + 2)

    slow_socket.delay_seconds = 0.05
    await broker.publish_event(
        trip_id=trip_id,
        event_type="trip.updated",
        actor_user_id=actor_id,
        payload={"changes": {"title": "metric"}},
        version=5,
    )

    assert await broker.connection_count(trip_id) == 1
    assert _metric_sample(
        "pinvi_api_ws_broadcasts_total",
        {"channel": "trip", "type": "trip.updated", "result": "stale_removed"},
    ) == (broadcast_before + 1)
    assert _metric_sample(
        "pinvi_api_ws_send_failures_total",
        {"channel": "trip", "reason": "timeout"},
    ) == (failure_before + 1)

    await broker.reset()
    assert _metric_sample("pinvi_api_ws_active_connections", {"channel": "trip"}) == active_before


async def test_broker_metrics_track_connection_cap_rejection() -> None:
    broker = RealtimeBroker(
        max_connections_per_trip=1,
        max_connections_total=0,
        metrics_enabled=True,
    )
    trip_id = uuid.uuid4()
    rejected_before = _metric_sample(
        "pinvi_api_ws_connections_total",
        {
            "channel": "trip",
            "result": "rejected",
            "reason": "trip_connection_limit_exceeded",
        },
    )

    await broker.connect(FakeSocket(), trip_id=trip_id, user_id=uuid.uuid4())
    with pytest.raises(RealtimeConnectionLimitError):
        await broker.connect(FakeSocket(), trip_id=trip_id, user_id=uuid.uuid4())

    assert _metric_sample(
        "pinvi_api_ws_connections_total",
        {
            "channel": "trip",
            "result": "rejected",
            "reason": "trip_connection_limit_exceeded",
        },
    ) == (rejected_before + 1)
    await broker.reset()


async def test_revoke_member_disconnects_only_that_users_devices_in_one_trip() -> None:
    broker = RealtimeBroker()
    trip_id, user_id = uuid.uuid4(), uuid.uuid4()
    first, second, owner, other = FakeSocket(), FakeSocket(), FakeSocket(), FakeSocket()
    for socket in (first, second):
        await broker.connect(socket, trip_id=trip_id, user_id=user_id)
    await broker.connect(owner, trip_id=trip_id, user_id=uuid.uuid4())
    await broker.connect(other, trip_id=uuid.uuid4(), user_id=user_id)
    opening = broker.watch_handshake(trip_id, user_id)
    await broker.revoke_member(trip_id=trip_id, user_id=user_id)
    assert opening.is_set()
    assert not broker.watch_handshake(trip_id, user_id).is_set()
    assert first.close_code == second.close_code == 4403
    assert owner.close_code is other.close_code is None
    assert await broker.total_connection_count() == 2
    await broker.publish_event(
        trip_id=trip_id, event_type="trip.updated", actor_user_id=None, payload={}
    )
    assert owner.messages[-1]["type"] == "trip.updated"
    assert all(s.messages[-1]["type"] != "trip.updated" for s in (first, second, other))
