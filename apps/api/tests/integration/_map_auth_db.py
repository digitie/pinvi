"""동일한 일회용 PostgreSQL 18에 PinVi와 두 전용 DB를 만든다."""

from collections.abc import AsyncIterator
from pathlib import Path

import asyncpg
import pytest
from sqlalchemy import URL, make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.map_auth import map_stores

SQL = Path(__file__).resolve().parents[4] / "infra/postgres/map-auth"
DATABASES = ("fuel_ev_auth", "forest_auth")
type Stores = dict[str, async_sessionmaker[AsyncSession]]


@pytest.fixture(scope="module")
async def _map_cluster(_database_url: str) -> URL:
    root = make_url(_database_url)
    assert root.database == "pinvi_test"
    setup = (SQL / "roles.sql").read_text()
    schema = (SQL / "schema.sql").read_text()

    async def connect(db: str) -> asyncpg.Connection:
        return await asyncpg.connect(
            host=root.host or root.query["host"],
            port=root.port or 5432,
            user=root.username,
            password=root.password,
            database=db,
        )

    admin = await connect("postgres")
    try:
        assert admin.get_server_version().major == 18
        for _ in range(2):
            await admin.execute(setup)
        for name in DATABASES:
            if not await admin.fetchval(
                "SELECT EXISTS(SELECT FROM pg_database WHERE datname=$1)", name
            ):
                await admin.execute(f'CREATE DATABASE "{name}" TEMPLATE template0')
            await admin.execute(f"""ALTER ROLE "{name}" PASSWORD 'map-test-only'""")
    finally:
        await admin.close()
    for name in DATABASES:
        target = await connect(name)
        try:
            await target.execute(schema)
            await target.execute(schema)
        finally:
            await target.close()
    return root


@pytest.fixture(name="map_databases")
async def _map_databases(
    _map_cluster: URL, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[Stores]:
    stores = {}
    async with map_stores():
        for name in DATABASES:
            url = _map_cluster.set(database=name)
            login = url.set(username=name, password="map-test-only")
            monkeypatch.setenv(
                f"PINVI_{name.upper()}_DATABASE_URL", login.render_as_string(hide_password=False)
            )
            engine = create_async_engine(url, hide_parameters=True)
            async with engine.begin() as conn:
                await conn.exec_driver_sql(
                    "TRUNCATE map_auth.users, map_auth.grants, map_auth.rate_limit_buckets"
                )
            stores[name] = async_sessionmaker(engine, expire_on_commit=False)
        try:
            yield stores
        finally:
            for factory in stores.values():
                await factory.kw["bind"].dispose()
