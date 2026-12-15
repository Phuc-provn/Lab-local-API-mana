from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import ipaddress
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse

import jwt
from cryptography.fernet import Fernet, InvalidToken
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.config import settings
from app.models import UserRole

API_KEY_PREFIX = "lab_sk_"
PIN_PBKDF2_ITERATIONS = 600_000

BLOCKED_METADATA_HOSTS = frozenset(
    {
        "169.254.169.254",
        "169.254.170.2",
        "metadata.google.internal",
        "metadata.goog",
        "metadata",
        "100.100.100.200",
    }
)


def _get_vault_fernet() -> Fernet:
    """Derive a deterministic 32-byte Fernet key from VAULT_ENCRYPTION_KEY (or JWT_SECRET)."""
    raw_secret = (settings.vault_encryption_key or settings.jwt_secret).encode("utf-8")
    digest = hashlib.sha256(raw_secret).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str) -> str:
    """Encrypt an upstream device or provider master secret at rest (AES-128-CBC + HMAC-SHA256)."""
    return _get_vault_fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str) -> str:
    """Decrypt an encrypted vault secret."""
    try:
        return _get_vault_fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError(
            "Unable to decrypt stored vault secret (check VAULT_ENCRYPTION_KEY / JWT_SECRET)."
        ) from exc


def hash_approval_pin(pin: str) -> str:
    """Hash an approval PIN using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, PIN_PBKDF2_ITERATIONS)
    salt_b64 = base64.b64encode(salt).decode("ascii")
    dk_b64 = base64.b64encode(dk).decode("ascii")
    return f"pbkdf2_sha256${PIN_PBKDF2_ITERATIONS}${salt_b64}${dk_b64}"


def verify_approval_pin_hash(pin: str, stored_hash: str) -> bool:
    """Constant-time verification of an approval PIN against a stored PBKDF2 hash."""
    try:
        scheme, iter_str, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected = base64.b64decode(dk_b64.encode("ascii"))
        actual = hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def validate_upstream_url(url: str, block_private: bool = False) -> str:
    """Validate an upstream URL with strict SSRF protection against cloud metadata & unsafe targets."""
    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("Upstream URL must start with http:// or https:// and include a valid host.")
    if parsed.username or parsed.password:
        raise ValueError("Embedded credentials in Upstream URL are not allowed; use the Secret Vault instead.")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise ValueError("Upstream URL must contain a valid hostname.")

    if hostname in BLOCKED_METADATA_HOSTS:
        raise ValueError(f"SSRF protection blocked cloud metadata host '{hostname}'.")

    # Inspect literal IP addresses for link-local, multicast, unspecified, and optional private-IP blocking
    try:
        ip = ipaddress.ip_address(hostname)
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            raise ValueError(f"SSRF protection blocked unsafe IP address '{hostname}'.")
        if block_private and (ip.is_private or ip.is_loopback or ip.is_reserved):
            raise ValueError(
                f"Security policy blocks private/loopback upstream IP '{hostname}'."
            )
    except ValueError as exc:
        # Re-raise if it was our explicit security rejection, ignore if hostname is a domain name
        if "SSRF protection" in str(exc) or "Security policy" in str(exc):
            raise
        if block_private and hostname in ("localhost", "localhost.localdomain"):
            raise ValueError("Security policy blocks localhost upstream targets.")

    return cleaned


def hash_api_key(raw_key: str) -> str:
    """Return lowercase SHA-256 hex digest of a raw API key."""
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def mask_raw_key(raw_key: str) -> str:
    """Build a safe display prefix for any key format (lab_sk_...xxxx or sk-or-v1-...xxxx)."""
    if raw_key.startswith(API_KEY_PREFIX):
        return f"{API_KEY_PREFIX}...{raw_key[-4:]}"
    prefix = raw_key[:9] if len(raw_key) > 13 else raw_key[:4]
    suffix = raw_key[-4:] if len(raw_key) >= 4 else "****"
    return f"{prefix}...{suffix}"


def generate_api_key() -> tuple[str, str, str]:
    """Generate a cryptographically secure LabKey API key.

    Returns:
        (raw_key, masked_key_prefix, sha256_hash)
    """
    raw_key = f"{API_KEY_PREFIX}{secrets.token_urlsafe(32)}"
    key_prefix = mask_raw_key(raw_key)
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
