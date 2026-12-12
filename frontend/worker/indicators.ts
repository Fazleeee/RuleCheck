import { IndicatorSpec, OhlcvColumns } from './schemas';

function posInt(params: Record<string, number>, key: string, def: number): number {
  const val = params[key] !== undefined ? Math.trunc(params[key]) : def;
  return val < 1 ? 1 : val;
}

function posFloat(params: Record<string, number>, key: string, def: number): number {
  const val = params[key] !== undefined ? Number(params[key]) : def;
  return val > 0 ? val : def;
}

function makeNanArray(n: number): Float64Array {
  const out = new Float64Array(n);
  out.fill(Number.NaN);
  return out;
}

export function shiftSeries(arr: Float64Array, k: number): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  if (k <= 0) {
    out.set(arr);
    return out;
  }
  for (let i = k; i < n; i++) {
    out[i] = arr[i - k];
  }
  return out;
}

function diffSeries(arr: Float64Array): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  for (let i = 1; i < n; i++) {
    const a = arr[i];
    const b = arr[i - 1];
    out[i] = Number.isNaN(a) || Number.isNaN(b) ? Number.NaN : a - b;
  }
  return out;
}

function pctChangeSeries(arr: Float64Array): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  for (let i = 1; i < n; i++) {
    const cur = arr[i];
    const prev = arr[i - 1];
    if (Number.isNaN(cur) || Number.isNaN(prev) || prev === 0) {
      out[i] = Number.NaN;
    } else {
      out[i] = (cur - prev) / prev;
    }
  }
  return out;
}

function ewmAlpha(arr: Float64Array, alpha: number, minPeriods: number): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  let ewm = Number.NaN;
  let validCount = 0;

  for (let i = 0; i < n; i++) {
    const x = arr[i];
    if (Number.isNaN(x)) continue;
    if (validCount === 0) {
      ewm = x;
    } else {
      ewm = alpha * x + (1 - alpha) * ewm;
    }
    validCount += 1;
    if (validCount >= minPeriods) {
      out[i] = ewm;
    }
  }
  return out;
}

function emaSeries(arr: Float64Array, length: number): Float64Array {
  return ewmAlpha(arr, 2.0 / (length + 1.0), length);
}

function rmaSeries(arr: Float64Array, length: number): Float64Array {
  return ewmAlpha(arr, 1.0 / length, length);
}

function wmaSeries(arr: Float64Array, length: number): Float64Array {
  const n = arr.length;
  if (length <= 1) {
    const copy = new Float64Array(n);
    copy.set(arr);
    return copy;
  }
  const out = makeNanArray(n);
  if (n < length) return out;
  const wSum = (length * (length + 1)) / 2;
  for (let i = length - 1; i < n; i++) {
    let acc = 0;
    let hasNan = false;
    for (let j = 0; j < length; j++) {
      const v = arr[i - length + 1 + j];
      if (Number.isNaN(v)) {
        hasNan = true;
        break;
      }
      acc += v * (j + 1);
    }
    if (!hasNan) out[i] = acc / wSum;
  }
  return out;
}

function rollingSum(arr: Float64Array, length: number): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  if (n < length) return out;
  for (let i = length - 1; i < n; i++) {
    let sum = 0;
    let hasNan = false;
    for (let j = i - length + 1; j <= i; j++) {
      const v = arr[j];
      if (Number.isNaN(v)) {
        hasNan = true;
        break;
      }
      sum += v;
    }
    if (!hasNan) out[i] = sum;
  }
  return out;
}

function rollingMean(arr: Float64Array, length: number): Float64Array {
  const sums = rollingSum(arr, length);
  for (let i = 0; i < sums.length; i++) {
    if (!Number.isNaN(sums[i])) sums[i] /= length;
  }
  return sums;
}

function rollingMin(arr: Float64Array, length: number): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  if (n < length) return out;
  for (let i = length - 1; i < n; i++) {
    let minVal = Infinity;
    let hasNan = false;
    for (let j = i - length + 1; j <= i; j++) {
      const v = arr[j];
      if (Number.isNaN(v)) {
        hasNan = true;
        break;
      }
      if (v < minVal) minVal = v;
    }
    if (!hasNan) out[i] = minVal;
  }
  return out;
}

function rollingMax(arr: Float64Array, length: number): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  if (n < length) return out;
  for (let i = length - 1; i < n; i++) {
    let maxVal = -Infinity;
    let hasNan = false;
    for (let j = i - length + 1; j <= i; j++) {
      const v = arr[j];
      if (Number.isNaN(v)) {
        hasNan = true;
        break;
      }
      if (v > maxVal) maxVal = v;
    }
    if (!hasNan) out[i] = maxVal;
  }
  return out;
}

function rollingStdDdof0(arr: Float64Array, length: number): Float64Array {
  const n = arr.length;
  const out = makeNanArray(n);
  if (n < length) return out;
  for (let i = length - 1; i < n; i++) {
    let sum = 0;
    let hasNan = false;
    for (let j = i - length + 1; j <= i; j++) {
      const v = arr[j];
      if (Number.isNaN(v)) {
        hasNan = true;
        break;
      }
      sum += v;
    }
    if (hasNan) continue;
    const mean = sum / length;
    let sq = 0;
    for (let j = i - length + 1; j <= i; j++) {
      const d = arr[j] - mean;
      sq += d * d;
    }
    out[i] = Math.sqrt(sq / length);
  }
  return out;
}

function safeRatio(
  num: Float64Array,
  denom: Float64Array,
  flatFill = 0.0
): Float64Array {
  const n = num.length;
  const out = makeNanArray(n);
  for (let i = 0; i < n; i++) {
    const a = num[i];
    const b = denom[i];
    if (Number.isNaN(a) || Number.isNaN(b)) {
      out[i] = Number.NaN;
    } else if (Math.abs(b) <= 1e-12) {
      out[i] = flatFill;
    } else {
      out[i] = a / b;
    }
  }
  return out;
}

function atrSeries(
  high: Float64Array,
  low: Float64Array,
  close: Float64Array,
  length: number
): Float64Array {
  const n = close.length;
  const tr = new Float64Array(n);
  tr[0] = high[0] - low[0];
  for (let i = 1; i < n; i++) {
    const hl = high[i] - low[i];
    const hc = Math.abs(high[i] - close[i - 1]);
    const lc = Math.abs(low[i] - close[i - 1]);
    tr[i] = Math.max(hl, hc, lc);
  }
  return rmaSeries(tr, length);
}

function rsiSeries(close: Float64Array, length: number): Float64Array {
  const n = close.length;
  const gain = makeNanArray(n);
  const loss = makeNanArray(n);
  for (let i = 1; i < n; i++) {
    const d = close[i] - close[i - 1];
    gain[i] = d > 0 ? d : 0;
    loss[i] = d < 0 ? -d : 0;
  }
  const avgGain = rmaSeries(gain, length);
  const avgLoss = rmaSeries(loss, length);
  const out = makeNanArray(n);
  for (let i = 0; i < n; i++) {
    const g = avgGain[i];
    const l = avgLoss[i];
    if (Number.isNaN(g) || Number.isNaN(l)) continue;
    const total = g + l;
    out[i] = total === 0 ? 50.0 : (100.0 * g) / total;
  }
  return out;
}

export function computeIndicatorSeries(
  cols: OhlcvColumns,
  spec: IndicatorSpec
): Float64Array {
  const { open, high, low, close, volume } = cols;
  const n = close.length;
  const ind = spec.indicator;
  const out = spec.output;
  const params = spec.params;

  if (ind === 'OPEN') return open;
  if (ind === 'HIGH') return high;
  if (ind === 'LOW') return low;
  if (ind === 'CLOSE') return close;
  if (ind === 'VOLUME') return volume;

  // 1. Price & Candle Action
  if (ind === 'TYPICAL_PRICE') {
    const res = new Float64Array(n);
    for (let i = 0; i < n; i++) res[i] = (high[i] + low[i] + close[i]) / 3.0;
    return res;
  }
  if (ind === 'MEDIAN_PRICE') {
    const res = new Float64Array(n);
    for (let i = 0; i < n; i++) res[i] = (high[i] + low[i]) / 2.0;
    return res;
  }
  if (ind === 'PREV_CLOSE') {
    return shiftSeries(close, posInt(params, 'length', 1));
  }
  if (ind === 'CANDLE_BODY_PCT') {
    const num = new Float64Array(n);
    for (let i = 0; i < n; i++) num[i] = Math.abs(close[i] - open[i]) * 100.0;
    return safeRatio(num, open, 0.0);
  }
  if (ind === 'UPPER_WICK_PCT') {
    const num = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const top = Math.max(open[i], close[i]);
      num[i] = Math.max(0, high[i] - top) * 100.0;
    }
    return safeRatio(num, open, 0.0);
  }
  if (ind === 'LOWER_WICK_PCT') {
    const num = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const bot = Math.min(open[i], close[i]);
      num[i] = Math.max(0, bot - low[i]) * 100.0;
    }
    return safeRatio(num, open, 0.0);
  }

  // 2. Price Performance
  if (ind === 'PRICE_CHANGE_PCT' || ind === 'ROC') {
    const length = posInt(params, 'length', ind === 'PRICE_CHANGE_PCT' ? 14 : 12);
    const prev = shiftSeries(close, length);
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(prev[i])) num[i] = (close[i] - prev[i]) * 100.0;
    }
    return safeRatio(num, prev, 0.0);
  }
  if (ind === 'HIGHEST_HIGH') {
    return rollingMax(high, posInt(params, 'length', 20));
  }
  if (ind === 'LOWEST_LOW') {
    return rollingMin(low, posInt(params, 'length', 20));
  }
  if (ind === 'DIST_FROM_HIGH_PCT') {
    const hh = rollingMax(high, posInt(params, 'length', 20));
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(hh[i])) num[i] = (close[i] - hh[i]) * 100.0;
    }
    return safeRatio(num, hh, 0.0);
  }
  if (ind === 'DIST_FROM_LOW_PCT') {
    const ll = rollingMin(low, posInt(params, 'length', 20));
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(ll[i])) num[i] = (close[i] - ll[i]) * 100.0;
    }
    return safeRatio(num, ll, 0.0);
  }

  // 3. Moving Averages
  if (ind === 'SMA') return rollingMean(close, posInt(params, 'length', 20));
  if (ind === 'EMA') return emaSeries(close, posInt(params, 'length', 20));
  if (ind === 'WMA') return wmaSeries(close, posInt(params, 'length', 20));
  if (ind === 'HMA') {
    const length = posInt(params, 'length', 20);
    const halfLen = Math.max(1, Math.floor(length / 2));
    const sqrtLen = Math.max(1, Math.floor(Math.sqrt(length)));
    const wHalf = wmaSeries(close, halfLen);
    const wFull = wmaSeries(close, length);
    const raw = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(wHalf[i]) && !Number.isNaN(wFull[i])) {
        raw[i] = 2.0 * wHalf[i] - wFull[i];
      }
    }
    return wmaSeries(raw, sqrtLen);
  }
  if (ind === 'DEMA') {
    const length = posInt(params, 'length', 20);
    const e1 = emaSeries(close, length);
    const e2 = emaSeries(e1, length);
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(e1[i]) && !Number.isNaN(e2[i])) res[i] = 2.0 * e1[i] - e2[i];
    }
    return res;
  }
  if (ind === 'TEMA') {
    const length = posInt(params, 'length', 20);
    const e1 = emaSeries(close, length);
    const e2 = emaSeries(e1, length);
    const e3 = emaSeries(e2, length);
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(e1[i]) && !Number.isNaN(e2[i]) && !Number.isNaN(e3[i])) {
        res[i] = 3.0 * e1[i] - 3.0 * e2[i] + e3[i];
      }
    }
    return res;
  }
  if (ind === 'VWMA') {
    const length = posInt(params, 'length', 20);
    const pv = new Float64Array(n);
    for (let i = 0; i < n; i++) pv[i] = close[i] * volume[i];
    const pvSum = rollingSum(pv, length);
    const vSum = rollingSum(volume, length);
    const smaFallback = rollingMean(close, length);
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(pvSum[i]) || Number.isNaN(vSum[i])) continue;
      res[i] = vSum[i] > 1e-12 ? pvSum[i] / vSum[i] : smaFallback[i];
    }
    return res;
  }
  if (ind === 'VWAP_ROLLING') {
    const length = posInt(params, 'length', 20);
    const tp = new Float64Array(n);
    const tpv = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      tp[i] = (high[i] + low[i] + close[i]) / 3.0;
      tpv[i] = tp[i] * volume[i];
    }
    const pvSum = rollingSum(tpv, length);
    const vSum = rollingSum(volume, length);
    const fallback = rollingMean(tp, length);
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(pvSum[i]) || Number.isNaN(vSum[i])) continue;
      res[i] = vSum[i] > 1e-12 ? pvSum[i] / vSum[i] : fallback[i];
    }
    return res;
  }

  // 4. Trend Strength & Ichimoku
  if (ind === 'ADX') {
    const length = posInt(params, 'length', 14);
    const plusDm = new Float64Array(n);
    const minusDm = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const upMove = high[i] - high[i - 1];
      const downMove = low[i - 1] - low[i];
      plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
      minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
    }
    const atr = atrSeries(high, low, close, length);
    const pRma = rmaSeries(plusDm, length);
    const mRma = rmaSeries(minusDm, length);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(pRma[i])) pRma[i] *= 100.0;
      if (!Number.isNaN(mRma[i])) mRma[i] *= 100.0;
    }
    const plusDi = safeRatio(pRma, atr, 0.0);
    const minusDi = safeRatio(mRma, atr, 0.0);
    if (out === 'plus_di') return plusDi;
    if (out === 'minus_di') return minusDi;
    const dxNum = makeNanArray(n);
    const dxDen = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(plusDi[i]) && !Number.isNaN(minusDi[i])) {
        dxNum[i] = 100.0 * Math.abs(plusDi[i] - minusDi[i]);
        dxDen[i] = plusDi[i] + minusDi[i];
      }
    }
    const dx = safeRatio(dxNum, dxDen, 0.0);
    return rmaSeries(dx, length);
  }
  if (ind === 'SUPERTREND') {
    const length = posInt(params, 'length', 10);
    const mult = posFloat(params, 'mult', 3.0);
    const atr = atrSeries(high, low, close, length);
    const stVal = makeNanArray(n);
    const stDir = makeNanArray(n);
    let first = -1;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(atr[i])) {
        first = i;
        break;
      }
    }
    if (first >= 0) {
      const finalUb = makeNanArray(n);
      const finalLb = makeNanArray(n);
      const hl2First = (high[first] + low[first]) / 2.0;
      finalUb[first] = hl2First + mult * atr[first];
      finalLb[first] = hl2First - mult * atr[first];
      stDir[first] = close[first] >= hl2First ? 1.0 : -1.0;
      stVal[first] = stDir[first] === 1.0 ? finalLb[first] : finalUb[first];

      for (let i = first + 1; i < n; i++) {
        const hl2 = (high[i] + low[i]) / 2.0;
        const basicUb = hl2 + mult * atr[i];
        const basicLb = hl2 - mult * atr[i];

        finalUb[i] =
          basicUb < finalUb[i - 1] || close[i - 1] > finalUb[i - 1]
            ? basicUb
            : finalUb[i - 1];
        finalLb[i] =
          basicLb > finalLb[i - 1] || close[i - 1] < finalLb[i - 1]
            ? basicLb
            : finalLb[i - 1];

        const prevD = stDir[i - 1];
        if (prevD === -1.0 && close[i] > finalUb[i]) {
          stDir[i] = 1.0;
        } else if (prevD === 1.0 && close[i] < finalLb[i]) {
          stDir[i] = -1.0;
        } else {
          stDir[i] = prevD;
        }
        stVal[i] = stDir[i] === 1.0 ? finalLb[i] : finalUb[i];
      }
    }
    return out === 'direction' ? stDir : stVal;
  }
  if (ind === 'AROON') {
    const length = posInt(params, 'length', 14);
    const win = length + 1;
    const up = makeNanArray(n);
    const dn = makeNanArray(n);
    if (n >= win) {
      for (let i = length; i < n; i++) {
        let barsSinceHigh = 0;
        let maxH = -Infinity;
        let barsSinceLow = 0;
        let minL = Infinity;
        for (let k = 0; k < win; k++) {
          const idx = i - k;
          if (high[idx] > maxH) {
            maxH = high[idx];
            barsSinceHigh = k;
          }
          if (low[idx] < minL) {
            minL = low[idx];
            barsSinceLow = k;
          }
        }
        up[i] = ((length - barsSinceHigh) / length) * 100.0;
        dn[i] = ((length - barsSinceLow) / length) * 100.0;
      }
    }
    if (out === 'up') return up;
    if (out === 'down') return dn;
    const osc = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(up[i]) && !Number.isNaN(dn[i])) osc[i] = up[i] - dn[i];
    }
    return osc;
  }
  if (ind === 'ICHIMOKU') {
    const tenkanLen = posInt(params, 'tenkan', 9);
    const kijunLen = posInt(params, 'kijun', 26);
    const senkouLen = posInt(params, 'senkou', 52);
    const tMax = rollingMax(high, tenkanLen);
    const tMin = rollingMin(low, tenkanLen);
    const tenkan = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(tMax[i]) && !Number.isNaN(tMin[i])) {
        tenkan[i] = (tMax[i] + tMin[i]) / 2.0;
      }
    }
    if (out === 'tenkan' || out === 'value') return tenkan;
    const kMax = rollingMax(high, kijunLen);
    const kMin = rollingMin(low, kijunLen);
    const kijun = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(kMax[i]) && !Number.isNaN(kMin[i])) {
        kijun[i] = (kMax[i] + kMin[i]) / 2.0;
      }
    }
    if (out === 'kijun') return kijun;
    if (out === 'senkou_a') {
      const spanA = makeNanArray(n);
      for (let i = 0; i < n; i++) {
        if (!Number.isNaN(tenkan[i]) && !Number.isNaN(kijun[i])) {
          spanA[i] = (tenkan[i] + kijun[i]) / 2.0;
        }
      }
      return shiftSeries(spanA, kijunLen);
    }
    const sMax = rollingMax(high, senkouLen);
    const sMin = rollingMin(low, senkouLen);
    const spanB = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(sMax[i]) && !Number.isNaN(sMin[i])) {
        spanB[i] = (sMax[i] + sMin[i]) / 2.0;
      }
    }
    return shiftSeries(spanB, kijunLen);
  }
  if (ind === 'LINREG_SLOPE') {
    const length = posInt(params, 'length', 20);
    if (length === 1) return new Float64Array(n);
    const res = makeNanArray(n);
    if (n >= length) {
      const xMean = (length - 1) / 2.0;
      let denom = 0;
      for (let j = 0; j < length; j++) {
        const xc = j - xMean;
        denom += xc * xc;
      }
      for (let i = length - 1; i < n; i++) {
        let dot = 0;
        for (let j = 0; j < length; j++) {
          dot += close[i - length + 1 + j] * (j - xMean);
        }
        res[i] = dot / denom;
      }
    }
    return res;
  }

  // 5. Momentum & Oscillators
  if (ind === 'RSI') {
    return rsiSeries(close, posInt(params, 'length', 14));
  }
  if (ind === 'STOCH') {
    const kLen = posInt(params, 'k', 14);
    const dLen = posInt(params, 'd', 3);
    const smoothK = posInt(params, 'smooth_k', 3);
    const ll = rollingMin(low, kLen);
    const hh = rollingMax(high, kLen);
    const rawK = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(ll[i]) || Number.isNaN(hh[i])) continue;
      const den = hh[i] - ll[i];
      rawK[i] = den === 0 ? 50.0 : (100.0 * (close[i] - ll[i])) / den;
    }
    const stochK = rollingMean(rawK, smoothK);
    if (out === 'k' || out === 'value') return stochK;
    return rollingMean(stochK, dLen);
  }
  if (ind === 'STOCH_RSI') {
    const length = posInt(params, 'length', 14);
    const kSmooth = posInt(params, 'k', 3);
    const dSmooth = posInt(params, 'd', 3);
    const rsi = rsiSeries(close, length);
    const rMin = rollingMin(rsi, length);
    const rMax = rollingMax(rsi, length);
    const num = makeNanArray(n);
    const den = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(rsi[i]) && !Number.isNaN(rMin[i]) && !Number.isNaN(rMax[i])) {
        num[i] = 100.0 * (rsi[i] - rMin[i]);
        den[i] = rMax[i] - rMin[i];
      }
    }
    const rawSr = safeRatio(num, den, 50.0);
    const srK = rollingMean(rawSr, kSmooth);
    if (out === 'k' || out === 'value') return srK;
    return rollingMean(srK, dSmooth);
  }
  if (ind === 'MACD') {
    const fast = posInt(params, 'fast', 12);
    const slow = posInt(params, 'slow', 26);
    const signal = posInt(params, 'signal', 9);
    const eFast = emaSeries(close, fast);
    const eSlow = emaSeries(close, slow);
    const macdLine = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(eFast[i]) && !Number.isNaN(eSlow[i])) {
        macdLine[i] = eFast[i] - eSlow[i];
      }
    }
    if (out === 'macd' || out === 'value') return macdLine;
    const sigLine = emaSeries(macdLine, signal);
    if (out === 'signal') return sigLine;
    const hist = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(macdLine[i]) && !Number.isNaN(sigLine[i])) {
        hist[i] = macdLine[i] - sigLine[i];
      }
    }
    return hist;
  }
  if (ind === 'CCI') {
    const length = posInt(params, 'length', 20);
    const tp = new Float64Array(n);
    for (let i = 0; i < n; i++) tp[i] = (high[i] + low[i] + close[i]) / 3.0;
    const cci = makeNanArray(n);
    if (n >= length) {
      for (let i = length - 1; i < n; i++) {
        let sum = 0;
        for (let j = i - length + 1; j <= i; j++) sum += tp[j];
        const mean = sum / length;
        let madSum = 0;
        for (let j = i - length + 1; j <= i; j++) madSum += Math.abs(tp[j] - mean);
        const denom = 0.015 * (madSum / length);
        cci[i] = denom > 1e-12 ? (tp[i] - mean) / denom : 0.0;
      }
    }
    return cci;
  }
  if (ind === 'WILLR') {
    const length = posInt(params, 'length', 14);
    const hh = rollingMax(high, length);
    const ll = rollingMin(low, length);
    const num = makeNanArray(n);
    const den = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(hh[i]) && !Number.isNaN(ll[i])) {
        num[i] = -100.0 * (hh[i] - close[i]);
        den[i] = hh[i] - ll[i];
      }
    }
    return safeRatio(num, den, -50.0);
  }
  if (ind === 'MOM') {
    const prev = shiftSeries(close, posInt(params, 'length', 10));
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(prev[i])) res[i] = close[i] - prev[i];
    }
    return res;
  }
  if (ind === 'AO') {
    const mp = new Float64Array(n);
    for (let i = 0; i < n; i++) mp[i] = (high[i] + low[i]) / 2.0;
    const s5 = rollingMean(mp, 5);
    const s34 = rollingMean(mp, 34);
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(s5[i]) && !Number.isNaN(s34[i])) res[i] = s5[i] - s34[i];
    }
    return res;
  }

  // 6. Volatility & Standard Deviation Bands
  if (ind === 'BBANDS') {
    const length = posInt(params, 'length', 20);
    const stdMult = posFloat(params, 'std', 2.0);
    const mid = rollingMean(close, length);
    if (out === 'middle' || out === 'value') return mid;
    const stdev = rollingStdDdof0(close, length);
    const upper = makeNanArray(n);
    const lower = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(mid[i]) && !Number.isNaN(stdev[i])) {
        upper[i] = mid[i] + stdMult * stdev[i];
        lower[i] = mid[i] - stdMult * stdev[i];
      }
    }
    if (out === 'upper') return upper;
    if (out === 'lower') return lower;
    if (out === 'width_pct') {
      const num = makeNanArray(n);
      for (let i = 0; i < n; i++) {
        if (!Number.isNaN(upper[i]) && !Number.isNaN(lower[i])) {
          num[i] = (upper[i] - lower[i]) * 100.0;
        }
      }
      return safeRatio(num, mid, 0.0);
    }
    const num = makeNanArray(n);
    const den = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(upper[i]) && !Number.isNaN(lower[i])) {
        num[i] = close[i] - lower[i];
        den[i] = upper[i] - lower[i];
      }
    }
    return safeRatio(num, den, 0.5);
  }
  if (ind === 'PRICE_STD_BAND') {
    const length = posInt(params, 'length', 20);
    const mult = params.mult !== undefined ? Number(params.mult) : 2.0;
    const mid = rollingMean(close, length);
    const stdev = rollingStdDdof0(close, length);
    const res = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(mid[i]) && !Number.isNaN(stdev[i])) {
        res[i] = mid[i] + mult * stdev[i];
      }
    }
    return res;
  }
  if (ind === 'KELTNER') {
    const length = posInt(params, 'length', 20);
    const mult = posFloat(params, 'mult', 2.0);
    const mid = emaSeries(close, length);
    if (out === 'middle' || out === 'value') return mid;
    const atr = atrSeries(high, low, close, length);
    const res = makeNanArray(n);
    const sign = out === 'upper' ? 1.0 : -1.0;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(mid[i]) && !Number.isNaN(atr[i])) {
        res[i] = mid[i] + sign * mult * atr[i];
      }
    }
    return res;
  }
  if (ind === 'DONCHIAN') {
    const length = posInt(params, 'length', 20);
    const upper = rollingMax(high, length);
    if (out === 'upper') return upper;
    const lower = rollingMin(low, length);
    if (out === 'lower') return lower;
    const mid = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(upper[i]) && !Number.isNaN(lower[i])) {
        mid[i] = (upper[i] + lower[i]) / 2.0;
      }
    }
    return mid;
  }
  if (ind === 'ATR') {
    return atrSeries(high, low, close, posInt(params, 'length', 14));
  }
  if (ind === 'NATR') {
    const atr = atrSeries(high, low, close, posInt(params, 'length', 14));
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(atr[i])) num[i] = atr[i] * 100.0;
    }
    return safeRatio(num, close, 0.0);
  }
  if (ind === 'HIST_VOL') {
    const length = posInt(params, 'length', 20);
    const logRet = makeNanArray(n);
    for (let i = 1; i < n; i++) {
      if (close[i] > 0 && close[i - 1] > 0) {
        logRet[i] = Math.log(close[i] / close[i - 1]);
      }
    }
    const std = rollingStdDdof0(logRet, length);
    const ann = Math.sqrt(365.0) * 100.0;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(std[i])) std[i] *= ann;
    }
    return std;
  }

  // 7. Volume & Liquidity
  if (ind === 'QUOTE_VOLUME') {
    const res = new Float64Array(n);
    for (let i = 0; i < n; i++) res[i] = close[i] * volume[i];
    return res;
  }
  if (ind === 'SMA_VOL') return rollingMean(volume, posInt(params, 'length', 20));
  if (ind === 'EMA_VOL') return emaSeries(volume, posInt(params, 'length', 20));
  if (ind === 'RVOL') {
    const smaV = rollingMean(volume, posInt(params, 'length', 20));
    return safeRatio(volume, smaV, 1.0);
  }
  if (ind === 'VOL_CHANGE_PCT') {
    const prevV = shiftSeries(volume, posInt(params, 'length', 1));
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(prevV[i])) num[i] = (volume[i] - prevV[i]) * 100.0;
    }
    return safeRatio(num, prevV, 0.0);
  }

  // 8. Smart Money & Accumulation
  if (ind === 'OBV' || ind === 'OBV_EMA') {
    const obv = new Float64Array(n);
    let acc = 0;
    for (let i = 1; i < n; i++) {
      const d = close[i] - close[i - 1];
      if (d > 0) acc += volume[i];
      else if (d < 0) acc -= volume[i];
      obv[i] = acc;
    }
    if (ind === 'OBV') return obv;
    return emaSeries(obv, posInt(params, 'length', 20));
  }
  if (ind === 'MFI') {
    const length = posInt(params, 'length', 14);
    const tp = new Float64Array(n);
    for (let i = 0; i < n; i++) tp[i] = (high[i] + low[i] + close[i]) / 3.0;
    const posMf = makeNanArray(n);
    const negMf = makeNanArray(n);
    for (let i = 1; i < n; i++) {
      const d = tp[i] - tp[i - 1];
      const mf = tp[i] * volume[i];
      posMf[i] = d > 0 ? mf : 0.0;
      negMf[i] = d < 0 ? mf : 0.0;
    }
    const posSum = rollingSum(posMf, length);
    const negSum = rollingSum(negMf, length);
    const num = makeNanArray(n);
    const den = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(posSum[i]) && !Number.isNaN(negSum[i])) {
        num[i] = 100.0 * posSum[i];
        den[i] = posSum[i] + negSum[i];
      }
    }
    return safeRatio(num, den, 50.0);
  }
  if (ind === 'CMF' || ind === 'ADL') {
    const num = new Float64Array(n);
    const den = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      num[i] = close[i] - low[i] - (high[i] - close[i]);
      den[i] = high[i] - low[i];
    }
    const mfm = safeRatio(num, den, 0.0);
    const mfv = new Float64Array(n);
    for (let i = 0; i < n; i++) mfv[i] = mfm[i] * volume[i];
    if (ind === 'ADL') {
      const adl = new Float64Array(n);
      let acc = 0;
      for (let i = 0; i < n; i++) {
        acc += mfv[i];
        adl[i] = acc;
      }
      return adl;
    }
    const length = posInt(params, 'length', 20);
    return safeRatio(rollingSum(mfv, length), rollingSum(volume, length), 0.0);
  }
  if (ind === 'EFI') {
    const length = posInt(params, 'length', 13);
    const cd = diffSeries(close);
    const rawForce = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(cd[i])) rawForce[i] = cd[i] * volume[i];
    }
    return emaSeries(rawForce, length);
  }
  if (ind === 'VWAP_DIST_PCT') {
    const length = posInt(params, 'length', 20);
    const vwap = computeIndicatorSeries(cols, {
      indicator: 'VWAP_ROLLING',
      output: 'value',
      params: { length },
    });
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(vwap[i])) num[i] = (close[i] - vwap[i]) * 100.0;
    }
    return safeRatio(num, vwap, 0.0);
  }

  // 9. Quant & Risk Ratios
  if (ind === 'ZSCORE') {
    const length = posInt(params, 'length', 20);
    const mean = rollingMean(close, length);
    const stdev = rollingStdDdof0(close, length);
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(mean[i])) num[i] = close[i] - mean[i];
    }
    return safeRatio(num, stdev, 0.0);
  }
  if (ind === 'ROLLING_SHARPE') {
    const length = posInt(params, 'length', 30);
    const ret = pctChangeSeries(close);
    const meanR = rollingMean(ret, length);
    const stdR = rollingStdDdof0(ret, length);
    const ann = Math.sqrt(365.0);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(meanR[i])) meanR[i] *= ann;
    }
    return safeRatio(meanR, stdR, 0.0);
  }
  if (ind === 'ROLLING_SORTINO') {
    const length = posInt(params, 'length', 30);
    const ret = pctChangeSeries(close);
    const meanR = rollingMean(ret, length);
    const downSq = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(ret[i])) {
        const cl = ret[i] < 0 ? ret[i] : 0;
        downSq[i] = cl * cl;
      }
    }
    const downMean = rollingMean(downSq, length);
    const downDev = makeNanArray(n);
    const ann = Math.sqrt(365.0);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(meanR[i])) meanR[i] *= ann;
      if (!Number.isNaN(downMean[i])) downDev[i] = Math.sqrt(downMean[i]);
    }
    return safeRatio(meanR, downDev, 0.0);
  }
  if (ind === 'ROLLING_DRAWDOWN_PCT') {
    const length = posInt(params, 'length', 50);
    const peak = rollingMax(close, length);
    const num = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(peak[i])) num[i] = (close[i] - peak[i]) * 100.0;
    }
    return safeRatio(num, peak, 0.0);
  }
  if (ind === 'KAUFMAN_ER') {
    const length = posInt(params, 'length', 10);
    const prev = shiftSeries(close, length);
    const dir = makeNanArray(n);
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(prev[i])) dir[i] = Math.abs(close[i] - prev[i]);
    }
    const absDiff = makeNanArray(n);
    for (let i = 1; i < n; i++) absDiff[i] = Math.abs(close[i] - close[i - 1]);
    const vol = rollingSum(absDiff, length);
    return safeRatio(dir, vol, 0.0);
  }

  // 10. Candlestick Patterns (1.0 / 0.0)
  const pat = new Float64Array(n);
  if (ind === 'PAT_GREEN_CANDLE') {
    for (let i = 0; i < n; i++) pat[i] = close[i] > open[i] ? 1.0 : 0.0;
    return pat;
  }
  if (ind === 'PAT_RED_CANDLE') {
    for (let i = 0; i < n; i++) pat[i] = close[i] < open[i] ? 1.0 : 0.0;
    return pat;
  }
  if (ind === 'PAT_HH_HL') {
    for (let i = 1; i < n; i++) {
      pat[i] = high[i] > high[i - 1] && low[i] > low[i - 1] ? 1.0 : 0.0;
    }
    return pat;
  }
  if (ind === 'PAT_DOJI') {
    for (let i = 0; i < n; i++) {
      const rng = high[i] - low[i];
      const body = Math.abs(close[i] - open[i]);
      pat[i] = rng > 0 && body <= 0.1 * rng ? 1.0 : 0.0;
    }
    return pat;
  }
  if (ind === 'PAT_HAMMER') {
    for (let i = 0; i < n; i++) {
      const rng = high[i] - low[i];
      const body = Math.abs(close[i] - open[i]);
      const effBody = Math.max(body, rng * 0.05);
      const upperW = high[i] - Math.max(open[i], close[i]);
      const lowerW = Math.min(open[i], close[i]) - low[i];
      pat[i] = rng > 0 && lowerW >= 2.0 * effBody && upperW <= 0.5 * effBody ? 1.0 : 0.0;
    }
    return pat;
  }
  if (ind === 'PAT_SHOOTING_STAR') {
    for (let i = 0; i < n; i++) {
      const rng = high[i] - low[i];
      const body = Math.abs(close[i] - open[i]);
      const effBody = Math.max(body, rng * 0.05);
      const upperW = high[i] - Math.max(open[i], close[i]);
      const lowerW = Math.min(open[i], close[i]) - low[i];
      pat[i] = rng > 0 && upperW >= 2.0 * effBody && lowerW <= 0.5 * effBody ? 1.0 : 0.0;
    }
    return pat;
  }
  if (ind === 'PAT_BULL_ENGULF') {
    for (let i = 1; i < n; i++) {
      pat[i] =
        close[i - 1] < open[i - 1] &&
        close[i] > open[i] &&
        open[i] <= close[i - 1] &&
        close[i] >= open[i - 1]
          ? 1.0
          : 0.0;
    }
    return pat;
  }
  if (ind === 'PAT_BEAR_ENGULF') {
    for (let i = 1; i < n; i++) {
      pat[i] =
        close[i - 1] > open[i - 1] &&
        close[i] < open[i] &&
        open[i] >= close[i - 1] &&
        close[i] <= open[i - 1]
          ? 1.0
          : 0.0;
    }
    return pat;
  }

  throw new Error(`Unsupported indicator '${ind}'`);
}
