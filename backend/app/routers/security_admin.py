from __future__ import annotations

from datetime import timedelta
import json
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import (
    get_lab_monthly_spend_usd,
    get_or_create_policy,
    parse_budget_presets,
    record_audit_event,
    require_verified_approval_pin,
    verify_audit_chain,
)
from app.database import get_db
from app.dependencies import get_current_user, require_admin, require_admin_or_manager
from app.models import ApiKey, ApiService, SecurityAuditLog, User, ensure_utc, utcnow
from app.openrouter import get_openrouter_account_credits, get_openrouter_child_key_usage
from app.schemas import (
    AuditChainVerifyOut,
    BillingAlertOut,
    OpenRouterCreditsOut,
    OpenRouterSyncOut,
    PaginatedAuditLogsOut,
    SecurityAuditLogOut,
    SecurityPolicyOut,
    SecurityPolicyUpdate,
    SetApprovalPinRequest,
)
from app.security import (
    decrypt_secret,
    encrypt_secret,
    hash_approval_pin,
    verify_approval_pin_hash,
)

router = APIRouter(prefix="/api/v1/security", tags=["Security, Budgets & Audit"])


async def _serialize_policy(db: AsyncSession) -> SecurityPolicyOut:
    policy = await get_or_create_policy(db)
    monthly_spend = await get_lab_monthly_spend_usd(db)
    return SecurityPolicyOut(
        require_approval_pin=bool(policy.require_approval_pin),
        lab_monthly_budget_cap_usd=policy.lab_monthly_budget_cap_usd,
        max_manager_approval_usd=float(policy.max_manager_approval_usd or 50.0),
        default_rate_limit_rpm=int(policy.default_rate_limit_rpm or 60),
        block_private_upstreams=bool(policy.block_private_upstreams),
        budget_presets=parse_budget_presets(policy.budget_presets_json),
        has_openrouter_key=bool(policy.openrouter_provisioning_key_enc),
        monthly_spend_usd=monthly_spend,
        updated_at=ensure_utc(policy.updated_at) or utcnow(),
    )


@router.get("/policy", response_model=SecurityPolicyOut)
async def get_security_policy(
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SecurityPolicyOut:
    return await _serialize_policy(db)


@router.patch("/policy", response_model=SecurityPolicyOut)
async def update_security_policy(
    payload: SecurityPolicyUpdate,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> SecurityPolicyOut:
    policy = await get_or_create_policy(db)

    # Require PIN verification whenever admin already has a PIN set (or policy enforces PIN)
    if policy.require_approval_pin or current_admin.approval_pin_hash:
        await require_verified_approval_pin(
            db, current_admin, payload.approval_pin, request, "update_security_policy"
        )

    changes: dict = {}

    if payload.require_approval_pin is not None:
        policy.require_approval_pin = payload.require_approval_pin
        changes["require_approval_pin"] = payload.require_approval_pin

    if payload.clear_monthly_cap:
        policy.lab_monthly_budget_cap_usd = None
        changes["lab_monthly_budget_cap_usd"] = None
    elif payload.lab_monthly_budget_cap_usd is not None:
        policy.lab_monthly_budget_cap_usd = round(float(payload.lab_monthly_budget_cap_usd), 2)
        changes["lab_monthly_budget_cap_usd"] = policy.lab_monthly_budget_cap_usd

    if payload.max_manager_approval_usd is not None:
        policy.max_manager_approval_usd = round(float(payload.max_manager_approval_usd), 2)
        changes["max_manager_approval_usd"] = policy.max_manager_approval_usd

    if payload.default_rate_limit_rpm is not None:
        policy.default_rate_limit_rpm = int(payload.default_rate_limit_rpm)
        changes["default_rate_limit_rpm"] = policy.default_rate_limit_rpm

    if payload.block_private_upstreams is not None:
        policy.block_private_upstreams = payload.block_private_upstreams
        changes["block_private_upstreams"] = payload.block_private_upstreams

    if payload.budget_presets is not None:
        cleaned = sorted({round(float(x), 2) for x in payload.budget_presets if float(x) >= 0.5})
        if not cleaned or len(cleaned) > 12:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Provide between 1 and 12 positive USD budget presets.",
            )
        policy.budget_presets_json = json.dumps(cleaned)
        changes["budget_presets"] = cleaned

    if payload.clear_openrouter_key:
        policy.openrouter_provisioning_key_enc = None
        changes["openrouter_provisioning_key"] = "cleared"
    elif payload.openrouter_provisioning_key is not None and payload.openrouter_provisioning_key.strip():
        policy.openrouter_provisioning_key_enc = encrypt_secret(
            payload.openrouter_provisioning_key.strip()
        )
        changes["openrouter_provisioning_key"] = "updated_encrypted"

    policy.updated_at = utcnow()
    await record_audit_event(
        db,
        "SECURITY_POLICY_UPDATED",
        severity="warning",
        actor=current_admin,
        target_type="policy",
        target_id="1",
        request=request,
        details=changes,
    )
    await db.commit()
    return await _serialize_policy(db)


@router.post("/pin")
async def set_or_change_approval_pin(
    payload: SetApprovalPinRequest,
    request: Request,
    current_user: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Set or rotate the caller's personal Approval PIN (PBKDF2-HMAC-SHA256 600k iterations)."""
    new_pin = payload.new_pin.strip()
    if len(new_pin) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Approval PIN must be at least 6 characters long.",
        )

    if current_user.approval_pin_hash:
        if not payload.current_pin or not verify_approval_pin_hash(
            payload.current_pin.strip(), current_user.approval_pin_hash
        ):
            await record_audit_event(
                db,
                "PIN_CHANGE_FAILED",
                severity="warning",
                actor=current_user,
                target_type="user",
                target_id=str(current_user.id),
                request=request,
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Current Approval PIN is incorrect.",
            )

    current_user.approval_pin_hash = hash_approval_pin(new_pin)
    current_user.pin_failed_attempts = 0
    current_user.pin_locked_until = None

    await record_audit_event(
        db,
        "APPROVAL_PIN_SET",
        severity="info",
        actor=current_user,
        target_type="user",
        target_id=str(current_user.id),
        request=request,
    )
    await db.commit()
    return {"status": "ok", "message": "Approval PIN updated securely."}


@router.get("/openrouter/credits", response_model=OpenRouterCreditsOut)
async def fetch_openrouter_credits(
    request: Request,
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> OpenRouterCreditsOut:
    policy = await get_or_create_policy(db)
    if not policy.openrouter_provisioning_key_enc:
        return OpenRouterCreditsOut(configured=False)

    prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
    http_client = getattr(request.app.state, "gateway_http_client", None)
    credits = await get_openrouter_account_credits(prov_key, http_client=http_client)
    return OpenRouterCreditsOut(configured=True, **credits)


@router.post("/openrouter/sync", response_model=OpenRouterSyncOut)
async def sync_all_openrouter_keys(
    request: Request,
    actor: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> OpenRouterSyncOut:
    policy = await get_or_create_policy(db)
    if not policy.openrouter_provisioning_key_enc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OpenRouter Provisioning Key is not configured.",
        )

    prov_key = decrypt_secret(policy.openrouter_provisioning_key_enc)
    http_client = getattr(request.app.state, "gateway_http_client", None)

    keys = (
        await db.execute(
            select(ApiKey).where(
                ApiKey.external_provider == "openrouter",
                ApiKey.external_key_hash.is_not(None),
            )
        )
    ).scalars().all()

    synced = 0
    total_spend = 0.0
    for key in keys:
        if not key.external_key_hash:
            continue
        info = await get_openrouter_child_key_usage(
            prov_key, key.external_key_hash, http_client=http_client
        )
        key.spent_usd = info["usage_usd"]
        if info["limit_usd"] is not None:
            key.budget_limit_usd = info["limit_usd"]
        key.is_active = not info["disabled"]
        synced += 1
        total_spend += key.spent_usd

    await record_audit_event(
        db,
        "OPENROUTER_USAGE_SYNCED",
        severity="info",
        actor=actor,
        target_type="openrouter",
        request=request,
        details={"synced_keys": synced, "total_spend_usd": round(total_spend, 4)},
    )
    await db.commit()
    return OpenRouterSyncOut(synced_keys=synced, total_openrouter_spend_usd=round(total_spend, 4))


@router.get("/audit", response_model=PaginatedAuditLogsOut)
async def list_security_audit_logs(
    severity: Optional[Literal["info", "warning", "critical"]] = Query(default=None),
    action: Optional[str] = Query(default=None, max_length=64),
    limit: int = Query(default=40, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> PaginatedAuditLogsOut:
    filters = []
    if severity:
        filters.append(SecurityAuditLog.severity == severity)
    if action and action.strip():
        filters.append(SecurityAuditLog.action.ilike(f"%{action.strip()}%"))

    total = int(
        (
            await db.execute(select(func.count(SecurityAuditLog.id)).where(*filters))
        ).scalar_one()
        or 0
    )

    rows = (
        await db.execute(
            select(SecurityAuditLog)
            .where(*filters)
            .order_by(SecurityAuditLog.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).scalars().all()

    items = [
        SecurityAuditLogOut(
            id=row.id,
            actor_email=row.actor_email,
            action=row.action,
            severity=row.severity,
            target_type=row.target_type,
            target_id=row.target_id,
            ip_address=row.ip_address,
            details=json.loads(row.details_json) if row.details_json else None,
            entry_hash=row.entry_hash,
            created_at=ensure_utc(row.created_at) or utcnow(),
        )
        for row in rows
    ]
    return PaginatedAuditLogsOut(items=items, total=total, limit=limit, offset=offset)


@router.get("/audit/verify", response_model=AuditChainVerifyOut)
async def verify_security_audit_chain(
    _: User = Depends(require_admin_or_manager),
    db: AsyncSession = Depends(get_db),
) -> AuditChainVerifyOut:
    intact, total_records, first_corrupted_id = await verify_audit_chain(db)
    return AuditChainVerifyOut(
        intact=intact,
        total_records=total_records,
        first_corrupted_id=first_corrupted_id,
    )


PROVIDER_BILLING_URLS: dict[str, str] = {
    "openai": "https://platform.openai.com/settings/organization/billing/overview",
    "anthropic": "https://console.anthropic.com/settings/billing",
    "gemini": "https://console.cloud.google.com/billing",
}


@router.get("/billing-alerts", response_model=list[BillingAlertOut])
async def list_admin_billing_alerts(
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[BillingAlertOut]:
    """Admin-only list of upstream AI providers currently reporting credit/billing exhaustion."""
    since = utcnow() - timedelta(days=14)
    rows = (
        await db.execute(
            select(SecurityAuditLog)
            .where(
                SecurityAuditLog.action.in_(
                    ("UPSTREAM_BILLING_EXHAUSTED", "UPSTREAM_BILLING_ACKNOWLEDGED")
                ),
                SecurityAuditLog.created_at >= since,
            )
            .order_by(SecurityAuditLog.id.desc())
            .limit(500)
        )
    ).scalars().all()

    acked_max_id: dict[str, int] = {}
    for row in rows:
        if row.action == "UPSTREAM_BILLING_ACKNOWLEDGED" and row.target_id:
            if row.target_id not in acked_max_id:
                acked_max_id[row.target_id] = int(row.id)

    grouped: dict[str, dict] = {}
    for row in rows:
        if row.action != "UPSTREAM_BILLING_EXHAUSTED" or not row.target_id:
            continue
        slug = row.target_id
        if int(row.id) <= acked_max_id.get(slug, 0):
            continue
        details = json.loads(row.details_json) if row.details_json else {}
        if slug not in grouped:
            grouped[slug] = {
                "service_slug": slug,
                "service_name": str(details.get("service_name") or slug),
                "provider_type": str(details.get("provider_type") or "custom"),
                "upstream_status": int(details.get("upstream_status") or 402),
                "error_summary": str(
                    details.get("error_summary") or "Upstream credit balance exhausted"
                ),
                "occurrences": 1,
                "last_seen_at": ensure_utc(row.created_at) or utcnow(),
            }
        else:
            grouped[slug]["occurrences"] += 1

    if not grouped:
        return []

    services = (
        await db.execute(select(ApiService).where(ApiService.slug.in_(list(grouped.keys()))))
    ).scalars().all()
    svc_map = {s.slug: s for s in services}

    alerts: list[BillingAlertOut] = []
    for slug, info in grouped.items():
        svc = svc_map.get(slug)
        provider_type = svc.provider_type if svc else info["provider_type"]
        alerts.append(
            BillingAlertOut(
                service_slug=slug,
                service_name=svc.name if svc else info["service_name"],
                provider_type=provider_type,
                billing_url=PROVIDER_BILLING_URLS.get(provider_type),
                upstream_status=info["upstream_status"],
                error_summary=info["error_summary"],
                occurrences=info["occurrences"],
                last_seen_at=info["last_seen_at"],
            )
        )
    alerts.sort(key=lambda a: a.last_seen_at, reverse=True)
    return alerts


@router.post("/billing-alerts/{service_slug}/acknowledge")
async def acknowledge_admin_billing_alert(
    service_slug: str,
    request: Request,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Admin-only endpoint to mark a provider billing exhaustion alert as resolved."""
    clean_slug = service_slug.strip().lower()[:64]
    await record_audit_event(
        db,
        "UPSTREAM_BILLING_ACKNOWLEDGED",
        severity="info",
        actor=admin,
        target_type="service",
        target_id=clean_slug,
        request=request,
        details={"acknowledged_by": admin.email},
    )
    await db.commit()
    return {"status": "acknowledged", "service_slug": clean_slug}
