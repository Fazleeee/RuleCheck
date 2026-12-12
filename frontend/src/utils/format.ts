import {
  AiEvaluateRequestPayload,
  AiEvaluateResponse,
  BacktestRequestPayload,
  BacktestResponse,
  PdfExportRequestPayload,
} from '../types/backtest';

const usdStandard = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatUsd(amount: number, signed = false): string {
  const formatted = usdStandard.format(Math.abs(amount));
  if (amount < 0) return `-${formatted}`;
  if (signed && amount > 0) return `+${formatted}`;
  return formatted;
}

export function formatCryptoPrice(price: number): string {
  const abs = Math.abs(price);
  let maxDecimals = 2;
  let minDecimals = 2;
  if (abs > 0 && abs < 1) {
    minDecimals = 4;
    maxDecimals = 6;
  } else if (abs >= 1 && abs < 100) {
    minDecimals = 2;
    maxDecimals = 4;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  }).format(price);
}

export function formatPct(pct: number, signed = false): string {
  const fixed = Math.abs(pct).toFixed(2);
  if (pct < 0) return `-${fixed}%`;
  if (signed && pct > 0) return `+${fixed}%`;
  return `${fixed}%`;
}

export function formatUnixSecondsUtc(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function resolveApiUrl(path: string): string {
  if (typeof window !== 'undefined' && window.location.port === '5173') {
    return `${window.location.protocol}//${window.location.hostname}:8000${path}`;
  }
  return path;
}

export async function postBacktestRequest(
  payload: BacktestRequestPayload,
  signal?: AbortSignal
): Promise<BacktestResponse> {
  const res = await fetch(resolveApiUrl('/api/backtest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let message = `Permintaan backtest gagal (HTTP ${res.status}).`;
    try {
      const errBody = await res.json();
      if (typeof errBody?.detail === 'string') {
        message = errBody.detail;
      } else if (Array.isArray(errBody?.detail)) {
        message = errBody.detail
          .map((item: { loc?: unknown[]; msg?: string }) => {
            const path = Array.isArray(item.loc)
              ? item.loc.slice(1).join('.')
              : '';
            return path ? `${path}: ${item.msg ?? 'invalid'}` : item.msg ?? 'invalid';
          })
          .join(' · ');
      }
    } catch {
      // Keep fallback status message if body is not JSON
    }
    throw new Error(message);
  }

  return (await res.json()) as BacktestResponse;
}

export async function postAiEvaluate(
  payload: AiEvaluateRequestPayload
): Promise<AiEvaluateResponse> {
  const res = await fetch(resolveApiUrl('/api/ai-evaluate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    return {
      status: 'error',
      narrative: null,
      detail: `Permintaan evaluasi AI gagal (HTTP ${res.status}).`,
    };
  }
  return (await res.json()) as AiEvaluateResponse;
}

export async function downloadBacktestPdf(
  payload: PdfExportRequestPayload
): Promise<string> {
  const res = await fetch(resolveApiUrl('/api/export-pdf'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let errText = `Gagal mengekspor PDF (HTTP ${res.status}).`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') errText = body.detail;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errText);
  }

  const blob = await res.blob();
  const req = payload.request;
  const filename = `RuleCheck_${req.symbol}_${req.timeframe}_${req.start_date}_${req.end_date}.pdf`;

  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1500);
  return filename;
}
