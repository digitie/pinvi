"""Do not inherit PinVi browser CORS or echo validation/provider errors."""

from starlette.datastructures import Headers, MutableHeaders, QueryParams
from starlette.responses import Response
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.map_credentials import Denied


def map_request(scope: Scope) -> bool:
    path: str = scope["path"]
    if path.startswith("/map-auth/"):
        return True
    if path.startswith("/auth/oauth/") and path.rstrip("/").endswith("/callback"):
        query = QueryParams(scope.get("query_string", b""))
        return any(value.startswith("map.") for value in query.getlist("state"))
    return False


async def serve(app: ASGIApp, scope: Scope, receive: Receive, send: Send) -> None:
    started = False
    failed = False

    async def private(message: Message) -> None:
        nonlocal started, failed
        if message["type"] == "http.response.start":
            started = True
            headers = MutableHeaders(scope=message)
            headers["cache-control"] = "no-store"
            headers["referrer-policy"] = "no-referrer"
            if message["status"] >= 400:
                failed = True
                headers["content-length"] = "0"
                del headers["content-type"]
        if failed and message["type"] == "http.response.body":
            message = {**message, "body": b""}
        await send(message)

    try:
        if scope["method"] == "OPTIONS":
            await Response(status_code=204)(scope, receive, private)
            return
        if scope["path"].endswith("/"):
            raise Denied
        if scope["method"] == "POST":
            types = Headers(scope=scope).getlist("content-type")
            if len(types) != 1 or types[0].split(";")[0].lower().strip() != "application/json":
                raise Denied
        await app(scope, receive, private)
        return
    except Denied:
        status = 401
    except Exception:
        # No exception text, request body, authorization URL or SQL parameters in logs.
        status = 503
    if not started:
        await Response(status_code=status)(scope, receive, private)
