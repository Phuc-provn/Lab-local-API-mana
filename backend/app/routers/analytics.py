from __future__ import annotations

from datetime import datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import get_lab_monthly_spend_usd, get_or_create_policy
from app.database import get_db
from app.dependencies import get_current_user
from app.models import ApiKey, ApiKeyRequest, ApiUsageLog, RequestStatus, User, UserRole
from app.schemas import (
    AnalyticsOverviewOut,
    DailyUsagePoint,
    DashboardKPIs,
    TopKeyStat,
    TopMemberStat,
)

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics"])


@router.get("/overview", response_model=AnalyticsOverviewOut)
async def get_analytics_overview(
    days: int = Query(default=14, ge=1, le=90),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsOverviewOut:
    now = datetime.now(timezone.utc)
    today_start = datetime.combine(now.date(), time.min, tzinfo=timezone.utc)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    start_date = (now - timedelta(days=days - 1)).date()
    window_start = datetime.combine(start_date, time.min, tzinfo=timezone.utc)

    is_member = current_user.role == UserRole.MEMBER
    policy = await get_or_create_policy(db)

    # 1. Active & Total Keys
    key_scope = [ApiKey.owner_id == current_user.id] if is_member else []
    total_keys = int((await db.execute(select(func.count(ApiKey.id)).where(*key_scope))).scalar_one() or 0)

    active_keys_stmt = select(func.count(ApiKey.id)).where(
        *key_scope,
        ApiKey.is_active.is_(True),
        or_(ApiKey.expires_at.is_(None), ApiKey.expires_at > now),
    )
    total_active_keys = int((await db.execute(active_keys_stmt)).scalar_one() or 0)

    # 2. Pending Requests
    pending_stmt = select(func.count(ApiKeyRequest.id)).where(
        ApiKeyRequest.status == RequestStatus.PENDING
    )
    if is_member:
        pending_stmt = pending_stmt.where(ApiKeyRequest.requester_id == current_user.id)
    pending_requests = int((await db.execute(pending_stmt)).scalar_one() or 0)

    # 3. Requests Today, Period Latency, Error Rate, Tokens & Monthly Spend
    log_scope = [ApiKey.owner_id == current_user.id] if is_member else []

    today_stmt = (
        select(func.count(ApiUsageLog.id))
        .select_from(ApiUsageLog)
        .join(ApiKey, ApiUsageLog.api_key_id == ApiKey.id)
        .where(*log_scope, ApiUsageLog.timestamp >= today_start)
    )
    total_requests_today = int((await db.execute(today_stmt)).scalar_one() or 0)

    period_agg_stmt = (
        select(
            func.count(ApiUsageLog.id).label("total"),
            func.coalesce(func.avg(ApiUsageLog.response_time_ms), 0.0).label("avg_ms"),
            func.coalesce(
                func.sum(case((ApiUsageLog.status_code >= 400, 1), else_=0)),
                0,
            ).label("errors"),
            func.coalesce(func.sum(ApiUsageLog.input_tokens + ApiUsageLog.output_tokens), 0).label(
                "total_tokens"
            ),
        )
        .select_from(ApiUsageLog)
        .join(ApiKey, ApiUsageLog.api_key_id == ApiKey.id)
        .where(*log_scope, ApiUsageLog.timestamp >= window_start)
    )
    period_row = (await db.execute(period_agg_stmt)).one()
    period_total = int(period_row.total or 0)
    avg_response_time_ms = round(float(period_row.avg_ms or 0.0), 1)
    period_errors = int(period_row.errors or 0)
    error_rate_percent = round((period_errors / period_total) * 100.0, 1) if period_total > 0 else 0.0
    total_tokens_period = int(period_row.total_tokens or 0)

    if is_member:
        mem_gw_spend = float(
            (
                await db.execute(
                    select(func.coalesce(func.sum(ApiUsageLog.cost_usd), 0.0))
                    .select_from(ApiUsageLog)
                    .join(ApiKey, ApiUsageLog.api_key_id == ApiKey.id)
                    .where(ApiKey.owner_id == current_user.id, ApiUsageLog.timestamp >= month_start)
                )
            ).scalar_one()
            or 0.0
        )
        mem_or_spend = float(
            (
                await db.execute(
                    select(func.coalesce(func.sum(ApiKey.spent_usd), 0.0)).where(
                        ApiKey.owner_id == current_user.id, ApiKey.provisioning_mode == "openrouter"
                    )
                )
            ).scalar_one()
            or 0.0
        )
        total_spend_month_usd = round(mem_gw_spend + mem_or_spend, 4)
        lab_cap = None
    else:
        total_spend_month_usd = await get_lab_monthly_spend_usd(db)
        lab_cap = policy.lab_monthly_budget_cap_usd

    # 4. Daily Time-Series (requests, errors & USD cost)
    day_col = func.date(ApiUsageLog.timestamp).label("day")
    daily_stmt = (
        select(
            day_col,
            func.count(ApiUsageLog.id).label("requests"),
            func.coalesce(
                func.sum(case((ApiUsageLog.status_code >= 400, 1), else_=0)),
                0,
            ).label("errors"),
            func.coalesce(func.avg(ApiUsageLog.response_time_ms), 0.0).label("avg_ms"),
            func.coalesce(func.sum(ApiUsageLog.cost_usd), 0.0).label("cost_usd"),
        )
        .select_from(ApiUsageLog)
        .join(ApiKey, ApiUsageLog.api_key_id == ApiKey.id)
        .where(*log_scope, ApiUsageLog.timestamp >= window_start)
        .group_by(day_col)
        .order_by(day_col.asc())
    )
    daily_rows = (await db.execute(daily_stmt)).all()
    daily_map: dict[str, DailyUsagePoint] = {}
    for row in daily_rows:
        date_key = str(row.day)[:10]
        daily_map[date_key] = DailyUsagePoint(
            date=date_key,
            requests=int(row.requests or 0),
            errors=int(row.errors or 0),
            avg_response_time_ms=round(float(row.avg_ms or 0.0), 1),
            cost_usd=round(float(row.cost_usd or 0.0), 4),
        )

    requests_over_time: list[DailyUsagePoint] = []
    for offset_day in range(days):
        d_str = (start_date + timedelta(days=offset_day)).isoformat()
        requests_over_time.append(
            daily_map.get(
                d_str,
                DailyUsagePoint(
                    date=d_str, requests=0, errors=0, avg_response_time_ms=0.0, cost_usd=0.0
                ),
            )
        )

    # 5. Top Active API Keys
    top_keys_stmt = (
        select(
            ApiKey.id,
            ApiKey.name,
            ApiKey.key_prefix,
            ApiKey.spent_usd,
            User.full_name,
            User.email,
            func.count(ApiUsageLog.id).label("request_count"),
            func.coalesce(func.avg(ApiUsageLog.response_time_ms), 0.0).label("avg_ms"),
        )
        .join(User, ApiKey.owner_id == User.id)
        .join(ApiUsageLog, ApiUsageLog.api_key_id == ApiKey.id)
        .where(*log_scope, ApiUsageLog.timestamp >= window_start)
        .group_by(
            ApiKey.id, ApiKey.name, ApiKey.key_prefix, ApiKey.spent_usd, User.full_name, User.email
        )
        .order_by(func.count(ApiUsageLog.id).desc())
        .limit(8)
    )
    top_keys = [
        TopKeyStat(
            api_key_id=row.id,
            key_name=row.name,
            key_prefix=row.key_prefix,
            owner_name=row.full_name,
            owner_email=row.email,
            request_count=int(row.request_count or 0),
            avg_response_time_ms=round(float(row.avg_ms or 0.0), 1),
            spent_usd=round(float(row.spent_usd or 0.0), 4),
        )
        for row in (await db.execute(top_keys_stmt)).all()
    ]

    # 6. Top Active Members
    top_members_stmt = (
        select(
            User.id,
            User.full_name,
            User.email,
            func.count(func.distinct(ApiKey.id)).label("key_count"),
            func.count(ApiUsageLog.id).label("request_count"),
            func.coalesce(func.sum(ApiUsageLog.cost_usd), 0.0).label("spent_usd"),
        )
        .join(ApiKey, ApiKey.owner_id == User.id)
        .join(ApiUsageLog, ApiUsageLog.api_key_id == ApiKey.id)
        .where(*log_scope, ApiUsageLog.timestamp >= window_start)
        .group_by(User.id, User.full_name, User.email)
        .order_by(func.count(ApiUsageLog.id).desc())
        .limit(8)
    )
    top_members = [
        TopMemberStat(
            user_id=row.id,
            full_name=row.full_name,
            email=row.email,
            key_count=int(row.key_count or 0),
            request_count=int(row.request_count or 0),
            spent_usd=round(float(row.spent_usd or 0.0), 4),
        )
        for row in (await db.execute(top_members_stmt)).all()
    ]

    return AnalyticsOverviewOut(
        range_days=days,
        kpis=DashboardKPIs(
            total_active_keys=total_active_keys,
            total_keys=total_keys,
            total_requests_today=total_requests_today,
            avg_response_time_ms=avg_response_time_ms,
            pending_requests=pending_requests,
            error_rate_percent=error_rate_percent,
            total_spend_month_usd=total_spend_month_usd,
            lab_monthly_budget_cap_usd=lab_cap,
            total_tokens_period=total_tokens_period,
        ),
        requests_over_time=requests_over_time,
        top_keys=top_keys,
        top_members=top_members,
    )
