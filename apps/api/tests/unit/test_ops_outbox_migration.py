"""migration 0117(시스템 알림 common outbox)의 DDL 지문과 앱 설정 대조.

0117은 실행 시점에 설치된 common 생성기(`outbox_upgrade_sql`)를 부른다. common을 올려 출력이 바뀌면 새 DB와
이미 0117을 적용한 DB의 `ops_console.ops_outbox`가 어긋난다. 이 시험이 실패하면 지문만 고치지 말고 이미 배포된
DB를 맞추는 새 migration을 더한 뒤 지문을 갱신한다.
"""

from __future__ import annotations

import hashlib
import importlib.util
from pathlib import Path
from types import ModuleType

from kortravelcommon.ops.events import LedgerConfig
from kortravelcommon.ops.outbox import outbox_upgrade_sql

from app.core.ops_console import LEDGER
from app.services import telegram_outbox

# common 통합 브랜치 b260b923 생성기 출력 + 0117 보존 함수(CREATE OR REPLACE — 0117 이전 백업 복원 뒤 재실행).
EXPECTED_SHA256 = "8642ba313090beaa29d9436bf1029078d26b54637205510b97c36c336b086df7"


def _migration() -> ModuleType:
    path = next(
        (Path(__file__).resolve().parents[2] / "alembic/versions").glob("20261218_0117_*.py")
    )
    spec = importlib.util.spec_from_file_location("m0117_fingerprint", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0117_ddl_fingerprint_is_pinned() -> None:
    module = _migration()
    cfg = LedgerConfig(
        namespace_key=module.NAMESPACE_KEY, schema=module.SCHEMA, runtime_roles=("app_role",)
    )
    sql = "\n;\n".join(outbox_upgrade_sql(cfg) + module._purge_function_sql())
    assert hashlib.sha256(sql.encode()).hexdigest() == EXPECTED_SHA256


def test_0117_matches_app_outbox_config() -> None:
    module = _migration()
    assert (module.NAMESPACE_KEY, module.SCHEMA) == (LEDGER.namespace_key, LEDGER.schema)
    limits = telegram_outbox.send_limits()
    # 예약 잠금 키는 같은 namespace의 원장·브리지 키와 달라야 한다(common claim이 거부한다).
    assert limits.lock_key not in (LEDGER.ledger_key, LEDGER.bridge_key)
    # 운영 경보는 다른 봇(KT_OPS_TELEGRAM_BOT_TOKEN)이라 예산을 나누지 않는다.
    assert limits.share_alert_budget is False
    assert limits.max_attempts == telegram_outbox.MAX_TELEGRAM_ATTEMPTS


def test_legacy_sweep_and_migration_use_same_routing_rule() -> None:
    module = _migration()
    assert module._ROUTABLE == telegram_outbox._LEGACY_ROUTABLE
