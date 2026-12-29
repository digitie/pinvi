# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""Map 공개 장소 보강 전용 쓰기 클라이언트."""

import asyncio
import json
import re
from typing import Any

import httpx

from app.core.feature_alias_contract import parse_canonical_feature_uuid


class MapEnrichmentRejected(Exception):
    """같은 판을 재전송해도 해소되지 않는 요청 검증 오류."""


class MapEnrichmentClient:
    def __init__(self, http: httpx.AsyncClient, *, token: str) -> None:
        origin = http.base_url
        if (
            not re.fullmatch(r"[!-~]{32,512}", token)
            or origin.scheme not in {"http", "https"}
            or not origin.host
            or origin.userinfo
            or origin.raw_path != b"/"
            or origin.fragment
        ):
            raise ValueError("Map 장소 보강 서비스 설정 오류")
        self._http = http
        self._token = token

    async def put(
        self,
        feature_id: str,
        revision: int,
        category_code: str | None,
        data: dict[str, Any] | None,
    ) -> bool:
        parse_canonical_feature_uuid(feature_id)
        request = httpx.Request(
            "PUT",
            self._http.base_url.join(f"/v1/service/features/{feature_id}/pinvi-enrichment"),
            headers={"X-Kor-Travel-Map-Service-Token": self._token},
            json={"revision": revision, "category_code": category_code, "data": data},
        )
        async with asyncio.timeout(10):
            response = await self._http.send(
                request, stream=True, follow_redirects=False, auth=None
            )
            try:
                if response.status_code in (413, 422):
                    raise MapEnrichmentRejected(response.status_code)
                if (
                    response.status_code != 200
                    or response.headers.get("content-type", "").split(";")[0].strip().lower()
                    != "application/json"
                    or response.headers.get("content-encoding", "identity").lower() != "identity"
                ):
                    return False
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(body) + len(chunk) > 8192:
                        return False
                    body.extend(chunk)
            finally:
                await response.aclose()
        try:
            receipt = json.loads(body)["data"]
            return (
                receipt["feature_id"] == feature_id
                and type(receipt["revision"]) is int
                and receipt["revision"] >= revision
            )
        except KeyError, ValueError, TypeError:
            return False
