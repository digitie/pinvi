"""HTTP healthcheck는 인터프리터·셸 없이 curl exec 형식으로 묻는다(H1).

종전 Web 이미지 probe는 `node -e "...fetch..."`였다. 점검마다 Node 인터프리터를 새로 띄워
(x86 실측 getrusage 자식 CPU 29.5 ms/회, curl 5.9 ms) 부하가 걸린 운영 호스트(n150)에서 probe
자신이 timeout을 내고 멀쩡한 컨테이너를 unhealthy로 만들었다. API 이미지는 셸 + curl 셋이었다.

이 파일은 두 가지를 본다.

- **계약**: 이미지 HEALTHCHECK와 repo compose의 HTTP probe가 같은 엄격 플래그 묶음의 curl exec
  argv이고, 30초 미만 주기가 없고, 좀비를 남기던 서비스에 `init: true`가 있고, Web runtime
  이미지가 curl을 설치한다.
- **동작**: 선언된 argv를 그대로(URL의 host:port만 로컬 fixture로 바꿔) host curl로 실행해
  2xx만 성공, 3xx·5xx·잘린 본문·1 MiB 초과·멈춘 서버는 실패, 출력은 없음을 확인한다.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import socket
import socketserver
import subprocess
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[4]
WEB_DOCKERFILE = ROOT / "apps/web/Dockerfile"
CURL_INSTALL_SCRIPT = ROOT / "apps/web/docker/install-healthcheck-curl.sh"
API_DOCKERFILE = ROOT / "apps/api/Dockerfile"
APP_COMPOSE = ROOT / "infra/docker-compose.app.yml"
DEV_COMPOSE = ROOT / "infra/docker-compose.yml"

# 엄격 판정 묶음: 2xx만 성공, redirect 실패(`--location --max-redirs 0` → exit 47), 1 MiB 상한,
# 전송 4초, 프록시 env 무시, 출력 없음. 다른 저장소(transport #372 등)와 같은 정본 argv다.
CANONICAL_FLAGS = [
    "curl",
    "-q",
    "--silent",
    "--fail",
    "--location",
    "--max-redirs",
    "0",
    "--max-time",
    "4",
    "--max-filesize",
    "1048576",
    "--noproxy",
    "*",
    "--output",
    "/dev/null",
]
API_URLS = [
    "http://127.0.0.1:8000/health",
    "http://127.0.0.1:8000/health/db",
    "http://127.0.0.1:8000/health/feature-reference-reconciliation",
]

CURL = shutil.which("curl")
needs_curl = pytest.mark.skipif(
    CURL is None and not os.environ.get("CI"),
    reason="host curl이 필요하다(CI ubuntu에는 있다).",
)


# ── 선언 읽기 ──────────────────────────────────────────────────────────────────


def _healthcheck_instruction(dockerfile: Path) -> str:
    """`HEALTHCHECK` 한 명령(줄 이음 포함)을 한 줄로."""

    lines = dockerfile.read_text(encoding="utf-8").splitlines()
    start = next(i for i, line in enumerate(lines) if line.startswith("HEALTHCHECK "))
    parts: list[str] = []
    for line in lines[start:]:
        if line.endswith("\\"):
            parts.append(line[:-1].strip())
            continue
        parts.append(line.strip())
        break
    return " ".join(parts)


def _image_probe(dockerfile: Path) -> tuple[dict[str, str], list[str]]:
    """옵션(`--interval=30s` 등)과 exec 형식 argv(`CMD` 뒤 JSON 배열)."""

    instruction = _healthcheck_instruction(dockerfile)
    head, _, tail = instruction.partition(" CMD ")
    options = dict(re.findall(r"--([a-z-]+)=(\S+)", head))
    argv = json.loads(tail)
    assert isinstance(argv, list) and all(isinstance(item, str) for item in argv), tail
    return options, argv


def _services(compose: Path) -> dict[str, Any]:
    services: dict[str, Any] = yaml.safe_load(compose.read_text(encoding="utf-8"))["services"]
    return services


def _seconds(value: str) -> float:
    match = re.fullmatch(r"(\d+(?:\.\d+)?)(ms|s|m)", value)
    assert match, value
    number, unit = float(match.group(1)), match.group(2)
    return number / 1000 if unit == "ms" else number * 60 if unit == "m" else number


# ── 계약 ──────────────────────────────────────────────────────────────────────


def test_web_image_probe_is_the_canonical_curl_argv() -> None:
    options, argv = _image_probe(WEB_DOCKERFILE)
    assert argv == [*CANONICAL_FLAGS, "http://127.0.0.1:3000/"]
    # 이미지 기본 CMD의 포트와 probe 포트가 같아야 한다(exec 형식은 env를 펼치지 않는다).
    source = WEB_DOCKERFILE.read_text(encoding="utf-8")
    assert "\nENV PORT=3000\n" in source
    assert '\nCMD ["node", "server.js"]\n' in source
    assert _seconds(options["interval"]) >= 30
    assert _seconds(options["timeout"]) > 4  # curl `--max-time 4`가 먼저 끝난다.


def test_api_image_probe_checks_three_endpoints_in_one_curl_and_stops_at_first_failure() -> None:
    options, argv = _image_probe(API_DOCKERFILE)
    flags, urls = argv[: -len(API_URLS)], argv[-len(API_URLS) :]
    assert urls == API_URLS
    # 정본 묶음 + `--fail-early`, 그리고 URL마다 `--output /dev/null` 하나씩.
    expected = [*CANONICAL_FLAGS]
    expected.insert(expected.index("--location"), "--fail-early")
    expected += ["--output", "/dev/null"] * (len(API_URLS) - 1)
    assert flags == expected
    assert _seconds(options["interval"]) >= 30


def test_no_image_probe_spawns_an_interpreter_or_shell() -> None:
    for dockerfile in (WEB_DOCKERFILE, API_DOCKERFILE):
        instruction = _healthcheck_instruction(dockerfile)
        assert " CMD [" in instruction, dockerfile
        for forbidden in ("node ", "python", "sh -c", "|| exit"):
            assert forbidden not in instruction, (dockerfile, forbidden)


def test_web_runtime_stage_installs_curl() -> None:
    """runtime 스테이지(HEALTHCHECK가 도는 이미지)가 정적 script로 curl을 설치한다."""

    source = WEB_DOCKERFILE.read_text(encoding="utf-8")
    runtime = source[source.index(" AS runtime\n") :]
    assert (
        "COPY apps/web/docker/install-healthcheck-curl.sh /tmp/install-healthcheck-curl.sh\n"
        "RUN sh /tmp/install-healthcheck-curl.sh && rm /tmp/install-healthcheck-curl.sh\n"
    ) in runtime
    assert runtime.index("install-healthcheck-curl.sh") < runtime.index("\nHEALTHCHECK --")


def test_curl_install_script_contains_only_the_apt_install() -> None:
    """공통 guard는 정적 script 내부를 보지 않는다 — 그 안이 curl 설치뿐임을 여기서 고정한다."""

    commands = [
        line
        for line in CURL_INSTALL_SCRIPT.read_text(encoding="utf-8").splitlines()
        if line and not line.startswith("#")
    ]
    assert commands == [
        "set -eu",
        "apt-get update",
        "apt-get install -y --no-install-recommends curl",
        "rm -rf /var/lib/apt/lists/*",
        "curl --version >/dev/null",
    ]


@pytest.mark.parametrize(
    ("compose", "service", "url"),
    [
        (APP_COMPOSE, "app-rustfs", "http://127.0.0.1:9000/health/live"),
        (DEV_COMPOSE, "rustfs", "http://127.0.0.1:12101/health/live"),
    ],
)
def test_compose_http_probes_are_the_canonical_curl_argv(
    compose: Path, service: str, url: str
) -> None:
    test = _services(compose)[service]["healthcheck"]["test"]
    assert test == ["CMD", *CANONICAL_FLAGS, url]


@pytest.mark.parametrize("compose", [APP_COMPOSE, DEV_COMPOSE], ids=["app", "dev"])
def test_no_compose_healthcheck_polls_faster_than_30_seconds(compose: Path) -> None:
    for name, service in _services(compose).items():
        healthcheck = service.get("healthcheck")
        if not healthcheck or healthcheck.get("disable"):
            continue
        assert _seconds(healthcheck["interval"]) >= 30, name
        test = healthcheck["test"]
        if any("curl" in item for item in test):
            assert test[0] == "CMD", f"{name}: HTTP probe는 셸 없이 exec 형식이어야 한다"


@pytest.mark.parametrize(
    ("compose", "service"),
    [
        (APP_COMPOSE, "app-api"),
        (APP_COMPOSE, "app-web"),
        (APP_COMPOSE, "app-dagster"),
        (DEV_COMPOSE, "dagster"),
    ],
)
def test_forking_project_containers_run_under_docker_init(compose: Path, service: str) -> None:
    """Next 서버·uvicorn workers·dagster webserver는 자식 고아를 거두지 않는다(n150 좀비 실측)."""

    assert _services(compose)[service].get("init") is True


# ── 동작: 선언된 argv를 host curl로 ───────────────────────────────────────────

_BIG = 1024 * 1024 + 1


class _Handler(socketserver.BaseRequestHandler):
    server: _Server

    def handle(self) -> None:
        conn: socket.socket = self.request
        conn.settimeout(10)
        data = b""
        while b"\r\n\r\n" not in data:
            chunk = conn.recv(4096)
            if not chunk:
                return
            data += chunk
        path = data.split(b" ", 2)[1].decode()
        self.server.calls.append(path)
        mode = self.server.modes.get(path, self.server.modes.get("*", "ok"))
        try:
            self._respond(conn, mode)
        except OSError:
            pass

    def _respond(self, conn: socket.socket, mode: str) -> None:
        def head(status: str, *headers: str) -> bytes:
            return (
                "\r\n".join([f"HTTP/1.1 {status}", *headers, "Connection: close"]) + "\r\n\r\n"
            ).encode()

        if mode == "ok":
            conn.sendall(head("200 OK", "Content-Length: 2") + b"ok")
        elif mode == "no_content":
            conn.sendall(head("204 No Content"))
        elif mode == "upper_2xx":
            conn.sendall(head("299 Custom", "Content-Length: 2") + b"ok")
        elif mode == "max_body":
            conn.sendall(head("200 OK", "Content-Length: 1048576") + b"x" * 1048576)
        elif mode == "redirect":
            conn.sendall(head("302 Found", "Location: /", "Content-Length: 0"))
        elif mode == "unavailable":
            conn.sendall(head("503 Service Unavailable", "Content-Length: 2") + b"no")
        elif mode == "truncated":
            conn.sendall(head("200 OK", "Content-Length: 100") + b"x" * 10)
        elif mode == "oversized":
            conn.sendall(head("200 OK", f"Content-Length: {_BIG}"))
            time.sleep(0.5)
        elif mode == "stall":
            self.server.release.wait(10)


class _Server(socketserver.ThreadingTCPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, modes: dict[str, str]) -> None:
        super().__init__(("127.0.0.1", 0), _Handler)
        self.modes = modes
        self.calls: list[str] = []
        self.release = threading.Event()


@contextmanager
def _fixture(modes: dict[str, str]) -> Iterator[_Server]:
    server = _Server(modes)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server
    finally:
        server.release.set()
        server.shutdown()
        server.server_close()


def _retarget(argv: list[str], port: int) -> list[str]:
    """argv 안의 http URL host:port만 fixture로 바꾸고 나머지는 선언 그대로 둔다."""

    retargeted = []
    for item in argv:
        if item.startswith("http://"):
            parts = urlsplit(item)
            item = urlunsplit(parts._replace(netloc=f"127.0.0.1:{port}"))
        retargeted.append(item)
    return retargeted


def _run(argv: list[str]) -> tuple[subprocess.CompletedProcess[bytes], float]:
    # 프록시 env가 있어도 무시되는지 보려고 일부러 넣는다(`--noproxy *`).
    env = {
        "PATH": os.defpath,
        "LANG": "C.UTF-8",
        "http_proxy": "http://127.0.0.1:9",
        "HTTP_PROXY": "http://127.0.0.1:9",
    }
    started = time.monotonic()
    result = subprocess.run(argv, capture_output=True, timeout=10, check=False, env=env)  # noqa: S603
    return result, time.monotonic() - started


def _single_url_probes() -> list[tuple[str, list[str]]]:
    probes = [("web-image", _image_probe(WEB_DOCKERFILE)[1])]
    for compose, service in ((APP_COMPOSE, "app-rustfs"), (DEV_COMPOSE, "rustfs")):
        test = _services(compose)[service]["healthcheck"]["test"]
        assert test[0] == "CMD"
        probes.append((service, test[1:]))
    return probes


SINGLE = _single_url_probes()


@needs_curl
@pytest.mark.parametrize(("name", "argv"), SINGLE, ids=[name for name, _ in SINGLE])
@pytest.mark.parametrize("mode", ["ok", "no_content", "upper_2xx", "max_body"])
def test_declared_probe_accepts_complete_2xx(name: str, argv: list[str], mode: str) -> None:
    with _fixture({"*": mode}) as server:
        result, _ = _run(_retarget(argv, server.server_address[1]))
    assert result.returncode == 0, (name, mode, result.returncode)
    assert result.stdout == result.stderr == b""
    assert len(server.calls) == 1


@needs_curl
@pytest.mark.parametrize(("name", "argv"), SINGLE, ids=[name for name, _ in SINGLE])
@pytest.mark.parametrize(
    ("mode", "exit_code"),
    [("redirect", 47), ("unavailable", 22), ("truncated", 18), ("oversized", 63), ("stall", 28)],
)
def test_declared_probe_rejects_redirect_error_truncation_oversize_and_stall(
    name: str, argv: list[str], mode: str, exit_code: int
) -> None:
    with _fixture({"*": mode}) as server:
        result, elapsed = _run(_retarget(argv, server.server_address[1]))
    assert result.returncode == exit_code, (name, mode, result.returncode)
    assert result.stdout == result.stderr == b""
    if mode == "stall":
        assert 3.5 <= elapsed < 5.0, elapsed  # `--max-time 4` 안에서, Docker `--timeout 5s` 전에.


@needs_curl
@pytest.mark.parametrize(("name", "argv"), SINGLE, ids=[name for name, _ in SINGLE])
def test_declared_probe_fails_when_nothing_listens(name: str, argv: list[str]) -> None:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    result, _ = _run(_retarget(argv, port))
    assert result.returncode == 7, (name, result.returncode)
    assert result.stdout == result.stderr == b""


@needs_curl
def test_api_probe_passes_only_when_all_three_endpoints_pass() -> None:
    argv = _image_probe(API_DOCKERFILE)[1]
    with _fixture({"*": "ok"}) as server:
        result, _ = _run(_retarget(argv, server.server_address[1]))
    assert result.returncode == 0
    assert result.stdout == result.stderr == b""
    assert server.calls == [urlsplit(url).path for url in API_URLS]


@needs_curl
@pytest.mark.parametrize(
    ("failing", "mode", "exit_code"),
    [
        ("/health", "redirect", 47),
        ("/health/db", "unavailable", 22),
        ("/health/feature-reference-reconciliation", "unavailable", 22),
    ],
)
def test_api_probe_fails_at_the_first_failing_endpoint(
    failing: str, mode: str, exit_code: int
) -> None:
    argv = _image_probe(API_DOCKERFILE)[1]
    with _fixture({"*": "ok", failing: mode}) as server:
        result, _ = _run(_retarget(argv, server.server_address[1]))
    assert result.returncode == exit_code
    assert result.stdout == result.stderr == b""
    paths = [urlsplit(url).path for url in API_URLS]
    # `--fail-early`: 실패한 뒤의 endpoint는 묻지 않는다.
    assert server.calls == paths[: paths.index(failing) + 1]
