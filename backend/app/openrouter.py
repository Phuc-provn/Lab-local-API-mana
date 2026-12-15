from __future__ import annotations

from typing import Any, Optional

import httpx
from fastapi import HTTPException, status

OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"


def _auth_headers(provisioning_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {provisioning_key.strip()}",
        "Content-Type": "application/json",
    }


def _map_reset_period(period: str) -> Optional[str]:
    norm = (period or "none").strip().lower()
    if norm in ("daily", "weekly", "monthly"):
        return norm
    return None


async def _or_request(
    method: str,
    path: str,
    provisioning_key: str,
    json_body: Optional[dict[str, Any]] = None,
    http_client: Optional[httpx.AsyncClient] = None,
) -> dict[str, Any]:
    url = f"{OPENROUTER_API_BASE}/{path.lstrip('/')}"
    headers = _auth_headers(provisioning_key)
    try:
        if http_client is not None:
            res = await http_client.request(method, url, headers=headers, json=json_body, timeout=15.0)
        else:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=False) as client:
                res = await client.request(method, url, headers=headers, json=json_body)
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="OpenRouter Provisioning API timed out.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Unable to connect to OpenRouter Provisioning API: {exc.__class__.__name__}",
        ) from exc

    try:
        data = res.json()
    except Exception:
        data = {"raw": res.text}

    if res.status_code >= 400:
        err_msg = (
            (data.get("error") or {}).get("message")
            if isinstance(data.get("error"), dict)
            else data.get("message") or data.get("detail") or f"HTTP {res.status_code}"
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"OpenRouter Provisioning API error: {err_msg}",
        )

    return data if isinstance(data, dict) else {"data": data}


async def create_openrouter_child_key(
    provisioning_key: str,
    *,
    name: str,
    limit_usd: Optional[float],
    budget_reset_period: str = "none",
    http_client: Optional[httpx.AsyncClient] = None,
) -> tuple[str, str]:
    """Mint a real OpenRouter child API key with a hard USD spending limit.

    Returns:
        (raw_openrouter_key, openrouter_key_hash)
    """
    payload: dict[str, Any] = {"name": name[:120]}
    if limit_usd is not None:
        payload["limit"] = round(float(limit_usd), 4)
        reset_val = _map_reset_period(budget_reset_period)
        if reset_val is not None:
            payload["limit_reset"] = reset_val

    res = await _or_request(
        "POST", "/keys", provisioning_key, json_body=payload, http_client=http_client
    )
    raw_key = res.get("key") or (res.get("data") or {}).get("key")
    key_hash = (res.get("data") or {}).get("hash") or res.get("hash")
    if not raw_key or not key_hash:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="OpenRouter returned an unexpected key creation response.",
        )
    return str(raw_key), str(key_hash)


async def update_openrouter_child_key(
    provisioning_key: str,
    external_key_hash: str,
    *,
    name: Optional[str] = None,
    limit_usd: Optional[float] = None,
    clear_limit: bool = False,
    disabled: Optional[bool] = None,
    budget_reset_period: Optional[str] = None,
    http_client: Optional[httpx.AsyncClient] = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    if name is not None:
        payload["name"] = name[:120]
    if clear_limit:
        payload["limit"] = None
    elif limit_usd is not None:
        payload["limit"] = round(float(limit_usd), 4)
    if disabled is not None:
        payload["disabled"] = bool(disabled)
    if budget_reset_period is not None:
        payload["limit_reset"] = _map_reset_period(budget_reset_period)

    return await _or_request(
        "PATCH",
        f"/keys/{external_key_hash}",
        provisioning_key,
        json_body=payload,
        http_client=http_client,
    )


async def delete_openrouter_child_key(
    provisioning_key: str,
    external_key_hash: str,
    *,
    http_client: Optional[httpx.AsyncClient] = None,
) -> None:
    await _or_request(
        "DELETE", f"/keys/{external_key_hash}", provisioning_key, http_client=http_client
    )


async def get_openrouter_child_key_usage(
    provisioning_key: str,
    external_key_hash: str,
    *,
    http_client: Optional[httpx.AsyncClient] = None,
) -> dict[str, Any]:
    res = await _or_request(
        "GET", f"/keys/{external_key_hash}", provisioning_key, http_client=http_client
    )
    info = res.get("data") if isinstance(res.get("data"), dict) else res
    return {
        "usage_usd": round(float(info.get("usage") or 0.0), 6),
        "limit_usd": float(info["limit"]) if info.get("limit") is not None else None,
        "disabled": bool(info.get("disabled", False)),
    }


async def get_openrouter_account_credits(
    provisioning_key: str,
    *,
    http_client: Optional[httpx.AsyncClient] = None,
) -> dict[str, float]:
    res = await _or_request("GET", "/credits", provisioning_key, http_client=http_client)
    info = res.get("data") if isinstance(res.get("data"), dict) else res
    total_credits = float(info.get("total_credits") or 0.0)
    total_usage = float(info.get("total_usage") or 0.0)
    return {
        "total_credits_usd": round(total_credits, 4),
        "total_usage_usd": round(total_usage, 4),
        "remaining_usd": round(max(0.0, total_credits - total_usage), 4),
    }
