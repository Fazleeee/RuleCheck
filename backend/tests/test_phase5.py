from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.schemas import (
    AiEvaluateRequest,
    BacktestMetrics,
    BacktestRequest,
    EquityPoint,
    IndicatorSpec,
    PdfExportRequest,
    RightOperand,
    RuleCondition,
    TradeRecord,
)
from app.services.ai_webhook import evaluate_strategy_via_webhook
from app.services.pdf_exporter import generate_backtest_pdf


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def make_sample_backtest_request() -> BacktestRequest:
    return BacktestRequest(
        symbol="BTCUSDT",
        timeframe="1h",
        start_date="2024-01-01",
        end_date="2024-03-01",
        initial_capital=10_000.0,
        position_size_pct=100.0,
        fee_pct=0.1,
        slippage_pct=0.05,
        stop_loss_pct=4.0,
        take_profit_pct=12.0,
        entry_logic="AND",
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="EMA", params={"length": 20}),
                operator="crosses_above",
                right=RightOperand(
                    type="indicator",
                    multiplier=1.0,
                    indicator="EMA",
                    params={"length": 50},
                ),
            ),
            RuleCondition(
                left=IndicatorSpec(indicator="VOLUME"),
                operator=">=",
                right=RightOperand(
                    type="indicator",
                    multiplier=1.5,
                    indicator="SMA_VOL",
                    params={"length": 20},
                ),
            ),
        ],
        exit_logic="OR",
        exit_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="RSI", params={"length": 14}),
                operator=">",
                right=RightOperand(type="value", value=75.0),
            )
        ],
    )


def make_sample_metrics(
    total_trades: int = 3,
    winning_trades: int = 2,
    losing_trades: int = 1,
    profit_factor: float | None = 2.45,
) -> BacktestMetrics:
    return BacktestMetrics(
        initial_capital=10_000.0,
        final_equity=11_450.0 if total_trades > 0 else 10_000.0,
        net_profit=1_450.0 if total_trades > 0 else 0.0,
        total_return_pct=14.5 if total_trades > 0 else 0.0,
        buy_and_hold_return_pct=10.2,
        win_rate_pct=(winning_trades / total_trades * 100.0) if total_trades > 0 else 0.0,
        max_drawdown_pct=6.8 if total_trades > 0 else 0.0,
        profit_factor=profit_factor,
        total_trades=total_trades,
        winning_trades=winning_trades,
        losing_trades=losing_trades,
        avg_win_pct=9.5 if winning_trades > 0 else 0.0,
        avg_loss_pct=-4.2 if losing_trades > 0 else 0.0,
    )


def make_sample_equity_curve(n: int = 30) -> list[EquityPoint]:
    base_ts = 1704067200
    pts: list[EquityPoint] = []
    for i in range(n):
        eq = 10_000.0 + i * 50.0 - (250.0 if 10 <= i <= 15 else 0.0)
        bh = 10_000.0 + i * 35.0
        pts.append(EquityPoint(time=base_ts + i * 3600, equity=eq, buy_hold_equity=bh))
    return pts


def make_sample_trades(count: int = 3) -> list[TradeRecord]:
    base_ts = 1704070800
    reasons = ["take_profit", "stop_loss", "rule", "end_of_period"]
    trades: list[TradeRecord] = []
    for i in range(count):
        is_win = i % 2 == 0
        trades.append(
            TradeRecord(
                entry_time=base_ts + i * 14400,
                exit_time=base_ts + i * 14400 + 7200,
                entry_price=42000.0 + i * 100.0,
                exit_price=43200.0 + i * 100.0 if is_win else 41100.0 + i * 100.0,
                quantity=0.23,
                pnl_amount=276.0 if is_win else -207.0,
                pnl_pct=2.85 if is_win else -2.14,
                duration_bars=2,
                exit_reason=reasons[i % len(reasons)],  # type: ignore[arg-type]
            )
        )
    return trades


# ---------------------------------------------------------------------------
# 1. PDF Exporter Unit & API Tests
# ---------------------------------------------------------------------------


def test_pdf_exporter_handles_unicode_markdown_and_multipage_trades() -> None:
    hostile_ai_text = (
        "### Evaluasi Strategi — RuleCheck AI 🚀\n"
        "• **Kekuatan Utama**: Rasio Profit Factor ≥ 2.0 dan Win Rate → sangat solid!\n"
        "• “Catatan Risiko”: Hindari kondisi sideways–choppy ketika volatilitas ≤ rata-rata; "
        "potensi profit teoritis ∞ bila tren kuat, namun tetap jaga batas risiko."
    )
    payload = PdfExportRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(total_trades=65, winning_trades=40, losing_trades=25),
        equity_curve=make_sample_equity_curve(60),
        trades=make_sample_trades(65),  # Forces multi-page table pagination!
        strategy_name="EMA Golden Cross — Spezial ‘Test’ ≥ 200",
        ai_narrative=hostile_ai_text,
    )

    pdf_bytes = generate_backtest_pdf(payload)
    assert pdf_bytes.startswith(b"%PDF-1.")
    assert len(pdf_bytes) > 5_000


def test_pdf_exporter_zero_trades_and_null_profit_factor() -> None:
    # Case A: 0 trades (profit_factor=None, winning_trades=0)
    zero_payload = PdfExportRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(
            total_trades=0, winning_trades=0, losing_trades=0, profit_factor=None
        ),
        equity_curve=make_sample_equity_curve(10),
        trades=[],
        strategy_name="Zero Trade Strategy",
        ai_narrative=None,
    )
    pdf_zero = generate_backtest_pdf(zero_payload)
    assert pdf_zero.startswith(b"%PDF-1.")

    # Case B: 100% wins (profit_factor=None, winning_trades=2)
    inf_pf_payload = PdfExportRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(
            total_trades=2, winning_trades=2, losing_trades=0, profit_factor=None
        ),
        equity_curve=make_sample_equity_curve(15),
        trades=make_sample_trades(2),
    )
    pdf_inf = generate_backtest_pdf(inf_pf_payload)
    assert pdf_inf.startswith(b"%PDF-1.")


def test_export_pdf_endpoint_returns_downloadable_pdf() -> None:
    client = TestClient(app)
    req_body = PdfExportRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(),
        equity_curve=make_sample_equity_curve(25),
        trades=make_sample_trades(4),
        strategy_name="MACD Breakout",
        ai_narrative="Strategi mengungguli Buy & Hold sebesar +4.30%.",
    ).model_dump()

    res = client.post("/api/export-pdf", json=req_body)
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert "attachment;" in res.headers.get("content-disposition", "")
    assert "RuleCheck_BTCUSDT_1h_2024-01-01_2024-03-01.pdf" in res.headers["content-disposition"]
    assert res.content.startswith(b"%PDF-1.")


# ---------------------------------------------------------------------------
# 2. Optional n8n AI Webhook Connector Unit & API Tests
# ---------------------------------------------------------------------------


def test_ai_evaluate_unconfigured_when_no_url_and_no_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("N8N_WEBHOOK_URL", raising=False)
    client = TestClient(app)
    body = AiEvaluateRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(),
        webhook_url=None,
    ).model_dump()

    res = client.post("/api/ai-evaluate", json=body)
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "unconfigured"
    assert data["narrative"] is None


@pytest.mark.parametrize(
    "bad_url",
    [
        "ftp://example.com/webhook",
        "file:///C:/Windows/System32/drivers/etc/hosts",
        "javascript:alert(1)",
        "http://169.254.169.254/latest/meta-data/",
        "https://",
    ],
)
def test_ai_evaluate_rejects_invalid_or_ssrf_metadata_urls(bad_url: str) -> None:
    req = AiEvaluateRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(),
        webhook_url=bad_url,
    )
    result = evaluate_strategy_via_webhook(req)
    assert result.status == "error"
    assert result.narrative is None


def test_ai_evaluate_mock_n8n_success_payload_and_formats() -> None:
    captured_bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert str(request.url) == "http://localhost:5678/webhook/rulecheck-ai"
        parsed = json.loads(request.content.decode("utf-8"))
        captured_bodies.append(parsed)
        # Simulate n8n AI Agent array output [{"output": "..."}]
        return httpx.Response(
            200,
            json=[
                {
                    "output": "Strategi EMA Golden Cross + Volume menghasilkan alpha positif +4.30% dengan drawdown terkendali 6.80%."
                }
            ],
        )

    req = AiEvaluateRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(),
        strategy_name="EMA + Volume",
        webhook_url="http://localhost:5678/webhook/rulecheck-ai",
    )

    with httpx.Client(transport=httpx.MockTransport(handler)) as mock_client:
        res = evaluate_strategy_via_webhook(req, client=mock_client)

    assert res.status == "ok"
    assert res.narrative is not None
    assert "alpha positif" in res.narrative

    # Verify compact token-efficient webhook payload (no raw candles array!)
    sent = captured_bodies[0]
    assert "candles" not in sent
    assert sent["symbol"] == "BTCUSDT"
    assert "EMA" in sent["entry_rules_text"]
    assert "1.5x" in sent["entry_rules_text"]
    assert sent["metrics"]["total_return_pct"] == 14.5


def test_ai_evaluate_handles_timeout_gracefully() -> None:
    def timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("n8n workflow timed out", request=request)

    req = AiEvaluateRequest(
        request=make_sample_backtest_request(),
        metrics=make_sample_metrics(),
        webhook_url="https://n8n.example.com/webhook/test",
    )
    with httpx.Client(transport=httpx.MockTransport(timeout_handler)) as mock_client:
        res = evaluate_strategy_via_webhook(req, client=mock_client)

    assert res.status == "error"
    assert res.narrative is None
    assert res.detail is not None
