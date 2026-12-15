from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import require_admin, require_admin_or_manager
from app.models import ApiKey, User, UserRole
from app.schemas import UserOut, UserUpdate

router = APIRouter(prefix="/api/v1/users", tags=["Users"])


@router.get("", response_model=list[UserOut])
async def list_users(
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> list[UserOut]:
    key_counts_subq = (
        select(ApiKey.owner_id, func.count(ApiKey.id).label("key_count"))
        .group_by(ApiKey.owner_id)
        .subquery()
    )

    stmt = (
        select(User, func.coalesce(key_counts_subq.c.key_count, 0).label("owned_key_count"))
        .outerjoin(key_counts_subq, User.id == key_counts_subq.c.owner_id)
        .order_by(User.created_at.asc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        UserOut(
            id=user.id,
            google_id=user.google_id,
            email=user.email,
            full_name=user.full_name,
            avatar_url=user.avatar_url,
            role=user.role,
            is_active=user.is_active,
            has_approval_pin=bool(user.approval_pin_hash),
            pin_locked_until=user.pin_locked_until,
            created_at=user.created_at,
            owned_key_count=int(owned_key_count or 0),
        )
        for user, owned_key_count in rows
    ]


@router.patch("/{user_id}", response_model=UserOut)
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    result = await db.execute(select(User).where(User.id == user_id))
    target = result.scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    would_lose_admin = target.role == UserRole.ADMIN and target.is_active and (
        (payload.role is not None and payload.role != UserRole.ADMIN)
        or (payload.is_active is False)
    )
    if would_lose_admin:
        active_admins_result = await db.execute(
            select(func.count(User.id)).where(
                User.role == UserRole.ADMIN,
                User.is_active.is_(True),
            )
        )
        active_admin_count = int(active_admins_result.scalar_one() or 0)
        if active_admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot demote or deactivate the last active administrator.",
            )

    if target.id == current_admin.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own account.",
        )

    if payload.role is not None:
        target.role = payload.role
    if payload.is_active is not None:
        target.is_active = payload.is_active

    await db.commit()
    await db.refresh(target)

    count_result = await db.execute(
        select(func.count(ApiKey.id)).where(ApiKey.owner_id == target.id)
    )
    owned_key_count = int(count_result.scalar_one() or 0)
    return UserOut(
        id=target.id,
        google_id=target.google_id,
        email=target.email,
        full_name=target.full_name,
        avatar_url=target.avatar_url,
        role=target.role,
        is_active=target.is_active,
        has_approval_pin=bool(target.approval_pin_hash),
        pin_locked_until=target.pin_locked_until,
        created_at=target.created_at,
        owned_key_count=owned_key_count,
    )
