"""장소 공개본과 검토 후보. 편집 이력과 감사 기록을 함께 저장한다."""

from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.api.v1.admin.ops_proxy import parse_request_id
from app.core.config import settings
from app.core.deps import DbSession
from app.core.rbac import AdminActor, require_role
from app.schemas.envelope import Envelope
from app.services import place_ai
from app.services import place_ai_questions as questions
from app.services.admin_audit import append_admin_audit

router = APIRouter(prefix="/admin/ai-places", tags=["admin"])
Reviewer = Annotated[AdminActor, Depends(require_role("admin", "operator"))]
QuestionAdmin = Annotated[AdminActor, Depends(require_role("admin"))]


@router.get("/questions")
async def get_questions(
    db: DbSession, _actor: QuestionAdmin, scope: str = questions.COMMON
) -> Envelope[dict[str, Any]]:
    return Envelope.of(await questions.read_questions(db, scope))


@router.post("/questions/{scope}/preview")
async def preview_questions(
    scope: str, body: questions.Change, db: DbSession, actor: QuestionAdmin
) -> Envelope[dict[str, Any]]:
    return Envelope.of(await questions.apply_change(db, scope, body, actor.username, preview=True))


@router.post("/questions/{scope}")
async def update_questions(
    scope: str, body: questions.Change, db: DbSession, actor: QuestionAdmin, request: Request
) -> Envelope[dict[str, Any]]:
    result = await questions.apply_change(db, scope, body, actor.username)
    await append_admin_audit(
        db,
        actor_user_id=actor.admin_id,
        action=f"place_ai.questions.{body.action}",
        resource_type="place_ai_questions",
        resource_id=scope,
        before_state={"revision": body.revision},
        after_state=result,
        access_reason=body.reason,
        target_pii_fields=[],
        ip_hash_input=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent"),
        request_id=parse_request_id(request.headers.get("x-request-id")),
    )
    await db.commit()
    return Envelope.of(result)


class Action(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    revision: int = Field(ge=0)
    action: Literal[
        "refresh",
        "publish",
        "edit",
        "hide",
        "show",
        "restore",
        "reject",
        "lock_classification",
        "unlock_classification",
        "undo_classification",
    ]
    reason: str = Field(min_length=1, max_length=500)
    code: str | None = None
    fields: list[str] | None = Field(None, max_length=12)
    data: dict[str, Any] | None = None
    restore_revision: int | None = Field(None, ge=0)

    @model_validator(mode="after")
    def check_code(self) -> Action:
        if self.action == "lock_classification":
            if self.code not in questions.CATEGORIES:
                raise ValueError("고정할 Common 코드를 선택하세요.")
        elif self.code is not None:
            raise ValueError("분류 고정에만 코드를 지정하세요.")
        return self


def _allowed(actor: AdminActor, row: dict[str, Any] | None = None) -> list[str]:
    actions = ["reject", "hide"]
    if "admin" in actor.roles:
        actions.extend(
            [
                "publish",
                "restore",
                "edit",
                "show",
                "lock_classification",
            ]
        )
        if row is None or row.get("locked_code"):
            actions.append("unlock_classification")
        if row is None or (row.get("can_undo_classification") and not row.get("locked_code")):
            actions.append("undo_classification")
        if (
            not (row and row.get("is_private"))
            and settings.place_ai_enabled
            and settings.place_ai_api_key
        ):
            actions.append("refresh")
    return actions


@router.get("")
async def list_places(
    db: DbSession,
    _actor: Reviewer,
    q: str = Query("", max_length=200),
    status: str = Query("", max_length=16),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    poi_id: UUID | None = None,
) -> Envelope[dict[str, Any]]:
    data = await place_ai.admin_list(db, q, status, limit, offset, poi_id=poi_id)
    data["can_manage_questions"] = "admin" in _actor.roles
    for item in data["items"]:
        item["allowed_actions"] = _allowed(_actor, item)
    return Envelope.of(data)


@router.post("/{feature_id}/action")
async def review_place(
    feature_id: str, body: Action, actor: Reviewer, db: DbSession, request: Request
) -> Envelope[dict[str, Any]]:
    if body.action not in _allowed(actor):
        raise HTTPException(403, "Action unavailable")
    rid = parse_request_id(request.headers.get("x-request-id"))
    row = await place_ai.admin_action(
        db, feature_id, actor.admin_id, **body.model_dump(exclude_none=True)
    )
    await append_admin_audit(
        db,
        actor_user_id=actor.admin_id,
        action=f"place_ai.{body.action}",
        resource_type="place_ai",
        resource_id=feature_id,
        before_state={"revision": body.revision},
        after_state={
            "revision": row["revision"],
            "effective_code": row.get("effective_code"),
            "locked_code": row.get("locked_code"),
        },
        access_reason=body.reason,
        target_pii_fields=[],
        ip_hash_input=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent"),
        request_id=rid,
    )
    await db.commit()
    row["allowed_actions"] = _allowed(actor, row)
    return Envelope.of(row)
