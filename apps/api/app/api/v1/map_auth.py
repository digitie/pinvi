"""Raw, same-origin map login contract, independent of PinVi users and sessions."""

from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.map_credentials import (
    PROOF_PATTERN,
    Client,
    Denied,
    cookie_name,
    credential,
    request_client,
)
from app.core.openapi import MAP_SESSION, declares_security
from app.db.map_auth import map_session
from app.services import map_auth as auth

MapSession = Annotated[AsyncSession, Depends(map_session)]


class _StrictBody(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


type Proof = Annotated[str, Field(pattern=f"^{PROOF_PATTERN}$", min_length=43, max_length=43)]


class MapLogout(_StrictBody):
    pass


class MapStart(_StrictBody):
    code_challenge: Proof
    remember_me: bool


class MapExchange(_StrictBody):
    code: Proof
    code_verifier: Proof


class MapAuthorization(BaseModel):
    authorize_url: str


class MapStatus(BaseModel):
    authenticated: Literal[True]
    remember_me: bool


class AndroidSession(MapStatus):
    token: str


async def _guard(request: Request, client: Client) -> None:
    origins = request.headers.getlist("origin")
    if client == "fuel-android":
        if origins:
            raise Denied
    elif origins or request.method == "POST":
        if origins != [auth.target(client).removesuffix("/#")]:
            raise Denied
    if request.url.query:
        raise Denied


router = APIRouter(
    prefix="/map-auth/{client}",
    tags=["map-auth"],
    dependencies=[Depends(_guard)],
    responses={
        401: {"description": "Denied"},
        422: {"description": "Invalid request"},
        503: {"description": "Unavailable"},
    },
)


@router.post("/start", response_model=MapAuthorization)
async def start(client: Client, body: MapStart, db: MapSession) -> dict[str, str]:
    url = await auth.start(db, client, body.code_challenge, body.remember_me)
    return {"authorize_url": url}


@router.post("/exchange", response_model=AndroidSession | MapStatus)
async def exchange(client: Client, body: MapExchange, db: MapSession) -> JSONResponse:
    token, remember = await auth.exchange(db, client, body.code, body.code_verifier)
    payload = {"authenticated": True, "remember_me": remember}
    if client == "fuel-android":
        return JSONResponse({**payload, "token": token})
    response = JSONResponse(payload)
    response.set_cookie(
        cookie_name(client),
        token,
        secure=True,
        httponly=True,
        samesite="lax",
        path="/",
        max_age=auth.REMEMBER_SECONDS if remember else None,
    )
    return response


@router.get("/session", response_model=MapStatus)
@declares_security(MAP_SESSION)
async def session(request: Request, client: Client, db: MapSession) -> dict[str, bool]:
    remember = await auth.session(db, *credential(request, client))
    return {"authenticated": True, "remember_me": remember}


@router.get("/check", status_code=204)
@declares_security(MAP_SESSION)
async def check(request: Request, client: Client, db: MapSession) -> Response:
    """클라이언트 전용 자격만 허용한다. fuel의 check에 한해 Android Bearer도 허용한다."""
    await auth.session(db, *credential(request, client, check=True))
    return Response(status_code=204)


@router.post("/logout", status_code=204)
@declares_security(MAP_SESSION)
async def logout(request: Request, client: Client, body: MapLogout, db: MapSession) -> Response:
    await auth.logout(db, *credential(request, client))
    response = Response(status_code=204)
    if client != "fuel-android":
        response.delete_cookie(
            cookie_name(client), secure=True, httponly=True, samesite="lax", path="/"
        )
    return response


async def map_callback(
    request: Request, provider: str, state: str | None, code: str | None
) -> RedirectResponse:
    query = request.query_params
    if provider != "google" or not state or len(query.getlist("state")) != 1:
        raise Denied
    client = request_client(request)
    if "error" in query or len(query.getlist("code")) != 1:
        code = None
    async with asynccontextmanager(map_session)(client) as db:
        destination = await auth.callback(db, client, state, code)
    return RedirectResponse(destination, status_code=303)
