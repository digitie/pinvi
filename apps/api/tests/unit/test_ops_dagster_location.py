"""PinVi Dagster code location 이름 — 운영 콘솔 Dagster 조회(`ops_dagster`)가 좁히는 위치의 정본 결박.

옛 `admin_etl` live probe 시험(`test_admin_etl_dagster_probe.py`)에서 위치 결박 부분만 옮겼다(probe는 카탈로그 reader로
합쳤다 — common ops-console-parity §4 PinVi 5).
"""

from __future__ import annotations

import json
import re
import time
import tomllib
from pathlib import Path

import pytest
import yaml
from pydantic import ValidationError

from app.core.config import Settings
from app.services import ops_dagster

_ROOT = Path(__file__).resolve().parents[4]
_ETL_WORKSPACE = _ROOT / "apps" / "etl" / "workspace.yaml"
_ETL_PYPROJECT = _ROOT / "apps" / "etl" / "pyproject.toml"
_ETL_DOCKERFILE = _ROOT / "apps" / "etl" / "Dockerfile"


def _default_location_name() -> str:
    default = Settings.model_fields["pinvi_dagster_location_name"].default
    assert isinstance(default, str)
    return default


def test_the_location_name_is_the_one_the_etl_workspace_serves() -> None:
    """location 이름의 정본은 `apps/etl/workspace.yaml`이다 — 둘이 갈라지면 조회가 빈다."""
    workspace = yaml.safe_load(_ETL_WORKSPACE.read_text(encoding="utf-8"))
    locations = [entry["grpc_server"]["location_name"] for entry in workspace["load_from"]]
    assert locations == [_default_location_name()]


def test_the_location_name_is_the_module_the_code_server_loads() -> None:
    """location 이름은 code-server가 싣는 모듈 이름과 같다(Dagster `-m` 로드의 기본 이름).

    그 모듈의 정본은 `pyproject.toml [tool.dagster].module_name`이고, 이미지 기본 CMD의
    `-m`도 같은 모듈을 싣는다. 셋 중 하나만 바뀌면 조회가 빈 repository를 본다.
    """
    pyproject = tomllib.loads(_ETL_PYPROJECT.read_text(encoding="utf-8"))
    assert pyproject["tool"]["dagster"]["module_name"] == _default_location_name()

    cmd = re.search(r"^CMD (\[.*\])$", _ETL_DOCKERFILE.read_text(encoding="utf-8"), re.MULTILINE)
    assert cmd is not None, "ETL Dockerfile에 exec-form CMD가 없다"
    argv = json.loads(cmd.group(1))
    assert argv[argv.index("-m") + 1] == _default_location_name()


def test_the_location_setting_is_read_from_the_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("PINVI_DAGSTER_LOCATION_NAME", "other.location")
    assert Settings(_env_file=None).pinvi_dagster_location_name == "other.location"


@pytest.mark.parametrize(
    "value", ["", " ", "\t", " pinvi.etl.definitions", "pinvi.etl.definitions "]
)
def test_an_empty_or_padded_location_setting_refuses_to_boot(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    """compose의 `${VAR:-}`는 미설정을 빈 문자열로 주입한다 — 빈 이름으로 조용히 빈 조회를 하지 않는다."""
    monkeypatch.setenv("PINVI_DAGSTER_LOCATION_NAME", value)
    with pytest.raises(ValidationError, match="PINVI_DAGSTER_LOCATION_NAME"):
        Settings(_env_file=None)


def test_the_location_query_follows_the_location_setting(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """상수가 아니라 설정을 읽는다 — 다른 location으로 옮기면 조회가 함께 따라간다."""
    monkeypatch.setattr(ops_dagster.settings, "pinvi_dagster_location_name", "other.location")
    _, variables = ops_dagster.prepare("KtOpsLocation", {})
    assert variables["location"] == "other.location"
    assert variables["repositorySelector"]["repositoryLocationName"] == "other.location"


def test_every_tick_selection_is_bounded_to_a_recent_window() -> None:
    """tick 조회 창은 호출 시각 기준이다(창이 없으면 webserver가 전체 tick 이력을 읽는다)."""
    started = time.time()
    _, variables = ops_dagster.prepare("KtOpsLocation", {})
    for key, window in (
        ("scheduleTicksAfter", ops_dagster.PINVI_DAGSTER_SCHEDULE_TICK_WINDOW_SECONDS),
        ("sensorTicksAfter", ops_dagster.PINVI_DAGSTER_SENSOR_TICK_WINDOW_SECONDS),
    ):
        assert started - window - 1 <= variables[key] <= time.time() - window
