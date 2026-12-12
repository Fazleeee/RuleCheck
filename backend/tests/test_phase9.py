from __future__ import annotations

import sys
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
import numpy as np
import pandas as pd
import pytest

import app.services.data_fetcher as data_fetcher_mod
from app.schemas import BacktestRequest, IndicatorSpec, RightOperand, RuleCondition
from app.services.backtester import run_backtest
from app.services.data_fetcher import fetch_ohlcv
from app.services.indicators import compute_indicator_series
from app.services.rule_evaluator import compute_required_warmup, evaluate_condition


def make_rich_ohlcv(n: int = 320, *, warmup: int = 250) -> pd.DataFrame:
    """Deterministic OHLCV DataFrame with realistic swings, wicks, and volume."""
    idx = np.arange(n, dtype=float)
    base = 1000.0 + 1.2 * idx + 35.0 * np.sin(idx / 6.5) + 14.0 * np.cos(idx / 2.7)
    open_p = base - 4.0 * np.sin(idx / 3.2)
    close_p = base + 5.0 * np.sin(idx / 3.2)
    upper_wick = 3.0 + 4.0 * np.abs(np.sin(idx / 4.1))
    lower_wick = 3.0 + 4.0 * np.abs(np.cos(idx / 5.3))
    high_p = np.maximum(open_p, close_p) + upper_wick
    low_p = np.minimum(open_p, close_p) - lower_wick
    volume = 500.0 + 180.0 * np.sin(idx / 8.0) + 2.5 * idx
    ts = pd.date_range("2024-01-01", periods=n, freq="1h", tz="UTC")
    df = pd.DataFrame(
        {
            "timestamp": ts,
            "open": open_p,
            "high": high_p,
            "low": low_p,
            "close": close_p,
            "volume": volume,
        }
    )
    df["is_warmup"] = np.arange(n) < warmup
    return df


# ---------------------------------------------------------------------------
# 1. Equality Operator ("==") & Warmup NaN Safety
# ---------------------------------------------------------------------------


def test_equality_operator_isclose_and_nan_safety() -> None:
    df = make_rich_ohlcv(40, warmup=10)
    # Inject exact pattern values on specific bars
    rule = RuleCondition(
        left=IndicatorSpec(indicator="PAT_GREEN_CANDLE"),
        operator="==",
        right=RightOperand(type="value", value=1.0),
    )
    res = evaluate_condition(df, rule)
    expected = df["close"] > df["open"]
    pd.testing.assert_series_equal(res, expected, check_names=False)

    # Comparing SMA(20) == Close: first 19 warmup NaNs must evaluate to False, never True
    nan_rule = RuleCondition(
        left=IndicatorSpec(indicator="SMA", params={"length": 20}),
        operator="==",
        right=RightOperand(type="indicator", indicator="SMA", params={"length": 20}),
    )
    nan_res = evaluate_condition(df, nan_rule)
    assert not nan_res.iloc[:19].any()
    assert nan_res.iloc[19:].all()


# ---------------------------------------------------------------------------
# 2. All 10 Categories Indicator Calculations
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "spec",
    [
        # Category 1: Price & Candle Action
        IndicatorSpec(indicator="TYPICAL_PRICE"),
        IndicatorSpec(indicator="MEDIAN_PRICE"),
        IndicatorSpec(indicator="PREV_CLOSE", params={"length": 3}),
        IndicatorSpec(indicator="CANDLE_BODY_PCT"),
        IndicatorSpec(indicator="UPPER_WICK_PCT"),
        IndicatorSpec(indicator="LOWER_WICK_PCT"),
        # Category 2: Price Performance
        IndicatorSpec(indicator="PRICE_CHANGE_PCT", params={"length": 7}),
        IndicatorSpec(indicator="HIGHEST_HIGH", params={"length": 20}),
        IndicatorSpec(indicator="LOWEST_LOW", params={"length": 20}),
        IndicatorSpec(indicator="DIST_FROM_HIGH_PCT", params={"length": 20}),
        IndicatorSpec(indicator="DIST_FROM_LOW_PCT", params={"length": 20}),
        # Category 3: Moving Averages
        IndicatorSpec(indicator="WMA", params={"length": 14}),
        IndicatorSpec(indicator="HMA", params={"length": 14}),
        IndicatorSpec(indicator="DEMA", params={"length": 20}),
        IndicatorSpec(indicator="TEMA", params={"length": 20}),
        IndicatorSpec(indicator="VWMA", params={"length": 20}),
        IndicatorSpec(indicator="VWAP_ROLLING", params={"length": 24}),
        # Category 4: Trend Strength & Ichimoku
        IndicatorSpec(indicator="ADX", output="adx", params={"length": 14}),
        IndicatorSpec(indicator="ADX", output="plus_di", params={"length": 14}),
        IndicatorSpec(indicator="ADX", output="minus_di", params={"length": 14}),
        IndicatorSpec(indicator="SUPERTREND", output="value", params={"length": 10, "mult": 3}),
        IndicatorSpec(indicator="SUPERTREND", output="direction", params={"length": 10, "mult": 3}),
        IndicatorSpec(indicator="AROON", output="up", params={"length": 14}),
        IndicatorSpec(indicator="AROON", output="down", params={"length": 14}),
        IndicatorSpec(indicator="AROON", output="osc", params={"length": 14}),
        IndicatorSpec(indicator="ICHIMOKU", output="tenkan", params={"tenkan": 9, "kijun": 26, "senkou": 52}),
        IndicatorSpec(indicator="ICHIMOKU", output="kijun", params={"tenkan": 9, "kijun": 26, "senkou": 52}),
        IndicatorSpec(indicator="ICHIMOKU", output="senkou_a", params={"tenkan": 9, "kijun": 26, "senkou": 52}),
        IndicatorSpec(indicator="ICHIMOKU", output="senkou_b", params={"tenkan": 9, "kijun": 26, "senkou": 52}),
        IndicatorSpec(indicator="LINREG_SLOPE", params={"length": 20}),
        # Category 5: Momentum & Oscillators
        IndicatorSpec(indicator="STOCH_RSI", output="k", params={"length": 14, "k": 3, "d": 3}),
        IndicatorSpec(indicator="STOCH_RSI", output="d", params={"length": 14, "k": 3, "d": 3}),
        IndicatorSpec(indicator="CCI", params={"length": 20}),
        IndicatorSpec(indicator="WILLR", params={"length": 14}),
        IndicatorSpec(indicator="ROC", params={"length": 12}),
        IndicatorSpec(indicator="MOM", params={"length": 10}),
        IndicatorSpec(indicator="AO"),
        # Category 6: Volatility & Standard Deviation Bands
        IndicatorSpec(indicator="BBANDS", output="width_pct", params={"length": 20, "std": 2}),
        IndicatorSpec(indicator="BBANDS", output="pct_b", params={"length": 20, "std": 2}),
        IndicatorSpec(indicator="PRICE_STD_BAND", params={"length": 20, "mult": 2}),
        IndicatorSpec(indicator="PRICE_STD_BAND", params={"length": 20, "mult": -2}),
        IndicatorSpec(indicator="PRICE_STD_BAND", params={"length": 20, "mult": 0}),
        IndicatorSpec(indicator="KELTNER", output="upper", params={"length": 20, "mult": 2.0}),
        IndicatorSpec(indicator="KELTNER", output="middle", params={"length": 20, "mult": 2.0}),
        IndicatorSpec(indicator="KELTNER", output="lower", params={"length": 20, "mult": 2.0}),
        IndicatorSpec(indicator="DONCHIAN", output="upper", params={"length": 20}),
        IndicatorSpec(indicator="DONCHIAN", output="middle", params={"length": 20}),
        IndicatorSpec(indicator="DONCHIAN", output="lower", params={"length": 20}),
        IndicatorSpec(indicator="NATR", params={"length": 14}),
        IndicatorSpec(indicator="HIST_VOL", params={"length": 20}),
        # Category 7: Volume & Liquidity
        IndicatorSpec(indicator="QUOTE_VOLUME"),
        IndicatorSpec(indicator="EMA_VOL", params={"length": 20}),
        IndicatorSpec(indicator="RVOL", params={"length": 20}),
        IndicatorSpec(indicator="VOL_CHANGE_PCT", params={"length": 5}),
        # Category 8: Smart Money & Accumulation
        IndicatorSpec(indicator="OBV"),
        IndicatorSpec(indicator="OBV_EMA", params={"length": 20}),
        IndicatorSpec(indicator="MFI", params={"length": 14}),
        IndicatorSpec(indicator="CMF", params={"length": 20}),
        IndicatorSpec(indicator="ADL"),
        IndicatorSpec(indicator="EFI", params={"length": 13}),
        IndicatorSpec(indicator="VWAP_DIST_PCT", params={"length": 20}),
        # Category 9: Quant & Risk Ratios
        IndicatorSpec(indicator="ZSCORE", params={"length": 20}),
        IndicatorSpec(indicator="ROLLING_SHARPE", params={"length": 30}),
        IndicatorSpec(indicator="ROLLING_SORTINO", params={"length": 30}),
        IndicatorSpec(indicator="ROLLING_DRAWDOWN_PCT", params={"length": 50}),
        IndicatorSpec(indicator="KAUFMAN_ER", params={"length": 10}),
        # Category 10: Candlestick Patterns (1 / 0)
        IndicatorSpec(indicator="PAT_BULL_ENGULF"),
        IndicatorSpec(indicator="PAT_BEAR_ENGULF"),
        IndicatorSpec(indicator="PAT_HAMMER"),
        IndicatorSpec(indicator="PAT_SHOOTING_STAR"),
        IndicatorSpec(indicator="PAT_DOJI"),
        IndicatorSpec(indicator="PAT_GREEN_CANDLE"),
        IndicatorSpec(indicator="PAT_RED_CANDLE"),
        IndicatorSpec(indicator="PAT_HH_HL"),
    ],
)
def test_all_expanded_indicators_produce_valid_finite_series(spec: IndicatorSpec) -> None:
    df = make_rich_ohlcv(320, warmup=250)
    series = compute_indicator_series(df, spec)
    assert len(series) == len(df)
    active = series.loc[~df["is_warmup"]]
    assert active.notna().all(), f"{spec.indicator} ({spec.output}) had NaNs in active window"
    assert np.isfinite(active.to_numpy(dtype="float64")).all()


def test_price_std_band_and_candlestick_pattern_exact_formulas() -> None:
    df = make_rich_ohlcv(80, warmup=30)
    plus2 = compute_indicator_series(
        df, IndicatorSpec(indicator="PRICE_STD_BAND", params={"length": 20, "mult": 2})
    )
    mean0 = compute_indicator_series(
        df, IndicatorSpec(indicator="PRICE_STD_BAND", params={"length": 20, "mult": 0})
    )
    minus2 = compute_indicator_series(
        df, IndicatorSpec(indicator="PRICE_STD_BAND", params={"length": 20, "mult": -2})
    )
    bb_up = compute_indicator_series(
        df, IndicatorSpec(indicator="BBANDS", output="upper", params={"length": 20, "std": 2})
    )
    bb_low = compute_indicator_series(
        df, IndicatorSpec(indicator="BBANDS", output="lower", params={"length": 20, "std": 2})
    )
    pd.testing.assert_series_equal(plus2.dropna(), bb_up.dropna(), check_names=False)
    pd.testing.assert_series_equal(minus2.dropna(), bb_low.dropna(), check_names=False)
    assert ((plus2.dropna() >= mean0.dropna()) & (mean0.dropna() >= minus2.dropna())).all()

    # Craft explicit Bullish Engulfing at index 5
    pat_df = make_rich_ohlcv(10, warmup=0).copy()
    pat_df.loc[4, ["open", "high", "low", "close"]] = [105.0, 106.0, 99.0, 100.0]  # red candle
    pat_df.loc[5, ["open", "high", "low", "close"]] = [99.5, 108.0, 99.0, 106.5]  # engulfs prior body
    bull_eng = compute_indicator_series(pat_df, IndicatorSpec(indicator="PAT_BULL_ENGULF"))
    assert bull_eng.iloc[5] == 1.0
    assert set(bull_eng.unique()).issubset({0.0, 1.0})


def test_dynamic_warmup_accounts_for_expanded_indicators() -> None:
    req = BacktestRequest(
        symbol="BTCUSDT",
        timeframe="1h",
        start_date="2024-01-01",
        end_date="2024-02-01",
        initial_capital=10000.0,
        entry_logic="AND",
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="DEMA", params={"length": 200}),
                operator=">",
                right=RightOperand(
                    type="indicator",
                    indicator="PRICE_STD_BAND",
                    params={"length": 200, "mult": 0},
                ),
            )
        ],
    )
    # DEMA(200) requires 400 lookback + 50 buffer = 450
    assert compute_required_warmup(req) >= 450


# ---------------------------------------------------------------------------
# 3. Single Rules Exit Modes ("rule_false" & "risk_or_time" + max_hold_bars)
# ---------------------------------------------------------------------------


def test_exit_mode_rule_false_auto_closes_when_rule_turns_false() -> None:
    n = 20
    ts = pd.date_range("2024-01-01", periods=n, freq="1h", tz="UTC")
    # Green candles on bars 2, 3, 4 -> True; bar 5 is Red -> False!
    opens = np.full(n, 100.0)
    closes = np.full(n, 98.0)  # default red
    closes[2:5] = 105.0  # bars 2, 3, 4 green
    highs = np.maximum(opens, closes) + 1.0
    lows = np.minimum(opens, closes) - 1.0
    df = pd.DataFrame(
        {
            "timestamp": ts,
            "open": opens,
            "high": highs,
            "low": lows,
            "close": closes,
            "volume": np.full(n, 1000.0),
            "is_warmup": np.zeros(n, dtype=bool),
        }
    )

    req = BacktestRequest(
        symbol="BTCUSDT",
        timeframe="1h",
        start_date="2024-01-01",
        end_date="2024-01-02",
        initial_capital=10000.0,
        fee_pct=0.0,
        slippage_pct=0.0,
        exit_mode="rule_false",
        entry_logic="AND",
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="PAT_GREEN_CANDLE"),
                operator="==",
                right=RightOperand(type="value", value=1.0),
            )
        ],
    )
    res = run_backtest(df, req)
    assert len(res.trades) == 1
    trade = res.trades[0]
    # Signal True at bar 2 close -> BUY at bar 3 open; False at bar 5 close -> SELL at bar 6 open
    assert trade.entry_time == int(ts[3].timestamp())
    assert trade.exit_time == int(ts[6].timestamp())
    assert trade.duration_bars == 3
    assert trade.exit_reason == "rule"


def test_exit_mode_risk_or_time_respects_max_hold_bars() -> None:
    n = 20
    ts = pd.date_range("2024-01-01", periods=n, freq="1h", tz="UTC")
    opens = np.full(n, 100.0)
    closes = np.full(n, 99.0)
    closes[1] = 104.0  # single 1-bar trigger on bar 1
    highs = np.maximum(opens, closes) + 1.0
    lows = np.minimum(opens, closes) - 1.0
    df = pd.DataFrame(
        {
            "timestamp": ts,
            "open": opens,
            "high": highs,
            "low": lows,
            "close": closes,
            "volume": np.full(n, 1000.0),
            "is_warmup": np.zeros(n, dtype=bool),
        }
    )

    req = BacktestRequest(
        symbol="BTCUSDT",
        timeframe="1h",
        start_date="2024-01-01",
        end_date="2024-01-02",
        initial_capital=10000.0,
        fee_pct=0.0,
        slippage_pct=0.0,
        exit_mode="risk_or_time",
        max_hold_bars=5,
        entry_logic="AND",
        entry_rules=[
            RuleCondition(
                left=IndicatorSpec(indicator="PAT_GREEN_CANDLE"),
                operator="==",
                right=RightOperand(type="value", value=1.0),
            )
        ],
    )
    res = run_backtest(df, req)
    assert len(res.trades) == 1
    trade = res.trades[0]
    # Trigger at bar 1 close -> BUY at bar 2 open; held for 5 bars (2,3,4,5,6) -> SELL at bar 7 open
    assert trade.entry_time == int(ts[2].timestamp())
    assert trade.exit_time == int(ts[7].timestamp())
    assert trade.duration_bars == 5
    assert trade.exit_reason == "rule"


# ---------------------------------------------------------------------------
# 4. Data Fetcher Fast Timeout, Health Flag & Parallel Pagination
# ---------------------------------------------------------------------------


def test_data_fetcher_caches_binance_unreachable_flag_and_skips_on_next_call(
    tmp_path: Path,
) -> None:
    assert data_fetcher_mod.FAST_HTTP_TIMEOUT.connect == 2.0
    data_fetcher_mod.reset_exchange_health()

    step_ms = 86_400_000
    binance_attempts = 0
    bybit_attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal binance_attempts, bybit_attempts
        if request.url.host == "data-api.binance.vision":
            binance_attempts += 1
            raise httpx.ConnectTimeout("ISP blocked Binance Vision")
        bybit_attempts += 1
        qs = {k: v[0] for k, v in parse_qs(urlparse(str(request.url)).query).items()}
        s_ms, e_ms = int(qs["start"]), int(qs["end"])
        first = ((s_ms + step_ms - 1) // step_ms) * step_ms
        ts_list = list(range(first, e_ms + 1, step_ms))[:1000]
        rows = [
            [str(ts), "42000", "42500", "41800", "42200", "1200", "50000000"]
            for ts in reversed(ts_list)
        ]
        return httpx.Response(
            200,
            json={"retCode": 0, "retMsg": "OK", "result": {"list": rows}},
        )

    try:
        with httpx.Client(transport=httpx.MockTransport(handler)) as client:
            # First call hits Binance once, times out, sets health flag, succeeds via Bybit
            df1 = fetch_ohlcv(
                symbol="BTCUSDT",
                timeframe="1d",
                start_date="2024-01-01",
                end_date="2024-01-05",
                warmup_candles=10,
                cache_dir=tmp_path / "c1",
                client=client,
            )
            assert not df1.empty
            assert binance_attempts == 1
            assert bybit_attempts == 1
            assert data_fetcher_mod._binance_unreachable_until > time.monotonic()

            # Second call within 10-minute window skips Binance completely!
            df2 = fetch_ohlcv(
                symbol="ETHUSDT",
                timeframe="1d",
                start_date="2024-01-01",
                end_date="2024-01-05",
                warmup_candles=10,
                cache_dir=tmp_path / "c2",
                client=client,
            )
            assert not df2.empty
            assert binance_attempts == 1  # ZERO extra Binance attempts!
            assert bybit_attempts == 2
    finally:
        data_fetcher_mod.reset_exchange_health()


def test_parallel_multi_page_fetch_when_client_is_none(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_fetcher_mod.reset_exchange_health()
    step_ms = 3_600_000  # 1h -> 60 days = 1440 + 250 warmup = 1690 candles (2 chunks)
    lock = threading.Lock()
    chunk_calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal chunk_calls
        with lock:
            chunk_calls += 1
        qs = {k: v[0] for k, v in parse_qs(urlparse(str(request.url)).query).items()}
        s_ms, e_ms = int(qs["startTime"]), int(qs["endTime"])
        first = ((s_ms + step_ms - 1) // step_ms) * step_ms
        ts_list = list(range(first, e_ms + 1, step_ms))[:1000]
        payload = [
            [ts, "50000", "50200", "49800", "50100", "300", ts + step_ms - 1]
            for ts in ts_list
        ]
        return httpx.Response(200, json=payload)

    real_client_cls = httpx.Client
    monkeypatch.setattr(
        data_fetcher_mod.httpx,
        "Client",
        lambda **kwargs: real_client_cls(transport=httpx.MockTransport(handler), **kwargs),
    )

    df = fetch_ohlcv(
        symbol="SOLUSDT",
        timeframe="1h",
        start_date="2024-01-01",
        end_date="2024-03-15",
        warmup_candles=250,
        cache_dir=tmp_path,
        client=None,
    )
    assert chunk_calls >= 3  # >2000 candles -> 3 chunks fetched via ThreadPoolExecutor
    assert df["timestamp"].is_monotonic_increasing
    assert df["timestamp"].is_unique
    assert len(df) > 2000
