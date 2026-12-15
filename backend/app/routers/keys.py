from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.audit import (
    get_or_create_policy,
    maybe_reset_key_budget_period,
    record_audit_event,
    require_verified_approval_pin,
)
from app.database import get_db
from app.dependencies import get_current_user, require_admin, require_admin_or_manager
from app.models import ApiKey, ApiService, User, UserRole, ensure_utc, utcnow
from app.openrouter import (
    create_openrouter_child_key,
    delete_openrouter_child_key,
    get_openrouter_child_key_usage,
    update_openrouter_child_key,
)
from app.schemas import (
    ApiKeyCreate,
    ApiKeyCreatedResponse,
    ApiKeyOut,
    ApiKeyTopUpRequest,
    ApiKeyUpdate,
    ApiServiceSummary,
    UserSummary,
)
from app.security import decrypt_secret, generate_api_key, hash_api_key, mask_raw_key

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


async def mint_key_credentials(
    db: AsyncSession,
    request: Request,
    *,
    key_name: str,
    provisioning_mode: str,
    budget_limit_usd: Optional[float],
    budget_reset_period: str,
) -> tuple[str, str, str, Optional[str], Optional[str]]:
    """Generate either a local LabKey Gateway credential or a real OpenRouter child key.

    Returns:
        (raw_key, key_prefix, key_hash, external_provider, external_key_hash)
    """
    if provisioning_mode == "openrouter":
        policy = await get_or_create_policy(db)
        if not policy.openrouter_provisioning_key_enc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="OpenRouter Provisioning Key is not configured yet. Set it in Security & Budget.",
            )
        prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
        http_client = getattr(request.app.state, "gateway_http_client", None)
        raw_key, ext_hash = await create_openrouter_child_key(
            prov_key,
            name=key_name,
            limit_usd=budget_limit_usd,
            budget_reset_period=budget_reset_period,
            http_client=http_client,
        )
        return raw_key, mask_raw_key(raw_key), hash_api_key(raw_key), "openrouter", ext_hash

    raw_key, key_prefix, key_hash = generate_api_key()
    return raw_key, key_prefix, key_hash, None, None


def serialize_api_key(key: ApiKey) -> ApiKeyOut:
    now = datetime.now(timezone.utc)
    expires_at = ensure_utc(key.expires_at)
    is_expired = expires_at is not None and expires_at <= now
    spent = round(float(key.spent_usd or 0.0), 4)
    limit = round(float(key.budget_limit_usd), 2) if key.budget_limit_usd is not None else None
    remaining = round(max(0.0, limit - spent), 4) if limit is not None else None
    is_budget_exceeded = limit is not None and spent >= limit

    return ApiKeyOut(
        id=key.id,
        name=key.name,
        key_prefix=key.key_prefix,
        owner_id=key.owner_id,
        created_by=key.created_by,
        managed_by=key.managed_by,
        provisioning_mode=key.provisioning_mode or "gateway",
        external_provider=key.external_provider,
        budget_limit_usd=limit,
        spent_usd=spent,
        remaining_usd=remaining,
        budget_reset_period=key.budget_reset_period or "none",
        rate_limit_rpm=int(key.rate_limit_rpm or 60),
        is_active=key.is_active,
        expires_at=expires_at,
        last_used_at=ensure_utc(key.last_used_at),
        created_at=ensure_utc(key.created_at) or now,
        owner=UserSummary.model_validate(key.owner),
        creator=UserSummary.model_validate(key.creator) if key.creator else None,
        manager=UserSummary.model_validate(key.manager) if key.manager else None,
        services=[ApiServiceSummary.model_validate(s) for s in (key.services or [])],
        is_expired=is_expired,
        is_budget_exceeded=is_budget_exceeded,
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

    changed = False
    for k in keys:
        if maybe_reset_key_budget_period(k):
            changed = True
    if changed:
        await db.commit()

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
    request: Request,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyCreatedResponse:
    # Step-up PIN guard for budget/credential issuance
    await require_verified_approval_pin(
        db, current_admin, payload.approval_pin, request, "create_api_key"
    )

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
    raw_key, key_prefix, key_hash, ext_provider, ext_hash = await mint_key_credentials(
        db,
        request,
        key_name=payload.name.strip(),
        provisioning_mode=payload.provisioning_mode,
        budget_limit_usd=payload.budget_limit_usd,
        budget_reset_period=payload.budget_reset_period,
    )

    now = utcnow()
    expires_at = (
        now + timedelta(days=payload.expires_in_days)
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
        provisioning_mode=payload.provisioning_mode,
        external_provider=ext_provider,
        external_key_hash=ext_hash,
        budget_limit_usd=round(payload.budget_limit_usd, 2)
        if payload.budget_limit_usd is not None
        else None,
        spent_usd=0.0,
        budget_reset_period=payload.budget_reset_period,
        budget_period_start=now,
        rate_limit_rpm=payload.rate_limit_rpm,
        is_active=True,
        expires_at=expires_at,
        services=services,
    )
    db.add(api_key)
    await db.flush()

    await record_audit_event(
        db,
        "OPENROUTER_KEY_PROVISIONED" if ext_provider == "openrouter" else "KEY_CREATED",
        severity="info",
        actor=current_admin,
        target_type="api_key",
        target_id=str(api_key.id),
        request=request,
        details={
            "name": api_key.name,
            "owner": owner.email,
            "mode": api_key.provisioning_mode,
            "budget_limit_usd": api_key.budget_limit_usd,
            "rate_limit_rpm": api_key.rate_limit_rpm,
        },
    )
    await db.commit()

    loaded = await _load_key_with_relations(db, api_key.id)
    assert loaded is not None
    return ApiKeyCreatedResponse(api_key=serialize_api_key(loaded), raw_key=raw_key)


@router.post("/{key_id}/topup", response_model=ApiKeyOut)
async def topup_api_key_budget(
    key_id: uuid.UUID,
    payload: ApiKeyTopUpRequest,
    request: Request,
    actor: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyOut:
    """Increase or adjust an API key's USD spending cap (requires Approval PIN + mirrors to OpenRouter)."""
    await require_verified_approval_pin(db, actor, payload.approval_pin, request, "topup_key_budget")

    api_key = await _load_key_with_relations(db, key_id)
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")

    if payload.add_usd is None and payload.new_limit_usd is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either add_usd or new_limit_usd.",
        )

    old_limit = api_key.budget_limit_usd
    if payload.add_usd is not None:
        base = float(old_limit) if old_limit is not None else float(api_key.spent_usd or 0.0)
        next_limit = round(base + float(payload.add_usd), 2)
        delta = round(float(payload.add_usd), 2)
    else:
        assert payload.new_limit_usd is not None
        next_limit = round(float(payload.new_limit_usd), 2)
        delta = round(next_limit - float(old_limit or 0.0), 2)

    policy = await get_or_create_policy(db)
    if actor.role == UserRole.MANAGER and delta > float(policy.max_manager_approval_usd):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Managers can add up to ${policy.max_manager_approval_usd:.2f} at once. Larger top-ups require an Admin.",
        )

    # Mirror updated limit to OpenRouter if this is an OpenRouter child key
    if api_key.external_provider == "openrouter" and api_key.external_key_hash:
        if not policy.openrouter_provisioning_key_enc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="OpenRouter Provisioning Key is missing in Security & Budget.",
            )
        prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
        http_client = getattr(request.app.state, "gateway_http_client", None)
        await update_openrouter_child_key(
            prov_key,
            api_key.external_key_hash,
            limit_usd=next_limit,
            budget_reset_period=payload.budget_reset_period,
            http_client=http_client,
        )

    api_key.budget_limit_usd = next_limit
    if payload.budget_reset_period is not None:
        api_key.budget_reset_period = payload.budget_reset_period

    await record_audit_event(
        db,
        "BUDGET_TOPUP",
        severity="warning",
        actor=actor,
        target_type="api_key",
        target_id=str(api_key.id),
        request=request,
        details={
            "key_name": api_key.name,
            "old_limit_usd": old_limit,
            "new_limit_usd": next_limit,
            "note": payload.note,
        },
    )
    await db.commit()
    refreshed = await _load_key_with_relations(db, key_id)
    assert refreshed is not None
    return serialize_api_key(refreshed)


@router.post("/{key_id}/sync", response_model=ApiKeyOut)
async def sync_single_openrouter_key(
    key_id: uuid.UUID,
    request: Request,
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyOut:
    api_key = await _load_key_with_relations(db, key_id)
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")
    if api_key.external_provider != "openrouter" or not api_key.external_key_hash:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only OpenRouter provisioned keys support live usage sync.",
        )

    policy = await get_or_create_policy(db)
    if not policy.openrouter_provisioning_key_enc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OpenRouter Provisioning Key is not configured.",
        )

    prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
    http_client = getattr(request.app.state, "gateway_http_client", None)
    info = await get_openrouter_child_key_usage(
        prov_key, api_key.external_key_hash, http_client=http_client
    )
    api_key.spent_usd = info["usage_usd"]
    if info["limit_usd"] is not None:
        api_key.budget_limit_usd = info["limit_usd"]
    api_key.is_active = not info["disabled"]
    await db.commit()

    refreshed = await _load_key_with_relations(db, key_id)
    assert refreshed is not None
    return serialize_api_key(refreshed)


@router.patch("/{key_id}", response_model=ApiKeyOut)
async def update_api_key(
    key_id: uuid.UUID,
    payload: ApiKeyUpdate,
    request: Request,
    actor: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> ApiKeyOut:
    api_key = await _load_key_with_relations(db, key_id)
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")

    if payload.name is not None:
        api_key.name = payload.name.strip()

    if payload.is_active is not None:
        if api_key.external_provider == "openrouter" and api_key.external_key_hash:
            policy = await get_or_create_policy(db)
            if policy.openrouter_provisioning_key_enc:
                prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
                http_client = getattr(request.app.state, "gateway_http_client", None)
                await update_openrouter_child_key(
                    prov_key,
                    api_key.external_key_hash,
                    disabled=not payload.is_active,
                    http_client=http_client,
                )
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

    if payload.rate_limit_rpm is not None:
        api_key.rate_limit_rpm = payload.rate_limit_rpm

    await record_audit_event(
        db,
        "KEY_UPDATED",
        severity="info",
        actor=actor,
        target_type="api_key",
        target_id=str(api_key.id),
        request=request,
        details={"is_active": api_key.is_active, "rate_limit_rpm": api_key.rate_limit_rpm},
    )
    await db.commit()
    refreshed = await _load_key_with_relations(db, key_id)
    assert refreshed is not None
    return serialize_api_key(refreshed)


@router.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: uuid.UUID,
    request: Request,
    actor: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> Response:
    result = await db.execute(select(ApiKey).where(ApiKey.id == key_id))
    api_key = result.scalar_one_or_none()
    if api_key is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API key not found.")

    # Mirror revocation directly to OpenRouter if provisioned externally
    if api_key.external_provider == "openrouter" and api_key.external_key_hash:
        policy = await get_or_create_policy(db)
        if policy.openrouter_provisioning_key_enc:
            prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
            http_client = getattr(request.app.state, "gateway_http_client", None)
            await delete_openrouter_child_key(
                prov_key, api_key.external_key_hash, http_client=http_client
            )

    key_name = api_key.name
    key_prefix = api_key.key_prefix
    await db.delete(api_key)
    await record_audit_event(
        db,
        "KEY_REVOKED",
        severity="warning",
        actor=actor,
        target_type="api_key",
        target_id=str(key_id),
        request=request,
        details={"key_name": key_name, "key_prefix": key_prefix},
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
