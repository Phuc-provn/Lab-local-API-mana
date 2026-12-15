from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    ApiKey,
    ApiUsageLog,
    LabSecurityPolicy,
    SecurityAuditLog,
    User,
    ensure_utc,
    utcnow,
)
from app.security import verify_approval_pin_hash

GENESIS_HASH = "0" * 64
MAX_PIN_FAILED_ATTEMPTS = 5
PIN_LOCKOUT_MINUTES = 15


def extract_request_meta(request: Optional[Request]) -> tuple[Optional[str], Optional[str]]:
    if request is None:
        return None, None
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    ip = forwarded or (request.client.host if request.client else None)
    ua = request.headers.get("user-agent", "")[:256] or None
    return (ip[:64] if ip else None), ua


def _compute_audit_hash(
    prev_hash: str,
    created_at_iso: str,
    actor_email: Optional[str],
    action: str,
    severity: str,
    target_type: Optional[str],
    target_id: Optional[str],
    details_json: Optional[str],
) -> str:
    payload = "|".join(
        [
            prev_hash,
            created_at_iso,
            actor_email or "",
            action,
            severity,
            target_type or "",
            target_id or "",
            details_json or "",
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


async def record_audit_event(
    db: AsyncSession,
    action: str,
    *,
    severity: str = "info",
    actor: Optional[User] = None,
    actor_email: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Optional[str] = None,
    request: Optional[Request] = None,
    details: Optional[dict[str, Any]] = None,
) -> SecurityAuditLog:
    """Append a tamper-evident SHA-256 hash-chained audit record."""
    latest_hash_row = (
        await db.execute(
            select(SecurityAuditLog.entry_hash)
            .order_by(SecurityAuditLog.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    prev_hash = latest_hash_row or GENESIS_HASH

    now = utcnow().replace(microsecond=0)
    resolved_email = actor.email if actor is not None else actor_email
    details_str = json.dumps(details, sort_keys=True, ensure_ascii=False) if details else None
    ip_addr, user_agent = extract_request_meta(request)

    entry_hash = _compute_audit_hash(
        prev_hash=prev_hash,
        created_at_iso=now.isoformat(),
        actor_email=resolved_email,
        action=action,
        severity=severity,
        target_type=target_type,
        target_id=target_id,
        details_json=details_str,
    )

    log_row = SecurityAuditLog(
        actor_id=actor.id if actor is not None else None,
        actor_email=resolved_email,
        action=action,
        severity=severity,
        target_type=target_type,
        target_id=target_id,
        ip_address=ip_addr,
        user_agent=user_agent,
        details_json=details_str,
        prev_hash=prev_hash,
        entry_hash=entry_hash,
        created_at=now,
    )
    db.add(log_row)
    await db.flush()
    return log_row


async def verify_audit_chain(db: AsyncSession) -> tuple[bool, int, Optional[int]]:
    """Verify integrity of the entire SecurityAuditLog hash chain."""
    rows = (
        await db.execute(select(SecurityAuditLog).order_by(SecurityAuditLog.id.asc()))
    ).scalars().all()

    expected_prev = GENESIS_HASH
    for row in rows:
        ts = ensure_utc(row.created_at)
        ts_iso = ts.replace(microsecond=0).isoformat() if ts else ""
        recomputed = _compute_audit_hash(
            prev_hash=row.prev_hash,
            created_at_iso=ts_iso,
            actor_email=row.actor_email,
            action=row.action,
            severity=row.severity,
            target_type=row.target_type,
            target_id=row.target_id,
            details_json=row.details_json,
        )
        if row.prev_hash != expected_prev or row.entry_hash != recomputed:
            return False, len(rows), int(row.id)
        expected_prev = row.entry_hash

    return True, len(rows), None


async def get_or_create_policy(db: AsyncSession) -> LabSecurityPolicy:
    policy = (
        await db.execute(select(LabSecurityPolicy).where(LabSecurityPolicy.id == 1))
    ).scalar_one_or_none()
    if policy is None:
        policy = LabSecurityPolicy(
            id=1,
            require_approval_pin=True,
            lab_monthly_budget_cap_usd=500.0,
            max_manager_approval_usd=50.0,
            default_rate_limit_rpm=60,
            block_private_upstreams=False,
            budget_presets_json="[1, 5, 10, 20, 50, 100]",
        )
        db.add(policy)
        await db.commit()
        await db.refresh(policy)
    return policy


def parse_budget_presets(raw_json: str) -> list[float]:
    try:
        vals = json.loads(raw_json)
        if isinstance(vals, list):
            cleaned = sorted({round(float(x), 2) for x in vals if float(x) > 0})
            if cleaned:
                return cleaned
    except Exception:
        pass
    return [1.0, 5.0, 10.0, 20.0, 50.0, 100.0]


async def require_verified_approval_pin(
    db: AsyncSession,
    user: User,
    pin: Optional[str],
    request: Optional[Request],
    action_context: str,
) -> None:
    """Enforce Step-Up Approval PIN verification with brute-force lockout & audit trail."""
    policy = await get_or_create_policy(db)
    if not policy.require_approval_pin:
        return

    now = utcnow()
    locked_until = ensure_utc(user.pin_locked_until)
    if locked_until is not None and locked_until > now:
        remaining_min = max(1, int((locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Approval PIN is temporarily locked after too many failed attempts. Try again in {remaining_min} minute(s).",
        )

    if not user.approval_pin_hash:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="You must set your personal Approval PIN in Security & Budget before approving budgets or modifying vault secrets.",
        )

    if not pin or not pin.strip():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Approval PIN is required for this sensitive operation.",
        )

    if not verify_approval_pin_hash(pin.strip(), user.approval_pin_hash):
        user.pin_failed_attempts = int(user.pin_failed_attempts or 0) + 1
        remaining = MAX_PIN_FAILED_ATTEMPTS - user.pin_failed_attempts
        if user.pin_failed_attempts >= MAX_PIN_FAILED_ATTEMPTS:
            user.pin_locked_until = now + timedelta(minutes=PIN_LOCKOUT_MINUTES)
            await record_audit_event(
                db,
                "PIN_LOCKED",
                severity="critical",
                actor=user,
                target_type="user",
                target_id=str(user.id),
                request=request,
                details={
                    "context": action_context,
                    "failed_attempts": user.pin_failed_attempts,
                    "locked_minutes": PIN_LOCKOUT_MINUTES,
                },
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_423_LOCKED,
                detail=f"Incorrect PIN. Account approval PIN locked for {PIN_LOCKOUT_MINUTES} minutes due to repeated failures.",
            )

        await record_audit_event(
            db,
            "PIN_FAILED",
            severity="warning",
            actor=user,
            target_type="user",
            target_id=str(user.id),
            request=request,
            details={"context": action_context, "remaining_attempts": remaining},
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Invalid Approval PIN. {remaining} attempt(s) remaining before temporary lockout.",
        )

    # Reset lockout counter on valid PIN
    if user.pin_failed_attempts != 0 or user.pin_locked_until is not None:
        user.pin_failed_attempts = 0
        user.pin_locked_until = None


def maybe_reset_key_budget_period(api_key: ApiKey, now: Optional[datetime] = None) -> bool:
    """Reset `spent_usd` if the key's daily/weekly/monthly budget period has rolled over."""
    period = (api_key.budget_reset_period or "none").lower()
    if period == "none":
        return False

    current = now or utcnow()
    start = ensure_utc(api_key.budget_period_start) or ensure_utc(api_key.created_at) or current

    should_reset = False
    if period == "daily":
        should_reset = current.date() > start.date()
    elif period == "weekly":
        should_reset = current.isocalendar()[:2] > start.isocalendar()[:2]
    elif period == "monthly":
        should_reset = (current.year, current.month) > (start.year, start.month)

    if should_reset:
        api_key.spent_usd = 0.0
        api_key.budget_period_start = current
        return True
    return False


async def get_lab_monthly_spend_usd(db: AsyncSession) -> float:
    """Compute total lab USD spend in the current UTC month (from logs + OpenRouter synced keys)."""
    now = utcnow()
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)

    log_spend_res = await db.execute(
        select(func.coalesce(func.sum(ApiUsageLog.cost_usd), 0.0)).where(
            ApiUsageLog.timestamp >= month_start
        )
    )
    gateway_month_spend = float(log_spend_res.scalar_one() or 0.0)

    or_spend_res = await db.execute(
        select(func.coalesce(func.sum(ApiKey.spent_usd), 0.0)).where(
            ApiKey.provisioning_mode == "openrouter"
        )
    )
    openrouter_spend = float(or_spend_res.scalar_one() or 0.0)

    return round(gateway_month_spend + openrouter_spend, 4)
