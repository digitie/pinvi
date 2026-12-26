"""`/admin/storage/upload-urls` — 추천 여행 첨부의 업로드 주소(`docs/api/storage.md`)."""

from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.api.request_url import public_api_base_url
from app.core.deps import DbSession
from app.core.rbac import AdminActor, require_role
from app.schemas.envelope import Envelope
from app.schemas.storage import UploadUrlResponse
from app.services.rustfs_storage import FileTooLargeError, MimeNotAllowedError, make_upload_url
from app.services.storage_lifecycle import reserve_admin_attachment_upload

router = APIRouter(prefix="/admin/storage", tags=["admin"])


class AdminUploadUrlRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = Field(min_length=1, max_length=255)
    content_length: int = Field(gt=0)
    purpose: Literal["curated_plan_attachment", "curated_poi_attachment"]


@router.post("/upload-urls", response_model=Envelope[UploadUrlResponse])
async def create_admin_upload_url(
    body: AdminUploadUrlRequest,
    request: Request,
    admin: Annotated[AdminActor, Depends(require_role("admin"))],
    db: DbSession,
) -> Envelope[UploadUrlResponse]:
    try:
        response = make_upload_url(
            purpose=body.purpose,
            user_id=admin.admin_id,
            filename=body.filename,
            content_type=body.content_type,
            content_length=body.content_length,
            public_api_base_url=public_api_base_url(request),
        )
    except (FileTooLargeError, MimeNotAllowedError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    await reserve_admin_attachment_upload(
        db,
        admin_id=admin.admin_id,
        bucket=response.bucket,
        key=response.storage_key,
        byte_size=body.content_length,
        expires_at=response.expires_at,
    )
    await db.commit()
    return Envelope.of(response)
