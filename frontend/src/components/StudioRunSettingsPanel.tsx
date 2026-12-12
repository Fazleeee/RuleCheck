import { useEffect, useState } from 'react';
import {
  Calendar,
  Coins,
  LogOut,
  Percent,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  ExitMode,
  MarketRiskDraft,
  SymbolsResponse,
  Timeframe,
} from '../types/backtest';
import { resolveApiUrl } from '../utils/format';

const FALLBACK_SYMBOLS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'LINKUSDT',
  'DOTUSDT',
];

const QUICK_PAIRS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'];
const FALLBACK_TIMEFRAMES: Timeframe[] = ['15m', '1h', '4h', '1d'];

const QUICK_PERIODS: { label: '3M' | '6M' | '1Y' | '2Y'; months: number }[] = [
  { label: '3M', months: 3 },
  { label: '6M', months: 6 },
  { label: '1Y', months: 12 },
  { label: '2Y', months: 24 },
];

export type RunSettingsField =
  | 'symbol'
  | 'dates'
  | 'initialCapital'
  | 'positionSizePct'
  | 'feePct'
  | 'slippagePct'
  | 'stopLossPct'
  | 'takeProfitPct'
  | 'maxHoldBars';

export function computeRunSettingsErrors(
  market: MarketRiskDraft
): Partial<Record<RunSettingsField, string>> {
  const errors: Partial<Record<RunSettingsField, string>> = {};

  const cleanSym = market.symbol.trim().toUpperCase();
  if (!cleanSym || !/^[A-Z0-9]{2,24}$/.test(cleanSym)) {
    errors.symbol = 'Simbol wajib alfanumerik (mis. BTCUSDT).';
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(market.startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(market.endDate)
  ) {
    errors.dates = 'Format tanggal wajib YYYY-MM-DD.';
  } else if (market.endDate <= market.startDate) {
    errors.dates = 'End Date harus setelah Start Date.';
  }

  const cap = Number(market.initialCapital);
  if (!Number.isFinite(cap) || cap <= 0 || cap > 1e12) {
    errors.initialCapital = 'Modal awal harus > $0.';
  }

  const pos = Number(market.positionSizePct);
  if (!Number.isFinite(pos) || pos < 1 || pos > 100) {
    errors.positionSizePct = 'Posisi wajib 1%–100%.';
  }

  const fee = Number(market.feePct);
  if (!Number.isFinite(fee) || fee < 0 || fee >= 100) {
    errors.feePct = 'Fee wajib 0% hingga <100%.';
  }

  const slip = Number(market.slippagePct);
  if (!Number.isFinite(slip) || slip < 0 || slip >= 100) {
    errors.slippagePct = 'Slippage wajib 0% hingga <100%.';
  }

  if (market.stopLossEnabled) {
    const sl = Number(market.stopLossPct);
    if (market.stopLossPct.trim() === '' || !Number.isFinite(sl) || sl <= 0 || sl >= 100) {
      errors.stopLossPct = 'Stop Loss wajib >0% dan <100%.';
    }
  }

  if (market.takeProfitEnabled) {
    const tp = Number(market.takeProfitPct);
    if (market.takeProfitPct.trim() === '' || !Number.isFinite(tp) || tp <= 0 || tp > 100000) {
      errors.takeProfitPct = 'Take Profit wajib >0%.';
    }
  }

  if (market.maxHoldBars.trim() !== '') {
    const mh = Number(market.maxHoldBars);
    if (!Number.isFinite(mh) || !Number.isInteger(mh) || mh < 1 || mh > 5000) {
      errors.maxHoldBars = 'Max Hold Bars wajib bilangan bulat 1–5000.';
    }
  }

  return errors;
}

function subtractMonthsIso(endDateIso: string, monthsBack: number): string {
  const validBase = /^\d{4}-\d{2}-\d{2}$/.test(endDateIso) ? endDateIso : '2024-06-30';
  const [y, m, d] = validBase.split('-').map(Number);
  const totalMonths = y * 12 + (m - 1) - monthsBack;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDayInMonth);
  const mm = String(targetMonthIndex + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

interface StudioRunSettingsPanelProps {
  market: MarketRiskDraft;
  onMarketChange: (next: MarketRiskDraft) => void;
  showAllErrors?: boolean;
  onCloseMobile?: () => void;
}

export function StudioRunSettingsPanel({
  market,
  onMarketChange,
  showAllErrors = false,
  onCloseMobile,
}: StudioRunSettingsPanelProps) {
  const [symbols, setSymbols] = useState<string[]>(FALLBACK_SYMBOLS);
  const [timeframes, setTimeframes] = useState<Timeframe[]>(FALLBACK_TIMEFRAMES);
  const [touched, setTouched] = useState<Partial<Record<RunSettingsField, boolean>>>({});

  useEffect(() => {
    let cancelled = false;
    fetch(resolveApiUrl('/api/symbols'))
      .then(async (res) => {
        if (!res.ok) throw new Error('status not ok');
        return (await res.json()) as SymbolsResponse;
      })
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data.symbols) && data.symbols.length > 0) {
          setSymbols(data.symbols);
        }
        if (Array.isArray(data.timeframes) && data.timeframes.length > 0) {
          setTimeframes(data.timeframes);
        }
      })
      .catch(() => {
        // Offline fallback symbols remain populated
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const errors = computeRunSettingsErrors(market);
  const fieldError = (key: RunSettingsField) =>
    showAllErrors || touched[key] ? errors[key] : undefined;

  const markTouched = (key: RunSettingsField) =>
    setTouched((prev) => ({ ...prev, [key]: true }));

  const updateMarket = <K extends keyof MarketRiskDraft>(
    key: K,
    val: MarketRiskDraft[K]
  ) => {
    onMarketChange({ ...market, [key]: val });
  };

  const handleApplyQuickPeriod = (months: number) => {
    const baseEnd = /^\d{4}-\d{2}-\d{2}$/.test(market.endDate)
      ? market.endDate
      : '2024-06-30';
    const nextStart = subtractMonthsIso(baseEnd, months);
    onMarketChange({
      ...market,
      endDate: baseEnd,
      startDate: nextStart,
    });
  };

  const posNum = Number(market.positionSizePct);
  const sliderValue = Number.isFinite(posNum)
    ? Math.min(100, Math.max(1, Math.round(posNum)))
    : 100;

  return (
    <aside
      aria-label="Run Settings Inspector"
      data-testid="studio-run-settings-panel"
      className="w-full lg:w-[304px] max-w-full h-full bg-surface border-l border-subtle flex flex-col overflow-hidden select-none"
    >
      {/* Inspector Header */}
      <div className="h-11 px-4 border-b border-subtle flex items-center justify-between shrink-0">
        <span className="text-xs font-semibold tracking-wide text-fg-primary">
          Run Settings
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup Run Settings"
            className="lg:hidden w-8 h-8 rounded-md flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-elevated transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Scrollable Inspector Controls */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
        {/* 1. Market Pair */}
        <div className="space-y-2">
          <label
            htmlFor="market-symbol-input"
            className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-fg-muted"
          >
            <span>Pair Spot (USDT)</span>
            <span className="font-mono text-[10px] text-accent">SPOT</span>
          </label>
          <input
            id="market-symbol-input"
            list="rulecheck-symbols-list"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={market.symbol}
            onBlur={() => markTouched('symbol')}
            onChange={(e) =>
              updateMarket(
                'symbol',
                e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
              )
            }
            placeholder="BTCUSDT"
            className={`w-full h-9 px-3 rounded-lg bg-canvas border text-xs font-mono tabular-nums font-semibold text-fg-primary uppercase focus:outline-none transition-colors ${
              fieldError('symbol')
                ? 'border-loss focus:border-loss'
                : 'border-subtle hover:border-strong focus:border-accent'
            }`}
          />
          <datalist id="rulecheck-symbols-list">
            {symbols.map((sym) => (
              <option key={sym} value={sym} />
            ))}
          </datalist>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_PAIRS.map((sym) => {
              const active = market.symbol.trim().toUpperCase() === sym;
              return (
                <button
                  key={sym}
                  type="button"
                  onClick={() => updateMarket('symbol', sym)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium transition-colors border ${
                    active
                      ? 'bg-accent-subtle border-accent text-purple-200'
                      : 'bg-canvas border-subtle text-fg-muted hover:text-fg-primary hover:border-strong'
                  }`}
                >
                  {sym.replace(/USDT$/, '')}
                </button>
              );
            })}
          </div>

          {fieldError('symbol') && (
            <p className="text-[11px] text-loss">{fieldError('symbol')}</p>
          )}
        </div>

        {/* 2. Timeframe */}
        <div className="space-y-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            Timeframe
          </span>
          <div
            role="group"
            aria-label="Pilih Timeframe"
            className="grid grid-cols-4 p-0.5 h-9 rounded-lg bg-canvas border border-subtle"
          >
            {timeframes.map((tf) => {
              const active = market.timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  data-testid={`timeframe-pill-${tf}`}
                  aria-pressed={active}
                  onClick={() => updateMarket('timeframe', tf)}
                  className={`rounded-md text-xs font-mono tabular-nums font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-fg-muted hover:text-fg-primary'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Date Range + Quick Period Pills */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
              <Calendar className="w-3 h-3 text-accent" aria-hidden="true" />
              Date Range
            </span>

            <div
              role="group"
              aria-label="Pintasan Rentang Periode"
              className="inline-flex items-center gap-1"
            >
              {QUICK_PERIODS.map((p) => {
                const expectedStart = subtractMonthsIso(market.endDate, p.months);
                const isPeriodActive = market.startDate === expectedStart;
                return (
                  <button
                    key={p.label}
                    type="button"
                    data-testid={`period-pill-${p.label}`}
                    onClick={() => handleApplyQuickPeriod(p.months)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border transition-colors ${
                      isPeriodActive
                        ? 'bg-accent-subtle border-accent text-purple-200'
                        : 'bg-canvas border-subtle text-fg-muted hover:text-fg-primary hover:border-strong'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="start-date-input"
                className="block text-[10px] text-fg-secondary mb-1"
              >
                Start Date
              </label>
              <input
                id="start-date-input"
                type="date"
                value={market.startDate}
                onBlur={() => markTouched('dates')}
                onChange={(e) => updateMarket('startDate', e.target.value)}
                className={`w-full h-8 px-2 rounded-md bg-canvas border text-[11px] font-mono tabular-nums text-fg-primary focus:outline-none ${
                  fieldError('dates')
                    ? 'border-loss'
                    : 'border-subtle focus:border-accent'
                }`}
              />
            </div>
            <div>
              <label
                htmlFor="end-date-input"
                className="block text-[10px] text-fg-secondary mb-1"
              >
                End Date
              </label>
              <input
                id="end-date-input"
                type="date"
                value={market.endDate}
                onBlur={() => markTouched('dates')}
                onChange={(e) => updateMarket('endDate', e.target.value)}
                className={`w-full h-8 px-2 rounded-md bg-canvas border text-[11px] font-mono tabular-nums text-fg-primary focus:outline-none ${
                  fieldError('dates')
                    ? 'border-loss'
                    : 'border-subtle focus:border-accent'
                }`}
              />
            </div>
          </div>

          {fieldError('dates') && (
            <p className="text-[11px] text-loss">{fieldError('dates')}</p>
          )}
        </div>

        <div className="h-px bg-subtle" />

        {/* 4. Exit Trigger (Single Rules Exit Mechanism) + Max Hold Bars */}
        <div className="space-y-2.5">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            <LogOut className="w-3 h-3 text-accent" aria-hidden="true" />
            Exit Trigger
          </span>

          <div
            role="radiogroup"
            aria-label="Pilih mekanisme Exit Trigger"
            className="space-y-1.5"
          >
            {(
              [
                {
                  mode: 'rule_false' as ExitMode,
                  title: 'Saat Rules Berakhir (Auto)',
                  desc: 'Jual otomatis saat komposit Rules berubah False',
                },
                {
                  mode: 'risk_or_time' as ExitMode,
                  title: 'Tahan s/d SL / TP / Max Bars',
                  desc: 'Cocok untuk sinyal 1-bar (Pattern = 1 / Cross)',
                },
              ] as const
            ).map((opt) => {
              const active = market.exitMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`exit-mode-${opt.mode}`}
                  onClick={() => updateMarket('exitMode', opt.mode)}
                  className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-accent-subtle border-accent text-white'
                      : 'bg-canvas border-subtle hover:border-strong text-fg-secondary'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="text-[10px] text-fg-muted mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="max-hold-bars-input"
              className="block text-[11px] text-fg-secondary mb-1"
            >
              Max Hold Bars (Opsional)
            </label>
            <input
              id="max-hold-bars-input"
              type="number"
              inputMode="numeric"
              min="1"
              max="5000"
              step="1"
              placeholder="Tanpa batas bar"
              value={market.maxHoldBars}
              onBlur={() => markTouched('maxHoldBars')}
              onChange={(e) => updateMarket('maxHoldBars', e.target.value)}
              className={`w-full h-8 px-2.5 rounded-md bg-canvas border text-xs font-mono tabular-nums text-fg-primary placeholder:text-fg-muted focus:outline-none ${
                fieldError('maxHoldBars')
                  ? 'border-loss'
                  : 'border-subtle focus:border-accent'
              }`}
            />
            {fieldError('maxHoldBars') && (
              <p className="text-[11px] text-loss mt-1">
                {fieldError('maxHoldBars')}
              </p>
            )}
          </div>
        </div>

        <div className="h-px bg-subtle" />

        {/* 5. Capital & Position Sizing */}
        <div className="space-y-3">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            <Coins className="w-3 h-3 text-accent" aria-hidden="true" />
            Capital &amp; Sizing
          </span>

          <div>
            <label
              htmlFor="initial-capital-input"
              className="block text-[11px] text-fg-secondary mb-1"
            >
              Initial Capital ($)
            </label>
            <input
              id="initial-capital-input"
              type="number"
              inputMode="decimal"
              min="1"
              step="100"
              value={market.initialCapital}
              onBlur={() => markTouched('initialCapital')}
              onChange={(e) => updateMarket('initialCapital', e.target.value)}
              className={`w-full h-8 px-2.5 rounded-md bg-canvas border text-xs font-mono tabular-nums text-fg-primary focus:outline-none ${
                fieldError('initialCapital')
                  ? 'border-loss'
                  : 'border-subtle focus:border-accent'
              }`}
            />
            {fieldError('initialCapital') && (
              <p className="text-[11px] text-loss mt-1">
                {fieldError('initialCapital')}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="position-size-input"
                className="text-[11px] text-fg-secondary"
              >
                Position Size (%)
              </label>
              <input
                id="position-size-input"
                type="number"
                inputMode="decimal"
                min="1"
                max="100"
                step="1"
                value={market.positionSizePct}
                onBlur={() => markTouched('positionSizePct')}
                onChange={(e) => updateMarket('positionSizePct', e.target.value)}
                className="w-16 h-7 px-2 rounded bg-canvas border border-subtle text-right text-xs font-mono tabular-nums text-purple-200 focus:outline-none focus:border-accent"
              />
            </div>
            <input
              type="range"
              aria-label="Slider Position Size (%)"
              min="1"
              max="100"
              step="1"
              value={sliderValue}
              onChange={(e) => updateMarket('positionSizePct', e.target.value)}
              className="w-full h-1.5 rounded-lg bg-muted accent-[#a855f7] cursor-pointer"
            />
            {fieldError('positionSizePct') && (
              <p className="text-[11px] text-loss mt-1">
                {fieldError('positionSizePct')}
              </p>
            )}
          </div>
        </div>

        <div className="h-px bg-subtle" />

        {/* 6. Risk Protection Switches */}
        <div className="space-y-2.5">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            <ShieldAlert className="w-3 h-3 text-accent" aria-hidden="true" />
            Risk Protection
          </span>

          {/* Stop Loss Switch + Input */}
          <div className="p-2.5 rounded-lg bg-canvas border border-subtle space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="stop-loss-input"
                className="text-xs font-medium text-fg-secondary"
              >
                Stop Loss (%)
              </label>
              <button
                type="button"
                role="switch"
                data-testid="toggle-stop-loss"
                aria-checked={market.stopLossEnabled}
                aria-label="Toggle Stop Loss"
                onClick={() =>
                  updateMarket('stopLossEnabled', !market.stopLossEnabled)
                }
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  market.stopLossEnabled ? 'bg-loss-strong' : 'bg-muted'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                    market.stopLossEnabled ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {market.stopLossEnabled && (
              <div>
                <input
                  id="stop-loss-input"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  max="99"
                  step="0.5"
                  value={market.stopLossPct}
                  onBlur={() => markTouched('stopLossPct')}
                  onChange={(e) => updateMarket('stopLossPct', e.target.value)}
                  className="w-full h-8 px-2.5 rounded bg-surface border border-subtle text-xs font-mono tabular-nums text-fg-primary focus:outline-none focus:border-loss"
                />
                {fieldError('stopLossPct') && (
                  <p className="text-[11px] text-loss mt-1">
                    {fieldError('stopLossPct')}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Take Profit Switch + Input */}
          <div className="p-2.5 rounded-lg bg-canvas border border-subtle space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="take-profit-input"
                className="text-xs font-medium text-fg-secondary"
              >
                Take Profit (%)
              </label>
              <button
                type="button"
                role="switch"
                data-testid="toggle-take-profit"
                aria-checked={market.takeProfitEnabled}
                aria-label="Toggle Take Profit"
                onClick={() =>
                  updateMarket('takeProfitEnabled', !market.takeProfitEnabled)
                }
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  market.takeProfitEnabled ? 'bg-profit-strong' : 'bg-muted'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                    market.takeProfitEnabled ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            {market.takeProfitEnabled && (
              <div>
                <input
                  id="take-profit-input"
                  type="number"
                  inputMode="decimal"
                  min="0.1"
                  step="0.5"
                  value={market.takeProfitPct}
                  onBlur={() => markTouched('takeProfitPct')}
                  onChange={(e) => updateMarket('takeProfitPct', e.target.value)}
                  className="w-full h-8 px-2.5 rounded bg-surface border border-subtle text-xs font-mono tabular-nums text-fg-primary focus:outline-none focus:border-profit"
                />
                {fieldError('takeProfitPct') && (
                  <p className="text-[11px] text-loss mt-1">
                    {fieldError('takeProfitPct')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="h-px bg-subtle" />

        {/* 7. Execution Costs Compact Sub-Panel */}
        <div className="rounded-lg bg-canvas border border-subtle p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
            <Percent className="w-3 h-3 text-accent" aria-hidden="true" />
            Execution Costs
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="fee-pct-input"
                className="block text-[10px] text-fg-muted mb-1"
              >
                Trading Fee (%)
              </label>
              <input
                id="fee-pct-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="10"
                step="0.01"
                value={market.feePct}
                onBlur={() => markTouched('feePct')}
                onChange={(e) => updateMarket('feePct', e.target.value)}
                className={`w-full h-8 px-2 rounded bg-surface border text-xs font-mono tabular-nums text-fg-primary focus:outline-none ${
                  fieldError('feePct')
                    ? 'border-loss'
                    : 'border-subtle focus:border-accent'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="slippage-pct-input"
                className="block text-[10px] text-fg-muted mb-1"
              >
                Slippage (%)
              </label>
              <input
                id="slippage-pct-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="10"
                step="0.01"
                value={market.slippagePct}
                onBlur={() => markTouched('slippagePct')}
                onChange={(e) => updateMarket('slippagePct', e.target.value)}
                className={`w-full h-8 px-2 rounded bg-surface border text-xs font-mono tabular-nums text-fg-primary focus:outline-none ${
                  fieldError('slippagePct')
                    ? 'border-loss'
                    : 'border-subtle focus:border-accent'
                }`}
              />
            </div>
          </div>

          {(fieldError('feePct') || fieldError('slippagePct')) && (
            <p className="text-[11px] text-loss">
              {fieldError('feePct') ?? fieldError('slippagePct')}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
