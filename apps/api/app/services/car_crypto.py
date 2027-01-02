"""블루링크 토큰과 차 ID는 전용 키로 암호화한다. 로그인·푸시 키와 나눈다."""

import hashlib
import hmac

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings


class CarSecretUnreadableError(RuntimeError):
    """키가 바뀌었거나 저장한 값이 깨졌다."""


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


def encrypt_secret(value: str) -> str:
    return Fernet(_key()).encrypt(value.encode()).decode("ascii")


def decrypt_secret(ciphertext: str) -> str:
    try:
        return Fernet(_key()).decrypt(ciphertext.encode()).decode()
    except InvalidToken:
        raise CarSecretUnreadableError("car secret unreadable") from None
