from __future__ import annotations

from functools import reduce
import math
import operator

import numpy as np
import pandas as pd

from app.schemas import BacktestRequest, IndicatorSpec, LogicLiteral, RuleCondition
from app.services.indicators import compute_indicator_series

MIN_WARMUP_CANDLES = 250
WARMUP_SAFETY_BUFFER = 50


def _spec_lookback(spec: IndicatorSpec) -> int:
    ind = spec.indicator
    p = spec.params

    if ind in (
        "OPEN",
        "HIGH",
        "LOW",
        "CLOSE",
        "TYPICAL_PRICE",
        "MEDIAN_PRICE",
        "CANDLE_BODY_PCT",
        "UPPER_WICK_PCT",
        "LOWER_WICK_PCT",
        "VOLUME",
        "QUOTE_VOLUME",
        "OBV",
        "ADL",
        "PAT_GREEN_CANDLE",
        "PAT_RED_CANDLE",
        "PAT_DOJI",
        "PAT_HAMMER",
        "PAT_SHOOTING_STAR",
    ):
        return 1

    if ind in ("PAT_HH_HL", "PAT_BULL_ENGULF", "PAT_BEAR_ENGULF"):
        return 2

    if ind == "AO":
        return 34

    if ind == "MACD":
        fast = max(1, int(p.get("fast", 12)))
        slow = max(1, int(p.get("slow", 26)))
        sig = max(1, int(p.get("signal", 9)))
        return max(fast, slow) + sig

    if ind == "STOCH":
        k_len = max(1, int(p.get("k", 14)))
        smooth_k = max(1, int(p.get("smooth_k", 3)))
        d_len = max(1, int(p.get("d", 3)))
        return k_len + smooth_k + d_len

    if ind == "STOCH_RSI":
        length = max(1, int(p.get("length", 14)))
        k_len = max(1, int(p.get("k", 3)))
        d_len = max(1, int(p.get("d", 3)))
        return length * 2 + k_len + d_len

    if ind == "ICHIMOKU":
        tenkan = max(1, int(p.get("tenkan", 9)))
        kijun = max(1, int(p.get("kijun", 26)))
        senkou = max(1, int(p.get("senkou", 52)))
        return max(tenkan, kijun, senkou) + kijun

    length = max(1, int(p.get("length", 20)))
    if ind == "HMA":
        return length + max(1, int(math.isqrt(length)))
    if ind in ("DEMA", "ADX"):
        return length * 2
    if ind == "TEMA":
        return length * 3
    if ind in (
        "PREV_CLOSE",
        "PRICE_CHANGE_PCT",
        "ROC",
        "MOM",
        "HIST_VOL",
        "VOL_CHANGE_PCT",
        "MFI",
        "EFI",
        "ROLLING_SHARPE",
        "ROLLING_SORTINO",
        "KAUFMAN_ER",
        "AROON",
    ):
        return length + 1
    return length


def compute_required_warmup(req: BacktestRequest) -> int:
    """Return dynamic warmup bar count >= max(250, largest_indicator_period + 50)."""
    max_period = 1
    active_rules = (
        (*req.entry_rules, *req.exit_rules)
        if req.exit_mode == "custom_rules"
        else tuple(req.entry_rules)
    )
    for rule in active_rules:
        max_period = max(max_period, _spec_lookback(rule.left))
        if rule.right.type == "indicator" and rule.right.indicator is not None:
            right_spec = IndicatorSpec(
                indicator=rule.right.indicator,
                output=rule.right.output,
                params=rule.right.params,
            )
            max_period = max(max_period, _spec_lookback(right_spec))
    return max(MIN_WARMUP_CANDLES, max_period + WARMUP_SAFETY_BUFFER)


def evaluate_condition(df: pd.DataFrame, rule: RuleCondition) -> pd.Series:
    """Vectorized boolean evaluation of a single RuleCondition across all rows of df."""
    left = compute_indicator_series(df, rule.left)

    if rule.right.type == "value":
        if rule.right.value is None:
            raise ValueError("RightOperand value is required when type='value'")
        right = pd.Series(float(rule.right.value), index=df.index, dtype="float64")
    else:
        if rule.right.indicator is None:
            raise ValueError("RightOperand indicator is required when type='indicator'")
        right_spec = IndicatorSpec(
            indicator=rule.right.indicator,
            output=rule.right.output,
            params=rule.right.params,
        )
        right = float(rule.right.multiplier) * compute_indicator_series(df, right_spec)

    op = rule.operator
    if op == ">":
        res = left > right
    elif op == ">=":
        res = left >= right
    elif op == "<":
        res = left < right
    elif op == "<=":
        res = left <= right
    elif op == "==":
        eq_mask = np.isclose(
            left.to_numpy(dtype="float64"),
            right.to_numpy(dtype="float64"),
            rtol=1e-5,
            atol=1e-6,
            equal_nan=False,
        )
        res = pd.Series(eq_mask, index=df.index, dtype=bool)
    elif op == "crosses_above":
        res = (left > right) & (left.shift(1) <= right.shift(1))
    elif op == "crosses_below":
        res = (left < right) & (left.shift(1) >= right.shift(1))
    else:
        raise ValueError(f"Unsupported operator '{op}'")

    return res.fillna(False).astype(bool)


def evaluate_rules(
    df: pd.DataFrame,
    rules: list[RuleCondition],
    logic: LogicLiteral = "AND",
) -> pd.Series:
    """Combine multiple RuleConditions using AND / OR; empty list returns all-False."""
    if not rules:
        return pd.Series(False, index=df.index, dtype=bool)
    evaluated = [evaluate_condition(df, r) for r in rules]
    combiner = operator.and_ if logic == "AND" else operator.or_
    return reduce(combiner, evaluated)
