"""KST 시간 헬퍼.

DB는 UTC `timestamptz` 저장, 응용 변환은 KST. `docs/conventions/coding-style.md` §2.10.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

KST = ZoneInfo("Asia/Seoul")

# 날짜(기본·확장·주 표기) 뒤 구분자 하나, 그다음 24시. fromisoformat은 아무 글자나 구분자로 받는다.
_HOUR_24 = re.compile(r"[0-9]{4}-?(?:[0-9]{2}-?[0-9]{2}|W[0-9]{2}(?:-?[1-7])?).24", re.DOTALL)


def parse_iso_datetime(value: str) -> datetime:
    """`datetime.fromisoformat`과 같지만 24시를 `ValueError`로 거부한다.

    Python 3.14는 `24:00:00`을 다음 날 0시로 바꿔 받아들인다. 밖에서 받은 시각이 원문과 다른 날짜로 조용히 바뀌지
    않게 한다.
    """
    if _HOUR_24.match(value):
        raise ValueError(f"시는 0에서 23까지다: {value!r}")
    return datetime.fromisoformat(value)


def kst_now() -> datetime:
    return datetime.now(tz=KST)


def utc_now() -> datetime:
    return datetime.now(tz=UTC)
