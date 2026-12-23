"""수집 화면에 싣는 일정 metadata와 부하 측정의 배선."""

from __future__ import annotations

import ast
import importlib.util
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest
from dagster import build_init_resource_context
from kortravelcommon import collection_sampler
from kortravelcommon.collection_spec import CollectionCatalog
from kortravelcommon.dagster_schedule_settings import REVISION_KEY, load_schedule_settings

from pinvi.etl import collection_loads, resources

_SERVICES = Path(__file__).resolve().parents[2] / "api" / "app" / "services"
_ETL = Path(__file__).resolve().parents[1] / "pinvi" / "etl"


def _load(monkeypatch: pytest.MonkeyPatch, name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(f"app.services.{name}", _SERVICES / f"{name}.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, spec.name, module)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def catalog(monkeypatch: pytest.MonkeyPatch) -> CollectionCatalog:
    """API의 수집 설명. API 패키지는 이 환경에 없으므로 필요한 두 파일만 읽는다."""
    for package in ("app", "app.services"):
        monkeypatch.setitem(sys.modules, package, ModuleType(package))
    _load(monkeypatch, "ops_registry")
    found = _load(monkeypatch, "ops_collections_catalog").CATALOG
    assert isinstance(found, CollectionCatalog)
    return found


def test_schedule_metadata_is_what_common_builds_from_the_api_catalog(
    catalog: CollectionCatalog,
) -> None:
    from pinvi.etl.definitions import defs

    expected: dict[str, dict[str, str]] = {}
    settings = load_schedule_settings(dict, catalog.specs, is_code_server=lambda: False)
    for name, cron in catalog.schedules.items():
        settings.cron(name, cron)
        # 저장한 주기를 쓰지 않으므로 저장 번호는 싣지 않는다.
        expected[name] = {k: v for k, v in settings.metadata(name).items() if k != REVISION_KEY}
    found = {
        schedule.name: {
            key: value.value
            for key, value in schedule.metadata.items()
            if key.startswith("kortravel/")
        }
        for schedule in defs.get_repository_def().schedule_defs
    }
    assert len(found) == 6
    assert found == expected


@pytest.mark.parametrize(
    "resource",
    [
        resources.PinviDatabaseResource(dsn="postgresql+asyncpg://localhost/x"),
        resources.PinviNotificationPlannerResource(),
        resources.KorTravelWeatherResource(base_url="http://weather.invalid"),
    ],
)
def test_resources_mark_the_run_only_inside_a_run(
    monkeypatch: pytest.MonkeyPatch, resource: Any
) -> None:
    marked: list[tuple[str, str]] = []
    monkeypatch.setattr(resources, "mark_current_run", lambda *args: marked.append(args))
    context = build_init_resource_context()
    resource.setup_for_execution(context)
    assert marked == []  # 일정 평가처럼 실행이 아닌 곳

    class Run:
        job_name = "kasi_special_days_job"

    class Context:
        run_id = "11111111-2222-3333-4444-555555555555"
        dagster_run = Run()

    resource.setup_for_execution(Context())
    assert marked == [(Context.run_id, Run.job_name)]


def test_every_job_uses_a_resource_that_marks_the_run() -> None:
    from pinvi.etl.definitions import defs

    marking = {"db", "notification_planner", "kor_travel_weather"}
    jobs = [job for job in defs.get_repository_def().get_all_jobs() if job.name[0] != "_"]
    assert len(jobs) == 6
    for job in jobs:
        needed = {key for node in job.nodes for key in node.definition.required_resource_keys}
        assert needed & marking, job.name


def test_sampler_engine_uses_the_app_database_with_the_sync_driver(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("PINVI_DATABASE_URL", "postgresql+asyncpg://someone:pw@db.invalid:5433/x")
    collection_loads.sampler_engine.cache_clear()
    url = collection_loads.sampler_engine().url
    collection_loads.sampler_engine.cache_clear()
    assert url.drivername == "postgresql+psycopg2"
    assert (url.host, url.port, url.database, url.username) == ("db.invalid", 5433, "x", "someone")


def test_sampler_starts_from_the_code_location_and_only_in_the_code_server(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    module = ast.parse((_ETL / "definitions.py").read_text(encoding="utf-8"))
    calls = [
        node.value.func.id
        for node in module.body
        if isinstance(node, ast.Expr)
        and isinstance(node.value, ast.Call)
        and isinstance(node.value.func, ast.Name)
    ]
    assert calls == ["start_collection_loads"]
    started: list[object] = []
    monkeypatch.setattr(
        collection_sampler.threading, "Thread", lambda **kwargs: started.append(kwargs)
    )
    collection_loads.start()  # 시험 프로세스는 code server가 아니다
    assert started == []
