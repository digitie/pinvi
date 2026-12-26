"""기록에 남기는 접속 IP 해시."""

from __future__ import annotations

import hashlib
import hmac
import ipaddress

from app.core.config import settings


def client_ip_hash(ip: str | None) -> str:
    """IP를 비밀 키로 HMAC한 값. 주소를 모르면 빈 문자열의 값을 쓴다.

    새 비밀을 두지 않고 JWT 서명 비밀에서 용도 분리 파생한다. JWT 비밀을 바꾸면 그 전 기록과 같은 IP인지
    비교할 수 없다. 이미 저장한 값은 그대로 두므로 이어진 검증값(`content_hash`)은 바뀌지 않는다.
    """
    value = (ip or "").strip()
    try:
        value = str(ipaddress.ip_address(value))
    except ValueError:
        pass
    key = hmac.new(
        settings.pinvi_jwt_secret_key.encode("utf-8"), b"pinvi-ip-hash/v1", hashlib.sha256
    ).digest()
    return hmac.new(key, value.encode("utf-8"), hashlib.sha256).hexdigest()
