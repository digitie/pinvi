"""명시적 새로고침은 해석 캐시를 비운다. DB에는 성공한 위치의 재요청 쿨다운만 남긴다."""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Final

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.db.session import release_read_connection
from app.models.weather_location_link import WeatherLocationLink
from app.services.trip_weather_batch import resolve_coordinates

REFRESH_COOLDOWN: Final = timedelta(seconds=60)
MAX_REFRESH_FEATURES: Final = 30


@dataclass(slots=True)
class WeatherRefreshResult:
    refreshed: list[str] = field(default_factory=list)
    cooldown: list[str] = field(default_factory=list)
    no_data: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)
    retry_after_seconds: int | None = None

    def note_cooldown(self, feature_id: str, remaining: timedelta) -> None:
        self.cooldown.append(feature_id)
        seconds = max(1, int(remaining.total_seconds() + 0.999))
        self.retry_after_seconds = max(self.retry_after_seconds or 0, seconds)


def _remaining_cooldown(row: WeatherLocationLink | None, *, now: datetime) -> timedelta | None:
    if row is None:
        return None
    remaining = REFRESH_COOLDOWN - (now - row.resolved_at)
    return remaining if remaining > timedelta(0) else None


async def refresh_weather_locations(
    db: AsyncSession,
    coords: Mapping[str, tuple[float, float]],
    *,
    client: KorTravelWeatherDetailClient,
    now: datetime | None = None,
) -> WeatherRefreshResult:
    if len(coords) > MAX_REFRESH_FEATURES:
        raise ValueError(f"한 번에 {MAX_REFRESH_FEATURES}곳까지 새로고칠 수 있습니다.")
    current = now or datetime.now(UTC)
    result = WeatherRefreshResult()
    if not coords:
        return result
    rows = {
        row.feature_id: row
        for row in await db.scalars(
            select(WeatherLocationLink).where(WeatherLocationLink.feature_id.in_(list(coords)))
        )
    }

    await release_read_connection(db)

    due: list[str] = []
    for feature_id, (lat, lon) in coords.items():
        row = rows.get(feature_id)
        same_place = row is not None and row.lat == lat and row.lon == lon
        remaining = _remaining_cooldown(row, now=current) if same_place else None
        if remaining is not None:
            result.note_cooldown(feature_id, remaining)
        else:
            due.append(feature_id)

    for fid in due:
        lat, lon = coords[fid]
        client.forget_resolve(lat=lat, lon=lon)
    try:
        async with asyncio.timeout(8):
            resolved = await resolve_coordinates(client, (coords[fid] for fid in due))
    except TimeoutError:
        result.failed.extend(due)
        return result
    for fid in sorted(due):
        lat, lon = coords[fid]
        pick = resolved.get((lat, lon))
        if (lat, lon) not in resolved or (pick and pick.degraded):
            result.failed.append(fid)
        elif not pick or not pick.source_location_ids:
            result.no_data.append(fid)
        else:
            values = dict(
                lat=lat,
                lon=lon,
                location_id=pick.source_location_ids[0],
                source_location_ids=list(pick.source_location_ids),
                distance_km=0.0,
                measurement_point={"kind": "weather_refresh"},
                stale=True,
                resolved_at=current,
            )
            stmt = insert(WeatherLocationLink).values(feature_id=fid, **values)
            await db.execute(
                stmt.on_conflict_do_update(
                    index_elements=[WeatherLocationLink.feature_id],
                    set_=values,
                    where=WeatherLocationLink.resolved_at <= current,
                )
            )
            result.refreshed.append(fid)
    return result
