import { computeRequiredWarmup, runBacktest } from './backtester';
import { computeIndicatorSeries } from './indicators';
import { generateBacktestPdf } from './pdfExporter';
import { IndicatorName, OhlcvColumns, parseBacktestRequest } from './schemas';

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`Self-check failed: ${msg}`);
}

const N = 320;
const timestampMs = new Float64Array(N);
const open = new Float64Array(N);
const high = new Float64Array(N);
const low = new Float64Array(N);
const close = new Float64Array(N);
const volume = new Float64Array(N);
const isWarmup = new Uint8Array(N);

const t0 = Date.UTC(2024, 0, 1);
for (let i = 0; i < N; i++) {
  timestampMs[i] = t0 + i * 3_600_000;
  const wave = Math.sin(i / 9) * 800 + i * 12;
  const o = 40_000 + wave;
  const c = o + (i % 3 === 0 ? 180 : -95);
  open[i] = o;
  close[i] = c;
  high[i] = Math.max(o, c) + 120;
  low[i] = Math.min(o, c) - 110;
  volume[i] = 100 + (i % 17) * 25;
  isWarmup[i] = i < 200 ? 1 : 0;
}

const cols: OhlcvColumns = { timestampMs, open, high, low, close, volume, isWarmup };

// 1. Verify every single one of the 61 indicators computes cleanly without throwing
const ALL_INDICATORS: Array<{ ind: IndicatorName; out?: string; params?: Record<string, number> }> = [
  { ind: 'OPEN' },
  { ind: 'HIGH' },
  { ind: 'LOW' },
  { ind: 'CLOSE' },
  { ind: 'TYPICAL_PRICE' },
  { ind: 'MEDIAN_PRICE' },
  { ind: 'PREV_CLOSE', params: { length: 1 } },
  { ind: 'CANDLE_BODY_PCT' },
  { ind: 'UPPER_WICK_PCT' },
  { ind: 'LOWER_WICK_PCT' },
  { ind: 'PRICE_CHANGE_PCT', params: { length: 14 } },
  { ind: 'HIGHEST_HIGH', params: { length: 20 } },
  { ind: 'LOWEST_LOW', params: { length: 20 } },
  { ind: 'DIST_FROM_HIGH_PCT', params: { length: 20 } },
  { ind: 'DIST_FROM_LOW_PCT', params: { length: 20 } },
  { ind: 'SMA', params: { length: 20 } },
  { ind: 'EMA', params: { length: 20 } },
  { ind: 'WMA', params: { length: 20 } },
  { ind: 'HMA', params: { length: 20 } },
  { ind: 'DEMA', params: { length: 20 } },
  { ind: 'TEMA', params: { length: 20 } },
  { ind: 'VWMA', params: { length: 20 } },
  { ind: 'VWAP_ROLLING', params: { length: 20 } },
  { ind: 'ADX', out: 'adx', params: { length: 14 } },
  { ind: 'SUPERTREND', out: 'direction', params: { length: 10, mult: 3 } },
  { ind: 'AROON', out: 'osc', params: { length: 14 } },
  { ind: 'ICHIMOKU', out: 'senkou_a', params: { tenkan: 9, kijun: 26, senkou: 52 } },
  { ind: 'LINREG_SLOPE', params: { length: 20 } },
  { ind: 'RSI', params: { length: 14 } },
  { ind: 'STOCH', out: 'd', params: { k: 14, d: 3, smooth_k: 3 } },
  { ind: 'STOCH_RSI', out: 'd', params: { length: 14, k: 3, d: 3 } },
  { ind: 'MACD', out: 'hist', params: { fast: 12, slow: 26, signal: 9 } },
  { ind: 'CCI', params: { length: 20 } },
  { ind: 'WILLR', params: { length: 14 } },
  { ind: 'ROC', params: { length: 12 } },
  { ind: 'MOM', params: { length: 10 } },
  { ind: 'AO' },
  { ind: 'BBANDS', out: 'pct_b', params: { length: 20, std: 2 } },
  { ind: 'PRICE_STD_BAND', params: { length: 20, mult: -2 } },
  { ind: 'KELTNER', out: 'upper', params: { length: 20, mult: 2 } },
  { ind: 'DONCHIAN', out: 'middle', params: { length: 20 } },
  { ind: 'ATR', params: { length: 14 } },
  { ind: 'NATR', params: { length: 14 } },
  { ind: 'HIST_VOL', params: { length: 20 } },
  { ind: 'VOLUME' },
  { ind: 'QUOTE_VOLUME' },
  { ind: 'SMA_VOL', params: { length: 20 } },
  { ind: 'EMA_VOL', params: { length: 20 } },
  { ind: 'RVOL', params: { length: 20 } },
  { ind: 'VOL_CHANGE_PCT', params: { length: 1 } },
  { ind: 'OBV' },
  { ind: 'OBV_EMA', params: { length: 20 } },
  { ind: 'MFI', params: { length: 14 } },
  { ind: 'CMF', params: { length: 20 } },
  { ind: 'ADL' },
  { ind: 'EFI', params: { length: 13 } },
  { ind: 'VWAP_DIST_PCT', params: { length: 20 } },
  { ind: 'ZSCORE', params: { length: 20 } },
  { ind: 'ROLLING_SHARPE', params: { length: 30 } },
  { ind: 'ROLLING_SORTINO', params: { length: 30 } },
  { ind: 'ROLLING_DRAWDOWN_PCT', params: { length: 50 } },
  { ind: 'KAUFMAN_ER', params: { length: 10 } },
  { ind: 'PAT_BULL_ENGULF' },
  { ind: 'PAT_BEAR_ENGULF' },
  { ind: 'PAT_HAMMER' },
  { ind: 'PAT_SHOOTING_STAR' },
  { ind: 'PAT_DOJI' },
  { ind: 'PAT_GREEN_CANDLE' },
  { ind: 'PAT_RED_CANDLE' },
  { ind: 'PAT_HH_HL' },
];

for (const item of ALL_INDICATORS) {
  const s = computeIndicatorSeries(cols, {
    indicator: item.ind,
    output: item.out ?? 'value',
    params: item.params ?? {},
  });
  assert(s.length === N, `${item.ind} length mismatch`);
  assert(Number.isFinite(s[N - 1]), `${item.ind} tail value must be finite`);
}

// 2. Verify Backtester & Next-Bar Open Execution + PDF Generation
const req = parseBacktestRequest({
  symbol: 'BTCUSDT',
  timeframe: '1h',
  start_date: '2024-01-09',
  end_date: '2024-01-15',
  initial_capital: 10000,
  position_size_pct: 100,
  fee_pct: 0.1,
  slippage_pct: 0.05,
  stop_loss_pct: 3,
  take_profit_pct: 8,
  exit_mode: 'rule_false',
  max_hold_bars: 24,
  entry_logic: 'AND',
  entry_rules: [
    {
      left: { indicator: 'EMA', output: 'value', params: { length: 9 } },
      operator: '>',
      right: {
        type: 'indicator',
        multiplier: 1,
        indicator: 'EMA',
        output: 'value',
        params: { length: 21 },
      },
    },
  ],
});

assert(computeRequiredWarmup(req) === 250, 'Warmup floor check');
const bt = runBacktest(cols, req);
assert(bt.candles.length === 120, 'Active bar count must equal non-warmup bars');
assert(bt.equity_curve.length === 120, 'Equity curve length match');
assert(bt.metrics.total_trades >= 1, 'Expected at least 1 simulated trade');

const pdf = generateBacktestPdf({
  request: req,
  metrics: bt.metrics,
  equity_curve: bt.equity_curve,
  trades: bt.trades,
  strategy_name: 'EMA Cross Self-Check',
  ai_narrative: 'Strategi menunjukkan rasio risiko terkendali.',
});

const headerStr = new TextDecoder().decode(pdf.subarray(0, 8));
const tailStr = new TextDecoder().decode(pdf.subarray(pdf.length - 6));
assert(headerStr.startsWith('%PDF-1.4'), 'PDF header check');
assert(tailStr.includes('%%EOF'), 'PDF trailer check');
console.log(`SELF-CHECK PASSED: ${ALL_INDICATORS.length} indicators, ${bt.trades.length} trades, PDF ${pdf.byteLength} bytes`);
