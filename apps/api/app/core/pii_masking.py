"""로그·관리자 화면에 남기는 개인정보를 필요한 만큼만 남기는 가림 규칙(ADR-083).

- 이메일: 첫 글자와 도메인만(`a***@example.com`) — 관리자 화면 가림 규칙(`docs/api/admin.md` §6.4)과 같다.
- IP: IPv4는 마지막 옥텟을 0으로(`/24`), IPv6는 앞 3그룹만(`/48`) 남긴다. 접속 지역·대역 단위의 장애·남용
  분석은 그대로 되고, 한 단말을 가리키지 않는다. 포트는 버린다.
"""

from __future__ import annotations

import ipaddress
import logging
import re
from typing import Any

MASKED_IP = "0.0.0.0"  # noqa: S104 - 가린 값 표기일 뿐 bind 주소가 아니다


def mask_email(email: str) -> str:
    """`a***@domain` — 로컬 부분은 첫 글자만 남긴다. `@`가 없으면 전부 가린다."""
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 1:
        return f"{local}***@{domain}"
    return f"{local[0]}***@{domain}"


def mask_ip(value: str) -> str:
    """IP(또는 `ip:port`·`[v6]:port`)를 대역까지만 남긴다. IP가 아니면 고정 값으로 바꾼다."""
    try:
        address = ipaddress.ip_address(_host(value))
    except ValueError:
        return MASKED_IP
    if isinstance(address, ipaddress.IPv4Address):
        return str(ipaddress.ip_network(f"{address}/24", strict=False).network_address)
    if address.ipv4_mapped is not None:
        mapped = address.ipv4_mapped
        return str(ipaddress.ip_network(f"{mapped}/24", strict=False).network_address)
    return str(ipaddress.ip_network(f"{address}/48", strict=False).network_address)


#: 요청 경로·쿼리에 실린 이메일(`/admin/users?q=a@b.com`, URL 인코딩 `%40` 포함). 로컬 부분은 첫 글자만 남긴다.
_EMAIL_IN_TEXT = re.compile(
    r"(?P<first>[A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(?P<at>@|%40)(?P<domain>[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)",
    re.IGNORECASE,
)


def mask_emails_in_text(value: str) -> str:
    """자유 텍스트(접근 로그의 경로·쿼리)의 이메일을 `a***@domain`으로 바꾼다."""
    if "@" not in value and "%40" not in value.lower():
        return value
    return _EMAIL_IN_TEXT.sub(
        lambda m: f"{m.group('first')}***{m.group('at')}{m.group('domain')}", value
    )


_ADDRESS_LIKE = re.compile(r"^\[?[0-9A-Fa-f:.]+\]?(?::\d{1,5})?$")


def _host(value: str) -> str:
    host = value.strip()
    if host.startswith("["):
        return host[1:].split("]", 1)[0]
    if host.count(":") == 1:
        return host.rsplit(":", 1)[0]
    return host


def _looks_like_address(value: object) -> bool:
    """IP 또는 `ip:port`·`[v6]:port`로 읽히는 문자열인가(`1.1` 같은 버전 문자열은 아니다)."""
    if not isinstance(value, str) or not _ADDRESS_LIKE.fullmatch(value.strip()):
        return False
    try:
        ipaddress.ip_address(_host(value))
    except ValueError:
        return False
    return True


class AccessLogIpMaskingFilter(logging.Filter):
    """uvicorn 로그의 클라이언트 주소를 대역까지만 남긴다.

    - `uvicorn.access`: `AccessFormatter`가 args를 `(client_addr, method, path, http_version, status)`로 풀어 쓴다 —
      첫 원소는 **무조건** 가린다(주소로 읽히지 않으면 고정 값, fail-closed). 경로·쿼리의 이메일도 가린다.
    - `uvicorn.error`의 WebSocket 줄(`'%s - "WebSocket %s" [accepted]'` 등, args 2개)과 그 밖의 줄: 주소처럼 생긴 문자열
      원소만 가린다.

    모양은 그대로 둔다. 실패하면 주소처럼 보이는 원소를 모두 고정 값으로 바꾼다(그것도 실패하면 args를 비운다).
    """

    def filter(self, record: logging.LogRecord) -> bool:
        args: Any = record.args
        if not isinstance(args, tuple) or not args:
            return True
        try:
            if record.name == "uvicorn.access" and len(args) == 5:
                record.args = (
                    mask_ip(str(args[0])),
                    args[1],
                    mask_emails_in_text(str(args[2])),
                    *args[3:],
                )
            else:
                record.args = tuple(
                    mask_ip(arg) if _looks_like_address(arg) else arg for arg in args
                )
        except Exception:
            try:
                record.args = tuple(MASKED_IP if _looks_like_address(arg) else arg for arg in args)
            except Exception:
                record.msg = "[log message dropped: address masking failed]"
                record.args = None
        return True
