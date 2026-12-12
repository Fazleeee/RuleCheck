export type IndicatorName =
  // 1. Price & Candle Action
  | 'OPEN'
  | 'HIGH'
  | 'LOW'
  | 'CLOSE'
  | 'TYPICAL_PRICE'
  | 'MEDIAN_PRICE'
  | 'PREV_CLOSE'
  | 'CANDLE_BODY_PCT'
  | 'UPPER_WICK_PCT'
  | 'LOWER_WICK_PCT'
  // 2. Price Performance
  | 'PRICE_CHANGE_PCT'
  | 'HIGHEST_HIGH'
  | 'LOWEST_LOW'
  | 'DIST_FROM_HIGH_PCT'
  | 'DIST_FROM_LOW_PCT'
  // 3. Moving Averages
  | 'SMA'
  | 'EMA'
  | 'WMA'
  | 'HMA'
  | 'DEMA'
  | 'TEMA'
  | 'VWMA'
  | 'VWAP_ROLLING'
  // 4. Trend Strength & Ichimoku
  | 'ADX'
  | 'SUPERTREND'
  | 'AROON'
  | 'ICHIMOKU'
  | 'LINREG_SLOPE'
  // 5. Momentum & Oscillators
  | 'RSI'
  | 'STOCH'
  | 'STOCH_RSI'
  | 'MACD'
  | 'CCI'
  | 'WILLR'
  | 'ROC'
  | 'MOM'
  | 'AO'
  // 6. Volatility & Standard Deviation Bands
  | 'BBANDS'
  | 'PRICE_STD_BAND'
  | 'KELTNER'
  | 'DONCHIAN'
  | 'ATR'
  | 'NATR'
  | 'HIST_VOL'
  // 7. Volume & Liquidity
  | 'VOLUME'
  | 'QUOTE_VOLUME'
  | 'SMA_VOL'
  | 'EMA_VOL'
  | 'RVOL'
  | 'VOL_CHANGE_PCT'
  // 8. Smart Money & Accumulation
  | 'OBV'
  | 'OBV_EMA'
  | 'MFI'
  | 'CMF'
  | 'ADL'
  | 'EFI'
  | 'VWAP_DIST_PCT'
  // 9. Quant & Risk Ratios
  | 'ZSCORE'
  | 'ROLLING_SHARPE'
  | 'ROLLING_SORTINO'
  | 'ROLLING_DRAWDOWN_PCT'
  | 'KAUFMAN_ER'
  // 10. Candlestick Patterns (1 / 0)
  | 'PAT_BULL_ENGULF'
  | 'PAT_BEAR_ENGULF'
  | 'PAT_HAMMER'
  | 'PAT_SHOOTING_STAR'
  | 'PAT_DOJI'
  | 'PAT_GREEN_CANDLE'
  | 'PAT_RED_CANDLE'
  | 'PAT_HH_HL';

export type Timeframe = '15m' | '1h' | '4h' | '1d';

export type Operator =
  | '>'
  | '<'
  | '<='
  | '=='
  | '>='
  | 'crosses_above'
  | 'crosses_below';

export type LogicMode = 'AND' | 'OR';

export type ExitMode = 'rule_false' | 'risk_or_time';

export type RightOperandMode = 'value' | 'indicator';

export interface IndicatorSpec {
  indicator: IndicatorName;
  output: string;
  params: Record<string, number>;
}

/** Strict wire format matching backend/app/schemas.py RightOperand */
export type RightOperandPayload =
  | {
      type: 'value';
      value: number;
    }
  | {
      type: 'indicator';
      multiplier: number;
      indicator: IndicatorName;
      output: string;
      params: Record<string, number>;
    };

export interface RuleConditionPayload {
  left: IndicatorSpec;
  operator: Operator;
  right: RightOperandPayload;
}

export interface BacktestRequestPayload {
  symbol: string;
  timeframe: Timeframe;
  start_date: string;
  end_date: string;
  initial_capital: number;
  position_size_pct: number;
  fee_pct: number;
  slippage_pct: number;
  stop_loss_pct: number | null;
  take_profit_pct: number | null;
  exit_mode: ExitMode | 'custom_rules';
  max_hold_bars: number | null;
  entry_logic: LogicMode;
  entry_rules: RuleConditionPayload[];
  exit_logic: LogicMode;
  exit_rules: RuleConditionPayload[];
}

export interface RuleRowDraft {
  id: string;
  left: IndicatorSpec | null;
  operator: Operator;
  rightMode: RightOperandMode;
  rightValue: string;
  rightMultiplier: string;
  rightIndicator: IndicatorSpec | null;
}

export interface MarketRiskDraft {
  symbol: string;
  timeframe: Timeframe;
  startDate: string;
  endDate: string;
  initialCapital: string;
  positionSizePct: string;
  feePct: string;
  slippagePct: string;
  stopLossEnabled: boolean;
  stopLossPct: string;
  takeProfitEnabled: boolean;
  takeProfitPct: string;
  exitMode: ExitMode;
  maxHoldBars: string;
}

/** Auto-saved workspace strategy item (Guest localStorage & Supabase Cloud) */
export interface WorkspaceStrategyItem {
  id: string;
  name: string;
  description: string;
  rulesLogic: LogicMode;
  rules: RuleRowDraft[];
  market: MarketRiskDraft;
  updatedAt: string;
}

export interface SymbolsResponse {
  symbols: string[];
  timeframes: Timeframe[];
}

export type ExitReason = 'rule' | 'stop_loss' | 'take_profit' | 'end_of_period';

export interface CandleItem {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface EquityPoint {
  time: number;
  equity: number;
  buy_hold_equity: number;
}

export interface TradeRecord {
  entry_time: number;
  exit_time: number;
  entry_price: number;
  exit_price: number;
  quantity: number;
  pnl_amount: number;
  pnl_pct: number;
  duration_bars: number;
  exit_reason: ExitReason;
}

export interface BacktestMetrics {
  initial_capital: number;
  final_equity: number;
  net_profit: number;
  total_return_pct: number;
  buy_and_hold_return_pct: number;
  win_rate_pct: number;
  max_drawdown_pct: number;
  profit_factor: number | null;
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  avg_win_pct: number;
  avg_loss_pct: number;
}

export interface BacktestResponse {
  metrics: BacktestMetrics;
  candles: CandleItem[];
  equity_curve: EquityPoint[];
  trades: TradeRecord[];
}

export interface AiEvaluateRequestPayload {
  request: BacktestRequestPayload;
  metrics: BacktestMetrics;
  strategy_name?: string | null;
  webhook_url?: string | null;
}

export interface AiEvaluateResponse {
  status: 'ok' | 'unconfigured' | 'error';
  narrative: string | null;
  detail: string | null;
}

export interface PdfExportRequestPayload {
  request: BacktestRequestPayload;
  metrics: BacktestMetrics;
  equity_curve: EquityPoint[];
  trades: TradeRecord[];
  strategy_name?: string | null;
  ai_narrative?: string | null;
}
