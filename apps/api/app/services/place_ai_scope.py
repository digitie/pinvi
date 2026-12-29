"""Research identity for dropped pins. The queue never receives the full snapshot."""

from hashlib import sha256
from typing import Any
from urllib.parse import urlsplit
from uuid import UUID

from app.models.poi import TripDayPoi as Poi
from app.services.feature_detail import address_line


def pin_input(poi: Poi) -> tuple[str, str] | None:
    if (
        poi.source not in ("manual", None)
        or poi.feature_id
        or poi.feature_uuid
        or poi.external_ref is not None
        or poi.deleted_at
        or poi.feature_link_broken_at
    ):
        return None
    snapshot = poi.feature_snapshot or {}
    title = snapshot.get("name") or snapshot.get("title")
    raw = snapshot.get("address")
    if isinstance(raw, dict):
        raw = {
            key: raw[key]
            for key in ("road", "full", "legal", "jibun", "sido_name", "sigungu_name", "admin")
            if isinstance(raw.get(key), str)
        }
    address = (raw if isinstance(raw, str) else address_line(raw)) or snapshot.get("address_label")
    if not isinstance(address, str) or not address.strip():
        if poi.cache_target_lat is None or poi.cache_target_lon is None:
            return None
        address = f"{poi.cache_target_lat:.5f}, {poi.cache_target_lon:.5f}"
    if not isinstance(title, str) or not title.strip() or len(title) > 200 or len(address) > 300:
        return None
    return title.strip(), address.strip()


def pin_key(poi: Poi) -> str | None:
    # Consent is scoped to these exact inputs. An edit cannot repurpose an old job.
    if not poi.attachment_id or not (identity := pin_input(poi)):
        return None
    digest = sha256("\0".join(identity).encode()).hexdigest()
    return f"pin:{poi.attachment_id}:{digest}"


def pin_id(key: str) -> UUID | None:
    if not key.startswith("pin:"):
        return None
    return UUID(key.split(":")[1])


def confirmed_classification(data: dict[str, Any], dto: dict[str, Any]) -> dict[str, Any] | None:
    """Require an identifiable branch on a cited public or known operator site."""
    from app.services.feature_detail import _homepage

    item = data.get("classification")
    if not isinstance(item, dict):
        return None
    name = "".join((dto.get("name") or "").split()).casefold()
    if not name:
        return None
    canonical = _homepage(dto.get("urls"), dto.get("detail"))
    try:
        operator = urlsplit(canonical or "").hostname
    except ValueError:
        operator = None
    for source in data["sources"]:
        if source["id"] not in item["source_ids"]:
            continue
        host = urlsplit(source["url"]).hostname or ""
        if host.removeprefix("www.") != (operator or "").removeprefix("www.") and not host.endswith(
            (".go.kr", ".visitkorea.or.kr", ".korea.kr", ".museum.go.kr")
        ):
            continue
        if name in "".join(source["title"].split()).casefold():
            return item
    return None
