"""외부 호출 동안 요청 세션이 풀 커넥션을 쥐지 않는다 (2026-11-02 점검, 복원력 수정 3).

요청 세션은 인증 조회부터 요청 끝까지 트랜잭션을 연 채 커넥션을 쥐었다. Map·weather 호출
(수 초~수십 초) 동안 그 커넥션이 idle-in-transaction으로 묶여, 동시 요청이 늘면 다른
엔드포인트가 풀 대기에 걸린다. 외부 호출 시점에 세션이 트랜잭션 밖이어야 한다.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request

from app.clients.kor_travel_map import FeatureBatchItem, FeatureTripCard, FoundFeatureBatchItem

pytestmark = pytest.mark.asyncio


async def _seed_user(db: AsyncSession) -> uuid.UUID:
    from app.models.user import User

    user_id = uuid.uuid4()
    db.add(
        User(
            user_id=user_id,
            email=f"release_{uuid.uuid4().hex[:8]}@pinvi.test",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
    )
    await db.commit()
    return user_id


async def test_auth_dependency_ends_read_transaction(session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.core.deps import get_current_user_id
    from app.core.security import create_access_token

    async with session_factory() as db:
        user_id = await _seed_user(db)

    async with session_factory() as db:
        request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})
        resolved = await get_current_user_id(
            request, db, pinvi_access=create_access_token(subject=str(user_id))
        )
        assert resolved == str(user_id)
        assert db.in_transaction() is False


class _TransactionProbeFeatureClient:
    """get_features가 불리는 순간 세션이 트랜잭션 안인지 기록한다."""

    def __init__(self, db: AsyncSession, feature_id: str) -> None:
        self._db = db
        self._feature_id = feature_id
        self.in_transaction_at_call: bool | None = None

    async def get_features(
        self,
        feature_ids: list[str],
        *,
        known_row_revisions: Mapping[str, int] | None = None,
    ) -> dict[str, FeatureBatchItem]:
        self.in_transaction_at_call = self._db.in_transaction()
        return {
            self._feature_id: FoundFeatureBatchItem(
                feature_id=self._feature_id,
                row_revision=1,
                trip_card=FeatureTripCard(
                    feature_id=self._feature_id,
                    kind="place",
                    name="도산서원",
                    category="heritage",
                    lon=128.84,
                    lat=36.728,
                    address={"road_address": "경상북도 안동시"},
                    marker_icon="monument",
                    marker_color="P-01",
                ),
            )
        }


async def test_release_keeps_transaction_when_writes_were_flushed(session_factory) -> None:  # type: ignore[no-untyped-def]
    """리뷰: flush된 쓰기는 new/dirty로 안 보인다 — 그때 커밋하면 호출자의 커밋 시점을 앞당긴다."""
    from app.db.session import release_read_connection
    from app.models.user import User

    user_id = uuid.uuid4()
    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"flushed_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=datetime.now(UTC),
            )
        )
        await db.flush()
        await release_read_connection(db)
        assert db.in_transaction() is True
        await db.rollback()

    async with session_factory() as db:
        assert await db.get(User, user_id) is None


async def test_flushed_writes_flag_clears_when_the_transaction_ends(session_factory) -> None:  # type: ignore[no-untyped-def]
    """flush 표시는 그 트랜잭션에서만 — 커밋 뒤의 읽기 트랜잭션은 다시 닫혀야 한다(소유자 trip view는
    rise/set 동기화가 flush·커밋한 뒤 view를 만든다)."""
    from app.db.session import release_read_connection
    from app.models.user import User

    async with session_factory() as db:
        db.add(
            User(
                user_id=uuid.uuid4(),
                email=f"flag_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=datetime.now(UTC),
            )
        )
        await db.flush()
        await db.commit()
        await db.get(User, uuid.uuid4())
        assert db.in_transaction() is True
        await release_read_connection(db)
        assert db.in_transaction() is False


async def test_weather_card_ends_read_transaction_before_weather_calls(
    session_factory: Any,
) -> None:
    from app.services.weather_card import build_feature_weather_card
    from tests.integration.test_weather_detail_direct_api import _default_handler, _detail_client

    async with session_factory() as db:

        def handle(request: Any) -> Any:
            assert not db.in_transaction()
            return _default_handler(request)

        client, seen = _detail_client(handle)
        await db.execute(text("SELECT 1"))
        await build_feature_weather_card(
            db, feature_id="f", lat=37.5, lon=127.0, asof=None, weather_client=client
        )
        assert len(seen) == 2
        await client.aclose()


async def test_trip_view_ends_read_transaction_before_map_call(session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    feature_cache.clear()
    feature_id = f"place:release{uuid.uuid4().hex[:8]}@raw"
    async with session_factory() as db:
        user_id = await _seed_user(db)
        trip = Trip(trip_id=uuid.uuid4(), owner_user_id=user_id, title="안동 여행")
        db.add(trip)
        await db.flush()
        db.add(TripDay(trip_id=trip.trip_id, day_index=1, title="1일차"))
        await db.flush()
        db.add(
            TripDayPoi(
                trip_id=trip.trip_id,
                day_index=1,
                sort_order="a0",
                feature_id=feature_id,
                feature_snapshot={"title": "도산서원"},
                added_by_user_id=user_id,
                currency="KRW",
            )
        )
        await db.commit()

    async with session_factory() as db:
        loaded = await db.get(Trip, trip.trip_id)
        assert loaded is not None
        client = _TransactionProbeFeatureClient(db, feature_id)
        view = await build_trip_view(db, trip=loaded, kor_travel_map_client=client)

    assert view["days"][0]["pois"][0]["feature_resolution_state"] == "found"
    assert client.in_transaction_at_call is False
