"""수집 화면의 부하 측정. code server가 실행마다 쓴 CPU, 메모리, 디스크, DB를 5초마다 잰다.

표는 API migration `20261223_0120`이 만든다. API와 ETL은 같은 DB 역할로 접속하므로 측정이 실행의 DB 연결도 볼 수 있다. 표가 아직
없거나 DB가 멈춰도 측정만 비고 일정과 실행은 그대로 돈다.
"""

from __future__ import annotations

import os
from functools import cache

from kortravelcommon.collection_load import collection_load_tables
from kortravelcommon.collection_sampler import start_collection_sampler
from sqlalchemy import Engine, MetaData, create_engine, make_url

SCHEMA = "ops_console"
LOAD_TABLES = collection_load_tables(MetaData(), schema=SCHEMA)


@cache
def sampler_engine() -> Engine:
    """측정 전용 동기 연결 하나. 앱 DB 주소의 비동기 드라이버만 바꾼다."""
    url = make_url(os.environ["PINVI_DATABASE_URL"])
    return create_engine(
        url.set(drivername="postgresql+psycopg2"),
        pool_size=1,
        max_overflow=0,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={
            "connect_timeout": 5,
            "application_name": "pinvi-collection-sampler",
            "options": "-c statement_timeout=5000 -c lock_timeout=2000",
        },
    )


def start() -> None:
    start_collection_sampler(sampler_engine, LOAD_TABLES)
