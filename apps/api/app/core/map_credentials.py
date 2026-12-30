"""Parse exactly one client-scoped credential. No PinVi identity fallback."""

import re
from typing import Literal, cast

from starlette.requests import HTTPConnection

type Client = Literal["fuel", "ev", "forest", "fuel-android"]
STATE = re.compile(r"map\.(fuel|ev|forest|fuel-android)\.[A-Za-z0-9_-]{43}")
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


def request_client(request: HTTPConnection) -> Client:
    """한도 저장소도 같은 앱으로 분리한다. 잘못된 콜백은 PinVi로 보내지 않는다."""
    if request.url.path.startswith("/map-auth/"):
        client = request.url.path.split("/")[2]
        if client in ("fuel", "ev", "forest", "fuel-android"):
            return cast(Client, client)
    else:
        states = request.query_params.getlist("state")
        if len(states) == 1 and (match := STATE.fullmatch(states[0])):
            return cast(Client, match[1])
    raise Denied
