import { formatExitModeHuman, formatRulesHuman } from './aiWebhook';
import { EquityPoint, PdfExportRequest, TradeRecord } from './schemas';

const PAGE_W = 595.28; // A4 width in pt
const PAGE_H = 841.89; // A4 height in pt
const MARGIN_X = 28.35; // 10mm
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const BOTTOM_LIMIT = PAGE_H - 42;

type RGB = [number, number, number];

function sanitizePdfText(text: string): string {
  return text
    .replace(/\u2014/g, ' - ')
    .replace(/[\u2013\u2212]/g, '-')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2260/g, '!=')
    .replace(/\u221e/g, 'Inf')
    .replace(/\u2022/g, '*')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[^\x20-\x7E]/g, '?');
}

function escapePdfString(raw: string): string {
  return sanitizePdfText(raw)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fmtUsd(val: number, signed = false): string {
  const prefix = signed && val > 0 ? '+' : val < 0 ? '-' : '';
  return `${prefix}$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtPrice(val: number): string {
  const abs = Math.abs(val);
  const decimals = abs > 0 && abs < 1 ? 5 : abs < 100 ? 3 : 2;
  return `$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: decimals,
  })}`;
}

function fmtPct(val: number, signed = false): string {
  const prefix = signed && val > 0 ? '+' : val < 0 ? '-' : '';
  return `${prefix}${Math.abs(val).toFixed(2)}%`;
}

function fmtTs(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function approxTextWidth(text: string, fontSize: number, bold = false): number {
  return sanitizePdfText(text).length * fontSize * (bold ? 0.54 : 0.5);
}

function wrapTextLines(text: string, maxWidthPt: number, fontSize: number): string[] {
  const lines: string[] = [];
  for (const rawPara of text.split(/\r?\n/)) {
    const cleanPara = rawPara
      .replace(/^\s*#{1,6}\s*/, '')
      .replace(/\*\*/g, '')
      .replace(/__/g, '')
      .replace(/`/g, '')
      .trim();
    if (!cleanPara) {
      lines.push('');
      continue;
    }
    const words = cleanPara.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (approxTextWidth(candidate, fontSize) <= maxWidthPt || !current) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

class SimplePdfDoc {
  pages: string[][] = [[]];
  y = MARGIN_X;

  private cmd(s: string): void {
    this.pages[this.pages.length - 1].push(s);
  }

  addPage(): void {
    this.pages.push([]);
    this.y = MARGIN_X;
  }

  ensureSpace(heightNeeded: number): void {
    if (this.y + heightNeeded > BOTTOM_LIMIT) {
      this.addPage();
    }
  }

  private pdfY(topY: number): number {
    return PAGE_H - topY;
  }

  fillRect(x: number, topY: number, w: number, h: number, rgb: RGB): void {
    const [r, g, b] = rgb.map((c) => (c / 255).toFixed(3));
    const py = (this.pdfY(topY) - h).toFixed(2);
    this.cmd(`${r} ${g} ${b} rg ${x.toFixed(2)} ${py} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  strokeRect(x: number, topY: number, w: number, h: number, rgb: RGB, lineW = 0.6): void {
    const [r, g, b] = rgb.map((c) => (c / 255).toFixed(3));
    const py = (this.pdfY(topY) - h).toFixed(2);
    this.cmd(
      `${lineW.toFixed(2)} w ${r} ${g} ${b} RG ${x.toFixed(2)} ${py} ${w.toFixed(2)} ${h.toFixed(
        2
      )} re S`
    );
  }

  line(
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    rgb: RGB,
    lineW = 0.6,
    dashed = false
  ): void {
    const [r, g, b] = rgb.map((c) => (c / 255).toFixed(3));
    const dashCmd = dashed ? '[3 3] 0 d' : '[] 0 d';
    this.cmd(
      `q ${dashCmd} ${lineW.toFixed(2)} w ${r} ${g} ${b} RG ${x1.toFixed(2)} ${this.pdfY(
        topY1
      ).toFixed(2)} m ${x2.toFixed(2)} ${this.pdfY(topY2).toFixed(2)} l S Q`
    );
  }

  polyline(points: Array<[number, number]>, rgb: RGB, lineW = 1.4, dashed = false): void {
    if (points.length < 2) return;
    const [r, g, b] = rgb.map((c) => (c / 255).toFixed(3));
    const dashCmd = dashed ? '[3 2] 0 d' : '[] 0 d';
    const parts: string[] = [
      `q ${dashCmd} ${lineW.toFixed(2)} w ${r} ${g} ${b} RG`,
      `${points[0][0].toFixed(2)} ${this.pdfY(points[0][1]).toFixed(2)} m`,
    ];
    for (let i = 1; i < points.length; i++) {
      parts.push(`${points[i][0].toFixed(2)} ${this.pdfY(points[i][1]).toFixed(2)} l`);
    }
    parts.push('S Q');
    this.cmd(parts.join(' '));
  }

  text(
    str: string,
    x: number,
    baselineTopY: number,
    size: number,
    rgb: RGB,
    opts?: { bold?: boolean; align?: 'L' | 'C' | 'R'; boxWidth?: number }
  ): void {
    const bold = opts?.bold ?? false;
    const align = opts?.align ?? 'L';
    const fontKey = bold ? '/F2' : '/F1';
    const [r, g, b] = rgb.map((c) => (c / 255).toFixed(3));
    let drawX = x;
    if (opts?.boxWidth !== undefined && align !== 'L') {
      const w = approxTextWidth(str, size, bold);
      if (align === 'R') drawX = x + opts.boxWidth - w;
      else if (align === 'C') drawX = x + (opts.boxWidth - w) / 2;
    }
    const py = this.pdfY(baselineTopY).toFixed(2);
    this.cmd(
      `BT ${fontKey} ${size.toFixed(1)} Tf ${r} ${g} ${b} rg ${drawX.toFixed(
        2
      )} ${py} Td (${escapePdfString(str)}) Tj ET`
    );
  }

  sectionHeading(title: string): void {
    this.ensureSpace(26);
    this.fillRect(MARGIN_X, this.y, CONTENT_W, 17, [241, 245, 249]);
    this.fillRect(MARGIN_X, this.y, 3, 17, [139, 44, 245]);
    this.text(title, MARGIN_X + 8, this.y + 12, 9.5, [15, 23, 42], { bold: true });
    this.y += 23;
  }

  buildBytes(): Uint8Array {
    const totalPages = this.pages.length;
    const generatedUtc = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    for (let i = 0; i < totalPages; i++) {
      const footerY = PAGE_H - 20;
      const [r, g, b] = [148, 163, 184].map((c) => (c / 255).toFixed(3));
      const py = (PAGE_H - footerY).toFixed(2);
      const footerLeft = `RuleCheck Quantitative Backtester  |  Generated ${generatedUtc}`;
      const footerRight = `Halaman ${i + 1} dari ${totalPages}`;
      this.pages[i].push(
        `BT /F1 7.5 Tf ${r} ${g} ${b} rg ${MARGIN_X.toFixed(2)} ${py} Td (${escapePdfString(
          footerLeft
        )}) Tj ET`
      );
      const rw = approxTextWidth(footerRight, 7.5);
      this.pages[i].push(
        `BT /F1 7.5 Tf ${r} ${g} ${b} rg ${(MARGIN_X + CONTENT_W - rw).toFixed(
          2
        )} ${py} Td (${escapePdfString(footerRight)}) Tj ET`
      );
    }

    // Object layout:
    // 1: Catalog, 2: Pages, 3: Font Helvetica (/F1), 4: Font Helvetica-Bold (/F2)
    // For each page p (0..totalPages-1): Page obj = 5 + p*2, Content stream obj = 6 + p*2
    const objects: string[] = [];
    const pageObjIds: number[] = [];
    for (let p = 0; p < totalPages; p++) pageObjIds.push(5 + p * 2);

    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    objects.push(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds
        .map((id) => `${id} 0 R`)
        .join(' ')}] /Count ${totalPages} >>\nendobj\n`
    );
    objects.push(
      '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n'
    );
    objects.push(
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n'
    );

    for (let p = 0; p < totalPages; p++) {
      const pageId = 5 + p * 2;
      const streamId = 6 + p * 2;
      const streamContent = this.pages[p].join('\n');
      objects.push(
        `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(
          2
        )} ${PAGE_H.toFixed(
          2
        )}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>\nendobj\n`
      );
      objects.push(
        `${streamId} 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`
      );
    }

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(pdf.length);
      pdf += obj;
    }
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${
      objects.length + 1
    } /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i++) {
      bytes[i] = pdf.charCodeAt(i) & 0xff;
    }
    return bytes;
  }
}

function drawEquityAndDrawdownCharts(
  doc: SimplePdfDoc,
  curve: EquityPoint[],
  initialCapital: number
): void {
  const boxH = 165;
  doc.ensureSpace(boxH + 10);
  const x0 = MARGIN_X;
  const y0 = doc.y;

  doc.fillRect(x0, y0, CONTENT_W, boxH, [248, 250, 252]);
  doc.strokeRect(x0, y0, CONTENT_W, boxH, [203, 213, 225], 0.7);

  if (curve.length < 2) {
    doc.text('Data ekuitas terlalu pendek untuk digambar.', x0 + 16, y0 + 82, 8.5, [
      100,
      116,
      139,
    ]);
    doc.y += boxH + 10;
    return;
  }

  // Downsample up to 240 points for compact vector output
  const step = Math.max(1, Math.floor(curve.length / 240));
  const sampled: EquityPoint[] = [];
  for (let i = 0; i < curve.length; i += step) sampled.push(curve[i]);
  if (sampled[sampled.length - 1] !== curve[curve.length - 1]) {
    sampled.push(curve[curve.length - 1]);
  }

  const plotX = x0 + 52;
  const plotW = CONTENT_W - 62;

  // Upper chart: Equity vs Buy & Hold
  const eqTop = y0 + 18;
  const eqH = 84;
  let minEq = initialCapital;
  let maxEq = initialCapital;
  for (const p of sampled) {
    minEq = Math.min(minEq, p.equity, p.buy_hold_equity);
    maxEq = Math.max(maxEq, p.equity, p.buy_hold_equity);
  }
  const eqSpan = Math.max(1e-6, maxEq - minEq);

  doc.text('Strategy (Ungu) vs Buy & Hold (Abu Putus-putus)', plotX, y0 + 12, 7.5, [
    51,
    65,
    85,
  ], { bold: true });

  for (const frac of [0, 0.5, 1]) {
    const gy = eqTop + eqH * frac;
    doc.line(plotX, gy, plotX + plotW, gy, [226, 232, 240], 0.5, true);
    const val = maxEq - frac * eqSpan;
    doc.text(fmtUsd(val), x0 + 4, gy + 2.5, 6.5, [100, 116, 139]);
  }

  const stratPts: Array<[number, number]> = [];
  const bhPts: Array<[number, number]> = [];
  const ddPts: Array<[number, number]> = [];

  let peak = initialCapital;
  let maxDd = 0.01;
  const ddVals: number[] = [];
  for (const p of sampled) {
    if (p.equity > peak) peak = p.equity;
    const dd = peak > 0 ? ((peak - p.equity) / peak) * 100.0 : 0;
    ddVals.push(dd);
    if (dd > maxDd) maxDd = dd;
  }

  // Lower chart: Drawdown %
  const ddTop = y0 + 118;
  const ddH = 34;

  for (let i = 0; i < sampled.length; i++) {
    const px = plotX + (i / (sampled.length - 1)) * plotW;
    const pyStrat = eqTop + ((maxEq - sampled[i].equity) / eqSpan) * eqH;
    const pyBh = eqTop + ((maxEq - sampled[i].buy_hold_equity) / eqSpan) * eqH;
    const pyDd = ddTop + (ddVals[i] / maxDd) * ddH;
    stratPts.push([px, pyStrat]);
    bhPts.push([px, pyBh]);
    ddPts.push([px, pyDd]);
  }

  doc.polyline(bhPts, [148, 163, 184], 1.1, true);
  doc.polyline(stratPts, [139, 44, 245], 1.6, false);

  doc.text('Drawdown (%)', plotX, ddTop - 4, 7, [100, 116, 139], { bold: true });
  doc.line(plotX, ddTop, plotX + plotW, ddTop, [226, 232, 240], 0.5, false);
  doc.line(plotX, ddTop + ddH, plotX + plotW, ddTop + ddH, [226, 232, 240], 0.5, true);
  doc.text('0.0%', x0 + 4, ddTop + 3, 6.5, [100, 116, 139]);
  doc.text(`-${maxDd.toFixed(1)}%`, x0 + 4, ddTop + ddH + 2, 6.5, [225, 29, 72]);
  doc.polyline(ddPts, [225, 29, 72], 1.2, false);

  doc.y += boxH + 12;
}

const TRADE_COLS: Array<{ title: string; width: number; align: 'L' | 'C' | 'R' }> = [
  { title: '#', width: 22, align: 'C' },
  { title: 'Entry UTC', width: 82, align: 'L' },
  { title: 'Exit UTC', width: 82, align: 'L' },
  { title: 'Entry Price', width: 66, align: 'R' },
  { title: 'Exit Price', width: 66, align: 'R' },
  { title: 'Bars', width: 32, align: 'C' },
  { title: 'Reason', width: 62, align: 'C' },
  { title: 'PnL ($)', width: 68, align: 'R' },
  { title: 'PnL (%)', width: 58.58, align: 'R' },
];

function drawTradesTableHeader(doc: SimplePdfDoc): void {
  doc.fillRect(MARGIN_X, doc.y, CONTENT_W, 17, [15, 23, 42]);
  let cx = MARGIN_X + 3;
  for (const col of TRADE_COLS) {
    doc.text(col.title, cx, doc.y + 11.5, 7.2, [248, 250, 252], {
      bold: true,
      align: col.align,
      boxWidth: col.width - 6,
    });
    cx += col.width;
  }
  doc.y += 17;
}

function drawTradesTable(doc: SimplePdfDoc, trades: TradeRecord[]): void {
  if (trades.length === 0) {
    doc.ensureSpace(20);
    doc.text(
      'Tidak ada transaksi (0 trades) yang tereksekusi pada periode pengujian ini.',
      MARGIN_X,
      doc.y + 11,
      8.5,
      [100, 116, 139]
    );
    doc.y += 18;
    return;
  }

  doc.ensureSpace(36);
  drawTradesTableHeader(doc);

  const exitLabels: Record<string, string> = {
    rule: 'Rule',
    stop_loss: 'Stop Loss',
    take_profit: 'Take Profit',
    end_of_period: 'End Period',
  };

  const rowH = 15;
  for (let idx = 0; idx < trades.length; idx++) {
    const t = trades[idx];
    if (doc.y + rowH > BOTTOM_LIMIT) {
      doc.addPage();
      drawTradesTableHeader(doc);
    }
    if (idx % 2 === 1) {
      doc.fillRect(MARGIN_X, doc.y, CONTENT_W, rowH, [248, 250, 252]);
    }
    const cells = [
      String(idx + 1),
      fmtTs(t.entry_time),
      fmtTs(t.exit_time),
      fmtPrice(t.entry_price),
      fmtPrice(t.exit_price),
      String(t.duration_bars),
      exitLabels[t.exit_reason] ?? t.exit_reason,
      fmtUsd(t.pnl_amount, true),
      fmtPct(t.pnl_pct, true),
    ];

    let cx = MARGIN_X + 3;
    for (let c = 0; c < TRADE_COLS.length; c++) {
      const col = TRADE_COLS[c];
      const isPnl = c >= 7;
      const color: RGB = isPnl
        ? t.pnl_amount >= 0
          ? [5, 150, 105]
          : [225, 29, 72]
        : [30, 41, 59];
      doc.text(cells[c], cx, doc.y + 10.5, 7.0, color, {
        bold: isPnl,
        align: col.align,
        boxWidth: col.width - 6,
      });
      cx += col.width;
    }
    doc.y += rowH;
  }
}

export function generateBacktestPdf(payload: PdfExportRequest): Uint8Array {
  const req = payload.request;
  const m = payload.metrics;
  const stratTitle = (
    payload.strategy_name || `Strategi ${req.symbol} (${req.timeframe})`
  ).trim();

  const doc = new SimplePdfDoc();

  // 1. Top Dark Header Banner
  doc.fillRect(MARGIN_X, doc.y, CONTENT_W, 58, [15, 23, 42]);
  doc.fillRect(MARGIN_X, doc.y, 6, 58, [139, 44, 245]);
  doc.text(`RuleCheck Report - ${stratTitle}`, MARGIN_X + 14, doc.y + 19, 13, [248, 250, 252], {
    bold: true,
  });

  const slStr = req.stop_loss_pct !== null ? `${req.stop_loss_pct}%` : 'OFF';
  const tpStr = req.take_profit_pct !== null ? `${req.take_profit_pct}%` : 'OFF';
  doc.text(
    `Pair: ${req.symbol}  |  Timeframe: ${req.timeframe}  |  Periode: ${req.start_date} s/d ${req.end_date}`,
    MARGIN_X + 14,
    doc.y + 35,
    8.2,
    [148, 163, 184]
  );
  doc.text(
    `Modal Awal: ${fmtUsd(req.initial_capital)}  |  Posisi: ${req.position_size_pct}%  |  Fee: ${req.fee_pct}%  |  Slippage: ${req.slippage_pct}%  |  SL: ${slStr}  |  TP: ${tpStr}`,
    MARGIN_X + 14,
    doc.y + 48,
    8.0,
    [148, 163, 184]
  );
  doc.y += 70;

  // 2. Strategy Rules Summary
  doc.sectionHeading('1. Konfigurasi Aturan Strategi');
  const entryLines = wrapTextLines(
    `Rules (${req.entry_logic}): ${formatRulesHuman(req.entry_rules, req.entry_logic)}`,
    CONTENT_W - 8,
    8.3
  );
  for (const ln of entryLines) {
    doc.ensureSpace(13);
    doc.text(ln, MARGIN_X + 4, doc.y + 9, 8.3, [30, 41, 59]);
    doc.y += 12.5;
  }
  const exitLines = wrapTextLines(
    `Exit Mode: ${formatExitModeHuman(req)}`,
    CONTENT_W - 8,
    8.3
  );
  for (const ln of exitLines) {
    doc.ensureSpace(13);
    doc.text(ln, MARGIN_X + 4, doc.y + 9, 8.3, [71, 85, 105]);
    doc.y += 12.5;
  }
  doc.y += 6;

  // 3. Performance Metrics Grid
  doc.sectionHeading('2. Ringkasan Metrik Performa vs Buy & Hold');
  const alphaPct = m.total_return_pct - m.buy_and_hold_return_pct;
  const pfStr =
    m.profit_factor !== null
      ? m.profit_factor.toFixed(2)
      : m.winning_trades > 0
      ? 'Inf (Tanpa Loss)'
      : '-';

  const metricRows: Array<[string, string, string, string]> = [
    [
      'Total Return Strategi',
      fmtPct(m.total_return_pct, true),
      'Buy & Hold Return',
      fmtPct(m.buy_and_hold_return_pct, true),
    ],
    [
      'Alpha vs Buy & Hold',
      fmtPct(alphaPct, true),
      'Modal Akhir',
      fmtUsd(m.final_equity),
    ],
    [
      'Net Profit',
      fmtUsd(m.net_profit, true),
      'Max Drawdown',
      m.max_drawdown_pct > 0 ? `-${m.max_drawdown_pct.toFixed(2)}%` : '0.00%',
    ],
    [
      'Win Rate',
      `${m.win_rate_pct.toFixed(2)}% (${m.winning_trades}W / ${m.losing_trades}L)`,
      'Profit Factor',
      pfStr,
    ],
    [
      'Total Transaksi',
      String(m.total_trades),
      'Avg Win / Avg Loss',
      `${fmtPct(m.avg_win_pct, true)} / ${fmtPct(m.avg_loss_pct)}`,
    ],
  ];

  const colPairW = (CONTENT_W - 16) / 2;
  for (const [lk, lv, rk, rv] of metricRows) {
    doc.ensureSpace(16);
    doc.text(lk, MARGIN_X + 2, doc.y + 10.5, 8.2, [71, 85, 105]);
    doc.text(lv, MARGIN_X, doc.y + 10.5, 8.4, [15, 23, 42], {
      bold: true,
      align: 'R',
      boxWidth: colPairW,
    });
    doc.line(MARGIN_X, doc.y + 14, MARGIN_X + colPairW, doc.y + 14, [226, 232, 240], 0.5);

    const rx = MARGIN_X + colPairW + 16;
    doc.text(rk, rx + 2, doc.y + 10.5, 8.2, [71, 85, 105]);
    doc.text(rv, rx, doc.y + 10.5, 8.4, [15, 23, 42], {
      bold: true,
      align: 'R',
      boxWidth: colPairW,
    });
    doc.line(rx, doc.y + 14, rx + colPairW, doc.y + 14, [226, 232, 240], 0.5);
    doc.y += 16;
  }
  doc.y += 8;

  // 4. Vector Equity & Drawdown Chart
  doc.sectionHeading('3. Grafik Pertumbuhan Ekuitas & Drawdown');
  drawEquityAndDrawdownCharts(doc, payload.equity_curve, m.initial_capital);

  // 5. Optional AI Evaluation Narrative
  let tradesSecNum = 4;
  if (payload.ai_narrative && payload.ai_narrative.trim()) {
    doc.sectionHeading('4. Evaluasi Strategi AI (n8n Review)');
    const aiLines = wrapTextLines(payload.ai_narrative, CONTENT_W - 16, 8.2);
    for (const ln of aiLines) {
      doc.ensureSpace(13);
      if (ln) {
        doc.text(ln, MARGIN_X + 8, doc.y + 9.5, 8.2, [30, 41, 59]);
      }
      doc.y += 12;
    }
    doc.y += 8;
    tradesSecNum = 5;
  }

  // 6. Trade History Table
  doc.sectionHeading(`${tradesSecNum}. Riwayat Transaksi (${payload.trades.length} Trade)`);
  drawTradesTable(doc, payload.trades);

  return doc.buildBytes();
}
