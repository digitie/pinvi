"""Parse exactly one client-scoped credential. No PinVi identity fallback."""

import re
from typing import Literal

from starlette.requests import HTTPConnection

type Client = Literal["fuel", "ev", "forest", "fuel-android"]
PROOF_PATTERN = r"[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]"


class Denied(Exception):
    """Never include user input or provider details."""


def cookie_name(client: Client) -> str:
    return f"__Host-kt-{client}"


def credential(
    request: HTTPConnection, client: Client, *, check: bool = False
) -> tuple[Client, str]:
    authorization = request.headers.getlist("authorization")
    if client == "fuel-android" or (client == "fuel" and check and authorization):
        if len(authorization) != 1 or request.headers.getlist("cookie"):
            raise Denied
        scheme, _, value = authorization[0].partition(" ")
        if scheme.lower() != "bearer" or not re.fullmatch(PROOF_PATTERN, value):
            raise Denied
        return "fuel-android", value
    if authorization:
        raise Denied
    values = [
        part.partition("=")[2]
        for raw in request.headers.getlist("cookie")
        for part in raw.split(";")
        if part.partition("=")[0].strip() == cookie_name(client)
    ]
    if len(values) != 1 or not re.fullmatch(PROOF_PATTERN, values[0]):
        raise Denied
    return client, values[0]
