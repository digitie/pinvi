"""연계 타임라인은 저장 행 대신 조회한 요청을 가리킨다."""

from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.services import ops_console_read as reads


@pytest.mark.parametrize("mismatch", [False, True])
async def test_map_request_ref_and_mismatched_response(monkeypatch, mismatch: bool) -> None:
    request_id = str(uuid4())

    async def local(rid: str, *, audit_actor: str | None = None):
        assert rid == request_id
        return [], False

    async def remote(rid: str):
        assert rid == request_id
        item = {"app": "map", "at": "2026-12-14T09:00:00+09:00", "summary": "조회"}
        return {
            "data": {
                "request_id": str(uuid4()) if mismatch else rid,
                "items": [
                    {**item, "kind": "request", "ref": "r_old"},
                    {**item, "kind": "call", "ref": "c_call"},
                ],
            }
        }

    monkeypatch.setattr(reads, "_local_timeline", local)
    timeline = await reads.build_timeline(
        request_id,
        local_only=False,
        include_map=True,
        map_client=SimpleNamespace(ops_timeline=remote),
    )
    if mismatch:
        assert not timeline.items
        assert timeline.sources[-1].status == "unavailable"
    else:
        assert {item.kind: item.ref for item in timeline.items} == {
            "request": request_id,
            "call": "c_call",
        }
