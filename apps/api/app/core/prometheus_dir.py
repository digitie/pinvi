"""Prometheus multiprocess 디렉터리 보장 — metric 정의(첫 mmap 파일 생성)보다 먼저 돈다.

이미지 기본값은 `/dev/shm/pinvi-prometheus`(컨테이너 tmpfs)다. `/dev/shm`은 실행 때 mount되므로 build 때
디렉터리를 만들어 둘 수 없고, 평소에는 진입점(`docker-entrypoint.sh`)이 만든다. 진입점을 거치지 않은 실행
(`docker run --entrypoint`·`docker exec`로 띄운 다른 명령·로컬 실행)에서도 metric 정의가
`FileNotFoundError`로 import를 깨지 않게, `app` 패키지 import 때 디렉터리가 없으면 만든다. 만들 수 없으면
(`/dev/shm`이 없는 환경) 임시 디렉터리 아래 `pinvi-prometheus`로 바꾼다 — 그때는 디스크 위라 느릴 수 있다.
"""

from __future__ import annotations

import os
import tempfile

ENV = "PROMETHEUS_MULTIPROC_DIR"
FALLBACK_NAME = "pinvi-prometheus"


def ensure_multiprocess_dir() -> str | None:
    """설정된 디렉터리를 보장하고 실제로 쓸 경로를 돌려준다. 설정이 없으면 None(단일 process 모드)."""
    configured = os.environ.get(ENV)
    if not configured:
        return None
    try:
        os.makedirs(configured, exist_ok=True)
    except OSError:
        fallback = os.path.join(tempfile.gettempdir(), FALLBACK_NAME)
        os.makedirs(fallback, exist_ok=True)
        os.environ[ENV] = fallback
        return fallback
    return configured
