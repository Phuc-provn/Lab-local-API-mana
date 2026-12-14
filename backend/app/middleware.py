from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timezone

from fastapi import BackgroundTasks, Request
from sqlalchemy import update
from starlette.middleware.base import BaseHTTPMiddleware

from app.database import AsyncSessionLocal
from app.models import ApiKey, ApiUsageLog

logger = logging.getLogger(__name__)


def _extract_client_ip(request: Request) -> str | None:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()[:64]
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return None


async def record_api_usage(
    session_factory,
    api_key_id: uuid.UUID,
    endpoint: str,
    method: str,
    status_code: int,
    ip_address: str | None,
    response_time_ms: float,
    update_last_used: bool,
) -> None:
    """Asynchronously persist an API usage log and update `api_keys.last_used_at`."""
    now = datetime.now(timezone.utc)
    try:
        async with session_factory() as session:
            log_entry = ApiUsageLog(
                api_key_id=api_key_id,
                endpoint=endpoint[:512],
                method=method[:16],
                status_code=status_code,
                ip_address=ip_address,
                response_time_ms=response_time_ms,
                timestamp=now,
            )
            session.add(log_entry)

            if update_last_used:
                await session.execute(
                    update(ApiKey)
                    .where(ApiKey.id == api_key_id)
                    .values(last_used_at=now)
                )

            await session.commit()
    except Exception:
        logger.exception("Failed to record API usage log for key %s", api_key_id)


class ApiKeyTrackingMiddleware(BaseHTTPMiddleware):
    """Non-blocking middleware that logs requests authenticated via `verify_api_key`.

    Uses Starlette/FastAPI BackgroundTasks so database writes occur after the HTTP
    response is sent to the caller.
    """

    async def dispatch(self, request: Request, call_next):
        start_time = time.perf_counter()
        response = await call_next(request)

        api_key_id = getattr(request.state, "verified_api_key_id", None)
        if api_key_id is not None:
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            update_last_used = bool(getattr(request.state, "update_last_used", True))
            client_ip = _extract_client_ip(request)
            session_factory = getattr(request.app.state, "session_factory", AsyncSessionLocal)

            tasks = BackgroundTasks()
            if response.background is not None:
                tasks.add_task(response.background)
            tasks.add_task(
                record_api_usage,
                session_factory=session_factory,
                api_key_id=api_key_id,
                endpoint=request.url.path,
                method=request.method,
                status_code=response.status_code,
                ip_address=client_ip,
                response_time_ms=elapsed_ms,
                update_last_used=update_last_used,
            )
            response.background = tasks

        return response
