"""PinVi Dagster 명명 operation 레지스트리(common ops console §4.10) — 운영 콘솔이 Dagster에 보내는 GraphQL 전부.

- 브라우저는 GraphQL을 보내지 않는다. `{ops}` REST·브리지·동작 처리기가 이 레지스트리의 operation 이름만 보낸다.
  문서는 서버 코드 상수이며 런타임에 조립하지 않는다(`OPS_DAGSTER_DOCUMENTS` — dict 리터럴이라 ETL 환경의
  `apps/etl/tests/test_ops_dagster_operations_schema.py`가 소스에서 읽어 잠긴 dagster 스키마로 검증한다).
- **scope 주입**: operation마다 주입기가 PinVi `(code_location, repository)`를 변수에 **덮어쓴다**(호출자가 준 selector·
  tag는 무시된다). 응답의 run은 `repositoryOrigin`이 PinVi 위치가 아니면 호출자가 버린다(`run_in_scope`).
  PinVi가 자체 instance를 쓰든 공유 webserver에 실리든 같은 결과다.
- **예외 하나 — 수집 화면**(`PinviDagsterGraphQL.read_shared`): common `CollectionConsole`이 만든 읽기 질의를 그대로 보낸다. 다른 앱과
  겹치는 시각을 보이려고 공유 Dagster의 모든 코드 위치를 읽으므로 PinVi 위치로 좁히지 않는다. `query`로 시작하는 문서만 받고
  mutation은 거절한다. 브라우저가 문서나 변수를 정할 수 없는 것은 같다.
- common 브리지의 세 operation(`KtOpsRunsUpdatedSince`·`KtOpsBridgeRunScope`·`KtOpsRunEvents`)도 같은 레지스트리로 보낸다.
- 전송: common `bounded_request`(응답 4 MiB·전체 10초·redirect 금지), 연결은 lifespan 수명의 `httpx.AsyncClient` 하나.
  REST·동작 경로의 호출은 운영 호출 로그(`ops_call_log`)에 남기고, 2~5초 주기 브리지 polling은 남기지 않는다(부피).
- native Dagster webserver에는 `launchIdempotentRun`(common `dagster_webserver` 확장)이 없다. 재실행은 native
  `launchRunReexecution`이고 멱등은 동작 처리기가 원본 run 단위 advisory 잠금 + 대체 run tag 조회로 지킨다.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

import httpx
from kortravelcommon.dagster_run_scope import matches_run
from kortravelcommon.http import bounded_request
from kortravelcommon.ops.calllog import CallSink
from kortravelcommon.ops.dagster_bridge import OPERATIONS as BRIDGE_OPERATIONS
from kortravelcommon.ops.dagster_bridge import DagsterUnavailable

from app.core.config import settings

# `last_tick` 조회 창. Dagster의 `ticks(limit: N)`은 `afterTimestamp`가 없으면 그 instigator의
# **전체** tick 이력을 읽고 정렬한 뒤 N건만 남긴다(`job_ticks`의 `selector_id IS NULL` OR 조건이
# 인덱스 순서 탐색을 막는다). 공유 `dagster_shared`에서 `job_ticks`는 하루 ~58k건씩 쌓여
# instigator 하나가 heap 블록 18k개를 읽었고, webserver의 statement timeout 15초와 PinVi의
# probe timeout(2초)을 모두 넘겨 `/admin/etl/summary`가 항상 degraded였다(2026-10-13 C6c 실패).
# 창을 두면 **읽는 행 수**가 테이블 크기와 무관하게 창 안의 tick 수에 비례한다(n150 EXPLAIN:
# 1시간 창 heap 블록 190개/1.3 ms, 2일 창 8,199개/146 ms). 벽시계 시간은 그래도 cold cache와 호스트
# iowait에 따른다 — n150 2026-10-13 실측: 04:11Z(iowait 21-28 %) 새 문서 첫 호출 1.92초 → 0.12초,
# 07:47Z(load 11.5-14.7, iowait 61-65 %) tick 절반 첫 호출 7.96초 → 0.21초, 07:50Z `runsOrError`
# 절반(시간 경계 없음) 16.3초 → HTTP 500. (옛 `admin_etl` probe 실측 — 2026-12-18 카탈로그 reader로 합쳤다.)
#   schedule: 가장 긴 cron 주기(일 1회)의 2배 — 하루 한 번 도는 schedule도 tick 하나는 창 안에 든다.
#   sensor: 최소 간격 30/60초의 60배 — daemon이 잠시 멈춰도 창이 비지 않는다.
# 창은 ETL 정의에 묶인다(`apps/etl/tests/test_ops_dagster_tick_window.py`). 창 밖의 tick은
# `last_tick=null`이다 — 창보다 오래 멈춘 schedule/sensor는 "최근 tick 없음"으로 보인다.
# 대안으로 검토한 `dayRange`(서버가 now - N일을 계산, 변수·시계 불필요)는 하루 단위라 30초 sensor에
# ~2,880 tick을 읽게 돼 버렸다 — 1시간 창이 실질적으로 더 좁아 명시 변수를 택했다.
PINVI_DAGSTER_SCHEDULE_TICK_WINDOW_SECONDS = 172_800  # 2일
PINVI_DAGSTER_SENSOR_TICK_WINDOW_SECONDS = 3_600  # 1시간

# PinVi Dagster 조회는 **PinVi code location 하나로만** 좁힌다. 공유 Dagster plane
# (webserver 하나가 Map·geo·weather 등의 code location을 함께 싣는다)에서
# `repositoriesOrError`·필터 없는 `runsOrError`는 다른 테넌트의 repository와
# run까지 돌려준다. 좁힌 조회는 지금의 PinVi 전용 webserver에서도 같은 결과를
# 내므로 이전 전후 모두에서 맞다.
#
# location 이름은 설정 `pinvi_dagster_location_name`이다. 기본값의 정본은
# `apps/etl/workspace.yaml`의 `location_name`(= `pyproject.toml
# [tool.dagster].module_name`, code-server가 싣는 모듈)이고 테스트
# (`tests/unit/test_ops_dagster_location.py`)로 그 파일들에 묶인다.
# `Definitions`로 만든 code location의 repository 이름은 Dagster가 고정한다.
PINVI_DAGSTER_REPOSITORY_NAME = "__repository__"

CODE_LOCATION_TAG = "dagster/code_location"
SOURCE_RUN_TAG = "kortravel/operator-source-run"
RESPONSE_LIMIT = 4 * 1024 * 1024
TOTAL_TIMEOUT_SECONDS = 10.0
# 수집 화면은 공유 Dagster의 모든 앱 일정과 사흘 치 실행을 읽는다. PinVi만 읽는 조회보다 오래 걸린다.
SHARED_READ_TIMEOUT_SECONDS = 30.0

# 문서는 리터럴 상수다(ETL 시험이 AST로 읽는다 — f-string·연결 금지).
OPS_DAGSTER_DOCUMENTS: dict[str, str] = {
    "KtOpsLocation": """
query KtOpsLocation(
  $location: String!
  $repositorySelector: RepositorySelector!
  $scheduleTicksAfter: Float!
  $sensorTicksAfter: Float!
) {
  version
  workspaceLocationEntryOrError(name: $location) {
    __typename
    ... on WorkspaceLocationEntry {
      name
      loadStatus
      updatedTimestamp
      locationOrLoadError { __typename ... on PythonError { className } }
    }
    ... on PythonError { className }
  }
  repositoryOrError(repositorySelector: $repositorySelector) {
    __typename
    ... on Repository {
      name
      location { name }
      jobs { name isJob description tags { key value } }
      schedules {
        name
        pipelineName
        cronSchedule
        executionTimezone
        defaultStatus
        scheduleState {
          id
          status
          ticks(limit: 1, afterTimestamp: $scheduleTicksAfter) {
            status timestamp runIds error { className }
          }
        }
        futureTicks(limit: 1) { results { timestamp } }
      }
      sensors {
        name
        defaultStatus
        minIntervalSeconds
        targets { pipelineName }
        sensorState {
          id
          status
          ticks(limit: 1, afterTimestamp: $sensorTicksAfter) {
            status timestamp runIds error { className }
          }
        }
      }
      assetNodes { assetKey { path } jobNames description }
    }
    ... on PythonError { className }
    ... on RepositoryNotFoundError { message }
  }
}
""",
    "KtOpsRuns": """
query KtOpsRuns($filter: RunsFilter!, $cursor: String, $limit: Int!) {
  runsOrError(filter: $filter, cursor: $cursor, limit: $limit) {
    __typename
    ... on Runs {
      results {
        runId
        jobName
        status
        creationTime
        startTime
        endTime
        updateTime
        tags { key value }
        repositoryOrigin { repositoryLocationName repositoryName }
      }
    }
    ... on PythonError { className }
    ... on InvalidPipelineRunsFilterError { message }
  }
}
""",
    "KtOpsRunDetail": """
query KtOpsRunDetail($runId: ID!) {
  runOrError(runId: $runId) {
    __typename
    ... on Run {
      runId
      jobName
      status
      canTerminate
      creationTime
      startTime
      endTime
      updateTime
      parentRunId
      rootRunId
      mode
      solidSelection
      stepKeysToExecute
      assetSelectionCount
      assetCheckSelectionCount
      tags { key value }
      repositoryOrigin { repositoryLocationName repositoryName }
      stepStats {
        stepKey
        status
        startTime
        endTime
        attempts { startTime endTime }
      }
    }
    ... on RunNotFoundError { message }
    ... on PythonError { className }
  }
}
""",
    "KtOpsRunLogs": """
fragment KtOpsError on PythonError { className message stack }
query KtOpsRunLogs($runId: ID!, $afterCursor: String, $limit: Int) {
  logsForRun(runId: $runId, afterCursor: $afterCursor, limit: $limit) {
    __typename
    ... on EventConnection {
      cursor
      hasMore
      events {
        __typename
        ... on MessageEvent { runId message timestamp level stepKey eventType }
        ... on ExecutionStepFailureEvent {
          error { ...KtOpsError cause { ...KtOpsError cause { ...KtOpsError cause { ...KtOpsError } } } }
        }
        ... on RunFailureEvent {
          error { ...KtOpsError cause { ...KtOpsError cause { ...KtOpsError cause { ...KtOpsError } } } }
        }
      }
    }
    ... on RunNotFoundError { message }
    ... on PythonError { className }
  }
}
""",
    "KtOpsTerminateRun": """
mutation KtOpsTerminateRun($runId: String!, $policy: TerminateRunPolicy!) {
  terminateRun(runId: $runId, terminatePolicy: $policy) {
    __typename
    ... on TerminateRunSuccess { run { runId status } }
    ... on TerminateRunFailure { message run { runId status } }
    ... on RunNotFoundError { message }
    ... on UnauthorizedError { message }
    ... on PythonError { className }
  }
}
""",
    "KtOpsReexecuteRun": """
mutation KtOpsReexecuteRun($params: ReexecutionParams!) {
  launchRunReexecution(reexecutionParams: $params) {
    __typename
    ... on LaunchRunSuccess { run { runId status } }
    ... on PythonError { className }
    ... on UnauthorizedError { message }
    ... on RunConflict { message }
    ... on InvalidStepError { invalidStepKey }
    ... on PipelineNotFoundError { message }
  }
}
""",
    "KtOpsStartSchedule": """
mutation KtOpsStartSchedule($scheduleSelector: ScheduleSelector!) {
  startSchedule(scheduleSelector: $scheduleSelector) {
    __typename
    ... on ScheduleStateResult { scheduleState { id status } }
    ... on ScheduleNotFoundError { message }
    ... on UnauthorizedError { message }
    ... on PythonError { className }
  }
}
""",
    "KtOpsStopSchedule": """
mutation KtOpsStopSchedule($id: String!) {
  stopRunningSchedule(id: $id) {
    __typename
    ... on ScheduleStateResult { scheduleState { id status } }
    ... on ScheduleNotFoundError { message }
    ... on UnauthorizedError { message }
    ... on PythonError { className }
  }
}
""",
    "KtOpsStartSensor": """
mutation KtOpsStartSensor($sensorSelector: SensorSelector!) {
  startSensor(sensorSelector: $sensorSelector) {
    __typename
    ... on Sensor { name sensorState { id status } }
    ... on SensorNotFoundError { message }
    ... on UnauthorizedError { message }
    ... on PythonError { className }
  }
}
""",
    "KtOpsStopSensor": """
mutation KtOpsStopSensor($id: String!) {
  stopSensor(id: $id) {
    __typename
    ... on StopSensorMutationResult { instigationState { id status } }
    ... on UnauthorizedError { message }
    ... on PythonError { className }
  }
}
""",
}

Injector = Callable[[dict[str, Any]], dict[str, Any]]


def location_name() -> str:
    return settings.pinvi_dagster_location_name


def repository_selector() -> dict[str, str]:
    return {
        "repositoryLocationName": location_name(),
        "repositoryName": PINVI_DAGSTER_REPOSITORY_NAME,
    }


def _scoped_filter(variables: dict[str, Any]) -> dict[str, Any]:
    """RunsFilter의 `dagster/code_location` tag를 PinVi 위치로 고정한다(다른 tag는 둔다)."""
    raw = variables.get("filter")
    flt = dict(raw) if isinstance(raw, Mapping) else {}
    tags = [
        dict(tag)
        for tag in flt.get("tags") or []
        if isinstance(tag, Mapping) and tag.get("key") != CODE_LOCATION_TAG
    ]
    tags.append({"key": CODE_LOCATION_TAG, "value": location_name()})
    flt["tags"] = tags
    return {**variables, "filter": flt}


def _location(variables: dict[str, Any]) -> dict[str, Any]:
    now = time.time()
    return {
        "location": location_name(),
        "repositorySelector": repository_selector(),
        "scheduleTicksAfter": now - PINVI_DAGSTER_SCHEDULE_TICK_WINDOW_SECONDS,
        "sensorTicksAfter": now - PINVI_DAGSTER_SENSOR_TICK_WINDOW_SECONDS,
    }


def _schedule_selector(variables: dict[str, Any]) -> dict[str, Any]:
    raw = variables.get("scheduleSelector")
    name = raw.get("scheduleName") if isinstance(raw, Mapping) else None
    if not isinstance(name, str) or not name:
        raise ValueError("scheduleName이 필요하다.")
    return {"scheduleSelector": {**repository_selector(), "scheduleName": name}}


def _sensor_selector(variables: dict[str, Any]) -> dict[str, Any]:
    raw = variables.get("sensorSelector")
    name = raw.get("sensorName") if isinstance(raw, Mapping) else None
    if not isinstance(name, str) or not name:
        raise ValueError("sensorName이 필요하다.")
    return {"sensorSelector": {**repository_selector(), "sensorName": name}}


def _as_is(variables: dict[str, Any]) -> dict[str, Any]:
    """run id·instigation state id로 지정하는 operation. 대상이 PinVi 것인지는 호출자가 먼저 확인한다."""
    return variables


@dataclass(frozen=True)
class Operation:
    document: str
    inject: Injector


REGISTRY: Mapping[str, Operation] = {
    "KtOpsRunsUpdatedSince": Operation(BRIDGE_OPERATIONS["KtOpsRunsUpdatedSince"], _scoped_filter),
    "KtOpsBridgeRunScope": Operation(BRIDGE_OPERATIONS["KtOpsBridgeRunScope"], _as_is),
    "KtOpsRunEvents": Operation(BRIDGE_OPERATIONS["KtOpsRunEvents"], _as_is),
    "KtOpsLocation": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsLocation"], _location),
    "KtOpsRuns": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsRuns"], _scoped_filter),
    "KtOpsRunDetail": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsRunDetail"], _as_is),
    "KtOpsRunLogs": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsRunLogs"], _as_is),
    "KtOpsTerminateRun": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsTerminateRun"], _as_is),
    "KtOpsReexecuteRun": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsReexecuteRun"], _as_is),
    "KtOpsStartSchedule": Operation(
        OPS_DAGSTER_DOCUMENTS["KtOpsStartSchedule"], _schedule_selector
    ),
    "KtOpsStopSchedule": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsStopSchedule"], _as_is),
    "KtOpsStartSensor": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsStartSensor"], _sensor_selector),
    "KtOpsStopSensor": Operation(OPS_DAGSTER_DOCUMENTS["KtOpsStopSensor"], _as_is),
}


def prepare(operation: str, variables: Mapping[str, Any]) -> tuple[str, dict[str, Any]]:
    """(문서, scope를 주입한 변수). 레지스트리 밖 이름은 `ValueError`."""
    entry = REGISTRY.get(operation)
    if entry is None:
        raise ValueError(f"등록되지 않은 Dagster operation: {operation}")
    return entry.document, entry.inject(dict(variables))


def run_in_scope(run: object, *, expected_run_id: str | None = None) -> bool:
    """목록은 PinVi 위치·저장소를, 단건은 요청한 실행 ID까지 확인한다."""
    return matches_run(
        run,
        location=location_name(),
        repository=PINVI_DAGSTER_REPOSITORY_NAME,
        expected_run_id=expected_run_id,
    )


def tag_map(run: Mapping[str, Any]) -> dict[str, str]:
    tags: dict[str, str] = {}
    for tag in run.get("tags") or []:
        if isinstance(tag, Mapping) and isinstance(tag.get("key"), str):
            tags[tag["key"]] = str(tag.get("value") if tag.get("value") is not None else "")
    return tags


class PinviDagsterGraphQL:
    """레지스트리 operation만 보내는 executor(common `GraphQLExecutor` 모양 — 브리지에도 넘긴다)."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        base_url: str,
        *,
        sink: CallSink | None = None,
        total_timeout_seconds: float = TOTAL_TIMEOUT_SECONDS,
    ) -> None:
        self._client = client
        self._url = base_url.rstrip("/") + "/graphql"
        self._sink = sink
        self._timeout = total_timeout_seconds

    async def execute(self, operation: str, variables: Mapping[str, Any]) -> dict[str, Any]:
        document, scoped = prepare(operation, variables)
        body = await self._send(
            {"query": document, "variables": scoped, "operationName": operation},
            total_timeout_seconds=self._timeout,
            sink=self._sink,
            call_target="pinvi_dagster" if self._sink else None,
            call_operation=operation if self._sink else None,
        )
        data = body.get("data") if isinstance(body, dict) else None
        if not isinstance(data, dict) or body.get("errors"):
            raise DagsterUnavailable("GRAPHQL_ERROR")
        return data

    async def read_shared(self, query: str, variables: Mapping[str, object]) -> dict[str, Any]:
        """공유 Dagster 전체를 읽는 common 질의. 일부만 실패한 응답을 common이 가려내게 본문 전체를 돌려준다."""
        if re.match(r"\s*query\b", query) is None or re.search(r"\bmutation\b", query):
            raise ValueError("읽기 질의만 보낼 수 있다.")
        body = await self._send(
            {"query": query, "variables": dict(variables)},
            total_timeout_seconds=SHARED_READ_TIMEOUT_SECONDS,
            # client의 기본 읽기 제한(5초)이 먼저 끊지 않게 한다.
            timeout=httpx.Timeout(SHARED_READ_TIMEOUT_SECONDS, connect=2.0),
        )
        if not isinstance(body, dict):
            raise DagsterUnavailable("BAD_JSON")
        return body

    async def _send(self, payload: dict[str, Any], **options: Any) -> Any:
        try:
            response = await bounded_request(
                self._client,
                "POST",
                self._url,
                json=payload,
                max_response_bytes=RESPONSE_LIMIT,
                **options,
            )
        except httpx.HTTPError as exc:
            raise DagsterUnavailable(_code(type(exc).__name__)) from exc
        if response.status_code != 200:
            raise DagsterUnavailable(f"HTTP_{response.status_code}")
        try:
            return response.json()
        except ValueError as exc:
            raise DagsterUnavailable("BAD_JSON") from exc


def _code(name: str) -> str:
    """예외 형식 이름 → UPPER_SNAKE 분류 코드(원문 message는 싣지 않는다)."""
    out = []
    for i, ch in enumerate(name):
        if ch.isupper() and i and not name[i - 1].isupper():
            out.append("_")
        out.append(ch.upper() if ch.isalnum() else "_")
    code = "".join(out).strip("_")[:64]
    return code if code and code[0].isalpha() else "TRANSPORT_ERROR"


def unavailable_reason(exc: BaseException) -> str:
    """`DagsterUnavailable` 등 → `sources[].reason` 분류 코드."""
    text = str(exc) if isinstance(exc, DagsterUnavailable) else type(exc).__name__
    code = text if text.replace("_", "").isalnum() and text.isupper() else _code(text)
    return code[:64] if code and code[0].isalpha() else "DAGSTER_ERROR"


class _State:
    client: httpx.AsyncClient | None = None
    request_executor: Any | None = None  # REST·동작 경로(호출 로그 남김)
    bridge_executor: Any | None = None  # 브리지 polling(호출 로그 없음)


state = _State()


def request_executor() -> Any | None:
    """REST·동작이 쓸 executor. lifespan 밖(설정 없음·시험)이면 None — 응답은 `dagster` 원천을 unavailable로."""
    return state.request_executor
