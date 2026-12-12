import { computeIndicatorSeries } from './indicators';
import {
  BacktestMetrics,
  BacktestRequest,
  BacktestResponse,
  CandleItem,
  EquityPoint,
  ExitReasonLiteral,
  IndicatorSpec,
  LogicLiteral,
  OhlcvColumns,
  RuleCondition,
  TradeRecord,
  ValidationError,
} from './schemas';

const MIN_WARMUP_CANDLES = 250;
const WARMUP_SAFETY_BUFFER = 50;

function specLookback(spec: IndicatorSpec): number {
  const ind = spec.indicator;
  const p = spec.params;
  if (
    ind === 'OPEN' ||
    ind === 'HIGH' ||
    ind === 'LOW' ||
    ind === 'CLOSE' ||
    ind === 'TYPICAL_PRICE' ||
    ind === 'MEDIAN_PRICE' ||
    ind === 'CANDLE_BODY_PCT' ||
    ind === 'UPPER_WICK_PCT' ||
    ind === 'LOWER_WICK_PCT' ||
    ind === 'VOLUME' ||
    ind === 'QUOTE_VOLUME' ||
    ind === 'OBV' ||
    ind === 'ADL' ||
    ind === 'PAT_GREEN_CANDLE' ||
    ind === 'PAT_RED_CANDLE' ||
    ind === 'PAT_DOJI' ||
    ind === 'PAT_HAMMER' ||
    ind === 'PAT_SHOOTING_STAR'
  ) {
    return 1;
  }
  if (ind === 'PAT_HH_HL' || ind === 'PAT_BULL_ENGULF' || ind === 'PAT_BEAR_ENGULF') {
    return 2;
  }
  if (ind === 'AO') return 34;
  if (ind === 'MACD') {
    const fast = Math.max(1, Math.trunc(p.fast ?? 12));
    const slow = Math.max(1, Math.trunc(p.slow ?? 26));
    const sig = Math.max(1, Math.trunc(p.signal ?? 9));
    return Math.max(fast, slow) + sig;
  }
  if (ind === 'STOCH') {
    const k = Math.max(1, Math.trunc(p.k ?? 14));
    const sk = Math.max(1, Math.trunc(p.smooth_k ?? 3));
    const d = Math.max(1, Math.trunc(p.d ?? 3));
    return k + sk + d;
  }
  if (ind === 'STOCH_RSI') {
    const len = Math.max(1, Math.trunc(p.length ?? 14));
    const k = Math.max(1, Math.trunc(p.k ?? 3));
    const d = Math.max(1, Math.trunc(p.d ?? 3));
    return len * 2 + k + d;
  }
  if (ind === 'ICHIMOKU') {
    const tenkan = Math.max(1, Math.trunc(p.tenkan ?? 9));
    const kijun = Math.max(1, Math.trunc(p.kijun ?? 26));
    const senkou = Math.max(1, Math.trunc(p.senkou ?? 52));
    return Math.max(tenkan, kijun, senkou) + kijun;
  }
  const length = Math.max(1, Math.trunc(p.length ?? 20));
  if (ind === 'HMA') return length + Math.max(1, Math.floor(Math.sqrt(length)));
  if (ind === 'DEMA' || ind === 'ADX') return length * 2;
  if (ind === 'TEMA') return length * 3;
  if (
    ind === 'PREV_CLOSE' ||
    ind === 'PRICE_CHANGE_PCT' ||
    ind === 'ROC' ||
    ind === 'MOM' ||
    ind === 'HIST_VOL' ||
    ind === 'VOL_CHANGE_PCT' ||
    ind === 'MFI' ||
    ind === 'EFI' ||
    ind === 'ROLLING_SHARPE' ||
    ind === 'ROLLING_SORTINO' ||
    ind === 'KAUFMAN_ER' ||
    ind === 'AROON'
  ) {
    return length + 1;
  }
  return length;
}

export function computeRequiredWarmup(req: BacktestRequest): number {
  let maxPeriod = 1;
  const activeRules =
    req.exit_mode === 'custom_rules'
      ? [...req.entry_rules, ...req.exit_rules]
      : req.entry_rules;

  for (const rule of activeRules) {
    maxPeriod = Math.max(maxPeriod, specLookback(rule.left));
    if (rule.right.type === 'indicator' && rule.right.indicator !== null) {
      maxPeriod = Math.max(
        maxPeriod,
        specLookback({
          indicator: rule.right.indicator,
          output: rule.right.output,
          params: rule.right.params,
        })
      );
    }
  }
  return Math.max(MIN_WARMUP_CANDLES, maxPeriod + WARMUP_SAFETY_BUFFER);
}

function isClose(a: number, b: number, rtol = 1e-5, atol = 1e-6): boolean {
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return Math.abs(a - b) <= atol + rtol * Math.abs(b);
}

function evaluateCondition(cols: OhlcvColumns, rule: RuleCondition): Uint8Array {
  const n = cols.close.length;
  const left = computeIndicatorSeries(cols, rule.left);
  let right: Float64Array;

  if (rule.right.type === 'value') {
    right = new Float64Array(n);
    right.fill(rule.right.value ?? 0);
  } else {
    const rawRight = computeIndicatorSeries(cols, {
      indicator: rule.right.indicator!,
      output: rule.right.output,
      params: rule.right.params,
    });
    const mult = rule.right.multiplier;
    if (mult === 1) {
      right = rawRight;
    } else {
      right = new Float64Array(n);
      for (let i = 0; i < n; i++) right[i] = rawRight[i] * mult;
    }
  }

  const out = new Uint8Array(n);
  const op = rule.operator;

  for (let i = 0; i < n; i++) {
    const l = left[i];
    const r = right[i];
    if (Number.isNaN(l) || Number.isNaN(r)) continue;

    if (op === '>') out[i] = l > r ? 1 : 0;
    else if (op === '>=') out[i] = l >= r ? 1 : 0;
    else if (op === '<') out[i] = l < r ? 1 : 0;
    else if (op === '<=') out[i] = l <= r ? 1 : 0;
    else if (op === '==') out[i] = isClose(l, r) ? 1 : 0;
    else if (op === 'crosses_above') {
      if (i === 0) continue;
      const lp = left[i - 1];
      const rp = right[i - 1];
      if (!Number.isNaN(lp) && !Number.isNaN(rp) && l > r && lp <= rp) out[i] = 1;
    } else if (op === 'crosses_below') {
      if (i === 0) continue;
      const lp = left[i - 1];
      const rp = right[i - 1];
      if (!Number.isNaN(lp) && !Number.isNaN(rp) && l < r && lp >= rp) out[i] = 1;
    }
  }
  return out;
}

export function evaluateRules(
  cols: OhlcvColumns,
  rules: RuleCondition[],
  logic: LogicLiteral
): Uint8Array {
  const n = cols.close.length;
  if (rules.length === 0) return new Uint8Array(n);
  const acc = evaluateCondition(cols, rules[0]);
  for (let r = 1; r < rules.length; r++) {
    const cur = evaluateCondition(cols, rules[r]);
    if (logic === 'AND') {
      for (let i = 0; i < n; i++) acc[i] = acc[i] & cur[i];
    } else {
      for (let i = 0; i < n; i++) acc[i] = acc[i] | cur[i];
    }
  }
  return acc;
}

interface OpenPosition {
  entryBarIdx: number;
  entryTime: number;
  entryPrice: number;
  quantity: number;
  allocatedCash: number;
}

function closeTrade(
  pos: OpenPosition,
  exitBarIdx: number,
  exitTime: number,
  exitPrice: number,
  feeRate: number,
  reason: ExitReasonLiteral
): { netProceeds: number; record: TradeRecord } {
  const netProceeds = pos.quantity * exitPrice * (1.0 - feeRate);
  const pnlAmount = netProceeds - pos.allocatedCash;
  const pnlPct = pos.allocatedCash > 0 ? (pnlAmount / pos.allocatedCash) * 100.0 : 0.0;
  return {
    netProceeds,
    record: {
      entry_time: pos.entryTime,
      exit_time: exitTime,
      entry_price: pos.entryPrice,
      exit_price: exitPrice,
      quantity: pos.quantity,
      pnl_amount: pnlAmount,
      pnl_pct: pnlPct,
      duration_bars: exitBarIdx - pos.entryBarIdx,
      exit_reason: reason,
    },
  };
}

export function runBacktest(cols: OhlcvColumns, req: BacktestRequest): BacktestResponse {
  const totalLen = cols.close.length;
  if (totalLen === 0) {
    throw new ValidationError('OHLCV dataset is empty');
  }

  const fullEntrySig = evaluateRules(cols, req.entry_rules, req.entry_logic);
  let fullExitSig: Uint8Array;
  if (req.exit_mode === 'rule_false') {
    fullExitSig = new Uint8Array(totalLen);
    for (let i = 0; i < totalLen; i++) fullExitSig[i] = fullEntrySig[i] ? 0 : 1;
  } else if (req.exit_mode === 'risk_or_time') {
    fullExitSig = new Uint8Array(totalLen);
  } else {
    fullExitSig = evaluateRules(cols, req.exit_rules, req.exit_logic);
  }

  const activeIndices: number[] = [];
  for (let i = 0; i < totalLen; i++) {
    if (cols.isWarmup[i] === 0) activeIndices.push(i);
  }
  const nBars = activeIndices.length;
  if (nBars === 0) {
    throw new ValidationError('No active market candles available in the requested date range');
  }

  const initialCapital = req.initial_capital;
  let cash = initialCapital;
  const posFrac = req.position_size_pct / 100.0;
  const feeRate = req.fee_pct / 100.0;
  const slipRate = req.slippage_pct / 100.0;
  const slFrac = req.stop_loss_pct !== null ? req.stop_loss_pct / 100.0 : null;
  const tpFrac = req.take_profit_pct !== null ? req.take_profit_pct / 100.0 : null;
  const maxHold = req.max_hold_bars;

  let position: OpenPosition | null = null;
  let pendingEntry = false;
  let pendingRuleExit = false;

  const trades: TradeRecord[] = [];
  const candles: CandleItem[] = new Array(nBars);
  const equityCurve: EquityPoint[] = new Array(nBars);
  const firstOpen = cols.open[activeIndices[0]];
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0.0;

  for (let i = 0; i < nBars; i++) {
    const rawIdx = activeIndices[i];
    const tSec = Math.floor(cols.timestampMs[rawIdx] / 1000);
    const oPrice = cols.open[rawIdx];
    const hPrice = cols.high[rawIdx];
    const lPrice = cols.low[rawIdx];
    const cPrice = cols.close[rawIdx];
    const vVal = cols.volume[rawIdx];

    // 1. Execute scheduled orders at Open[i]
    if (position !== null && pendingRuleExit) {
      const exitFill = oPrice * (1.0 - slipRate);
      const { netProceeds, record } = closeTrade(
        position,
        i,
        tSec,
        exitFill,
        feeRate,
        'rule'
      );
      cash += netProceeds;
      trades.push(record);
      position = null;
      pendingRuleExit = false;
    }

    if (position === null && pendingEntry) {
      const entryFill = oPrice * (1.0 + slipRate);
      const allocated = cash * posFrac;
      if (allocated > 0 && entryFill > 0) {
        cash -= allocated;
        const qty = (allocated * (1.0 - feeRate)) / entryFill;
        position = {
          entryBarIdx: i,
          entryTime: tSec,
          entryPrice: entryFill,
          quantity: qty,
          allocatedCash: allocated,
        };
      }
      pendingEntry = false;
    }

    // 2. Intrabar Stop Loss & Take Profit check
    if (position !== null) {
      const slTrigger = slFrac !== null ? position.entryPrice * (1.0 - slFrac) : null;
      const tpTrigger = tpFrac !== null ? position.entryPrice * (1.0 + tpFrac) : null;
      const isEntryBar = i === position.entryBarIdx;

      if (!isEntryBar && slTrigger !== null && oPrice <= slTrigger) {
        const exitFill = oPrice * (1.0 - slipRate);
        const { netProceeds, record } = closeTrade(
          position,
          i,
          tSec,
          exitFill,
          feeRate,
          'stop_loss'
        );
        cash += netProceeds;
        trades.push(record);
        position = null;
        pendingRuleExit = false;
      } else if (!isEntryBar && tpTrigger !== null && oPrice >= tpTrigger) {
        const { netProceeds, record } = closeTrade(
          position,
          i,
          tSec,
          oPrice,
          feeRate,
          'take_profit'
        );
        cash += netProceeds;
        trades.push(record);
        position = null;
        pendingRuleExit = false;
      } else {
        let slHit = false;
        if (slTrigger !== null) {
          slHit =
            isEntryBar && slTrigger >= oPrice
              ? lPrice < oPrice
              : lPrice <= slTrigger;
        }
        const tpHit = tpTrigger !== null && hPrice >= tpTrigger;

        // Conservative intrabar priority: SL executes before TP
        if (slHit && slTrigger !== null) {
          const exitFill = slTrigger * (1.0 - slipRate);
          const { netProceeds, record } = closeTrade(
            position,
            i,
            tSec,
            exitFill,
            feeRate,
            'stop_loss'
          );
          cash += netProceeds;
          trades.push(record);
          position = null;
          pendingRuleExit = false;
        } else if (tpHit && tpTrigger !== null) {
          const { netProceeds, record } = closeTrade(
            position,
            i,
            tSec,
            tpTrigger,
            feeRate,
            'take_profit'
          );
          cash += netProceeds;
          trades.push(record);
          position = null;
          pendingRuleExit = false;
        }
      }
    }

    // 3. Candle Close: forced close on final bar OR schedule signals for Open[i+1]
    if (i === nBars - 1) {
      if (position !== null) {
        const exitFill = cPrice * (1.0 - slipRate);
        const { netProceeds, record } = closeTrade(
          position,
          i,
          tSec,
          exitFill,
          feeRate,
          'end_of_period'
        );
        cash += netProceeds;
        trades.push(record);
        position = null;
        pendingRuleExit = false;
      }
    } else if (position !== null) {
      const maxHoldReached =
        maxHold !== null && i - position.entryBarIdx + 1 >= maxHold;
      if (fullExitSig[rawIdx] === 1 || maxHoldReached) {
        pendingRuleExit = true;
      }
    } else if (fullEntrySig[rawIdx] === 1) {
      pendingEntry = true;
    }

    const eq = cash + (position !== null ? position.quantity * cPrice : 0.0);
    if (eq > peakEquity) peakEquity = eq;
    if (peakEquity > 0) {
      const dd = ((peakEquity - eq) / peakEquity) * 100.0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    }

    const bhEq = firstOpen > 0 ? initialCapital * (cPrice / firstOpen) : initialCapital;
    candles[i] = {
      time: tSec,
      open: oPrice,
      high: hPrice,
      low: lPrice,
      close: cPrice,
      volume: vVal,
    };
    equityCurve[i] = {
      time: tSec,
      equity: eq,
      buy_hold_equity: bhEq,
    };
  }

  const finalEquity = cash;
  const netProfit = finalEquity - initialCapital;
  const totalReturnPct = (netProfit / initialCapital) * 100.0;
  const lastClose = cols.close[activeIndices[nBars - 1]];
  const buyAndHoldReturnPct =
    firstOpen > 0 ? ((lastClose - firstOpen) / firstOpen) * 100.0 : 0.0;

  let winningTrades = 0;
  let losingTrades = 0;
  let winPctSum = 0;
  let lossPctSum = 0;
  let grossProfit = 0;
  let grossLoss = 0;

  for (const t of trades) {
    if (t.pnl_amount > 0) {
      winningTrades++;
      winPctSum += t.pnl_pct;
      grossProfit += t.pnl_amount;
    } else if (t.pnl_amount < 0) {
      losingTrades++;
      lossPctSum += t.pnl_pct;
      grossLoss += Math.abs(t.pnl_amount);
    }
  }

  const totalTrades = trades.length;
  const winRatePct = totalTrades > 0 ? (winningTrades / totalTrades) * 100.0 : 0.0;
  const avgWinPct = winningTrades > 0 ? winPctSum / winningTrades : 0.0;
  const avgLossPct = losingTrades > 0 ? lossPctSum / losingTrades : 0.0;
  const rawPf = grossLoss > 0 ? grossProfit / grossLoss : null;
  const profitFactor = rawPf !== null && Number.isFinite(rawPf) ? rawPf : null;

  const metrics: BacktestMetrics = {
    initial_capital: initialCapital,
    final_equity: finalEquity,
    net_profit: netProfit,
    total_return_pct: totalReturnPct,
    buy_and_hold_return_pct: buyAndHoldReturnPct,
    win_rate_pct: winRatePct,
    max_drawdown_pct: maxDrawdownPct,
    profit_factor: profitFactor,
    total_trades: totalTrades,
    winning_trades: winningTrades,
    losing_trades: losingTrades,
    avg_win_pct: avgWinPct,
    avg_loss_pct: avgLossPct,
  };

  return {
    metrics,
    candles,
    equity_curve: equityCurve,
    trades,
  };
}
