from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user
from app.models import ApiKey, ApiUsageLog, User, UserRole, ensure_utc
from app.schemas import ApiUsageLogOut, PaginatedUsageLogsOut

router = APIRouter(prefix="/api/v1/logs", tags=["Usage Logs"])


@router.get("", response_model=PaginatedUsageLogsOut)
async def list_usage_logs(
    api_key_id: Optional[uuid.UUID] = Query(default=None),
    method: Optional[str] = Query(default=None, max_length=16),
    status_group: Optional[Literal["2xx", "4xx", "5xx"]] = Query(default=None),
    status_code: Optional[int] = Query(default=None, ge=100, le=599),
    endpoint: Optional[str] = Query(default=None, max_length=200),
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PaginatedUsageLogsOut:
    filters = []

    if current_user.role == UserRole.MEMBER:
        filters.append(ApiKey.owner_id == current_user.id)

    if api_key_id is not None:
        filters.append(ApiUsageLog.api_key_id == api_key_id)

    if method and method.strip():
        filters.append(ApiUsageLog.method == method.strip().upper())

    if status_code is not None:
        filters.append(ApiUsageLog.status_code == status_code)
    elif status_group == "2xx":
        filters.append(ApiUsageLog.status_code >= 200)
        filters.append(ApiUsageLog.status_code < 300)
    elif status_group == "4xx":
        filters.append(ApiUsageLog.status_code >= 400)
        filters.append(ApiUsageLog.status_code < 500)
    elif status_group == "5xx":
        filters.append(ApiUsageLog.status_code >= 500)

    if endpoint and endpoint.strip():
        filters.append(ApiUsageLog.endpoint.ilike(f"%{endpoint.strip()}%"))

    if date_from is not None:
        filters.append(ApiUsageLog.timestamp >= ensure_utc(date_from))
    if date_to is not None:
        filters.append(ApiUsageLog.timestamp <= ensure_utc(date_to))

    count_stmt = (
        select(func.count(ApiUsageLog.id))
        .select_from(ApiUsageLog)
        .join(ApiKey, ApiUsageLog.api_key_id == ApiKey.id)
    )
    if filters:
        count_stmt = count_stmt.where(*filters)
    total = int((await db.execute(count_stmt)).scalar_one() or 0)

    data_stmt = (
        select(
            ApiUsageLog,
            ApiKey.name.label("api_key_name"),
            ApiKey.key_prefix.label("api_key_prefix"),
            User.full_name.label("owner_name"),
        )
        .join(ApiKey, ApiUsageLog.api_key_id == ApiKey.id)
        .join(User, ApiKey.owner_id == User.id)
    )
    if filters:
        data_stmt = data_stmt.where(*filters)

    data_stmt = (
        data_stmt.order_by(ApiUsageLog.timestamp.desc(), ApiUsageLog.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = (await db.execute(data_stmt)).all()

    items = [
        ApiUsageLogOut(
            id=log.id,
            api_key_id=log.api_key_id,
            api_key_name=api_key_name,
            api_key_prefix=api_key_prefix,
            owner_name=owner_name,
            endpoint=log.endpoint,
            method=log.method,
            status_code=log.status_code,
            ip_address=log.ip_address,
            response_time_ms=round(float(log.response_time_ms), 2),
            service_slug=log.service_slug,
            model_name=log.model_name,
            input_tokens=int(log.input_tokens or 0),
            output_tokens=int(log.output_tokens or 0),
            cost_usd=round(float(log.cost_usd or 0.0), 6),
            timestamp=ensure_utc(log.timestamp) or log.timestamp,
        )
        for log, api_key_name, api_key_prefix, owner_name in rows
    ]

    return PaginatedUsageLogsOut(items=items, total=total, limit=limit, offset=offset)
