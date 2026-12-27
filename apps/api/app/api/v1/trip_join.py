"""여행 동행 초대 링크 관리와 참여."""

import uuid

from fastapi import APIRouter, HTTPException, Request, Response

from app.core.deps import CurrentUserId, DbSession, get_current_user_id
from app.schemas.envelope import Envelope
from app.schemas.trip_join import (
    JoinDecision,
    JoinInviteCreated,
    JoinInviteInput,
    JoinInvites,
    JoinMutation,
    JoinPreview,
    JoinToken,
)
from app.services import trip_join

router = APIRouter(prefix="/trips/{trip_id}", tags=["trips"])


@router.post("/join-invites", status_code=201)
async def create_join_invite(
    trip_id: uuid.UUID,
    body: JoinInviteInput,
    current_user_id: CurrentUserId,
    db: DbSession,
    response: Response,
) -> Envelope[JoinInviteCreated]:
    response.headers["Cache-Control"] = "no-store"
    return Envelope.of(await trip_join.create_invite(db, trip_id, uuid.UUID(current_user_id), body))


@router.get("/join-invites")
async def list_join_invites(
    trip_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    response: Response,
) -> Envelope[JoinInvites]:
    response.headers["Cache-Control"] = "no-store"
    return Envelope.of(await trip_join.list_invites(db, trip_id, uuid.UUID(current_user_id)))


@router.delete("/join-invites/{invite_id}", status_code=204)
async def revoke_join_invite(
    trip_id: uuid.UUID,
    invite_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
) -> None:
    await trip_join.revoke_invite(db, trip_id, uuid.UUID(current_user_id), invite_id)


@router.post("/join-requests/{request_id}", status_code=204)
async def decide_join_request(
    trip_id: uuid.UUID,
    request_id: uuid.UUID,
    body: JoinDecision,
    current_user_id: CurrentUserId,
    db: DbSession,
) -> None:
    await trip_join.decide_request(
        db, trip_id, uuid.UUID(current_user_id), request_id, approve=body.decision == "approve"
    )


@router.post("/join-preview")
async def preview_join(
    trip_id: uuid.UUID,
    body: JoinToken,
    request: Request,
    response: Response,
    db: DbSession,
) -> Envelope[JoinPreview]:
    response.headers["Cache-Control"] = "no-store"
    actor = None
    cookie = request.cookies.get("pinvi_access")
    authorization = request.headers.get("authorization")
    if cookie or authorization:
        try:
            actor = uuid.UUID(await get_current_user_id(request, db, cookie, authorization))
        except HTTPException as exc:
            if exc.status_code != 401:
                raise
            # 만료된 쿠키는 익명 미리보기만 허용한다. 참여 시에는 인증을 다시 검사한다.
    return Envelope.of(await trip_join.preview_or_join(db, trip_id, body.token, actor, join=False))


def _confirmed_account(body: JoinMutation, current_user_id: str) -> uuid.UUID:
    actor = uuid.UUID(current_user_id)
    if actor != body.expected_user_id:
        raise HTTPException(409, "로그인 계정이 바뀌었습니다. 초대를 다시 확인해 주세요.")
    return actor


@router.post("/join")
async def accept_join(
    trip_id: uuid.UUID,
    body: JoinMutation,
    current_user_id: CurrentUserId,
    db: DbSession,
) -> Envelope[JoinPreview]:
    return Envelope.of(
        await trip_join.preview_or_join(
            db, trip_id, body.token, _confirmed_account(body, current_user_id), join=True
        )
    )


@router.post("/join-decline", status_code=204)
async def decline_join(
    trip_id: uuid.UUID,
    body: JoinMutation,
    current_user_id: CurrentUserId,
    db: DbSession,
) -> None:
    await trip_join.decline_join(db, trip_id, body.token, _confirmed_account(body, current_user_id))
