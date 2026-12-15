from __future__ import annotations

import json
import logging
from typing import Optional
from urllib.parse import parse_qsl, urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import (
    get_lab_monthly_spend_usd,
    get_or_create_policy,
    maybe_reset_key_budget_period,
    record_audit_event,
)
from app.database import get_db
from app.dependencies import enforce_service_scope, verify_api_key
from app.models import ApiKey
from app.pricing import extract_usage_and_cost
from app.security import decrypt_secret, validate_upstream_url

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/gateway", tags=["Reverse Proxy AI Gateway"])

PROXY_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]
MAX_GATEWAY_BODY_BYTES = 10 * 1024 * 1024  # 10 MB DoS protection cap

# Hop-by-hop + client auth headers stripped before forwarding to AI providers or hardware
STRIPPED_REQUEST_HEADERS = frozenset(
    {
        "host",
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "content-length",
        "x-api-key",
        "x-goog-api-key",
        "authorization",
        "cookie",
    }
)

STRIPPED_RESPONSE_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "content-encoding",
        "content-length",
        "set-cookie",
        "openai-organization",
        "openai-project",
    }
)

BILLING_EXHAUSTION_MARKERS: tuple[str, ...] = (
    "insufficient_quota",
    "credit_balance_exhausted",
    "credit balance is too low",
    "credit balance",
    "exceeded your current quota",
    "billing_hard_limit_reached",
    "billing hard limit",
    "purchase credits",
    "billing account",
    "account is not active",
    "payment required",
    "spending limit",
)


def _detect_upstream_billing_exhaustion(status_code: int, response_bytes: bytes) -> Optional[str]:
    """Detect upstream AI provider credit exhaustion without logging sensitive payloads."""
    if status_code not in (400, 402, 403, 429):
        return None

    summary_parts: list[str] = []
    if response_bytes:
        try:
            payload = json.loads(response_bytes)
            if isinstance(payload, dict):
                err_obj = payload.get("error")
                if isinstance(err_obj, dict):
                    for key in ("code", "type", "status", "message"):
                        val = err_obj.get(key)
                        if isinstance(val, str) and val.strip():
                            summary_parts.append(val.strip())
                elif isinstance(err_obj, str) and err_obj.strip():
                    summary_parts.append(err_obj.strip())
                elif isinstance(payload.get("message"), str) and payload["message"].strip():
                    summary_parts.append(payload["message"].strip())
        except Exception:
            snippet = response_bytes[:512].decode("utf-8", errors="ignore").strip()
            if snippet:
                summary_parts.append(snippet)

    combined = " · ".join(summary_parts)
    lowered = combined.lower()

    if status_code == 402:
        return (combined[:220] if combined else "Provider returned HTTP 402 Payment Required")

    if any(marker in lowered for marker in BILLING_EXHAUSTION_MARKERS):
        return combined[:220] if combined else f"Provider billing/quota exhausted (HTTP {status_code})"

    return None


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else None


async def _proxy_to_upstream(
    service_slug: str,
    upstream_path: str,
    request: Request,
    api_key: ApiKey,
    db: AsyncSession,
) -> Response:
    # 1. Verify API key has scope permission for the target AI provider / lab service
    service = await enforce_service_scope(api_key, service_slug, db)
    request.state.metered_service_slug = service.slug

    if not service.upstream_url:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Upstream URL is not configured for service '{service.name}' ({service.slug}).",
        )

    # 2. Enforce SSRF policy at request time as well as config time
    policy = await get_or_create_policy(db)
    try:
        validated_base = validate_upstream_url(
            service.upstream_url, block_private=policy.block_private_upstreams
        )
    except ValueError as exc:
        await record_audit_event(
            db,
            "SSRF_BLOCKED",
            severity="critical",
            actor_email=api_key.owner.email if api_key.owner else None,
            target_type="service",
            target_id=service.slug,
            request=request,
            details={"reason": str(exc)},
        )
        await db.commit()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    # 3. Enforce per-key USD hard budget cap (with automatic period rollover reset)
    if maybe_reset_key_budget_period(api_key):
        await db.commit()

    if api_key.budget_limit_usd is not None and float(api_key.spent_usd or 0.0) >= float(
        api_key.budget_limit_usd
    ):
        await record_audit_event(
            db,
            "BUDGET_EXCEEDED_BLOCK",
            severity="warning",
            actor_email=api_key.owner.email if api_key.owner else None,
            target_type="api_key",
            target_id=str(api_key.id),
            request=request,
            details={
                "key_name": api_key.name,
                "spent_usd": round(float(api_key.spent_usd or 0.0), 4),
                "limit_usd": round(float(api_key.budget_limit_usd), 4),
                "service": service.slug,
            },
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"API key budget limit reached (${api_key.spent_usd:.2f} / "
                f"${api_key.budget_limit_usd:.2f}). Ask a lab admin to top up your key."
            ),
        )

    # 4. Enforce lab-wide monthly spending circuit breaker
    if policy.lab_monthly_budget_cap_usd is not None:
        monthly_spend = await get_lab_monthly_spend_usd(db)
        if monthly_spend >= float(policy.lab_monthly_budget_cap_usd):
            await record_audit_event(
                db,
                "LAB_MONTHLY_CAP_BLOCK",
                severity="critical",
                actor_email=api_key.owner.email if api_key.owner else None,
                target_type="policy",
                target_id="1",
                request=request,
                details={
                    "monthly_spend_usd": monthly_spend,
                    "monthly_cap_usd": policy.lab_monthly_budget_cap_usd,
                    "service": service.slug,
                },
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Lab monthly spending cap has been reached. Contact a lab administrator.",
            )

    # 5. Enforce request payload size limit (10 MB)
    body = await request.body()
    if len(body) > MAX_GATEWAY_BODY_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Request payload exceeds the 10 MB gateway security limit.",
        )

    # 6. Construct target URL preserving subpath & safe query string (strip client ?key= token)
    clean_path = upstream_path.lstrip("/")
    target_url = f"{validated_base}/{clean_path}" if clean_path else validated_base
    if request.url.query:
        safe_params = [(k, v) for k, v in parse_qsl(request.url.query, keep_blank_values=True) if k.lower() != "key"]
        if safe_params:
            target_url = f"{target_url}?{urlencode(safe_params)}"

    # 7. Sanitize incoming headers & inject encrypted provider/device master key from Vault
    forward_headers: dict[str, str] = {}
    for header_name, header_val in request.headers.items():
        if header_name.lower() not in STRIPPED_REQUEST_HEADERS:
            forward_headers[header_name] = header_val

    # Only attach internal traceability headers for custom lab hardware (avoid breaking strict external APIs)
    if service.provider_type == "custom":
        forward_headers["X-Lab-Service"] = service.slug
        forward_headers["X-Lab-Key-Name"] = api_key.name
        forward_headers["X-Lab-Key-Prefix"] = api_key.key_prefix
        if api_key.owner:
            forward_headers["X-Lab-User-Email"] = api_key.owner.email
        client_ip = _client_ip(request)
        if client_ip:
            forward_headers["X-Forwarded-For"] = client_ip

    if service.upstream_auth_header and service.upstream_auth_secret_enc:
        try:
            secret = decrypt_secret(service.upstream_auth_secret_enc)
        except ValueError as exc:
            logger.error("Failed to decrypt vault secret for service %s", service.slug)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Gateway vault decryption error. Contact a lab administrator.",
            ) from exc
        forward_headers[service.upstream_auth_header] = f"{service.upstream_auth_prefix or ''}{secret}"

    timeout = float(service.timeout_seconds or 30.0)
    shared_client: httpx.AsyncClient | None = getattr(request.app.state, "gateway_http_client", None)

    # 8. Forward request asynchronously to AI provider or lab hardware
    try:
        if shared_client is not None:
            upstream_res = await shared_client.request(
                method=request.method,
                url=target_url,
                headers=forward_headers,
                content=body if body else None,
                timeout=timeout,
            )
        else:
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
                upstream_res = await client.request(
                    method=request.method,
                    url=target_url,
                    headers=forward_headers,
                    content=body if body else None,
                )
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"Upstream service '{service.name}' timed out after {timeout:.0f}s.",
        ) from exc
    except httpx.RequestError as exc:
        logger.warning("Gateway upstream connection failed for %s: %s", service.slug, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to connect to upstream service '{service.name}'.",
        ) from exc

    # 9. Detect upstream AI provider credit exhaustion & alert Admins
    billing_err = _detect_upstream_billing_exhaustion(
        upstream_res.status_code, upstream_res.content
    )
    if billing_err:
        await record_audit_event(
            db,
            "UPSTREAM_BILLING_EXHAUSTED",
            severity="critical",
            actor_email=api_key.owner.email if api_key.owner else None,
            target_type="service",
            target_id=service.slug,
            request=request,
            details={
                "service_name": service.name,
                "provider_type": service.provider_type,
                "upstream_status": upstream_res.status_code,
                "error_summary": billing_err,
            },
        )
        await db.commit()

    # 10. Meter AI token / image usage & USD cost from response
    metered = extract_usage_and_cost(
        provider_type=service.provider_type,
        response_bytes=upstream_res.content,
        request_body=body,
        request_path=clean_path,
    )
    request.state.metered_model_name = metered.model_name
    request.state.metered_input_tokens = metered.input_tokens
    request.state.metered_output_tokens = metered.output_tokens
    request.state.metered_cost_usd = metered.cost_usd

    resp_headers = {
        k: v
        for k, v in upstream_res.headers.items()
        if k.lower() not in STRIPPED_RESPONSE_HEADERS
    }
    resp_headers["X-Lab-Gateway-Service"] = service.slug
    if metered.cost_usd > 0:
        resp_headers["X-Lab-Cost-USD"] = f"{metered.cost_usd:.6f}"
    if api_key.budget_limit_usd is not None:
        est_remaining = max(
            0.0, float(api_key.budget_limit_usd) - float(api_key.spent_usd or 0.0) - metered.cost_usd
        )
        resp_headers["X-Lab-Budget-Remaining-USD"] = f"{est_remaining:.4f}"

    return Response(
        content=upstream_res.content,
        status_code=upstream_res.status_code,
        headers=resp_headers,
    )


@router.api_route("/{service_slug}", methods=PROXY_METHODS)
async def gateway_root_proxy(
    service_slug: str,
    request: Request,
    api_key: ApiKey = Depends(verify_api_key),
    db: AsyncSession = Depends(get_db),
) -> Response:
    return await _proxy_to_upstream(service_slug, "", request, api_key, db)


@router.api_route("/{service_slug}/{upstream_path:path}", methods=PROXY_METHODS)
async def gateway_subpath_proxy(
    service_slug: str,
    upstream_path: str,
    request: Request,
    api_key: ApiKey = Depends(verify_api_key),
    db: AsyncSession = Depends(get_db),
) -> Response:
    return await _proxy_to_upstream(service_slug, upstream_path, request, api_key, db)
