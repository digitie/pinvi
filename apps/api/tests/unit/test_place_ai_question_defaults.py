"""미분류와 분류별 기본 질문, 상속 순서와 관리자 표시를 대조한다."""

import pytest
from fastapi import HTTPException

from app.services import place_ai_questions as questions


def test_default_questions_and_catalog_follow_each_category_path() -> None:
    library = questions._library({})
    catalog = {row["code"]: row["state"] for row in questions._catalog({})}
    assert catalog.keys() == questions.CATEGORIES.keys()
    assert [q.id for q in library[questions.UNKNOWN]] == ["q00"]
    for code, category in questions.CATEGORIES.items():
        prefix = code[: 2 * category.depth] if category.depth else "00"
        expected = list(library[category.parent_code]) if category.parent_code else []
        if prefix in questions._SPECIAL:
            expected.append(questions.Question(id="q" + prefix, text=questions._SPECIAL[prefix]))
        assert library[code] == expected, code
        inherited = category.parent_code is not None and prefix not in questions._SPECIAL
        assert catalog[code] == ("inherited" if inherited else "default"), code


def test_inherit_skips_own_question_and_preserves_parent_order() -> None:
    configs = {
        "01010000": {"order": ["q0101", "q01"]},
        "01010200": {"mode": "inherit"},
    }
    library = questions._library(configs)
    assert [q.id for q in library["01010200"]] == ["q0101", "q01"]
    catalog = {row["code"]: row["state"] for row in questions._catalog(configs)}
    assert catalog["01010000"] == "custom"
    assert catalog["01010200"] == "inherited"


def test_unknown_scope_uses_unclassified_prompt_but_cannot_be_edited() -> None:
    library = questions._library({})
    assert questions._prompt(library, "99000000", 1) == questions._prompt(library, None, 1)
    assert questions._SPECIAL["00"] in questions._prompt(library, None, 1)
    with pytest.raises(HTTPException) as raised:
        questions._parent("99000000")
    assert raised.value.status_code == 422
