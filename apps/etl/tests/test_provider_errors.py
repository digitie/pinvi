"""provider 형식 변경(schema drift)·일일 한도 소진은 Dagster 재시도를 건너뛴다.

판정·변환은 common `kortravelcommon.provider_errors`·`dagster_retry.fail_fast_on_terminal`이 정본이다
(공용화 2단계, 2026-12-17). 이 시험은 PinVi가 쓰는 kasi 계약과 asset 배선을 고정한다.
"""

from __future__ import annotations

import ast
import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import pytest
from dagster import Failure, build_asset_context
from kasi import KasiSchemaDriftError, KasiServerError
from kasi.parser import parse_function_response
from kortravelcommon.dagster_retry import fail_fast_on_terminal
from kortravelcommon.provider_errors import find_schema_drift as find_provider_drift_error

from pinvi.etl.assets.pinvi_kasi_special_days import (
    SPECIAL_DAY_DATASETS,
    pinvi_kasi_special_days,
)
from pinvi.etl.resources import KasiResource, PinviDatabaseResource


def _kasi_drift() -> KasiSchemaDriftError:
    return KasiSchemaDriftError(
        "getRestDeInfo",
        (("date_name", ("dateName",)),),
        service_name="SpcdeInfoService",
    )


class _OtherLibSchemaDriftError(Exception):
    """다른 `python-*-api` 라이브러리의 같은 계약(이름 + retryable=False)."""

    retryable = False


class _ResultCodeDrift(Exception):
    """이름이 달라도 `result_code="SCHEMA_DRIFT"` + retryable=False면 같은 실패다."""

    retryable = False
    result_code = "SCHEMA_DRIFT"


class _RetryableSchemaDriftError(Exception):
    retryable = True


class _UnknownRetryableSchemaDriftError(Exception):
    retryable = None


def test_direct_drift_error_is_found() -> None:
    drift = _kasi_drift()
    assert find_provider_drift_error(drift) is drift


@pytest.mark.parametrize(
    "error_type",
    # `retryable` 속성이 없거나 None인 `…SchemaDriftError`도 형식 변경이다(common — True만 아니면).
    [_OtherLibSchemaDriftError, _ResultCodeDrift, _UnknownRetryableSchemaDriftError],
)
def test_other_provider_drift_contracts_are_found(error_type: type[Exception]) -> None:
    error = error_type("x")
    assert find_provider_drift_error(error) is error


def test_drift_inside_cause_context_and_group_is_found() -> None:
    drift = _kasi_drift()
    try:
        try:
            raise drift
        except KasiSchemaDriftError as inner:
            raise RuntimeError("wrapped") from inner
    except RuntimeError as wrapped:
        assert find_provider_drift_error(wrapped) is drift

    try:
        try:
            raise drift
        except KasiSchemaDriftError:
            raise ValueError("during handling")  # __context__ 경로를 시험한다
    except ValueError as implicit:
        assert find_provider_drift_error(implicit) is drift

    group = ExceptionGroup("tasks", [ValueError("other"), RuntimeError("w")])
    group.exceptions[1].__cause__ = drift
    assert find_provider_drift_error(group) is drift


@pytest.mark.parametrize(
    "error",
    [
        KasiServerError("503", retryable=True),
        KasiServerError("unknown"),  # retryable=None — 판단 불가는 기존 재시도에 맡긴다
        _RetryableSchemaDriftError("x"),
        ValueError("plain"),
        TimeoutError(),
    ],
)
def test_retryable_or_unrelated_errors_are_not_drift(error: Exception) -> None:
    assert find_provider_drift_error(error) is None


def test_cyclic_chain_terminates() -> None:
    a = RuntimeError("a")
    b = RuntimeError("b")
    a.__context__ = b
    b.__context__ = a
    assert find_provider_drift_error(a) is None


def test_context_manager_converts_drift_to_non_retryable_failure() -> None:
    with pytest.raises(Failure) as caught, fail_fast_on_terminal("kasi"):
        raise RuntimeError("wrapped") from _kasi_drift()

    failure = caught.value
    assert failure.allow_retries is False
    assert "schema drift" in (failure.description or "")
    assert isinstance(failure.__cause__, RuntimeError)
    metadata = {key: getattr(value, "value", value) for key, value in failure.metadata.items()}
    assert metadata["provider"] == "kasi"
    assert metadata["error_type"] == "KasiSchemaDriftError"
    assert metadata["endpoint"] == "getRestDeInfo"
    assert metadata["missing_fields"] == "date_name"


def test_context_manager_passes_through_retryable_errors() -> None:
    server = KasiServerError("503", retryable=True)
    with pytest.raises(KasiServerError) as caught, fail_fast_on_terminal("kasi"):
        raise server
    assert caught.value is server


def test_kasi_http_429_rate_limit_still_retries() -> None:
    """kasi는 429에 `failure_kind="rate_limit", retryable=True, status_code=429`를 단다 — common은
    429를 일일 한도가 아니라 초·분 throttle로 보고 그대로 올린다(asset `RetryPolicy`가 재시도)."""
    from kasi import KasiRateLimitError

    limited = KasiRateLimitError(
        "HTTP 429: slow down", status_code=429, failure_kind="rate_limit", retryable=True
    )
    with pytest.raises(KasiRateLimitError) as caught, fail_fast_on_terminal("kasi"):
        raise limited
    assert caught.value is limited


def test_kasi_daily_quota_without_http_status_fails_fast() -> None:
    """kasi는 결과 코드 22(일일 한도)·`LIMIT` 문구에 상태 없이 `failure_kind="rate_limit"`를 단다 —
    common은 이를 일일 한도 소진(QUOTA)으로 보고 재시도 없이 끝낸다(같은 창에서는 같은 답)."""
    from kasi import KasiRateLimitError

    quota = KasiRateLimitError(
        "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR",
        failure_kind="rate_limit",
        retryable=True,
    )
    with pytest.raises(Failure) as caught, fail_fast_on_terminal("kasi"):
        raise quota
    assert caught.value.allow_retries is False
    assert caught.value.__cause__ is quota


def test_context_manager_keeps_existing_failure() -> None:
    original = Failure(description="already decided", allow_retries=True)
    with pytest.raises(Failure) as caught, fail_fast_on_terminal("kasi"):
        raise original
    assert caught.value is original


# ── asset 경로: 실제 python-kasi-api 파서가 낸 drift가 재시도 없는 Failure가 된다 ──

_DRIFTED_BODY: dict[str, Any] = {
    # `dateName`이 모든 행에서 사라졌다 — 검증된 필드라 KasiSchemaDriftError.
    "items": {"item": [{"dateKind": "01", "isHoliday": "Y", "locdate": 20261003, "seq": 1}]},
    "numOfRows": 100,
    "pageNo": 1,
    "totalCount": 1,
}


class _DriftingKasiClient:
    closed = False

    def __getattr__(self, name: str) -> Any:
        if name not in SPECIAL_DAY_DATASETS.values():
            raise AttributeError(name)

        async def fetch(**_kwargs: Any) -> Any:
            return parse_function_response(name, _DRIFTED_BODY)

        return fetch

    async def aclose(self) -> None:
        type(self).closed = True


class _NoopConn:
    async def execute(self, *_args: Any, **_kwargs: Any) -> None:
        raise AssertionError("drift 뒤에는 적재하지 않는다")


class _NoopEngine:
    disposed = False

    @asynccontextmanager
    async def begin(self) -> AsyncIterator[_NoopConn]:
        yield _NoopConn()

    async def dispose(self) -> None:
        type(self).disposed = True


class _FakeDb(PinviDatabaseResource):
    def create_engine(self) -> Any:
        return _NoopEngine()


class _FakeKasi(KasiResource):
    def create_client(self, *, session: Any = None) -> Any:
        return _DriftingKasiClient()


def test_parser_really_raises_drift_for_fixture() -> None:
    with pytest.raises(KasiSchemaDriftError):
        parse_function_response("holidays", _DRIFTED_BODY)


def test_kasi_asset_fails_without_retry_on_schema_drift() -> None:
    _DriftingKasiClient.closed = False
    _NoopEngine.disposed = False
    with pytest.raises(Failure) as caught:
        asyncio.run(
            pinvi_kasi_special_days(
                build_asset_context(),
                db=_FakeDb(dsn="postgresql+asyncpg://unused/unused"),
                kasi=_FakeKasi(service_key="unused"),
            )
        )
    assert caught.value.allow_retries is False
    assert isinstance(caught.value.__cause__, KasiSchemaDriftError)
    # 실패해도 client·engine 정리는 그대로 돈다.
    assert _DriftingKasiClient.closed is True
    assert _NoopEngine.disposed is True


# ── 구조 시험: python-*-api client를 만드는 resource를 쓰는 asset은 helper를 쓴다 ──

# `python-*-api` 라이브러리 client를 만드는 resource. 새 provider resource를 들이면 여기에 더한다.
PROVIDER_CLIENT_RESOURCES = frozenset({"KasiResource"})


def test_provider_client_resource_list_matches_resources_module() -> None:
    source = (Path(__file__).resolve().parents[1] / "pinvi/etl/resources.py").read_text("utf-8")
    # resources.py에서 provider 라이브러리를 import해 client를 만드는 클래스를 찾는다.
    tree = ast.parse(source)
    found: set[str] = set()
    for node in tree.body:
        if not isinstance(node, ast.ClassDef):
            continue
        for inner in ast.walk(node):
            if isinstance(inner, ast.ImportFrom) and inner.module and inner.level == 0:
                top = inner.module.split(".")[0]
                if top not in {"httpx", "dagster", "sqlalchemy", "pinvi", "typing"}:
                    found.add(node.name)
    assert found == PROVIDER_CLIENT_RESOURCES


def test_assets_using_provider_clients_fail_fast_on_drift() -> None:
    assets_dir = Path(__file__).resolve().parents[1] / "pinvi/etl/assets"
    users = []
    for path in sorted(assets_dir.glob("*.py")):
        source = path.read_text("utf-8")
        if any(name in source for name in PROVIDER_CLIENT_RESOURCES):
            users.append(path.name)
            assert "fail_fast_on_terminal(" in source, path.name
    assert users  # 대상이 사라지면 목록을 다시 본다
