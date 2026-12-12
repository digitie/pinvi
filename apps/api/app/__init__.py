"""Pinvi FastAPI backend (`app` schema 소유).

`feature` / `provider_sync` schema는 `kor-travel-map`이 소유 (ADR-003).
"""

from app.core.prometheus_dir import ensure_multiprocess_dir

# metric 정의보다 먼저 — 진입점을 거치지 않은 실행에서도 multiprocess 디렉터리가 있게 한다.
ensure_multiprocess_dir()

__all__ = ["__version__"]
__version__ = "0.1.0"
