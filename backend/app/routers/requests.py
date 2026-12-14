from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.dependencies import get_current_user, require_admin_or_manager
from app.models import ApiKey, ApiKeyRequest, RequestStatus, User, UserRole, ensure_utc, utcnow
from app.routers.keys import _load_key_with_relations, resolve_services_by_ids, serialize_api_key
from app.schemas import (
    ApiKeyRequestApprove,
    ApiKeyRequestApprovedResponse,
    ApiKeyRequestCreate,
    ApiKeyRequestOut,
    ApiKeyRequestReject,
    ApiServiceSummary,
    UserSummary,
)
from app.security import generate_api_key

router = APIRouter(prefix="/api/v1/requests", tags=["API Key Requests"])


def _serialize_request(req: ApiKeyRequest) -> ApiKeyRequestOut:
    now = utcnow()
    return ApiKeyRequestOut(
        id=req.id,
        requester_id=req.requester_id,
        project_name=req.project_name,
        purpose=req.purpose,
        requested_expiry_days=req.requested_expiry_days,
        status=req.status,
        reviewed_by=req.reviewed_by,
        review_note=req.review_note,
        created_at=ensure_utc(req.created_at) or now,
        updated_at=ensure_utc(req.updated_at) or now,
        requester=UserSummary.model_validate(req.requester),
        reviewer=UserSummary.model_validate(req.reviewer) if req.reviewer else None,
        services=[ApiServiceSummary.model_validate(s) for s in (req.services or [])],
    )


async def _load_request(db: AsyncSession, request_id: uuid.UUID) -> ApiKeyRequest | None:
    stmt = (
        select(ApiKeyRequest)
        .options(
            selectinload(ApiKeyRequest.requester),
            selectinload(ApiKeyRequest.reviewer),
            selectinload(ApiKeyRequest.services),
        )
        .where(ApiKeyRequest.id == request_id)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


@router.get("", response_model=list[ApiKeyRequestOut])
async def list_requests(
    request_status: Optional[RequestStatus] = Query(default=None, alias="status"),
    mine_only: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ApiKeyRequestOut]:
    stmt = select(ApiKeyRequest).options(
        selectinload(ApiKeyRequest.requester),
        selectinload(ApiKeyRequest.reviewer),
        selectinload(ApiKeyRequest.services),
    )

    if current_user.role == UserRole.MEMBER or mine_only:
        stmt = stmt.where(ApiKeyRequest.requester_id == current_user.id)

    if request_status is not None:
        stmt = stmt.where(ApiKeyRequest.status == request_status)

    pending_first = case(
        (ApiKeyRequest.status == RequestStatus.PENDING, 0),
        else_=1,
    )
    stmt = stmt.order_by(pending_first.asc(), ApiKeyRequest.created_at.desc())
    items = (await db.execute(stmt)).scalars().all()
    return [_serialize_request(item) for item in items]


@router.post("", response_model=ApiKeyRequestOut, status_code=status.HTTP_201_CREATED)
async def create_request(
    payload: ApiKeyRequestCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyRequestOut:
    services = await resolve_services_by_ids(db, payload.service_ids)
    req = ApiKeyRequest(
        requester_id=current_user.id,
        project_name=payload.project_name.strip(),
        purpose=payload.purpose.strip(),
        requested_expiry_days=payload.requested_expiry_days,
        status=RequestStatus.PENDING,
        services=services,
    )
    db.add(req)
    await db.commit()

    loaded = await _load_request(db, req.id)
    assert loaded is not None
    return _serialize_request(loaded)


@router.post("/{request_id}/approve", response_model=ApiKeyRequestApprovedResponse)
async def approve_request(
    request_id: uuid.UUID,
    payload: ApiKeyRequestApprove,
    reviewer: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyRequestApprovedResponse:
    req = await _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")
    if req.status != RequestStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request has already been {req.status.value}.",
        )

    manager_id = payload.managed_by or reviewer.id
    manager_res = await db.execute(select(User).where(User.id == manager_id))
    manager = manager_res.scalar_one_or_none()
    if manager is None or manager.role not in (UserRole.ADMIN, UserRole.MANAGER):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assigned manager must have admin or manager role.",
        )

    if payload.no_expiry:
        expires_at = None
    else:
        effective_days = (
            payload.expiry_days if payload.expiry_days is not None else req.requested_expiry_days
        )
        expires_at = utcnow() + timedelta(days=effective_days) if effective_days else None

    granted_services = (
        await resolve_services_by_ids(db, payload.service_ids)
        if payload.service_ids is not None
        else list(req.services or [])
    )

    raw_key, key_prefix, key_hash = generate_api_key()
    key_name = (payload.key_name or req.project_name).strip()

    api_key = ApiKey(
        name=key_name,
        key_prefix=key_prefix,
        key_hash=key_hash,
        owner_id=req.requester_id,
        created_by=reviewer.id,
        managed_by=manager.id,
        is_active=True,
        expires_at=expires_at,
        services=granted_services,
    )
    db.add(api_key)

    req.status = RequestStatus.APPROVED
    req.reviewed_by = reviewer.id
    req.review_note = payload.review_note.strip() if payload.review_note else None
    req.updated_at = utcnow()

    await db.commit()

    loaded_req = await _load_request(db, req.id)
    loaded_key = await _load_key_with_relations(db, api_key.id)
    assert loaded_req is not None and loaded_key is not None

    return ApiKeyRequestApprovedResponse(
        request=_serialize_request(loaded_req),
        api_key=serialize_api_key(loaded_key),
        raw_key=raw_key,
    )


@router.post("/{request_id}/reject", response_model=ApiKeyRequestOut)
async def reject_request(
    request_id: uuid.UUID,
    payload: ApiKeyRequestReject,
    reviewer: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyRequestOut:
    req = await _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found.")
    if req.status != RequestStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Request has already been {req.status.value}.",
        )

    req.status = RequestStatus.REJECTED
    req.reviewed_by = reviewer.id
    req.review_note = payload.review_note.strip()
    req.updated_at = utcnow()

    await db.commit()
    loaded_req = await _load_request(db, req.id)
    assert loaded_req is not None
    return _serialize_request(loaded_req)
