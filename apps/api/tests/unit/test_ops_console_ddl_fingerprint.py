"""migration 0112가 만드는 `ops_console` DDL 지문 — 이미 적용된 0112의 모양이 바뀌면 여기서 멈춘다.

0112는 처음에 실행 시점의 common 생성기를 불렀고, common 1.7.0 채택 때 그때 출력(py 1.6.0 = dev10)을
`_FROZEN_DDL`로 동결했다. 지문은 동결 전과 같아야 한다(새 DB와 이미 0112를 적용한 DB가 같은 모양에서 출발한다).
모양 변경은 새 revision(0113·0116의 `store_patch_sql`)으로 한다. 이 시험이 실패하면 지문을 고치지 않는다.
"""

from __future__ import annotations

import ast
import hashlib
import importlib.util
from pathlib import Path

# common py 0.1.0.dev10(f874eaf)·1.6.0(04c7ea3) 생성기 출력 + 0112 보존 삭제 함수.
EXPECTED_SHA256 = "7aac15850cecb1dfdc0eb9c1e0f3ab9060926e4a44be3f6dcd6d5b8a9acfd035"


def _migration_0112():  # type: ignore[no-untyped-def]
    path = next(
        (Path(__file__).resolve().parents[2] / "alembic/versions").glob("20261212_0112_*.py")
    )
    spec = importlib.util.spec_from_file_location("m0112_fingerprint", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0112_ddl_fingerprint_is_pinned() -> None:
    module = _migration_0112()
    sql = "\n;\n".join(module.frozen_ddl(("app_role",)) + module._purge_function_sql())
    assert hashlib.sha256(sql.encode()).hexdigest() == EXPECTED_SHA256


def test_0112_does_not_import_installed_generator() -> None:
    # 설치된 common을 올려도 0112 출력은 변하지 않아야 한다(생성기 import 금지).
    path = next(
        (Path(__file__).resolve().parents[2] / "alembic/versions").glob("20261212_0112_*.py")
    )
    tree = ast.parse(path.read_text(encoding="utf-8"))
    modules = {node.module or "" for node in ast.walk(tree) if isinstance(node, ast.ImportFrom)} | {
        alias.name
        for node in ast.walk(tree)
        if isinstance(node, ast.Import)
        for alias in node.names
    }
    assert not any(name.startswith("kortravelcommon") for name in modules)


def test_0112_without_runtime_role_drops_only_its_grants() -> None:
    module = _migration_0112()
    with_role = module.frozen_ddl(("app_role",))
    without = module.frozen_ddl(())
    assert [s for s in with_role if '"app_role"' not in s] == without
    assert all(s.startswith("GRANT ") for s in with_role if '"app_role"' in s)
