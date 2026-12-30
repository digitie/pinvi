"""OpenAPI 명세를 실제 동작에 맞춘다(공용 규약 M8, N1). 요청 처리에는 관여하지 않는다."""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, iter_route_contexts

#: `security` 한 줄. 한 사전 안의 방식은 모두 필요하고, 사전끼리는 하나만 맞으면 된다. 빈 사전은 없어도 된다는 뜻이다.
Security = list[dict[str, list[str]]]

SECURITY_SCHEMES: dict[str, dict[str, str]] = {
    "UserSession": {"type": "apiKey", "in": "cookie", "name": "pinvi_access"},
    "UserRefresh": {"type": "apiKey", "in": "cookie", "name": "pinvi_refresh"},
    "UserBearer": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"},
    "MapFuel": {"type": "apiKey", "in": "cookie", "name": "__Host-kt-fuel"},
    "MapEv": {"type": "apiKey", "in": "cookie", "name": "__Host-kt-ev"},
    "MapForest": {"type": "apiKey", "in": "cookie", "name": "__Host-kt-forest"},
    "MapAndroid": {"type": "http", "scheme": "bearer", "bearerFormat": "opaque"},
    "McpToken": {"type": "http", "scheme": "bearer"},
    "AdminProxySecret": {"type": "apiKey", "in": "header", "name": "X-Pinvi-Admin-Proxy-Secret"},
    "AdminAccount": {"type": "apiKey", "in": "header", "name": "X-Pinvi-Admin-Id"},
    "ResendSignature": {"type": "apiKey", "in": "header", "name": "svix-signature"},
}

USER: Security = [{"UserSession": []}, {"UserBearer": []}]
USER_REFRESH: Security = [{"UserRefresh": []}]
USER_LOGOUT: Security = [{"UserRefresh": []}, {"UserSession": []}, {}]
MOBILE_LOGOUT: Security = [{"UserBearer": []}, {}]
MAP_SESSION: Security = [{"MapFuel": []}, {"MapEv": []}, {"MapForest": []}, {"MapAndroid": []}]
MCP: Security = [{"McpToken": []}]
ADMIN: Security = [{"AdminProxySecret": [], "AdminAccount": []}]
ADMIN_WEB: Security = [{"AdminProxySecret": []}]
RESEND: Security = [{"ResendSignature": []}]

_ATTRIBUTE = "__openapi_security__"
#: 인증 방식으로 적은 값은 매개변수로 되풀이하지 않는다.
_CREDENTIAL_PARAMETERS = {
    ("header", "authorization"),
    ("cookie", "pinvi_access"),
    ("cookie", "pinvi_refresh"),
}
_VALIDATION_ERROR = "ValidationErrorResponse"


def declares_security[F: Callable[..., Any]](security: Security) -> Callable[[F], F]:
    """인증을 확인하는 의존성이나 라우트 함수에 명세의 `security`를 붙인다."""

    def mark(function: F) -> F:
        setattr(function, _ATTRIBUTE, security)
        return function

    return mark


def _calls(dependant: Dependant) -> Iterator[Callable[..., Any]]:
    if dependant.call is not None:
        yield dependant.call
    for child in dependant.dependencies:
        yield from _calls(child)


def _declare_security(app: FastAPI, schema: dict[str, Any]) -> None:
    for context in iter_route_contexts(app.routes):
        route = context.original_route
        path = context.path_format
        if not isinstance(route, APIRoute) or not context.include_in_schema or path is None:
            continue
        declared = [
            getattr(call, _ATTRIBUTE)
            for call in _calls(context.dependant)
            if hasattr(call, _ATTRIBUTE)
        ]
        if not declared:
            continue
        if any(item != declared[0] for item in declared):
            raise RuntimeError(f"인증 방식을 둘 이상 요구하는 경로: {path}")
        for method in context.methods or ():
            operation = schema["paths"][path][method.lower()]
            operation["security"] = declared[0]
            parameters = [
                item
                for item in operation.get("parameters", [])
                if (item["in"], item["name"].lower()) not in _CREDENTIAL_PARAMETERS
            ]
            if parameters:
                operation["parameters"] = parameters
            else:
                operation.pop("parameters", None)
    schemes = schema["components"].setdefault("securitySchemes", {})
    schemes.update(SECURITY_SCHEMES)


def _declare_validation_error(schema: dict[str, Any]) -> None:
    """자동으로 붙는 422를 `app.core.errors.validation_exception_handler`가 내는 모양으로 바꾼다."""
    models = schema["components"]["schemas"]
    models.pop("HTTPValidationError")
    models.pop("ValidationError")
    models[_VALIDATION_ERROR] = {
        "title": _VALIDATION_ERROR,
        "type": "object",
        "required": ["error"],
        "properties": {
            "error": {
                "type": "object",
                "required": ["code", "message", "details"],
                "properties": {
                    "code": {"type": "string", "const": "VALIDATION_ERROR"},
                    "message": {"type": "string"},
                    "details": {
                        "type": "object",
                        "required": ["errors"],
                        "properties": {
                            "errors": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "required": ["loc", "msg", "type"],
                                    "properties": {
                                        "loc": {
                                            "type": "array",
                                            "items": {
                                                "anyOf": [{"type": "string"}, {"type": "integer"}]
                                            },
                                        },
                                        "msg": {"type": "string"},
                                        "type": {"type": "string"},
                                    },
                                },
                            }
                        },
                    },
                },
            }
        },
    }
    automatic = "#/components/schemas/HTTPValidationError"
    for path in schema["paths"].values():
        for operation in path.values():
            for response in operation["responses"].values():
                body = response.get("content", {}).get("application/json", {}).get("schema", {})
                if body.get("$ref") == automatic:
                    body["$ref"] = f"#/components/schemas/{_VALIDATION_ERROR}"


def install_openapi(app: FastAPI) -> None:
    """`/openapi.json`과 커밋한 명세가 같은 내용을 내게 한다."""
    generate = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            schema = generate()
            _declare_validation_error(schema)
            _declare_security(app, schema)
        return generate()

    app.openapi = openapi  # type: ignore[method-assign]
