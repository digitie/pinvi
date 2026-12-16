"""운영 실시간 화면에서 브라우저가 보내는 출처만 허용한다."""

import pytest

from app.core.config import settings
from app.services.ops_console_live import allowed_origins


def test_live_origin_defaults_and_explicit_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_web_base_url", "https://web.example")
    monkeypatch.setattr(settings, "kt_ops_live_allowed_origins", " , ")
    assert allowed_origins() == {"https://web.example"}
    monkeypatch.setattr(
        settings, "kt_ops_live_allowed_origins", "HTTPS://OPS.EXAMPLE:443/, http://localhost:12805"
    )
    assert allowed_origins() == {"https://ops.example", "http://localhost:12805"}


@pytest.mark.parametrize("suffix", ["/admin", "?page=1", "#admin", ":65536"])
def test_invalid_live_origin_never_falls_back(monkeypatch: pytest.MonkeyPatch, suffix: str) -> None:
    monkeypatch.setattr(settings, "kt_ops_live_allowed_origins", "https://ops.example" + suffix)
    assert not allowed_origins()
