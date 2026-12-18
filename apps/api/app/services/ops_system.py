"""운영 콘솔 의존 서비스·Docker 컨테이너 상태(common ops-console-parity §2.5 `/admin/system`, G9).

- `{ops}/dependencies`: PinVi API·DB·Web·Dagster·Map API·RustFS 확인과 Docker 수집 상태를 common
  `OpsDependencyStatus`(`label`·`latency_ms`·`detail`)로 낸다. 상태는 레지스트리 `source` domain(`ok`·`unavailable`)만
  쓴다 — 응답은 왔지만 오류 상태(옛 `degraded`)·미설정(옛 `unknown`)도 정상이 아니므로 `unavailable` + 분류 코드다.
  `detail`은 서버가 정한 한 줄(URL·예외 원문 없음).
- `{ops}/resources`: common `ResourceReader`(Prometheus 표본)에 Docker socket 목록을 합친다 — 표본 컨테이너에는
  `container_id`·`image`·`service`·`status_text`·`state`·`health`를 채우고, 표본 대상 밖 컨테이너는 `sampled=False`로
  덧붙인다(옛 `/admin/system/detail` 컨테이너 표와 같은 범위). 수집 상태는 `meta.sources`의 `docker`다.

옛 `/admin/system/summary`·`/admin/system/detail`(`api/v1/admin/system.py`)을 대신한다.
"""

from __future__ import annotations

import asyncio
import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urljoin

import httpx
from kortravelcommon.ops.models import OpsContainer, OpsDependencyStatus, OpsSourceStatus
from kortravelcommon.ops.resource_reader import ResourceReader, Snapshot
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import settings
from app.middleware.api_call_logging import ApiCallLoggingClient, api_call_event_hooks

SYSTEM_PROBE_TIMEOUT_SECONDS = 2.0
# API 컨테이너가 붙은 Docker socket의 호스트 이름(`ops.py` `_RESOURCE_TARGETS`와 같은 이름).
DOCKER_HOST = "n150"
_DOCKER_HEALTH_RE = re.compile(r"\((healthy|unhealthy|health: starting|starting)\)")


def _elapsed_ms(start: float) -> int:
    return max(0, int((time.perf_counter() - start) * 1000))


def _status(
    name: str,
    label: str,
    *,
    ok: bool,
    detail: str,
    reason: str | None = None,
    latency_ms: int | None = None,
) -> OpsDependencyStatus:
    return OpsDependencyStatus(
        name=name,
        label=label,
        status="ok" if ok else "unavailable",
        checked_at=datetime.now(UTC),
        reason=None if ok else (reason or "UPSTREAM_UNAVAILABLE"),
        latency_ms=latency_ms,
        detail=detail,
    )


async def probe_db(engine: AsyncEngine) -> OpsDependencyStatus:
    start = time.perf_counter()
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception:  # 접속 정보·예외 원문을 공개하지 않는다.
        return _status(
            "postgres",
            "DB",
            ok=False,
            detail="연결 실패",
            reason="CONNECT_FAILED",
            latency_ms=_elapsed_ms(start),
        )
    return _status("postgres", "DB", ok=True, detail="SELECT 1 정상", latency_ms=_elapsed_ms(start))


def _join_url(base_url: str, path: str) -> str:
    return urljoin(f"{base_url.rstrip('/')}/", path.lstrip("/"))


async def probe_http(
    client: httpx.AsyncClient, *, name: str, label: str, base_url: str, path: str
) -> OpsDependencyStatus:
    if not base_url.strip():
        return _status(name, label, ok=False, detail="base URL 미설정", reason="NOT_CONFIGURED")
    start = time.perf_counter()
    try:
        response = await client.get(_join_url(base_url, path))
    except httpx.HTTPError:
        return _status(
            name,
            label,
            ok=False,
            detail="연결 실패",
            reason="CONNECT_FAILED",
            latency_ms=_elapsed_ms(start),
        )
    if 200 <= response.status_code < 400:
        return _status(name, label, ok=True, detail="응답 정상", latency_ms=_elapsed_ms(start))
    return _status(
        name,
        label,
        ok=False,
        detail=f"HTTP {response.status_code}",
        reason=f"HTTP_{response.status_code}",
        latency_ms=_elapsed_ms(start),
    )


async def probe_dependencies(engine: AsyncEngine) -> list[OpsDependencyStatus]:
    """의존 서비스 확인(Docker 제외). 순서는 화면 순서(같은 상태 안에서 `DependencyHealthList`가 지킨다)."""
    items = [
        _status("pinvi_api", "Pinvi API", ok=True, detail="admin route 응답 정상", latency_ms=0),
        await probe_db(engine),
    ]
    async with ApiCallLoggingClient(
        timeout=httpx.Timeout(SYSTEM_PROBE_TIMEOUT_SECONDS),
        event_hooks=api_call_event_hooks(provider="admin_system_probe"),
    ) as client:
        items.extend(
            await asyncio.gather(
                probe_http(
                    client,
                    name="pinvi_web",
                    label="Web",
                    base_url=settings.pinvi_web_base_url,
                    path="/",
                ),
                probe_http(
                    client,
                    name="dagster",
                    label="Dagster",
                    base_url=settings.pinvi_dagster_base_url,
                    path="/",
                ),
                probe_http(
                    client,
                    name="kor_travel_map_api",
                    label="kor-travel-map API",
                    base_url=settings.pinvi_kor_travel_map_api_base_url,
                    path="/health",
                ),
                probe_http(
                    client,
                    name="rustfs",
                    label="RustFS",
                    base_url=settings.pinvi_rustfs_endpoint_url,
                    path="/health/live",
                ),
            )
        )
    return items


async def dependency_statuses(engine: AsyncEngine) -> list[OpsDependencyStatus]:
    """`{ops}/dependencies` 항목 — 의존 서비스 확인 + Docker 수집 상태(옛 Docker 카드)."""
    items, docker = await asyncio.gather(probe_dependencies(engine), collect_docker())
    return [*items, docker.status]


@dataclass(frozen=True, slots=True)
class DockerSnapshot:
    status: OpsDependencyStatus
    containers: list[OpsContainer]


def _docker_container_limit() -> int:
    return max(1, min(settings.pinvi_docker_status_container_limit, 200))


def _docker_fail(detail: str, reason: str, start: float | None = None) -> DockerSnapshot:
    latency = None if start is None else _elapsed_ms(start)
    return DockerSnapshot(
        _status("docker", "Docker", ok=False, detail=detail, reason=reason, latency_ms=latency), []
    )


async def collect_docker() -> DockerSnapshot:
    """Docker socket `GET /containers/json?all=1` — 컨테이너 메타데이터(지표 없음)."""
    socket_path = Path(settings.pinvi_docker_socket_path)
    if not await asyncio.to_thread(socket_path.exists):
        return _docker_fail("Docker socket 미설정", "NOT_CONFIGURED")
    start = time.perf_counter()
    try:
        async with ApiCallLoggingClient(
            base_url="http://docker",
            transport=httpx.AsyncHTTPTransport(uds=str(socket_path)),
            timeout=httpx.Timeout(settings.pinvi_docker_status_timeout_seconds),
            event_hooks=api_call_event_hooks(provider="docker_status"),
        ) as client:
            response = await client.get(
                "/containers/json", params={"all": "1", "limit": str(_docker_container_limit())}
            )
    except (OSError, httpx.HTTPError):
        return _docker_fail("Docker 상태 수집 실패", "CONNECT_FAILED", start)
    if response.status_code >= 400:
        return _docker_fail(
            f"Docker API HTTP {response.status_code}", f"HTTP_{response.status_code}", start
        )
    try:
        payload = response.json()
    except ValueError:
        return _docker_fail("Docker API 응답 파싱 실패", "BAD_RESPONSE", start)
    if not isinstance(payload, list):
        return _docker_fail("Docker API 응답 형식 불일치", "BAD_RESPONSE", start)
    containers = [
        _container_from_docker(item)
        for item in payload[: _docker_container_limit()]
        if isinstance(item, dict)
    ]
    return DockerSnapshot(
        _status(
            "docker",
            "Docker",
            ok=True,
            detail=f"{len(containers)}개 container 수집",
            latency_ms=_elapsed_ms(start),
        ),
        containers,
    )


def _label(labels: dict[object, object], key: str) -> str | None:
    value = labels.get(key)
    return str(value) if value is not None else None


def _health(status: str) -> str | None:
    match = _DOCKER_HEALTH_RE.search(status)
    return None if match is None else match.group(1).replace("health: ", "")


def _container_from_docker(payload: dict[str, object]) -> OpsContainer:
    names = payload.get("Names")
    primary = str(names[0]).lstrip("/") if isinstance(names, list) and names else ""
    labels = payload.get("Labels")
    label_map = labels if isinstance(labels, dict) else {}
    container_id = str(payload.get("Id") or "")[:12]
    status_text = str(payload.get("Status") or payload.get("State") or "") or None
    return OpsContainer(
        sampled=False,
        name=primary or container_id or "unknown",
        container_id=container_id or None,
        image=str(payload.get("Image") or "") or None,
        service=_label(label_map, "com.docker.compose.service"),
        status_text=status_text,
        host=DOCKER_HOST,
        cpu_pct=None,
        mem_bytes=None,
        mem_limit_bytes=None,
        net_rx_bps=None,
        net_tx_bps=None,
        state=str(payload.get("State") or "") or None,
        health=_health(status_text or ""),
    )


def merge_containers(
    sampled: list[OpsContainer] | None, docker: list[OpsContainer]
) -> list[OpsContainer] | None:
    """Prometheus 표본에 Docker 메타데이터를 채우고, 표본 밖 Docker 컨테이너를 뒤에 붙인다."""
    if sampled is None and not docker:
        return None
    by_name = {item.name: item for item in docker}
    merged: list[OpsContainer] = []
    for item in sampled or []:
        meta = by_name.pop(item.name, None) if item.host == DOCKER_HOST else None
        if meta is None:
            merged.append(item)
            continue
        merged.append(
            item.model_copy(
                update={
                    "container_id": meta.container_id,
                    "image": meta.image,
                    "service": meta.service,
                    "status_text": meta.status_text,
                    "state": item.state or meta.state,
                    "health": item.health or meta.health,
                }
            )
        )
    merged.extend(by_name.values())
    return merged


class PinviResourceReader(ResourceReader):
    """common `ResourceReader` + Docker socket 메타데이터(같은 단기 캐시 주기로 다시 읽는다)."""

    async def read(self) -> Snapshot:
        data, sources, generated_at = await super().read()
        docker = await collect_docker()
        source = OpsSourceStatus(
            name="docker",
            status=docker.status.status,
            checked_at=docker.status.checked_at,
            reason=docker.status.reason,
        )
        merged = data.model_copy(
            update={"containers": merge_containers(data.containers, docker.containers)}
        )
        return merged, [*(s for s in sources if s.name != "docker"), source], generated_at
