"""FCM registration tokens use a dedicated deployment key, never the session key."""

import hashlib
import hmac

from cryptography.fernet import Fernet

from app.core.config import settings


def _key() -> bytes:
    key = settings.pinvi_push_encryption_key.get_secret_value().encode()
    Fernet(key)  # fail closed on missing/invalid configuration
    return key


def token_fingerprint(token: str) -> str:
    return hmac.new(_key(), b"pinvi-fcm-v1\0" + token.encode(), hashlib.sha256).hexdigest()


def encrypt_token(token: str) -> str:
    return Fernet(_key()).encrypt(token.encode()).decode("ascii")


def decrypt_token(ciphertext: str) -> str:
    return Fernet(_key()).decrypt(ciphertext.encode()).decode()
