"""수집 화면(보기만). 조회는 common `CollectionConsole`이 하고 여기서는 PinVi의 값만 잇는다.

주기 바꾸기와 지금 실행은 넣지 않는다. `applier`를 주지 않으면 common이 바꾸는 동작을 내지 않는다. 일정 설명은
`ops_collections_catalog`, 표는 migration `20261223_0120`이 만든다.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any

from kortravelcommon.collection_load import collection_load_tables
from kortravelcommon.ops.collection_console import CollectionConsole
from kortravelcommon.ops.dagster_bridge import DagsterUnavailable
from kortravelcommon.ops.resource_reader import ResourceReader
from kortravelcommon.ops.resources import read_available_memory
from kortravelcommon.schedule_settings import schedule_settings_table
from sqlalchemy import MetaData

from app.core.config import settings
from app.core.ops_console import SCHEMA
from app.db import session as db_session
from app.services import ops_dagster
from app.services.ops_collections_catalog import CATALOG

HOST = "n150"
# 같은 Dagster를 쓰는 다른 앱의 코드 위치와 화면에 보일 이름.
APP_LABELS = {
    "pinvi.etl.definitions": "PinVi",
    "kortravelmap.dagster.definitions": "Map",
    "ktc.dagster.definitions": "Concierge",
    "kor-travel-forest": "Forest",
}

# alembic이 보는 `app` MetaData와 섞지 않는다.
_metadata = MetaData()
SETTINGS_TABLE = schedule_settings_table(_metadata, schema=SCHEMA)
LOAD_TABLES = collection_load_tables(_metadata, schema=SCHEMA)


async def _graphql(query: str, variables: dict[str, object]) -> dict[str, Any]:
    executor = ops_dagster.state.bridge_executor
    if executor is None:
        raise DagsterUnavailable("NOT_CONFIGURED")
    body: dict[str, Any] = await executor.read_shared(query, variables)
    return body


async def _memory_history() -> Sequence[tuple[datetime, int]]:
    url, client = settings.kt_ops_prometheus_url.strip(), ops_dagster.state.client
    if not url or client is None:
        return []
    return await read_available_memory(client, url, HOST)


def build_console(resources: ResourceReader | None) -> CollectionConsole:
    return CollectionConsole(
        CATALOG,
        location=ops_dagster.location_name(),
        graphql=_graphql,
        engine=lambda: db_session.engine,
        settings_table=SETTINGS_TABLE,
        load_tables=LOAD_TABLES,
        resources=resources,
        host=HOST,
        app_labels=APP_LABELS,
        memory_history=_memory_history,
    )
