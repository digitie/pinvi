"""PinVi `{ops}` 응답 중 common 계약에 없는 목록 wrapper(나머지는 common `kortravelcommon.ops.models`의 `Ops*`)."""

from __future__ import annotations

from kortravelcommon.ops.models import OpsInboundRequestRecord, OpsRunEvent, OpsRunListItem
from pydantic import BaseModel, ConfigDict


class InboundListData(BaseModel):
    """`GET {ops}/calls/inbound` 응답 `data`(common `OpsLogListData`와 같은 모양). 다음 쪽은 `meta.page.next_cursor`."""

    model_config = ConfigDict(extra="forbid")

    items: list[OpsInboundRequestRecord]


class RunListData(BaseModel):
    """`GET {ops}/dagster/runs` 응답 `data`(common `OpsFailureList`·`OpsScheduleList`와 같은 `items` 모양).
    common에 목록 wrapper가 없어 PinVi가 둔다. 다음 쪽은 `meta.page.next_cursor`."""

    model_config = ConfigDict(extra="forbid")

    items: list[OpsRunListItem]


class RunEventListData(BaseModel):
    """`GET {ops}/dagster/runs/{run_id}/events` 응답 `data`. 다음 쪽은 `meta.page.next_cursor`."""

    model_config = ConfigDict(extra="forbid")

    items: list[OpsRunEvent]
