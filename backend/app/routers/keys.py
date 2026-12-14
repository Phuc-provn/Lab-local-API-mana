from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.dependencies import get_current_user, require_admin, require_admin_or_manager
from app.models import ApiKey, ApiService, User, UserRole, ensure_utc, utcnow
from app.schemas import (
    ApiKeyCreate,
    ApiKeyCreatedResponse,
    ApiKeyOut,
    ApiKeyUpdate,
    ApiServiceSummary,
    UserSummary,
)
from app.security import generate_api_key

router = APIRouter(prefix="/api/v1/keys", tags=["API Keys"])


async def resolve_services_by_ids(
    db: AsyncSession, service_ids: list[uuid.UUID]
) -> list[ApiService]:
    if not service_ids:
        return []
    unique_ids = list(dict.fromkeys(service_ids))
    services = list(
        (await db.execute(select(ApiService).where(ApiService.id.in_(unique_ids)))).scalars().all()
    )
    if len(services) != len(unique_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more selected lab API services do not exist.",
        )
    return services


def serialize_api_key(key: ApiKey) -> ApiKeyOut:
    now = datetime.now(timezone.utc)
    expires_at = ensure_utc(key.expires_at)
    is_expired = expires_at is not None and expires_at <= now
    return ApiKeyOut(
        id=key.id,
        name=key.name,
        key_prefix=key.key_prefix,
        owner_id=key.owner_id,
        created_by=key.created_by,
        managed_by=key.managed_by,
        is_active=key.is_active,
        expires_at=expires_at,
        last_used_at=ensure_utc(key.last_used_at),
        created_at=ensure_utc(key.created_at) or now,
        owner=UserSummary.model_validate(key.owner),
        creator=UserSummary.model_validate(key.creator) if key.creator else None,
        manager=UserSummary.model_validate(key.manager) if key.manager else None,
        services=[ApiServiceSummary.model_validate(s) for s in (key.services or [])],
        is_expired=is_expired,
    )


async def _load_key_with_relations(db: AsyncSession, key_id: uuid.UUID) -> ApiKey | None:
    stmt = (
        select(ApiKey)
        .options(
            selectinload(ApiKey.owner),
            selectinload(ApiKey.creator),
            selectinload(ApiKey.manager),
            selectinload(ApiKey.services),
        )
        .where(ApiKey.id == key_id)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


@router.get("", response_model=list[ApiKeyOut])
async def list_api_keys(
    search: Optional[str] = Query(default=None, max_length=120),
    key_status: Optional[Literal["active", "disabled", "expired"]] = Query(default=None, alias="status"),
    owner_id: Optional[uuid.UUID] = Query(default=None),
    managed_by: Optional[uuid.UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ApiKeyOut]:
    stmt = select(ApiKey).options(
        selectinload(ApiKey.owner),
        selectinload(ApiKey.creator),
        selectinload(ApiKey.manager),
        selectinload(ApiKey.services),
    )

    if current_user.role == UserRole.MEMBER:
        stmt = stmt.where(ApiKey.owner_id == current_user.id)
    else:
        if owner_id is not None:
            stmt = stmt.where(ApiKey.owner_id == owner_id)
        if managed_by is not None:
            stmt = stmt.where(ApiKey.managed_by == managed_by)

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.join(User, ApiKey.owner_id == User.id).where(
            or_(
                ApiKey.name.ilike(pattern),
                ApiKey.key_prefix.ilike(pattern),
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
            )
        )

    stmt = stmt.order_by(ApiKey.created_at.desc())
    keys = (await db.execute(stmt)).scalars().all()
    serialized = [serialize_api_key(k) for k in keys]

    if key_status == "active":
        serialized = [k for k in serialized if k.is_active and not k.is_expired]
    elif key_status == "disabled":
        serialized = [k for k in serialized if not k.is_active]
    elif key_status == "expired":
        serialized = [k for k in serialized if k.is_expired]

    return serialized


@router.post("", response_model=ApiKeyCreatedResponse, status_code=status.HTTP_201_CREATED)
async def create_api_key(
    payload: ApiKeyCreate,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyCreatedResponse:
    owner_res = await db.execute(select(User).where(User.id == payload.owner_id))
    owner = owner_res.scalar_one_or_none()
    if owner is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected owner user not found.")

    manager_id = payload.managed_by or current_admin.id
    manager_res = await db.execute(select(User).where(User.id == manager_id))
    manager = manager_res.scalar_one_or_none()
    if manager is None or manager.role not in (UserRole.ADMIN, UserRole.MANAGER):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Manager must be an existing user with admin or manager role.",
        )

    services = await resolve_services_by_ids(db, payload.service_ids)
    raw_key, key_prefix, key_hash = generate_api_key()
    expires_at = (
        utcnow() + timedelta(days=payload.expires_in_days)
        if payload.expires_in_days is not None
        else None
    )

    api_key = ApiKey(
        name=payload.name.strip(),
        key_prefix=key_prefix,
        key_hash=key_hash,
        owner_id=owner.id,
        created_by=current_admin.id,
        managed_by=manager.id,
        is_active=True,
        expires_at=expires_at,
        services=services,
    )
    db.add(api_key)
    await db.commit()

    loaded = await _load_key_with_relations(db, api_key.id)
    assert loaded is not None
    return ApiKeyCreatedResponse(api_key=serialize_api_key(loaded), raw_key=raw_key)


@router.patch("/{key_id}", response_model=ApiKeyOut)
async def update_api_key(
    key_id: uuid.UUID,
    payload: ApiKeyUpdate,
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyOut:
    api_key = await _load_key_with_relations(db, key_id)
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")

    if payload.name is not None:
        api_key.name = payload.name.strip()

    if payload.is_active is not None:
        api_key.is_active = payload.is_active

    if payload.managed_by is not None:
        manager_res = await db.execute(select(User).where(User.id == payload.managed_by))
        manager = manager_res.scalar_one_or_none()
        if manager is None or manager.role not in (UserRole.ADMIN, UserRole.MANAGER):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned manager must have admin or manager role.",
            )
        api_key.managed_by = manager.id

    if payload.clear_expiry:
        api_key.expires_at = None
    elif payload.expires_at is not None:
        api_key.expires_at = ensure_utc(payload.expires_at)

    if payload.service_ids is not None:
        api_key.services = await resolve_services_by_ids(db, payload.service_ids)

    await db.commit()
    refreshed = await _load_key_with_relations(db, key_id)
    assert refreshed is not None
    return serialize_api_key(refreshed)


@router.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: uuid.UUID,
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> Response:
    result = await db.execute(select(ApiKey).where(ApiKey.id == key_id))
    api_key = result.scalar_one_or_none()
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")

    await db.delete(api_key)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
