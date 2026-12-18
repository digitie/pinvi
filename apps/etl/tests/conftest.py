"""ETL 시험 공통 — 개발 셸의 운영 env가 호출 기록(ops_calllog)을 켜지 않게 한다."""

from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _call_log_off_by_default(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("PINVI_ETL_CALL_LOG_ENABLED", "PINVI_DATABASE_URL", "PINVI_ENVIRONMENT"):
        monkeypatch.delenv(name, raising=False)
