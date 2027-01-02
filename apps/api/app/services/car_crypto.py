"""블루링크 토큰은 전용 키로 암호화한다. 로그인·푸시 키와 나눈다.

사용자와 쓰임새를 함께 암호화한다. 암호문을 다른 사용자의 행이나 다른 칸으로 옮기면 풀리지 않는다.
"""

import hashlib
import hmac
import uuid
from typing import Literal

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

SecretKind = Literal["code", "access", "refresh"]


class CarSecretUnreadableError(RuntimeError):
    """키가 바뀌었거나, 저장한 값이 깨졌거나, 다른 사용자의 것이다."""


def _key() -> bytes:
    key = settings.pinvi_bluelink_encryption_key.get_secret_value().encode()
    Fernet(key)  # 키가 없거나 틀리면 여기서 멈춘다.
    return key


def key_ready() -> bool:
    try:
        _key()
    except ValueError:
        return False
    return True


def car_id_fingerprint(car_id: str) -> str:
    return hmac.new(_key(), b"pinvi-car-v1\0" + car_id.encode(), hashlib.sha256).hexdigest()


def _bound_to(user_id: uuid.UUID, kind: SecretKind) -> bytes:
    return f"{kind}:{user_id}\0".encode()


def encrypt_secret(value: str, *, user_id: uuid.UUID, kind: SecretKind) -> str:
    return Fernet(_key()).encrypt(_bound_to(user_id, kind) + value.encode()).decode("ascii")


def decrypt_secret(ciphertext: str, *, user_id: uuid.UUID, kind: SecretKind) -> str:
    try:
        plain = Fernet(_key()).decrypt(ciphertext.encode())
    except InvalidToken:
        raise CarSecretUnreadableError("car secret unreadable") from None
    owner = _bound_to(user_id, kind)
    if not plain.startswith(owner):
        raise CarSecretUnreadableError("car secret belongs elsewhere")
    return plain.removeprefix(owner).decode()
