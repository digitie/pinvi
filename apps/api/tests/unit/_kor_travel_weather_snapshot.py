"""Weather 공개·서비스 계약은 동일 커밋의 전체 명세를 검증한다."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

_SNAPSHOT = Path(__file__).resolve().parent.parent / "contract" / "kor-travel-weather-openapi.json"
_UPSTREAM_COMMIT = "b87bec60dccd27bae9c6b5483074c6d3941ae486"
_SNAPSHOT_SHA256 = "726c702a5cbed69b46c8291f9d40e76d2324fe23f5bf033c8847667487906ad1"


def load_snapshot() -> dict[str, Any]:
    raw = _SNAPSHOT.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    assert digest == _SNAPSHOT_SHA256, (
        f"kor-travel-weather-openapi.json이 pinned SHA-256과 다릅니다 "
        f"(upstream {_UPSTREAM_COMMIT} 기준 재vendor 후 이 상수도 함께 갱신할 것): {digest}"
    )
    loaded: dict[str, Any] = json.loads(raw)
    return loaded
