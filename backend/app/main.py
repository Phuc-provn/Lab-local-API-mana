from __future__ import annotations

from contextlib import asynccontextmanager

import httpx
from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import AsyncSessionLocal, get_db
from app.middleware import ApiKeyTrackingMiddleware
from app.routers import (
    analytics,
    auth,
    gateway,
    keys,
    lab,
    logs,
    requests as key_requests,
    security_admin,
    services,
    users,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Shared connection-pooled HTTP client for Reverse Proxy Gateway forwarding
    if getattr(app.state, "gateway_http_client", None) is None:
        app.state.gateway_http_client = httpx.AsyncClient(
            follow_redirects=False,
            limits=httpx.Limits(max_connections=100, max_keepalive_connections=30),
        )
        owns_client = True
    else:
        owns_client = False

    try:
        yield
    finally:
        if owns_client and app.state.gateway_http_client is not None:
            await app.state.gateway_http_client.aclose()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="1.1.0",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    app.state.session_factory = AsyncSessionLocal
    app.state.gateway_http_client = None

    # Non-blocking async API key usage tracking middleware (inner)
    app.add_middleware(ApiKeyTrackingMiddleware)

    # CORS middleware (outermost so preflight & error responses always include CORS headers)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Register routers
    app.include_router(auth.router)
    app.include_router(users.router)
    app.include_router(services.router)
    app.include_router(keys.router)
    app.include_router(key_requests.router)
    app.include_router(logs.router)
    app.include_router(analytics.router)
    app.include_router(security_admin.router)
    app.include_router(lab.router)
    app.include_router(gateway.router)

    @app.get("/health", tags=["Health"])
    async def health_check(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
        await db.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}

    return app


app = create_app()
