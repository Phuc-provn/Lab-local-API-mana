from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import ApiKey, User, UserRole
from app.schemas import (
    AuthConfigOut,
    AuthTokenResponse,
    DevLoginRequest,
    GoogleAuthRequest,
    UserOut,
)
from app.security import create_access_token, is_email_authorized, verify_google_id_token

router = APIRouter(prefix="/auth", tags=["Authentication"])


async def _build_user_out(db: AsyncSession, user: User) -> UserOut:
    count_result = await db.execute(
        select(func.count(ApiKey.id)).where(ApiKey.owner_id == user.id)
    )
    owned_key_count = int(count_result.scalar_one() or 0)
    return UserOut(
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
        owned_key_count=owned_key_count,
    )


@router.get("/config", response_model=AuthConfigOut)
async def get_auth_config() -> AuthConfigOut:
    """Expose public authentication configuration for the frontend SPA."""
    return AuthConfigOut(
        google_client_id=settings.google_client_id,
        allowed_domains=settings.allowed_domains_list,
        dev_auth_enabled=settings.dev_auth_enabled,
    )


@router.post("/google", response_model=AuthTokenResponse)
async def google_login(
    payload: GoogleAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    """Verify Google OAuth 2.0 ID token, enforce lab domain/email whitelist, upsert user, return JWT."""
    try:
        idinfo = await verify_google_id_token(payload.credential)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Google token verification failed: {exc}",
        ) from exc

    google_id = str(idinfo["sub"])
    email = str(idinfo["email"]).strip().lower()
    full_name = str(idinfo.get("name") or email.split("@")[0]).strip()
    avatar_url = idinfo.get("picture")

    if not is_email_authorized(email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: your email or domain is not authorized for this internal lab.",
        )

    existing_result = await db.execute(
        select(User).where(or_(User.google_id == google_id, User.email == email))
    )
    user = existing_result.scalar_one_or_none()

    is_initial_admin = bool(
        settings.initial_admin_email
        and email == settings.initial_admin_email.strip().lower()
    )

    if user is None:
        count_stmt = select(func.count(User.id))
        if settings.dev_auth_enabled:
            count_stmt = count_stmt.where(~User.google_id.startswith("dev_"))
        user_count_result = await db.execute(count_stmt)
        total_users = int(user_count_result.scalar_one() or 0)
        assigned_role = (
            UserRole.ADMIN if (total_users == 0 or is_initial_admin) else UserRole.MEMBER
        )

        user = User(
            google_id=google_id,
            email=email,
            full_name=full_name,
            avatar_url=avatar_url,
            role=assigned_role,
            is_active=True,
        )
        db.add(user)
    else:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has been deactivated. Contact a lab administrator.",
            )
        user.google_id = google_id
        user.email = email
        user.full_name = full_name
        user.avatar_url = avatar_url
        if is_initial_admin and user.role != UserRole.ADMIN:
            user.role = UserRole.ADMIN

    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    user_out = await _build_user_out(db, user)
    return AuthTokenResponse(access_token=token, user=user_out)


@router.post("/dev-login", response_model=AuthTokenResponse)
async def dev_login(
    payload: DevLoginRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    """Offline local-development login helper. Strictly disabled unless DEV_AUTH_ENABLED=true."""
    if not settings.dev_auth_enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Development authentication is disabled.",
        )

    role_defaults = {
        UserRole.ADMIN: ("admin@lab.local", "Dr. Alex Chen (Admin)"),
        UserRole.MANAGER: ("manager@lab.local", "Maya Lin (Manager)"),
        UserRole.MEMBER: ("member@lab.local", "Jordan Wu (Researcher)"),
    }
    default_email, default_name = role_defaults[payload.role]
    email = (payload.email or default_email).strip().lower()
    full_name = (payload.full_name or default_name).strip()
    google_id = f"dev_{email}"

    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(
            google_id=google_id,
            email=email,
            full_name=full_name,
            avatar_url=None,
            role=payload.role,
            is_active=True,
        )
        db.add(user)
    else:
        user.role = payload.role
        user.full_name = full_name
        user.is_active = True

    await db.commit()
    await db.refresh(user)

    token = create_access_token(user.id, user.email, user.role)
    user_out = await _build_user_out(db, user)
    return AuthTokenResponse(access_token=token, user=user_out)


@router.get("/me", response_model=UserOut)
async def get_me(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    return await _build_user_out(db, current_user)
