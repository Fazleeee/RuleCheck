/**
 * Runtime CSS Custom Property reader for HTML5 Canvas chart libraries
 * (`lightweight-charts`) that require resolved color values instead of `var(...)`.
 */
export function getCssToken(tokenName: string, fallback = '#000000'): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(tokenName)
    .trim();
  return value || fallback;
}

export interface ChartThemePalette {
  bg: string;
  grid: string;
  border: string;
  text: string;
  crosshair: string;
  labelBg: string;
  up: string;
  down: string;
  strategy: string;
  strategyFillTop: string;
  strategyFillBottom: string;
  benchmark: string;
  markerBuy: string;
  markerRule: string;
  markerTp: string;
  markerSl: string;
  markerEnd: string;
}

export function readChartThemePalette(): ChartThemePalette {
  return {
    bg: getCssToken('--chart-bg', '#0c0c12'),
    grid: getCssToken('--chart-grid', '#1b1b28'),
    border: getCssToken('--chart-border', '#232334'),
    text: getCssToken('--chart-text', '#9ca3af'),
    crosshair: getCssToken('--chart-crosshair', '#7e22ce'),
    labelBg: getCssToken('--chart-label-bg', '#13131d'),
    up: getCssToken('--chart-up', '#34d399'),
    down: getCssToken('--chart-down', '#f87171'),
    strategy: getCssToken('--chart-strategy', '#a855f7'),
    strategyFillTop: getCssToken(
      '--chart-strategy-fill-top',
      'rgba(168, 85, 247, 0.36)'
    ),
    strategyFillBottom: getCssToken(
      '--chart-strategy-fill-bottom',
      'rgba(139, 44, 245, 0)'
    ),
    benchmark: getCssToken('--chart-benchmark', '#71717a'),
    markerBuy: getCssToken('--chart-marker-buy', '#34d399'),
    markerRule: getCssToken('--chart-marker-rule', '#c084fc'),
    markerTp: getCssToken('--chart-marker-tp', '#fbbf24'),
    markerSl: getCssToken('--chart-marker-sl', '#f87171'),
    markerEnd: getCssToken('--chart-marker-end', '#cbd5e1'),
  };
}
