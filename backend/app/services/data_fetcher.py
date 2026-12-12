from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from datetime import date, datetime, timedelta, timezone
import math
from pathlib import Path
import time
from uuid import uuid4

import httpx
import pandas as pd

BINANCE_KLINES_URL = "https://data-api.binance.vision/api/v3/klines"
BYBIT_KLINES_URL = "https://api.bybit.com/v5/market/kline"

MAX_CANDLES_PER_REQUEST = 1000
MAX_PARALLEL_WORKERS = 5
DEFAULT_WARMUP_CANDLES = 250
DEFAULT_CACHE_DIR = Path(__file__).resolve().parents[2] / "cache"

# Fast 2-second connect timeout so ISP-blocked exchanges fail over immediately
FAST_HTTP_TIMEOUT = httpx.Timeout(10.0, connect=2.0)
_BINANCE_COOLDOWN_SECONDS = 600.0
_binance_unreachable_until: float = 0.0

TIMEFRAME_MS: dict[str, int] = {
    "15m": 900_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
    "1d": 86_400_000,
}

BYBIT_INTERVAL_MAP: dict[str, str] = {
    "15m": "15",
    "1h": "60",
    "4h": "240",
    "1d": "D",
}

_CACHE_COLUMNS = ["timestamp", "open", "high", "low", "close", "volume"]


def reset_exchange_health() -> None:
    """Reset in-memory upstream health cooldown (useful for deterministic tests)."""
    global _binance_unreachable_until
    _binance_unreachable_until = 0.0


def _parse_utc_date(value: str | date | datetime) -> datetime:
    if isinstance(value, datetime):
        dt = value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=timezone.utc)
    d = date.fromisoformat(value.strip())
    return datetime(d.year, d.month, d.day, tzinfo=timezone.utc)


def _rows_to_dataframe(rows: list[tuple[int, float, float, float, float, float]]) -> pd.DataFrame:
    if not rows:
        return pd.DataFrame(
            {
                "timestamp": pd.Series(dtype="datetime64[ms, UTC]"),
                "open": pd.Series(dtype="float64"),
                "high": pd.Series(dtype="float64"),
                "low": pd.Series(dtype="float64"),
                "close": pd.Series(dtype="float64"),
                "volume": pd.Series(dtype="float64"),
            }
        )
    df = pd.DataFrame(rows, columns=_CACHE_COLUMNS)
    df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms", utc=True).dt.as_unit("ms")
    for col in ("open", "high", "low", "close", "volume"):
        df[col] = df[col].astype("float64")
    return (
        df.sort_values("timestamp")
        .drop_duplicates(subset=["timestamp"], keep="last")
        .reset_index(drop=True)
    )


def _parse_candle_row(raw: list) -> tuple[int, float, float, float, float, float]:
    if not isinstance(raw, (list, tuple)) or len(raw) < 6:
        raise ValueError("Malformed kline row from upstream exchange")
    ts_ms = int(raw[0])
    o, h, l, c, v = float(raw[1]), float(raw[2]), float(raw[3]), float(raw[4]), float(raw[5])
    if not all(math.isfinite(x) for x in (o, h, l, c, v)):
        raise ValueError("Non-finite numeric value in upstream kline row")
    return (ts_ms, o, h, l, c, v)


def _build_chunk_windows(start_ms: int, end_ms: int, step_ms: int) -> list[tuple[int, int]]:
    chunks: list[tuple[int, int]] = []
    cursor_ms = start_ms
    while cursor_ms <= end_ms:
        chunk_end_ms = min(cursor_ms + (MAX_CANDLES_PER_REQUEST - 1) * step_ms, end_ms)
        chunks.append((cursor_ms, chunk_end_ms))
        cursor_ms = chunk_end_ms + step_ms
    return chunks


class InvalidSymbolError(ValueError):
    """Raised when upstream exchanges explicitly reject the trading pair."""


def _fetch_one_binance_chunk(
    client: httpx.Client,
    symbol: str,
    timeframe: str,
    chunk_start_ms: int,
    chunk_end_ms: int,
) -> list[tuple[int, float, float, float, float, float]]:
    resp = client.get(
        BINANCE_KLINES_URL,
        params={
            "symbol": symbol,
            "interval": timeframe,
            "startTime": chunk_start_ms,
            "endTime": chunk_end_ms,
            "limit": MAX_CANDLES_PER_REQUEST,
        },
    )
    if resp.status_code == 400:
        try:
            err_body = resp.json()
        except Exception:
            err_body = {}
        if isinstance(err_body, dict) and err_body.get("code") == -1121:
            raise InvalidSymbolError(f"Invalid or unsupported symbol '{symbol}'")
    resp.raise_for_status()
    payload = resp.json()
    if not isinstance(payload, list):
        raise ValueError("Unexpected Binance klines payload")
    return [_parse_candle_row(item) for item in payload]


def _fetch_paginated_binance(
    client: httpx.Client,
    symbol: str,
    timeframe: str,
    start_ms: int,
    end_ms: int,
    *,
    parallel: bool = False,
) -> pd.DataFrame:
    step_ms = TIMEFRAME_MS[timeframe]
    chunks = _build_chunk_windows(start_ms, end_ms, step_ms)
    rows: list[tuple[int, float, float, float, float, float]] = []

    if parallel and len(chunks) > 1:
        workers = min(MAX_PARALLEL_WORKERS, len(chunks))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            part_lists = list(
                pool.map(
                    lambda win: _fetch_one_binance_chunk(
                        client, symbol, timeframe, win[0], win[1]
                    ),
                    chunks,
                )
            )
        for part in part_lists:
            rows.extend(part)
    else:
        for c_start, c_end in chunks:
            rows.extend(_fetch_one_binance_chunk(client, symbol, timeframe, c_start, c_end))

    return _rows_to_dataframe(rows)


def _fetch_one_bybit_chunk(
    client: httpx.Client,
    symbol: str,
    bybit_interval: str,
    chunk_start_ms: int,
    chunk_end_ms: int,
) -> list[tuple[int, float, float, float, float, float]]:
    resp = client.get(
        BYBIT_KLINES_URL,
        params={
            "category": "spot",
            "symbol": symbol,
            "interval": bybit_interval,
            "start": chunk_start_ms,
            "end": chunk_end_ms,
            "limit": MAX_CANDLES_PER_REQUEST,
        },
    )
    resp.raise_for_status()
    payload = resp.json()
    if not isinstance(payload, dict) or payload.get("retCode") != 0:
        ret_code = payload.get("retCode") if isinstance(payload, dict) else None
        msg = payload.get("retMsg") if isinstance(payload, dict) else "invalid payload"
        if ret_code == 10001:
            raise InvalidSymbolError(f"Invalid or unsupported symbol '{symbol}': {msg}")
        raise RuntimeError(f"Bybit API error: {msg}")
    raw_list = payload.get("result", {}).get("list")
    if not isinstance(raw_list, list):
        raise ValueError("Unexpected Bybit kline list payload")
    return [_parse_candle_row(item) for item in raw_list]


def _fetch_paginated_bybit(
    client: httpx.Client,
    symbol: str,
    timeframe: str,
    start_ms: int,
    end_ms: int,
    *,
    parallel: bool = False,
) -> pd.DataFrame:
    step_ms = TIMEFRAME_MS[timeframe]
    bybit_interval = BYBIT_INTERVAL_MAP[timeframe]
    chunks = _build_chunk_windows(start_ms, end_ms, step_ms)
    rows: list[tuple[int, float, float, float, float, float]] = []

    if parallel and len(chunks) > 1:
        workers = min(MAX_PARALLEL_WORKERS, len(chunks))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            part_lists = list(
                pool.map(
                    lambda win: _fetch_one_bybit_chunk(
                        client, symbol, bybit_interval, win[0], win[1]
                    ),
                    chunks,
                )
            )
        for part in part_lists:
            rows.extend(part)
    else:
        for c_start, c_end in chunks:
            rows.extend(
                _fetch_one_bybit_chunk(client, symbol, bybit_interval, c_start, c_end)
            )

    return _rows_to_dataframe(rows)


def _fetch_range_with_fallback(
    client: httpx.Client,
    symbol: str,
    timeframe: str,
    start_ms: int,
    end_ms: int,
    *,
    parallel: bool = False,
) -> pd.DataFrame:
    global _binance_unreachable_until

    # If Binance recently failed with ConnectTimeout/ConnectError, go straight to Bybit for 10 min
    if time.monotonic() < _binance_unreachable_until:
        try:
            return _fetch_paginated_bybit(
                client, symbol, timeframe, start_ms, end_ms, parallel=parallel
            )
        except InvalidSymbolError:
            raise
        except (httpx.HTTPError, ValueError, RuntimeError) as bybit_first_err:
            try:
                df = _fetch_paginated_binance(
                    client, symbol, timeframe, start_ms, end_ms, parallel=parallel
                )
                _binance_unreachable_until = 0.0
                return df
            except (httpx.HTTPError, ValueError, RuntimeError) as bin_retry_err:
                raise RuntimeError(
                    f"Market data fetch failed for {symbol} ({timeframe}). "
                    f"Bybit primary: {bybit_first_err}; Binance retry: {bin_retry_err}"
                ) from bin_retry_err

    try:
        return _fetch_paginated_binance(
            client, symbol, timeframe, start_ms, end_ms, parallel=parallel
        )
    except (httpx.HTTPError, ValueError, RuntimeError) as primary_err:
        if isinstance(primary_err, (httpx.ConnectTimeout, httpx.ConnectError)):
            _binance_unreachable_until = time.monotonic() + _BINANCE_COOLDOWN_SECONDS
        try:
            return _fetch_paginated_bybit(
                client, symbol, timeframe, start_ms, end_ms, parallel=parallel
            )
        except InvalidSymbolError:
            raise
        except (httpx.HTTPError, ValueError, RuntimeError) as fallback_err:
            if isinstance(primary_err, InvalidSymbolError):
                raise primary_err from fallback_err
            raise RuntimeError(
                f"Market data fetch failed for {symbol} ({timeframe}). "
                f"Binance: {primary_err}; Bybit fallback: {fallback_err}"
            ) from fallback_err


def _load_cache(cache_path: Path) -> pd.DataFrame | None:
    if not cache_path.exists():
        return None
    try:
        df = pd.read_parquet(cache_path)
        if not set(_CACHE_COLUMNS).issubset(df.columns) or df.empty:
            return None
        df = df[_CACHE_COLUMNS].copy()
        df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True).dt.as_unit("ms")
        return (
            df.sort_values("timestamp")
            .drop_duplicates(subset=["timestamp"], keep="last")
            .reset_index(drop=True)
        )
    except Exception:
        return None


def _save_cache(df: pd.DataFrame, cache_path: Path) -> None:
    if df.empty:
        return
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = cache_path.with_name(f"{cache_path.name}.{uuid4().hex}.tmp")
    try:
        df[_CACHE_COLUMNS].to_parquet(tmp_path, index=False)
        tmp_path.replace(cache_path)
    except OSError:
        tmp_path.unlink(missing_ok=True)


def fetch_ohlcv(
    symbol: str,
    timeframe: str,
    start_date: str | date | datetime,
    end_date: str | date | datetime,
    warmup_candles: int = DEFAULT_WARMUP_CANDLES,
    cache_dir: Path | None = None,
    client: httpx.Client | None = None,
) -> pd.DataFrame:
    """Fetch OHLCV with warmup bars, local Parquet delta caching, and fast parallel fallback."""
    norm_symbol = symbol.strip().upper()
    if timeframe not in TIMEFRAME_MS:
        raise ValueError(f"Unsupported timeframe '{timeframe}'")
    if warmup_candles < 0:
        raise ValueError("warmup_candles must be >= 0")

    step_ms = TIMEFRAME_MS[timeframe]
    start_dt = _parse_utc_date(start_date)
    end_dt = _parse_utc_date(end_date)
    if end_dt <= start_dt:
        raise ValueError("end_date must be strictly after start_date")

    actual_start_ms = round(start_dt.timestamp() * 1000)
    end_day_last_ms = round((end_dt + timedelta(days=1)).timestamp() * 1000) - 1
    now_ms = round(datetime.now(timezone.utc).timestamp() * 1000)
    last_closed_ms = ((now_ms // step_ms) - 1) * step_ms
    aligned_end_ms = min((end_day_last_ms // step_ms) * step_ms, last_closed_ms)
    if aligned_end_ms < actual_start_ms:
        raise ValueError("Requested date range has no closed candles yet (in the future)")

    warmup_start_ms = actual_start_ms - warmup_candles * step_ms

    target_cache_dir = Path(cache_dir) if cache_dir is not None else DEFAULT_CACHE_DIR
    cache_path = target_cache_dir / f"{norm_symbol}_{timeframe}.parquet"
    cached_df = _load_cache(cache_path)

    missing_ranges: list[tuple[int, int]] = []
    if cached_df is None:
        missing_ranges.append((warmup_start_ms, aligned_end_ms))
    else:
        cache_min_ms = round(cached_df["timestamp"].iloc[0].timestamp() * 1000)
        cache_max_ms = round(cached_df["timestamp"].iloc[-1].timestamp() * 1000)
        # shortcut: single contiguous cache window per symbol/timeframe, upgrade to range-index metadata if multi-era disjoint caching is needed
        max_bridge_ms = 5000 * step_ms
        if (
            aligned_end_ms < cache_min_ms - max_bridge_ms
            or warmup_start_ms > cache_max_ms + max_bridge_ms
        ):
            cached_df = None
            missing_ranges.append((warmup_start_ms, aligned_end_ms))
        else:
            if warmup_start_ms < cache_min_ms:
                missing_ranges.append((warmup_start_ms, cache_min_ms - step_ms))
            if aligned_end_ms > cache_max_ms:
                missing_ranges.append((cache_max_ms + step_ms, aligned_end_ms))

    if missing_ranges:
        use_parallel = client is None
        ctx = (
            nullcontext(client)
            if client is not None
            else httpx.Client(timeout=FAST_HTTP_TIMEOUT)
        )
        with ctx as http_client:
            fetched_parts = [
                _fetch_range_with_fallback(
                    http_client, norm_symbol, timeframe, s_ms, e_ms, parallel=use_parallel
                )
                for s_ms, e_ms in missing_ranges
            ]
        frames = [
            f
            for f in ([cached_df] if cached_df is not None else []) + fetched_parts
            if not f.empty
        ]
        cached_df = (
            pd.concat(frames, ignore_index=True)
            .sort_values("timestamp")
            .drop_duplicates(subset=["timestamp"], keep="last")
            .reset_index(drop=True)
            if frames
            else _rows_to_dataframe([])
        )
        _save_cache(cached_df, cache_path)

    warmup_start_ts = pd.Timestamp(warmup_start_ms, unit="ms", tz="UTC")
    actual_start_ts = pd.Timestamp(actual_start_ms, unit="ms", tz="UTC")
    aligned_end_ts = pd.Timestamp(aligned_end_ms, unit="ms", tz="UTC")

    mask = (cached_df["timestamp"] >= warmup_start_ts) & (
        cached_df["timestamp"] <= aligned_end_ts
    )
    result = cached_df.loc[mask].copy().reset_index(drop=True)
    result["is_warmup"] = result["timestamp"] < actual_start_ts
    result.attrs["backtest_start"] = actual_start_ts
    return result
