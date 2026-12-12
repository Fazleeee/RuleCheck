# Graph Report - RuleCheck  (2026-12-10)

## Corpus Check
- 56 files · ~54,114 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 7 file(s) not represented in the graph (top: .parquet 3, (none) 1, .example 1)

## Summary
- 648 nodes · 1599 edges · 34 communities (22 shown, 12 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 52 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- IndicatorSpec
- _parse_iso_date
- data_fetcher.py
- test_phase2.py
- App.tsx
- main.py
- package.json
- compilerOptions
- compilerOptions
- tsconfig.json
- App.tsx
- test_phase5.py
- schemas.py
- RuleCheck — No-Code Crypto Strategy Backtester
- pdfExporter.ts
- schemas.ts
- indicators.ts
- 1. Three-Layer Token Architecture
- dataFetcher.ts
- index.ts
- selfcheck.ts
- compilerOptions
- compute_indicator_series
- backtester.ts
- test_phase9.py
- evaluate_condition
- _validate_indicator_params
- worker-configuration.d.ts

## God Nodes (most connected - your core abstractions)
1. `IndicatorSpec` - 42 edges
2. `compute_indicator_series()` - 33 edges
3. `run_backtest()` - 28 edges
4. `BacktestRequest` - 25 edges
5. `RuleCondition` - 25 edges
6. `computeIndicatorSeries()` - 23 edges
7. `RightOperand` - 22 edges
8. `fetch_ohlcv()` - 22 edges
9. `generate_backtest_pdf()` - 18 edges
10. `generateBacktestPdf()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `format_indicator_spec_human()` --uses--> `IndicatorSpec`  [INFERRED]
  backend/app/services/ai_webhook.py → backend/app/schemas.py
- `_spec_lookback()` --uses--> `IndicatorSpec`  [INFERRED]
  backend/app/services/rule_evaluator.py → backend/app/schemas.py
- `test_all_expanded_indicators_produce_valid_finite_series()` --uses--> `IndicatorSpec`  [INFERRED]
  backend/tests/test_phase9.py → backend/app/schemas.py
- `ai_evaluate_strategy()` --uses--> `AiEvaluateResponse`  [INFERRED]
  backend/app/api/routes.py → backend/app/schemas.py
- `format_exit_mode_human()` --uses--> `BacktestRequest`  [INFERRED]
  backend/app/services/ai_webhook.py → backend/app/schemas.py

## Import Cycles
- None detected.

## Communities (34 total, 12 thin omitted)

### Community 0 - "IndicatorSpec"
Cohesion: 0.19
Nodes (15): IndicatorSpec, make_synthetic_ohlcv(), test_atr_wilders_rma_true_range(), test_backtest_request_rejects_invalid_inputs(), test_backtest_request_valid_and_sl_tp_without_exit_rules(), test_bbands_multi_outputs(), test_ema_calculation_and_warmup_behavior(), test_indicator_spec_defaults_and_validation() (+7 more)

### Community 2 - "data_fetcher.py"
Cohesion: 0.10
Nodes (25): _build_chunk_windows(), fetch_ohlcv(), _fetch_one_binance_chunk(), _fetch_one_bybit_chunk(), _fetch_paginated_binance(), _fetch_paginated_bybit(), _fetch_range_with_fallback(), InvalidSymbolError (+17 more)

### Community 3 - "test_phase2.py"
Cohesion: 0.21
Nodes (18): RightOperand, RuleCondition, make_base_request(), make_custom_df(), test_anti_lookahead_next_open_execution_and_two_way_fees(), test_compute_required_warmup_respects_minimum_and_custom_long_periods(), test_conservative_sl_priority_when_both_sl_and_tp_hit_same_candle(), test_crosses_above_and_below_at_exact_warmup_boundary() (+10 more)

### Community 4 - "App.tsx"
Cohesion: 0.10
Nodes (33): RFC-4122, App(), AppView, isPristineUntitled(), AuthModal(), AuthModalProps, AuthModalTab, translateAuthError() (+25 more)

### Community 8 - "package.json"
Cohesion: 0.06
Nodes (39): dependencies, lightweight-charts@^5.3.0, lucide-react@^0.468.0, react@^18.3.1, react-dom@^18.3.1, @supabase/supabase-js@^2.120.0, devDependencies, autoprefixer@^10.4.20 (+31 more)

### Community 10 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowImportingTsExtensions, isolatedModules, jsx, lib, module, moduleDetection, moduleResolution (+10 more)

### Community 11 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, isolatedModules, lib, module, moduleDetection, moduleResolution, noEmit (+8 more)

### Community 16 - "App.tsx"
Cohesion: 0.05
Nodes (85): BacktestCharts(), BacktestChartsProps, buildSortedTradeMarkers(), FocusedTradeSelection, getExitMarkerMeta(), IndicatorModal(), IndicatorModalProps, specsEqual() (+77 more)

### Community 17 - "test_phase5.py"
Cohesion: 0.08
Nodes (33): ai_evaluate_strategy(), export_backtest_pdf(), AiEvaluateRequest, PdfExportRequest, evaluate_strategy_via_webhook(), _extract_narrative(), format_exit_mode_human(), format_indicator_spec_human() (+25 more)

### Community 18 - "schemas.py"
Cohesion: 0.16
Nodes (16): execute_backtest(), get_symbols(), AiEvaluateResponse, BacktestMetrics, BacktestRequest, BacktestResponse, CandleItem, EquityPoint (+8 more)

### Community 19 - "RuleCheck — No-Code Crypto Strategy Backtester"
Cohesion: 0.22
Nodes (8): 1. Menjalankan Backend (FastAPI — Port `8000`), 2. Menjalankan Frontend (Vite — Port `5173`), Arsitektur Proyek, Cara Menjalankan di Windows (PowerShell), Konfigurasi Opsional Webhook n8n → Gemini / LLM, Pengujian & Verifikasi Build, RuleCheck — No-Code Crypto Strategy Backtester, Setup Opsional Supabase Cloud (Auth Email/Password & Cloud Auto-Save)

### Community 20 - "pdfExporter.ts"
Cohesion: 0.20
Nodes (17): formatExitModeHuman(), formatRulesHuman(), approxTextWidth(), drawEquityAndDrawdownCharts(), drawTradesTable(), drawTradesTableHeader(), escapePdfString(), fmtPct() (+9 more)

### Community 21 - "schemas.ts"
Cohesion: 0.10
Nodes (26): evaluateStrategyViaWebhook(), extractNarrative(), formatIndicatorSpecHuman(), NARRATIVE_JSON_KEYS, readBoundedBytes(), validateWebhookUrl(), AiEvaluateRequest, AiEvaluateResponse (+18 more)

### Community 22 - "indicators.ts"
Cohesion: 0.27
Nodes (19): atrSeries(), computeIndicatorSeries(), diffSeries(), emaSeries(), ewmAlpha(), makeNanArray(), pctChangeSeries(), posFloat() (+11 more)

### Community 23 - "1. Three-Layer Token Architecture"
Cohesion: 0.25
Nodes (7): 1. Three-Layer Token Architecture, 2. Typography & Numeric Precision, 3. FinTech Anti-Patterns (Strictly Forbidden), Design System Master File — RuleCheck, Layer 1 — Primitive Scale (`--primitive-*`), Layer 2 — Semantic Tokens (`--color-*`, `--space-*`, `--radius-*`), Layer 3 — Component & Chart Tokens

### Community 24 - "dataFetcher.ts"
Cohesion: 0.21
Nodes (16): buildChunkRanges(), BYBIT_INTERVAL_MAP, fetchFromBinance(), fetchFromBybit(), fetchFromOkx(), fetchJsonWithTimeout(), fetchOhlcvColumns(), getEdgeCache() (+8 more)

### Community 25 - "index.ts"
Cohesion: 0.27
Nodes (16): CORS_HEADERS, fetch(), jsonResponse(), POPULAR_SPOT_SYMBOLS, readJsonBody(), SUPPORTED_TIMEFRAMES, asFiniteNumber(), isPlainObject() (+8 more)

### Community 26 - "selfcheck.ts"
Cohesion: 0.11
Nodes (16): IndicatorName, ALL_INDICATORS, bt, close, cols, headerStr, high, isWarmup (+8 more)

### Community 27 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, isolatedModules, lib, module, moduleDetection, moduleResolution, noEmit (+8 more)

### Community 28 - "compute_indicator_series"
Cohesion: 0.31
Nodes (9): _atr_series(), compute_indicator_series(), _ema(), _pos_float(), _pos_int(), _rma(), _rsi_series(), _safe_ratio() (+1 more)

### Community 29 - "backtester.ts"
Cohesion: 0.18
Nodes (14): closeTrade(), computeRequiredWarmup(), evaluateCondition(), evaluateRules(), isClose(), OpenPosition, runBacktest(), specLookback() (+6 more)

### Community 30 - "test_phase9.py"
Cohesion: 0.21
Nodes (5): make_rich_ohlcv(), test_all_expanded_indicators_produce_valid_finite_series(), test_equality_operator_isclose_and_nan_safety(), test_exit_mode_rule_false_auto_closes_when_rule_turns_false(), test_price_std_band_and_candlestick_pattern_exact_formulas()

## Knowledge Gaps
- **1 isolated node(s):** `RFC-4122`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 208 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **12 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `App.tsx` to `package.json`, `App.tsx`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `IndicatorSpec` (e.g. with `format_indicator_spec_human()` and `_spec_lookback()`) actually correct?**
  _`IndicatorSpec` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4122` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `data_fetcher.py` be split into smaller, more focused modules?**
  _Cohesion score 0.09966777408637874 - nodes in this community are weakly interconnected._
- **Why does `IndicatorSpec` connect `IndicatorSpec` to `_validate_indicator_params`, `data_fetcher.py`, `test_phase2.py`, `test_phase5.py`, `schemas.py`, `compute_indicator_series`, `test_phase9.py`, `evaluate_condition`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `run_backtest()` (e.g. with `BacktestRequest` and `TradeRecord`) actually correct?**
  _`run_backtest()` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.09878048780487805 - nodes in this community are weakly interconnected._