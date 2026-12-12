import { useMemo, useState } from 'react';
import { ArrowUpDown, Crosshair, History } from 'lucide-react';
import { ExitReason, TradeRecord } from '../types/backtest';
import {
  formatCryptoPrice,
  formatPct,
  formatUnixSecondsUtc,
  formatUsd,
} from '../utils/format';
import { FocusedTradeSelection } from './BacktestCharts';

type SortMode = 'chronological' | 'best_profit' | 'worst_loss';

interface TradeHistoryTableProps {
  trades: TradeRecord[];
  focusedTradeNumber: number | null;
  onSelectTrade: (selection: FocusedTradeSelection) => void;
}

const EXIT_BADGE_STYLE: Record<ExitReason, { label: string; className: string }> = {
  rule: {
    label: 'Rule Exit',
    className: 'bg-info-bg text-info border-info-border',
  },
  take_profit: {
    label: 'Take Profit',
    className: 'bg-profit-bg text-profit border-profit-border',
  },
  stop_loss: {
    label: 'Stop Loss',
    className: 'bg-loss-bg text-loss border-loss-border',
  },
  end_of_period: {
    label: 'End of Period',
    className: 'bg-warning-bg text-warning border-warning-border',
  },
};

export function TradeHistoryTable({
  trades,
  focusedTradeNumber,
  onSelectTrade,
}: TradeHistoryTableProps) {
  const [sortMode, setSortMode] = useState<SortMode>('chronological');
  const [reasonFilter, setReasonFilter] = useState<ExitReason | 'all'>('all');

  const indexedTrades = useMemo(() => {
    const withIndex = trades.map((trade, index) => ({
      trade,
      tradeNumber: index + 1,
    }));

    const filtered =
      reasonFilter === 'all'
        ? withIndex
        : withIndex.filter((item) => item.trade.exit_reason === reasonFilter);

    const sorted = [...filtered];
    if (sortMode === 'best_profit') {
      sorted.sort((a, b) => b.trade.pnl_pct - a.trade.pnl_pct);
    } else if (sortMode === 'worst_loss') {
      sorted.sort((a, b) => a.trade.pnl_pct - b.trade.pnl_pct);
    }
    return sorted;
  }, [trades, sortMode, reasonFilter]);

  return (
    <section
      aria-label="Tabel Riwayat Transaksi"
      className="rounded-xl border border-subtle bg-surface p-3 sm:p-4 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-subtle">
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-4 h-4 text-accent shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-fg-primary tabular-nums">
              Riwayat Transaksi ({trades.length})
            </h3>
            <p className="text-xs text-fg-muted">
              Klik atau tekan Enter pada baris transaksi untuk menyorot sinyal di grafik
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter alasan keluar"
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value as ExitReason | 'all')}
            className="h-9 sm:h-8 px-2.5 rounded-md bg-canvas border border-subtle hover:border-strong text-xs text-fg-primary focus:outline-none focus:border-accent w-full sm:w-auto min-w-0"
          >
            <option value="all">Semua Alasan ({trades.length})</option>
            <option value="take_profit">Take Profit</option>
            <option value="stop_loss">Stop Loss</option>
            <option value="rule">Rule Exit</option>
            <option value="end_of_period">End of Period</option>
          </select>

          <div className="flex items-center gap-1.5 min-w-0">
            <ArrowUpDown
              className="w-3.5 h-3.5 text-fg-muted shrink-0 hidden sm:block"
              aria-hidden="true"
            />
            <select
              aria-label="Urutan transaksi"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              className="h-9 sm:h-8 px-2.5 rounded-md bg-canvas border border-subtle hover:border-strong text-xs text-fg-primary focus:outline-none focus:border-accent w-full sm:w-auto min-w-0"
            >
              <option value="chronological">Kronologis</option>
              <option value="best_profit">Profit Tertinggi</option>
              <option value="worst_loss">Rugi Terbesar</option>
            </select>
          </div>
        </div>
      </div>

      {trades.length === 0 ? (
        <div
          role="status"
          className="py-10 px-4 text-center rounded-lg bg-canvas border border-dashed border-subtle space-y-1"
        >
          <p className="text-sm font-semibold text-fg-primary">
            0 Transaksi Tereksekusi
          </p>
          <p className="text-xs text-fg-muted max-w-lg mx-auto">
            Tidak ada sinyal Entry yang terpenuhi pada rentang waktu ini. Longgarkan
            kondisi indikator atau perluas tanggal backtest melalui tombol Edit Rules.
          </p>
        </div>
      ) : indexedTrades.length === 0 ? (
        <div className="py-8 text-center space-y-2 rounded-lg bg-canvas border border-dashed border-subtle">
          <p className="text-xs text-fg-secondary">
            Tidak ada transaksi dengan filter alasan keluar terpilih.
          </p>
          <button
            type="button"
            onClick={() => setReasonFilter('all')}
            className="px-3 py-1.5 rounded-md btn-fintech-secondary text-xs font-medium"
          >
            Tampilkan Semua Transaksi
          </button>
        </div>
      ) : (
        <div className="w-full overflow-x-auto overscroll-x-contain max-h-trades-table overflow-y-auto rounded-lg border border-subtle">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-elevated text-fg-secondary border-b border-subtle">
              <tr>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  #
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  Waktu Beli (UTC)
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  Waktu Jual (UTC)
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Harga Beli
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  Harga Jual
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-center">
                  Durasi
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold">
                  Alasan Keluar
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  PnL ($)
                </th>
                <th scope="col" className="py-2.5 px-3 font-semibold text-right">
                  PnL (%)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle">
              {indexedTrades.map(({ trade, tradeNumber }) => {
                const badge = EXIT_BADGE_STYLE[trade.exit_reason];
                const isWin = trade.pnl_amount >= 0;
                const isFocused = focusedTradeNumber === tradeNumber;

                return (
                  <tr
                    key={`${tradeNumber}-${trade.entry_time}`}
                    tabIndex={0}
                    aria-selected={isFocused}
                    onClick={() => onSelectTrade({ trade, tradeNumber })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTrade({ trade, tradeNumber });
                      }
                    }}
                    className={`cursor-pointer transition-colors ${
                      isFocused
                        ? 'bg-accent-subtle hover:bg-accent-subtle'
                        : 'bg-surface hover:bg-muted'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono tabular-nums text-fg-muted">
                      <span className="inline-flex items-center gap-1">
                        {isFocused && (
                          <Crosshair
                            className="w-3 h-3 text-accent"
                            aria-hidden="true"
                          />
                        )}
                        {tradeNumber}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-fg-primary whitespace-nowrap">
                      {formatUnixSecondsUtc(trade.entry_time)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-fg-primary whitespace-nowrap">
                      {formatUnixSecondsUtc(trade.exit_time)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-fg-primary whitespace-nowrap">
                      {formatCryptoPrice(trade.entry_price)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-fg-primary whitespace-nowrap">
                      {formatCryptoPrice(trade.exit_price)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-center text-fg-secondary whitespace-nowrap">
                      {trade.duration_bars} bar
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums font-semibold text-right whitespace-nowrap ${
                        isWin ? 'text-profit' : 'text-loss'
                      }`}
                    >
                      {formatUsd(trade.pnl_amount, true)}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums font-semibold text-right whitespace-nowrap ${
                        isWin ? 'text-profit' : 'text-loss'
                      }`}
                    >
                      {formatPct(trade.pnl_pct, true)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
