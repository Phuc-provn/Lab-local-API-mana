from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import ApiService, User, UserRole, api_key_services, ensure_utc, utcnow
from app.schemas import ApiServiceCreate, ApiServiceOut, ApiServiceUpdate

router = APIRouter(prefix="/api/v1/services", tags=["API Services"])


async def _serialize_service(db: AsyncSession, service: ApiService) -> ApiServiceOut:
    count_res = await db.execute(
        select(func.count(api_key_services.c.api_key_id)).where(
            api_key_services.c.service_id == service.id
        )
    )
    key_count = int(count_res.scalar_one() or 0)
    return ApiServiceOut(
        id=service.id,
        slug=service.slug,
        name=service.name,
        category=service.category,
        endpoint_prefix=service.endpoint_prefix,
        description=service.description,
        is_active=service.is_active,
        created_at=ensure_utc(service.created_at) or utcnow(),
        key_count=key_count,
    )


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

    if not include_inactive or current_user.role == UserRole.MEMBER:
        stmt = stmt.where(ApiService.is_active.is_(True))

    stmt = stmt.order_by(ApiService.category.asc(), ApiService.name.asc())
    rows = (await db.execute(stmt)).all()
    return [
        ApiServiceOut(
            id=svc.id,
            slug=svc.slug,
            name=svc.name,
            category=svc.category,
            endpoint_prefix=svc.endpoint_prefix,
            description=svc.description,
            is_active=svc.is_active,
            created_at=ensure_utc(svc.created_at) or utcnow(),
            key_count=int(key_count or 0),
        )
        for svc, key_count in rows
    ]


@router.post("", response_model=ApiServiceOut, status_code=status.HTTP_201_CREATED)
async def create_service(
    payload: ApiServiceCreate,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ApiServiceOut:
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

    service = ApiService(
        slug=slug,
        name=payload.name.strip(),
        category=payload.category.strip().lower(),
        endpoint_prefix=endpoint_prefix,
        description=payload.description.strip() if payload.description else None,
        is_active=True,
    )
    db.add(service)
    await db.commit()
    await db.refresh(service)
    return await _serialize_service(db, service)


@router.patch("/{service_id}", response_model=ApiServiceOut)
async def update_service(
    service_id: uuid.UUID,
    payload: ApiServiceUpdate,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> ApiServiceOut:
    service = (
        await db.execute(select(ApiService).where(ApiService.id == service_id))
    ).scalar_one_or_none()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API service not found.")

    if payload.name is not None:
        service.name = payload.name.strip()
    if payload.category is not None:
        service.category = payload.category.strip().lower()
    if payload.endpoint_prefix is not None:
        ep = payload.endpoint_prefix.strip()
        service.endpoint_prefix = ep if ep.startswith("/") else f"/{ep}"
    if payload.description is not None:
        service.description = payload.description.strip() or None
    if payload.is_active is not None:
        service.is_active = payload.is_active

    await db.commit()
    await db.refresh(service)
    return await _serialize_service(db, service)


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_service(
    service_id: uuid.UUID,
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Response:
    service = (
        await db.execute(select(ApiService).where(ApiService.id == service_id))
    ).scalar_one_or_none()
    if service is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API service not found.")

    await db.delete(service)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
