# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""장소 조사 결과에서 다른 항목의 값이 섞였는지 판별한다."""

import re

_FEE = r"무료|유료|무상|(?:요금|입장료|관람료|이용료)(?:없음|별도)|[₩￦]\d|\d[천만]?원|krw\d|%할인|반값|별도요금"
_CLOCK = r"(?<!\d)(?:(?:[01]?\d|2[0-3])(?::[0-5]\d|시(?!간))|24:00)"
_OPEN = r"(?:운영|영업|개장|관람|이용)시간"
_CLOSED = r"휴무|휴관|휴점|휴업|무휴|연중개방|상시개방|쉬는날|정기휴일"
_BREAK = r"브레이크|휴게시간|준비시간|쉬는시간"
_ORDER = r"라스트오더|마지막주문|주문마감|최종주문|lastorder"
_ENTRY = r"마지막입장|입장마감|최종입장|입장종료|입장제한"
_PARK = r"주차|발렛|입차|출차|차량진입"


def matches_field(field: str, value: str) -> bool:
    text = "".join(value.lower().split())
    if re.fullmatch(
        r"[-.?]+|null|unknown|n/?a|(?:대표메뉴|메뉴|주차|예약|입장료|휴무일)?"
        r"(?:미확인|미정|정보없음|해당없음|확인(?:불가|필요)|자료없음)[.]?",
        text,
    ) or re.search(r"https?://|www\.", text):
        return False
    if field in ("admission", "hours", "last_order", "last_entry", "break_time") and re.search(
        r"(?:전화|문의|연락처|tel)[:\uff1a]?0|0\d{1,2}[-.]\d{3,4}[-.]\d{4}", text
    ):
        return False
    if field == "admission":
        if re.search(
            r"메뉴|아메리카노|라떼|음료|커피|비빔밥|국밥|상품가|판매가|기념품", text
        ) and not re.search(r"관람료|입장료|입장권|이용권|체험비|이용료", text):
            return False
        if re.search(rf"{_OPEN}|주차(료|비|요금)|{_CLOCK}[-~]\d", text):
            return False
        return bool(re.search(_FEE, text)) and (
            not re.search(_PARK, text) or bool(re.search(r"입장료|관람료|입장권|이용권", text))
        )
    if field == "parking":
        return bool(
            re.search(_PARK, text)
            or re.search(
                r"건물(뒤편|뒷편|옆)|공영|노상|지하\d+층|\d+대|\d+분당|(?:시간|분)무료", text
            )
            or re.fullmatch(r"가능|불가|불가능|없음|유료|무료|전용", text)
        )
    if field == "closed_days":
        return bool(
            re.search(_CLOSED, text)
            or (
                not re.search(rf"{_CLOCK}|{_FEE}|{_PARK}", text)
                and re.search(
                    r"[월화수목금토일][·,ㆍ][월화수목금토일]|[월화수목금토일]요일|매주[월화수목금토일]|공휴일|명절|설날|추석|없음|\d+일",
                    text,
                )
            )
        )
    if field == "name":
        return not re.search(
            rf"{_CLOCK}|{_OPEN}|{_CLOSED}|{_BREAK}|{_ORDER}|{_ENTRY}|{_PARK}|입장료|관람료|예약문의|전화문의"
            r"|\d[천만]?원(?:$|[(/])|0\d{1,2}-\d{3,4}-\d{4}",
            text,
        ) and not re.fullmatch(
            r"(?:대표)?메뉴(?:판|미확인)?|없음|무료|유료|가격문의|[₩￦]?[\d,]+[천만]?원?", text
        )
    if field == "hours":
        return bool(
            re.search(rf"{_OPEN}|연중개방|상시개방|24시간|\d[-~]\d|{_CLOCK}", text)
        ) and not re.search(rf"{_ORDER}|{_ENTRY}|{_BREAK}|{_PARK}", text)
    if field not in ("break_time", "last_entry", "last_order"):
        return True
    if re.search(rf"{_FEE}|{_PARK}|{_CLOSED}", text):
        return False
    if field == "break_time":
        return not re.search(rf"{_OPEN}|{_ORDER}|{_ENTRY}", text) and bool(
            re.search(_CLOCK, text) or re.fullmatch(rf"(?:{_BREAK})?없음", text)
        )
    other = _ORDER if field == "last_entry" else _ENTRY
    if re.search(rf"{other}|{_BREAK}|매표마감|매표종료|{_CLOCK}[-~\uff5e\u2013]\d", text):
        return False
    if re.search(r"\d+(?:시간|분)전", text):
        return True
    return bool(re.search(_CLOCK, text)) and not re.search(rf"{_OPEN}|폐관|폐장|영업종료", text)
