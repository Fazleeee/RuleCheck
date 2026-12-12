from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app.api.routes as api_routes
from app.main import app
from app.schemas import BacktestRequest, IndicatorSpec, RightOperand, RuleCondition
from app.services.backtester import run_backtest
from app.services.rule_evaluator import (
    compute_required_warmup,
    evaluate_condition,
    evaluate_rules,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def make_custom_df(
    rows: list[tuple[float, float, float, float, float]],
    warmup_count: int = 0,
    start: str = "2024-01-01 00:00:00",
    freq: str = "1h",
) -> pd.DataFrame:
    timestamps = pd.date_range(start, periods=len(rows), freq=freq, tz="UTC")
    df = pd.DataFrame(rows, columns=["open", "high", "low", "close", "volume"], dtype=float)
    df.insert(0, "timestamp", timestamps)
    df["is_warmup"] = np.arange(len(rows)) < warmup_count
    df.attrs["backtest_start"] = timestamps[warmup_count] if warmup_count < len(rows) else timestamps[-1]
    return df


def make_base_request(**overrides) -> BacktestRequest:
    payload = {
        "symbol": "BTCUSDT",
        "timeframe": "1h",
        "start_date": "2024-01-02",
        "end_date": "2024-01-10",
        "initial_capital": 1000.0,
        "position_size_pct": 100.0,
        "fee_pct": 0.1,
        "slippage_pct": 0.05,
        "stop_loss_pct": None,
        "take_profit_pct": None,
        "entry_logic": "AND",
        "entry_rules": [
            {
                "left": {"indicator": "CLOSE"},
                "operator": ">",
                "right": {"type": "value", "value": 100.0},
            }
        ],
        "exit_logic": "AND",
        "exit_rules": [],
    }
    payload.update(overrides)
    return BacktestRequest(**payload)


# ---------------------------------------------------------------------------
# 1. Dynamic Warmup & Rule Evaluator Tests
# ---------------------------------------------------------------------------


def test_compute_required_warmup_respects_minimum_and_custom_long_periods() -> None:
    short_req = make_base_request(
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="EMA", params={"length": 20}),
                operator=">",
                right=RightOperand(type="indicator", indicator="EMA", params={"length": 50}),
            )
        ]
    )
    assert compute_required_warmup(short_req) == 250

    long_req = make_base_request(
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="CLOSE"),
                operator=">",
                right=RightOperand(
                    type="indicator", indicator="EMA", params={"length": 300}
                ),
            )
        ]
    )
    assert compute_required_warmup(long_req) >= 350


def test_crosses_above_and_below_at_exact_warmup_boundary() -> None:
    # Bar 0, 1 are warmup; Bar 2 is first active bar!
    # Close: bar 0 = 95, bar 1 (last warmup) = 100, bar 2 (first active) = 105, bar 3 = 108, bar 4 = 98
    df = make_custom_df(
        [
            (95, 96, 94, 95, 100),   # idx 0 (warmup)
            (99, 101, 98, 100, 100), # idx 1 (last warmup: close == 100)
            (101, 106, 100, 105, 100), # idx 2 (first active: crosses_above 100!)
            (105, 109, 104, 108, 100), # idx 3 (stays > 100, NOT a new cross)
            (107, 107, 97, 98, 100),   # idx 4 (crosses_below 100!)
        ],
        warmup_count=2,
    )

    cross_up = RuleCondition(
        left=IndicatorSpec(indicator="CLOSE"),
        operator="crosses_above",
        right=RightOperand(type="value", value=100.0),
    )
    up_sig = evaluate_condition(df, cross_up)
    assert list(up_sig) == [False, False, True, False, False]

    cross_down = RuleCondition(
        left=IndicatorSpec(indicator="CLOSE"),
        operator="crosses_below",
        right=RightOperand(type="value", value=100.0),
    )
    down_sig = evaluate_condition(df, cross_down)
    assert list(down_sig) == [False, False, False, False, True]


def test_right_operand_multiplier_and_and_or_combinators() -> None:
    # 3 bars where SMA_VOL(2) on bar 2 = (100 + 100)/2 = 100; bar 2 volume = 160 > 1.5 * 120?
    # Let volumes be [100, 100, 200]: SMA_VOL(2) at idx 2 = (100 + 200)/2 = 150.
    # 1.2 * 150 = 180 -> 200 > 180 is True; 1.5 * 150 = 225 -> 200 > 225 is False!
    df = make_custom_df(
        [
            (100, 101, 99, 100, 100),
            (100, 101, 99, 102, 100),
            (102, 106, 101, 105, 200),
        ]
    )
    vol_spike_1_2x = RuleCondition(
        left=IndicatorSpec(indicator="VOLUME"),
        operator=">",
        right=RightOperand(
            type="indicator",
            indicator="SMA_VOL",
            multiplier=1.2,
            params={"length": 2},
        ),
    )
    vol_spike_1_5x = RuleCondition(
        left=IndicatorSpec(indicator="VOLUME"),
        operator=">",
        right=RightOperand(
            type="indicator",
            indicator="SMA_VOL",
            multiplier=1.5,
            params={"length": 2},
        ),
    )
    price_up = RuleCondition(
        left=IndicatorSpec(indicator="CLOSE"),
        operator=">=",
        right=RightOperand(type="value", value=105.0),
    )

    assert list(evaluate_condition(df, vol_spike_1_2x)) == [False, False, True]
    assert list(evaluate_condition(df, vol_spike_1_5x)) == [False, False, False]

    # AND vs OR
    and_res = evaluate_rules(df, [vol_spike_1_5x, price_up], "AND")
    or_res = evaluate_rules(df, [vol_spike_1_5x, price_up], "OR")
    empty_res = evaluate_rules(df, [], "AND")

    assert list(and_res) == [False, False, False]
    assert list(or_res) == [False, False, True]
    assert list(empty_res) == [False, False, False]


# ---------------------------------------------------------------------------
# 2. Portfolio Backtester Tests (Execution, Fees, Slippage, SL/TP, Anti Look-Ahead)
# ---------------------------------------------------------------------------


def test_anti_lookahead_next_open_execution_and_two_way_fees() -> None:
    # Bar 0 (warmup): Close = 110 (signal True in warmup MUST NOT trigger entry!)
    # Bar 1 (active idx 0): Open=90, Close=105 -> Entry signal True at close of active bar 0!
    # Bar 2 (active idx 1): Open=100, High=112, Low=99, Close=110 -> Enters at Open=100*(1+slip), Exit signal True (Close >= 110)!
    # Bar 3 (active idx 2): Open=120, High=121, Low=118, Close=119 -> Exits at Open=120*(1-slip)!
    # Bar 4 (active idx 3, last bar): Open=119, Close=130 -> Entry signal True on LAST bar, NO t+1 so NO new trade!
    df = make_custom_df(
        [
            (108, 112, 107, 110, 100),  # warmup row (must NOT trigger trade)
            (90, 106, 89, 105, 100),    # active 0: Close 105 > 100 -> schedule entry for active 1
            (100, 112, 99, 110, 100),   # active 1: Enter at Open=100; Close 110 >= 110 -> schedule exit for active 2
            (120, 121, 118, 95, 100),   # active 2: Exit at Open=120; Close 95 <= 100 (no entry)
            (96, 131, 95, 130, 100),    # active 3 (last): Close 130 > 100 -> last bar, must NOT open new trade!
        ],
        warmup_count=1,
    )
    req = make_base_request(
        initial_capital=1000.0,
        position_size_pct=100.0,
        fee_pct=0.1,      # 0.001
        slippage_pct=0.1, # 0.001
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="CLOSE"),
                operator=">",
                right=RightOperand(type="value", value=100.0),
            )
        ],
        exit_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="CLOSE"),
                operator=">=",
                right=RightOperand(type="value", value=110.0),
            )
        ],
    )

    res = run_backtest(df, req)
    assert len(res.candles) == 4
    assert len(res.equity_curve) == 4
    assert res.metrics.total_trades == 1

    trade = res.trades[0]
    assert trade.exit_reason == "rule"
    assert trade.duration_bars == 1
    expected_entry = 100.0 * 1.001
    expected_exit = 120.0 * 0.999
    assert math.isclose(trade.entry_price, expected_entry, rel_tol=1e-9)
    assert math.isclose(trade.exit_price, expected_exit, rel_tol=1e-9)

    expected_qty = (1000.0 * (1.0 - 0.001)) / expected_entry
    expected_proceeds = expected_qty * expected_exit * (1.0 - 0.001)
    assert math.isclose(trade.quantity, expected_qty, rel_tol=1e-9)
    assert math.isclose(res.metrics.final_equity, expected_proceeds, rel_tol=1e-9)
    assert math.isclose(trade.pnl_amount, expected_proceeds - 1000.0, rel_tol=1e-9)

    # Buy & Hold: active[0].open = 90 -> active[-1].close = 130
    expected_bh_pct = ((130.0 - 90.0) / 90.0) * 100.0
    assert math.isclose(res.metrics.buy_and_hold_return_pct, expected_bh_pct, rel_tol=1e-9)
    assert res.metrics.profit_factor is None  # 1 win, 0 losses -> JSON-safe None


def test_conservative_sl_priority_when_both_sl_and_tp_hit_same_candle() -> None:
    # Active 0: Close=105 > 100 -> entry at Active 1 Open=100
    # Active 1: Open=100, High=115 (+15% >= TP 10%), Low=90 (-10% <= SL 5%), Close=98
    # Both SL (95) and TP (110) are touched on Active 1! Conservative rule -> MUST exit via stop_loss!
    df = make_custom_df(
        [
            (98, 106, 97, 105, 100),   # active 0: triggers entry
            (100, 115, 90, 98, 100),   # active 1: enters at 100, touches BOTH Low=90 and High=115!
            (98, 99, 97, 95, 100),     # active 2: flat
        ],
        warmup_count=0,
    )
    req = make_base_request(
        initial_capital=1000.0,
        fee_pct=0.0,
        slippage_pct=0.0,
        stop_loss_pct=5.0,
        take_profit_pct=10.0,
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="CLOSE"),
                operator=">",
                right=RightOperand(type="value", value=100.0),
            )
        ],
        exit_rules=[],
    )

    res = run_backtest(df, req)
    assert res.metrics.total_trades == 1
    trade = res.trades[0]
    assert trade.exit_reason == "stop_loss"
    assert math.isclose(trade.entry_price, 100.0)
    assert math.isclose(trade.exit_price, 95.0)
    assert math.isclose(trade.pnl_pct, -5.0)
    assert res.metrics.losing_trades == 1
    assert res.metrics.winning_trades == 0
    assert math.isclose(res.metrics.profit_factor or 0.0, 0.0)


def test_take_profit_intrabar_and_end_of_period_forced_close() -> None:
    # Trade 1 hits TP (+10%), then Trade 2 stays open until end_of_period
    df = make_custom_df(
        [
            (99, 102, 98, 101, 100),   # active 0: Close 101 > 100 -> entry at active 1
            (100, 112, 99, 105, 100),  # active 1: enters at 100, High=112 >= 110 -> TP at 110! Also Close 105 > 100 -> entry at active 2!
            (105, 108, 104, 107, 100), # active 2: enters at 105, no TP (115.5), stays open
            (107, 110, 106, 109, 100), # active 3 (last): forced close at Close=109 with end_of_period!
        ],
        warmup_count=0,
    )
    req = make_base_request(
        initial_capital=1000.0,
        fee_pct=0.0,
        slippage_pct=0.0,
        stop_loss_pct=10.0,
        take_profit_pct=10.0,
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="CLOSE"),
                operator=">",
                right=RightOperand(type="value", value=100.0),
            )
        ],
        exit_rules=[],
    )
    res = run_backtest(df, req)
    assert res.metrics.total_trades == 2
    assert res.trades[0].exit_reason == "take_profit"
    assert math.isclose(res.trades[0].exit_price, 110.0)
    assert res.trades[1].exit_reason == "end_of_period"
    assert math.isclose(res.trades[1].exit_price, 109.0)


def test_zero_trades_and_json_serialization_safety() -> None:
    df = make_custom_df(
        [
            (100, 101, 99, 100, 50),
            (100, 102, 98, 101, 60),
            (101, 103, 100, 102, 70),
        ],
        warmup_count=0,
    )
    req = make_base_request(
        initial_capital=5000.0,
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="CLOSE"),
                operator=">",
                right=RightOperand(type="value", value=9999.0),
            )
        ],
    )
    res = run_backtest(df, req)
    assert res.metrics.total_trades == 0
    assert res.metrics.final_equity == 5000.0
    assert res.metrics.net_profit == 0.0
    assert res.metrics.win_rate_pct == 0.0
    assert res.metrics.max_drawdown_pct == 0.0
    assert res.metrics.profit_factor is None
    # Strict JSON standard serialization (allow_nan=False rejects NaN/Infinity!)
    dumped = json.dumps(res.model_dump(), allow_nan=False)
    assert isinstance(dumped, str)


# ---------------------------------------------------------------------------
# 3. FastAPI Endpoints Tests (/api/symbols & /api/backtest)
# ---------------------------------------------------------------------------


def test_get_symbols_endpoint() -> None:
    client = TestClient(app)
    res = client.get("/api/symbols")
    assert res.status_code == 200
    data = res.json()
    expected_symbols = {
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
    }
    assert expected_symbols.issubset(set(data["symbols"]))
    assert data["timeframes"] == ["15m", "1h", "4h", "1d"]


def test_post_backtest_endpoint_success_and_error_mapping(monkeypatch: pytest.MonkeyPatch) -> None:
    client = TestClient(app)
    recorded_warmup: list[int] = []

    def fake_fetch_ohlcv(symbol: str, timeframe: str, start_date: str, end_date: str, warmup_candles: int = 250):
        recorded_warmup.append(warmup_candles)
        n = warmup_candles + 40
        idx = np.arange(n, dtype=float)
        close = 100.0 + 10.0 * np.sin(idx / 4.0) + 0.2 * idx
        rows = [(c - 0.5, c + 1.5, c - 1.5, c, 500.0) for c in close]
        return make_custom_df(rows, warmup_count=warmup_candles)

    monkeypatch.setattr(api_routes, "fetch_ohlcv", fake_fetch_ohlcv)

    payload = {
        "symbol": "BTCUSDT",
        "timeframe": "1h",
        "start_date": "2024-01-01",
        "end_date": "2024-01-15",
        "initial_capital": 10000.0,
        "position_size_pct": 50.0,
        "fee_pct": 0.1,
        "slippage_pct": 0.05,
        "stop_loss_pct": 3.0,
        "take_profit_pct": 6.0,
        "entry_logic": "AND",
        "entry_rules": [
            {
                "left": {"indicator": "EMA", "params": {"length": 300}},
                "operator": "<",
                "right": {"type": "indicator", "indicator": "CLOSE"},
            }
        ],
        "exit_logic": "OR",
        "exit_rules": [
            {
                "left": {"indicator": "RSI", "params": {"length": 14}},
                "operator": ">",
                "right": {"type": "value", "value": 70},
            }
        ],
    }

    res = client.post("/api/backtest", json=payload)
    assert res.status_code == 200
    assert recorded_warmup[-1] >= 350  # EMA(300) + 50 dynamic warmup!

    body = res.json()
    assert len(body["candles"]) == 40
    assert len(body["equity_curve"]) == 40
    assert isinstance(body["candles"][0]["time"], int)
    assert "metrics" in body
    assert "trades" in body

    # Upstream exchange failure -> 502 Bad Gateway
    def failing_fetch(*args, **kwargs):
        raise RuntimeError("Both Binance and Bybit timed out")

    monkeypatch.setattr(api_routes, "fetch_ohlcv", failing_fetch)
    res_502 = client.post("/api/backtest", json=payload)
    assert res_502.status_code == 502

    # Empty active data -> 400 Bad Request
    def empty_fetch(*args, **kwargs):
        return make_custom_df([(100, 101, 99, 100, 10)], warmup_count=1)

    monkeypatch.setattr(api_routes, "fetch_ohlcv", empty_fetch)
    res_400 = client.post("/api/backtest", json=payload)
    assert res_400.status_code == 400


# ---------------------------------------------------------------------------
# 4. Edge-Case Regression Tests (Gap Opens, Marubozu Entry SL, Partial Sizing, Drawdown & Schema Bounds)
# ---------------------------------------------------------------------------


def test_subsequent_bar_gap_up_above_tp_beats_later_intrabar_low() -> None:
    # Active 0: Close 105 > 100 -> schedule entry for Active 1
    # Active 1: Enters at Open=100, stays at 102 (SL=95, TP=110 not hit yet)
    # Active 2: GAPS UP at Open=115 (>= TP 110), then later drops to Low=90 (<= SL 95).
    # Chronologically Open=115 happened FIRST, so resting TP must fill at 115 (not stop_loss)!
    df = make_custom_df(
        [
            (99, 106, 98, 105, 100),   # active 0: trigger entry
            (100, 104, 98, 102, 100),  # active 1: enter at 100, hold
            (115, 118, 90, 92, 100),   # active 2: gap-up open 115 >= TP(110), then crash to 90
        ],
        warmup_count=0,
    )
    req = make_base_request(
        initial_capital=1000.0,
        fee_pct=0.0,
        slippage_pct=0.0,
        stop_loss_pct=5.0,
        take_profit_pct=10.0,
    )
    res = run_backtest(df, req)
    assert res.metrics.total_trades == 1
    assert res.trades[0].exit_reason == "take_profit"
    assert math.isclose(res.trades[0].exit_price, 115.0)
    assert math.isclose(res.trades[0].pnl_pct, 15.0)


def test_entry_bar_green_marubozu_no_phantom_sl_when_sl_smaller_than_slippage() -> None:
    # slippage_pct = 0.5%, stop_loss_pct = 0.4% -> sl_trigger = 100 * 1.005 * 0.996 = 100.098 > Open(100).
    # On a pure green marubozu (Open=100, Low=100, High=120, Close=118), price never ticked below Open!
    df = make_custom_df(
        [
            (99, 106, 98, 105, 100),    # active 0: trigger entry
            (100, 120, 100, 118, 100),  # active 1: green marubozu Low == Open == 100, High=120 hits TP(10%)!
            (118, 119, 117, 95, 100),
        ],
        warmup_count=0,
    )
    req = make_base_request(
        initial_capital=1000.0,
        fee_pct=0.0,
        slippage_pct=0.5,
        stop_loss_pct=0.4,
        take_profit_pct=10.0,
    )
    res = run_backtest(df, req)
    assert res.metrics.total_trades == 2
    # Trade 0: green marubozu (Low == Open == 100) must NOT phantom stop-out; hits +10% TP!
    assert res.trades[0].exit_reason == "take_profit"
    assert math.isclose(res.trades[0].pnl_pct, 10.0)
    # Trade 1: on bar 2 (Open=118, Low=117 < Open), price DOES tick down and stops out with SL + slippage
    assert res.trades[1].exit_reason == "stop_loss"
    assert math.isclose(res.trades[1].pnl_pct, ((1.0 - 0.004) * (1.0 - 0.005) - 1.0) * 100.0)


def test_partial_position_sizing_drawdown_and_profit_factor() -> None:
    # 50% position sizing: Trade 1 loses 10% on allocated ($500 -> -$50, portfolio -5%),
    # Trade 2 wins 20% on allocated ($475 -> +$95, portfolio +$45 net).
    df = make_custom_df(
        [
            (99, 106, 98, 105, 100),   # active 0: Close 105 > 100 -> enter active 1
            (100, 101, 88, 99, 100),   # active 1: enter at 100, hits SL 10% at 90! Close 99 <= 100
            (99, 106, 98, 105, 100),   # active 2: Close 105 > 100 -> enter active 3
            (100, 125, 99, 98, 100),   # active 3: enter at 100, hits TP 20% at 120! Close 98 <= 100
        ],
        warmup_count=0,
    )
    req = make_base_request(
        initial_capital=1000.0,
        position_size_pct=50.0,
        fee_pct=0.0,
        slippage_pct=0.0,
        stop_loss_pct=10.0,
        take_profit_pct=20.0,
    )
    res = run_backtest(df, req)
    assert res.metrics.total_trades == 2
    assert res.metrics.winning_trades == 1
    assert res.metrics.losing_trades == 1
    assert math.isclose(res.trades[0].pnl_amount, -50.0)
    assert math.isclose(res.trades[0].pnl_pct, -10.0)
    assert math.isclose(res.trades[1].pnl_amount, 95.0)
    assert math.isclose(res.trades[1].pnl_pct, 20.0)
    assert math.isclose(res.metrics.final_equity, 1045.0)
    assert math.isclose(res.metrics.max_drawdown_pct, 5.0)
    assert res.metrics.profit_factor is not None
    assert math.isclose(res.metrics.profit_factor, 95.0 / 50.0)


def test_schema_rejects_non_finite_oversized_periods_and_bad_params() -> None:
    client = TestClient(app)
    base_payload = {
        "symbol": "BTCUSDT",
        "timeframe": "1h",
        "start_date": "2024-01-01",
        "end_date": "2024-01-10",
        "initial_capital": 1000.0,
        "entry_logic": "AND",
        "entry_rules": [
            {
                "left": {"indicator": "EMA", "params": {"length": 50000}},
                "operator": ">",
                "right": {"type": "value", "value": 100.0},
            }
        ],
        "exit_logic": "AND",
        "exit_rules": [],
    }
    assert client.post("/api/backtest", json=base_payload).status_code == 422

    # Unknown param key 'period' instead of 'length'
    bad_key_payload = {
        **base_payload,
        "entry_rules": [
            {
                "left": {"indicator": "EMA", "params": {"period": 20}},
                "operator": ">",
                "right": {"type": "value", "value": 100.0},
            }
        ],
    }
    assert client.post("/api/backtest", json=bad_key_payload).status_code == 422

    # Multiplier != 1.0 when type='value'
    bad_mult_payload = {
        **base_payload,
        "entry_rules": [
            {
                "left": {"indicator": "CLOSE"},
                "operator": ">",
                "right": {"type": "value", "value": 100.0, "multiplier": 1.5},
            }
        ],
    }
    assert client.post("/api/backtest", json=bad_mult_payload).status_code == 422

