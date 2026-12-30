"""지도 인증 전용 연결. PinVi 엔진이나 기본 접속 정보로 대체하지 않는다."""

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from sqlalchemy import URL, event, make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from app.core.config import settings
from app.core.map_credentials import Client

_engines: dict[str, AsyncEngine] = {}


class StoreUnavailable(Exception):
    """외부에 DSN이나 실제 접속 오류를 내보내지 않는다."""


def _store(client: Client) -> str:
    if client in ("fuel", "ev", "fuel-android"):
        return "fuel_ev_auth"
    if client == "forest":
        return "forest_auth"
    raise StoreUnavailable


def _url(name: str) -> URL:
    # 설정 파일·기본값을 읽지 않는다. 드라이버의 중복 접속 인자도 허용하지 않는다.
    try:
        url = make_url(os.environ[f"PINVI_{name.upper()}_DATABASE_URL"])
        pinvi = make_url(settings.pinvi_database_url)
    except Exception:
        raise StoreUnavailable from None
    socket = url.query.get("host")
    if (
        url.drivername != "postgresql+asyncpg"
        or url.database != name
        or url.username != name
        or not url.password
        or name in (pinvi.database, pinvi.username, pinvi.query.get("database"))
        or set(url.query) - {"host", "ssl"}
        or url.query.get("ssl") not in (None, "require", "verify-ca", "verify-full")
        or (
            socket is not None
            and (url.host or not isinstance(socket, str) or not socket.startswith("/"))
        )
        or (socket is None and (not url.host or "," in url.host))
    ):
        raise StoreUnavailable
    return url


def engine_for(client: Client) -> AsyncEngine:
    name = _store(client)
    url = _url(name)
    if name in _engines:
        # 실행 중 설정 변경은 재기동 전까지 이전 풀로 흘리지 않는다.
        if _engines[name].url != url:
            raise StoreUnavailable
        return _engines[name]

    engine = create_async_engine(
        url,
        hide_parameters=True,
        pool_size=3,
        max_overflow=1,
        pool_pre_ping=True,
        pool_timeout=3,
        connect_args={
            "timeout": 3,
            "command_timeout": 5,
            "server_settings": {
                "search_path": "pg_catalog",
                "lock_timeout": "3s",
                "statement_timeout": "5s",
            },
        },
    )

    # 잘못된 프록시 매핑, 역할 전환, DB 복제를 실제 연결마다 확인한 후 풀에 넣는다.
    async def verify(raw: Any) -> None:
        matched = await raw.fetchval(
            """
            SELECT current_database() = $1 AND current_user = $1 AND session_user = $1
                AND current_setting('log_parameter_max_length') = '0'
                AND current_setting('log_parameter_max_length_on_error') = '0'
                AND EXISTS (SELECT FROM map_auth.store WHERE version = 1 AND name = $1)
                AND NOT EXISTS (SELECT FROM pg_catalog.pg_namespace WHERE nspname = 'app')
                AND EXISTS (SELECT FROM pg_catalog.pg_roles r WHERE rolname = $1
                    AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole
                      OR rolreplication OR rolbypassrls OR rolinherit)
                    AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members WHERE member = r.oid))
            """,
            name,
        )
        if matched is not True:
            raise StoreUnavailable

    @event.listens_for(engine.sync_engine, "connect")
    def check(connection: Any, _: object) -> None:
        try:
            connection.run_async(verify)
        except Exception:
            connection.terminate()
            raise StoreUnavailable from None

    _engines[name] = engine
    return engine


async def map_session(client: Client) -> AsyncIterator[AsyncSession]:
    async with AsyncSession(engine_for(client), expire_on_commit=False) as db:
        yield db


@asynccontextmanager
async def map_stores() -> AsyncIterator[None]:
    try:
        yield
    finally:
        engines = list(_engines.values())
        _engines.clear()
        for engine in engines:
            await engine.dispose()
