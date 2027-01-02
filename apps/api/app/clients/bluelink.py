"""현대자동차 커넥티드카(블루링크) API의 작은 비동기 클라이언트 — `docs/integrations/my-car.md`.

로그인 주소, 토큰 발급·갱신·삭제, 차 목록과 마지막 상태 값만 다룬다. 토큰과 차 ID는 예외 문구에도 담지 않는다.
차 ID가 든 URL은 `core/redaction.py`의 규칙이 호출 기록에서 가린다.
"""

from __future__ import annotations

import asyncio
import math
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime, tzinfo
from typing import Any, Literal
from urllib.parse import quote, urlencode

import httpx

from app.core.config import settings
from app.core.time import KST
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks

CarKind = Literal["ev", "gas", "hybrid", "phev", "hydrogen", "unknown"]
ChargingState = Literal["unplugged", "plugged", "charging"]

_KINDS: dict[str, CarKind] = {
    "EV": "ev",
    "GN": "gas",
    "HEV": "hybrid",
    "PHEV": "phev",
    "FCEV": "hydrogen",
}
#: 우리 이름 → 경로 이름(`breakOil`은 원문 철자다).
WARNING_PATHS: dict[str, str] = {
    "low_fuel": "lowFuel",
    "tire_pressure": "tirePressure",
    "lamp": "lampWire",
    "smart_key_battery": "smartKeyBattery",
    "washer_fluid": "washerFluid",
    "brake_oil": "breakOil",
    "engine_oil": "engineOil",
}
_KM_PER_UNIT = {0: 0.0003048, 1: 1.0, 2: 0.001, 3: 1.609344}

_LOGIN_CODES = {"4010", "4011", "4012"}
#: 토큰 요청에서 그 사용자의 토큰이 끝났다고 잘라 말하는 코드.
_TOKEN_ENDED_CODES = {"4011", "4012"}
#: 차 목록에서 차가 없다는 뜻인 코드. 다른 코드는 목록을 받지 못한 것이다.
_EMPTY_LIST_CODES = {"4045", "4046"}
_NO_DATA_CODES = {"4041", "4043", "4045", "4046", "5032"}


class BluelinkError(Exception):
    """응답이 없거나 읽을 수 없다. 나중에 다시 부를 수 있다."""

    def __init__(self, message: str, *, code: str = "") -> None:
        super().__init__(message)
        #: 로그에 남겨도 되는 오류 번호. 번호를 받지 못했으면 빈 글자다.
        self.code = code


class BluelinkLoginError(BluelinkError):
    """로그인이 만료됐거나 취소됐다."""


class BluelinkRefusedError(BluelinkError):
    """토큰 요청을 거절했다. 토큰이 끝났는지, 우리 Client Secret이 틀렸는지 알 수 없다."""


class BluelinkConsentError(BluelinkError):
    """정보 제공에 동의하지 않았거나 동의를 거뒀다."""


class BluelinkNoDataError(BluelinkError):
    """현대자동차에 그 값이 없다."""


class BluelinkUnsupportedError(BluelinkError):
    """그 차에는 없는 항목이다(내연기관 차의 배터리 등)."""


class BluelinkNotRegisteredError(BluelinkError):
    """개발자 콘솔에 등록하지 않은 차다. 등록하기 전에는 다시 불러도 같은 답이 온다."""


@dataclass(frozen=True)
class Tokens:
    access: str = field(repr=False)
    refresh: str | None = field(repr=False)
    expires_in: int


@dataclass(frozen=True)
class Car:
    car_id: str = field(repr=False)
    name: str
    kind: CarKind


@dataclass(frozen=True)
class Measured:
    """값과 차가 그 값을 보낸 시각."""

    value: float
    at: datetime | None


def authorize_url(*, state: str, redirect_uri: str) -> str:
    query = urlencode(
        {
            "response_type": "code",
            "client_id": settings.pinvi_bluelink_client_id,
            "redirect_uri": redirect_uri,
            "state": state,
        }
    )
    return f"{settings.pinvi_bluelink_account_base_url.rstrip('/')}/user/oauth2/authorize?{query}"


def http_client() -> httpx.AsyncClient:
    return ApiCallLoggingClient(
        timeout=settings.pinvi_bluelink_timeout_seconds,
        follow_redirects=False,
        event_hooks=api_call_event_hooks(provider="bluelink"),
    )


def _text(value: object) -> str | None:
    return (value.strip() or None) if isinstance(value, str) else None


def _number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) and number >= 0 else None


def _sent_at(value: object, zone: tzinfo = KST) -> datetime | None:
    """`YYYYMMDDHHmmSS`. 읽을 수 없으면 시각을 모르는 것으로 둔다."""
    text = str(value or "")
    if len(text) != 14 or not text.isascii() or not text.isdigit():
        return None
    try:
        return datetime.strptime(text, "%Y%m%d%H%M%S").replace(tzinfo=zone)
    except ValueError:
        return None


def _km(value: object, unit: object) -> float | None:
    number = _number(value)
    factor = _number(unit)
    scale = None if factor is None else _KM_PER_UNIT.get(int(factor))
    return None if number is None or scale is None else number * scale


def _body(response: httpx.Response) -> tuple[dict[str, Any] | None, str]:
    """(본문, 오류 코드)."""
    try:
        body = response.json()
    except ValueError:
        body = None
    if not isinstance(body, dict):
        return None, ""
    return body, str(body.get("errCode") or body.get("retCode") or "")


def _payload(response: httpx.Response) -> dict[str, Any]:
    body, code = _body(response)
    if response.status_code < 400 and body is not None and not code:
        return body
    # 현대자동차가 보낸 글자를 그대로 로그에 옮기지 않는다. 번호 모양일 때만 쓴다.
    number = code if re.fullmatch(r"[0-9]{3,5}", code) else str(response.status_code)
    if code in _LOGIN_CODES or (not code and response.status_code == 401):
        raise BluelinkLoginError(f"bluelink login {number}", code=number)
    if code == "5005":
        raise BluelinkConsentError("bluelink consent 5005", code=number)
    if code in _NO_DATA_CODES:
        raise BluelinkNoDataError(f"bluelink no data {number}", code=number)
    if code == "4006":
        raise BluelinkUnsupportedError("bluelink unsupported 4006", code=number)
    if code == "4051":
        raise BluelinkNotRegisteredError("bluelink not registered 4051", code=number)
    raise BluelinkError(f"bluelink error {number}", code=number)


class BluelinkClient:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def _send(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        try:
            # httpx의 시간 제한은 단계마다 따로 센다. 한 번 부르는 전체 시간을 여기서 묶는다.
            async with asyncio.timeout(settings.pinvi_bluelink_timeout_seconds):
                return await self._http.request(method, url, **kwargs)
        except (httpx.HTTPError, TimeoutError) as exc:
            # 원래 예외에는 차 ID가 든 URL이 있을 수 있어 잇지 않는다.
            raise BluelinkError(f"bluelink transport {type(exc).__name__}") from None

    async def _token(self, grant_type: str, **form: str) -> dict[str, Any]:
        response = await self._send(
            "POST",
            f"{settings.pinvi_bluelink_account_base_url.rstrip('/')}/user/oauth2/token",
            data={"grant_type": grant_type, **form},
            auth=httpx.BasicAuth(
                settings.pinvi_bluelink_client_id,
                settings.pinvi_bluelink_client_secret.get_secret_value(),
            ),
        )
        try:
            return _payload(response)
        except BluelinkError as exc:
            body, code = _body(response)
            if code in _TOKEN_ENDED_CODES or (body or {}).get("error") == "invalid_grant":
                raise BluelinkLoginError("bluelink token ended", code=exc.code) from None
            if isinstance(exc, BluelinkLoginError) or response.status_code in {400, 401, 403}:
                raise BluelinkRefusedError("bluelink token refused", code=exc.code) from None
            raise

    async def _issue(self, grant_type: str, **form: str) -> Tokens:
        body = await self._token(grant_type, **form)
        access = _text(body.get("access_token"))
        if access is None:
            raise BluelinkError("bluelink token missing")
        seconds = _number(body.get("expires_in"))
        return Tokens(access, _text(body.get("refresh_token")), int(seconds or 3600))

    async def exchange(self, *, code: str, redirect_uri: str) -> Tokens:
        return await self._issue("authorization_code", code=code, redirect_uri=redirect_uri)

    async def refresh(self, *, refresh_token: str, redirect_uri: str) -> Tokens:
        return await self._issue(
            "refresh_token", refresh_token=refresh_token, redirect_uri=redirect_uri
        )

    async def delete_token(self, *, access_token: str, redirect_uri: str) -> None:
        await self._token("delete", access_token=access_token, redirect_uri=redirect_uri)

    async def _get(self, access: str, path: str) -> dict[str, Any]:
        return _payload(
            await self._send(
                "GET",
                f"{settings.pinvi_bluelink_data_base_url.rstrip('/')}{path}",
                headers={"Authorization": f"Bearer {access}"},
            )
        )

    async def _status(self, access: str, car_id: str, name: str) -> dict[str, Any]:
        return await self._get(access, f"/car/status/{quote(car_id, safe='')}/{name}")

    async def cars(self, access: str) -> list[Car]:
        try:
            body = await self._get(access, "/car/profile/carlist")
        except BluelinkNoDataError as exc:
            if exc.code in _EMPTY_LIST_CODES:
                return []
            raise
        rows = body.get("cars")
        if not isinstance(rows, list):
            raise BluelinkError("bluelink car list missing")
        cars: dict[str, Car] = {}
        for row in rows:
            car_id = _text(row.get("carId")) if isinstance(row, dict) else None
            if car_id is None:
                continue
            name = next(
                (
                    n
                    for key in ("carNickname", "carSellname", "carName")
                    if (n := _text(row.get(key)))
                ),
                "이름 없는 차",
            )
            cars[car_id] = Car(
                car_id, name[:80], _KINDS.get(str(row.get("carType") or "").upper(), "unknown")
            )
        return list(cars.values())

    async def range_km(self, access: str, car_id: str, kind: CarKind) -> Measured | None:
        body = await self._status(access, car_id, "dte")
        km = None
        if kind == "phev":
            # 배터리와 기름을 더한 거리가 따로 온다.
            km = _km(body.get("phevTotalValue"), body.get("phevTotalUnit"))
        if km is None:
            km = _km(body.get("value"), body.get("unit"))
        if kind == "unknown" and km == 0:
            return None  # 어느 칸에 거리를 보내는 차인지 몰라 0km인지 빈 칸인지 가릴 수 없다.
        return None if km is None else Measured(km, _sent_at(body.get("timestamp")))

    async def odometer_km(self, access: str, car_id: str) -> Measured | None:
        rows = (await self._status(access, car_id, "odometer")).get("odometers")
        found = [
            # 이 값의 시각만 UTC다. 같은 전송의 `dte`보다 꼭 9시간 이르다.
            Measured(km, _sent_at(row.get("timestamp"), UTC))
            for row in (rows if isinstance(rows, list) else [])
            if isinstance(row, dict) and (km := _km(row.get("value"), row.get("unit"))) is not None
        ]
        return max(found, key=lambda row: (row.at is not None, row.at), default=None)

    async def battery_percent(self, access: str, car_id: str) -> Measured | None:
        body = await self._status(access, car_id, "ev/battery")
        percent = _number(body.get("soc"))
        if percent is None or percent > 100:
            return None
        return Measured(percent, _sent_at(body.get("timestamp")))

    async def charging(
        self, access: str, car_id: str
    ) -> tuple[ChargingState, datetime | None] | None:
        body = await self._status(access, car_id, "ev/charging")
        plug = _number(body.get("batteryPlugin"))
        state: ChargingState | None = None
        if body.get("batteryCharge") is True:
            state = "charging"
        elif plug == 0:
            state = "unplugged"
        elif plug is not None:
            state = "plugged"
        return None if state is None else (state, _sent_at(body.get("timestamp")))

    async def warning(self, access: str, car_id: str, name: str) -> bool | None:
        """켜짐·꺼짐. 상태가 오지 않으면 None이다 — 꺼진 것으로 보지 않는다."""
        body = await self._get(
            access, f"/car/status/warning/{quote(car_id, safe='')}/{WARNING_PATHS[name]}"
        )
        status = body.get("status")
        return status if isinstance(status, bool) else None
