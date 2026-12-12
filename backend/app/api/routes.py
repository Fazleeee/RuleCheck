from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException, Response

from app.schemas import (
    AiEvaluateRequest,
    AiEvaluateResponse,
    BacktestRequest,
    BacktestResponse,
    PdfExportRequest,
    SymbolsResponse,
    TimeframeLiteral,
)
from app.services.ai_webhook import evaluate_strategy_via_webhook
from app.services.backtester import run_backtest
from app.services.data_fetcher import fetch_ohlcv
from app.services.pdf_exporter import generate_backtest_pdf
from app.services.rule_evaluator import compute_required_warmup

POPULAR_SPOT_SYMBOLS: list[str] = [
    "BTCUSDT",
    "ETHUSDT",
    "SOLUSDT",
    "BNBUSDT",
    "XRPUSDT",
    "ADAUSDT",
    "DOGEUSDT",
    "AVAXUSDT",
    "LINKUSDT",
    "DOTUSDT",
]

SUPPORTED_TIMEFRAMES: list[TimeframeLiteral] = ["15m", "1h", "4h", "1d"]

router = APIRouter(prefix="/api", tags=["backtest"])


@router.get("/symbols", response_model=SymbolsResponse)
def get_symbols() -> SymbolsResponse:
    return SymbolsResponse(
        symbols=POPULAR_SPOT_SYMBOLS,
        timeframes=SUPPORTED_TIMEFRAMES,
    )


@router.post("/backtest", response_model=BacktestResponse)
def execute_backtest(req: BacktestRequest) -> BacktestResponse:
    warmup_candles = compute_required_warmup(req)
    try:
        df = fetch_ohlcv(
            symbol=req.symbol,
            timeframe=req.timeframe,
            start_date=req.start_date,
            end_date=req.end_date,
            warmup_candles=warmup_candles,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    try:
        return run_backtest(df, req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/ai-evaluate", response_model=AiEvaluateResponse)
def ai_evaluate_strategy(payload: AiEvaluateRequest) -> AiEvaluateResponse:
    return evaluate_strategy_via_webhook(payload)


@router.post("/export-pdf")
def export_backtest_pdf(payload: PdfExportRequest) -> Response:
    try:
        pdf_bytes = generate_backtest_pdf(payload)
    except Exception as exc:
        raise HTTPException(
            status_code=500, detail=f"Gagal membuat dokumen PDF: {exc}"
        ) from exc

    req = payload.request
    raw_filename = f"RuleCheck_{req.symbol}_{req.timeframe}_{req.start_date}_{req.end_date}.pdf"
    safe_filename = re.sub(r"[^A-Za-z0-9._-]", "_", raw_filename)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}"',
        },
    )
