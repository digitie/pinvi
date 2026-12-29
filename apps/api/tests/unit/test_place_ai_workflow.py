"""KST boundaries, independent fields, publication gates and snapshot retention."""

from datetime import datetime, timedelta
from typing import Any
from unittest.mock import Mock
from uuid import uuid4

import pytest

from app.models.place_ai import PlaceAI
from app.services import place_ai as ai

AT = datetime(2026, 12, 27, 9, tzinfo=ai.KST)
SITE = "https://museum.go.kr/"


def _data(**kwargs: Any) -> ai.Doc:
    return ai._validate(
        dict(
            category="museum",
            checked_at=AT.isoformat(),
            sources=[dict(id="s", title="Museum", url=SITE)],
            **kwargs,
        )
    )


def _show(end: str = "2026-12-29") -> ai.Doc:
    return dict(
        id="show",
        title="Show",
        description="Museum show",
        permanent=False,
        end_date=end,
        source_ids=["s"],
    )


def _place() -> PlaceAI:
    return PlaceAI(
        feature_id=str(uuid4()),
        revision=1,
        data=_data(exhibitions=[_show()]),
        policy={},
        hidden=False,
    )


@pytest.mark.parametrize(
    ("code", "category"),
    [
        ("02010100", "restaurant"),
        ("02020102", "cafe"),
        ("01040103", "museum"),
        ("01040202", "gallery"),
        ("01040301", None),
        ("02019999", None),
        ("01040000", "infer"),
        ("01000000", "infer"),
        ("02000000", "infer"),
    ],
)
def test_catalogue(code: str, category: str | None) -> None:
    assert ai._category({"category": code}) == category


async def test_calendar_month_end_and_independent_clocks() -> None:
    assert ai._expires("2026-11-30T00:00:00Z") == datetime(2027, 2, 28, 9, tzinfo=ai.KST)
    p = _place()
    p.policy = {"checked": {"visit": "2026-09-27T09:00:00+09:00"}}
    assert ai._expired(p, AT - timedelta(seconds=1)) == []
    assert ai._expired(p, AT) == ["visit"]
    info = await ai._info(p)
    assert info["data"]["checked_fields"] == p.policy["checked"]
    assert p.data and "checked_fields" not in p.data
    p.hidden = True
    assert (await ai._info(p))["data"] is None


async def test_monthly_deferral_preserves_data_and_excludes_retry_delays(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(ai, "now", lambda: AT)
    p = _place()
    existing = (await ai._info(p))["data"]
    p.due = AT + timedelta(seconds=30)
    p.job = {**ai._job("user"), "preflight_failures": 1}
    assert (await ai._info(p))["deferred_until"] is None
    p.due = datetime(2027, 1, 1, tzinfo=ai.KST)
    p.job = {**p.job, "deferred_until": p.due.isoformat()}
    info = await ai._info(p)
    assert info["deferred_until"] == p.due.isoformat()
    assert info["status"] == "ready" and info["refreshing"]
    assert info["data"] == existing
    p.hidden = True
    assert (await ai._info(p)).get("deferred_until") is None


def test_last_show_once_and_manual_midnight() -> None:
    p = _place()
    assert p.data
    p.data["exhibitions"].extend(
        [{**_show("2027-01-20"), "permanent": True}, {**_show("2027-01-30"), "cancelled": True}]
    )
    ai._schedule(p, AT)
    assert p.due == AT + timedelta(days=1)
    p.policy = {"cycles": ["2026-12-29"]}
    ai._schedule(p, AT)
    assert p.due is None
    midnight = datetime(2026, 12, 30, tzinfo=ai.KST)
    assert ai._expired(p, midnight - timedelta(seconds=1)) == []
    assert ai._expired(p, midnight) == ["exhibitions"]
    ai._publish(p, p.data, ["exhibitions"], midnight.isoformat())
    assert ai._expired(p, midnight) == []


@pytest.mark.parametrize("field", ["notices", "reviews", "family", "reservations"])
def test_partial_list_retains_other_items_and_correct_sources(field: str) -> None:
    def item(label: str) -> ai.Doc:
        if field == "reservations":
            return dict(target=label, status="optional", source_ids=["s"])
        return dict(text=label, source_ids=["s"])

    old = _data(**{field: [item("one"), item("two")]})
    new = _data(**{field: [item("one")]})
    new["sources"][0]["url"] = "https://example.org/"
    result = ai._merge(old, new, [field], AT)
    assert len(result[field]) == 2
    assert result[field][1] == old[field][1]
    assert result[field][0]["source_ids"] != ["s"]
    assert len(result["sources"]) == 2
    assert old[field][0]["source_ids"] == ["s"]


def test_reserved_failure_never_replays() -> None:
    p = _place()
    p.job = {"paid": AT.isoformat()}
    db = Mock()
    ai._stop(db, p, "outcome_unknown")
    assert p.data and p.job is None and p.due is None
    assert ai._expired(p, AT + timedelta(days=100)) == []
    assert db.add.call_args.args[0].snapshot["job"]["paid"] == AT.isoformat()


@pytest.mark.parametrize("site", [None, "https://other.go.kr/", SITE])
def test_identity_gate_and_missing_evidence(site: str | None) -> None:
    p = _place()
    old = AT.isoformat()
    p.policy = {"checked": {"visit": old}}
    claim = dict(
        job={"kind": "user"},
        dto={"urls": {"homepage": site}},
        fields=["notices", "visit"],
        category="museum",
    )
    action = ai._apply(
        p, claim, _data(notices=[dict(text="closed", source_ids=["s"])]), AT + timedelta(days=100)
    )
    assert p.policy["checked"]["visit"] == old
    assert action == "published" and p.data and p.data["notices"]
    assert p.candidate is None


@pytest.mark.parametrize("score", [1, 2, 3, 4, 5])
def test_admin_research_publishes_without_review(score: int) -> None:
    p = _place()
    claim = dict(job={"kind": "admin"}, dto={}, fields=["notices"], category="museum")
    result = _data(confidence=score, notices=[dict(text="notice", source_ids=["s"])])
    assert ai._apply(p, claim, result, AT) == "published"
    assert p.data and p.data["confidence"] == score and p.data["notices"]
    assert p.candidate is None


def test_protected_visit_keeps_clock_while_other_fields_publish() -> None:
    p = _place()
    p.policy = {"protected": ["visit"], "checked": {"visit": AT.isoformat()}}
    claim = dict(
        job={"kind": "user"},
        dto={"urls": {"homepage": SITE}},
        fields=["notices", "visit"],
        category="museum",
    )
    result = _data(
        visit=dict(hours="10-17", source_ids=["s"]), notices=[dict(text="notice", source_ids=["s"])]
    )
    assert ai._apply(p, claim, result, AT + timedelta(days=100)) == "published"
    assert p.data and p.data["notices"] and not p.data["visit"]["hours"]
    assert p.candidate is None
    assert p.policy["checked"]["visit"] == AT.isoformat()


def test_no_snapshot_or_external_reference_is_a_public_identity() -> None:
    from app.models.poi import TripDayPoi

    key = uuid4()
    assert ai._reference(TripDayPoi(feature_id=str(key), source="manual")) is None
    assert ai._reference(TripDayPoi(feature_uuid=key, external_ref={"provider": "other"})) is None
    assert ai._reference(TripDayPoi(feature_id="alias", feature_uuid=key, source="feature")) == str(
        key
    )


async def test_schedule_public_view_and_merge():
    schedule = dict(
        timezone="Asia/Seoul",
        periods=[dict(open=dict(day=1, time="0900"), close=dict(day=1, time="1800"))],
        partial=True,
        special_days=[dict(date="2099-01-02", is_closed=True)],
    )
    show = {
        **_show(),
        "opening_hours": dict(
            timezone="Asia/Seoul", partial=False, periods=[dict(open=dict(day=0, time="0000"))]
        ),
    }
    p = _place()
    p.data = _data(
        visit=dict(hours="과거 운영시간", closed_days="월요일", break_time="13시", source_ids=["s"])
    )
    assert (await ai._info(p))["data"]["visit"]["hours"] == "과거 운영시간"
    fresh = _data(visit=dict(opening_hours=schedule, source_ids=["s"]), exhibitions=[show])
    p.data = ai._merge(p.data, fresh, ["visit", "exhibitions"], AT)
    info = (await ai._info(p))["data"]
    assert info["visit"]["opening_hours"] == schedule
    assert "월요일: 09:00~18:00" in info["visit"]["hours"]
    assert "화요일: 정보 없음" in info["visit"]["hours"]
    assert info["visit"]["hours_exceptions"] == ["2099-01-02: 휴무"]
    assert not info["visit"]["closed_days"] and not info["visit"]["break_time"]
    assert ai._conflicts({"detail": {"opening_hours": {**schedule, "timezone": "UTC"}}}, fresh) == {
        "visit"
    }
    assert (
        ai._conflicts(
            {"detail": {"opening_hours": {**schedule, "weekday_text": ["월 9시~18시"]}}}, fresh
        )
        == set()
    )
    revised = ai._merge(p.data, _data(exhibitions=[_show()]), ["exhibitions"], AT)
    assert revised["exhibitions"][0]["opening_hours"] == show["opening_hours"]
    assert info["exhibitions"][0]["hours"] == "매일 24시간 영업"
    assert p.data["visit"]["hours"] is None
    assert ai._conflicts({"detail": {"opening_hours": schedule}}, fresh) == set()
    assert ai._conflicts(
        {"detail": {"opening_hours": {**schedule, "special_days": []}}}, fresh
    ) == {"visit"}
    extra = _data(visit=dict(parking="주차", source_ids=["s"]))
    assert ai._merge(p.data, extra, ["visit"], AT)["visit"]["opening_hours"] == schedule


def test_search_failure_codes_do_not_copy_provider_content() -> None:
    from json import JSONDecodeError

    assert ai._failure_code(JSONDecodeError("input", "private", 0)) == "invalid_json"
    assert ai._failure_code(ValueError("Unknown citation")) == "unverified_citation"
    assert ai._failure_code(ValueError("Unexpected visit hours")) == "invalid_visit_hours"
    assert ai._failure_code(ValueError("private response")) == "validation_failed"
    assert ai._failure_code(TimeoutError()) == "search_timeout"
    assert ai._failure_code(RuntimeError("private response")) == "outcome_unknown"


@pytest.mark.parametrize(
    ("score", "official", "branch", "applies"),
    [
        (1, True, True, False),
        (2, True, True, False),
        (3, True, True, True),
        (4, False, True, False),
        (5, True, False, False),
        (5, True, True, True),
    ],
)
def test_classification_gate(score: int, official: bool, branch: bool, applies: bool) -> None:
    item = dict(
        code="01040103",
        confidence=score,
        official=official,
        identity_match=branch,
        source_ids=["s"],
        applied=True,
    )
    assert bool(ai._override(ai._correct({}, item))) == applies
    assert ai._override(ai._correct({"locked_code": "01000000"}, item)) == "01000000"
    assert not ai._override(ai._correct({}, {**item, "source_ids": []}))


def test_branch_and_source_required_to_correct() -> None:
    from app.services.place_ai_scope import confirmed_classification

    data: ai.Doc = {
        "classification": {"source_ids": ["s"]},
        "sources": [{"id": "s", "url": "https://blog.example.org/", "title": "갤러리 본점"}],
    }
    dto = {"name": "갤러리 본점", "urls": {"homepage": "https://gallery.example.org/"}}
    assert confirmed_classification(data, dto) is None
    data["sources"][0].update(url="https://gallery.example.org/", title="갤러리 지점")
    assert confirmed_classification(data, dto) is None
    data["sources"][0].update(title="갤러리 본점의 전시")
    assert confirmed_classification(data, dto) == data["classification"]
