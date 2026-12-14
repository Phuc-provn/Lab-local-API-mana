from __future__ import annotations

import asyncio
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.config import settings
from app.models import UserRole

API_KEY_PREFIX = "lab_sk_"


def hash_api_key(raw_key: str) -> str:
    """Return lowercase SHA-256 hex digest of a raw API key."""
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def generate_api_key() -> tuple[str, str, str]:
    """Generate a cryptographically secure API key.

    Returns:
        (raw_key, masked_key_prefix, sha256_hash)
    """
    raw_key = f"{API_KEY_PREFIX}{secrets.token_urlsafe(32)}"
    key_prefix = f"{API_KEY_PREFIX}...{raw_key[-4:]}"
    key_hash = hash_api_key(raw_key)
    return raw_key, key_prefix, key_hash


def create_access_token(user_id: uuid.UUID, email: str, role: UserRole) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {
        "sub": str(user_id),
        "email": email,
        "role": role.value,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    return jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[settings.jwt_algorithm],
    )


def _verify_google_token_sync(credential: str, client_id: str) -> dict[str, Any]:
    return google_id_token.verify_oauth2_token(
        credential,
        google_requests.Request(),
        client_id,
    )


async def verify_google_id_token(credential: str) -> dict[str, Any]:
    """Verify Google OAuth 2.0 ID token off the main event loop."""
    if not settings.google_client_id:
        raise ValueError("GOOGLE_CLIENT_ID is not configured on the server.")

    idinfo = await asyncio.to_thread(
        _verify_google_token_sync,
        credential,
        settings.google_client_id,
    )

    issuer = idinfo.get("iss")
    if issuer not in ("accounts.google.com", "https://accounts.google.com"):
        raise ValueError("Invalid Google token issuer.")

    if not idinfo.get("email") or not idinfo.get("email_verified"):
        raise ValueError("Google account email must be verified.")

    return idinfo


def is_email_authorized(email: str) -> bool:
    """Check whether an email matches INITIAL_ADMIN_EMAIL, ALLOWED_EMAILS, or ALLOWED_DOMAINS."""
    normalized = email.strip().lower()
    if "@" not in normalized:
        return False

    if settings.initial_admin_email and normalized == settings.initial_admin_email.strip().lower():
        return True

    if normalized in settings.allowed_emails_list:
        return True

    domain = normalized.rsplit("@", 1)[1]
    if "*" in settings.allowed_domains_list or domain in settings.allowed_domains_list:
        return True

    return False
