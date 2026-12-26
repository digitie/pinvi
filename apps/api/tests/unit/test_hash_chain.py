"""content_hash chain 단위 테스트."""

from __future__ import annotations

from kortravelcommon.hash_chain import GENESIS_HASH, compute_content_hash, sha256_hex


def test_hash_chain_links() -> None:
    payload_a = {"user_id": "u-1", "endpoint": "/x", "lat": "1.0", "lng": "2.0"}
    payload_b = {"user_id": "u-1", "endpoint": "/y", "lat": "1.0", "lng": "2.0"}

    h1 = compute_content_hash(GENESIS_HASH, payload_a)
    h2 = compute_content_hash(h1, payload_b)

    assert h1 != h2
    # 동일 입력은 동일 결과
    assert compute_content_hash(GENESIS_HASH, payload_a) == h1


def test_sha256_hex_consistent() -> None:
    assert sha256_hex("1.2.3.4") == sha256_hex("1.2.3.4")
    assert sha256_hex("a") != sha256_hex("b")


def test_genesis_hash_format() -> None:
    assert len(GENESIS_HASH) == 64
    assert set(GENESIS_HASH) == {"0"}


def test_common_hash_chain_matches_stored_pinvi_chain_bytes() -> None:
    """common `kortravelcommon.hash_chain`이 옛 PinVi `services/hash_chain.py`와 바이트 단위로 같은 hash를 낸다.

    기대값은 공용화 전 PinVi 구현(d64c3fe1)으로 계산해 고정했다 — 저장된 감사·위치 사슬을 그대로 검증할 수 있어야 한다.
    비ASCII·중첩 dict·None·list와 `default=str` 대상(Decimal·datetime·UUID)을 함께 넣는다.
    """
    import datetime
    import decimal
    import uuid

    payload = {
        "actor_user_id": "11111111-1111-4111-8111-111111111111",
        "action": "user.view",
        "resource_type": "user",
        "resource_id": "u-1",
        "before_state": {"이름": "홍길동", "n": 1},
        "after_state": None,
        "access_reason": "민원 처리",
        "target_pii_fields": ["email", "phone"],
        "ip_hash": sha256_hex("203.0.113.7"),
        "user_agent": "Mozilla/5.0",
        "request_id": "22222222-2222-4222-8222-222222222222",
        "occurred_at": "2026-12-17T09:00:00+09:00",
        "lat": decimal.Decimal("37.5665"),
        "when": datetime.datetime(2026, 12, 17, 9, 0, tzinfo=datetime.UTC),
        "uid": uuid.UUID("33333333-3333-4333-8333-333333333333"),
    }
    first = compute_content_hash(GENESIS_HASH, payload)
    assert first == "ba273ac919a6f551373f8fdf5d482af8542ce1642ae6dc8f8751ffd0f451ca1b"
    assert compute_content_hash(first, {"k": "v"}) == (
        "c87380325907b2b88b8cdb7706a66cbcb33f350f7011fdf41819d763cb320cfb"
    )
    assert sha256_hex("203.0.113.7") == (
        "fec52565aa0cf18f57d7cf5b3ac728503b8992d2d6f7d46da1d1201090902b02"
    )
