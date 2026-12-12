from __future__ import annotations

import math
import re
from datetime import date
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

IndicatorName = Literal[
    # 1. Price & Candle Action
    "OPEN",
    "HIGH",
    "LOW",
    "CLOSE",
    "TYPICAL_PRICE",
    "MEDIAN_PRICE",
    "PREV_CLOSE",
    "CANDLE_BODY_PCT",
    "UPPER_WICK_PCT",
    "LOWER_WICK_PCT",
    # 2. Price Performance
    "PRICE_CHANGE_PCT",
    "HIGHEST_HIGH",
    "LOWEST_LOW",
    "DIST_FROM_HIGH_PCT",
    "DIST_FROM_LOW_PCT",
    # 3. Moving Averages
    "SMA",
    "EMA",
    "WMA",
    "HMA",
    "DEMA",
    "TEMA",
    "VWMA",
    "VWAP_ROLLING",
    # 4. Trend Strength & Ichimoku
    "ADX",
    "SUPERTREND",
    "AROON",
    "ICHIMOKU",
    "LINREG_SLOPE",
    # 5. Momentum & Oscillators
    "RSI",
    "STOCH",
    "STOCH_RSI",
    "MACD",
    "CCI",
    "WILLR",
    "ROC",
    "MOM",
    "AO",
    # 6. Volatility & Standard Deviation Bands
    "BBANDS",
    "PRICE_STD_BAND",
    "KELTNER",
    "DONCHIAN",
    "ATR",
    "NATR",
    "HIST_VOL",
    # 7. Volume & Liquidity
    "VOLUME",
    "QUOTE_VOLUME",
    "SMA_VOL",
    "EMA_VOL",
    "RVOL",
    "VOL_CHANGE_PCT",
    # 8. Smart Money & Accumulation
    "OBV",
    "OBV_EMA",
    "MFI",
    "CMF",
    "ADL",
    "EFI",
    "VWAP_DIST_PCT",
    # 9. Quant & Risk Ratios
    "ZSCORE",
    "ROLLING_SHARPE",
    "ROLLING_SORTINO",
    "ROLLING_DRAWDOWN_PCT",
    "KAUFMAN_ER",
    # 10. Candlestick Patterns (1 / 0)
    "PAT_BULL_ENGULF",
    "PAT_BEAR_ENGULF",
    "PAT_HAMMER",
    "PAT_SHOOTING_STAR",
    "PAT_DOJI",
    "PAT_GREEN_CANDLE",
    "PAT_RED_CANDLE",
    "PAT_HH_HL",
]

TimeframeLiteral = Literal["15m", "1h", "4h", "1d"]
OperatorLiteral = Literal[
    ">", ">=", "<", "<=", "==", "crosses_above", "crosses_below"
]
LogicLiteral = Literal["AND", "OR"]
ExitModeLiteral = Literal["rule_false", "risk_or_time", "custom_rules"]
ExitReasonLiteral = Literal["rule", "stop_loss", "take_profit", "end_of_period"]

MAX_INDICATOR_PERIOD = 2000

_SINGLE_VALUE_INDICATORS: set[str] = {
    "OPEN",
    "HIGH",
    "LOW",
    "CLOSE",
    "TYPICAL_PRICE",
    "MEDIAN_PRICE",
    "PREV_CLOSE",
    "CANDLE_BODY_PCT",
    "UPPER_WICK_PCT",
    "LOWER_WICK_PCT",
    "PRICE_CHANGE_PCT",
    "HIGHEST_HIGH",
    "LOWEST_LOW",
    "DIST_FROM_HIGH_PCT",
    "DIST_FROM_LOW_PCT",
    "SMA",
    "EMA",
    "WMA",
    "HMA",
    "DEMA",
    "TEMA",
    "VWMA",
    "VWAP_ROLLING",
    "LINREG_SLOPE",
    "RSI",
    "CCI",
    "WILLR",
    "ROC",
    "MOM",
    "AO",
    "PRICE_STD_BAND",
    "ATR",
    "NATR",
    "HIST_VOL",
    "VOLUME",
    "QUOTE_VOLUME",
    "SMA_VOL",
    "EMA_VOL",
    "RVOL",
    "VOL_CHANGE_PCT",
    "OBV",
    "OBV_EMA",
    "MFI",
    "CMF",
    "ADL",
    "EFI",
    "VWAP_DIST_PCT",
    "ZSCORE",
    "ROLLING_SHARPE",
    "ROLLING_SORTINO",
    "ROLLING_DRAWDOWN_PCT",
    "KAUFMAN_ER",
    "PAT_BULL_ENGULF",
    "PAT_BEAR_ENGULF",
    "PAT_HAMMER",
    "PAT_SHOOTING_STAR",
    "PAT_DOJI",
    "PAT_GREEN_CANDLE",
    "PAT_RED_CANDLE",
    "PAT_HH_HL",
}

VALID_INDICATOR_OUTPUTS: dict[str, set[str]] = {
    **{name: {"value"} for name in _SINGLE_VALUE_INDICATORS},
    "ADX": {"adx", "plus_di", "minus_di", "value"},
    "SUPERTREND": {"value", "direction"},
    "AROON": {"up", "down", "osc", "value"},
    "ICHIMOKU": {"tenkan", "kijun", "senkou_a", "senkou_b", "value"},
    "STOCH": {"k", "d", "value"},
    "STOCH_RSI": {"k", "d", "value"},
    "MACD": {"macd", "signal", "hist", "value"},
    "BBANDS": {"upper", "middle", "lower", "width_pct", "pct_b", "value"},
    "KELTNER": {"upper", "middle", "lower", "value"},
    "DONCHIAN": {"upper", "middle", "lower", "value"},
}

_ZERO_PARAM_INDICATORS: set[str] = {
    "OPEN",
    "HIGH",
    "LOW",
    "CLOSE",
    "TYPICAL_PRICE",
    "MEDIAN_PRICE",
    "CANDLE_BODY_PCT",
    "UPPER_WICK_PCT",
    "LOWER_WICK_PCT",
    "AO",
    "VOLUME",
    "QUOTE_VOLUME",
    "OBV",
    "ADL",
    "PAT_BULL_ENGULF",
    "PAT_BEAR_ENGULF",
    "PAT_HAMMER",
    "PAT_SHOOTING_STAR",
    "PAT_DOJI",
    "PAT_GREEN_CANDLE",
    "PAT_RED_CANDLE",
    "PAT_HH_HL",
}

_LENGTH_ONLY_INDICATORS: set[str] = {
    "PREV_CLOSE",
    "PRICE_CHANGE_PCT",
    "HIGHEST_HIGH",
    "LOWEST_LOW",
    "DIST_FROM_HIGH_PCT",
    "DIST_FROM_LOW_PCT",
    "SMA",
    "EMA",
    "WMA",
    "HMA",
    "DEMA",
    "TEMA",
    "VWMA",
    "VWAP_ROLLING",
    "ADX",
    "AROON",
    "LINREG_SLOPE",
    "RSI",
    "CCI",
    "WILLR",
    "ROC",
    "MOM",
    "DONCHIAN",
    "ATR",
    "NATR",
    "HIST_VOL",
    "SMA_VOL",
    "EMA_VOL",
    "RVOL",
    "VOL_CHANGE_PCT",
    "OBV_EMA",
    "MFI",
    "CMF",
    "EFI",
    "VWAP_DIST_PCT",
    "ZSCORE",
    "ROLLING_SHARPE",
    "ROLLING_SORTINO",
    "ROLLING_DRAWDOWN_PCT",
    "KAUFMAN_ER",
}

ALLOWED_INDICATOR_PARAMS: dict[str, set[str]] = {
    **{name: set() for name in _ZERO_PARAM_INDICATORS},
    **{name: {"length"} for name in _LENGTH_ONLY_INDICATORS},
    "SUPERTREND": {"length", "mult"},
    "ICHIMOKU": {"tenkan", "kijun", "senkou"},
    "STOCH": {"k", "d", "smooth_k"},
    "STOCH_RSI": {"length", "k", "d"},
    "MACD": {"fast", "slow", "signal"},
    "BBANDS": {"length", "std"},
    "PRICE_STD_BAND": {"length", "mult"},
    "KELTNER": {"length", "mult"},
}

_INT_PERIOD_KEYS = {
    "length",
    "fast",
    "slow",
    "signal",
    "k",
    "d",
    "smooth_k",
    "tenkan",
    "kijun",
    "senkou",
}
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _validate_indicator_params(
    indicator: str, params: dict[str, float | int]
) -> dict[str, float | int]:
    allowed_keys = ALLOWED_INDICATOR_PARAMS[indicator]
    unknown = set(params.keys()) - allowed_keys
    if unknown:
        raise ValueError(
            f"Unsupported params {sorted(unknown)} for {indicator}; allowed: {sorted(allowed_keys)}"
        )
    for key, val in params.items():
        if isinstance(val, bool) or not math.isfinite(float(val)):
            raise ValueError(f"Parameter '{key}' must be a finite number")
        if key in _INT_PERIOD_KEYS:
            fval = float(val)
            if not fval.is_integer() or int(fval) < 1 or int(fval) > MAX_INDICATOR_PERIOD:
                raise ValueError(
                    f"Parameter '{key}' must be an integer between 1 and {MAX_INDICATOR_PERIOD}"
                )
        elif key == "std":
            if float(val) <= 0.0 or float(val) > 100.0:
                raise ValueError("Parameter 'std' must be in (0, 100]")
        elif key == "mult":
            if indicator == "PRICE_STD_BAND":
                if float(val) < -10.0 or float(val) > 10.0:
                    raise ValueError("Parameter 'mult' for PRICE_STD_BAND must be in [-10, 10]")
            else:
                if float(val) <= 0.0 or float(val) > 100.0:
                    raise ValueError("Parameter 'mult' must be in (0, 100]")
    return params


def _parse_iso_date(value: str, field_name: str) -> date:
    if not _DATE_RE.match(value):
        raise ValueError(f"{field_name} must match YYYY-MM-DD")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"{field_name} is not a valid calendar date") from exc


class IndicatorSpec(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    indicator: IndicatorName
    output: str = "value"
    params: dict[str, float | int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check_output_and_params(self) -> Self:
        allowed = VALID_INDICATOR_OUTPUTS[self.indicator]
        if self.output not in allowed:
            raise ValueError(
                f"Invalid output '{self.output}' for {self.indicator}; allowed: {sorted(allowed)}"
            )
        _validate_indicator_params(self.indicator, self.params)
        return self


class RightOperand(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    type: Literal["value", "indicator"]
    value: float | None = Field(default=None, ge=-1e12, le=1e12)
    multiplier: float = Field(default=1.0, gt=0.0, le=1000.0)
    indicator: IndicatorName | None = None
    output: str = "value"
    params: dict[str, float | int] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check_variant_fields(self) -> Self:
        if self.type == "value":
            if self.value is None:
                raise ValueError("A finite 'value' is required when type='value'")
            if self.multiplier != 1.0:
                raise ValueError("Field 'multiplier' is only supported when type='indicator'")
        else:
            if self.indicator is None:
                raise ValueError("Field 'indicator' is required when type='indicator'")
            allowed = VALID_INDICATOR_OUTPUTS[self.indicator]
            if self.output not in allowed:
                raise ValueError(
                    f"Invalid output '{self.output}' for {self.indicator}; allowed: {sorted(allowed)}"
                )
            _validate_indicator_params(self.indicator, self.params)
        return self


class RuleCondition(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    left: IndicatorSpec
    operator: OperatorLiteral
    right: RightOperand


class BacktestRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    symbol: str = Field(min_length=1, max_length=24)
    timeframe: TimeframeLiteral
    start_date: str
    end_date: str
    initial_capital: float = Field(gt=0.0, le=1e12)
    position_size_pct: float = Field(default=100.0, ge=1.0, le=100.0)
    fee_pct: float = Field(default=0.1, ge=0.0, lt=100.0)
    slippage_pct: float = Field(default=0.05, ge=0.0, lt=100.0)
    stop_loss_pct: float | None = Field(default=None, gt=0.0, lt=100.0)
    take_profit_pct: float | None = Field(default=None, gt=0.0, le=100_000.0)
    exit_mode: ExitModeLiteral = "custom_rules"
    max_hold_bars: int | None = Field(default=None, ge=1, le=5000)
    entry_logic: LogicLiteral = "AND"
    entry_rules: list[RuleCondition] = Field(min_length=1)
    exit_logic: LogicLiteral = "AND"
    exit_rules: list[RuleCondition] = Field(default_factory=list)

    @field_validator("symbol")
    @classmethod
    def normalize_symbol(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned or not cleaned.isalnum():
            raise ValueError("symbol must be alphanumeric (e.g. 'BTCUSDT')")
        return cleaned

    @field_validator("start_date")
    @classmethod
    def validate_start_date(cls, v: str) -> str:
        _parse_iso_date(v, "start_date")
        return v

    @field_validator("end_date")
    @classmethod
    def validate_end_date(cls, v: str) -> str:
        _parse_iso_date(v, "end_date")
        return v

    @model_validator(mode="after")
    def check_date_order(self) -> Self:
        start_dt = date.fromisoformat(self.start_date)
        end_dt = date.fromisoformat(self.end_date)
        if end_dt <= start_dt:
            raise ValueError("end_date must be strictly after start_date")
        return self


class SymbolsResponse(BaseModel):
    symbols: list[str]
    timeframes: list[TimeframeLiteral]


class CandleItem(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    time: int
    open: float
    high: float
    low: float
    close: float
    volume: float


class EquityPoint(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    time: int
    equity: float
    buy_hold_equity: float


class TradeRecord(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    entry_time: int
    exit_time: int
    entry_price: float
    exit_price: float
    quantity: float
    pnl_amount: float
    pnl_pct: float
    duration_bars: int
    exit_reason: ExitReasonLiteral


class BacktestMetrics(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    initial_capital: float
    final_equity: float
    net_profit: float
    total_return_pct: float
    buy_and_hold_return_pct: float
    win_rate_pct: float
    max_drawdown_pct: float
    profit_factor: float | None
    total_trades: int
    winning_trades: int
    losing_trades: int
    avg_win_pct: float
    avg_loss_pct: float


class BacktestResponse(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    metrics: BacktestMetrics
    candles: list[CandleItem]
    equity_curve: list[EquityPoint]
    trades: list[TradeRecord]


AiEvalStatusLiteral = Literal["ok", "unconfigured", "error"]


class AiEvaluateRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    request: BacktestRequest
    metrics: BacktestMetrics
    strategy_name: str | None = Field(default=None, max_length=120)
    webhook_url: str | None = Field(default=None, max_length=2048)


class AiEvaluateResponse(BaseModel):
    status: AiEvalStatusLiteral
    narrative: str | None = None
    detail: str | None = None


class PdfExportRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    request: BacktestRequest
    metrics: BacktestMetrics
    equity_curve: list[EquityPoint]
    trades: list[TradeRecord]
    strategy_name: str | None = Field(default=None, max_length=120)
    ai_narrative: str | None = Field(default=None, max_length=25_000)
