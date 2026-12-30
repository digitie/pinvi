"""선택 실행: pytest tests/integration/map_auth_chromium.py (Playwright와 Chromium 필요).

한 Chromium 컨텍스트에서 세 HTTPS 출처의 쿠키 저장·전송·폐기를 관찰한다.
브라우저 요청은 네트워크로 보내지 않고 원래 헤더와 본문을 ASGI 앱에 전달한다.
"""

import os
import secrets
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from app.core.config import settings
from tests.integration import test_map_auth as flow
from tests.integration._map_auth_db import _map_cluster, _map_databases  # noqa: F401

google = flow.google
profile = flow.profile


async def test_one_browser_three_hosts(
    google: dict[str, str], client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from playwright.async_api import async_playwright

    from app.main import app

    monkeypatch.setattr(settings, "pinvi_rate_limit_backend", "postgres")
    transport = httpx.ASGITransport(app=app)
    observed: list[tuple[str, str, list[str]]] = []

    async def dispatch(route: Any) -> None:
        request = route.request
        parsed = urlsplit(request.url)
        host = f"{parsed.scheme}://{parsed.netloc}"
        if host not in flow.ORIGINS.values():
            await route.abort()
            return
        if parsed.path == "/":
            await route.fulfill(
                content_type="text/html", body="<!doctype html><title>인증 시험</title>"
            )
            return
        headers = await request.all_headers()
        names = [part.split("=", 1)[0] for part in headers.get("cookie", "").split("; ") if part]
        observed.append((host, parsed.path, names))
        incoming = httpx.Request(
            request.method, request.url, headers=headers, content=request.post_data_buffer
        )
        response = await transport.handle_async_request(incoming)
        await route.fulfill(
            status=response.status_code, headers=dict(response.headers), body=await response.aread()
        )

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(executable_path=os.getenv("PINVI_TEST_CHROMIUM"))
        try:
            context = await browser.new_context(service_workers="block")
            await context.route("**/*", dispatch)
            pages = {}

            async def call(name: str, path: str, body: dict[str, Any] | None = None) -> list[Any]:
                return await pages[name].evaluate(
                    """async ([url, body]) => {
                        const r = await fetch(url, body === null ? {} : {
                            method: "POST", headers: {"Content-Type":"application/json"},
                            body: JSON.stringify(body)
                        });
                        return [r.status, await r.json().catch(() => null)];
                    }""",
                    [f"/map-auth/{name}/{path}", body],
                )

            for name, site in flow.ORIGINS.items():
                page = pages[name] = await context.new_page()
                await page.goto(site + "/")
                assert await call(name, "session") == [401, None]
                remember = name != "ev"
                verifier = secrets.token_urlsafe(32)
                status, result = await call(
                    name, "start", {"remember_me": remember, "code_challenge": flow.proof(verifier)}
                )
                assert status == 200
                auth = urlsplit(result["authorize_url"])
                assert (auth.scheme, auth.netloc) == ("https", "accounts.google.com")
                query = parse_qs(auth.query)
                assert query["redirect_uri"] == [flow.CALLBACK]
                # 승인된 외부 응답을 대신한다. 실제 Google 주소로 이동하지 않는다.
                code = secrets.token_urlsafe(32)
                google[code] = query["code_challenge"][0]
                # Playwright는 303 뒤의 요청을 가로채지 않는다. 실제 응답의 목적지만 브라우저로 연다.
                assert not await context.cookies(flow.API)
                callback = await client.get(
                    flow.CALLBACK, params={"state": query["state"][0], "code": code}
                )
                assert callback.status_code == 303 and "set-cookie" not in callback.headers
                destination = callback.headers["location"]
                assert destination.startswith(site + "/#map_code=")
                await page.goto(destination)
                assert page.url.startswith(site + "/#map_code=")
                grant = parse_qs(urlsplit(page.url).fragment)["map_code"][0]
                await page.evaluate("history.replaceState(null, '', '/')")
                assert await call(name, "exchange", {"code": grant, "code_verifier": verifier}) == [
                    200,
                    {"authenticated": True, "remember_me": remember},
                ]
                assert not await page.evaluate("document.cookie")
                cookies = await context.cookies(site)
                assert len(cookies) == 1
                cookie = cookies[0]
                assert (
                    cookie["name"] == f"__Host-kt-{name}"
                    and cookie["domain"] == urlsplit(site).hostname
                )
                assert cookie["secure"] and cookie["httpOnly"] and cookie["sameSite"] == "Lax"
                assert (cookie["expires"] > 0) == remember
                await page.reload()
                assert await call(name, "check") == [204, None]
            assert not await context.cookies(flow.API)
            for name in flow.ORIGINS:
                assert await call(name, "session") == [
                    200,
                    {"authenticated": True, "remember_me": name != "ev"},
                ]
            for name, other in [("fuel", "forest"), ("forest", "ev"), ("ev", None)]:
                assert await call(name, "logout", {}) == [204, None]
                assert not await context.cookies(flow.ORIGINS[name])
                assert await call(name, "session") == [401, None]
                if other:
                    assert await call(other, "check") == [204, None]
            assert not await context.cookies()
            assert {host for host, _, names in observed if names} == set(flow.ORIGINS.values())
            for host, path, names in observed:
                if names:
                    assert host == flow.ORIGINS[path.split("/")[2]]
                    assert names == [f"__Host-kt-{path.split('/')[2]}"]
        finally:
            await browser.close()
