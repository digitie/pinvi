"""T-367 보존 검사 전용 경계. 좌표·경로·인증·조회 범위는 API가 결정한다."""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from app.api.v1.telegram_planner import require_planner
from app.clients.kor_travel_weather import (
    KorTravelWeatherError,
    KorTravelWeatherUnavailable,
    create_kor_travel_weather_client,
)
from app.core.config import settings
from app.schemas.envelope import Envelope

router = APIRouter(tags=["weather"], dependencies=[Depends(require_planner)])
_probe = asyncio.Lock()


class WeatherRetentionSample(BaseModel):
    location_id: str
    oldest_known_at: datetime | None


async def _sample() -> WeatherRetentionSample:
    # 화면 조회와 회로·시간 예산을 분리한다. 재시도는 Dagster만 담당한다.
    config = settings.model_copy(
        update={
            "pinvi_kor_travel_weather_max_attempts": 1,
            "pinvi_kor_travel_weather_timeout_seconds": 30.0,
        }
    )
    client = create_kor_travel_weather_client(config)
    try:
        resolved = await client.resolve(lat=37.5665, lon=126.978, read_timeout_seconds=60.0)
        location_id = resolved.location.location_id
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", location_id):
            raise KorTravelWeatherError("기준 지점 형식 오류")
        # from을 생략해야 가장 오래된 행부터 열린다. 다른 지점의 행을 섞지 않는다.
        values = await client.forecast(location_id, to=datetime.now(UTC), history=True, limit=50)
        if any(row.location_id != location_id for row in values):
            raise KorTravelWeatherError("기준 지점 불일치")
        oldest = min((row.known_at or row.collected_at for row in values), default=None)
        return WeatherRetentionSample(location_id=location_id, oldest_known_at=oldest)
    finally:
        await client.aclose()


@router.post("/internal/weather/retention-horizon")
async def retention_horizon(request: Request) -> Envelope[WeatherRetentionSample]:
    """서울시청 기준 한 지점의 가장 오래된 수신 시각만 반환한다."""
    if request.query_params or bool(await anext(request.stream(), b"")):
        raise HTTPException(400, "보존 검사는 입력을 받지 않습니다.")
    secret = settings.pinvi_kor_travel_weather_service_token
    key = secret.get_secret_value().strip() if secret else ""
    if (
        not settings.pinvi_kor_travel_weather_base_url.strip()
        or not key
        or not key.isascii()
        or not key.isprintable()
        or key in {settings.pinvi_telegram_planner_key, settings.pinvi_telegram_planner_key_next}
    ):
        raise HTTPException(409, "보존 검사 인증 설정이 없습니다.")
    if _probe.locked():
        raise HTTPException(503, "보존 검사가 진행 중입니다.")
    try:
        async with _probe, asyncio.timeout(100):
            return Envelope.of(await _sample())
    except TimeoutError, KorTravelWeatherUnavailable:
        raise HTTPException(503, "보존 검사 조회가 지연됩니다.") from None
    except KorTravelWeatherError, ValueError:
        raise HTTPException(422, "보존 검사 응답을 확인할 수 없습니다.") from None
