"""Dagster 전용 좁은 내부 경계. 사용자 JWT·관리자 토큰을 사용하지 않는다."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from kortravelcommon.service_tokens import ServiceKey, ServiceTokenRejected
from kortravelcommon.web.service_tokens import service_token_dependency

from app.clients.kor_travel_weather import OptionalKorTravelWeatherClientDep
from app.clients.kor_travel_weather_detail import OptionalKorTravelWeatherDetailClientDep
from app.core.config import settings
from app.schemas.envelope import Envelope
from app.services.telegram_planner import pending_work, plan_due


def planner_keys(_request: Request | None = None) -> list[ServiceKey]:
    """지금 키와 다음 키. 쓸 수 없는 값은 받지 않으므로 이 경로만 닫힌다."""
    return [
        ServiceKey(
            "telegram-planner",
            settings.pinvi_telegram_planner_key,
            settings.pinvi_telegram_planner_key_next,
        )
    ]


def _not_found(_rejected: ServiceTokenRejected) -> HTTPException:
    return HTTPException(
        404, detail={"code": "RESOURCE_NOT_FOUND", "message": "경로를 찾을 수 없습니다."}
    )


router = APIRouter(
    tags=["telegram"],
    dependencies=[
        Depends(
            service_token_dependency(
                planner_keys,
                header="X-Pinvi-Notification-Planner-Key",
                on_reject=_not_found,
                scheme_name="TelegramPlannerKey",
            )
        )
    ],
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
