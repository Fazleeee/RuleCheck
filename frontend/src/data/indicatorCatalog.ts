import { IndicatorName, IndicatorSpec, Operator } from '../types/backtest';

export type IndicatorCategory =
  | 'Price & Candle Action'
  | 'Price Performance'
  | 'Moving Averages'
  | 'Trend Strength & Ichimoku'
  | 'Momentum & Oscillators'
  | 'Volatility & StdDev Bands'
  | 'Volume & Liquidity'
  | 'Smart Money & Accumulation'
  | 'Quant & Risk Ratios'
  | 'Candlestick Patterns (1 / 0)';

export interface ParamFieldMeta {
  key: string;
  label: string;
  isFloat?: boolean;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface OutputOptionMeta {
  value: string;
  label: string;
  shortLabel: string;
}

export interface QuickVariant {
  label: string;
  subtitle: string;
  spec: IndicatorSpec;
}

export interface IndicatorMeta {
  id: IndicatorName;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  description: string;
  /** True when clicking this metric in Column 2 immediately selects it and closes modal */
  isDirect?: boolean;
  outputs: OutputOptionMeta[];
  params: ParamFieldMeta[];
  quickVariants: QuickVariant[];
}

export const INDICATOR_CATEGORIES: IndicatorCategory[] = [
  'Price & Candle Action',
  'Price Performance',
  'Moving Averages',
  'Trend Strength & Ichimoku',
  'Momentum & Oscillators',
  'Volatility & StdDev Bands',
  'Volume & Liquidity',
  'Smart Money & Accumulation',
  'Quant & Risk Ratios',
  'Candlestick Patterns (1 / 0)',
];

export interface OperatorOption {
  value: Operator;
  symbol: string;
  label: string;
  group: 'math' | 'cross';
}

export const OPERATOR_OPTIONS: OperatorOption[] = [
  { value: '>', symbol: '>', label: 'Greater Than (>)', group: 'math' },
  { value: '<', symbol: '<', label: 'Less Than (<)', group: 'math' },
  { value: '<=', symbol: '≤', label: 'Less or Equal (≤)', group: 'math' },
  { value: '==', symbol: '=', label: 'Equal (=)', group: 'math' },
  { value: '>=', symbol: '≥', label: 'Greater or Equal (≥)', group: 'math' },
  {
    value: 'crosses_above',
    symbol: 'Crosses Above',
    label: 'Crosses Above',
    group: 'cross',
  },
  {
    value: 'crosses_below',
    symbol: 'Crosses Below',
    label: 'Crosses Below',
    group: 'cross',
  },
];

export function formatOperatorSymbol(op: Operator): string {
  return OPERATOR_OPTIONS.find((item) => item.value === op)?.symbol ?? op;
}

function directMetric(
  id: IndicatorName,
  name: string,
  shortName: string,
  category: IndicatorCategory,
  description: string
): IndicatorMeta {
  return {
    id,
    name,
    shortName,
    category,
    description,
    isDirect: true,
    outputs: [{ value: 'value', label: name, shortLabel: shortName }],
    params: [],
    quickVariants: [
      {
        label: name,
        subtitle: description,
        spec: { indicator: id, output: 'value', params: {} },
      },
    ],
  };
}

function lengthMetric(
  id: IndicatorName,
  name: string,
  shortName: string,
  category: IndicatorCategory,
  description: string,
  lengths: number[],
  defaultLength: number,
  subtitleBuilder: (n: number) => string
): IndicatorMeta {
  return {
    id,
    name,
    shortName,
    category,
    description,
    outputs: [{ value: 'value', label: name, shortLabel: shortName }],
    params: [
      {
        key: 'length',
        label: 'Length (Bars)',
        min: 1,
        max: 2000,
        step: 1,
        defaultValue: defaultLength,
      },
    ],
    quickVariants: lengths.map((n) => ({
      label: `${shortName} (${n})`,
      subtitle: subtitleBuilder(n),
      spec: { indicator: id, output: 'value', params: { length: n } },
    })),
  };
}

function buildPriceStdBandVariants(): QuickVariant[] {
  const lengths = [20, 50, 100, 200];
  const mults: { mult: number; prefix: string; desc: string }[] = [
    { mult: 2, prefix: '+2 SD', desc: 'Batas atas +2 standar deviasi' },
    { mult: 1, prefix: '+1 SD', desc: 'Batas +1 standar deviasi' },
    { mult: 0, prefix: 'Mean', desc: 'Nilai rata-rata tengah (SMA)' },
    { mult: -1, prefix: '-1 SD', desc: 'Batas -1 standar deviasi' },
    { mult: -2, prefix: '-2 SD', desc: 'Batas bawah -2 standar deviasi' },
  ];
  const out: QuickVariant[] = [];
  for (const len of lengths) {
    for (const m of mults) {
      out.push({
        label:
          m.mult === 0
            ? `Mean Price Band (${len})`
            : `${m.prefix} Price Band (${len})`,
        subtitle: `${m.desc} · periode ${len} bar`,
        spec: {
          indicator: 'PRICE_STD_BAND',
          output: 'value',
          params: { length: len, mult: m.mult },
        },
      });
    }
  }
  return out;
}

export const INDICATOR_CATALOG: IndicatorMeta[] = [
  // =========================================================================
  // 1. Price & Candle Action (10 metrics)
  // =========================================================================
  directMetric(
    'CLOSE',
    'Close Price',
    'Close',
    'Price & Candle Action',
    'Harga penutupan candle saat ini'
  ),
  directMetric(
    'OPEN',
    'Open Price',
    'Open',
    'Price & Candle Action',
    'Harga pembukaan candle saat ini'
  ),
  directMetric(
    'HIGH',
    'High Price',
    'High',
    'Price & Candle Action',
    'Harga tertinggi candle saat ini'
  ),
  directMetric(
    'LOW',
    'Low Price',
    'Low',
    'Price & Candle Action',
    'Harga terendah candle saat ini'
  ),
  directMetric(
    'TYPICAL_PRICE',
    'Typical Price (HLC/3)',
    'Typical Price',
    'Price & Candle Action',
    'Rata-rata (High + Low + Close) / 3'
  ),
  directMetric(
    'MEDIAN_PRICE',
    'Median Price (HL/2)',
    'Median Price',
    'Price & Candle Action',
    'Titik tengah rentang candle (High + Low) / 2'
  ),
  lengthMetric(
    'PREV_CLOSE',
    'Previous Close (N Bars Ago)',
    'Prev Close',
    'Price & Candle Action',
    'Harga Close N candle sebelumnya',
    [1, 3, 5, 10, 20],
    1,
    (n) => `Harga penutupan ${n} bar lalu`
  ),
  directMetric(
    'CANDLE_BODY_PCT',
    'Candle Body Size (%)',
    'Body %',
    'Price & Candle Action',
    'Ukuran badan candle |Close - Open| / Open dalam %'
  ),
  directMetric(
    'UPPER_WICK_PCT',
    'Upper Wick (%)',
    'Upper Wick %',
    'Price & Candle Action',
    'Panjang ekor atas candle terhadap harga Open (%)'
  ),
  directMetric(
    'LOWER_WICK_PCT',
    'Lower Wick (%)',
    'Lower Wick %',
    'Price & Candle Action',
    'Panjang ekor bawah candle terhadap harga Open (%)'
  ),

  // =========================================================================
  // 2. Price Performance (5 metrics)
  // =========================================================================
  lengthMetric(
    'PRICE_CHANGE_PCT',
    'Price Return / Change (%)',
    'Price Chg %',
    'Price Performance',
    'Persentase perubahan harga selama N bar terakhir',
    [1, 3, 5, 7, 14, 30, 60, 90, 200],
    14,
    (n) => `Perubahan harga (%) dalam ${n} bar`
  ),
  lengthMetric(
    'HIGHEST_HIGH',
    'Highest High (N-Bar Peak)',
    'Highest High',
    'Price Performance',
    'Harga tertinggi dalam N bar terakhir',
    [10, 20, 50, 100, 200],
    20,
    (n) => `Level tertinggi ${n} bar`
  ),
  lengthMetric(
    'LOWEST_LOW',
    'Lowest Low (N-Bar Trough)',
    'Lowest Low',
    'Price Performance',
    'Harga terendah dalam N bar terakhir',
    [10, 20, 50, 100, 200],
    20,
    (n) => `Level terendah ${n} bar`
  ),
  lengthMetric(
    'DIST_FROM_HIGH_PCT',
    'Distance from N-Bar High (%)',
    'Dist High %',
    'Price Performance',
    'Jarak persentase harga Close dari titik tertinggi N bar (<= 0%)',
    [20, 50, 100, 200],
    20,
    (n) => `Selisih (%) dari puncak ${n} bar`
  ),
  lengthMetric(
    'DIST_FROM_LOW_PCT',
    'Distance from N-Bar Low (%)',
    'Dist Low %',
    'Price Performance',
    'Kenaikan persentase harga Close dari titik terendah N bar (>= 0%)',
    [20, 50, 100, 200],
    20,
    (n) => `Kenaikan (%) dari lembah ${n} bar`
  ),

  // =========================================================================
  // 3. Moving Averages (8 metrics)
  // =========================================================================
  lengthMetric(
    'SMA',
    'SMA (Simple Moving Average)',
    'SMA',
    'Moving Averages',
    'Rata-rata bergerak sederhana harga Close',
    [5, 9, 10, 20, 30, 50, 100, 200],
    20,
    (n) => `Simple Moving Average ${n} bar`
  ),
  lengthMetric(
    'EMA',
    'EMA (Exponential Moving Average)',
    'EMA',
    'Moving Averages',
    'Rata-rata bergerak eksponensial responsif harga terbaru',
    [5, 9, 12, 20, 21, 26, 50, 100, 200],
    20,
    (n) => `Exponential Moving Average ${n} bar`
  ),
  lengthMetric(
    'WMA',
    'WMA (Weighted Moving Average)',
    'WMA',
    'Moving Averages',
    'Rata-rata bergerak berbobot linier',
    [9, 14, 20, 50, 100],
    20,
    (n) => `Weighted Moving Average ${n} bar`
  ),
  lengthMetric(
    'HMA',
    'HMA (Hull Moving Average)',
    'HMA',
    'Moving Averages',
    'Moving average ultra-responsif minim lag karya Alan Hull',
    [9, 14, 20, 50, 100],
    20,
    (n) => `Hull Moving Average ${n} bar`
  ),
  lengthMetric(
    'DEMA',
    'DEMA (Double Exponential MA)',
    'DEMA',
    'Moving Averages',
    'Double EMA untuk mereduksi keterlambatan sinyal tren',
    [9, 20, 50, 100, 200],
    20,
    (n) => `Double EMA ${n} bar`
  ),
  lengthMetric(
    'TEMA',
    'TEMA (Triple Exponential MA)',
    'TEMA',
    'Moving Averages',
    'Triple EMA sensitif untuk pelacakan momentum cepat',
    [9, 20, 50, 100],
    20,
    (n) => `Triple EMA ${n} bar`
  ),
  lengthMetric(
    'VWMA',
    'VWMA (Volume-Weighted MA)',
    'VWMA',
    'Moving Averages',
    'Rata-rata bergerak harga Close yang dibobot oleh Volume',
    [10, 20, 50, 100],
    20,
    (n) => `Volume-Weighted MA ${n} bar`
  ),
  lengthMetric(
    'VWAP_ROLLING',
    'Rolling VWAP',
    'VWAP',
    'Moving Averages',
    'Volume-Weighted Average Price bergulir berbasis Typical Price',
    [14, 24, 50, 100],
    24,
    (n) => `Rolling VWAP ${n} bar`
  ),

  // =========================================================================
  // 4. Trend Strength & Ichimoku (5 metrics)
  // =========================================================================
  {
    id: 'ADX',
    name: 'ADX & Directional Movement (+DI / -DI)',
    shortName: 'ADX',
    category: 'Trend Strength & Ichimoku',
    description: 'Kekuatan tren Wilder ADX beserta garis +DI dan -DI',
    outputs: [
      { value: 'adx', label: 'ADX Strength', shortLabel: 'ADX' },
      { value: 'plus_di', label: '+DI (Bullish DI)', shortLabel: '+DI' },
      { value: 'minus_di', label: '-DI (Bearish DI)', shortLabel: '-DI' },
    ],
    params: [{ key: 'length', label: 'Length', min: 1, max: 2000, step: 1, defaultValue: 14 }],
    quickVariants: [
      { label: 'ADX (7)', subtitle: 'Kekuatan tren jangka pendek', spec: { indicator: 'ADX', output: 'adx', params: { length: 7 } } },
      { label: 'ADX (14)', subtitle: 'Standar kekuatan tren (> 25 tren kuat)', spec: { indicator: 'ADX', output: 'adx', params: { length: 14 } } },
      { label: 'ADX (21)', subtitle: 'Kekuatan tren halus', spec: { indicator: 'ADX', output: 'adx', params: { length: 21 } } },
      { label: '+DI (14)', subtitle: 'Positive Directional Indicator', spec: { indicator: 'ADX', output: 'plus_di', params: { length: 14 } } },
      { label: '-DI (14)', subtitle: 'Negative Directional Indicator', spec: { indicator: 'ADX', output: 'minus_di', params: { length: 14 } } },
    ],
  },
  {
    id: 'SUPERTREND',
    name: 'Supertrend (Line & Direction)',
    shortName: 'Supertrend',
    category: 'Trend Strength & Ichimoku',
    description: 'Garis trailing volatilitas ATR dan arah tren (+1 Bullish / -1 Bearish)',
    outputs: [
      { value: 'value', label: 'Supertrend Price', shortLabel: 'Supertrend' },
      { value: 'direction', label: 'Direction (+1 / -1)', shortLabel: 'Supertrend Dir' },
    ],
    params: [
      { key: 'length', label: 'ATR Length', min: 1, max: 2000, step: 1, defaultValue: 10 },
      { key: 'mult', label: 'ATR Multiplier', isFloat: true, min: 0.1, max: 50, step: 0.5, defaultValue: 3.0 },
    ],
    quickVariants: [
      { label: 'Supertrend Dir (10, 3)', subtitle: 'Bernilai +1 saat tren naik, -1 saat turun', spec: { indicator: 'SUPERTREND', output: 'direction', params: { length: 10, mult: 3 } } },
      { label: 'Supertrend Line (10, 3)', subtitle: 'Level harga support/resistance Supertrend standar', spec: { indicator: 'SUPERTREND', output: 'value', params: { length: 10, mult: 3 } } },
      { label: 'Supertrend Line (7, 2)', subtitle: 'Supertrend responsif cepat', spec: { indicator: 'SUPERTREND', output: 'value', params: { length: 7, mult: 2 } } },
      { label: 'Supertrend Line (14, 3)', subtitle: 'Supertrend swing konservatif', spec: { indicator: 'SUPERTREND', output: 'value', params: { length: 14, mult: 3 } } },
    ],
  },
  {
    id: 'AROON',
    name: 'Aroon (Up, Down & Oscillator)',
    shortName: 'Aroon',
    category: 'Trend Strength & Ichimoku',
    description: 'Detektor awal kemunculan tren baru berbasis waktu sejak High/Low',
    outputs: [
      { value: 'osc', label: 'Aroon Oscillator', shortLabel: 'Aroon Osc' },
      { value: 'up', label: 'Aroon Up (0-100)', shortLabel: 'Aroon Up' },
      { value: 'down', label: 'Aroon Down (0-100)', shortLabel: 'Aroon Down' },
    ],
    params: [{ key: 'length', label: 'Length', min: 1, max: 2000, step: 1, defaultValue: 14 }],
    quickVariants: [
      { label: 'Aroon Up (14)', subtitle: 'Kekuatan puncak baru 14 bar', spec: { indicator: 'AROON', output: 'up', params: { length: 14 } } },
      { label: 'Aroon Down (14)', subtitle: 'Tekanan lembah baru 14 bar', spec: { indicator: 'AROON', output: 'down', params: { length: 14 } } },
      { label: 'Aroon Oscillator (14)', subtitle: 'Selisih Aroon Up - Down (-100 s/d +100)', spec: { indicator: 'AROON', output: 'osc', params: { length: 14 } } },
      { label: 'Aroon Oscillator (25)', subtitle: 'Standar klasik Aroon 25 periode', spec: { indicator: 'AROON', output: 'osc', params: { length: 25 } } },
    ],
  },
  {
    id: 'ICHIMOKU',
    name: 'Ichimoku Cloud (Tenkan, Kijun, Senkou)',
    shortName: 'Ichimoku',
    category: 'Trend Strength & Ichimoku',
    description: 'Komponen keseimbangan tren Ichimoku Kinko Hyo bebas look-ahead',
    outputs: [
      { value: 'tenkan', label: 'Tenkan-sen (Conversion)', shortLabel: 'Tenkan' },
      { value: 'kijun', label: 'Kijun-sen (Base)', shortLabel: 'Kijun' },
      { value: 'senkou_a', label: 'Senkou Span A (Cloud A)', shortLabel: 'Senkou A' },
      { value: 'senkou_b', label: 'Senkou Span B (Cloud B)', shortLabel: 'Senkou B' },
    ],
    params: [
      { key: 'tenkan', label: 'Tenkan', min: 1, max: 2000, step: 1, defaultValue: 9 },
      { key: 'kijun', label: 'Kijun', min: 1, max: 2000, step: 1, defaultValue: 26 },
      { key: 'senkou', label: 'Senkou B', min: 1, max: 2000, step: 1, defaultValue: 52 },
    ],
    quickVariants: [
      { label: 'Tenkan-sen (9, 26, 52)', subtitle: 'Conversion Line 9 periode', spec: { indicator: 'ICHIMOKU', output: 'tenkan', params: { tenkan: 9, kijun: 26, senkou: 52 } } },
      { label: 'Kijun-sen (9, 26, 52)', subtitle: 'Base Line 26 periode', spec: { indicator: 'ICHIMOKU', output: 'kijun', params: { tenkan: 9, kijun: 26, senkou: 52 } } },
      { label: 'Senkou Span A (9, 26, 52)', subtitle: 'Batas awan cepat pada bar saat ini', spec: { indicator: 'ICHIMOKU', output: 'senkou_a', params: { tenkan: 9, kijun: 26, senkou: 52 } } },
      { label: 'Senkou Span B (9, 26, 52)', subtitle: 'Batas awan mayor 52 bar', spec: { indicator: 'ICHIMOKU', output: 'senkou_b', params: { tenkan: 9, kijun: 26, senkou: 52 } } },
    ],
  },
  lengthMetric(
    'LINREG_SLOPE',
    'Linear Regression Slope',
    'LinReg Slope',
    'Trend Strength & Ichimoku',
    'Kemiringan regresi linier harga Close (> 0 miring naik)',
    [14, 20, 50],
    20,
    (n) => `Kemiringan tren regresi ${n} bar`
  ),

  // =========================================================================
  // 5. Momentum & Oscillators (9 metrics)
  // =========================================================================
  lengthMetric(
    'RSI',
    'RSI (Relative Strength Index)',
    'RSI',
    'Momentum & Oscillators',
    'Osilator momentum Wilder RMA (0–100)',
    [7, 14, 21, 28],
    14,
    (n) => `Wilder RSI ${n} periode`
  ),
  {
    id: 'STOCH',
    name: 'Stochastic Oscillator (%K & %D)',
    shortName: 'Stoch',
    category: 'Momentum & Oscillators',
    description: 'Osilator Stochastic Slow untuk kondisi jenuh beli/jual',
    outputs: [
      { value: 'k', label: 'Stoch %K', shortLabel: 'Stoch %K' },
      { value: 'd', label: 'Stoch %D', shortLabel: 'Stoch %D' },
    ],
    params: [
      { key: 'k', label: '%K Length', min: 1, max: 2000, step: 1, defaultValue: 14 },
      { key: 'd', label: '%D Smooth', min: 1, max: 2000, step: 1, defaultValue: 3 },
      { key: 'smooth_k', label: 'Smooth %K', min: 1, max: 2000, step: 1, defaultValue: 3 },
    ],
    quickVariants: [
      { label: 'Stoch %K (14, 3, 3)', subtitle: 'Garis utama Stochastic standar', spec: { indicator: 'STOCH', output: 'k', params: { k: 14, d: 3, smooth_k: 3 } } },
      { label: 'Stoch %D (14, 3, 3)', subtitle: 'Garis sinyal Stochastic standar', spec: { indicator: 'STOCH', output: 'd', params: { k: 14, d: 3, smooth_k: 3 } } },
      { label: 'Stoch %K (5, 3, 3)', subtitle: 'Stochastic cepat responsif', spec: { indicator: 'STOCH', output: 'k', params: { k: 5, d: 3, smooth_k: 3 } } },
    ],
  },
  {
    id: 'STOCH_RSI',
    name: 'Stochastic RSI (%K & %D)',
    shortName: 'StochRSI',
    category: 'Momentum & Oscillators',
    description: 'Osilator Stochastic yang diterapkan di atas nilai RSI (0–100)',
    outputs: [
      { value: 'k', label: 'StochRSI %K', shortLabel: 'StochRSI %K' },
      { value: 'd', label: 'StochRSI %D', shortLabel: 'StochRSI %D' },
    ],
    params: [
      { key: 'length', label: 'RSI Length', min: 1, max: 2000, step: 1, defaultValue: 14 },
      { key: 'k', label: 'Smooth %K', min: 1, max: 2000, step: 1, defaultValue: 3 },
      { key: 'd', label: 'Smooth %D', min: 1, max: 2000, step: 1, defaultValue: 3 },
    ],
    quickVariants: [
      { label: 'StochRSI %K (14, 3, 3)', subtitle: 'Garis cepat Stochastic RSI', spec: { indicator: 'STOCH_RSI', output: 'k', params: { length: 14, k: 3, d: 3 } } },
      { label: 'StochRSI %D (14, 3, 3)', subtitle: 'Garis sinyal Stochastic RSI', spec: { indicator: 'STOCH_RSI', output: 'd', params: { length: 14, k: 3, d: 3 } } },
    ],
  },
  {
    id: 'MACD',
    name: 'MACD (Line, Signal & Histogram)',
    shortName: 'MACD',
    category: 'Momentum & Oscillators',
    description: 'Moving Average Convergence Divergence',
    outputs: [
      { value: 'macd', label: 'MACD Line', shortLabel: 'MACD' },
      { value: 'signal', label: 'Signal Line', shortLabel: 'MACD Signal' },
      { value: 'hist', label: 'MACD Histogram', shortLabel: 'MACD Hist' },
    ],
    params: [
      { key: 'fast', label: 'Fast EMA', min: 1, max: 2000, step: 1, defaultValue: 12 },
      { key: 'slow', label: 'Slow EMA', min: 1, max: 2000, step: 1, defaultValue: 26 },
      { key: 'signal', label: 'Signal EMA', min: 1, max: 2000, step: 1, defaultValue: 9 },
    ],
    quickVariants: [
      { label: 'MACD Line (12, 26, 9)', subtitle: 'Garis selisih EMA 12 & 26', spec: { indicator: 'MACD', output: 'macd', params: { fast: 12, slow: 26, signal: 9 } } },
      { label: 'MACD Signal (12, 26, 9)', subtitle: 'Garis pemicu EMA 9 dari MACD', spec: { indicator: 'MACD', output: 'signal', params: { fast: 12, slow: 26, signal: 9 } } },
      { label: 'MACD Histogram (12, 26, 9)', subtitle: 'Kekuatan momentum MACD - Signal', spec: { indicator: 'MACD', output: 'hist', params: { fast: 12, slow: 26, signal: 9 } } },
      { label: 'MACD Histogram (8, 21, 5)', subtitle: 'Setting MACD cepat kripto', spec: { indicator: 'MACD', output: 'hist', params: { fast: 8, slow: 21, signal: 5 } } },
    ],
  },
  lengthMetric(
    'CCI',
    'CCI (Commodity Channel Index)',
    'CCI',
    'Momentum & Oscillators',
    'Deviasi Typical Price dari rata-ratanya (> +100 kuat, < -100 jenuh jual)',
    [14, 20, 50],
    20,
    (n) => `Commodity Channel Index ${n} bar`
  ),
  lengthMetric(
    'WILLR',
    'Williams %R (-100 to 0)',
    'Will %R',
    'Momentum & Oscillators',
    'Osilator posisi harga dalam rentang High-Low (-80 oversold, -20 overbought)',
    [14, 21],
    14,
    (n) => `Williams %R ${n} bar`
  ),
  lengthMetric(
    'ROC',
    'ROC (Rate of Change %)',
    'ROC',
    'Momentum & Oscillators',
    'Laju perubahan persentase momentum harga',
    [9, 12, 20, 50],
    12,
    (n) => `Rate of Change ${n} bar (%)`
  ),
  lengthMetric(
    'MOM',
    'Momentum (Price Diff)',
    'MOM',
    'Momentum & Oscillators',
    'Selisih absolut Close saat ini dikurangi Close N bar lalu',
    [10, 14, 20],
    10,
    (n) => `Selisih poin harga ${n} bar`
  ),
  directMetric(
    'AO',
    'Awesome Oscillator (AO)',
    'AO',
    'Momentum & Oscillators',
    'Momentum Bill Williams SMA(Median, 5) - SMA(Median, 34)'
  ),

  // =========================================================================
  // 6. Volatility & StdDev Bands (7 metrics)
  // =========================================================================
  {
    id: 'PRICE_STD_BAND',
    name: 'Price Standard Deviation Band',
    shortName: 'SD Band',
    category: 'Volatility & StdDev Bands',
    description: 'Pita +2 SD, +1 SD, Mean, -1 SD, dan -2 SD harga Close ala Stockbit',
    outputs: [{ value: 'value', label: 'SD Band Price', shortLabel: 'SD Band' }],
    params: [
      { key: 'length', label: 'Length (Bars)', min: 1, max: 2000, step: 1, defaultValue: 20 },
      { key: 'mult', label: 'SD Multiplier (-10..+10)', isFloat: true, min: -10, max: 10, step: 0.5, defaultValue: 2 },
    ],
    quickVariants: buildPriceStdBandVariants(),
  },
  {
    id: 'BBANDS',
    name: 'Bollinger Bands (Bands, Width & %B)',
    shortName: 'BB',
    category: 'Volatility & StdDev Bands',
    description: 'Upper/Middle/Lower Band beserta Bandwidth (%) dan %B',
    outputs: [
      { value: 'upper', label: 'Upper Band', shortLabel: 'BB Upper' },
      { value: 'middle', label: 'Middle Band', shortLabel: 'BB Middle' },
      { value: 'lower', label: 'Lower Band', shortLabel: 'BB Lower' },
      { value: 'width_pct', label: 'Bandwidth (%)', shortLabel: 'BB Width %' },
      { value: 'pct_b', label: 'Bollinger %B (0-1)', shortLabel: 'BB %B' },
    ],
    params: [
      { key: 'length', label: 'Length', min: 1, max: 2000, step: 1, defaultValue: 20 },
      { key: 'std', label: 'StdDev', isFloat: true, min: 0.1, max: 100, step: 0.1, defaultValue: 2.0 },
    ],
    quickVariants: [
      { label: 'BB Upper Band (20, 2)', subtitle: 'Batas atas +2 SD periode 20', spec: { indicator: 'BBANDS', output: 'upper', params: { length: 20, std: 2 } } },
      { label: 'BB Middle Band (20, 2)', subtitle: 'Basis tengah SMA 20', spec: { indicator: 'BBANDS', output: 'middle', params: { length: 20, std: 2 } } },
      { label: 'BB Lower Band (20, 2)', subtitle: 'Batas bawah -2 SD periode 20', spec: { indicator: 'BBANDS', output: 'lower', params: { length: 20, std: 2 } } },
      { label: 'BB Bandwidth % (20, 2)', subtitle: 'Deteksi squeeze volatilitas rendah', spec: { indicator: 'BBANDS', output: 'width_pct', params: { length: 20, std: 2 } } },
      { label: 'Bollinger %B (20, 2)', subtitle: 'Posisi relatif harga di dalam band (0..1)', spec: { indicator: 'BBANDS', output: 'pct_b', params: { length: 20, std: 2 } } },
    ],
  },
  {
    id: 'KELTNER',
    name: 'Keltner Channels (EMA ± ATR)',
    shortName: 'Keltner',
    category: 'Volatility & StdDev Bands',
    description: 'Kanal volatilitas berbasis EMA dan rentang ATR',
    outputs: [
      { value: 'upper', label: 'Keltner Upper', shortLabel: 'KC Upper' },
      { value: 'middle', label: 'Keltner Middle', shortLabel: 'KC Middle' },
      { value: 'lower', label: 'Keltner Lower', shortLabel: 'KC Lower' },
    ],
    params: [
      { key: 'length', label: 'Length', min: 1, max: 2000, step: 1, defaultValue: 20 },
      { key: 'mult', label: 'ATR Mult', isFloat: true, min: 0.1, max: 50, step: 0.5, defaultValue: 2.0 },
    ],
    quickVariants: [
      { label: 'KC Upper (20, 2)', subtitle: 'EMA 20 + 2.0 × ATR', spec: { indicator: 'KELTNER', output: 'upper', params: { length: 20, mult: 2 } } },
      { label: 'KC Lower (20, 2)', subtitle: 'EMA 20 - 2.0 × ATR', spec: { indicator: 'KELTNER', output: 'lower', params: { length: 20, mult: 2 } } },
      { label: 'KC Upper (20, 1.5)', subtitle: 'EMA 20 + 1.5 × ATR (ketat)', spec: { indicator: 'KELTNER', output: 'upper', params: { length: 20, mult: 1.5 } } },
      { label: 'KC Lower (20, 1.5)', subtitle: 'EMA 20 - 1.5 × ATR (ketat)', spec: { indicator: 'KELTNER', output: 'lower', params: { length: 20, mult: 1.5 } } },
    ],
  },
  {
    id: 'DONCHIAN',
    name: 'Donchian Channels (Turtle Breakout)',
    shortName: 'Donchian',
    category: 'Volatility & StdDev Bands',
    description: 'Kanal breakout tertinggi/terendah N bar ala Turtle Trading',
    outputs: [
      { value: 'upper', label: 'Donchian Upper', shortLabel: 'DC Upper' },
      { value: 'middle', label: 'Donchian Middle', shortLabel: 'DC Middle' },
      { value: 'lower', label: 'Donchian Lower', shortLabel: 'DC Lower' },
    ],
    params: [{ key: 'length', label: 'Length', min: 1, max: 2000, step: 1, defaultValue: 20 }],
    quickVariants: [
      { label: 'Donchian Upper (20)', subtitle: 'Kanal atas 20 bar', spec: { indicator: 'DONCHIAN', output: 'upper', params: { length: 20 } } },
      { label: 'Donchian Middle (20)', subtitle: 'Titik tengah kanal 20 bar', spec: { indicator: 'DONCHIAN', output: 'middle', params: { length: 20 } } },
      { label: 'Donchian Lower (20)', subtitle: 'Kanal bawah 20 bar', spec: { indicator: 'DONCHIAN', output: 'lower', params: { length: 20 } } },
      { label: 'Donchian Upper (55)', subtitle: 'Breakout makro 55 bar Turtle System 2', spec: { indicator: 'DONCHIAN', output: 'upper', params: { length: 55 } } },
    ],
  },
  lengthMetric(
    'ATR',
    'ATR (Average True Range)',
    'ATR',
    'Volatility & StdDev Bands',
    'Rentang volatilitas absolut rata-rata Wilder',
    [7, 14, 21],
    14,
    (n) => `Wilder ATR ${n} bar`
  ),
  lengthMetric(
    'NATR',
    'NATR (Normalized ATR %)',
    'NATR %',
    'Volatility & StdDev Bands',
    'ATR dinormalisasi terhadap harga Close (%) lintas aset',
    [7, 14, 21],
    14,
    (n) => `Normalized ATR ${n} bar (%)`
  ),
  lengthMetric(
    'HIST_VOL',
    'Historical Volatility (Annualized %)',
    'Hist Vol %',
    'Volatility & StdDev Bands',
    'Volatilitas tahunan berbasis log return bergulir',
    [10, 20, 30, 60],
    20,
    (n) => `Realized volatility ${n} bar (%)`
  ),

  // =========================================================================
  // 7. Volume & Liquidity (6 metrics)
  // =========================================================================
  directMetric(
    'VOLUME',
    'Base Volume (Coins)',
    'Volume',
    'Volume & Liquidity',
    'Volume transaksi koin dasar pada bar saat ini'
  ),
  directMetric(
    'QUOTE_VOLUME',
    'Quote Turnover (USDT)',
    'Turnover USDT',
    'Volume & Liquidity',
    'Estimasi nilai transaksi dalam USDT (Close × Volume)'
  ),
  lengthMetric(
    'SMA_VOL',
    'SMA Volume',
    'SMA Vol',
    'Volume & Liquidity',
    'Rata-rata sederhana volume transaksi N bar',
    [5, 10, 20, 50, 100],
    20,
    (n) => `Rata-rata volume ${n} bar`
  ),
  lengthMetric(
    'EMA_VOL',
    'EMA Volume',
    'EMA Vol',
    'Volume & Liquidity',
    'Rata-rata eksponensial volume transaksi N bar',
    [10, 20, 50],
    20,
    (n) => `EMA volume ${n} bar`
  ),
  lengthMetric(
    'RVOL',
    'Relative Volume (RVOL Ratio)',
    'RVOL',
    'Volume & Liquidity',
    'Rasio lonjakan volume saat ini dibanding rata-rata N bar (mis. > 1.5)',
    [10, 20, 50],
    20,
    (n) => `Volume / SMA_VOL(${n})`
  ),
  lengthMetric(
    'VOL_CHANGE_PCT',
    'Volume Change (%)',
    'Vol Chg %',
    'Volume & Liquidity',
    'Persentase kenaikan/penurunan volume dibanding N bar lalu',
    [1, 5, 20],
    1,
    (n) => `Perubahan volume (%) vs ${n} bar lalu`
  ),

  // =========================================================================
  // 8. Smart Money & Accumulation (7 metrics)
  // =========================================================================
  directMetric(
    'OBV',
    'On-Balance Volume (OBV)',
    'OBV',
    'Smart Money & Accumulation',
    'Kumulatif aliran volume positif dan negatif'
  ),
  lengthMetric(
    'OBV_EMA',
    'OBV Signal (EMA of OBV)',
    'OBV EMA',
    'Smart Money & Accumulation',
    'Garis rata-rata eksponensial dari OBV untuk konfirmasi akumulasi',
    [10, 20, 50],
    20,
    (n) => `EMA(${n}) dari On-Balance Volume`
  ),
  lengthMetric(
    'MFI',
    'MFI (Money Flow Index 0–100)',
    'MFI',
    'Smart Money & Accumulation',
    'RSI berbasis arus uang (Typical Price × Volume)',
    [7, 14, 21],
    14,
    (n) => `Money Flow Index ${n} bar`
  ),
  lengthMetric(
    'CMF',
    'CMF (Chaikin Money Flow)',
    'CMF',
    'Smart Money & Accumulation',
    'Tekanan akumulasi/distribusi dalam rentang -1 s/d +1 (> 0 akumulasi)',
    [20, 21],
    20,
    (n) => `Chaikin Money Flow ${n} bar`
  ),
  directMetric(
    'ADL',
    'Accumulation / Distribution Line (ADL)',
    'ADL',
    'Smart Money & Accumulation',
    'Garis kumulatif distribusi/akumulasi aliran dana institusional'
  ),
  lengthMetric(
    'EFI',
    'Elder Force Index (EFI)',
    'EFI',
    'Smart Money & Accumulation',
    'Gabungan arah perubahan harga dan besarnya volume',
    [2, 13],
    13,
    (n) => `Elder Force Index ${n} bar`
  ),
  lengthMetric(
    'VWAP_DIST_PCT',
    'VWAP Distance (%)',
    'VWAP Dist %',
    'Smart Money & Accumulation',
    'Selisih persentase harga Close di atas/bawah Rolling VWAP',
    [20, 50],
    20,
    (n) => `Deviasi (%) terhadap VWAP ${n} bar`
  ),

  // =========================================================================
  // 9. Quant & Risk Ratios (5 metrics)
  // =========================================================================
  lengthMetric(
    'ZSCORE',
    'Price Z-Score (StdDev Score)',
    'Z-Score',
    'Quant & Risk Ratios',
    'Skor standar deviasi posisi harga saat ini (mis. < -2 mean reversion)',
    [20, 50, 100, 200],
    20,
    (n) => `Z-Score harga ${n} bar`
  ),
  lengthMetric(
    'ROLLING_SHARPE',
    'Rolling Sharpe Ratio',
    'Sharpe',
    'Quant & Risk Ratios',
    'Imbal hasil terannualisasi per unit volatilitas total N bar',
    [20, 30, 60, 90],
    30,
    (n) => `Rolling Sharpe ${n} bar`
  ),
  lengthMetric(
    'ROLLING_SORTINO',
    'Rolling Sortino Ratio',
    'Sortino',
    'Quant & Risk Ratios',
    'Imbal hasil terannualisasi per unit volatilitas negatif (downside)',
    [20, 30, 60],
    30,
    (n) => `Rolling Sortino ${n} bar`
  ),
  lengthMetric(
    'ROLLING_DRAWDOWN_PCT',
    'Rolling Drawdown from Peak (%)',
    'Drawdown %',
    'Quant & Risk Ratios',
    'Persentase penurunan harga dari puncak N bar (mis. <= -10%)',
    [20, 50, 100, 200],
    50,
    (n) => `Drawdown bergulir ${n} bar (%)`
  ),
  lengthMetric(
    'KAUFMAN_ER',
    'Kaufman Efficiency Ratio (0–1)',
    'Kaufman ER',
    'Quant & Risk Ratios',
    'Efisiensi arah tren dibanding noise pasar (mendekati 1 = tren murni)',
    [10, 20],
    10,
    (n) => `Efficiency Ratio ${n} bar`
  ),

  // =========================================================================
  // 10. Candlestick Patterns (1 / 0) (8 direct metrics)
  // =========================================================================
  directMetric(
    'PAT_BULL_ENGULF',
    'Bullish Engulfing (1 / 0)',
    'Bull Engulf',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 saat candle hijau menelan penuh body candle merah sebelumnya'
  ),
  directMetric(
    'PAT_BEAR_ENGULF',
    'Bearish Engulfing (1 / 0)',
    'Bear Engulf',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 saat candle merah menelan penuh body candle hijau sebelumnya'
  ),
  directMetric(
    'PAT_HAMMER',
    'Hammer / Pinbar Bawah (1 / 0)',
    'Hammer',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 saat ekor bawah panjang >= 2x body dan ekor atas pendek'
  ),
  directMetric(
    'PAT_SHOOTING_STAR',
    'Shooting Star / Pinbar Atas (1 / 0)',
    'Shooting Star',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 saat ekor atas panjang >= 2x body dan ekor bawah pendek'
  ),
  directMetric(
    'PAT_DOJI',
    'Doji Indecision (1 / 0)',
    'Doji',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 saat body sangat tipis (<= 10% dari rentang High-Low)'
  ),
  directMetric(
    'PAT_GREEN_CANDLE',
    'Bullish Green Candle (1 / 0)',
    'Green Candle',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 jika Close > Open pada bar tersebut'
  ),
  directMetric(
    'PAT_RED_CANDLE',
    'Bearish Red Candle (1 / 0)',
    'Red Candle',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 jika Close < Open pada bar tersebut'
  ),
  directMetric(
    'PAT_HH_HL',
    'Higher High & Higher Low (1 / 0)',
    'HH + HL',
    'Candlestick Patterns (1 / 0)',
    'Bernilai 1 jika High > High[1] dan Low > Low[1]'
  ),
];

export const INDICATOR_META_BY_ID: Record<IndicatorName, IndicatorMeta> =
  Object.fromEntries(INDICATOR_CATALOG.map((m) => [m.id, m])) as Record<
    IndicatorName,
    IndicatorMeta
  >;

export function createDefaultIndicatorSpec(id: IndicatorName): IndicatorSpec {
  const meta = INDICATOR_META_BY_ID[id];
  const params: Record<string, number> = {};
  for (const p of meta.params) {
    params[p.key] = p.defaultValue;
  }
  return {
    indicator: id,
    output: meta.outputs[0].value,
    params,
  };
}

export function sanitizeIndicatorSpec(spec: IndicatorSpec): IndicatorSpec {
  const meta = INDICATOR_META_BY_ID[spec.indicator];
  if (!meta) {
    return { indicator: 'CLOSE', output: 'value', params: {} };
  }
  const validOutputs = new Set(meta.outputs.map((o) => o.value));
  const output = validOutputs.has(spec.output) ? spec.output : meta.outputs[0].value;
  const cleanParams: Record<string, number> = {};
  for (const p of meta.params) {
    const raw = spec.params?.[p.key];
    const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : p.defaultValue;
    const clamped = Math.min(p.max, Math.max(p.min, num));
    cleanParams[p.key] = p.isFloat ? Number(clamped.toFixed(4)) : Math.round(clamped);
  }
  return {
    indicator: spec.indicator,
    output,
    params: cleanParams,
  };
}

export function formatIndicatorLabel(spec: IndicatorSpec | null | undefined): string {
  if (!spec) return 'Ratio';
  const meta = INDICATOR_META_BY_ID[spec.indicator];
  if (!meta) return spec.indicator;

  if (spec.indicator === 'PRICE_STD_BAND') {
    const len = spec.params.length ?? 20;
    const mult = spec.params.mult ?? 2;
    if (mult === 0) return `Mean Band (${len})`;
    return `${mult > 0 ? `+${mult}` : `${mult}`} SD Band (${len})`;
  }

  const outMeta =
    meta.outputs.find((o) => o.value === spec.output) ?? meta.outputs[0];
  if (meta.params.length === 0) {
    return outMeta.shortLabel;
  }
  const vals = meta.params.map((p) => spec.params[p.key] ?? p.defaultValue);
  return `${outMeta.shortLabel} (${vals.join(', ')})`;
}
