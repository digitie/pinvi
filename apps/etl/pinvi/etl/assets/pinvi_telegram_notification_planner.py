"""KST 예약 알림 적재. 실제 발송은 API worker가 수행한다."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx
from dagster import asset
from kortravelcommon.dagster_retry import retry_in_op

from pinvi.etl.ops_calllog import call_log_scope
from pinvi.etl.resources import PinviNotificationPlannerResource

# 배포로 API가 멈추는 2~3분을 넘기고(합계 225초), 다음 tick(5분) 전에는 끝나게 한다.
CONNECT_RETRY_DELAYS_SECONDS = (15.0, 30.0, 60.0, 60.0, 60.0)


def _connect_failed(error: BaseException) -> bool:
    # 연결하지 못했으면 요청이 나가지 않았으므로 다시 보내도 알림이 두 번 적재되지 않는다.
    return isinstance(error, httpx.ConnectError)


@asset(
    group_name="pinvi_telegram",
    config_schema={},
    description="명시적 동의를 받은 예약 알림을 API에서 중복 없이 적재",
)
# `retry_in_op`은 함수가 낸 오류를 본다. coroutine을 돌려주는 함수는 볼 수 없어 여기서 끝까지 돌린다.
@retry_in_op(
    should_retry=_connect_failed,
    max_retries=len(CONNECT_RETRY_DELAYS_SECONDS),
    delay_seconds=CONNECT_RETRY_DELAYS_SECONDS.__getitem__,
    label="알림 API 연결 실패",
)
def pinvi_telegram_notification_planner(  # type: ignore[no-untyped-def]
    context,
    notification_planner: PinviNotificationPlannerResource,
) -> dict[str, int]:
    return asyncio.run(_plan(context, notification_planner))


async def _plan(
    context: Any, notification_planner: PinviNotificationPlannerResource
) -> dict[str, int]:
    if not notification_planner.planner_key:
        # 설정 전에는 사용자에게 아무것도 보내지 않는다.
        context.add_output_metadata({"configured": False, "enqueued": 0})
        return {"enqueued": 0}
    async with call_log_scope(context), notification_planner.create_client() as client:
        response = await client.post(
            "/internal/telegram/plan",
            headers={
                "X-Pinvi-Notification-Planner-Key": notification_planner.planner_key,
            },
        )
        if response.status_code != 200:
            # 본문/credential/사용자 payload를 Dagster 오류에 복사하지 않는다.
            raise RuntimeError(f"알림 planner HTTP {response.status_code}")
        data = response.json().get("data")
        if not isinstance(data, dict) or any(
            type(data.get(key)) is not int or data[key] < 0 for key in ("users", "enqueued")
        ):
            raise RuntimeError("알림 planner 응답 형식 오류")
    result = {"users": int(data["users"]), "enqueued": int(data["enqueued"])}
    # skipped: 이전 실행이 아직 돌고 있어 건너뜀, deferred: 시간 예산으로 다음 tick에 넘긴 사용자.
    # 모두 선택 필드다.
    for key in ("failed", "processed", "deferred", "skipped"):
        if key in data:
            if type(data[key]) is not int or data[key] < 0:
                raise RuntimeError(f"알림 planner {key} 집계 형식 오류")
            result[key] = data[key]
    context.add_output_metadata(result)
    return result
