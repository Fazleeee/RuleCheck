import {
  Activity,
  Award,
  BarChart3,
  DollarSign,
  Percent,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { BacktestMetrics } from '../types/backtest';
import { formatPct, formatUsd } from '../utils/format';

interface MetricsSummaryProps {
  metrics: BacktestMetrics;
  symbol: string;
  timeframe: string;
}

export function MetricsSummary({ metrics, symbol, timeframe }: MetricsSummaryProps) {
  const alphaPct = metrics.total_return_pct - metrics.buy_and_hold_return_pct;
  const isProfit = metrics.net_profit >= 0;
  const isPositiveAlpha = alphaPct >= 0;

  let profitFactorText = '—';
  let profitFactorSub = 'Belum ada transaksi';
  if (metrics.profit_factor !== null) {
    profitFactorText = metrics.profit_factor.toFixed(2);
    profitFactorSub =
      metrics.profit_factor >= 1.5
        ? 'Rasio untung/rugi kuat'
        : metrics.profit_factor >= 1.0
        ? 'Positif tipis (> 1.0)'
        : 'Di bawah impas (< 1.0)';
  } else if (metrics.winning_trades > 0) {
    profitFactorText = '∞';
    profitFactorSub = '100% tanpa transaksi rugi';
  }

  return (
    <section aria-label="Ringkasan Metrik Backtest" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-fg-primary">
            Ringkasan Performa Strategi —{' '}
            <span className="font-mono tabular-nums text-accent">
              {symbol} ({timeframe})
            </span>
          </h2>
        </div>
        <span className="text-xs text-fg-muted font-mono tabular-nums">
          Modal Awal: {formatUsd(metrics.initial_capital)}
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {/* 1. Total Return + Alpha vs Buy & Hold */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Total Return</span>
            {isProfit ? (
              <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-profit shrink-0" aria-hidden="true" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-loss shrink-0" aria-hidden="true" />
            )}
          </div>
          <div
            className={`text-base sm:text-xl font-mono tabular-nums font-bold truncate ${
              isProfit ? 'text-profit' : 'text-loss'
            }`}
          >
            {formatPct(metrics.total_return_pct, true)}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-subtle text-[10px] sm:text-[11px]">
            <span className="text-fg-muted font-mono tabular-nums">
              B&amp;H: {formatPct(metrics.buy_and_hold_return_pct, true)}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded font-mono tabular-nums font-semibold border ${
                isPositiveAlpha
                  ? 'bg-profit-bg text-profit border-profit-border'
                  : 'bg-loss-bg text-loss border-loss-border'
              }`}
            >
              Alpha {formatPct(alphaPct, true)}
            </span>
          </div>
        </div>

        {/* 2. Final Equity & Net Profit */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Modal Akhir</span>
            <DollarSign className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-accent shrink-0" aria-hidden="true" />
          </div>
          <div className="text-base sm:text-xl font-mono tabular-nums font-bold text-fg-primary truncate">
            {formatUsd(metrics.final_equity)}
          </div>
          <div className="pt-1 border-t border-subtle text-[10px] sm:text-[11px] flex flex-wrap items-center justify-between gap-1">
            <span className="text-fg-muted">PnL:</span>
            <span
              className={`font-mono tabular-nums font-semibold truncate ${
                isProfit ? 'text-profit' : 'text-loss'
              }`}
            >
              {formatUsd(metrics.net_profit, true)}
            </span>
          </div>
        </div>

        {/* 3. Win Rate & Ratio */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Win Rate</span>
            <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-primary shrink-0" aria-hidden="true" />
          </div>
          <div className="text-base sm:text-xl font-mono tabular-nums font-bold text-fg-primary truncate">
            {formatPct(metrics.win_rate_pct)}
          </div>
          <div className="pt-1 border-t border-subtle text-[10px] sm:text-[11px] flex flex-wrap items-center justify-between gap-1 font-mono tabular-nums">
            <span className="text-profit">{metrics.winning_trades} Menang</span>
            <span className="text-fg-muted">/ {metrics.total_trades} Trade</span>
          </div>
        </div>

        {/* 4. Max Drawdown */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 sm:space-y-2 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Max Drawdown</span>
            <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-loss shrink-0" aria-hidden="true" />
          </div>
          <div
            className={`text-base sm:text-xl font-mono tabular-nums font-bold truncate ${
              metrics.max_drawdown_pct >= 15
                ? 'text-loss'
                : metrics.max_drawdown_pct > 0
                ? 'text-warning'
                : 'text-fg-primary'
            }`}
          >
            {metrics.max_drawdown_pct > 0
              ? `-${metrics.max_drawdown_pct.toFixed(2)}%`
              : '0.00%'}
          </div>
          <div className="pt-1 border-t border-subtle text-[10px] sm:text-[11px] text-fg-muted truncate">
            Puncak-ke-lembah maks.
          </div>
        </div>

        {/* 5. Profit Factor */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Profit Factor</span>
            <Scale className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-accent shrink-0" aria-hidden="true" />
          </div>
          <div className="text-base sm:text-lg font-mono tabular-nums font-bold text-fg-primary truncate">
            {profitFactorText}
          </div>
          <div className="text-[10px] sm:text-[11px] text-fg-muted truncate">
            {profitFactorSub}
          </div>
        </div>

        {/* 6. Total Trades */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Total Transaksi</span>
            <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-fg-muted shrink-0" aria-hidden="true" />
          </div>
          <div className="text-base sm:text-lg font-mono tabular-nums font-bold text-fg-primary truncate">
            {metrics.total_trades}
          </div>
          <div className="text-[10px] sm:text-[11px] font-mono tabular-nums text-fg-muted">
            <span className="text-profit">{metrics.winning_trades}W</span> ·{' '}
            <span className="text-loss">{metrics.losing_trades}L</span>
          </div>
        </div>

        {/* 7. Average Win (%) */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Average Win</span>
            <Percent className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-profit shrink-0" aria-hidden="true" />
          </div>
          <div className="text-base sm:text-lg font-mono tabular-nums font-bold text-profit truncate">
            {metrics.winning_trades > 0 ? formatPct(metrics.avg_win_pct, true) : '0.00%'}
          </div>
          <div className="text-[10px] sm:text-[11px] text-fg-muted truncate">
            Rata-rata profit / menang
          </div>
        </div>

        {/* 8. Average Loss (%) */}
        <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs text-fg-muted">
            <span className="truncate">Average Loss</span>
            <Percent className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-loss shrink-0" aria-hidden="true" />
          </div>
          <div className="text-base sm:text-lg font-mono tabular-nums font-bold text-loss truncate">
            {metrics.losing_trades > 0 ? formatPct(metrics.avg_loss_pct) : '0.00%'}
          </div>
          <div className="text-[10px] sm:text-[11px] text-fg-muted truncate">
            Rata-rata rugi / kalah
          </div>
        </div>
      </div>
    </section>
  );
}
