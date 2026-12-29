"""Provider IDs are local to a response. Bind dependent notes to canonical items."""

from hashlib import sha256
from typing import Any
from unicodedata import normalize

type Doc = dict[str, Any]


def _identity(item: Doc, field: str) -> tuple[str, ...]:
    keys = ("name",) if field == "menus" else ("title", "start_date", "venue", "permanent")
    return tuple(
        " ".join(normalize("NFKC", str(item.get(key) or "")).casefold().split()) for key in keys
    )


def stabilize(base: Doc, incoming: Doc) -> None:
    menu_ids: dict[str, str] = {}
    for field in ("menus", "exhibitions"):
        prior = base.get(field, [])
        existing = {_identity(item, field): item["id"] for item in prior}
        if len(existing) != len(prior):
            raise ValueError("Ambiguous published identity")
        used = set(existing.values())
        seen: set[tuple[str, ...]] = set()
        for item in incoming.get(field, []):
            identity = _identity(item, field)
            if identity in seen or not identity[0]:
                raise ValueError("Ambiguous item identity")
            seen.add(identity)
            canonical = existing.get(identity)
            if not canonical:
                canonical = field[0] + sha256("\x00".join(identity).encode()).hexdigest()[:24]
                if canonical in used:
                    raise ValueError("Conflicting item identity")
                used.add(canonical)
            if field == "menus":
                menu_ids[item["id"]] = canonical
            item["id"] = canonical
    for group in ("notices", "family", "reviews", "tips"):
        for note in incoming.get(group, []):
            if ref := note.get("menu_id"):
                if ref not in menu_ids:
                    raise ValueError("Unbound menu reference")
                note["menu_id"] = menu_ids[ref]
