from __future__ import annotations

import time
import uuid

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import get_or_create_policy, record_audit_event, require_verified_approval_pin
from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import ApiService, User, UserRole, api_key_services, ensure_utc, utcnow
from app.schemas import ApiServiceCreate, ApiServiceOut, ApiServiceUpdate, UpstreamProbeOut
from app.security import decrypt_secret, encrypt_secret, validate_upstream_url

router = APIRouter(prefix="/api/v1/services", tags=["API Services"])


def _build_service_out(
    svc: ApiService,
    key_count: int,
    reveal_upstream_config: bool,
) -> ApiServiceOut:
    return ApiServiceOut(
        id=svc.id,
        slug=svc.slug,
        name=svc.name,
        category=svc.category,
        provider_type=svc.provider_type or "custom",
        provisioning_mode=svc.provisioning_mode or "gateway",
        endpoint_prefix=svc.endpoint_prefix,
        description=svc.description,
        is_active=svc.is_active,
        gateway_path=f"/api/v1/gateway/{svc.slug}",
        has_upstream=bool(svc.upstream_url),
        upstream_url=svc.upstream_url if reveal_upstream_config else None,
        upstream_auth_header=svc.upstream_auth_header if reveal_upstream_config else None,
        upstream_auth_prefix=svc.upstream_auth_prefix if reveal_upstream_config else None,
        has_upstream_secret=bool(svc.upstream_auth_secret_enc),
        timeout_seconds=float(svc.timeout_seconds or 30.0),
        created_at=ensure_utc(svc.created_at) or utcnow(),
        key_count=key_count,
    )


async def _serialize_service(
    db: AsyncSession,
    service: ApiService,
    reveal_upstream_config: bool = True,
) -> ApiServiceOut:
    count_res = await db.execute(
        select(func.count(api_key_services.c.api_key_id)).where(
            api_key_services.c.service_id == service.id
        )
    )
    key_count = int(count_res.scalar_one() or 0)
    return _build_service_out(service, key_count, reveal_upstream_config)


@router.get("", response_model=list[ApiServiceOut])
async def list_services(
    include_inactive: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[ApiServiceOut]:
    key_counts_subq = (
        select(
            api_key_services.c.service_id,
            func.count(api_key_services.c.api_key_id).label("key_count"),
        )
        .group_by(api_key_services.c.service_id)
        .subquery()
    )

    stmt = select(
        ApiService,
        func.coalesce(key_counts_subq.c.key_count, 0).label("key_count"),
    ).outerjoin(key_counts_subq, ApiService.id == key_counts_subq.c.service_id)

    is_privileged = current_user.role in (UserRole.ADMIN, UserRole.MANAGER)
    if not include_inactive or not is_privileged:
        stmt = stmt.where(ApiService.is_active.is_(True))

    stmt = stmt.order_by(ApiService.category.asc(), ApiService.name.asc())
    rows = (await db.execute(stmt)).all()
    return [
        _build_service_out(svc, int(key_count or 0), reveal_upstream_config=is_privileged)
        for svc, key_count in rows
    ]


@router.post("", response_model=ApiServiceOut, status_code=status.HTTP_201_CREATED)
async def create_service(
    payload: ApiServiceCreate,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ApiServiceOut:
    policy = await get_or_create_policy(db)

    # Saving an encrypted provider master secret requires PIN step-up when policy enforces PIN
    if payload.upstream_auth_secret and payload.upstream_auth_secret.strip() and current_admin.approval_pin_hash:
        await require_verified_approval_pin(
            db, current_admin, payload.approval_pin, request, "create_service_secret"
        )

    slug = payload.slug.strip().lower()
    existing = (
        await db.execute(select(ApiService).where(ApiService.slug == slug))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A lab API service with slug '{slug}' already exists.",
        )

    endpoint_prefix = payload.endpoint_prefix.strip()
    if not endpoint_prefix.startswith("/"):
        endpoint_prefix = f"/{endpoint_prefix}"

    upstream_url: str | None = None
    if payload.upstream_url and payload.upstream_url.strip():
        try:
            upstream_url = validate_upstream_url(
                payload.upstream_url, block_private=policy.block_private_upstreams
            )
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    auth_header = (
        payload.upstream_auth_header.strip()
        if payload.upstream_auth_header and payload.upstream_auth_header.strip()
        else None
    )
    auth_prefix = payload.upstream_auth_prefix if payload.upstream_auth_prefix else None
    secret_enc = (
        encrypt_secret(payload.upstream_auth_secret.strip())
        if payload.upstream_auth_secret and payload.upstream_auth_secret.strip()
        else None
    )

    service = ApiService(
        slug=slug,
        name=payload.name.strip(),
        category=payload.category.strip().lower(),
        provider_type=payload.provider_type,
        provisioning_mode=payload.provisioning_mode,
        endpoint_prefix=endpoint_prefix,
        description=payload.description.strip() if payload.description else None,
        upstream_url=upstream_url,
        upstream_auth_header=auth_header,
        upstream_auth_prefix=auth_prefix,
        upstream_auth_secret_enc=secret_enc,
        timeout_seconds=payload.timeout_seconds,
        is_active=True,
    )
    db.add(service)
    await db.flush()
    await record_audit_event(
        db,
        "SERVICE_CREATED",
        severity="info",
        actor=current_admin,
        target_type="service",
        target_id=service.slug,
        request=request,
        details={
            "name": service.name,
            "provider_type": service.provider_type,
            "has_secret": bool(secret_enc),
        },
    )
    await db.commit()
    await db.refresh(service)
    return await _serialize_service(db, service, reveal_upstream_config=True)


@router.patch("/{service_id}", response_model=ApiServiceOut)
async def update_service(
    service_id: uuid.UUID,
    payload: ApiServiceUpdate,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ApiServiceOut:
    service = (
        await db.execute(select(ApiService).where(ApiService.id == service_id))
    ).scalar_one_or_none()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API service not found.")

    policy = await get_or_create_policy(db)
    touches_secret = bool(
        payload.clear_upstream_secret
        or (payload.upstream_auth_secret and payload.upstream_auth_secret.strip())
    )
    if touches_secret and current_admin.approval_pin_hash:
        await require_verified_approval_pin(
            db, current_admin, payload.approval_pin, request, "update_service_secret"
        )

    if payload.name is not None:
        service.name = payload.name.strip()
    if payload.category is not None:
        service.category = payload.category.strip().lower()
    if payload.provider_type is not None:
        service.provider_type = payload.provider_type
    if payload.provisioning_mode is not None:
        service.provisioning_mode = payload.provisioning_mode
    if payload.endpoint_prefix is not None:
        ep = payload.endpoint_prefix.strip()
        service.endpoint_prefix = ep if ep.startswith("/") else f"/{ep}"
    if payload.description is not None:
        service.description = payload.description.strip() or None
    if payload.is_active is not None:
        service.is_active = payload.is_active

    if payload.clear_upstream_url:
        service.upstream_url = None
    elif payload.upstream_url is not None:
        if payload.upstream_url.strip():
            try:
                service.upstream_url = validate_upstream_url(
                    payload.upstream_url, block_private=policy.block_private_upstreams
                )
            except ValueError as exc:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
        else:
            service.upstream_url = None

    if payload.upstream_auth_header is not None:
        service.upstream_auth_header = payload.upstream_auth_header.strip() or None
    if payload.upstream_auth_prefix is not None:
        service.upstream_auth_prefix = payload.upstream_auth_prefix or None

    if payload.clear_upstream_secret:
        service.upstream_auth_secret_enc = None
    elif payload.upstream_auth_secret is not None and payload.upstream_auth_secret.strip():
        service.upstream_auth_secret_enc = encrypt_secret(payload.upstream_auth_secret.strip())

    if payload.timeout_seconds is not None:
        service.timeout_seconds = payload.timeout_seconds

    await record_audit_event(
        db,
        "PROVIDER_SECRET_UPDATED" if touches_secret else "SERVICE_UPDATED",
        severity="warning" if touches_secret else "info",
        actor=current_admin,
        target_type="service",
        target_id=service.slug,
        request=request,
        details={"is_active": service.is_active, "touches_secret": touches_secret},
    )
    await db.commit()
    await db.refresh(service)
    return await _serialize_service(db, service, reveal_upstream_config=True)


@router.post("/{service_id}/probe", response_model=UpstreamProbeOut)
async def probe_service_upstream(
    service_id: uuid.UUID,
    request: Request,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> UpstreamProbeOut:
    service = (
        await db.execute(select(ApiService).where(ApiService.id == service_id))
    ).scalar_one_or_none()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API service not found.")
    if not service.upstream_url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upstream URL is not configured for this service.",
        )

    policy = await get_or_create_policy(db)
    try:
        validated_url = validate_upstream_url(
            service.upstream_url, block_private=policy.block_private_upstreams
        )
    except ValueError as exc:
        return UpstreamProbeOut(reachable=False, status_code=None, latency_ms=0.0, detail=str(exc))

    headers: dict[str, str] = {}
    if service.upstream_auth_header and service.upstream_auth_secret_enc:
        try:
            secret = decrypt_secret(service.upstream_auth_secret_enc)
            headers[service.upstream_auth_header] = f"{service.upstream_auth_prefix or ''}{secret}"
        except ValueError as exc:
            return UpstreamProbeOut(reachable=False, status_code=None, latency_ms=0.0, detail=str(exc))

    shared_client: httpx.AsyncClient | None = getattr(request.app.state, "gateway_http_client", None)
    start = time.perf_counter()
    try:
        if shared_client is not None:
            res = await shared_client.get(validated_url, headers=headers, timeout=5.0)
        else:
            async with httpx.AsyncClient(timeout=5.0, follow_redirects=False) as client:
                res = await client.get(validated_url, headers=headers)
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 1)
        return UpstreamProbeOut(
            reachable=True,
            status_code=res.status_code,
            latency_ms=elapsed_ms,
            detail=f"HTTP {res.status_code} response received from upstream.",
        )
    except httpx.TimeoutException:
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 1)
        return UpstreamProbeOut(
            reachable=False, status_code=None, latency_ms=elapsed_ms, detail="Connection timed out after 5s."
        )
    except httpx.RequestError as exc:
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 1)
        return UpstreamProbeOut(
            reachable=False,
            status_code=None,
            latency_ms=elapsed_ms,
            detail=f"Unable to reach upstream: {exc.__class__.__name__}",
        )


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_service(
    service_id: uuid.UUID,
    request: Request,
    current_admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    service = (
        await db.execute(select(ApiService).where(ApiService.id == service_id))
    ).scalar_one_or_none()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API service not found.")

    slug = service.slug
    await db.delete(service)
    await record_audit_event(
        db,
        "SERVICE_DELETED",
        severity="warning",
        actor=current_admin,
        target_type="service",
        target_id=slug,
        request=request,
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
