import { sanitizeIndicatorSpec } from '../data/indicatorCatalog';
import {
  BacktestRequestPayload,
  LogicMode,
  MarketRiskDraft,
  RuleConditionPayload,
  RuleRowDraft,
} from '../types/backtest';

export function makeRuleId(): string {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function serializeRule(row: RuleRowDraft, labelPrefix: string): RuleConditionPayload {
  if (!row.left) {
    throw new Error(
      `${labelPrefix}: Pilih metrik terlebih dahulu pada kotak "Ratio" di sebelah kiri.`
    );
  }
  const cleanLeft = sanitizeIndicatorSpec(row.left);

  if (row.rightMode === 'value') {
    const num = Number(row.rightValue);
    if (row.rightValue.trim() === '' || !Number.isFinite(num) || Math.abs(num) > 1e12) {
      throw new Error(`${labelPrefix}: Nilai angka pembanding wajib berupa angka valid.`);
    }
    return {
      left: cleanLeft,
      operator: row.operator,
      right: {
        type: 'value',
        value: num,
      },
    };
  }

  const mult = Number(row.rightMultiplier);
  if (
    row.rightMultiplier.trim() === '' ||
    !Number.isFinite(mult) ||
    mult <= 0 ||
    mult > 1000
  ) {
    throw new Error(`${labelPrefix}: Pengali rasio harus berada di antara 0 dan 1000.`);
  }

  if (!row.rightIndicator) {
    throw new Error(
      `${labelPrefix}: Pilih metrik pembanding pada kotak "Ratio" di sebelah kanan.`
    );
  }

  const cleanRight = sanitizeIndicatorSpec(row.rightIndicator);
  return {
    left: cleanLeft,
    operator: row.operator,
    right: {
      type: 'indicator',
      multiplier: mult,
      indicator: cleanRight.indicator,
      output: cleanRight.output,
      params: cleanRight.params,
    },
  };
}

export function buildValidatedBacktestPayload(
  market: MarketRiskDraft,
  rulesLogic: LogicMode,
  rules: RuleRowDraft[]
): BacktestRequestPayload {
  const symbol = market.symbol.trim().toUpperCase();
  if (!symbol || !/^[A-Z0-9]{2,24}$/.test(symbol)) {
    throw new Error('Simbol pair wajib alfanumerik (contoh: BTCUSDT).');
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(market.startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(market.endDate)
  ) {
    throw new Error('Tanggal mulai dan selesai wajib berformat YYYY-MM-DD.');
  }
  if (market.endDate <= market.startDate) {
    throw new Error('End Date harus lebih besar (setelah) Start Date.');
  }

  const initialCapital = Number(market.initialCapital);
  if (!Number.isFinite(initialCapital) || initialCapital <= 0 || initialCapital > 1e12) {
    throw new Error('Modal Awal harus lebih dari 0.');
  }

  const positionSizePct = Number(market.positionSizePct);
  if (!Number.isFinite(positionSizePct) || positionSizePct < 1 || positionSizePct > 100) {
    throw new Error('Ukuran Posisi harus berada di rentang 1% hingga 100%.');
  }

  const feePct = Number(market.feePct);
  if (!Number.isFinite(feePct) || feePct < 0 || feePct >= 100) {
    throw new Error('Trading Fee harus berada di rentang 0% hingga <100%.');
  }

  const slippagePct = Number(market.slippagePct);
  if (!Number.isFinite(slippagePct) || slippagePct < 0 || slippagePct >= 100) {
    throw new Error('Slippage harus berada di rentang 0% hingga <100%.');
  }

  let stopLossPct: number | null = null;
  if (market.stopLossEnabled && market.stopLossPct.trim() !== '') {
    const sl = Number(market.stopLossPct);
    if (!Number.isFinite(sl) || sl <= 0 || sl >= 100) {
      throw new Error(
        'Stop Loss harus lebih besar dari 0% dan kurang dari 100% (atau matikan toggle).'
      );
    }
    stopLossPct = sl;
  }

  let takeProfitPct: number | null = null;
  if (market.takeProfitEnabled && market.takeProfitPct.trim() !== '') {
    const tp = Number(market.takeProfitPct);
    if (!Number.isFinite(tp) || tp <= 0 || tp > 100000) {
      throw new Error('Take Profit harus lebih besar dari 0% (atau matikan toggle).');
    }
    takeProfitPct = tp;
  }

  let maxHoldBars: number | null = null;
  if (market.maxHoldBars.trim() !== '') {
    const mh = Number(market.maxHoldBars);
    if (!Number.isFinite(mh) || !Number.isInteger(mh) || mh < 1 || mh > 5000) {
      throw new Error('Max Hold Bars wajib berupa bilangan bulat antara 1 dan 5000.');
    }
    maxHoldBars = mh;
  }

  if (rules.length === 0) {
    throw new Error('Rules wajib memiliki minimal 1 baris aturan.');
  }

  return {
    symbol,
    timeframe: market.timeframe,
    start_date: market.startDate,
    end_date: market.endDate,
    initial_capital: initialCapital,
    position_size_pct: positionSizePct,
    fee_pct: feePct,
    slippage_pct: slippagePct,
    stop_loss_pct: stopLossPct,
    take_profit_pct: takeProfitPct,
    exit_mode: market.exitMode,
    max_hold_bars: maxHoldBars,
    entry_logic: rulesLogic,
    entry_rules: rules.map((r, idx) => serializeRule(r, `Rule #${idx + 1}`)),
    exit_logic: 'AND',
    exit_rules: [],
  };
}
