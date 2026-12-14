from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Body, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import enforce_service_scope, verify_api_key
from app.models import ApiKey

router = APIRouter(prefix="/api/v1/lab", tags=["Protected Lab Endpoints"])


def _client_ip(request: Request) -> str | None:
    return (
        request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        or (request.client.host if request.client else None)
    )


@router.get("/test")
async def test_protected_endpoint(
    request: Request,
    api_key: ApiKey = Depends(verify_api_key),
) -> dict[str, Any]:
    """Sample protected internal lab endpoint for testing X-API-Key authentication and usage tracking."""
    return {
        "status": "ok",
        "message": "API key authenticated and request logged.",
        "api_key": {
            "id": str(api_key.id),
            "name": api_key.name,
            "key_prefix": api_key.key_prefix,
            "owner": api_key.owner.full_name if api_key.owner else None,
            "owner_email": api_key.owner.email if api_key.owner else None,
            "allowed_services": [s.slug for s in (api_key.services or [])],
        },
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
        "request_ip": _client_ip(request),
    }


@router.post("/echo")
async def echo_protected_endpoint(
    payload: dict[str, Any] = Body(default_factory=dict),
    api_key: ApiKey = Depends(verify_api_key),
) -> dict[str, Any]:
    """Sample POST protected endpoint to test write-method API key tracking."""
    return {
        "status": "ok",
        "key_prefix": api_key.key_prefix,
        "key_name": api_key.name,
        "allowed_services": [s.slug for s in (api_key.services or [])],
        "echo": payload,
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/services/{service_slug}/test")
async def test_scoped_service_endpoint(
    service_slug: str,
    request: Request,
    api_key: ApiKey = Depends(verify_api_key),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Protected endpoint that verifies BOTH the API key and its scope for a specific lab service/device."""
    service = await enforce_service_scope(api_key, service_slug, db)
    return {
        "status": "ok",
        "message": f"Access granted to {service.name}.",
        "service": {
            "slug": service.slug,
            "name": service.name,
            "category": service.category,
            "endpoint_prefix": service.endpoint_prefix,
        },
        "api_key": {
            "id": str(api_key.id),
            "name": api_key.name,
            "key_prefix": api_key.key_prefix,
            "owner": api_key.owner.full_name if api_key.owner else None,
        },
        "server_time_utc": datetime.now(timezone.utc).isoformat(),
        "request_ip": _client_ip(request),
    }


@router.post("/verify")
async def verify_external_device_call(
    payload: dict[str, Any] = Body(default_factory=dict),
    api_key: ApiKey = Depends(verify_api_key),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Central verification endpoint for external lab hardware (GPU servers, Edge devices).

    Hardware gateways forward `X-API-Key` and optional `{"service": "gpu-1"}` to validate access.
    """
    service_slug = payload.get("service")
    service_info = None
    if service_slug:
        svc = await enforce_service_scope(api_key, str(service_slug), db)
        service_info = {"slug": svc.slug, "name": svc.name, "category": svc.category}

    return {
        "authorized": True,
        "key_id": str(api_key.id),
        "key_name": api_key.name,
        "owner_email": api_key.owner.email if api_key.owner else None,
        "service": service_info,
        "allowed_services": [s.slug for s in (api_key.services or [])],
    }
