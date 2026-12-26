"""운영 원장 직접 쓰기 회귀 검사."""

import re
from pathlib import Path


def test_runtime_cannot_force_ledger_flush_or_edit_events() -> None:
    # 앱 SQL만 검사한다. DDL 생성과 복구 전용 SQL은 별도 소유 경계다.
    forbidden = re.compile(
        r"\bset\s+constraints\b[^;]*\bimmediate\b"
        r"|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?)\s+"
        r"(?:(?:\w+|\{\w+\})\.)?ops_event(?:_pending|_txmark|_watermark|_seq)?\b"
        r"|\b(?:setval|nextval)\s*\([^)]*ops_event_seq\b",
        re.I,
    )

    def unsafe(sql: str) -> bool:
        return bool(forbidden.search(sql.replace('"', "")))

    for sample in (
        "set constraints ALL immediate",
        'SET CONSTRAINTS "ops"."ops_event_txmark_apply" IMMEDIATE',
        'INSERT INTO "ops"."ops_event_pending" VALUES (1)',
        "UPDATE ops_event SET seq = 3",
        "SELECT setval('ops_console.ops_event_seq', 7)",
    ):
        assert unsafe(sample)
    assert not unsafe("SELECT seq FROM ops_event")
    root = Path(__file__).resolve().parents[2]
    sources = [root / "app", root.parent / "etl/pinvi"]
    assert all(directory.is_dir() for directory in sources)
    assert not [
        str(path)
        for directory in sources
        for path in directory.rglob("*.py")
        if unsafe(path.read_text(encoding="utf-8"))
    ]
