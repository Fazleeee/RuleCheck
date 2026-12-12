# Design System Master File — RuleCheck

> **LOGIC:** Master FinTech Design System (`Density 8/10 — Dense Financial Analytics`).
> Strictly adheres to FinTech anti-patterns: **zero AI purple/pink gradients**, high-contrast `tabular-nums` financial typography, accessible semantic states, and 3-layer CSS custom properties (`Primitive -> Semantic -> Component`).

---

**Project:** RuleCheck (Spot Crypto Strategy Backtester)
**Category:** FinTech / Institutional Trading & Quantitative Analytics
**Token files:** `design-system/rulecheck/tokens.json`, `design-system/rulecheck/tokens.css`, `frontend/src/styles/tokens.css`
**Design Dials:** Density `8/10` (Dense / Quantitative Dashboard)

---

## 1. Three-Layer Token Architecture

### Layer 1 — Primitive Scale (`--primitive-*`)
Raw institutional palette & spatial scales (never consumed directly by components):
- **Slate Neutrals:** `#0B1120` (`slate-950`), `#0F172A` (`slate-900`), `#162033` (`slate-850`), `#1E293B` (`slate-800`), `#334155` (`slate-700`), `#475569` (`slate-600`), `#A3B3C6` (`slate-400`), `#CBD5E1` (`slate-300`), `#F8FAFC` (`slate-50`)
- **Institutional Gold (Primary Action):** `#F59E0B` (`amber-500`), `#FBBF24` (`amber-400`), `#D97706` (`amber-600`)
- **Technical Cyan (Data & Active Focus):** `#0EA5E9` (`cyan-500`), `#38BDF8` (`cyan-400`), `#7DD3FC` (`cyan-300`)
- **Financial Bullish / Bearish:** `#34D399` (`emerald-400`), `#10B981` (`emerald-500`), `#FF8080` (`crimson-400`), `#EF4444` (`crimson-500`)

### Layer 2 — Semantic Tokens (`--color-*`, `--space-*`, `--radius-*`)

| Role | Value | CSS Variable | Contrast vs Surface |
|------|-------|--------------|---------------------|
| Canvas Background | `#0B1120` | `--color-bg-canvas` | Base |
| Card / Surface | `#0F172A` | `--color-bg-surface` | Elevated 1 |
| Header / Elevated | `#162033` | `--color-bg-elevated` | Elevated 2 |
| Muted / Hover | `#1E293B` | `--color-bg-muted` | Interactive |
| Foreground Primary | `#F8FAFC` | `--color-fg-primary` | `15.6:1` (AAA) |
| Foreground Secondary | `#CBD5E1` | `--color-fg-secondary` | `10.9:1` (AAA) |
| Foreground Muted | `#A3B3C6` | `--color-fg-muted` | `7.7:1` on surface / `5.8:1` on muted (AA+) |
| Primary CTA | `#F59E0B` | `--color-primary` | `9.1:1` with `--color-on-primary` (`#0B1120`) |
| Technical Accent | `#38BDF8` | `--color-accent` | `8.0:1` on surface (AA+) |
| Profit / Bullish | `#34D399` | `--color-profit` | `9.2:1` on surface (AAA) |
| Loss / Bearish | `#FF8080` | `--color-loss` | `6.7:1` on surface / `5.05:1` on muted (AA) |
| Warning / Caution | `#FBBF24` | `--color-warning` | `9.7:1` on surface (AAA) |
| Border Subtle | `#26354D` | `--color-border-subtle` | Structural hairline |
| Border Strong | `#3B4F6B` | `--color-border-strong` | Interactive border |
| Focus Ring | `#F59E0B` | `--color-focus-ring` | Visible 2px keyboard ring |

### Layer 3 — Component & Chart Tokens
- **Buttons:** `--btn-primary-bg`, `--btn-primary-hover`, `--btn-primary-fg`, `--btn-secondary-bg`, `--btn-secondary-border`, `--btn-secondary-fg`
- **Inputs & Cards:** `--input-bg`, `--input-border`, `--input-focus-border`, `--card-bg`, `--card-border`, `--card-radius`
- **Financial Charts (`lightweight-charts`):** `--chart-bg`, `--chart-grid`, `--chart-border`, `--chart-text`, `--chart-up`, `--chart-down`, `--chart-strategy`, `--chart-benchmark`

---

## 2. Typography & Numeric Precision

- **Sans Font (`--font-sans`):** `Inter`, system-ui, sans-serif (clean Swiss hierarchy)
- **Mono Font (`--font-mono`):** `JetBrains Mono`, ui-monospace, monospace
- **Numeric Alignment Rule:** Every KPI, currency amount, percentage, timestamp, candlestick metric, multiplier, and table numeric cell MUST apply `tabular-nums` (`font-variant-numeric: tabular-nums`) so columns and live updates never jitter horizontally.

---

## 3. FinTech Anti-Patterns (Strictly Forbidden)

- **No AI Purple/Pink/Magenta Gradients** (`#9312ff`, `#8b5cf6`, `#ec4899` banned)
- **No Decorative Blur Overload** (crisp 1px borders and subtle elevation shadows instead of heavy neon glow)
- **No Color-Only Financial Status** (always pair profit/loss colors with explicit `+`/`-` signs, directional SVG icons, or text badges `BUY` / `SL` / `TP` / `RULE`)
- **No Raw Hex/RGB Values in Components** (`validate-tokens.cjs` must pass with 0 violations)
- **No Emojis as UI Icons** (consistent `lucide-react` SVG icons with `aria-hidden="true"`)
- **No Placeholder-Only Inputs or Invisible Focus States**
