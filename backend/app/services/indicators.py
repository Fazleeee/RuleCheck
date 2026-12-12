from __future__ import annotations

import math
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
import pandas as pd

from app.schemas import IndicatorSpec

_BASE_COLUMN_MAP: dict[str, str] = {
    "OPEN": "open",
    "HIGH": "high",
    "LOW": "low",
    "CLOSE": "close",
    "VOLUME": "volume",
}


def _pos_int(params: dict[str, float | int], key: str, default: int) -> int:
    val = int(params.get(key, default))
    if val < 1:
        raise ValueError(f"Indicator parameter '{key}' must be >= 1, got {val}")
    return val


def _pos_float(params: dict[str, float | int], key: str, default: float) -> float:
    val = float(params.get(key, default))
    if val <= 0.0:
        raise ValueError(f"Indicator parameter '{key}' must be > 0, got {val}")
    return val


def _ema(series: pd.Series, length: int) -> pd.Series:
    return series.ewm(span=length, adjust=False, min_periods=length).mean()


def _rma(series: pd.Series, length: int) -> pd.Series:
    return series.ewm(alpha=1.0 / length, adjust=False, min_periods=length).mean()


def _wma(series: pd.Series, length: int) -> pd.Series:
    arr = series.to_numpy(dtype="float64")
    n = len(arr)
    out = np.full(n, np.nan, dtype="float64")
    if length == 1:
        return series.astype("float64")
    if n < length:
        return pd.Series(out, index=series.index, dtype="float64")
    weights = np.arange(1, length + 1, dtype="float64")
    w_sum = float(weights.sum())
    windows = sliding_window_view(arr, length)
    out[length - 1 :] = windows.dot(weights) / w_sum
    return pd.Series(out, index=series.index, dtype="float64")


def _atr_series(high: pd.Series, low: pd.Series, close: pd.Series, length: int) -> pd.Series:
    prev_close = close.shift(1)
    tr = pd.concat(
        [high - low, (high - prev_close).abs(), (low - prev_close).abs()],
        axis=1,
    ).max(axis=1)
    return _rma(tr, length)


def _rsi_series(close: pd.Series, length: int) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = _rma(gain, length)
    avg_loss = _rma(loss, length)
    total = avg_gain + avg_loss
    safe_total = total.where(total != 0.0, np.nan)
    return (100.0 * avg_gain / safe_total).where(total != 0.0, 50.0).where(total.notna())


def _safe_ratio(num: pd.Series, denom: pd.Series, flat_fill: float = 0.0) -> pd.Series:
    valid_mask = num.notna() & denom.notna()
    safe_denom = denom.where(denom.abs() > 1e-12, np.nan)
    return (num / safe_denom).fillna(flat_fill).where(valid_mask)


def compute_indicator_series(df: pd.DataFrame, spec: IndicatorSpec) -> pd.Series:
    """Compute a single indicator output series aligned to ``df.index``."""
    ind = spec.indicator
    out = spec.output
    params = spec.params

    if ind in _BASE_COLUMN_MAP:
        if out != "value":
            raise ValueError(f"Unsupported output '{out}' for {ind}")
        return df[_BASE_COLUMN_MAP[ind]].astype(float)

    open_s = df["open"].astype(float)
    high = df["high"].astype(float)
    low = df["low"].astype(float)
    close = df["close"].astype(float)
    volume = df["volume"].astype(float)

    # -----------------------------------------------------------------------
    # 1. Price & Candle Action
    # -----------------------------------------------------------------------
    if ind == "TYPICAL_PRICE":
        return (high + low + close) / 3.0

    if ind == "MEDIAN_PRICE":
        return (high + low) / 2.0

    if ind == "PREV_CLOSE":
        length = _pos_int(params, "length", 1)
        return close.shift(length)

    if ind == "CANDLE_BODY_PCT":
        return _safe_ratio((close - open_s).abs() * 100.0, open_s, 0.0)

    if ind == "UPPER_WICK_PCT":
        top_body = np.maximum(open_s, close)
        return _safe_ratio((high - top_body).clip(lower=0.0) * 100.0, open_s, 0.0)

    if ind == "LOWER_WICK_PCT":
        bot_body = np.minimum(open_s, close)
        return _safe_ratio((bot_body - low).clip(lower=0.0) * 100.0, open_s, 0.0)

    # -----------------------------------------------------------------------
    # 2. Price Performance
    # -----------------------------------------------------------------------
    if ind in ("PRICE_CHANGE_PCT", "ROC"):
        length = _pos_int(params, "length", 14 if ind == "PRICE_CHANGE_PCT" else 12)
        prev = close.shift(length)
        return _safe_ratio((close - prev) * 100.0, prev, 0.0)

    if ind == "HIGHEST_HIGH":
        length = _pos_int(params, "length", 20)
        return high.rolling(window=length, min_periods=length).max()

    if ind == "LOWEST_LOW":
        length = _pos_int(params, "length", 20)
        return low.rolling(window=length, min_periods=length).min()

    if ind == "DIST_FROM_HIGH_PCT":
        length = _pos_int(params, "length", 20)
        hh = high.rolling(window=length, min_periods=length).max()
        return _safe_ratio((close - hh) * 100.0, hh, 0.0)

    if ind == "DIST_FROM_LOW_PCT":
        length = _pos_int(params, "length", 20)
        ll = low.rolling(window=length, min_periods=length).min()
        return _safe_ratio((close - ll) * 100.0, ll, 0.0)

    # -----------------------------------------------------------------------
    # 3. Moving Averages
    # -----------------------------------------------------------------------
    if ind == "SMA":
        length = _pos_int(params, "length", 20)
        return close.rolling(window=length, min_periods=length).mean()

    if ind == "EMA":
        length = _pos_int(params, "length", 20)
        return _ema(close, length)

    if ind == "WMA":
        length = _pos_int(params, "length", 20)
        return _wma(close, length)

    if ind == "HMA":
        length = _pos_int(params, "length", 20)
        half_len = max(1, length // 2)
        sqrt_len = max(1, int(math.isqrt(length)))
        raw_hma = 2.0 * _wma(close, half_len) - _wma(close, length)
        return _wma(raw_hma, sqrt_len)

    if ind == "DEMA":
        length = _pos_int(params, "length", 20)
        e1 = _ema(close, length)
        e2 = _ema(e1, length)
        return 2.0 * e1 - e2

    if ind == "TEMA":
        length = _pos_int(params, "length", 20)
        e1 = _ema(close, length)
        e2 = _ema(e1, length)
        e3 = _ema(e2, length)
        return 3.0 * e1 - 3.0 * e2 + e3

    if ind == "VWMA":
        length = _pos_int(params, "length", 20)
        pv_sum = (close * volume).rolling(window=length, min_periods=length).sum()
        v_sum = volume.rolling(window=length, min_periods=length).sum()
        return _safe_ratio(pv_sum, v_sum, 0.0).where(v_sum <= 1e-12, pv_sum / v_sum).fillna(
            close.rolling(window=length, min_periods=length).mean()
        )

    if ind == "VWAP_ROLLING":
        length = _pos_int(params, "length", 20)
        tp = (high + low + close) / 3.0
        pv_sum = (tp * volume).rolling(window=length, min_periods=length).sum()
        v_sum = volume.rolling(window=length, min_periods=length).sum()
        fallback = tp.rolling(window=length, min_periods=length).mean()
        safe_v = v_sum.where(v_sum > 1e-12, np.nan)
        return (pv_sum / safe_v).fillna(fallback)

    # -----------------------------------------------------------------------
    # 4. Trend Strength & Ichimoku
    # -----------------------------------------------------------------------
    if ind == "ADX":
        length = _pos_int(params, "length", 14)
        up_move = high.diff()
        down_move = -low.diff()
        plus_dm = pd.Series(
            np.where((up_move > down_move) & (up_move > 0.0), up_move, 0.0),
            index=df.index,
            dtype="float64",
        )
        minus_dm = pd.Series(
            np.where((down_move > up_move) & (down_move > 0.0), down_move, 0.0),
            index=df.index,
            dtype="float64",
        )
        atr = _atr_series(high, low, close, length)
        plus_di = _safe_ratio(100.0 * _rma(plus_dm, length), atr, 0.0)
        minus_di = _safe_ratio(100.0 * _rma(minus_dm, length), atr, 0.0)
        if out == "plus_di":
            return plus_di
        if out == "minus_di":
            return minus_di
        dx = _safe_ratio(100.0 * (plus_di - minus_di).abs(), plus_di + minus_di, 0.0)
        return _rma(dx, length)

    if ind == "SUPERTREND":
        length = _pos_int(params, "length", 10)
        mult = _pos_float(params, "mult", 3.0)
        atr = _atr_series(high, low, close, length)
        hl2 = ((high + low) / 2.0).to_numpy(dtype="float64")
        c_arr = close.to_numpy(dtype="float64")
        atr_arr = atr.to_numpy(dtype="float64")
        n = len(c_arr)

        st_val = np.full(n, np.nan, dtype="float64")
        st_dir = np.full(n, np.nan, dtype="float64")
        valid_indices = np.flatnonzero(~np.isnan(atr_arr))
        if len(valid_indices) > 0:
            first = int(valid_indices[0])
            basic_ub = hl2 + mult * atr_arr
            basic_lb = hl2 - mult * atr_arr
            final_ub = np.full(n, np.nan, dtype="float64")
            final_lb = np.full(n, np.nan, dtype="float64")
            final_ub[first] = basic_ub[first]
            final_lb[first] = basic_lb[first]
            st_dir[first] = 1.0 if c_arr[first] >= hl2[first] else -1.0
            st_val[first] = final_lb[first] if st_dir[first] == 1.0 else final_ub[first]

            for i in range(first + 1, n):
                if basic_ub[i] < final_ub[i - 1] or c_arr[i - 1] > final_ub[i - 1]:
                    final_ub[i] = basic_ub[i]
                else:
                    final_ub[i] = final_ub[i - 1]

                if basic_lb[i] > final_lb[i - 1] or c_arr[i - 1] < final_lb[i - 1]:
                    final_lb[i] = basic_lb[i]
                else:
                    final_lb[i] = final_lb[i - 1]

                prev_d = st_dir[i - 1]
                if prev_d == -1.0 and c_arr[i] > final_ub[i]:
                    st_dir[i] = 1.0
                elif prev_d == 1.0 and c_arr[i] < final_lb[i]:
                    st_dir[i] = -1.0
                else:
                    st_dir[i] = prev_d

                st_val[i] = final_lb[i] if st_dir[i] == 1.0 else final_ub[i]

        if out == "direction":
            return pd.Series(st_dir, index=df.index, dtype="float64")
        return pd.Series(st_val, index=df.index, dtype="float64")

    if ind == "AROON":
        length = _pos_int(params, "length", 14)
        win = length + 1
        n = len(df)
        aroon_up = np.full(n, np.nan, dtype="float64")
        aroon_dn = np.full(n, np.nan, dtype="float64")
        if n >= win:
            h_win = sliding_window_view(high.to_numpy(dtype="float64"), win)
            l_win = sliding_window_view(low.to_numpy(dtype="float64"), win)
            # Last occurrence of max/min inside window of size (length + 1)
            bars_since_high = np.argmax(h_win[:, ::-1], axis=1)
            bars_since_low = np.argmax(l_win[:, ::-1], axis=1)
            aroon_up[length:] = ((length - bars_since_high) / float(length)) * 100.0
            aroon_dn[length:] = ((length - bars_since_low) / float(length)) * 100.0
        up_s = pd.Series(aroon_up, index=df.index, dtype="float64")
        dn_s = pd.Series(aroon_dn, index=df.index, dtype="float64")
        if out == "up":
            return up_s
        if out == "down":
            return dn_s
        return up_s - dn_s

    if ind == "ICHIMOKU":
        tenkan_len = _pos_int(params, "tenkan", 9)
        kijun_len = _pos_int(params, "kijun", 26)
        senkou_len = _pos_int(params, "senkou", 52)
        tenkan = (
            high.rolling(tenkan_len, min_periods=tenkan_len).max()
            + low.rolling(tenkan_len, min_periods=tenkan_len).min()
        ) / 2.0
        if out in ("tenkan", "value"):
            return tenkan
        kijun = (
            high.rolling(kijun_len, min_periods=kijun_len).max()
            + low.rolling(kijun_len, min_periods=kijun_len).min()
        ) / 2.0
        if out == "kijun":
            return kijun
        if out == "senkou_a":
            return ((tenkan + kijun) / 2.0).shift(kijun_len)
        if out == "senkou_b":
            span_b_raw = (
                high.rolling(senkou_len, min_periods=senkou_len).max()
                + low.rolling(senkou_len, min_periods=senkou_len).min()
            ) / 2.0
            return span_b_raw.shift(kijun_len)
        raise ValueError(f"Unsupported output '{out}' for ICHIMOKU")

    if ind == "LINREG_SLOPE":
        length = _pos_int(params, "length", 20)
        c_arr = close.to_numpy(dtype="float64")
        n = len(c_arr)
        slope_out = np.full(n, np.nan, dtype="float64")
        if length == 1:
            return pd.Series(0.0, index=df.index, dtype="float64")
        if n >= length:
            x = np.arange(length, dtype="float64")
            x_centered = x - x.mean()
            denom = float(np.dot(x_centered, x_centered))
            windows = sliding_window_view(c_arr, length)
            slope_out[length - 1 :] = windows.dot(x_centered) / denom
        return pd.Series(slope_out, index=df.index, dtype="float64")

    # -----------------------------------------------------------------------
    # 5. Momentum & Oscillators
    # -----------------------------------------------------------------------
    if ind == "RSI":
        length = _pos_int(params, "length", 14)
        return _rsi_series(close, length)

    if ind == "STOCH":
        k_len = _pos_int(params, "k", 14)
        d_len = _pos_int(params, "d", 3)
        smooth_k = _pos_int(params, "smooth_k", 3)
        lowest_low = low.rolling(window=k_len, min_periods=k_len).min()
        highest_high = high.rolling(window=k_len, min_periods=k_len).max()
        denom = highest_high - lowest_low
        safe_denom = denom.where(denom != 0.0, np.nan)
        raw_k = (
            (100.0 * (close - lowest_low) / safe_denom)
            .where(denom != 0.0, 50.0)
            .where(denom.notna())
        )
        stoch_k = raw_k.rolling(window=smooth_k, min_periods=smooth_k).mean()
        if out in ("k", "value"):
            return stoch_k
        if out == "d":
            return stoch_k.rolling(window=d_len, min_periods=d_len).mean()
        raise ValueError(f"Unsupported output '{out}' for STOCH")

    if ind == "STOCH_RSI":
        length = _pos_int(params, "length", 14)
        k_smooth = _pos_int(params, "k", 3)
        d_smooth = _pos_int(params, "d", 3)
        rsi = _rsi_series(close, length)
        r_min = rsi.rolling(window=length, min_periods=length).min()
        r_max = rsi.rolling(window=length, min_periods=length).max()
        raw_sr = _safe_ratio(100.0 * (rsi - r_min), r_max - r_min, 50.0)
        sr_k = raw_sr.rolling(window=k_smooth, min_periods=k_smooth).mean()
        if out in ("k", "value"):
            return sr_k
        if out == "d":
            return sr_k.rolling(window=d_smooth, min_periods=d_smooth).mean()
        raise ValueError(f"Unsupported output '{out}' for STOCH_RSI")

    if ind == "MACD":
        fast = _pos_int(params, "fast", 12)
        slow = _pos_int(params, "slow", 26)
        signal = _pos_int(params, "signal", 9)
        macd_line = _ema(close, fast) - _ema(close, slow)
        if out in ("macd", "value"):
            return macd_line
        signal_line = _ema(macd_line, signal)
        if out == "signal":
            return signal_line
        if out == "hist":
            return macd_line - signal_line
        raise ValueError(f"Unsupported output '{out}' for MACD")

    if ind == "CCI":
        length = _pos_int(params, "length", 20)
        tp = (high + low + close) / 3.0
        tp_arr = tp.to_numpy(dtype="float64")
        n = len(tp_arr)
        cci_out = np.full(n, np.nan, dtype="float64")
        if n >= length:
            windows = sliding_window_view(tp_arr, length)
            means = windows.mean(axis=1)
            mad = np.abs(windows - means[:, None]).mean(axis=1)
            denom = 0.015 * mad
            num = tp_arr[length - 1 :] - means
            cci_out[length - 1 :] = np.where(denom > 1e-12, num / denom, 0.0)
        return pd.Series(cci_out, index=df.index, dtype="float64")

    if ind == "WILLR":
        length = _pos_int(params, "length", 14)
        hh = high.rolling(window=length, min_periods=length).max()
        ll = low.rolling(window=length, min_periods=length).min()
        return _safe_ratio(-100.0 * (hh - close), hh - ll, -50.0)

    if ind == "MOM":
        length = _pos_int(params, "length", 10)
        return close - close.shift(length)

    if ind == "AO":
        mp = (high + low) / 2.0
        return mp.rolling(5, min_periods=5).mean() - mp.rolling(34, min_periods=34).mean()

    # -----------------------------------------------------------------------
    # 6. Volatility & Standard Deviation Bands
    # -----------------------------------------------------------------------
    if ind == "BBANDS":
        length = _pos_int(params, "length", 20)
        std_mult = _pos_float(params, "std", 2.0)
        middle = close.rolling(window=length, min_periods=length).mean()
        if out in ("middle", "value"):
            return middle
        stdev = close.rolling(window=length, min_periods=length).std(ddof=0)
        upper = middle + std_mult * stdev
        lower = middle - std_mult * stdev
        if out == "upper":
            return upper
        if out == "lower":
            return lower
        if out == "width_pct":
            return _safe_ratio((upper - lower) * 100.0, middle, 0.0)
        if out == "pct_b":
            return _safe_ratio(close - lower, upper - lower, 0.5)
        raise ValueError(f"Unsupported output '{out}' for BBANDS")

    if ind == "PRICE_STD_BAND":
        length = _pos_int(params, "length", 20)
        mult = float(params.get("mult", 2.0))
        middle = close.rolling(window=length, min_periods=length).mean()
        stdev = close.rolling(window=length, min_periods=length).std(ddof=0)
        return middle + mult * stdev

    if ind == "KELTNER":
        length = _pos_int(params, "length", 20)
        mult = _pos_float(params, "mult", 2.0)
        middle = _ema(close, length)
        if out in ("middle", "value"):
            return middle
        atr = _atr_series(high, low, close, length)
        if out == "upper":
            return middle + mult * atr
        if out == "lower":
            return middle - mult * atr
        raise ValueError(f"Unsupported output '{out}' for KELTNER")

    if ind == "DONCHIAN":
        length = _pos_int(params, "length", 20)
        upper = high.rolling(window=length, min_periods=length).max()
        lower = low.rolling(window=length, min_periods=length).min()
        if out == "upper":
            return upper
        if out == "lower":
            return lower
        if out in ("middle", "value"):
            return (upper + lower) / 2.0
        raise ValueError(f"Unsupported output '{out}' for DONCHIAN")

    if ind == "ATR":
        length = _pos_int(params, "length", 14)
        return _atr_series(high, low, close, length)

    if ind == "NATR":
        length = _pos_int(params, "length", 14)
        atr = _atr_series(high, low, close, length)
        return _safe_ratio(atr * 100.0, close, 0.0)

    if ind == "HIST_VOL":
        length = _pos_int(params, "length", 20)
        safe_prev = close.shift(1).where(close.shift(1) > 0.0, np.nan)
        log_ret = np.log(close.where(close > 0.0, np.nan) / safe_prev)
        return log_ret.rolling(window=length, min_periods=length).std(ddof=0) * math.sqrt(365.0) * 100.0

    # -----------------------------------------------------------------------
    # 7. Volume & Liquidity
    # -----------------------------------------------------------------------
    if ind == "QUOTE_VOLUME":
        return close * volume

    if ind == "SMA_VOL":
        length = _pos_int(params, "length", 20)
        return volume.rolling(window=length, min_periods=length).mean()

    if ind == "EMA_VOL":
        length = _pos_int(params, "length", 20)
        return _ema(volume, length)

    if ind == "RVOL":
        length = _pos_int(params, "length", 20)
        sma_v = volume.rolling(window=length, min_periods=length).mean()
        return _safe_ratio(volume, sma_v, 1.0)

    if ind == "VOL_CHANGE_PCT":
        length = _pos_int(params, "length", 1)
        prev_v = volume.shift(length)
        return _safe_ratio((volume - prev_v) * 100.0, prev_v, 0.0)

    # -----------------------------------------------------------------------
    # 8. Smart Money & Accumulation
    # -----------------------------------------------------------------------
    if ind in ("OBV", "OBV_EMA"):
        direction = np.sign(close.diff()).fillna(0.0)
        obv = (direction * volume).cumsum()
        if ind == "OBV":
            return obv
        length = _pos_int(params, "length", 20)
        return _ema(obv, length)

    if ind == "MFI":
        length = _pos_int(params, "length", 14)
        tp = (high + low + close) / 3.0
        tp_diff = tp.diff()
        raw_mf = tp * volume
        pos_mf = raw_mf.where(tp_diff > 0.0, 0.0).where(tp_diff.notna())
        neg_mf = raw_mf.where(tp_diff < 0.0, 0.0).where(tp_diff.notna())
        pos_sum = pos_mf.rolling(window=length, min_periods=length).sum()
        neg_sum = neg_mf.rolling(window=length, min_periods=length).sum()
        total_mf = pos_sum + neg_sum
        return _safe_ratio(100.0 * pos_sum, total_mf, 50.0)

    if ind in ("CMF", "ADL"):
        hl_range = high - low
        mfm = _safe_ratio((close - low) - (high - close), hl_range, 0.0)
        mfv = mfm * volume
        if ind == "ADL":
            return mfv.cumsum()
        length = _pos_int(params, "length", 20)
        return _safe_ratio(
            mfv.rolling(window=length, min_periods=length).sum(),
            volume.rolling(window=length, min_periods=length).sum(),
            0.0,
        )

    if ind == "EFI":
        length = _pos_int(params, "length", 13)
        raw_force = close.diff() * volume
        return _ema(raw_force, length)

    if ind == "VWAP_DIST_PCT":
        length = _pos_int(params, "length", 20)
        vwap = compute_indicator_series(
            df, IndicatorSpec(indicator="VWAP_ROLLING", params={"length": length})
        )
        return _safe_ratio((close - vwap) * 100.0, vwap, 0.0)

    # -----------------------------------------------------------------------
    # 9. Quant & Risk Ratios
    # -----------------------------------------------------------------------
    if ind == "ZSCORE":
        length = _pos_int(params, "length", 20)
        mean = close.rolling(window=length, min_periods=length).mean()
        stdev = close.rolling(window=length, min_periods=length).std(ddof=0)
        return _safe_ratio(close - mean, stdev, 0.0)

    if ind == "ROLLING_SHARPE":
        length = _pos_int(params, "length", 30)
        ret = close.pct_change()
        mean_r = ret.rolling(window=length, min_periods=length).mean()
        std_r = ret.rolling(window=length, min_periods=length).std(ddof=0)
        return _safe_ratio(mean_r * math.sqrt(365.0), std_r, 0.0)

    if ind == "ROLLING_SORTINO":
        length = _pos_int(params, "length", 30)
        ret = close.pct_change()
        mean_r = ret.rolling(window=length, min_periods=length).mean()
        downside_sq = (ret.clip(upper=0.0) ** 2).rolling(window=length, min_periods=length).mean()
        downside_dev = np.sqrt(downside_sq)
        return _safe_ratio(mean_r * math.sqrt(365.0), downside_dev, 0.0)

    if ind == "ROLLING_DRAWDOWN_PCT":
        length = _pos_int(params, "length", 50)
        peak = close.rolling(window=length, min_periods=length).max()
        return _safe_ratio((close - peak) * 100.0, peak, 0.0)

    if ind == "KAUFMAN_ER":
        length = _pos_int(params, "length", 10)
        direction = (close - close.shift(length)).abs()
        volatility = close.diff().abs().rolling(window=length, min_periods=length).sum()
        return _safe_ratio(direction, volatility, 0.0)

    # -----------------------------------------------------------------------
    # 10. Candlestick Patterns (1.0 / 0.0)
    # -----------------------------------------------------------------------
    if ind == "PAT_GREEN_CANDLE":
        return (close > open_s).astype("float64")

    if ind == "PAT_RED_CANDLE":
        return (close < open_s).astype("float64")

    if ind == "PAT_HH_HL":
        cond = (high > high.shift(1)) & (low > low.shift(1))
        return cond.fillna(False).astype("float64")

    if ind == "PAT_DOJI":
        rng = high - low
        body = (close - open_s).abs()
        cond = (rng > 0.0) & (body <= 0.1 * rng)
        return cond.fillna(False).astype("float64")

    if ind == "PAT_HAMMER":
        rng = high - low
        body = (close - open_s).abs()
        eff_body = np.maximum(body, rng * 0.05)
        upper_w = high - np.maximum(open_s, close)
        lower_w = np.minimum(open_s, close) - low
        cond = (rng > 0.0) & (lower_w >= 2.0 * eff_body) & (upper_w <= 0.5 * eff_body)
        return cond.fillna(False).astype("float64")

    if ind == "PAT_SHOOTING_STAR":
        rng = high - low
        body = (close - open_s).abs()
        eff_body = np.maximum(body, rng * 0.05)
        upper_w = high - np.maximum(open_s, close)
        lower_w = np.minimum(open_s, close) - low
        cond = (rng > 0.0) & (upper_w >= 2.0 * eff_body) & (lower_w <= 0.5 * eff_body)
        return cond.fillna(False).astype("float64")

    if ind == "PAT_BULL_ENGULF":
        prev_o = open_s.shift(1)
        prev_c = close.shift(1)
        cond = (
            (prev_c < prev_o)
            & (close > open_s)
            & (open_s <= prev_c)
            & (close >= prev_o)
        )
        return cond.fillna(False).astype("float64")

    if ind == "PAT_BEAR_ENGULF":
        prev_o = open_s.shift(1)
        prev_c = close.shift(1)
        cond = (
            (prev_c > prev_o)
            & (close < open_s)
            & (open_s >= prev_c)
            & (close <= prev_o)
        )
        return cond.fillna(False).astype("float64")

    raise ValueError(f"Unsupported indicator '{ind}'")
