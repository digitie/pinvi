"""Viewport bbox 파싱 + 지도 zoom 범위 — `/features/in-bounds`와 `/weather/markers-in-bounds`
공용(T-368).

`bbox`/`zoom` 파라미터 셰입은 두 endpoint가 동일하다("현재 지도 화면"이라는 같은
개념을 가리키므로) — 파싱과 범위 상수를 여기 하나로 둔다.
"""

from __future__ import annotations

import math
from typing import Annotated

from fastapi import Depends, HTTPException, Query, status
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError

from app.schemas.feature import BBox

#: 지도 zoom 유효 범위 — 프론트 `clampZoom`(`apps/web/lib/featureBounds.ts`)과 정합.
MIN_ZOOM: int = 5
MAX_ZOOM: int = 19


def parse_bbox(bbox_str: str) -> BBox:
    """`min_lon,min_lat,max_lon,max_lat` → `BBox`."""
    nums = parse_bbox_numbers(bbox_str)
    if nums[0] > nums[2] or nums[1] > nums[3]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "VALIDATION_ERROR", "message": "bbox 최솟값이 최댓값보다 큽니다."},
        )
    try:
        return BBox(lng_min=nums[0], lat_min=nums[1], lng_max=nums[2], lat_max=nums[3])
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "VALIDATION_ERROR", "message": "bbox 좌표가 허용 범위를 벗어났습니다."},
        ) from exc


def parse_bbox_numbers(bbox_str: str) -> tuple[float, float, float, float]:
    """`min_lon,min_lat,max_lon,max_lat` → 유한한 float 4개(형식 오류는 400). 범위 검사는 호출부 몫."""
    parts = bbox_str.split(",")
    if len(parts) != 4:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "VALIDATION_ERROR",
                "message": "bbox 는 'min_lon,min_lat,max_lon,max_lat' 형식이어야 합니다.",
            },
        )
    try:
        nums = [float(p) for p in parts]
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "VALIDATION_ERROR", "message": "bbox 숫자 변환 실패."},
        ) from exc
    if not all(math.isfinite(n) for n in nums):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "VALIDATION_ERROR", "message": "bbox 값은 유한한 숫자여야 합니다."},
        )
    return (nums[0], nums[1], nums[2], nums[3])


_EdgeLon = Annotated[float | None, Query(description="지도 범위 경도. 네 값을 함께 보낸다.")]
_EdgeLat = Annotated[float | None, Query(description="지도 범위 위도. 네 값을 함께 보낸다.")]


def optional_viewport(
    bbox: Annotated[
        str | None,
        Query(
            max_length=100,
            description="min_lon,min_lat,max_lon,max_lat. 네 값을 따로 보내면 쓰지 않는다.",
        ),
    ] = None,
    min_lon: _EdgeLon = None,
    min_lat: _EdgeLat = None,
    max_lon: _EdgeLon = None,
    max_lat: _EdgeLat = None,
) -> str | None:
    """`bbox` 하나 또는 `min_lon`·`min_lat`·`max_lon`·`max_lat` 네 값을 같은 문자열로 모은다."""
    edges = (min_lon, min_lat, max_lon, max_lat)
    given = [edge for edge in edges if edge is not None]
    if not given:
        return bbox
    if bbox is not None:
        message = "bbox와 min_lon/min_lat/max_lon/max_lat는 함께 보낼 수 없습니다."
    elif len(given) != 4:
        message = "min_lon/min_lat/max_lon/max_lat는 모두 함께 보내야 합니다."
    else:
        return ",".join(repr(edge) for edge in given)
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={"code": "VALIDATION_ERROR", "message": message},
    )


def required_viewport(bbox: Annotated[str | None, Depends(optional_viewport)]) -> str:
    if bbox is None:
        raise RequestValidationError(
            [{"type": "missing", "loc": ("query", "bbox"), "msg": "Field required", "input": None}]
        )
    return bbox


ViewportQuery = Annotated[str, Depends(required_viewport)]
OptionalViewportQuery = Annotated[str | None, Depends(optional_viewport)]
