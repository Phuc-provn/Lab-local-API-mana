from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Callable

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models import ApiKey, ApiService, User, UserRole, ensure_utc
from app.security import decode_access_token, hash_api_key

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact a lab administrator.",
        )
    return user


def require_roles(*allowed_roles: UserRole) -> Callable:
    async def _guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return current_user

    return _guard


require_admin = require_roles(UserRole.ADMIN)
require_admin_or_manager = require_roles(UserRole.ADMIN, UserRole.MANAGER)


async def verify_api_key(
    request: Request,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    db: AsyncSession = Depends(get_db),
) -> ApiKey:
    """Reusable FastAPI dependency to authenticate internal lab API calls via X-API-Key.

    Sets `request.state.verified_api_key_id` so `ApiKeyTrackingMiddleware` records
    usage logs and updates `last_used_at` asynchronously in BackgroundTasks without
    slowing down the endpoint response.
    """
    if not x_api_key or not x_api_key.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-API-Key header.",
        )

    key_hash = hash_api_key(x_api_key.strip())
    stmt = (
        select(ApiKey)
        .options(selectinload(ApiKey.owner), selectinload(ApiKey.services))
        .where(ApiKey.key_hash == key_hash)
    )
    result = await db.execute(stmt)
    api_key = result.scalar_one_or_none()

    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid API key.",
        )

    # Track even failed attempts against known keys (disabled/expired/unscoped) for audit visibility
    request.state.verified_api_key_id = api_key.id

    if not api_key.is_active:
        request.state.update_last_used = False
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API key is disabled.",
        )

    expires_at = ensure_utc(api_key.expires_at)
    if expires_at is not None and expires_at <= datetime.now(timezone.utc):
        request.state.update_last_used = False
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API key has expired.",
        )

    if api_key.owner is not None and not api_key.owner.is_active:
        request.state.update_last_used = False
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="API key owner account is inactive.",
        )

    request.state.update_last_used = True
    return api_key


async def enforce_service_scope(
    api_key: ApiKey,
    service_slug: str,
    db: AsyncSession,
) -> ApiService:
    """Verify that a lab API service exists, is active, and is granted to the given API key."""
    res = await db.execute(select(ApiService).where(ApiService.slug == service_slug.strip().lower()))
    service = res.scalar_one_or_none()
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Lab API service '{service_slug}' not found.",
        )
    if not service.is_active:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Lab API service '{service.name}' is currently disabled.",
        )

    # If the key has explicit service restrictions, verify membership
    if api_key.services:
        allowed_ids = {s.id for s in api_key.services}
        if service.id not in allowed_ids:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"API key is not authorized to access '{service.name}' ({service.slug}).",
            )
    return service


def require_api_service(service_slug: str) -> Callable:
    """Reusable dependency factory for protecting real hardware/device endpoints by service slug."""

    async def _guard(
        api_key: ApiKey = Depends(verify_api_key),
        db: AsyncSession = Depends(get_db),
    ) -> tuple[ApiKey, ApiService]:
        service = await enforce_service_scope(api_key, service_slug, db)
        return api_key, service

    return _guard
