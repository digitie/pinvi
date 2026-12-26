"""Dagster 전용 좁은 내부 경계. 사용자 JWT·관리자 토큰을 사용하지 않는다."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Security
from fastapi.security import APIKeyHeader
from kortravelcommon.service_tokens import ServiceKey, ServiceTokenRejected
from kortravelcommon.web.service_tokens import check_service_token

from app.clients.kor_travel_weather import OptionalKorTravelWeatherClientDep
from app.clients.kor_travel_weather_detail import OptionalKorTravelWeatherDetailClientDep
from app.core.config import settings
from app.schemas.envelope import Envelope
from app.services.telegram_planner import pending_work, plan_due

TOKEN_HEADER = "X-Pinvi-Service-Token"  # noqa: S105 — 헤더 이름
LEGACY_TOKEN_HEADER = "X-Pinvi-Notification-Planner-Key"  # noqa: S105 — 헤더 이름
_TOKEN_SCHEME = APIKeyHeader(name=TOKEN_HEADER, scheme_name="ServiceToken", auto_error=False)
_LEGACY_SCHEME = APIKeyHeader(
    name=LEGACY_TOKEN_HEADER, scheme_name="TelegramPlannerKey", auto_error=False
)


def planner_keys(_request: Request | None = None) -> list[ServiceKey]:
    """지금 키와 다음 키. 쓸 수 없는 값은 받지 않으므로 이 경로만 닫힌다."""
    return [
        ServiceKey(
            "telegram-planner",
            settings.pinvi_telegram_planner_key,
            settings.pinvi_telegram_planner_key_next,
        )
    ]


def _not_found() -> HTTPException:
    return HTTPException(
        404, detail={"code": "RESOURCE_NOT_FOUND", "message": "경로를 찾을 수 없습니다."}
    )


async def require_planner(
    request: Request,
    _token: Annotated[str | None, Security(_TOKEN_SCHEME)],
    _legacy: Annotated[str | None, Security(_LEGACY_SCHEME)],
) -> None:
    """새 이름과 옛 이름 가운데 하나만 와도 받는다. 두 값이 다르면 키가 틀린 것과 같다."""
    sent = {
        name: request.headers.getlist(name)
        for name in (TOKEN_HEADER, LEGACY_TOKEN_HEADER)
        if name in request.headers
    }
    if len(sent) == 2 and sent[TOKEN_HEADER] != sent[LEGACY_TOKEN_HEADER]:
        raise _not_found()
    try:
        check_service_token(request, planner_keys(), header=next(iter(sent), TOKEN_HEADER))
    except ServiceTokenRejected:
        raise _not_found() from None


router = APIRouter(
    tags=["telegram"],
    dependencies=[Depends(require_planner)],
)


@router.post("/internal/telegram/plan", response_model=Envelope[dict[str, int]])
async def plan_notifications(
    detail_client: OptionalKorTravelWeatherDetailClientDep,
    weather_client: OptionalKorTravelWeatherClientDep,
) -> Envelope[dict[str, int]]:
    return Envelope.of(await plan_due(detail_client=detail_client, weather_client=weather_client))


@router.get("/internal/telegram/plan/pending", response_model=Envelope[dict[str, int | bool]])
async def pending_notifications() -> Envelope[dict[str, int | bool]]:
    """Dagster 예약이 이번 분에 planner run을 띄울지 정한다. 읽기 전용·외부 HTTP 없음."""
    return Envelope.of(await pending_work())
