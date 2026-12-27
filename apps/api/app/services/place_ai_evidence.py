"""Collect tool-supplied web evidence even when the answer is JSON without annotations."""

import json
from typing import Any

import httpx


def source_urls(payload: dict[str, Any]) -> set[str]:
    if payload.get("status") != "completed" or payload.get("error"):
        return set()
    urls = set()
    for item in payload.get("output", []):
        if item.get("type") != "web_search_call":
            continue
        if item.get("status") != "completed" or item.get("error"):
            continue
        for entry in item.get("action", {}).get("sources", []):
            if entry.get("type") == "url" and isinstance(entry.get("url"), str):
                urls.add(entry["url"])
    return urls


class EvidenceTransport(httpx.AsyncBaseTransport):
    """Single-use transport. Preserve Common's request limits and bounded response reader."""

    def __init__(self, inner: httpx.AsyncBaseTransport | None = None) -> None:
        self.inner = inner
        self.urls: set[str] = set()

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        if str(request.url) != "https://api.openai.com/v1/responses" or request.method != "POST":
            raise ValueError("Unexpected endpoint")
        payload = json.loads(request.content)
        payload["include"] = ["web_search_call.action.sources"]
        payload["reasoning"] = {"effort": "low"}
        headers = request.headers.copy()
        headers.pop("content-length", None)
        enriched = httpx.Request(
            "POST", request.url, headers=headers, json=payload, extensions=request.extensions
        )
        if self.inner is None:
            self.inner = httpx.AsyncHTTPTransport(trust_env=False)
        response = await self.inner.handle_async_request(enriched)
        if response.status_code != 200:
            return response
        try:
            body = bytearray()
            async for chunk in response.aiter_bytes(chunk_size=16384):
                if len(body) + len(chunk) > 1024 * 1024:
                    raise ValueError("Response too large")
                body.extend(chunk)
            self.urls = source_urls(json.loads(body))
            return httpx.Response(
                200, content=bytes(body), headers={"content-type": "application/json"}
            )
        finally:
            await response.aclose()

    async def aclose(self) -> None:
        if self.inner:
            await self.inner.aclose()
