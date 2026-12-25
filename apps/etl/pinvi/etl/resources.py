"""Dagster resource 정의."""

from __future__ import annotations

import re
from typing import Any, cast

import httpx
from dagster import ConfigurableResource, InitResourceContext
from kortravelcommon.collection_sampler import mark_current_run
from pydantic import PrivateAttr
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from pinvi.etl.ops_calllog import (
    KASI_CALL_TARGET,
    PINVI_API_CALL_TARGET,
    WEATHER_CALL_TARGET,
    call_log_transport,
)


def mark_run(context: InitResourceContext) -> None:
    """수집 화면의 부하 측정에 이 실행을 알린다. 측정할 수 없는 곳에서는 아무 일도 하지 않는다."""
    if context.run_id and context.dagster_run is not None:
        mark_current_run(context.run_id, context.dagster_run.job_name)


class PinviDatabaseResource(ConfigurableResource[Any]):
    """Pinvi `app` schema에 접근하는 async DB resource."""

    dsn: str
    pool_size: int = 1
    _run_id: str | None = PrivateAttr(default=None)

    def setup_for_execution(self, context: InitResourceContext) -> None:
        self._run_id = context.run_id
        mark_run(context)

    def create_engine(self) -> AsyncEngine:
        server_settings = {"statement_timeout": "60000", "lock_timeout": "5000"}
        run_id = self._run_id
        if isinstance(run_id, str) and re.fullmatch(
            r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", run_id
        ):
            server_settings["application_name"] = f"dagster-run:{run_id[:8]}"
        return create_async_engine(
            self.dsn,
            pool_size=self.pool_size,
            max_overflow=0,
            pool_timeout=10,
            pool_pre_ping=True,
            connect_args={
                "timeout": 10,
                "command_timeout": 60,
                "server_settings": server_settings,
            },
        )


class KasiResource(ConfigurableResource[Any]):
    """`python-kasi-api` async client resource.

    라이브러리가 `AsyncKasiClient`/`KasiClient`(sync) 두 벌을 `KasiClient` 하나로
    통합(async-only)하면서 `AsyncKasiClient` export가 사라졌다(2026-09-14,
    "Unify KASI async-only clients" 커밋). 생성자 kwarg(`service_key`/`timeout`/
    `retries`/`max_rps`)는 그대로라 이름만 바꾸면 된다.
    """

    service_key: str
    timeout: float = 10.0
    retries: int = 3
    max_rps: float = 5.0

    def create_call_log_session(self) -> httpx.AsyncClient | None:
        """호출 기록 범위(`ops_calllog.call_log_scope`) 안이면 기록 transport를 단 session, 밖이면 None.

        라이브러리는 받은 session을 닫지 않는다(빌려 쓴다) — 호출자가 client를 닫은 뒤 이것도 닫는다.
        설정은 라이브러리 기본 session(`kasi._http.build_session`)과 같게 둔다(timeout·redirect·Accept).
        """
        transport = call_log_transport(KASI_CALL_TARGET)
        if transport is None:
            return None
        return httpx.AsyncClient(
            timeout=self.timeout,
            follow_redirects=True,
            headers={
                "User-Agent": "pinvi-etl (python-kasi-api)",
                "Accept": "application/json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8",
            },
            transport=transport,
        )

    def create_client(self, *, session: httpx.AsyncClient | None = None) -> Any:
        from kasi import KasiClient

        return KasiClient(
            service_key=self.service_key,
            timeout=self.timeout,
            retries=self.retries,
            max_rps=self.max_rps,
            # httpx.AsyncClient는 라이브러리 SessionLike(async get)를 만족한다(기본 session과 같은 형).
            session=cast(Any, session),
            # 원천 형식 변경(키가 모든 행에서 사라짐)은 `KasiSchemaDriftError`로 실패시킨다
            # (python-kasi-api #9, 기본값과 같지만 결정을 드러내려 명시). 이 client는 특일
            # 적재 asset에서만 쓰고 API 사용자 경로는 `app.kasi_special_days` 저장분만 읽는다.
            # asset은 삭제 없는 upsert라 실패해도 직전 적재분이 남아 서비스는 그대로이고,
            # 조용히 `None`으로 덮어쓰는 것보다 run 실패로 드러나는 편이 맞다.
            schema_drift="raise",
        )


class KorTravelWeatherResource(ConfigurableResource[Any]):
    """`kor-travel-weather` 공개 read 전용 최소 client resource.

    T-367 보존 지평 가드 전용이다. 인증이 없는 공개 read 표면만 호출하므로(§2.1,
    `docs/integrations/kor-travel-weather.md`) 별도 credential이 필요 없다. `apps/api`의
    풍부한 `KorTravelWeatherClient`(app.clients.kor_travel_weather)는 별도 Python
    패키지(apps/etl)에서 import할 수 없어, 여기서는 진단 목적에 필요한 최소한의 httpx
    client만 만든다 — decode는 asset 모듈이 담당한다(pinvi_kasi_special_days와 동일 원칙).
    """

    base_url: str
    # 2026-11 n150 실측: 가장 오래된 행부터 여는 forecast 2.4~6.8초. 10초는 여유가 없었다.
    timeout: float = 30.0

    def setup_for_execution(self, context: InitResourceContext) -> None:
        mark_run(context)

    def create_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self.base_url,
            timeout=self.timeout,
            transport=call_log_transport(WEATHER_CALL_TARGET),
        )


class PinviNotificationPlannerResource(ConfigurableResource[Any]):
    """API의 예약 알림 적재 경계만 호출한다. Bot token·DB 사업 로직은 받지 않는다."""

    base_url: str = "http://app-api:8000"
    planner_key: str = ""

    @property
    def headers(self) -> dict[str, str]:
        """새 이름과 옛 이름을 같은 값으로 보낸다. API만 옛 버전으로 되돌려도 움직인다."""
        return {
            "X-Pinvi-Service-Token": self.planner_key,
            "X-Pinvi-Notification-Planner-Key": self.planner_key,
        }

    def setup_for_execution(self, context: InitResourceContext) -> None:
        mark_run(context)

    def create_client(self) -> httpx.AsyncClient:
        # API의 tick당 예산(기본 240초, 상한 280초)보다 길게 둔다 — planner tick은 5분마다다.
        return httpx.AsyncClient(
            base_url=self.base_url,
            timeout=300,
            transport=call_log_transport(PINVI_API_CALL_TARGET),
        )

    def create_gate_client(self) -> httpx.Client:
        """예약 tick의 할 일 점검용. schedule 평가는 동기이고 gRPC 60초 안에 끝나야 한다."""
        return httpx.Client(base_url=self.base_url, timeout=10)
