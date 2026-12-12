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

export type TimeframeLiteral = '15m' | '1h' | '4h' | '1d';
export type OperatorLiteral =
  | '>'
  | '>='
  | '<'
  | '<='
  | '=='
  | 'crosses_above'
  | 'crosses_below';
export type LogicLiteral = 'AND' | 'OR';
export type ExitModeLiteral = 'rule_false' | 'risk_or_time' | 'custom_rules';
export type ExitReasonLiteral = 'rule' | 'stop_loss' | 'take_profit' | 'end_of_period';

export interface IndicatorSpec {
  indicator: IndicatorName;
  output: string;
  params: Record<string, number>;
}

export interface RightOperand {
  type: 'value' | 'indicator';
  value: number | null;
  multiplier: number;
  indicator: IndicatorName | null;
  output: string;
  params: Record<string, number>;
}

export interface RuleCondition {
  left: IndicatorSpec;
  operator: OperatorLiteral;
  right: RightOperand;
}

export interface BacktestRequest {
  symbol: string;
  timeframe: TimeframeLiteral;
  start_date: string;
  end_date: string;
  initial_capital: number;
  position_size_pct: number;
  fee_pct: number;
  slippage_pct: number;
  stop_loss_pct: number | null;
  take_profit_pct: number | null;
  exit_mode: ExitModeLiteral;
  max_hold_bars: number | null;
  entry_logic: LogicLiteral;
  entry_rules: RuleCondition[];
  exit_logic: LogicLiteral;
  exit_rules: RuleCondition[];
}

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
  exit_reason: ExitReasonLiteral;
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

export interface AiEvaluateRequest {
  request: BacktestRequest;
  metrics: BacktestMetrics;
  strategy_name: string | null;
  webhook_url: string | null;
}

export interface AiEvaluateResponse {
  status: 'ok' | 'unconfigured' | 'error';
  narrative: string | null;
  detail: string | null;
}

export interface PdfExportRequest {
  request: BacktestRequest;
  metrics: BacktestMetrics;
  equity_curve: EquityPoint[];
  trades: TradeRecord[];
  strategy_name: string | null;
  ai_narrative: string | null;
}

export interface OhlcvColumns {
  timestampMs: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
  isWarmup: Uint8Array;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const MAX_INDICATOR_PERIOD = 2000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIMEFRAMES = new Set<string>(['15m', '1h', '4h', '1d']);
const VALID_OPERATORS = new Set<string>([
  '>',
  '>=',
  '<',
  '<=',
  '==',
  'crosses_above',
  'crosses_below',
]);
const VALID_LOGICS = new Set<string>(['AND', 'OR']);
const VALID_EXIT_MODES = new Set<string>(['rule_false', 'risk_or_time', 'custom_rules']);

const SINGLE_VALUE_INDICATORS = [
  'OPEN',
  'HIGH',
  'LOW',
  'CLOSE',
  'TYPICAL_PRICE',
  'MEDIAN_PRICE',
  'PREV_CLOSE',
  'CANDLE_BODY_PCT',
  'UPPER_WICK_PCT',
  'LOWER_WICK_PCT',
  'PRICE_CHANGE_PCT',
  'HIGHEST_HIGH',
  'LOWEST_LOW',
  'DIST_FROM_HIGH_PCT',
  'DIST_FROM_LOW_PCT',
  'SMA',
  'EMA',
  'WMA',
  'HMA',
  'DEMA',
  'TEMA',
  'VWMA',
  'VWAP_ROLLING',
  'LINREG_SLOPE',
  'RSI',
  'CCI',
  'WILLR',
  'ROC',
  'MOM',
  'AO',
  'PRICE_STD_BAND',
  'ATR',
  'NATR',
  'HIST_VOL',
  'VOLUME',
  'QUOTE_VOLUME',
  'SMA_VOL',
  'EMA_VOL',
  'RVOL',
  'VOL_CHANGE_PCT',
  'OBV',
  'OBV_EMA',
  'MFI',
  'CMF',
  'ADL',
  'EFI',
  'VWAP_DIST_PCT',
  'ZSCORE',
  'ROLLING_SHARPE',
  'ROLLING_SORTINO',
  'ROLLING_DRAWDOWN_PCT',
  'KAUFMAN_ER',
  'PAT_BULL_ENGULF',
  'PAT_BEAR_ENGULF',
  'PAT_HAMMER',
  'PAT_SHOOTING_STAR',
  'PAT_DOJI',
  'PAT_GREEN_CANDLE',
  'PAT_RED_CANDLE',
  'PAT_HH_HL',
] as const;

const VALID_INDICATOR_OUTPUTS: Record<string, Set<string>> = Object.fromEntries(
  SINGLE_VALUE_INDICATORS.map((name) => [name, new Set(['value'])])
);
VALID_INDICATOR_OUTPUTS.ADX = new Set(['adx', 'plus_di', 'minus_di', 'value']);
VALID_INDICATOR_OUTPUTS.SUPERTREND = new Set(['value', 'direction']);
VALID_INDICATOR_OUTPUTS.AROON = new Set(['up', 'down', 'osc', 'value']);
VALID_INDICATOR_OUTPUTS.ICHIMOKU = new Set(['tenkan', 'kijun', 'senkou_a', 'senkou_b', 'value']);
VALID_INDICATOR_OUTPUTS.STOCH = new Set(['k', 'd', 'value']);
VALID_INDICATOR_OUTPUTS.STOCH_RSI = new Set(['k', 'd', 'value']);
VALID_INDICATOR_OUTPUTS.MACD = new Set(['macd', 'signal', 'hist', 'value']);
VALID_INDICATOR_OUTPUTS.BBANDS = new Set(['upper', 'middle', 'lower', 'width_pct', 'pct_b', 'value']);
VALID_INDICATOR_OUTPUTS.KELTNER = new Set(['upper', 'middle', 'lower', 'value']);
VALID_INDICATOR_OUTPUTS.DONCHIAN = new Set(['upper', 'middle', 'lower', 'value']);

const ZERO_PARAM_INDICATORS = [
  'OPEN',
  'HIGH',
  'LOW',
  'CLOSE',
  'TYPICAL_PRICE',
  'MEDIAN_PRICE',
  'CANDLE_BODY_PCT',
  'UPPER_WICK_PCT',
  'LOWER_WICK_PCT',
  'AO',
  'VOLUME',
  'QUOTE_VOLUME',
  'OBV',
  'ADL',
  'PAT_BULL_ENGULF',
  'PAT_BEAR_ENGULF',
  'PAT_HAMMER',
  'PAT_SHOOTING_STAR',
  'PAT_DOJI',
  'PAT_GREEN_CANDLE',
  'PAT_RED_CANDLE',
  'PAT_HH_HL',
];

const LENGTH_ONLY_INDICATORS = [
  'PREV_CLOSE',
  'PRICE_CHANGE_PCT',
  'HIGHEST_HIGH',
  'LOWEST_LOW',
  'DIST_FROM_HIGH_PCT',
  'DIST_FROM_LOW_PCT',
  'SMA',
  'EMA',
  'WMA',
  'HMA',
  'DEMA',
  'TEMA',
  'VWMA',
  'VWAP_ROLLING',
  'ADX',
  'AROON',
  'LINREG_SLOPE',
  'RSI',
  'CCI',
  'WILLR',
  'ROC',
  'MOM',
  'DONCHIAN',
  'ATR',
  'NATR',
  'HIST_VOL',
  'SMA_VOL',
  'EMA_VOL',
  'RVOL',
  'VOL_CHANGE_PCT',
  'OBV_EMA',
  'MFI',
  'CMF',
  'EFI',
  'VWAP_DIST_PCT',
  'ZSCORE',
  'ROLLING_SHARPE',
  'ROLLING_SORTINO',
  'ROLLING_DRAWDOWN_PCT',
  'KAUFMAN_ER',
];

const ALLOWED_INDICATOR_PARAMS: Record<string, Set<string>> = {};
for (const name of ZERO_PARAM_INDICATORS) ALLOWED_INDICATOR_PARAMS[name] = new Set();
for (const name of LENGTH_ONLY_INDICATORS) ALLOWED_INDICATOR_PARAMS[name] = new Set(['length']);
ALLOWED_INDICATOR_PARAMS.SUPERTREND = new Set(['length', 'mult']);
ALLOWED_INDICATOR_PARAMS.ICHIMOKU = new Set(['tenkan', 'kijun', 'senkou']);
ALLOWED_INDICATOR_PARAMS.STOCH = new Set(['k', 'd', 'smooth_k']);
ALLOWED_INDICATOR_PARAMS.STOCH_RSI = new Set(['length', 'k', 'd']);
ALLOWED_INDICATOR_PARAMS.MACD = new Set(['fast', 'slow', 'signal']);
ALLOWED_INDICATOR_PARAMS.BBANDS = new Set(['length', 'std']);
ALLOWED_INDICATOR_PARAMS.PRICE_STD_BAND = new Set(['length', 'mult']);
ALLOWED_INDICATOR_PARAMS.KELTNER = new Set(['length', 'mult']);

const INT_PERIOD_KEYS = new Set([
  'length',
  'fast',
  'slow',
  'signal',
  'k',
  'd',
  'smooth_k',
  'tenkan',
  'kijun',
  'senkou',
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asFiniteNumber(v: unknown, field: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new ValidationError(`${field} must be a finite number`);
  }
  return v;
}

function validateParams(indicator: string, rawParams: unknown): Record<string, number> {
  if (rawParams === undefined || rawParams === null) return {};
  if (!isPlainObject(rawParams)) {
    throw new ValidationError(`params for ${indicator} must be an object`);
  }
  const allowed = ALLOWED_INDICATOR_PARAMS[indicator];
  if (!allowed) {
    throw new ValidationError(`Unsupported indicator '${indicator}'`);
  }
  const clean: Record<string, number> = {};
  for (const [key, rawVal] of Object.entries(rawParams)) {
    if (!allowed.has(key)) {
      throw new ValidationError(`Unsupported param '${key}' for ${indicator}`);
    }
    const val = asFiniteNumber(rawVal, `params.${key}`);
    if (INT_PERIOD_KEYS.has(key)) {
      if (!Number.isInteger(val) || val < 1 || val > MAX_INDICATOR_PERIOD) {
        throw new ValidationError(
          `Parameter '${key}' must be an integer between 1 and ${MAX_INDICATOR_PERIOD}`
        );
      }
    } else if (key === 'std') {
      if (val <= 0 || val > 100) {
        throw new ValidationError("Parameter 'std' must be in (0, 100]");
      }
    } else if (key === 'mult') {
      if (indicator === 'PRICE_STD_BAND') {
        if (val < -10 || val > 10) {
          throw new ValidationError("Parameter 'mult' for PRICE_STD_BAND must be in [-10, 10]");
        }
      } else if (val <= 0 || val > 100) {
        throw new ValidationError("Parameter 'mult' must be in (0, 100]");
      }
    }
    clean[key] = val;
  }
  return clean;
}

function parseIndicatorSpec(raw: unknown, label: string): IndicatorSpec {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${label} must be an object`);
  }
  const ind = typeof raw.indicator === 'string' ? raw.indicator : '';
  const allowedOutputs = VALID_INDICATOR_OUTPUTS[ind];
  if (!allowedOutputs) {
    throw new ValidationError(`Unsupported indicator '${ind}'`);
  }
  const output = typeof raw.output === 'string' ? raw.output : 'value';
  if (!allowedOutputs.has(output)) {
    throw new ValidationError(`Invalid output '${output}' for ${ind}`);
  }
  const params = validateParams(ind, raw.params);
  return { indicator: ind as IndicatorName, output, params };
}

function parseRuleCondition(raw: unknown, idx: number): RuleCondition {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`Rule[${idx}] must be an object`);
  }
  const left = parseIndicatorSpec(raw.left, `Rule[${idx}].left`);
  const op = typeof raw.operator === 'string' ? raw.operator : '';
  if (!VALID_OPERATORS.has(op)) {
    throw new ValidationError(`Unsupported operator '${op}'`);
  }
  if (!isPlainObject(raw.right)) {
    throw new ValidationError(`Rule[${idx}].right must be an object`);
  }
  const rType = raw.right.type;
  if (rType === 'value') {
    const val = asFiniteNumber(raw.right.value, `Rule[${idx}].right.value`);
    if (val < -1e12 || val > 1e12) {
      throw new ValidationError(`Rule[${idx}].right.value out of range`);
    }
    const mult = raw.right.multiplier === undefined ? 1.0 : asFiniteNumber(raw.right.multiplier, 'multiplier');
    if (mult !== 1.0) {
      throw new ValidationError("Field 'multiplier' is only supported when type='indicator'");
    }
    return {
      left,
      operator: op as OperatorLiteral,
      right: {
        type: 'value',
        value: val,
        multiplier: 1.0,
        indicator: null,
        output: 'value',
        params: {},
      },
    };
  }
  if (rType === 'indicator') {
    const mult =
      raw.right.multiplier === undefined
        ? 1.0
        : asFiniteNumber(raw.right.multiplier, `Rule[${idx}].right.multiplier`);
    if (mult <= 0 || mult > 1000) {
      throw new ValidationError('multiplier must be in (0, 1000]');
    }
    const spec = parseIndicatorSpec(raw.right, `Rule[${idx}].right`);
    return {
      left,
      operator: op as OperatorLiteral,
      right: {
        type: 'indicator',
        value: null,
        multiplier: mult,
        indicator: spec.indicator,
        output: spec.output,
        params: spec.params,
      },
    };
  }
  throw new ValidationError(`Rule[${idx}].right.type must be 'value' or 'indicator'`);
}

function parseIsoDateMs(value: unknown, field: string): { str: string; ms: number } {
  if (typeof value !== 'string' || !DATE_RE.test(value.trim())) {
    throw new ValidationError(`${field} must match YYYY-MM-DD`);
  }
  const str = value.trim();
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new ValidationError(`${field} is not a valid calendar date`);
  }
  return { str, ms: dt.getTime() };
}

export function parseBacktestRequest(raw: unknown): BacktestRequest {
  if (!isPlainObject(raw)) {
    throw new ValidationError('Request body must be a JSON object');
  }
  const rawSym = typeof raw.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
  if (!rawSym || rawSym.length > 24 || !/^[A-Z0-9]+$/.test(rawSym)) {
    throw new ValidationError("symbol must be alphanumeric (e.g. 'BTCUSDT')");
  }
  const tf = typeof raw.timeframe === 'string' ? raw.timeframe : '';
  if (!VALID_TIMEFRAMES.has(tf)) {
    throw new ValidationError("timeframe must be one of '15m', '1h', '4h', '1d'");
  }
  const start = parseIsoDateMs(raw.start_date, 'start_date');
  const end = parseIsoDateMs(raw.end_date, 'end_date');
  if (end.ms <= start.ms) {
    throw new ValidationError('end_date must be strictly after start_date');
  }

  const initial_capital = asFiniteNumber(raw.initial_capital, 'initial_capital');
  if (initial_capital <= 0 || initial_capital > 1e12) {
    throw new ValidationError('initial_capital must be in (0, 1e12]');
  }
  const position_size_pct =
    raw.position_size_pct === undefined
      ? 100
      : asFiniteNumber(raw.position_size_pct, 'position_size_pct');
  if (position_size_pct < 1 || position_size_pct > 100) {
    throw new ValidationError('position_size_pct must be in [1, 100]');
  }
  const fee_pct = raw.fee_pct === undefined ? 0.1 : asFiniteNumber(raw.fee_pct, 'fee_pct');
  if (fee_pct < 0 || fee_pct >= 100) {
    throw new ValidationError('fee_pct must be in [0, 100)');
  }
  const slippage_pct =
    raw.slippage_pct === undefined ? 0.05 : asFiniteNumber(raw.slippage_pct, 'slippage_pct');
  if (slippage_pct < 0 || slippage_pct >= 100) {
    throw new ValidationError('slippage_pct must be in [0, 100)');
  }

  let stop_loss_pct: number | null = null;
  if (raw.stop_loss_pct !== undefined && raw.stop_loss_pct !== null) {
    stop_loss_pct = asFiniteNumber(raw.stop_loss_pct, 'stop_loss_pct');
    if (stop_loss_pct <= 0 || stop_loss_pct >= 100) {
      throw new ValidationError('stop_loss_pct must be in (0, 100)');
    }
  }

  let take_profit_pct: number | null = null;
  if (raw.take_profit_pct !== undefined && raw.take_profit_pct !== null) {
    take_profit_pct = asFiniteNumber(raw.take_profit_pct, 'take_profit_pct');
    if (take_profit_pct <= 0 || take_profit_pct > 100_000) {
      throw new ValidationError('take_profit_pct must be in (0, 100000]');
    }
  }

  const exit_mode =
    raw.exit_mode === undefined ? 'custom_rules' : String(raw.exit_mode);
  if (!VALID_EXIT_MODES.has(exit_mode)) {
    throw new ValidationError('Invalid exit_mode');
  }

  let max_hold_bars: number | null = null;
  if (raw.max_hold_bars !== undefined && raw.max_hold_bars !== null) {
    max_hold_bars = asFiniteNumber(raw.max_hold_bars, 'max_hold_bars');
    if (!Number.isInteger(max_hold_bars) || max_hold_bars < 1 || max_hold_bars > 5000) {
      throw new ValidationError('max_hold_bars must be an integer between 1 and 5000');
    }
  }

  const entry_logic = raw.entry_logic === undefined ? 'AND' : String(raw.entry_logic);
  if (!VALID_LOGICS.has(entry_logic)) {
    throw new ValidationError("entry_logic must be 'AND' or 'OR'");
  }
  if (!Array.isArray(raw.entry_rules) || raw.entry_rules.length < 1) {
    throw new ValidationError('entry_rules must contain at least 1 rule');
  }
  const entry_rules = raw.entry_rules.map((r, i) => parseRuleCondition(r, i));

  const exit_logic = raw.exit_logic === undefined ? 'AND' : String(raw.exit_logic);
  if (!VALID_LOGICS.has(exit_logic)) {
    throw new ValidationError("exit_logic must be 'AND' or 'OR'");
  }
  const exit_rules = Array.isArray(raw.exit_rules)
    ? raw.exit_rules.map((r, i) => parseRuleCondition(r, i))
    : [];

  return {
    symbol: rawSym,
    timeframe: tf as TimeframeLiteral,
    start_date: start.str,
    end_date: end.str,
    initial_capital,
    position_size_pct,
    fee_pct,
    slippage_pct,
    stop_loss_pct,
    take_profit_pct,
    exit_mode: exit_mode as ExitModeLiteral,
    max_hold_bars,
    entry_logic: entry_logic as LogicLiteral,
    entry_rules,
    exit_logic: exit_logic as LogicLiteral,
    exit_rules,
  };
}

export function parseAiEvaluateRequest(raw: unknown): AiEvaluateRequest {
  if (!isPlainObject(raw)) {
    throw new ValidationError('Request body must be an object');
  }
  const request = parseBacktestRequest(raw.request);
  if (!isPlainObject(raw.metrics)) {
    throw new ValidationError('metrics must be an object');
  }
  const m = raw.metrics;
  const metrics: BacktestMetrics = {
    initial_capital: asFiniteNumber(m.initial_capital, 'metrics.initial_capital'),
    final_equity: asFiniteNumber(m.final_equity, 'metrics.final_equity'),
    net_profit: asFiniteNumber(m.net_profit, 'metrics.net_profit'),
    total_return_pct: asFiniteNumber(m.total_return_pct, 'metrics.total_return_pct'),
    buy_and_hold_return_pct: asFiniteNumber(m.buy_and_hold_return_pct, 'metrics.buy_and_hold_return_pct'),
    win_rate_pct: asFiniteNumber(m.win_rate_pct, 'metrics.win_rate_pct'),
    max_drawdown_pct: asFiniteNumber(m.max_drawdown_pct, 'metrics.max_drawdown_pct'),
    profit_factor:
      m.profit_factor === null || m.profit_factor === undefined
        ? null
        : asFiniteNumber(m.profit_factor, 'metrics.profit_factor'),
    total_trades: asFiniteNumber(m.total_trades, 'metrics.total_trades'),
    winning_trades: asFiniteNumber(m.winning_trades, 'metrics.winning_trades'),
    losing_trades: asFiniteNumber(m.losing_trades, 'metrics.losing_trades'),
    avg_win_pct: asFiniteNumber(m.avg_win_pct, 'metrics.avg_win_pct'),
    avg_loss_pct: asFiniteNumber(m.avg_loss_pct, 'metrics.avg_loss_pct'),
  };
  const strategy_name =
    typeof raw.strategy_name === 'string' ? raw.strategy_name.slice(0, 120) : null;
  const webhook_url =
    typeof raw.webhook_url === 'string' ? raw.webhook_url.slice(0, 2048) : null;
  return { request, metrics, strategy_name, webhook_url };
}

export function parsePdfExportRequest(raw: unknown): PdfExportRequest {
  if (!isPlainObject(raw)) {
    throw new ValidationError('Request body must be an object');
  }
  const base = parseAiEvaluateRequest(raw);
  const equity_curve: EquityPoint[] = Array.isArray(raw.equity_curve)
    ? raw.equity_curve.map((pt, idx) => {
        if (!isPlainObject(pt)) throw new ValidationError(`equity_curve[${idx}] invalid`);
        return {
          time: asFiniteNumber(pt.time, `equity_curve[${idx}].time`),
          equity: asFiniteNumber(pt.equity, `equity_curve[${idx}].equity`),
          buy_hold_equity: asFiniteNumber(
            pt.buy_hold_equity,
            `equity_curve[${idx}].buy_hold_equity`
          ),
        };
      })
    : [];

  const trades: TradeRecord[] = Array.isArray(raw.trades)
    ? raw.trades.map((tr, idx) => {
        if (!isPlainObject(tr)) throw new ValidationError(`trades[${idx}] invalid`);
        return {
          entry_time: asFiniteNumber(tr.entry_time, `trades[${idx}].entry_time`),
          exit_time: asFiniteNumber(tr.exit_time, `trades[${idx}].exit_time`),
          entry_price: asFiniteNumber(tr.entry_price, `trades[${idx}].entry_price`),
          exit_price: asFiniteNumber(tr.exit_price, `trades[${idx}].exit_price`),
          quantity: asFiniteNumber(tr.quantity, `trades[${idx}].quantity`),
          pnl_amount: asFiniteNumber(tr.pnl_amount, `trades[${idx}].pnl_amount`),
          pnl_pct: asFiniteNumber(tr.pnl_pct, `trades[${idx}].pnl_pct`),
          duration_bars: asFiniteNumber(tr.duration_bars, `trades[${idx}].duration_bars`),
          exit_reason: String(tr.exit_reason) as ExitReasonLiteral,
        };
      })
    : [];

  const ai_narrative =
    typeof raw.ai_narrative === 'string' ? raw.ai_narrative.slice(0, 25_000) : null;

  return {
    request: base.request,
    metrics: base.metrics,
    equity_curve,
    trades,
    strategy_name: base.strategy_name,
    ai_narrative,
  };
}
