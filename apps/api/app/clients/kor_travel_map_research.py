"""여행과 분리된 Map 조사 접수. 공개 장소 참조 한 개만 서비스 자격으로 보낸다."""

import asyncio
import json
import re
from typing import Literal

import httpx

from app.core.feature_alias_contract import parse_canonical_feature_uuid

Outcome = Literal["accepted", "retry", "failed"]


def valid_reference(value: str) -> bool:
    # POI의 feature_id는 클라이언트 자유 입력이다. 경로 조각·쿼리·외부 장소 키를 거부한다.
    if re.fullmatch(r"f_(?:[0-9]{10}|global)_p_[0-9a-f]{16}", value):
        return True
    try:
        parse_canonical_feature_uuid(value)
    except ValueError:
        return False
    return True


def _unique_object(pairs: list[tuple[str, object]]) -> dict[str, object]:
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("중복 JSON 키")
    return obj


async def _valid_ticket(response: httpx.Response, ref: str) -> bool:
    if response.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        return False
    if response.headers.get("content-encoding", "identity").lower() != "identity":
        return False
    body = bytearray()
    async for chunk in response.aiter_bytes():
        if len(body) + len(chunk) > 8192:
            return False
        body.extend(chunk)
    try:
        envelope = json.loads(body.decode("utf-8"), object_pairs_hook=_unique_object)
        data = envelope["data"]
        fid = data["feature_id"]
        parse_canonical_feature_uuid(fid)
        return (
            (ref == fid or ref.startswith("f_"))
            and data["status"] in ("queued", "running", "completed", "failed")
            and type(data["revision"]) is int
            and data["revision"] > 0
            and isinstance(envelope["meta"], dict)
        )
    except (KeyError, TypeError, ValueError, RecursionError):
        return False


class MapResearchClient:
    def __init__(self, http: httpx.AsyncClient, *, token: str) -> None:
        origin = http.base_url
        if (
            not re.fullmatch(r"[!-~]{32,512}", token)
            or origin.scheme not in {"https", "http"}
            or not origin.host
            or origin.userinfo
            or origin.raw_path != b"/"
            or origin.fragment
        ):
            raise ValueError("Map 조사 서비스 설정 오류")
        self._http = http
        self._token = token

    async def submit(self, feature_id: str) -> Outcome:
        if not valid_reference(feature_id):
            return "failed"
        # 공유 API 클라이언트의 쿠키나 요청 추적 헤더를 물려받지 않는다.
        request = httpx.Request(
            "POST",
            self._http.base_url.join(f"/v1/service/features/{feature_id}/ai-research"),
            headers={"X-Kor-Travel-Map-Service-Token": self._token},
        )
        try:
            async with asyncio.timeout(10):
                response = await self._http.send(
                    request, stream=True, follow_redirects=False, auth=None
                )
                try:
                    status = response.status_code
                    if status == 202:
                        return "accepted" if await _valid_ticket(response, feature_id) else "retry"
                finally:
                    await response.aclose()
        except (httpx.HTTPError, TimeoutError):
            return "retry"
        if 200 <= status < 300 or status in (408, 425, 429) or status >= 500:
            return "retry"
        return "failed"
