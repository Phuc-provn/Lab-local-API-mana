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

NO_STORE_PREFIXES = ("/auth/", "/api/v1/keys", "/api/v1/requests", "/api/v1/security")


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
    service_slug: str | None = None,
    model_name: str | None = None,
    input_tokens: int = 0,
    output_tokens: int = 0,
    cost_usd: float = 0.0,
) -> None:
    """Asynchronously persist an API usage log, update `last_used_at`, and atomically charge `spent_usd`."""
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
                service_slug=service_slug[:64] if service_slug else None,
                model_name=model_name[:128] if model_name else None,
                input_tokens=max(0, int(input_tokens or 0)),
                output_tokens=max(0, int(output_tokens or 0)),
                cost_usd=round(max(0.0, float(cost_usd or 0.0)), 6),
                timestamp=now,
            )
            session.add(log_entry)

            update_values: dict = {}
            if update_last_used:
                update_values["last_used_at"] = now
            if cost_usd and cost_usd > 0:
                update_values["spent_usd"] = ApiKey.spent_usd + round(float(cost_usd), 6)

            if update_values:
                await session.execute(
                    update(ApiKey)
                    .where(ApiKey.id == api_key_id)
                    .values(**update_values)
                )

            await session.commit()
    except Exception:
        logger.exception("Failed to record API usage log for key %s", api_key_id)


class ApiKeyTrackingMiddleware(BaseHTTPMiddleware):
    """Non-blocking middleware that logs API key usage + USD metering and applies security headers."""

    async def dispatch(self, request: Request, call_next):
        start_time = time.perf_counter()
        response = await call_next(request)

        # Defense-in-depth HTTP security headers
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if any(request.url.path.startswith(p) for p in NO_STORE_PREFIXES):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        api_key_id = getattr(request.state, "verified_api_key_id", None)
        if api_key_id is not None:
            elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            update_last_used = bool(getattr(request.state, "update_last_used", True))
            client_ip = _extract_client_ip(request)
            session_factory = getattr(request.app.state, "session_factory", AsyncSessionLocal)

            service_slug = getattr(request.state, "metered_service_slug", None)
            model_name = getattr(request.state, "metered_model_name", None)
            input_tokens = int(getattr(request.state, "metered_input_tokens", 0) or 0)
            output_tokens = int(getattr(request.state, "metered_output_tokens", 0) or 0)
            cost_usd = float(getattr(request.state, "metered_cost_usd", 0.0) or 0.0)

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
                service_slug=service_slug,
                model_name=model_name,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                cost_usd=cost_usd,
            )
            response.background = tasks

        return response
