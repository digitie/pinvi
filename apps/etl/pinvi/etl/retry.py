"""in-process executor에서 쓰는 점검 asset 재시도(대기를 op 안에서 한다).

outbox 점검 job(`pinvi_outbox_watch_job`)은 step 자식 프로세스 없이 run worker 안에서 두
asset을 차례로 돈다(`kortravelcommon.dagster_runtime.SINGLE_PROCESS_EXECUTOR`). 그 executor는
`RetryPolicy(delay=...)`의 대기를 op 밖 `time.sleep`으로 하므로 대기 동안 종료 요청·
`dagster/max_runtime`·배포 drain을 보지 않는다. 그래서 예전 `RetryPolicy(max_retries=3,
delay=60, backoff=EXPONENTIAL)` 대신 `retry_in_op`으로 op 안에서 기다린 뒤 즉시 재시도한다.

재시도 대상은 예전 RetryPolicy와 같이 모든 오류다(`Failure`만 빼고 — `retry_in_op` 계약).
대기는 60·120·240초다(예전 Dagster EXPONENTIAL은 60·180·420초).
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, TypeVar

from kortravelcommon.dagster_retry import retry_in_op

WATCH_MAX_RETRIES = 3
WATCH_RETRY_BASE_SECONDS = 60

_F = TypeVar("_F", bound=Callable[..., Any])


def _any_error(error: BaseException) -> bool:
    return True


def _delay(attempt: int) -> float:
    # 전역을 호출 때 읽는다(시험이 기준 대기를 0으로 바꾼다).
    return float(WATCH_RETRY_BASE_SECONDS * 2**attempt)


def watch_retry(label: str) -> Callable[[_F], _F]:
    """`@asset` 바로 아래에 둔다. 재시도마다 asset 본문이 처음부터 다시 돈다."""
    return retry_in_op(
        should_retry=_any_error,
        max_retries=WATCH_MAX_RETRIES,
        delay_seconds=_delay,
        label=label,
    )
