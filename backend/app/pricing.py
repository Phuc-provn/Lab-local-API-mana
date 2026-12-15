from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Optional


@dataclass
class MeteredUsage:
    model_name: Optional[str] = None
    input_tokens: int = 0
    output_tokens: int = 0
    image_count: int = 0
    cost_usd: float = 0.0


# USD per 1,000,000 tokens: (input_per_1m, output_per_1m)
MODEL_PRICING_PER_1M: list[tuple[str, float, float]] = [
    # OpenAI (ChatGPT & Images)
    ("gpt-4o-mini", 0.15, 0.60),
    ("gpt-4o", 2.50, 10.00),
    ("gpt-4.1-nano", 0.10, 0.40),
    ("gpt-4.1-mini", 0.40, 1.60),
    ("gpt-4.1", 2.00, 8.00),
    ("gpt-5-mini", 0.25, 2.00),
    ("gpt-5", 1.25, 10.00),
    ("gpt-image-1", 5.00, 40.00),
    ("o3-mini", 1.10, 4.40),
    ("o4-mini", 1.10, 4.40),
    ("o3", 2.00, 8.00),
    # Anthropic (Claude)
    ("claude-3-5-haiku", 0.80, 4.00),
    ("claude-haiku-4", 1.00, 5.00),
    ("claude-3-5-sonnet", 3.00, 15.00),
    ("claude-3-7-sonnet", 3.00, 15.00),
    ("claude-sonnet-4", 3.00, 15.00),
    ("claude-opus-4", 15.00, 75.00),
    ("claude-sonnet-5", 3.00, 15.00),
    ("claude-opus-5", 15.00, 75.00),
    # Google (Gemini 4 / Gemini 3 / Gemini 2.5 / Nano Banana)
    ("gemini-4-carbon", 4.00, 20.00),
    ("gemini-4-neon", 3.00, 15.00),
    ("gemini-4-hydrogen", 1.50, 7.50),
    ("gemini-4-argon", 0.50, 2.50),
    ("gemini-3.8-flash", 0.20, 0.80),
    ("gemini-3.7-flash", 0.20, 0.80),
    ("gemini-3.6-flash", 0.15, 0.60),
    ("gemini-3.1-pro", 1.50, 12.00),
    ("gemini-2.0-flash-lite", 0.075, 0.30),
    ("gemini-2.0-flash", 0.10, 0.40),
    ("gemini-2.5-flash-image", 0.30, 30.00),
    ("gemini-2.5-flash", 0.15, 0.60),
    ("gemini-2.5-pro", 1.25, 10.00),
    ("nano-banana", 0.30, 30.00),
]

IMAGE_COST_USD_DEFAULT = 0.039  # Typical Nano Banana / Imagen per-image estimate
FALLBACK_PER_1M_INPUT = 2.00
FALLBACK_PER_1M_OUTPUT = 8.00


def estimate_cost_usd(
    model_name: Optional[str],
    input_tokens: int,
    output_tokens: int,
    image_count: int = 0,
    provider_type: str = "custom",
) -> float:
    """Estimate USD cost for AI token / image usage."""
    if input_tokens <= 0 and output_tokens <= 0 and image_count <= 0:
        return 0.0

    # Internal custom/GPU services without external AI pricing do not auto-charge unless tokens exist
    in_rate = FALLBACK_PER_1M_INPUT
    out_rate = FALLBACK_PER_1M_OUTPUT

    norm = (model_name or "").strip().lower()
    if norm:
        # Strip provider prefixes like "openai/gpt-4o" or "models/gemini-2.5-flash"
        if "/" in norm:
            norm = norm.rsplit("/", 1)[1]
        for prefix, p_in, p_out in MODEL_PRICING_PER_1M:
            if norm.startswith(prefix) or prefix in norm:
                in_rate, out_rate = p_in, p_out
                break
    elif provider_type == "custom":
        return 0.0

    token_cost = (input_tokens / 1_000_000.0) * in_rate + (output_tokens / 1_000_000.0) * out_rate
    img_cost = image_count * IMAGE_COST_USD_DEFAULT
    return round(token_cost + img_cost, 6)


def _extract_model_from_request(request_body: bytes, request_path: str) -> Optional[str]:
    if request_body:
        try:
            body_obj = json.loads(request_body)
            if isinstance(body_obj, dict) and body_obj.get("model"):
                return str(body_obj["model"])[:128]
        except Exception:
            pass
    # Gemini paths often look like /v1beta/models/gemini-2.5-flash:generateContent
    if "/models/" in request_path:
        tail = request_path.split("/models/", 1)[1]
        model = tail.split(":", 1)[0].split("/", 1)[0]
        if model:
            return model[:128]
    return None


def _parse_json_payload(data: Any) -> tuple[Optional[str], int, int, int, Optional[float]]:
    if not isinstance(data, dict):
        return None, 0, 0, 0, None

    model = str(data["model"])[:128] if data.get("model") else None
    if not model and data.get("modelVersion"):
        model = str(data["modelVersion"])[:128]

    in_tok = 0
    out_tok = 0
    img_count = 0
    explicit_cost: Optional[float] = None

    # OpenAI / Anthropic / OpenRouter `usage` object
    usage = data.get("usage")
    if isinstance(usage, dict):
        in_tok = int(usage.get("prompt_tokens") or usage.get("input_tokens") or 0)
        out_tok = int(usage.get("completion_tokens") or usage.get("output_tokens") or 0)
        if usage.get("cost") is not None:
            try:
                explicit_cost = float(usage["cost"])
            except (TypeError, ValueError):
                pass

    # Google Gemini / Nano Banana `usageMetadata`
    meta = data.get("usageMetadata")
    if isinstance(meta, dict):
        in_tok = int(meta.get("promptTokenCount") or in_tok)
        out_tok = int(meta.get("candidatesTokenCount") or out_tok)

    # Count generated images (Gemini/Nano Banana inlineData OR OpenAI Images API `data: [{b64_json|url}]`)
    candidates = data.get("candidates")
    if isinstance(candidates, list):
        for cand in candidates:
            parts = (cand.get("content") or {}).get("parts") if isinstance(cand, dict) else None
            if isinstance(parts, list):
                for part in parts:
                    if isinstance(part, dict) and "inlineData" in part:
                        mime = str((part.get("inlineData") or {}).get("mimeType", ""))
                        if mime.startswith("image/"):
                            img_count += 1

    images_data = data.get("data")
    if isinstance(images_data, list) and images_data and isinstance(images_data[0], dict):
        if "b64_json" in images_data[0] or "url" in images_data[0]:
            img_count += len(images_data)

    return model, in_tok, out_tok, img_count, explicit_cost


def extract_usage_and_cost(
    provider_type: str,
    response_bytes: bytes,
    request_body: bytes = b"",
    request_path: str = "",
) -> MeteredUsage:
    """Parse AI provider response (JSON or SSE stream) to extract model, token counts, and USD cost."""
    req_model = _extract_model_from_request(request_body, request_path)
    if not response_bytes:
        return MeteredUsage(model_name=req_model)

    # 1. Try standard JSON body first
    try:
        parsed = json.loads(response_bytes)
        model, in_tok, out_tok, imgs, explicit_cost = _parse_json_payload(parsed)
        final_model = model or req_model
        cost = (
            round(explicit_cost, 6)
            if explicit_cost is not None
            else estimate_cost_usd(final_model, in_tok, out_tok, imgs, provider_type)
        )
        return MeteredUsage(
            model_name=final_model,
            input_tokens=in_tok,
            output_tokens=out_tok,
            image_count=imgs,
            cost_usd=cost,
        )
    except Exception:
        pass

    # 2. Fallback: SSE stream chunks ("data: {...}") — scan in reverse for usage metadata
    try:
        text = response_bytes.decode("utf-8", errors="ignore")
        best_model = req_model
        total_in = 0
        total_out = 0
        total_imgs = 0
        explicit_cost: Optional[float] = None
        for line in text.splitlines():
            if not line.startswith("data:"):
                continue
            chunk_str = line[5:].strip()
            if not chunk_str or chunk_str == "[DONE]":
                continue
            try:
                obj = json.loads(chunk_str)
            except Exception:
                continue
            m, i_t, o_t, im, c = _parse_json_payload(obj)
            if m:
                best_model = m
            total_in = max(total_in, i_t)
            total_out = max(total_out, o_t)
            total_imgs += im
            if c is not None:
                explicit_cost = c

        cost = (
            round(explicit_cost, 6)
            if explicit_cost is not None
            else estimate_cost_usd(best_model, total_in, total_out, total_imgs, provider_type)
        )
        return MeteredUsage(
            model_name=best_model,
            input_tokens=total_in,
            output_tokens=total_out,
            image_count=total_imgs,
            cost_usd=cost,
        )
    except Exception:
        return MeteredUsage(model_name=req_model)
