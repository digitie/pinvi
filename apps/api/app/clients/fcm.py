"""One authenticated FCM HTTP v1 request per device. Never log request/response bodies."""

import asyncio
import json
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
import jwt

from app.core.config import settings

OAUTH = "https://oauth2.googleapis.com/token"
SCOPE = "https://www.googleapis.com/auth/firebase.messaging"


MAX_MESSAGE_BYTES = 4096


def encode_message(message: dict[str, Any]) -> bytes:
    return json.dumps({"message": message}, ensure_ascii=False, separators=(",", ":")).encode()


@dataclass(frozen=True)
class DeliveryResult:
    status: str
    retry_after: int = 0
    name: str | None = None


def _account() -> dict[str, str]:
    raw = json.loads(Path(settings.pinvi_fcm_credentials_file).read_bytes())
    project = settings.pinvi_fcm_project_id
    if (
        not re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", project)
        or raw.get("type") != "service_account"
        or raw.get("project_id") != project
    ):
        raise ValueError("Invalid FCM project configuration")
    return {k: str(raw[k]) for k in ("client_email", "private_key")}


def _assertion() -> str:
    account = _account()
    now = int(time.time())
    return jwt.encode(
        {
            "iss": account["client_email"],
            "scope": SCOPE,
            "aud": OAUTH,
            "iat": now,
            "exp": now + 3600,
        },
        account["private_key"],
        algorithm="RS256",
    )


def outcome(response: httpx.Response) -> DeliveryResult:
    if response.status_code == 200:
        try:
            name = response.json()["name"]
        except ValueError, KeyError, TypeError:
            return DeliveryResult("unknown")
        return DeliveryResult("accepted", name=str(name)[:256])
    if response.status_code == 404:
        try:
            error = response.json()["error"]
            if any(
                d.get("@type") == "type.googleapis.com/google.firebase.fcm.v1.FcmError"
                and d.get("errorCode") == "UNREGISTERED"
                for d in error["details"]
            ):
                return DeliveryResult("unregistered")
        except ValueError, KeyError, TypeError, AttributeError:
            pass
    if response.status_code in {429, 500, 502, 503, 504}:
        wait = response.headers.get("retry-after", "")
        return DeliveryResult(
            "retry",
            max(
                60 if response.status_code == 429 else 1,
                int(wait) if wait.isascii() and wait.isdigit() and len(wait) < 9 else 0,
            ),
        )
    return DeliveryResult("rejected")


class FCMClient:
    def __init__(self, http: httpx.AsyncClient):
        self.http = http
        self._access = ""
        self._until = 0.0
        self._lock = asyncio.Lock()

    async def _bearer(self) -> str:
        async with self._lock:
            if not self._access or self._until <= time.monotonic():
                assertion = await asyncio.to_thread(_assertion)
                result = await self.http.post(
                    OAUTH,
                    data={
                        "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                        "assertion": assertion,
                    },
                )
                result.raise_for_status()
                body = result.json()
                self._access = str(body["access_token"])
                self._until = time.monotonic() + min(int(body["expires_in"]), 3600) - 120
            return self._access

    async def send(self, message: dict[str, Any]) -> DeliveryResult:
        encoded = encode_message(message)
        if len(encoded) > MAX_MESSAGE_BYTES:
            return DeliveryResult("oversize")
        url = (
            f"https://fcm.googleapis.com/v1/projects/{settings.pinvi_fcm_project_id}/messages:send"
        )
        for attempt in range(2):
            try:
                bearer = await self._bearer()
            except httpx.HTTPError, ValueError, KeyError, OSError, TypeError, jwt.PyJWTError:
                return DeliveryResult("auth", 60)
            try:
                response = await self.http.post(
                    url,
                    content=encoded,
                    headers={
                        "Authorization": "Bearer " + bearer,
                        "Content-Type": "application/json",
                    },
                )
            except httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout:
                return DeliveryResult("retry", 10)
            except httpx.HTTPError:
                # A timeout after the request left the device is not safe to replay.
                return DeliveryResult("unknown")
            if response.status_code != 401 or attempt:
                return outcome(response)
            self._access = ""
        return DeliveryResult("rejected")
