import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  IChartApi,
  LineSeries,
  SeriesMarker,
  Time,
  UTCTimestamp,
} from 'lightweight-charts';
import { CandlestickChart, LineChart, Maximize2, X } from 'lucide-react';
import { CandleItem, EquityPoint, ExitReason, TradeRecord } from '../types/backtest';
import { formatPct } from '../utils/format';
import { ChartThemePalette, readChartThemePalette } from '../utils/themeTokens';

export interface FocusedTradeSelection {
  trade: TradeRecord;
  tradeNumber: number;
}

interface BacktestChartsProps {
  symbol: string;
  timeframe: string;
  candles: CandleItem[];
  equityCurve: EquityPoint[];
  trades: TradeRecord[];
  focusedTrade: FocusedTradeSelection | null;
  onClearFocus: () => void;
}

function getExitMarkerMeta(
  reason: ExitReason,
  palette: ChartThemePalette
): { label: string; color: string } {
  switch (reason) {
    case 'rule':
      return { label: 'RULE', color: palette.markerRule };
    case 'stop_loss':
      return { label: 'SL', color: palette.markerSl };
    case 'take_profit':
      return { label: 'TP', color: palette.markerTp };
    case 'end_of_period':
      return { label: 'END', color: palette.markerEnd };
  }
}

function buildSortedTradeMarkers(
  trades: TradeRecord[],
  palette: ChartThemePalette
): SeriesMarker<Time>[] {
  const raw: { order: number; marker: SeriesMarker<Time> }[] = [];

  trades.forEach((t, idx) => {
    raw.push({
      order: idx * 2,
      marker: {
        time: t.entry_time as UTCTimestamp,
        position: 'belowBar',
        color: palette.markerBuy,
        shape: 'arrowUp',
        text: 'BUY',
      },
    });

    const exitMeta = getExitMarkerMeta(t.exit_reason, palette);
    raw.push({
      order: idx * 2 + 1,
      marker: {
        time: t.exit_time as UTCTimestamp,
        position: 'aboveBar',
        color: exitMeta.color,
        shape: 'arrowDown',
        text: exitMeta.label,
      },
    });
  });

  raw.sort((a, b) => {
    const dt = (a.marker.time as number) - (b.marker.time as number);
    return dt !== 0 ? dt : a.order - b.order;
  });

  return raw.map((item) => item.marker);
}

export function BacktestCharts({
  symbol,
  timeframe,
  candles,
  equityCurve,
  trades,
  focusedTrade,
  onClearFocus,
}: BacktestChartsProps) {
  const priceContainerRef = useRef<HTMLDivElement>(null);
  const equityContainerRef = useRef<HTMLDivElement>(null);
  const priceChartRef = useRef<IChartApi | null>(null);
  const equityChartRef = useRef<IChartApi | null>(null);

  // Chart 1: Candlestick + Buy/Sell Markers
  useEffect(() => {
    const container = priceContainerRef.current;
    if (!container || candles.length === 0) return;

    const palette = readChartThemePalette();

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight || 380,
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.text,
        fontFamily: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: palette.grid },
        horzLines: { color: palette.grid },
      },
      rightPriceScale: {
        borderColor: palette.border,
      },
      timeScale: {
        borderColor: palette.border,
        timeVisible: timeframe !== '1d',
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: palette.crosshair, labelBackgroundColor: palette.labelBg },
        horzLine: { color: palette.crosshair, labelBackgroundColor: palette.labelBg },
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: palette.up,
      downColor: palette.down,
      borderUpColor: palette.up,
      borderDownColor: palette.down,
      wickUpColor: palette.up,
      wickDownColor: palette.down,
    });

    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    const markers = buildSortedTradeMarkers(trades, palette);
    createSeriesMarkers(candleSeries, markers);

    chart.timeScale().subscribeVisibleTimeRangeChange((range) => {
      if (range && priceContainerRef.current) {
        priceContainerRef.current.dataset.visibleRange = `${String(range.from)}-${String(range.to)}`;
      }
    });

    chart.timeScale().fitContent();
    priceChartRef.current = chart;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && priceChartRef.current) {
        priceChartRef.current.applyOptions({ width: entry.contentRect.width });
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      priceChartRef.current = null;
      chart.remove();
    };
  }, [candles, trades, timeframe]);

  // Chart 2: Strategy Equity vs Buy & Hold Equity
  useEffect(() => {
    const container = equityContainerRef.current;
    if (!container || equityCurve.length === 0) return;

    const palette = readChartThemePalette();

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight || 260,
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.text,
        fontFamily: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: palette.grid },
        horzLines: { color: palette.grid },
      },
      rightPriceScale: {
        borderColor: palette.border,
      },
      timeScale: {
        borderColor: palette.border,
        timeVisible: timeframe !== '1d',
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: palette.crosshair, labelBackgroundColor: palette.labelBg },
        horzLine: { color: palette.crosshair, labelBackgroundColor: palette.labelBg },
      },
    });

    const buyHoldSeries = chart.addSeries(LineSeries, {
      color: palette.benchmark,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: 'Buy & Hold',
    });

    const strategySeries = chart.addSeries(AreaSeries, {
      lineColor: palette.strategy,
      topColor: palette.strategyFillTop,
      bottomColor: palette.strategyFillBottom,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      title: 'Strategy',
    });

    buyHoldSeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as UTCTimestamp,
        value: pt.buy_hold_equity,
      }))
    );

    strategySeries.setData(
      equityCurve.map((pt) => ({
        time: pt.time as UTCTimestamp,
        value: pt.equity,
      }))
    );

    chart.timeScale().fitContent();
    equityChartRef.current = chart;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && equityChartRef.current) {
        equityChartRef.current.applyOptions({ width: entry.contentRect.width });
      }
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      equityChartRef.current = null;
      chart.remove();
    };
  }, [equityCurve, timeframe]);

  useEffect(() => {
    const chart = priceChartRef.current;
    if (!chart || candles.length === 0) return;

    if (!focusedTrade) {
      chart.timeScale().fitContent();
      return;
    }

    const { entry_time, exit_time } = focusedTrade.trade;
    let entryIdx = candles.findIndex((c) => c.time >= entry_time);
    let exitIdx = candles.findIndex((c) => c.time >= exit_time);
    if (entryIdx === -1) entryIdx = 0;
    if (exitIdx === -1) exitIdx = candles.length - 1;

    const span = Math.max(1, exitIdx - entryIdx);
    const pad = Math.max(12, Math.round(span * 0.5));
    const fromIdx = Math.max(0, entryIdx - pad);
    const toIdx = Math.min(candles.length - 1, Math.max(fromIdx + 1, exitIdx + pad));

    chart.timeScale().setVisibleRange({
      from: candles[fromIdx].time as UTCTimestamp,
      to: candles[toIdx].time as UTCTimestamp,
    });
  }, [focusedTrade, candles]);

  const handleResetZoom = () => {
    onClearFocus();
    priceChartRef.current?.timeScale().fitContent();
    equityChartRef.current?.timeScale().fitContent();
  };

  return (
    <div className="space-y-4">
      {/* Chart 1: Candlestick + Trade Signals */}
      <section
        aria-label="Grafik Candlestick dan Sinyal Transaksi"
        className="rounded-xl border border-subtle bg-surface p-3 sm:p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CandlestickChart className="w-4 h-4 text-accent" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg-primary">
              Price &amp; Trade Signals —{' '}
              <span className="font-mono tabular-nums text-accent">
                {symbol} · {timeframe}
              </span>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1 text-fg-secondary font-mono">
              <span className="w-2 h-2 rounded-pill bg-profit" aria-hidden="true" />
              ▲ BUY
            </span>
            <span className="inline-flex items-center gap-1 text-fg-secondary font-mono">
              <span className="w-2 h-2 rounded-pill bg-warning" aria-hidden="true" />
              ▼ TP / RULE / SL
            </span>

            {focusedTrade && (
              <span
                data-testid="focused-trade-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-pill bg-accent-subtle border border-accent text-accent font-mono tabular-nums text-[11px]"
              >
                Trade #{focusedTrade.tradeNumber} (
                {formatPct(focusedTrade.trade.pnl_pct, true)})
                <button
                  type="button"
                  onClick={onClearFocus}
                  aria-label="Hapus sorotan trade"
                  className="hover:text-fg-primary"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={handleResetZoom}
              className="px-3 py-1 rounded-md bg-canvas border border-subtle hover:border-accent text-fg-secondary hover:text-fg-primary flex items-center gap-1 transition-colors"
            >
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
              Reset Zoom
            </button>
          </div>
        </div>

        <p className="sr-only">
          Grafik harga {symbol} timeframe {timeframe} memuat {candles.length} candle
          dan {trades.length} transaksi.
        </p>

        {candles.length === 0 ? (
          <div className="w-full h-chart-price rounded-lg border border-dashed border-subtle bg-canvas flex items-center justify-center text-xs text-fg-muted">
            Data candle OHLCV tidak tersedia pada rentang ini.
          </div>
        ) : (
          <div
            ref={priceContainerRef}
            data-testid="candlestick-chart-container"
            className="w-full h-chart-price rounded-lg overflow-hidden border border-subtle"
          />
        )}
      </section>

      {/* Chart 2: Equity Curve Comparison */}
      <section
        aria-label="Grafik Pertumbuhan Ekuitas"
        className="rounded-xl border border-subtle bg-surface p-3 sm:p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LineChart className="w-4 h-4 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg-primary">
              Equity Curve Comparison
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 font-medium text-accent">
              <span className="w-3 h-0.5 bg-accent inline-block" aria-hidden="true" />
              Strategy Equity
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-fg-muted">
              <span className="w-3 h-0.5 bg-strong inline-block" aria-hidden="true" />
              Buy &amp; Hold Equity
            </span>
          </div>
        </div>

        {equityCurve.length === 0 ? (
          <div className="w-full h-chart-equity rounded-lg border border-dashed border-subtle bg-canvas flex items-center justify-center text-xs text-fg-muted">
            Data kurva ekuitas tidak tersedia.
          </div>
        ) : (
          <div
            ref={equityContainerRef}
            data-testid="equity-chart-container"
            className="w-full h-chart-equity rounded-lg overflow-hidden border border-subtle"
          />
        )}
      </section>
    </div>
  );
}
