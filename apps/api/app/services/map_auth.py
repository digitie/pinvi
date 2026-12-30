"""Map-only capability chain. No PinVi identity, profile, user token or refresh flow."""

import base64
import hashlib
import re
import secrets
from datetime import timedelta
from typing import Literal
from urllib.parse import urlencode

from sqlalchemy import ColumnElement, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.map_credentials import Client, Denied
from app.models.map_auth import MapGrant
from app.services import oauth_google as google

_WEB = {"fuel": "fuel", "ev": "ev", "forest": "fr"}
STATE = re.compile(r"map\.(fuel|ev|forest|fuel-android)\.[A-Za-z0-9_-]{43}")
REMEMBER_SECONDS = 30 * 86400
SESSION_SECONDS = 12 * 3600


def target(client: Client) -> str:
    # Read only the server's configured Google callback. No Host/Forwarded/return_to.
    match = re.fullmatch(
        r"https://pinvi-api\.([a-z0-9-]+(?:\.[a-z0-9-]+)+)",
        settings.pinvi_oauth_callback_base_url,
    )
    if not match:
        raise Denied
    if client == "fuel-android":
        return "digitie-fuel://oauth?"
    return f"https://{_WEB[client]}.{match[1]}/#"


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _challenge(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")


def _mint(
    db: AsyncSession,
    client: Client,
    kind: Literal["state", "code", "session"],
    remember: bool,
    seconds: int,
    challenge: str | None = None,
) -> str:
    value = secrets.token_urlsafe(32)
    if kind == "state":
        value = f"map.{client}.{value}"
    db.add(
        MapGrant(
            digest=_digest(value),
            client=client,
            kind=kind,
            challenge=challenge,
            remember=remember,
            expires_at=func.now() + timedelta(seconds=seconds),
        )
    )
    return value


async def start(db: AsyncSession, client: Client, challenge: str, remember: bool) -> str:
    target(client)
    if not google.provider_configured("google"):
        raise Denied
    config = google.get_provider_config("google")
    if config.auth_url != "https://accounts.google.com/o/oauth2/v2/auth":
        raise Denied
    # Bound cleanup per login. Expired rows are never accepted, even before removal.
    expired = (
        select(MapGrant.digest)
        .where(MapGrant.expires_at <= func.now())
        .order_by(MapGrant.expires_at)
        .limit(64)
        .with_for_update(skip_locked=True)
    )
    await db.execute(
        delete(MapGrant)
        .where(MapGrant.digest.in_(expired))
        .execution_options(synchronize_session=False)
    )
    state = _mint(db, client, "state", remember, 600, challenge)
    # Google's proof is independent of the app proof. Never expose the app challenge to Google.
    query = urlencode(
        {
            "client_id": config.client_id,
            "redirect_uri": f"{settings.pinvi_oauth_callback_base_url}/auth/oauth/google/callback",
            "response_type": "code",
            "scope": "openid profile",
            "state": state,
            "code_challenge": _challenge(google.map_code_verifier(state)),
            "code_challenge_method": "S256",
        }
    )
    await db.commit()
    return f"{config.auth_url}?{query}"


def _match(client: Client, kind: str, value: str) -> tuple[ColumnElement[bool], ...]:
    return (
        MapGrant.digest == _digest(value),
        MapGrant.client == client,
        MapGrant.kind == kind,
        MapGrant.expires_at > func.now(),
    )


async def callback(db: AsyncSession, client: Client, state: str, code: str | None) -> str:
    destination = target(client)
    failed = destination + "map_error=denied"
    result = await db.execute(
        delete(MapGrant)
        .where(*_match(client, "state", state))
        .returning(MapGrant.challenge, MapGrant.remember)
    )
    row = result.one_or_none()
    # Durable consumption precedes any provider I/O, including denials/timeouts.
    await db.commit()
    if not row or not code or not google.provider_configured("google"):
        return failed
    if not await google.map_google_authenticated(code=code, state=state):
        return failed
    ticket = _mint(db, client, "code", row.remember, 90, row.challenge)
    await db.commit()
    return destination + "map_code=" + ticket


async def exchange(db: AsyncSession, client: Client, code: str, verifier: str) -> tuple[str, bool]:
    result = await db.execute(
        delete(MapGrant)
        .where(*_match(client, "code", code), MapGrant.challenge == _challenge(verifier))
        .returning(MapGrant.remember)
    )
    remember = result.scalar_one_or_none()
    if remember is None:
        raise Denied
    seconds = REMEMBER_SECONDS if remember else SESSION_SECONDS
    token = _mint(db, client, "session", remember, seconds)
    await db.commit()
    return token, remember


async def session(db: AsyncSession, client: Client, token: str) -> bool:
    remember = await db.scalar(select(MapGrant.remember).where(*_match(client, "session", token)))
    if remember is None:
        raise Denied
    return remember


async def logout(db: AsyncSession, client: Client, token: str) -> None:
    await db.execute(delete(MapGrant).where(*_match(client, "session", token)))
    await db.commit()
