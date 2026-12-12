from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import app
from app.schemas import BacktestRequest, IndicatorSpec, RightOperand, RuleCondition
from app.services.data_fetcher import fetch_ohlcv
from app.services.indicators import compute_indicator_series


# ---------------------------------------------------------------------------
# Helpers & Fixtures
# ---------------------------------------------------------------------------


def make_synthetic_ohlcv(n: int = 300) -> pd.DataFrame:
    """Deterministic OHLCV series with trend, oscillation, gaps, and volume."""
    idx = np.arange(n, dtype=float)
    base = 100.0 + 0.15 * idx + 6.0 * np.sin(idx / 7.0) + 2.5 * np.cos(idx / 3.0)
    open_p = base - 0.4 * np.sin(idx / 5.0)
    close_p = base + 0.6 * np.sin(idx / 4.0)
    spread = 1.5 + 0.5 * np.abs(np.cos(idx / 6.0))
    high_p = np.maximum(open_p, close_p) + spread
    low_p = np.minimum(open_p, close_p) - spread
    volume = 1000.0 + 300.0 * np.sin(idx / 9.0) + 10.0 * idx
    timestamps = pd.date_range("2024-01-01", periods=n, freq="1h", tz="UTC")
    return pd.DataFrame(
        {
            "timestamp": timestamps,
            "open": open_p,
            "high": high_p,
            "low": low_p,
            "close": close_p,
            "volume": volume,
        }
    )


def _generate_hourly_candles_ms(start_ms: int, end_ms: int, step_ms: int) -> list[int]:
    first = ((start_ms + step_ms - 1) // step_ms) * step_ms
    if first > end_ms:
        return []
    return list(range(first, end_ms + 1, step_ms))


# ---------------------------------------------------------------------------
# 1. FastAPI Healthcheck & CORS Tests
# ---------------------------------------------------------------------------


def test_healthcheck_endpoint() -> None:
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"


def test_cors_preflight_headers() -> None:
    client = TestClient(app)
    res = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert res.status_code == 200
    assert "access-control-allow-origin" in res.headers


# ---------------------------------------------------------------------------
# 2. Pydantic Contract & Validation Tests
# ---------------------------------------------------------------------------


def test_indicator_spec_defaults_and_validation() -> None:
    spec = IndicatorSpec(indicator="CLOSE")
    assert spec.output == "value"
    assert spec.params == {}

    macd_spec = IndicatorSpec(
        indicator="MACD", output="hist", params={"fast": 12, "slow": 26, "signal": 9}
    )
    assert macd_spec.output == "hist"

    with pytest.raises(ValidationError):
        IndicatorSpec(indicator="UNKNOWN_IND")  # type: ignore[arg-type]

    with pytest.raises(ValidationError):
        IndicatorSpec(indicator="MACD", output="upper")

    with pytest.raises(ValidationError):
        IndicatorSpec(indicator="SMA", output="signal")


def test_right_operand_value_and_indicator_modes() -> None:
    val_op = RightOperand(type="value", value=30.0)
    assert val_op.type == "value"
    assert val_op.value == 30.0

    ind_op = RightOperand(
        type="indicator",
        indicator="SMA_VOL",
        multiplier=1.5,
        params={"length": 20},
    )
    assert ind_op.type == "indicator"
    assert ind_op.multiplier == 1.5
    assert ind_op.output == "value"
    assert ind_op.params == {"length": 20}

    with pytest.raises(ValidationError):
        RightOperand(type="value")

    with pytest.raises(ValidationError):
        RightOperand(type="indicator")

    with pytest.raises(ValidationError):
        RightOperand(type="indicator", indicator="BBANDS", output="invalid_band")


def test_rule_condition_operators() -> None:
    for op in [">", ">=", "<", "<=", "==", "crosses_above", "crosses_below"]:
        cond = RuleCondition(
            left=IndicatorSpec(indicator="RSI", params={"length": 14}),
            operator=op,  # type: ignore[arg-type]
            right=RightOperand(type="value", value=70),
        )
        assert cond.operator == op

    with pytest.raises(ValidationError):
        RuleCondition(
            left=IndicatorSpec(indicator="CLOSE"),
            operator="!=",  # type: ignore[arg-type]
            right=RightOperand(type="value", value=100),
        )


def test_backtest_request_valid_and_sl_tp_without_exit_rules() -> None:
    entry_rule = RuleCondition(
        left=IndicatorSpec(indicator="EMA", params={"length": 20}),
        operator="crosses_above",
        right=RightOperand(
            type="indicator", indicator="EMA", params={"length": 50}
        ),
    )
    req = BacktestRequest(
        symbol="btcusdt",
        timeframe="1h",
        start_date="2024-01-01",
        end_date="2024-03-01",
        initial_capital=10_000.0,
        stop_loss_pct=2.5,
        take_profit_pct=5.0,
        entry_logic="AND",
        entry_rules=[entry_rule],
        exit_logic="OR",
        exit_rules=[],
    )
    assert req.symbol == "BTCUSDT"
    assert req.position_size_pct == 100.0
    assert req.fee_pct == 0.1
    assert req.slippage_pct == 0.05
    assert req.exit_rules == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"start_date": "2024-03-01", "end_date": "2024-03-01"},  # equal dates
        {"start_date": "2024-03-05", "end_date": "2024-03-01"},  # end < start
        {"start_date": "2024-02-30", "end_date": "2024-03-01"},  # invalid calendar date
        {"start_date": "01-01-2024", "end_date": "2024-03-01"},  # wrong format
        {"timeframe": "5m"},  # unsupported timeframe
        {"initial_capital": 0},  # must be > 0
        {"initial_capital": -500},
        {"position_size_pct": 0.5},  # must be 1..100
        {"position_size_pct": 101.0},
        {"fee_pct": -0.01},
        {"slippage_pct": -0.01},
        {"entry_rules": []},  # must have >= 1 rule
    ],
)
def test_backtest_request_rejects_invalid_inputs(overrides: dict) -> None:
    base = {
        "symbol": "BTCUSDT",
        "timeframe": "4h",
        "start_date": "2024-01-01",
        "end_date": "2024-02-01",
        "initial_capital": 1000.0,
        "entry_logic": "AND",
        "entry_rules": [
            {
                "left": {"indicator": "RSI", "params": {"length": 14}},
                "operator": "<",
                "right": {"type": "value", "value": 30},
            }
        ],
        "exit_logic": "AND",
        "exit_rules": [],
    }
    base.update(overrides)
    with pytest.raises(ValidationError):
        BacktestRequest(**base)


# ---------------------------------------------------------------------------
# 3. Indicator Registry Tests (All 12/13 Indicators & Multi-Outputs)
# ---------------------------------------------------------------------------


def test_price_and_volume_passthrough_indicators() -> None:
    df = make_synthetic_ohlcv(50)
    mapping = {
        "OPEN": "open",
        "HIGH": "high",
        "LOW": "low",
        "CLOSE": "close",
        "VOLUME": "volume",
    }
    for ind_name, col_name in mapping.items():
        series = compute_indicator_series(df, IndicatorSpec(indicator=ind_name))  # type: ignore[arg-type]
        pd.testing.assert_series_equal(series, df[col_name], check_names=False)


def test_sma_and_sma_vol_calculations() -> None:
    df = make_synthetic_ohlcv(60)
    sma10 = compute_indicator_series(
        df, IndicatorSpec(indicator="SMA", params={"length": 10})
    )
    assert sma10.iloc[:9].isna().all()
    assert np.isclose(sma10.iloc[9], df["close"].iloc[:10].mean())
    assert np.isclose(sma10.iloc[-1], df["close"].iloc[-10:].mean())

    vol15 = compute_indicator_series(
        df, IndicatorSpec(indicator="SMA_VOL", params={"length": 15})
    )
    assert vol15.iloc[:14].isna().all()
    assert np.isclose(vol15.iloc[14], df["volume"].iloc[:15].mean())


def test_ema_calculation_and_warmup_behavior() -> None:
    df = make_synthetic_ohlcv(260)
    ema20 = compute_indicator_series(
        df, IndicatorSpec(indicator="EMA", params={"length": 20})
    )
    assert ema20.iloc[:19].isna().all()
    assert ema20.iloc[19:].notna().all()

    alpha = 2.0 / (20.0 + 1.0)
    assert np.isclose(
        ema20.iloc[25],
        alpha * df["close"].iloc[25] + (1.0 - alpha) * ema20.iloc[24],
    )

    ema200 = compute_indicator_series(
        df, IndicatorSpec(indicator="EMA", params={"length": 200})
    )
    assert ema200.iloc[:199].isna().all()
    assert ema200.iloc[250:].notna().all()


def test_rsi_wilders_smoothing_and_extremes() -> None:
    df = make_synthetic_ohlcv(100)
    rsi = compute_indicator_series(
        df, IndicatorSpec(indicator="RSI", params={"length": 14})
    )
    valid = rsi.dropna()
    assert len(valid) > 80
    assert ((valid >= 0.0) & (valid <= 100.0)).all()

    # Pure uptrend -> RSI = 100
    up_df = make_synthetic_ohlcv(40).copy()
    up_df["close"] = np.linspace(100.0, 200.0, 40)
    rsi_up = compute_indicator_series(
        up_df, IndicatorSpec(indicator="RSI", params={"length": 14})
    )
    assert np.allclose(rsi_up.dropna(), 100.0)

    # Pure downtrend -> RSI = 0
    down_df = make_synthetic_ohlcv(40).copy()
    down_df["close"] = np.linspace(200.0, 100.0, 40)
    rsi_down = compute_indicator_series(
        down_df, IndicatorSpec(indicator="RSI", params={"length": 14})
    )
    assert np.allclose(rsi_down.dropna(), 0.0)


def test_macd_multi_outputs() -> None:
    df = make_synthetic_ohlcv(120)
    params = {"fast": 12, "slow": 26, "signal": 9}
    macd_line = compute_indicator_series(
        df, IndicatorSpec(indicator="MACD", output="macd", params=params)
    )
    signal_line = compute_indicator_series(
        df, IndicatorSpec(indicator="MACD", output="signal", params=params)
    )
    hist_line = compute_indicator_series(
        df, IndicatorSpec(indicator="MACD", output="hist", params=params)
    )

    ema12 = compute_indicator_series(
        df, IndicatorSpec(indicator="EMA", params={"length": 12})
    )
    ema26 = compute_indicator_series(
        df, IndicatorSpec(indicator="EMA", params={"length": 26})
    )
    mask = hist_line.notna()
    assert mask.sum() > 80
    assert np.allclose(macd_line[mask], (ema12 - ema26)[mask])
    assert np.allclose(hist_line[mask], (macd_line - signal_line)[mask])


def test_bbands_multi_outputs() -> None:
    df = make_synthetic_ohlcv(80)
    params = {"length": 20, "std": 2.0}
    upper = compute_indicator_series(
        df, IndicatorSpec(indicator="BBANDS", output="upper", params=params)
    )
    middle = compute_indicator_series(
        df, IndicatorSpec(indicator="BBANDS", output="middle", params=params)
    )
    lower = compute_indicator_series(
        df, IndicatorSpec(indicator="BBANDS", output="lower", params=params)
    )
    sma20 = compute_indicator_series(
        df, IndicatorSpec(indicator="SMA", params={"length": 20})
    )

    mask = middle.notna()
    assert mask.sum() == 61
    assert np.allclose(middle[mask], sma20[mask])
    assert (upper[mask] > middle[mask]).all()
    assert (middle[mask] > lower[mask]).all()
    assert np.allclose((upper - middle)[mask], (middle - lower)[mask])


def test_atr_wilders_rma_true_range() -> None:
    df = make_synthetic_ohlcv(80)
    # Introduce a large gap up on candle 50 to ensure prev_close gap is reflected
    df.loc[50, "open"] = df.loc[49, "close"] + 25.0
    df.loc[50, "high"] = df.loc[50, "open"] + 2.0
    df.loc[50, "low"] = df.loc[50, "open"] - 1.0
    df.loc[50, "close"] = df.loc[50, "open"] + 1.0

    atr = compute_indicator_series(
        df, IndicatorSpec(indicator="ATR", params={"length": 14})
    )
    assert atr.iloc[:13].isna().all()
    assert (atr.iloc[13:] > 0).all()
    # ATR must jump noticeably on bar 50 due to gap from bar 49 close
    assert atr.iloc[50] > atr.iloc[49] + 1.0


def test_stoch_multi_outputs_and_flat_window() -> None:
    df = make_synthetic_ohlcv(90)
    params = {"k": 14, "d": 3, "smooth_k": 3}
    stoch_k = compute_indicator_series(
        df, IndicatorSpec(indicator="STOCH", output="k", params=params)
    )
    stoch_d = compute_indicator_series(
        df, IndicatorSpec(indicator="STOCH", output="d", params=params)
    )

    valid_d = stoch_d.dropna()
    assert len(valid_d) > 70
    assert ((stoch_k.dropna() >= 0.0) & (stoch_k.dropna() <= 100.0)).all()
    assert ((valid_d >= 0.0) & (valid_d <= 100.0)).all()
    expected_d = stoch_k.rolling(3).mean()
    assert np.allclose(stoch_d.dropna(), expected_d.dropna())

    # Flat prices (high == low) should not produce inf/ZeroDivisionError
    flat_df = df.copy()
    flat_df[["open", "high", "low", "close"]] = 100.0
    flat_k = compute_indicator_series(
        flat_df, IndicatorSpec(indicator="STOCH", output="k", params=params)
    )
    assert np.isfinite(flat_k.dropna()).all()


# ---------------------------------------------------------------------------
# 4. Market Data Fetcher Tests (Pagination, Warmup, Cache Delta, Fallback)
# ---------------------------------------------------------------------------


def test_fetcher_pagination_warmup_and_ema200_readiness(tmp_path: Path) -> None:
    step_ms = 3_600_000  # 1h
    calls: list[dict[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "data-api.binance.vision"
        qs = {k: v[0] for k, v in parse_qs(urlparse(str(request.url)).query).items()}
        calls.append(qs)
        start_ms = int(qs["startTime"])
        end_ms = int(qs["endTime"])
        limit = int(qs.get("limit", "1000"))
        ts_list = _generate_hourly_candles_ms(start_ms, end_ms, step_ms)[:limit]
        payload = [
            [
                ts,
                f"{100.0 + i * 0.1:.4f}",
                f"{102.0 + i * 0.1:.4f}",
                f"{99.0 + i * 0.1:.4f}",
                f"{101.0 + i * 0.1:.4f}",
                "123.45",
                ts + step_ms - 1,
            ]
            for i, ts in enumerate(ts_list)
        ]
        return httpx.Response(200, json=payload)

    # ~95 days of 1h = 2280 bars + 250 warmup = 2530 bars -> requires 3 pages of 1000
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        df = fetch_ohlcv(
            symbol="BTCUSDT",
            timeframe="1h",
            start_date="2024-02-01",
            end_date="2024-05-05",
            warmup_candles=250,
            cache_dir=tmp_path,
            client=client,
        )

    assert len(calls) == 3
    assert int(df["is_warmup"].sum()) == 250

    actual_start = pd.Timestamp("2024-02-01 00:00:00", tz="UTC")
    assert df.attrs["backtest_start"] == actual_start
    first_backtest_row = df.loc[~df["is_warmup"]].iloc[0]
    assert first_backtest_row["timestamp"] == actual_start
    assert df["timestamp"].is_monotonic_increasing
    assert df["timestamp"].is_unique

    # EMA(200) must have ZERO NaNs across the entire backtest range!
    ema200 = compute_indicator_series(
        df, IndicatorSpec(indicator="EMA", params={"length": 200})
    )
    assert ema200.loc[~df["is_warmup"]].notna().all()


def test_fetcher_parquet_cache_hit_and_delta_fetch(tmp_path: Path) -> None:
    step_ms = 86_400_000  # 1d
    requested_ranges: list[tuple[int, int]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        qs = {k: v[0] for k, v in parse_qs(urlparse(str(request.url)).query).items()}
        start_ms = int(qs["startTime"])
        end_ms = int(qs["endTime"])
        limit = int(qs.get("limit", "1000"))
        requested_ranges.append((start_ms, end_ms))
        ts_list = _generate_hourly_candles_ms(start_ms, end_ms, step_ms)[:limit]
        payload = [
            [ts, "40000", "41000", "39500", "40500", "900", ts + step_ms - 1]
            for ts in ts_list
        ]
        return httpx.Response(200, json=payload)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        # 1. Cold fetch -> populates parquet cache
        df1 = fetch_ohlcv(
            symbol="BTCUSDT",
            timeframe="1d",
            start_date="2024-01-10",
            end_date="2024-01-20",
            warmup_candles=250,
            cache_dir=tmp_path,
            client=client,
        )
        cache_file = tmp_path / "BTCUSDT_1d.parquet"
        assert cache_file.exists()
        initial_calls = len(requested_ranges)
        assert initial_calls == 1

        # 2. Repeat exact same query -> 0 new HTTP requests!
        df2 = fetch_ohlcv(
            symbol="BTCUSDT",
            timeframe="1d",
            start_date="2024-01-10",
            end_date="2024-01-20",
            warmup_candles=250,
            cache_dir=tmp_path,
            client=client,
        )
        assert len(requested_ranges) == initial_calls
        pd.testing.assert_frame_equal(df1, df2)

        # 3. Extend end_date to 2024-01-25 -> fetches ONLY delta after 2024-01-20
        df3 = fetch_ohlcv(
            symbol="BTCUSDT",
            timeframe="1d",
            start_date="2024-01-10",
            end_date="2024-01-25",
            warmup_candles=250,
            cache_dir=tmp_path,
            client=client,
        )
        assert len(requested_ranges) == initial_calls + 1
        delta_start_ms, _ = requested_ranges[-1]
        jan21_ms = int(datetime(2024, 1, 21, tzinfo=timezone.utc).timestamp() * 1000)
        assert delta_start_ms == jan21_ms
        assert len(df3) == len(df1) + 5

        # 4. Extend start_date earlier by 3 days -> fetches ONLY head delta
        df4 = fetch_ohlcv(
            symbol="BTCUSDT",
            timeframe="1d",
            start_date="2024-01-07",
            end_date="2024-01-25",
            warmup_candles=250,
            cache_dir=tmp_path,
            client=client,
        )
        assert len(requested_ranges) == initial_calls + 2
        assert len(df4) == len(df3) + 3
        assert df4["timestamp"].is_unique


def test_fetcher_automatic_fallback_to_bybit_v5(tmp_path: Path) -> None:
    step_ms = 3_600_000  # 1h
    hosts_hit: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        hosts_hit.append(request.url.host)
        if request.url.host == "data-api.binance.vision":
            # Simulate geo-block / outage on primary Binance Vision API
            return httpx.Response(451, json={"code": 0, "msg": "Service unavailable"})

        assert request.url.host == "api.bybit.com"
        qs = {k: v[0] for k, v in parse_qs(urlparse(str(request.url)).query).items()}
        assert qs["category"] == "spot"
        assert qs["interval"] == "60"
        start_ms = int(qs["start"])
        end_ms = int(qs["end"])
        limit = int(qs.get("limit", "1000"))
        ts_list = _generate_hourly_candles_ms(start_ms, end_ms, step_ms)[:limit]
        # Bybit V5 returns candles sorted newest-first!
        bybit_list = [
            [str(ts), "2500.5", "2520.0", "2490.0", "2510.25", "450.0", "1129612.5"]
            for ts in reversed(ts_list)
        ]
        return httpx.Response(
            200,
            json={
                "retCode": 0,
                "retMsg": "OK",
                "result": {
                    "category": "spot",
                    "symbol": qs["symbol"],
                    "list": bybit_list,
                },
            },
        )

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        df = fetch_ohlcv(
            symbol="ETHUSDT",
            timeframe="1h",
            start_date="2024-03-01",
            end_date="2024-03-02",
            warmup_candles=250,
            cache_dir=tmp_path,
            client=client,
        )

    assert "data-api.binance.vision" in hosts_hit
    assert "api.bybit.com" in hosts_hit
    assert df["timestamp"].is_monotonic_increasing
    assert int(df["is_warmup"].sum()) == 250
    assert int((~df["is_warmup"]).sum()) == 48  # 2 full UTC days of 1h candles
    assert np.isclose(df["close"].iloc[0], 2510.25)


def test_live_smoke_fetch_if_network_available(tmp_path: Path) -> None:
    try:
        with httpx.Client(timeout=3.0) as client:
            df = fetch_ohlcv(
                symbol="BTCUSDT",
                timeframe="1d",
                start_date="2024-01-01",
                end_date="2024-01-05",
                warmup_candles=250,
                cache_dir=tmp_path,
                client=client,
            )
    except RuntimeError as exc:
        pytest.skip(f"Live exchange APIs unreachable in current environment: {exc}")

    assert not df.empty
    assert int(df["is_warmup"].sum()) == 250
    assert int((~df["is_warmup"]).sum()) == 5
    assert (df[["open", "high", "low", "close", "volume"]] > 0).all().all()
