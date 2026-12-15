"""Idempotent database bootstrap for fresh deployments.

Ensures the singleton LabSecurityPolicy row exists and seeds the 5 default
external AI API providers when the `api_services` table is completely empty.
Safe to run on every container boot via `python -m app.bootstrap`.
"""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import get_or_create_policy
from app.database import AsyncSessionLocal, engine
from app.models import ApiService

logger = logging.getLogger(__name__)

DEFAULT_AI_SERVICES: list[dict[str, object]] = [
    {
        "slug": "openai-chatgpt",
        "name": "OpenAI — ChatGPT (GPT-4o / o3)",
        "category": "llm",
        "provider_type": "openai",
        "provisioning_mode": "gateway",
        "endpoint_prefix": "/api/v1/gateway/openai-chatgpt",
        "description": "OpenAI ChatGPT, GPT-4o, o3, and OpenAI Images API routed via LabKey Gateway.",
        "upstream_url": "https://api.openai.com",
        "upstream_auth_header": "Authorization",
        "upstream_auth_prefix": "Bearer ",
        "timeout_seconds": 120.0,
    },
    {
        "slug": "anthropic-claude",
        "name": "Anthropic — Claude (Sonnet / Opus)",
        "category": "llm",
        "provider_type": "anthropic",
        "provisioning_mode": "gateway",
        "endpoint_prefix": "/api/v1/gateway/anthropic-claude",
        "description": "Anthropic Claude Messages API (Claude Code CLI, Cline, Python SDK) via LabKey Gateway.",
        "upstream_url": "https://api.anthropic.com",
        "upstream_auth_header": "x-api-key",
        "upstream_auth_prefix": "",
        "timeout_seconds": 120.0,
    },
    {
        "slug": "google-gemini",
        "name": "Google — Gemini API",
        "category": "llm",
        "provider_type": "gemini",
        "provisioning_mode": "gateway",
        "endpoint_prefix": "/api/v1/gateway/google-gemini",
        "description": "Google Gemini Developer API (Gemini 2.5 Flash/Pro, Antigravity CLI, google-genai SDK).",
        "upstream_url": "https://generativelanguage.googleapis.com",
        "upstream_auth_header": "x-goog-api-key",
        "upstream_auth_prefix": "",
        "timeout_seconds": 120.0,
    },
    {
        "slug": "nano-banana",
        "name": "Google — Nano Banana (Image Gen)",
        "category": "vision",
        "provider_type": "gemini",
        "provisioning_mode": "gateway",
        "endpoint_prefix": "/api/v1/gateway/nano-banana",
        "description": "Google Nano Banana / Gemini Image Generation models with per-image USD metering.",
        "upstream_url": "https://generativelanguage.googleapis.com",
        "upstream_auth_header": "x-goog-api-key",
        "upstream_auth_prefix": "",
        "timeout_seconds": 120.0,
    },
]


async def bootstrap_defaults(db: AsyncSession) -> int:
    """Ensure singleton policy exists and seed default AI services if none exist yet.

    Returns the number of newly seeded services.
    """
    await get_or_create_policy(db)

    existing_count = int(
        (await db.execute(select(func.count()).select_from(ApiService))).scalar_one() or 0
    )
    if existing_count > 0:
        return 0

    for item in DEFAULT_AI_SERVICES:
        db.add(ApiService(**item))
    await db.commit()
    return len(DEFAULT_AI_SERVICES)


async def _main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    try:
        async with AsyncSessionLocal() as session:
            seeded = await bootstrap_defaults(session)
            if seeded:
                logger.info("Bootstrapped %d default AI API providers and security policy.", seeded)
            else:
                logger.info("AI API providers already present; verified default security policy.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(_main())
