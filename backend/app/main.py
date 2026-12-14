from __future__ import annotations

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import AsyncSessionLocal, get_db
from app.middleware import ApiKeyTrackingMiddleware
from app.routers import analytics, auth, keys, lab, logs, requests as key_requests, services, users


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
    )

    app.state.session_factory = AsyncSessionLocal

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
    app.include_router(lab.router)

    @app.get("/health", tags=["Health"])
    async def health_check(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
        await db.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}

    return app


app = create_app()
