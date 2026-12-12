from __future__ import annotations

from datetime import datetime, timezone
import io
import re

from fpdf import FPDF
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.dates import AutoDateLocator, ConciseDateFormatter
from matplotlib.figure import Figure
import numpy as np

from app.schemas import EquityPoint, PdfExportRequest, TradeRecord
from app.services.ai_webhook import format_exit_mode_human, format_rules_human

_UNICODE_REPLACEMENTS: tuple[tuple[str, str], ...] = (
    ("\u2014", " - "),
    ("\u2013", "-"),
    ("\u2212", "-"),
    ("\u2265", ">="),
    ("\u2264", "<="),
    ("\u2260", "!="),
    ("\u221e", "Inf"),
    ("\u2022", "*"),
    ("\u2192", "->"),
    ("\u2190", "<-"),
    ("\u2018", "'"),
    ("\u2019", "'"),
    ("\u201c", '"'),
    ("\u201d", '"'),
    ("\u2026", "..."),
    ("\u00a0", " "),
    ("\t", "  "),
)


def sanitize_pdf_text(text: str) -> str:
    """Normalize arbitrary Unicode text into safe Latin-1 characters for fpdf2 Helvetica."""
    out = text
    for src, dst in _UNICODE_REPLACEMENTS:
        out = out.replace(src, dst)
    return out.encode("latin-1", "replace").decode("latin-1")


def clean_markdown_for_pdf(text: str) -> str:
    cleaned_lines: list[str] = []
    for raw_line in text.splitlines():
        line = re.sub(r"^\s*#{1,6}\s*", "", raw_line)
        line = line.replace("**", "").replace("__", "").replace("`", "")
        cleaned_lines.append(line)
    return sanitize_pdf_text("\n".join(cleaned_lines).strip())


def _fmt_usd(val: float, signed: bool = False) -> str:
    prefix = "+" if signed and val > 0 else ("-" if val < 0 else "")
    return f"{prefix}${abs(val):,.2f}"


def _fmt_price(val: float) -> str:
    abs_v = abs(val)
    if 0 < abs_v < 1:
        return f"${val:,.6f}"
    if 1 <= abs_v < 100:
        return f"${val:,.4f}"
    return f"${val:,.2f}"


def _fmt_pct(val: float, signed: bool = False) -> str:
    prefix = "+" if signed and val > 0 else ("-" if val < 0 else "")
    return f"{prefix}{abs(val):.2f}%"


def _fmt_ts(unix_sec: int) -> str:
    return datetime.fromtimestamp(unix_sec, tz=timezone.utc).strftime("%Y-%m-%d %H:%M")


def _render_equity_and_drawdown_png(
    equity_curve: list[EquityPoint], initial_capital: float
) -> io.BytesIO:
    """Render two-panel Equity + Underwater Drawdown chart using thread-safe OO Matplotlib."""
    fig = Figure(figsize=(8.2, 4.3), dpi=160, facecolor="#ffffff")
    gs = fig.add_gridspec(2, 1, height_ratios=[2.0, 1.0], hspace=0.34)
    ax_eq = fig.add_subplot(gs[0])
    ax_dd = fig.add_subplot(gs[1], sharex=ax_eq)

    if equity_curve:
        dates = [datetime.fromtimestamp(pt.time, tz=timezone.utc) for pt in equity_curve]
        eq_vals = np.array([pt.equity for pt in equity_curve], dtype="float64")
        bh_vals = np.array([pt.buy_hold_equity for pt in equity_curve], dtype="float64")

        peaks = np.maximum.accumulate(
            np.concatenate((np.array([initial_capital], dtype="float64"), eq_vals))
        )[1:]
        dd_vals = np.where(peaks > 0.0, ((eq_vals - peaks) / peaks) * 100.0, 0.0)

        ax_eq.plot(dates, eq_vals, color="#059669", linewidth=1.6, label="Strategy Equity")
        ax_eq.plot(
            dates,
            bh_vals,
            color="#64748b",
            linewidth=1.2,
            linestyle="--",
            label="Buy & Hold",
        )
        ax_eq.legend(loc="upper left", frameon=True, fontsize=8)

        ax_dd.plot(dates, dd_vals, color="#e11d48", linewidth=1.1)
        ax_dd.fill_between(dates, dd_vals, 0.0, color="#fda4af", alpha=0.45)

        if len(dates) > 1 and dates[0] != dates[-1]:
            locator = AutoDateLocator(minticks=3, maxticks=7)
            formatter = ConciseDateFormatter(locator)
            ax_dd.xaxis.set_major_locator(locator)
            ax_dd.xaxis.set_major_formatter(formatter)
    else:
        ax_eq.text(0.5, 0.5, "Data kurva ekuitas kosong", ha="center", va="center", fontsize=9)
        ax_dd.text(0.5, 0.5, "Tidak ada drawdown", ha="center", va="center", fontsize=8)

    ax_eq.set_title(
        "Pertumbuhan Ekuitas: Strategy vs Buy & Hold ($)",
        fontsize=9.5,
        fontweight="bold",
        color="#0f172a",
        loc="left",
    )
    ax_eq.set_ylabel("USD ($)", fontsize=8, color="#334155")
    ax_eq.grid(True, color="#e2e8f0", linewidth=0.6)
    ax_eq.tick_params(labelsize=7.5, labelbottom=False)

    ax_dd.set_title(
        "Underwater Drawdown (%)",
        fontsize=8.5,
        fontweight="bold",
        color="#0f172a",
        loc="left",
    )
    ax_dd.set_ylabel("DD (%)", fontsize=8, color="#334155")
    ax_dd.grid(True, color="#e2e8f0", linewidth=0.6)
    ax_dd.tick_params(labelsize=7.5)
    ax_dd.set_ylim(top=0.5)

    for ax in (ax_eq, ax_dd):
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)
        ax.spines["left"].set_color("#cbd5e1")
        ax.spines["bottom"].set_color("#cbd5e1")

    fig.subplots_adjust(left=0.09, right=0.98, top=0.92, bottom=0.11)
    buf = io.BytesIO()
    FigureCanvasAgg(fig).print_png(buf)
    buf.seek(0)
    return buf


class _BacktestReportPDF(FPDF):
    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(100, 116, 139)
        self.cell(
            95,
            6,
            "RuleCheck - Crypto Strategy Backtester Report",
            align="L",
        )
        self.cell(
            95,
            6,
            f"Halaman {self.page_no()} / {{nb}}",
            align="R",
        )


def _section_heading(pdf: _BacktestReportPDF, title: str) -> None:
    pdf.set_font("Helvetica", "B", 10.5)
    pdf.set_text_color(15, 23, 42)
    pdf.set_fill_color(241, 245, 249)
    pdf.cell(
        190,
        7,
        f"  {sanitize_pdf_text(title)}",
        fill=True,
        new_x="LMARGIN",
        new_y="NEXT",
    )
    pdf.ln(1.5)


_TRADE_COLS: tuple[tuple[str, float, str], ...] = (
    ("#", 10.0, "C"),
    ("Waktu Beli (UTC)", 31.0, "L"),
    ("Waktu Jual (UTC)", 31.0, "L"),
    ("Harga Beli", 24.0, "R"),
    ("Harga Jual", 24.0, "R"),
    ("Bar", 12.0, "C"),
    ("Alasan Exit", 22.0, "C"),
    ("PnL ($)", 19.0, "R"),
    ("PnL (%)", 17.0, "R"),
)


def _draw_trades_header(pdf: _BacktestReportPDF) -> None:
    pdf.set_font("Helvetica", "B", 7.5)
    pdf.set_fill_color(15, 23, 42)
    pdf.set_text_color(248, 250, 252)
    for col_title, width, align in _TRADE_COLS:
        pdf.cell(width, 6.5, col_title, border=0, align=align, fill=True)
    pdf.ln(6.5)


def _draw_trades_table(pdf: _BacktestReportPDF, trades: list[TradeRecord]) -> None:
    if not trades:
        pdf.set_font("Helvetica", "I", 9)
        pdf.set_text_color(100, 116, 139)
        pdf.cell(
            190,
            8,
            "Tidak ada transaksi (0 trades) yang tereksekusi pada periode pengujian ini.",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        return

    if pdf.get_y() + 18 > pdf.page_break_trigger:
        pdf.add_page()

    _draw_trades_header(pdf)
    row_h = 5.8
    exit_labels = {
        "rule": "Rule",
        "stop_loss": "Stop Loss",
        "take_profit": "Take Profit",
        "end_of_period": "End Period",
    }

    for idx, t in enumerate(trades, start=1):
        if pdf.get_y() + row_h > pdf.page_break_trigger:
            pdf.add_page()
            _draw_trades_header(pdf)

        if idx % 2 == 0:
            pdf.set_fill_color(248, 250, 252)
        else:
            pdf.set_fill_color(255, 255, 255)

        pdf.set_font("Helvetica", "", 7.3)
        pdf.set_text_color(30, 41, 59)

        cells = [
            str(idx),
            _fmt_ts(t.entry_time),
            _fmt_ts(t.exit_time),
            _fmt_price(t.entry_price),
            _fmt_price(t.exit_price),
            str(t.duration_bars),
            exit_labels.get(t.exit_reason, t.exit_reason),
            _fmt_usd(t.pnl_amount, signed=True),
            _fmt_pct(t.pnl_pct, signed=True),
        ]

        for col_i, ((_, width, align), val) in enumerate(zip(_TRADE_COLS, cells)):
            if col_i in (7, 8):
                if t.pnl_amount >= 0:
                    pdf.set_text_color(5, 150, 105)
                else:
                    pdf.set_text_color(225, 29, 72)
                pdf.set_font("Helvetica", "B", 7.3)
            else:
                pdf.set_text_color(30, 41, 59)
                pdf.set_font("Helvetica", "", 7.3)

            pdf.cell(width, row_h, sanitize_pdf_text(val), border=0, align=align, fill=True)
        pdf.ln(row_h)


def generate_backtest_pdf(payload: PdfExportRequest) -> bytes:
    """Generate a complete, stateless A4 research PDF from already-computed backtest results."""
    req = payload.request
    m = payload.metrics
    strat_title = sanitize_pdf_text(
        (payload.strategy_name or f"Strategi {req.symbol} ({req.timeframe})").strip()
    )

    pdf = _BacktestReportPDF(orientation="P", unit="mm", format="A4")
    pdf.alias_nb_pages()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.set_margins(left=10, top=10, right=10)
    pdf.add_page()

    # 1. Top Dark Header Banner
    pdf.set_fill_color(15, 23, 42)
    pdf.rect(10, 10, 190, 24, style="F")
    pdf.set_fill_color(16, 185, 129)
    pdf.rect(10, 10, 3.5, 24, style="F")

    pdf.set_xy(17, 13)
    pdf.set_font("Helvetica", "B", 14)
    pdf.set_text_color(248, 250, 252)
    pdf.cell(178, 7, f"RuleCheck Report - {strat_title}", new_x="LMARGIN", new_y="NEXT")

    pdf.set_x(17)
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(148, 163, 184)
    sl_str = f"{req.stop_loss_pct:g}%" if req.stop_loss_pct is not None else "OFF"
    tp_str = f"{req.take_profit_pct:g}%" if req.take_profit_pct is not None else "OFF"
    meta_line_1 = (
        f"Pair: {req.symbol}  |  Timeframe: {req.timeframe}  |  "
        f"Periode: {req.start_date} s/d {req.end_date}"
    )
    meta_line_2 = (
        f"Modal Awal: {_fmt_usd(req.initial_capital)}  |  Posisi: {req.position_size_pct:g}%  |  "
        f"Fee: {req.fee_pct:g}%  |  Slippage: {req.slippage_pct:g}%  |  SL: {sl_str}  |  TP: {tp_str}"
    )
    pdf.cell(178, 5, sanitize_pdf_text(meta_line_1), new_x="LMARGIN", new_y="NEXT")
    pdf.set_x(17)
    pdf.cell(178, 5, sanitize_pdf_text(meta_line_2), new_x="LMARGIN", new_y="NEXT")
    pdf.set_y(38)

    # 2. Strategy Rules Summary
    _section_heading(pdf, "1. Konfigurasi Aturan Strategi")
    entry_str = format_rules_human(req.entry_rules, req.entry_logic)
    exit_str = format_exit_mode_human(req)

    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(5, 150, 105)
    pdf.cell(28, 5.5, f"Entry ({req.entry_logic}):")
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(30, 41, 59)
    pdf.multi_cell(162, 5.5, sanitize_pdf_text(entry_str), new_x="LMARGIN", new_y="NEXT")

    pdf.set_font("Helvetica", "B", 8.5)
    pdf.set_text_color(217, 119, 6)
    pdf.cell(28, 5.5, f"Exit ({req.exit_logic}):")
    pdf.set_font("Helvetica", "", 8.5)
    pdf.set_text_color(30, 41, 59)
    pdf.multi_cell(162, 5.5, sanitize_pdf_text(exit_str), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(2.5)

    # 3. Performance Metrics Grid
    _section_heading(pdf, "2. Ringkasan Metrik Performa vs Buy & Hold")
    alpha_pct = m.total_return_pct - m.buy_and_hold_return_pct
    if m.profit_factor is not None:
        pf_str = f"{m.profit_factor:.2f}"
    elif m.winning_trades > 0:
        pf_str = "Inf (Tanpa Loss)"
    else:
        pf_str = "-"

    metric_rows = [
        ("Total Return Strategi", _fmt_pct(m.total_return_pct, True), "Buy & Hold Return", _fmt_pct(m.buy_and_hold_return_pct, True)),
        ("Alpha vs Buy & Hold", _fmt_pct(alpha_pct, True), "Modal Akhir", _fmt_usd(m.final_equity)),
        ("Net Profit", _fmt_usd(m.net_profit, True), "Max Drawdown", f"-{m.max_drawdown_pct:.2f}%" if m.max_drawdown_pct > 0 else "0.00%"),
        ("Win Rate", f"{m.win_rate_pct:.2f}% ({m.winning_trades}W / {m.losing_trades}L)", "Profit Factor", pf_str),
        ("Total Transaksi", str(m.total_trades), "Avg Win / Avg Loss", f"{_fmt_pct(m.avg_win_pct, True)} / {_fmt_pct(m.avg_loss_pct)}"),
    ]

    for left_k, left_v, right_k, right_v in metric_rows:
        pdf.set_font("Helvetica", "", 8.2)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(45, 6, left_k, border="B")
        pdf.set_font("Helvetica", "B", 8.5)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(48, 6, sanitize_pdf_text(left_v), border="B", align="R")

        pdf.cell(4, 6, "")

        pdf.set_font("Helvetica", "", 8.2)
        pdf.set_text_color(71, 85, 105)
        pdf.cell(45, 6, right_k, border="B")
        pdf.set_font("Helvetica", "B", 8.5)
        pdf.set_text_color(15, 23, 42)
        pdf.cell(48, 6, sanitize_pdf_text(right_v), border="B", align="R", new_x="LMARGIN", new_y="NEXT")

    pdf.ln(3.5)

    # 4. Two-Panel Chart (Equity + Drawdown)
    _section_heading(pdf, "3. Grafik Pertumbuhan Ekuitas & Drawdown")
    chart_png = _render_equity_and_drawdown_png(payload.equity_curve, m.initial_capital)
    if pdf.get_y() + 95 > pdf.page_break_trigger:
        pdf.add_page()
    pdf.image(chart_png, x=11, w=188)
    pdf.ln(3)

    # 5. Optional AI Evaluation Narrative
    if payload.ai_narrative and payload.ai_narrative.strip():
        cleaned_ai = clean_markdown_for_pdf(payload.ai_narrative)
        if cleaned_ai:
            if pdf.get_y() + 28 > pdf.page_break_trigger:
                pdf.add_page()
            _section_heading(pdf, "4. Evaluasi Strategi AI (n8n Review)")
            pdf.set_font("Helvetica", "", 8.5)
            pdf.set_text_color(30, 41, 59)
            pdf.set_fill_color(248, 250, 252)
            pdf.multi_cell(
                190,
                5.2,
                cleaned_ai,
                border=1,
                fill=True,
                new_x="LMARGIN",
                new_y="NEXT",
            )
            pdf.ln(3.5)
            trades_sec_num = 5
        else:
            trades_sec_num = 4
    else:
        trades_sec_num = 4

    # 6. Paginated Trade History Table
    _section_heading(pdf, f"{trades_sec_num}. Riwayat Transaksi ({len(payload.trades)} Trade)")
    _draw_trades_table(pdf, payload.trades)

    return bytes(pdf.output())
