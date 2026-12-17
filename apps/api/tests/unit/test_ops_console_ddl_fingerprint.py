"""migration 0112가 만드는 `ops_console` DDL 지문 — common 핀을 올려 생성기 출력이 바뀌면 여기서 멈춘다.

0112는 실행 시점에 설치된 common DDL 생성기(`ledger_upgrade_sql`·`store_upgrade_sql`)를 부른다. common을 올려 출력이
바뀌면 새 DB와 이미 0112를 적용한 DB의 `ops_console`이 어긋난다. 이 시험이 실패하면 지문만 고치지 말고, 이미 배포된
DB를 맞추는 새 migration(common `store_patch_sql` 등)을 더한 뒤 지문을 갱신한다.
"""

from __future__ import annotations

import hashlib
import importlib.util
from pathlib import Path

from kortravelcommon.ops.events import LedgerConfig, ledger_upgrade_sql
from kortravelcommon.ops.store import store_upgrade_sql

# common 통합 브랜치 b260b923 생성기 출력 + 0112 보존 삭제 함수. 이전 dev10(f874eaf) 출력
# `7aac1585…`로 만든 DB는 0113(dev10 patch)·0117(b260b923 `store_patch_sql` — 운영자 확정 열·대상 색인·감사
# 보호 함수)이 같은 모양으로 맞춘다. 새 DB도 0113이 옛 보호 함수를 덮으므로 0117이 다시 새 정의로 바꾼다.
EXPECTED_SHA256 = "bd172baf8b62cda1f849bcbb020853e6478ebacf468b8b21adac4725017151c4"


def test_0112_ddl_fingerprint_is_pinned() -> None:
    path = next(
        (Path(__file__).resolve().parents[2] / "alembic/versions").glob("20261212_0112_*.py")
    )
    spec = importlib.util.spec_from_file_location("m0112_fingerprint", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    cfg = LedgerConfig(
        namespace_key=module.NAMESPACE_KEY, schema=module.SCHEMA, runtime_roles=("app_role",)
    )
    sql = "\n;\n".join(
        ledger_upgrade_sql(cfg) + store_upgrade_sql(cfg) + module._purge_function_sql()
    )
    assert hashlib.sha256(sql.encode()).hexdigest() == EXPECTED_SHA256
