"""Trip 상세 view builder feature_id 계약 회귀 테스트."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Mapping
from datetime import UTC, date, datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx
import pytest

from app.clients.kor_travel_map import (
    FeatureBatchItem,
    FeatureTripCard,
    FoundFeatureBatchItem,
    KorTravelMapClient,
    KorTravelMapUnavailable,
    MissingFeatureBatchItem,
    RetiredFeatureBatchItem,
    SuppressedFeatureBatchItem,
    UnchangedFeatureBatchItem,
)

pytestmark = pytest.mark.asyncio


def _feature_card(feature_id: str, name: str) -> FeatureTripCard:
    return FeatureTripCard(
        feature_id=feature_id,
        kind="place",
        name=name,
        category="attraction",
        lon=126.977,
        lat=37.579,
        address={"road_address": "서울특별시 종로구"},
        marker_icon="monument",
        marker_color="P-01",
    )


class _StringFeatureClient:
    def __init__(self) -> None:
        self.requested_ids: list[str] = []

    async def get_features(
        self,
        feature_ids: list[str],
        *,
        known_row_revisions: Mapping[str, int] | None = None,
    ) -> dict[str, FeatureBatchItem]:
        self.requested_ids = list(feature_ids)
        assert known_row_revisions == {}
        return {
            "place:abc123@raw": FoundFeatureBatchItem(
                feature_id="place:abc123@raw",
                row_revision=7,
                trip_card=_feature_card("place:abc123@raw", "최신 경복궁"),
            )
        }


class _BatchOutcomeFeatureClient:
    def __init__(
        self,
        *,
        response: dict[str, FeatureBatchItem] | None = None,
        error: Exception | None = None,
    ) -> None:
        self.response = response
        self.error = error

    async def get_features(
        self,
        feature_ids: list[str],
        *,
        known_row_revisions: Mapping[str, int] | None = None,
    ) -> dict[str, FeatureBatchItem]:
        assert known_row_revisions == {}
        if self.error is not None:
            raise self.error
        assert self.response is not None
        return self.response


async def test_build_trip_view_batches_opaque_feature_ids(session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.trip_view_builder import build_trip_view

    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        user = User(
            user_id=user_id,
            email=f"builder_{uuid.uuid4().hex[:8]}@pinvi.test",
            status="active",
            email_verified_at=now,
        )
        db.add(user)
        await db.flush()

        trip = Trip(
            trip_id=trip_id,
            owner_user_id=user_id,
            title="서울 여행",
            start_date=date(2026, 5, 6),
            end_date=date(2026, 5, 6),
        )
        day = TripDay(trip_id=trip_id, day_index=1, title="1일차")
        db.add_all([trip, day])
        await db.flush()

        poi = TripDayPoi(
            trip_id=trip_id,
            day_index=1,
            sort_order="a0",
            feature_id="place:abc123@raw",
            feature_snapshot={"title": "저장된 경복궁"},
            added_by_user_id=user_id,
            currency="KRW",
        )
        db.add(poi)
        await db.commit()
        await db.refresh(trip)

        kor_travel_map_client = _StringFeatureClient()
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=kor_travel_map_client)

    assert kor_travel_map_client.requested_ids == ["place:abc123@raw"]
    assert view["broken_feature_count"] == 0
    built_poi = view["days"][0]["pois"][0]
    assert built_poi["feature_id"] == "place:abc123@raw"
    assert built_poi["feature_resolution_state"] == "found"
    assert built_poi["title"] == "최신 경복궁"
    assert built_poi["feature"]["coord"] == {"lon": 126.977, "lat": 37.579}
    # 일출·일몰은 저장 KASI 행이 아니라 최신 feature 좌표(snapshot엔 없음)·날짜로 astral 계산(요청 18).
    assert built_poi["rise_set"]["status"] == "success"
    assert built_poi["rise_set"]["locdate"] == date(2026, 5, 6)
    sunrise = built_poi["rise_set"]["sunrise_at"]
    assert sunrise.astimezone(ZoneInfo("Asia/Seoul")).strftime("%H:%M") == "05:32"


async def test_build_trip_view_weather_client_none_marks_all_unavailable(
    session_factory,  # type: ignore[no-untyped-def]
) -> None:
    """T-365 — `weather_client` 미주입이면 kor-travel-weather를 조회하지 않고
    feature 해석 상태(missing/retired 등)와 무관하게 균일하게 unavailable로 표시한다."""
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    feature_cache.clear()
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"weather_none_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="날씨 미주입 여행")
        db.add_all(
            [
                trip,
                TripDay(trip_id=trip_id, day_index=1, date=date(2026, 7, 30)),
                TripDay(trip_id=trip_id, day_index=2, date=date(2026, 7, 30)),
            ]
        )
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=day_index,
                    sort_order="a0",
                    feature_id="weather:found",
                    feature_snapshot={"title": "저장본"},
                    added_by_user_id=user_id,
                    currency="KRW",
                )
                for day_index in (1, 2)
            ]
        )
        await db.commit()
        await db.refresh(trip)

        client = _BatchOutcomeFeatureClient(
            response={
                "weather:found": FoundFeatureBatchItem(
                    feature_id="weather:found",
                    row_revision=1,
                    trip_card=_feature_card("weather:found", "저장본"),
                )
            }
        )
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=client)

    assert [day["weather_by_feature_id"]["weather:found"]["state"] for day in view["days"]] == [
        "unavailable",
        "unavailable",
    ]
    feature_cache.clear()


async def test_build_trip_view_weather_client_none_omits_undated_day(
    session_factory,  # type: ignore[no-untyped-def]
) -> None:
    """T-365 — effective_date가 없는 day(날짜 미지정 + trip.start_date도 없음)는
    `weather_client=None` fallback에서도 `build_trip_weather_via_kor_travel_weather`와
    같이 생략한다(`trip_weather_batch.py`의 `effective_date is None` 스킵과 셰입을
    맞춘다) — 포함해 `unavailable`로 잘못 채우지 않는다."""
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    feature_cache.clear()
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"weather_none_undated_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        # 날짜 미지정 trip(start_date 없음) + 날짜 미지정 day — effective_date가 없다.
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="날짜 미지정 여행")
        day = TripDay(trip_id=trip_id, day_index=1, title="1일차")
        db.add_all([trip, day])
        await db.flush()
        db.add(
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order="a0",
                feature_id="weather:found",
                feature_snapshot={"title": "저장본"},
                added_by_user_id=user_id,
                currency="KRW",
            )
        )
        await db.commit()
        await db.refresh(trip)

        client = _BatchOutcomeFeatureClient(
            response={
                "weather:found": FoundFeatureBatchItem(
                    feature_id="weather:found",
                    row_revision=1,
                    trip_card=_feature_card("weather:found", "저장본"),
                )
            }
        )
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=client)

    assert view["days"][0]["effective_date"] is None
    assert view["days"][0]["weather_by_feature_id"] == {}
    feature_cache.clear()


@pytest.mark.parametrize(
    (
        "response",
        "error",
        "expected_state",
        "expected_broken_count",
    ),
    [
        (
            {"place:missing": MissingFeatureBatchItem(feature_id="place:missing")},
            None,
            "missing",
            2,
        ),
        (
            {
                "place:missing": RetiredFeatureBatchItem(
                    feature_id="place:missing",
                    row_revision=3,
                )
            },
            None,
            "retired",
            2,
        ),
        (
            {
                "place:missing": SuppressedFeatureBatchItem(
                    feature_id="place:missing",
                    row_revision=4,
                )
            },
            None,
            "suppressed",
            0,
        ),
        (
            None,
            KorTravelMapUnavailable("kor-travel-map unavailable"),
            "unverified",
            0,
        ),
    ],
    ids=["authoritative-missing", "retired", "suppressed", "transport-failure"],
)
async def test_build_trip_view_exposes_missing_and_transport_unverified(
    session_factory,  # type: ignore[no-untyped-def]
    response: dict[str, FeatureBatchItem] | None,
    error: Exception | None,
    expected_state: str,
    expected_broken_count: int,
) -> None:
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.trip_view_builder import build_trip_view

    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"batch_outcome_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="배치 상태 여행")
        db.add_all(
            [
                trip,
                TripDay(
                    trip_id=trip_id,
                    day_index=1,
                    date=date(2026, 8, 1),
                    title="1일차",
                ),
            ]
        )
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=1,
                    sort_order=sort_order,
                    feature_id="place:missing",
                    feature_snapshot={"title": "저장된 장소"},
                    added_by_user_id=user_id,
                    currency="KRW",
                )
                for sort_order in ("a0", "a1")
            ]
        )
        await db.commit()
        await db.refresh(trip)

        client = _BatchOutcomeFeatureClient(response=response, error=error)
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=client)

    built_pois = view["days"][0]["pois"]
    assert [poi["title"] for poi in built_pois] == ["저장된 장소", "저장된 장소"]
    assert {poi["feature_resolution_state"] for poi in built_pois} == {expected_state}
    # weather_client 미주입이면 feature 해석 상태와 무관하게 균일하게 unavailable이다(T-365).
    assert view["days"][0]["weather_by_feature_id"]["place:missing"]["state"] == "unavailable"
    # count의 제품 의미는 unique feature가 아니라 영향을 받는 여행 POI 수다.
    assert view["broken_feature_count"] == expected_broken_count


async def test_build_trip_view_skips_null_feature_ids(session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.trip_view_builder import build_trip_view

    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"null_feature_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="자유 장소 여행")
        db.add_all([trip, TripDay(trip_id=trip_id, day_index=1, title="1일차")])
        await db.flush()
        db.add(
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order="a0",
                feature_id=None,
                feature_snapshot={"name": "지도 밖 메모 장소"},
                added_by_user_id=user_id,
                currency="KRW",
            )
        )
        await db.commit()
        await db.refresh(trip)

        kor_travel_map_client = _StringFeatureClient()
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=kor_travel_map_client)

    assert kor_travel_map_client.requested_ids == []
    assert view["broken_feature_count"] == 0
    built_poi = view["days"][0]["pois"][0]
    assert built_poi["feature_id"] is None
    assert built_poi["feature_resolution_state"] == "not_linked"
    assert built_poi["title"] == "지도 밖 메모 장소"


async def test_build_trip_view_includes_public_holidays(session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.models.kasi import KasiSpecialDay
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.trip_view_builder import build_trip_view

    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"holiday_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="공휴일 여행")
        db.add_all(
            [
                trip,
                TripDay(trip_id=trip_id, day_index=1, date=date(2026, 8, 15), title="광복절"),
                TripDay(trip_id=trip_id, day_index=2, date=date(2026, 8, 16), title="둘째 날"),
                KasiSpecialDay(
                    dataset="holidays",
                    sol_date=date(2026, 8, 15),
                    name="광복절",
                    sequence="1",
                    is_holiday=True,
                ),
                KasiSpecialDay(
                    dataset="anniversaries",
                    sol_date=date(2026, 8, 15),
                    name="광복절 기념일",
                    sequence="2",
                    is_holiday=False,
                ),
            ]
        )
        await db.commit()
        await db.refresh(trip)

        view = await build_trip_view(db, trip=trip, kor_travel_map_client=None)

    assert view["days"][0]["holidays"] == [
        {"date": date(2026, 8, 15), "name": "광복절", "dataset": "holidays"}
    ]
    assert view["days"][1]["holidays"] == []


async def test_build_trip_view_day_presentation(session_factory) -> None:  # type: ignore[no-untyped-def]
    """ADR-055: effective_date 파생 + out_of_range + 일자색/display 색."""
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.trip_view_builder import build_trip_view

    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"pres_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        # 2일 여행. day 3은 기간 밖(파생 effective_date로 검증). date는 모두 override 없음(NULL).
        trip = Trip(
            trip_id=trip_id,
            owner_user_id=user_id,
            title="표시 모델",
            start_date=date(2026, 6, 10),
            end_date=date(2026, 6, 11),
        )
        db.add_all(
            [
                trip,
                TripDay(trip_id=trip_id, day_index=1, marker_color="P-10"),  # 색 override
                TripDay(trip_id=trip_id, day_index=2),  # override 없음 → 기본 P-02
                TripDay(trip_id=trip_id, day_index=3),  # 기간 밖
            ]
        )
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a0",
                    feature_id=None,
                    feature_snapshot={"name": "커스텀 색"},
                    custom_marker_color="P-05",
                    added_by_user_id=user_id,
                    currency="KRW",
                ),
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a1",
                    feature_id=None,
                    feature_snapshot={"name": "일자색 상속"},
                    added_by_user_id=user_id,
                    currency="KRW",
                ),
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=2,
                    sort_order="a0",
                    feature_id=None,
                    feature_snapshot={"name": "기본 일자색"},
                    added_by_user_id=user_id,
                    currency="KRW",
                ),
            ]
        )
        await db.commit()
        await db.refresh(trip)

        view = await build_trip_view(db, trip=trip, kor_travel_map_client=None)

    days = {d["day_index"]: d for d in view["days"]}
    assert days[1]["date"] is None
    assert days[1]["effective_date"] == date(2026, 6, 10)
    assert days[1]["out_of_range"] is False
    assert days[1]["marker_color"] == "P-10"
    assert days[2]["effective_date"] == date(2026, 6, 11)
    assert days[2]["marker_color"] is None
    assert days[3]["effective_date"] == date(2026, 6, 12)
    assert days[3]["out_of_range"] is True

    # POI display_marker_color: custom(POI) > 일자 override > 일자 기본색.
    assert days[1]["pois"][0]["display_marker_color"] == "P-05"  # POI custom
    assert days[1]["pois"][1]["display_marker_color"] == "P-10"  # day1 override 상속
    assert days[2]["pois"][0]["display_marker_color"] == "P-02"  # day2 기본색


class _CountingFeatureClient:
    def __init__(self) -> None:
        self.call_count = 0
        self.last_requested: list[str] = []

    async def get_features(
        self,
        feature_ids: list[str],
        *,
        known_row_revisions: Mapping[str, int] | None = None,
    ) -> dict[str, FeatureBatchItem]:
        self.call_count += 1
        self.last_requested = list(feature_ids)
        assert known_row_revisions == {}
        return {
            "place:cache1@raw": FoundFeatureBatchItem(
                feature_id="place:cache1@raw",
                row_revision=2,
                trip_card=_feature_card("place:cache1@raw", "캐시된 장소"),
            )
        }


async def test_build_trip_view_uses_feature_cache(session_factory) -> None:  # type: ignore[no-untyped-def]
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    feature_cache.clear()
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"cache_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        db.add_all(
            [
                Trip(trip_id=trip_id, owner_user_id=user_id, title="캐시 여행"),
                TripDay(trip_id=trip_id, day_index=1, title="1일차"),
            ]
        )
        await db.flush()
        db.add(
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order="a0",
                feature_id="place:cache1@raw",
                feature_snapshot={"title": "저장본"},
                added_by_user_id=user_id,
                currency="KRW",
            )
        )
        await db.commit()
        await db.refresh(trip := await db.get(Trip, trip_id))

        client = _CountingFeatureClient()
        first = await build_trip_view(db, trip=trip, kor_travel_map_client=client)
        second = await build_trip_view(db, trip=trip, kor_travel_map_client=client)

    # 1번째는 fetch, 2번째는 캐시 hit → get_features 추가 호출 없음.
    assert client.call_count == 1
    assert first["days"][0]["pois"][0]["title"] == "캐시된 장소"
    assert first["days"][0]["pois"][0]["feature_resolution_state"] == "found"
    assert second["days"][0]["pois"][0]["feature_resolution_state"] == "found"
    assert second["days"][0]["pois"][0]["title"] == "캐시된 장소"


async def test_build_trip_view_revalidates_stale_cache_with_revision(
    session_factory,  # type: ignore[no-untyped-def]
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import CachedFeature, feature_cache
    from app.services.trip_view_builder import build_trip_view

    class _UnchangedFeatureClient:
        def __init__(self) -> None:
            self.known_row_revisions: Mapping[str, int] | None = None

        async def get_features(
            self,
            feature_ids: list[str],
            *,
            known_row_revisions: Mapping[str, int] | None = None,
        ) -> dict[str, FeatureBatchItem]:
            assert feature_ids == ["place:stale"]
            self.known_row_revisions = known_row_revisions
            return {
                "place:stale": UnchangedFeatureBatchItem(
                    feature_id="place:stale",
                    row_revision=9,
                )
            }

    feature_cache.clear()
    monkeypatch.setattr(feature_cache, "_ttl", -1.0)
    feature_cache.put_many(
        {
            "place:stale": CachedFeature(
                trip_card={
                    "feature_id": "place:stale",
                    "name": "revision 캐시 장소",
                    "marker_color": "P-01",
                },
                row_revision=9,
            )
        }
    )
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"stale_cache_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="revision 캐시 여행")
        db.add_all([trip, TripDay(trip_id=trip_id, day_index=1, title="1일차")])
        await db.flush()
        db.add(
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order="a0",
                feature_id="place:stale",
                feature_snapshot={"title": "이전 저장본"},
                added_by_user_id=user_id,
                currency="KRW",
            )
        )
        await db.commit()
        await db.refresh(trip)

        client = _UnchangedFeatureClient()
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=client)

    assert client.known_row_revisions == {"place:stale": 9}
    built_poi = view["days"][0]["pois"][0]
    assert built_poi["title"] == "revision 캐시 장소"
    assert built_poi["feature_resolution_state"] == "found"
    assert view["broken_feature_count"] == 0
    feature_cache.clear()


async def test_build_trip_view_distinguishes_cache_hit_from_uncached_outage(
    session_factory,  # type: ignore[no-untyped-def]
) -> None:
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import CachedFeature, feature_cache
    from app.services.trip_view_builder import build_trip_view

    class _UnavailableClient:
        def __init__(self) -> None:
            self.requested_ids: list[str] = []

        async def get_features(
            self,
            feature_ids: list[str],
            *,
            known_row_revisions: Mapping[str, int] | None = None,
        ) -> dict[str, FeatureBatchItem]:
            self.requested_ids = list(feature_ids)
            assert known_row_revisions == {}
            raise KorTravelMapUnavailable("transport down")

    feature_cache.clear()
    feature_cache.put_many(
        {
            "place:cached": CachedFeature(
                trip_card={
                    "feature_id": "place:cached",
                    "name": "캐시 확인 장소",
                    "marker_color": "P-01",
                },
                row_revision=8,
            )
        }
    )
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"mixed_cache_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="캐시 혼합 여행")
        db.add_all([trip, TripDay(trip_id=trip_id, day_index=1, title="1일차")])
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a0",
                    feature_id="place:cached",
                    feature_snapshot={"title": "캐시 이전 저장본"},
                    added_by_user_id=user_id,
                    currency="KRW",
                ),
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a1",
                    feature_id="place:uncached",
                    feature_snapshot={"title": "미확인 저장본"},
                    added_by_user_id=user_id,
                    currency="KRW",
                ),
            ]
        )
        await db.commit()
        await db.refresh(trip)

        client = _UnavailableClient()
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=client)

    pois_by_id = {poi["feature_id"]: poi for poi in view["days"][0]["pois"]}
    assert client.requested_ids == ["place:uncached"]
    assert pois_by_id["place:cached"]["title"] == "캐시 확인 장소"
    assert pois_by_id["place:cached"]["feature_resolution_state"] == "found"
    assert pois_by_id["place:uncached"]["title"] == "미확인 저장본"
    assert pois_by_id["place:uncached"]["feature_resolution_state"] == "unverified"
    assert view["broken_feature_count"] == 0
    feature_cache.clear()


@pytest.mark.parametrize(
    "upstream_case",
    ["mismatched-id", "nan", "infinity", "overflow", "401", "403", "404", "422"],
)
async def test_real_client_contract_and_http_errors_return_typed_unverified_snapshot(
    session_factory,  # type: ignore[no-untyped-def]
    upstream_case: str,
) -> None:
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.schemas.trip import TripView
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    def handler(request: httpx.Request) -> httpx.Response:
        if upstream_case.isdigit():
            return httpx.Response(
                int(upstream_case),
                json={"code": "BATCH_UPSTREAM_ERROR", "title": "batch upstream error"},
            )
        if upstream_case == "mismatched-id":
            return httpx.Response(
                200,
                json={
                    "data": {
                        "items": [
                            {
                                "state": "found",
                                "feature_id": "place:contract",
                                "row_revision": 1,
                                "trip_card": {
                                    "feature_id": "place:other",
                                    "kind": "place",
                                    "name": "잘못 주입된 장소",
                                    "category": "attraction",
                                    "lon": 126.977,
                                    "lat": 37.579,
                                    "address": {},
                                    "marker_icon": None,
                                    "marker_color": None,
                                },
                            }
                        ],
                    },
                    "meta": {},
                },
            )
        raw_number = {"nan": "NaN", "infinity": "Infinity", "overflow": "1e400"}[upstream_case]
        return httpx.Response(
            200,
            content=(
                '{"data":{"items":[{"state":"found","feature_id":"place:contract",'
                '"row_revision":1,"trip_card":{"feature_id":"place:contract","kind":"place",'
                '"name":"비유한 좌표","category":"attraction","lon":'
                f"{raw_number}"
                ',"lat":37.5,"address":{},"marker_icon":null,"marker_color":null}}]},'
                '"meta":{}}'
            ).encode(),
            headers={"content-type": "application/json"},
        )

    feature_cache.clear()
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)

    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"malformed_batch_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="계약 오류 여행")
        db.add_all([trip, TripDay(trip_id=trip_id, day_index=1, title="1일차")])
        await db.flush()
        db.add(
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order="a0",
                feature_id="place:contract",
                feature_snapshot={"title": "안전한 저장본"},
                added_by_user_id=user_id,
                currency="KRW",
            )
        )
        await db.commit()
        await db.refresh(trip)

        http = httpx.AsyncClient(
            base_url="http://kor_travel_map.test",
            transport=httpx.MockTransport(handler),
        )
        client = KorTravelMapClient(http, max_attempts=1)
        view = await build_trip_view(db, trip=trip, kor_travel_map_client=client)
        await client.aclose()

    typed_view = TripView.model_validate(view)
    built_poi = typed_view.days[0].pois[0]
    assert built_poi.title == "안전한 저장본"
    assert built_poi.feature_resolution_state == "unverified"
    assert typed_view.broken_feature_count == 0
    fresh, stale, misses = feature_cache.get_many(["place:contract"])
    assert fresh == {}
    assert stale == {}
    assert misses == ["place:contract"]


class _RecordingFeatureClient:
    """요청한 번호를 기록하고, 식당은 찾고 나머지는 없다고 답한다."""

    def __init__(self) -> None:
        self.requested: list[str] = []

    async def get_features(
        self,
        feature_ids: list[str],
        *,
        known_row_revisions: Mapping[str, int] | None = None,
    ) -> dict[str, FeatureBatchItem]:
        self.requested += feature_ids
        return {
            key: FoundFeatureBatchItem(
                feature_id=key, row_revision=1, trip_card=_feature_card(key, "식당")
            )
            if key.endswith("0009")
            else MissingFeatureBatchItem(feature_id=key)
            for key in feature_ids
        }


@pytest.mark.parametrize("outage", [None, "연결 거부", "답 없음", "5xx", "틀린 모양"])
async def test_saved_forest_places_open_by_their_old_number(
    session_factory,  # type: ignore[no-untyped-def]
    monkeypatch: pytest.MonkeyPatch,
    outage: str | None,
) -> None:
    """숲·산 장소는 forest에서 읽고, forest가 멈춰도 다른 장소는 그대로다(ADR-088)."""
    from app.clients import kor_travel_forest
    from app.clients.kor_travel_forest import KorTravelForestClient
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import feature_cache
    from app.services.forest_places import ForestPlaces
    from app.services.trip_view_builder import build_trip_view

    camp, ended, merged, restaurant, unknown = (
        f"01a161cc-0000-7000-8000-00000000000{n}" for n in (1, 2, 3, 9, 8)
    )
    shown, other_source = (f"01a161cc-0000-7000-8000-00000000000{n}" for n in (5, 6))
    # 옛 글자 번호로 저장된 장소. Map은 이 번호를 모르고, 함께 저장된 UUID로 forest에서 찾는다.
    old = "f_4183033000_p_0123456789abcdef"

    monkeypatch.setattr(kor_travel_forest, "TIMEOUT_SECONDS", 0.05)
    down = outage

    async def answer(request: httpx.Request) -> httpx.Response:
        if down == "연결 거부":
            raise httpx.ConnectError("refused", request=request)
        if down == "답 없음":
            await asyncio.sleep(30)
        if down == "5xx":
            return httpx.Response(502, text="down")
        if down == "틀린 모양":
            return httpx.Response(200, json={"items": [{"name": 3}]})
        place = {
            "dataset": "krforest_recreation_forests",
            "kind": "place",
            "category": "03060100",
            "latitude": 37.6,
            "longitude": 127.57,
            "attributes": {},
            "revision": 1,
            "changed_at": "2026-12-23T00:00:00Z",
        }
        known = {
            camp: {**place, "place_id": camp, "name": "산음자연휴양림"},
            ended: {
                **place,
                "place_id": ended,
                "name": "옛 휴양림",
                "retired_at": "2026-12-01T00:00:00Z",
            },
            merged: {
                **place,
                "place_id": merged,
                "name": "빠진 기록",
                "retired_at": "2026-12-01T00:00:00Z",
                # 원천에서 빠졌지만 같은 곳의 다른 기록이 남아 있다.
                "attributes": {"duplicate_of": {"place_id": shown, "name": "남은 기록"}},
            },
            shown: {
                **place,
                "place_id": shown,
                "name": "남은 기록",
                "map_place_ids": [other_source],
            },
        }
        ids = request.url.params.get_list("id")
        if down == "남은 기록만" and shown in ids:
            return httpx.Response(502, text="down")
        return httpx.Response(
            200, json={"items": [{"requested_id": key, "place": known.get(key)} for key in ids]}
        )

    http = httpx.AsyncClient(base_url="http://forest.test", transport=httpx.MockTransport(answer))
    forest = ForestPlaces(KorTravelForestClient(http, service_token="fixture"))
    client = _RecordingFeatureClient()
    feature_cache.clear()
    user_id, trip_id = uuid.uuid4(), uuid.uuid4()
    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"forest_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=datetime.now(UTC),
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="숲 여행")
        db.add_all([trip, TripDay(trip_id=trip_id, day_index=1, title="1일차")])
        await db.flush()
        db.add_all(
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order=f"a{index}",
                feature_id=key,
                feature_uuid=uuid.UUID(camp) if key == old else None,
                feature_snapshot={"title": "저장본"},
                added_by_user_id=user_id,
                currency="KRW",
            )
            for index, key in enumerate((camp, ended, merged, restaurant, unknown, old))
        )
        await db.commit()
        await db.refresh(trip)

        async def view() -> dict[str, Any]:
            return await build_trip_view(
                db,
                trip=trip,
                kor_travel_map_client=client,  # type: ignore[arg-type]
                forest=forest,
            )

        first = await view()
        requested = set(client.requested)
        # 앞에서 읽어 둔 것이 없을 때의 일이라 새로 만든다.
        down = "남은 기록만"
        forest = ForestPlaces(KorTravelForestClient(http, service_token="fixture"))
        partial = await view()
        down = None
        # 못 읽은 결과가 캐시에 남지 않아 forest가 돌아오면 바로 보인다.
        second = await view()
    feature_cache.clear()

    pois = {poi["feature_id"]: poi for poi in first["days"][0]["pois"]}
    states = {key: poi["feature_resolution_state"] for key, poi in pois.items()}
    assert states[restaurant] == "found"
    assert pois[restaurant]["title"] == "식당"
    # 남은 기록만 읽지 못한 곳은 종료됐다고 하지 않는다.
    unread = {
        poi["feature_id"]: poi["feature_resolution_state"] for poi in partial["days"][0]["pois"]
    }
    assert (unread[camp], unread[ended], unread[merged]) == ("found", "retired", "unverified")
    recovered = {
        poi["feature_id"]: poi["feature_resolution_state"] for poi in second["days"][0]["pois"]
    }
    assert (recovered[camp], recovered[ended], recovered[restaurant], recovered[unknown]) == (
        "found",
        "retired",
        "found",
        "missing",
    )
    assert recovered[old] == recovered[merged] == "found"
    # 사라진 곳과 모르는 번호만 센다.
    assert second["broken_feature_count"] == 2
    # 저장된 번호는 그대로이고, 같은 곳의 다른 번호를 함께 준다. 읽지 못했으면 비어 있다.
    same = {poi["feature_id"]: poi["same_feature_ids"] for poi in second["days"][0]["pois"]}
    assert same == {
        camp: [],
        ended: [],
        merged: [shown, other_source],
        restaurant: [],
        unknown: [],
        old: [camp],
    }
    if outage is not None:
        assert not any(poi["same_feature_ids"] for poi in first["days"][0]["pois"])
    if outage is None:
        assert (states[old], pois[old]["title"]) == ("found", "산음자연휴양림")
        assert (states[camp], states[ended], states[unknown]) == ("found", "retired", "missing")
        assert pois[camp]["title"] == "산음자연휴양림"
        assert (states[merged], pois[merged]["title"]) == ("found", "남은 기록")
        assert pois[ended]["title"] == "옛 휴양림"
        assert requested == {restaurant, unknown}
    else:
        # Map이 없다고 해도 forest에 물어보지 못했으면 없는 장소라고 하지 않는다.
        assert {states[key] for key in (camp, ended, merged, unknown, old)} == {"unverified"}
        assert pois[camp]["title"] == "저장본"
        assert requested == {camp, ended, merged, restaurant, unknown, old}
