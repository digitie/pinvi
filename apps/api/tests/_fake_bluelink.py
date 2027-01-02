"""가짜 현대자동차 서버. 실제 주소로는 한 번도 나가지 않는다."""

from __future__ import annotations

import base64
from collections import Counter
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import parse_qsl

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from app.clients import bluelink
from app.core.config import settings
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks
from app.services import my_car

EV = "synthetic-ev-0001"
GAS = "synthetic-gas-0002"


@dataclass
class FakeBluelink:
    calls: Counter[str] = field(default_factory=Counter)
    forms: list[dict[str, str]] = field(default_factory=list)
    generation: int = 0
    valid_access: set[str] = field(default_factory=set)
    valid_refresh: set[str] = field(default_factory=set)
    #: 경로 → (상태 코드, 본문). 넣으면 그 답을 준다.
    override: dict[str, tuple[int, dict[str, Any]]] = field(default_factory=dict)
    cars: list[dict[str, str]] = field(
        default_factory=lambda: [
            {"carId": EV, "carNickname": "시험 전기차", "carType": "EV"},
            {"carId": GAS, "carSellname": "시험 기름차", "carType": "GN"},
        ]
    )
    range_km: float = 168.9
    wrong_client: dict[str, str] = field(default_factory=lambda: {"errCode": "4010"})
    #: 다음 몇 번의 토큰 삭제에 503을 준다.
    delete_outages: int = 0

    def _tokens(self) -> httpx.Response:
        self.generation += 1
        access, refresh = f"access-{self.generation}", f"refresh-{self.generation}"
        self.valid_access, self.valid_refresh = {access}, {refresh}
        return httpx.Response(
            200,
            json={
                "access_token": access,
                "refresh_token": refresh,
                "token_type": "Bearer",
                "expires_in": 3600,
            },
        )

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path.removeprefix("/api/v1")
        if path == "/user/oauth2/token":
            form = dict(parse_qsl(request.content.decode()))
            self.forms.append(form)
            self.calls[form["grant_type"]] += 1
            expected = base64.b64encode(b"fake-client:fake-secret").decode()
            if request.headers["Authorization"] != f"Basic {expected}":
                # 우리 앱의 인증이 틀렸다. 사용자의 토큰이 끝난 것과 다르다.
                return httpx.Response(401, json=self.wrong_client)
            if answer := self.override.get(form["grant_type"]):
                return httpx.Response(answer[0], json=answer[1])
            if form["grant_type"] == "delete":
                if self.delete_outages:
                    self.delete_outages -= 1
                    return httpx.Response(503, json={})
                if form["access_token"] not in self.valid_access:
                    return httpx.Response(401, json={"errCode": "4011"})
                self.valid_access.discard(form["access_token"])
                return httpx.Response(200, json={"access_token": form["access_token"]})
            if form["grant_type"] == "refresh_token" and (
                form["refresh_token"] not in self.valid_refresh
            ):
                return httpx.Response(400, json={"errCode": "4011"})
            return self._tokens()
        self.calls[path] += 1
        if request.headers["Authorization"].removeprefix("Bearer ") not in self.valid_access:
            return httpx.Response(401, json={"errCode": "4010", "errMsg": "token"})
        if answer := self.override.get(path):
            return httpx.Response(answer[0], json=answer[1])
        if path == "/car/profile/carlist":
            return httpx.Response(200, json={"cars": self.cars, "msgId": "m"})
        name = path.rsplit("/", 1)[-1]
        at = "20270102081200"
        body: dict[str, Any] = {
            "dte": {"timestamp": at, "value": self.range_km, "unit": 1},
            # 누적 거리의 시각만 UTC로 온다.
            "odometer": {
                "odometers": [{"timestamp": "20270101231200", "value": 24180.4, "unit": 1}]
            },
            "battery": {"soc": 42, "timestamp": at},
            "charging": {"batteryPlugin": 0, "batteryCharge": False, "timestamp": at},
        }.get(name, {"status": False} if EV in path else {"msgId": "m"})
        return httpx.Response(200, json=body)


def install_fake_bluelink(monkeypatch: pytest.MonkeyPatch, *emails: str) -> FakeBluelink:
    fake = FakeBluelink()
    for name, value in {
        "pinvi_bluelink_client_id": "fake-client",
        "pinvi_bluelink_client_secret": SecretStr("fake-secret"),
        "pinvi_bluelink_encryption_key": SecretStr(Fernet.generate_key().decode()),
        "pinvi_bluelink_allowed_emails": ", ".join(emails),
        "pinvi_bluelink_account_base_url": "https://account.bluelink.invalid/api/v1",
        "pinvi_bluelink_data_base_url": "https://data.bluelink.invalid/api/v1",
    }.items():
        monkeypatch.setattr(settings, name, value)
    monkeypatch.setattr(my_car, "REVOKE_RETRY_DELAYS", (0, 0))
    monkeypatch.setattr(
        bluelink,
        "http_client",
        lambda: ApiCallLoggingClient(
            transport=httpx.MockTransport(fake),
            event_hooks=api_call_event_hooks(provider="bluelink"),
        ),
    )
    return fake
