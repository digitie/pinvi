"""weather의 기상특보 수집이 이어지고 있는지 지켜본다.

수집이 끊기면 마지막으로 받은 특보가 계속 유효한 것처럼 남는다. 특보는 5분마다 받으므로, 마지막 성공이 30분을 넘으면 지금 어떤 특보가
있는지 모르는 것이다. 그때는 특보를 유효하다고 보이지 않고 "확인 안 됨"과 마지막으로 확인한 이름을 알린다.

상세 응답의 `alert_scope_unverified`는 끊김이 아니라 구역을 잇지 못했을 때에도 켜지므로 쓰지 않는다.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Iterable
from datetime import UTC, datetime, timedelta
from typing import Any, Final

from app.clients.kor_travel_weather import KorTravelWeatherClient, KorTravelWeatherError
from app.schemas.feature import FeatureWeatherCard
from app.schemas.place_info import AlertCheck

logger = logging.getLogger(__name__)

REFRESH_SECONDS: Final = 300.0
RETRY_SECONDS: Final = 60.0
UNVERIFIED_AFTER: Final = timedelta(minutes=30)
#: 수집 시각만 읽는다. 어느 지역을 물어도 같아서 하나로 정해 둔다.
_ANY_REGION: Final = "11"
#: 원천은 자기 시계보다 뒤의 시각을 거절한다. 두 서버의 시계가 조금 달라도 되게 앞선 시각을 보낸다.
_CLOCK_MARGIN: Final = timedelta(minutes=5)
_ADVISORY: Final = "advisory"


class AlertFreshness:
    def __init__(
        self,
        client: KorTravelWeatherClient,
        *,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._client = client
        self._now = now
        self._last_success_at: datetime | None = None

    async def refresh(self) -> bool:
        try:
            found = await self._client.alert_events(
                bjd_code=_ANY_REGION, since=self._now() - _CLOCK_MARGIN
            )
        except KorTravelWeatherError as exc:
            logger.warning(
                "alert_freshness.read_failed", extra={"failure_type": type(exc).__name__}
            )
            return False
        if found.last_success_at is not None:
            self._last_success_at = found.last_success_at
        return True

    async def run(self) -> None:
        while True:
            try:
                ok = await self.refresh()
            except Exception:
                logger.exception("alert_freshness.crashed")
                ok = False
            await asyncio.sleep(REFRESH_SECONDS if ok else RETRY_SECONDS)

    def broken_since(self) -> datetime | None:
        """끊겼으면 마지막으로 받은 시각. 이어지고 있거나 한 번도 읽지 못했으면 None."""
        last = self._last_success_at
        return last if last is not None and self._now() - last >= UNVERIFIED_AFTER else None


def alert_names(metrics: Iterable[dict[str, Any]]) -> list[str]:
    """특보 이름. 같은 이름은 한 번만."""
    names = (
        str(row.get("value_text") or row.get("metric_name") or "").strip()
        for row in metrics
        if row.get("forecast_style") == _ADVISORY
    )
    return list(dict.fromkeys(filter(None, names)))


def without_alerts(card: dict[str, Any]) -> dict[str, Any]:
    """특보를 뺀 카드."""
    return {
        **card,
        "metrics": [m for m in card["metrics"] if m.get("forecast_style") != _ADVISORY],
        "source_styles": [style for style in card["source_styles"] if style != _ADVISORY],
    }


def check_card(
    card: FeatureWeatherCard, freshness: AlertFreshness | None, *, shows_alerts: bool = True
) -> FeatureWeatherCard:
    """수집이 끊겼으면 특보를 빼고 "확인 안 됨"을 단다. 특보를 보이지 않는 날짜의 카드에는 달지 않는다."""
    since = freshness.broken_since() if freshness else None
    if since is None:
        return card
    values = card.model_dump()
    kept = FeatureWeatherCard.model_validate(without_alerts(values))
    if shows_alerts:
        kept.alert_check = AlertCheck(
            last_success_at=since, last_alerts=alert_names(values["metrics"])
        )
    return kept
