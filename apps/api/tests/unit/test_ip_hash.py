"""기록용 IP 해시 — 비밀 키를 쓰고 같은 주소는 같은 값."""

from __future__ import annotations

import hashlib

import pytest

from app.core.config import settings
from app.core.ip_hash import client_ip_hash


def test_same_address_same_value_and_not_plain_sha256() -> None:
    value = client_ip_hash("203.0.113.7")

    assert len(value) == 64
    assert value == client_ip_hash(" 203.0.113.7 ")
    assert value != client_ip_hash("203.0.113.8")
    assert value != hashlib.sha256(b"203.0.113.7").hexdigest()
    assert client_ip_hash("2001:DB8:0::1") == client_ip_hash("2001:db8::1")


def test_missing_address_has_a_value() -> None:
    assert client_ip_hash(None) == client_ip_hash("")
    assert len(client_ip_hash(None)) == 64


def test_value_depends_on_the_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    before = client_ip_hash("203.0.113.7")
    monkeypatch.setattr(settings, "pinvi_jwt_secret_key", "another-secret-32-bytes-minimum-bbbb")
    assert client_ip_hash("203.0.113.7") != before
