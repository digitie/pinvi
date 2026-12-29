# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
from copy import deepcopy

import pytest

from app.services.place_ai_provider import _supported_facts, sanitize_fields, validate_result

SOURCE = {"id": "s", "title": "지점 안내", "url": "https://example.org/store"}
CITED = {"source_ids": ["s"]}
MISPLACED = (
    "공식 지점 안내 운영시간 06:00~21:00. 한국관광공사 안내는 07:00~21:00, 마지막 입장 "
    "20:00로 표기해 운영 시작 시각에 자료 차이가 있으므로 방문 당일 공식 안내 확인 권장."
)


def test_clean_before_storage_without_losing_supported_fields():
    visit = {**CITED, "admission": MISPLACED, "parking": "무료 주차", "last_order": ["17시"]}
    result = _supported_facts(
        {"confidence": 1, "sources": [SOURCE], "visit": visit},
        ["visit"],
        "general",
        {SOURCE["url"]},
        None,
    )
    assert result["confidence"] == 1
    assert result["visit"]["parking"] == "무료 주차"
    assert result["visit"]["admission"] is None
    assert result["visit"]["last_order"] is None
    assert result["visit"]["last_entry"] is None
    assert result["visit"]["source_ids"] == ["s"]


@pytest.mark.parametrize(
    "key,wrong,right",
    [
        ("hours", "전화 02-1234-5678", "연중 개방으로 안내됨."),
        ("admission", "아메리카노 4,500원", "커피 포함 입장권 1만원"),
        ("hours", "주차 가능 09:00~18:00", "평일 10:00~18:00"),
        ("hours", "브레이크타임 14:00~15:00", "09:00~18:00"),
        ("closed_days", "10:00~18:00", "월·화"),
        ("closed_days", "전화 02-1234-5678", "연중 개방으로 안내됨."),
        ("parking", "주차 정보 없음", "건물 뒤편 이용 가능"),
        ("admission", "주차료 1시간 2,000원", "지역 주민 50% 할인"),
        ("admission", MISPLACED, "성인 12,000원, 어린이 무료"),
        ("admission", "주차 2시간 무료", "무료"),
        ("admission", "공식 홈페이지 확인 필요", "오후 6시 이후 5천 원"),
        ("closed_days", "매일 09:00~18:00", "매월 첫째 월요일"),
        ("closed_days", "성인 5,000원", "연중무휴"),
        ("break_time", "영업시간 09:00~18:00", "평일 14:00~15:30"),
        ("last_order", "입장 마감 20시", "영업 종료 30분 전"),
        ("last_order", "매일 06:00~21:00", "20:30"),
        ("last_entry", "라스트 오더 20시", "폐관 1시간 전"),
        ("last_entry", "매표 마감 17:00", "주말 17:30"),
        ("parking", "주차 정보 없음", "건물 뒤 10대 가능"),
        ("parking", "입장료 1만원", "지하 주차장 1시간 무료"),
        ("parking", "09:00~18:00", "주차 불가"),
        ("hours", "마지막 주문 20시", "매일 24시간 영업"),
        ("hours", "성인 5,000원", "09:00~18:00"),
        ("opening_hours", {"periods": []}, None),
    ],
)
def test_visit_field(key, wrong, right):
    visit = {**CITED, key: wrong}
    assert sanitize_fields({"visit": visit})["visit"] == {**CITED, key: None}
    visit[key] = right
    assert sanitize_fields({"visit": visit})["visit"] == visit


def test_saved_menu_and_scoped_notes_stay_consistent():
    menu = {**CITED, "featured": True}
    note = {**CITED, "text": "덜 맵게 주문 가능"}
    data = {
        "confidence": 1,
        "category": "restaurant",
        "checked_at": "2026-12-29T00:00:00Z",
        "sources": [SOURCE],
        "menus": [
            {**menu, "id": "m1", "name": "영업시간 09:00~18:00"},
            {**menu, "id": "m2", "name": "칼국수", "price_krw": "8,000원"},
            {**menu, "id": "m3", "name": "보리차", "price_krw": 0},
            {**menu, "id": "m4", "name": "미확인"},
            {**menu, "id": "m5", "name": "5,000원"},
            {**menu, "id": "m6", "name": "02-000-0000"},
        ],
        "tips": [{**CITED, "text": "정보 없음"}, note],
        "family": [{**note, "menu_id": "m1"}, {**note, "menu_id": "m2"}, note],
    }
    before = deepcopy(data)
    cleaned = sanitize_fields(data)
    assert data == before
    assert sanitize_fields(cleaned) == cleaned
    assert validate_result(cleaned)["confidence"] == 1
    assert [(m["name"], m["price_krw"]) for m in cleaned["menus"]] == [
        ("칼국수", None),
        ("보리차", 0),
    ]
    assert cleaned["tips"] == [note]
    assert cleaned["family"] == data["family"][1:]


def test_exhibition_admission_does_not_discard_exhibition():
    show = {**CITED, "title": "회고전", "admission": MISPLACED}
    assert sanitize_fields({"exhibitions": [show]})["exhibitions"] == [{**show, "admission": None}]


def test_classification_not_a_public_source_or_substitute_for_facts():
    from app.services.place_ai_provider import public_fields

    data = {"confidence": 5, "sources": [SOURCE], "visit": {**CITED, "admission": MISPLACED}}
    with pytest.raises(ValueError, match="No supported facts"):
        _supported_facts(data, ["visit"], "general", {SOURCE["url"]}, None)
    data["classification"] = {**CITED}
    clean = public_fields(data)
    assert not clean["sources"] and "classification" not in clean
    assert data["sources"] and "classification" in data
    assert not sanitize_fields({"menus": [{**CITED, "name": "비빔밥 9,000원"}]})["menus"]
