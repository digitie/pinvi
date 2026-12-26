"""실제 라우트의 결정적 내보내기 및 드리프트 검출."""

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_openapi_snapshot(tmp_path: Path) -> None:
    command = [sys.executable, str(ROOT / "scripts/export_openapi.py"), "--check"]
    snapshot = ROOT / "openapi.json"
    schema = json.loads(snapshot.read_text(encoding="utf-8"))
    assert schema["paths"] and not schema.get("servers")
    models = schema["components"]["schemas"]
    # 자동으로 붙는 422 모양은 실제 응답과 다르다(공용 규약 N1).
    assert not {"HTTPValidationError", "ValidationError"} & set(models)
    assert "HTTPValidationError" not in snapshot.read_text(encoding="utf-8")
    subprocess.run(command, cwd=tmp_path, check=True)  # noqa: S603 - 고정 로컬 CLI
    changed = tmp_path / "changed.json"
    changed.write_text("{}", encoding="utf-8")
    result = subprocess.run(  # noqa: S603 - 고정 로컬 CLI
        [*command, "--output", str(changed)], cwd=tmp_path, check=False
    )
    assert result.returncode == 1
    assert changed.read_text(encoding="utf-8") == "{}"
