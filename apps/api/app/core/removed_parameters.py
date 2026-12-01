"""없앤 query 파라미터의 tombstone — 선언은 남기고 값이 오면 422 `PARAMETER_REMOVED`로 막는다.

조용히 무시하면 옛 클라이언트의 필터가 소리 없이 풀린다(FastAPI는 선언하지 않은 query를 버린다). 그래서 선언을 남긴 채
거절하고, 적중마다 전용 counter와 WARNING 로그를 남긴다. 선언을 지우는 조건: 최소 1 릴리스가 지나고 이 counter가
**14일 연속 0건**이다 — 판정 근거(조회 방법과 결과)를 그 삭제 PR 본문에 적는다
(`docs/architecture/explore-map-category-chips.md` §3.2).
"""

from __future__ import annotations

from typing import NoReturn

import structlog
from fastapi import HTTPException, status
from prometheus_client import Counter

REMOVED_PARAMETER_HITS = Counter(
    "pinvi_api_removed_parameter_hits_total",
    "Requests rejected because they still sent a removed (tombstoned) query parameter.",
    ("route", "parameter"),
)

log = structlog.get_logger("removed_parameter")


def reject_removed_parameter(*, route: str, parameter: str, message: str) -> NoReturn:
    """적중을 세고 남긴 뒤 422 `PARAMETER_REMOVED`를 낸다. 값 자체는 로그에 남기지 않는다."""
    REMOVED_PARAMETER_HITS.labels(route=route, parameter=parameter).inc()
    log.warning("removed_parameter.hit", route=route, parameter=parameter)
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail={"code": "PARAMETER_REMOVED", "message": message},
    )
