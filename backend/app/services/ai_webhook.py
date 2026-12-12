from __future__ import annotations

from contextlib import nullcontext
import ipaddress
import json
import os
from urllib.parse import urlparse

import httpx

from app.schemas import (
    AiEvaluateRequest,
    AiEvaluateResponse,
    BacktestRequest,
    IndicatorSpec,
    LogicLiteral,
    RuleCondition,
)

WEBHOOK_TIMEOUT_SECONDS = 15.0
MAX_WEBHOOK_RESPONSE_BYTES = 128 * 1024
MAX_NARRATIVE_CHARS = 12_000

_NARRATIVE_JSON_KEYS = (
    "narrative",
    "analysis",
    "summary",
    "output",
    "text",
    "message",
)


def format_indicator_spec_human(spec: IndicatorSpec) -> str:
    name = spec.indicator
    if spec.output != "value":
        name = f"{name}.{spec.output}"
    if not spec.params:
        return name
    ordered_vals = ", ".join(f"{v:g}" for v in spec.params.values())
    return f"{name}({ordered_vals})"


def format_rules_human(rules: list[RuleCondition], logic: LogicLiteral) -> str:
    if not rules:
        return "None (SL/TP or End of Period only)"
    parts: list[str] = []
    for r in rules:
        left_str = format_indicator_spec_human(r.left)
        if r.right.type == "value":
            val = 0.0 if r.right.value is None else r.right.value
            right_str = f"{val:g}"
        else:
            ind_spec = IndicatorSpec(
                indicator=r.right.indicator or "CLOSE",
                output=r.right.output,
                params=r.right.params,
            )
            right_str = f"{r.right.multiplier:g}x {format_indicator_spec_human(ind_spec)}"
        parts.append(f"{left_str} {r.operator} {right_str}")
    return f" {logic} ".join(parts)


def format_exit_mode_human(req: BacktestRequest) -> str:
    hold_suffix = f" (Max Hold: {req.max_hold_bars} bars)" if req.max_hold_bars else ""
    if req.exit_mode == "rule_false":
        return f"Auto Exit when Rules become False{hold_suffix}"
    if req.exit_mode == "risk_or_time":
        return f"Hold until SL / TP / Max Bars{hold_suffix}"
    return f"{format_rules_human(req.exit_rules, req.exit_logic)}{hold_suffix}"


def _validate_webhook_url(raw_url: str) -> str:
    parsed = urlparse(raw_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Webhook URL harus menggunakan skema http:// atau https:// dengan host valid.")
    if parsed.username or parsed.password:
        raise ValueError("Webhook URL tidak boleh memuat kredensial user:pass di dalam URL.")

    host = parsed.hostname.lower()
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            raise ValueError("Alamat IP webhook tidak diizinkan (link-local/metadata diblokir).")
    except ValueError as exc:
        if "diblokir" in str(exc):
            raise
        # Hostname is a domain name (including localhost), which is allowed
    return raw_url


def _extract_narrative(raw_bytes: bytes, content_type: str) -> str | None:
    text = raw_bytes.decode("utf-8", errors="replace").strip()
    if not text:
        return None

    looks_json = "application/json" in content_type.lower() or text.startswith(("{", "["))
    if looks_json:
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list) and parsed:
                parsed = parsed[0]
            if isinstance(parsed, dict):
                for key in _NARRATIVE_JSON_KEYS:
                    val = parsed.get(key)
                    if isinstance(val, str) and val.strip():
                        return val.strip()[:MAX_NARRATIVE_CHARS]
                nested = parsed.get("data")
                if isinstance(nested, dict):
                    for key in _NARRATIVE_JSON_KEYS:
                        val = nested.get(key)
                        if isinstance(val, str) and val.strip():
                            return val.strip()[:MAX_NARRATIVE_CHARS]
        except json.JSONDecodeError:
            if "application/json" in content_type.lower():
                return None

    return text[:MAX_NARRATIVE_CHARS]


def evaluate_strategy_via_webhook(
    payload: AiEvaluateRequest,
    client: httpx.Client | None = None,
) -> AiEvaluateResponse:
    """Send compact strategy & metrics summary to optional n8n webhook safely."""
    raw_url = (payload.webhook_url or "").strip() or os.environ.get("N8N_WEBHOOK_URL", "").strip()
    if not raw_url:
        return AiEvaluateResponse(
            status="unconfigured",
            narrative=None,
            detail="Webhook URL n8n belum dikonfigurasi (isi di form atau env N8N_WEBHOOK_URL).",
        )

    try:
        target_url = _validate_webhook_url(raw_url)
    except ValueError as exc:
        return AiEvaluateResponse(status="error", narrative=None, detail=str(exc))

    req = payload.request
    metrics = payload.metrics
    alpha_pct = metrics.total_return_pct - metrics.buy_and_hold_return_pct

    outbound_json = {
        "strategy_name": payload.strategy_name or f"{req.symbol} {req.timeframe} Strategy",
        "symbol": req.symbol,
        "timeframe": req.timeframe,
        "period": {"start_date": req.start_date, "end_date": req.end_date},
        "risk_management": {
            "initial_capital": req.initial_capital,
            "position_size_pct": req.position_size_pct,
            "fee_pct": req.fee_pct,
            "slippage_pct": req.slippage_pct,
            "stop_loss_pct": req.stop_loss_pct,
            "take_profit_pct": req.take_profit_pct,
        },
        "entry_logic": req.entry_logic,
        "entry_rules_text": format_rules_human(req.entry_rules, req.entry_logic),
        "exit_mode": req.exit_mode,
        "exit_logic": req.exit_logic,
        "exit_rules_text": format_exit_mode_human(req),
        "metrics": {
            **metrics.model_dump(),
            "alpha_vs_buy_hold_pct": round(alpha_pct, 4),
        },
    }

    ctx = (
        nullcontext(client)
        if client is not None
        else httpx.Client(timeout=WEBHOOK_TIMEOUT_SECONDS, follow_redirects=False)
    )

    try:
        with ctx as http_client:
            with http_client.stream("POST", target_url, json=outbound_json) as resp:
                resp.raise_for_status()
                chunks: list[bytes] = []
                total_read = 0
                for chunk in resp.iter_bytes():
                    remaining = MAX_WEBHOOK_RESPONSE_BYTES - total_read
                    if remaining <= 0:
                        break
                    chunks.append(chunk[:remaining])
                    total_read += len(chunk[:remaining])
                raw_body = b"".join(chunks)
                content_type = resp.headers.get("content-type", "")
    except httpx.TimeoutException:
        return AiEvaluateResponse(
            status="error",
            narrative=None,
            detail="Koneksi ke webhook n8n melebihi batas waktu (timeout 15 detik).",
        )
    except httpx.HTTPStatusError as exc:
        return AiEvaluateResponse(
            status="error",
            narrative=None,
            detail=f"Webhook n8n mengembalikan status HTTP {exc.response.status_code}.",
        )
    except httpx.HTTPError as exc:
        return AiEvaluateResponse(
            status="error",
            narrative=None,
            detail=f"Gagal menghubungi webhook n8n: {exc}",
        )

    narrative = _extract_narrative(raw_body, content_type)
    if not narrative:
        return AiEvaluateResponse(
            status="error",
            narrative=None,
            detail="Webhook n8n merespons tanpa teks narasi evaluasi.",
        )

    cleaned = narrative.replace("\x00", "")
    return AiEvaluateResponse(status="ok", narrative=cleaned, detail=None)
