import {
  AiEvaluateRequest,
  AiEvaluateResponse,
  BacktestRequest,
  IndicatorSpec,
  LogicLiteral,
  RuleCondition,
} from './schemas';

const WEBHOOK_TIMEOUT_MS = 15_000;
const MAX_WEBHOOK_RESPONSE_BYTES = 128 * 1024;
const MAX_NARRATIVE_CHARS = 12_000;

const NARRATIVE_JSON_KEYS = [
  'narrative',
  'analysis',
  'summary',
  'output',
  'text',
  'message',
] as const;

export function formatIndicatorSpecHuman(spec: IndicatorSpec): string {
  let name: string = spec.indicator;
  if (spec.output !== 'value') {
    name = `${name}.${spec.output}`;
  }
  const vals = Object.values(spec.params);
  if (vals.length === 0) return name;
  return `${name}(${vals.map((v) => String(Number(v))).join(', ')})`;
}

export function formatRulesHuman(rules: RuleCondition[], logic: LogicLiteral): string {
  if (rules.length === 0) {
    return 'None (SL/TP or End of Period only)';
  }
  return rules
    .map((r) => {
      const leftStr = formatIndicatorSpecHuman(r.left);
      const rightStr =
        r.right.type === 'value'
          ? String(r.right.value ?? 0)
          : `${r.right.multiplier}x ${formatIndicatorSpecHuman({
              indicator: r.right.indicator ?? 'CLOSE',
              output: r.right.output,
              params: r.right.params,
            })}`;
      return `${leftStr} ${r.operator} ${rightStr}`;
    })
    .join(` ${logic} `);
}

export function formatExitModeHuman(req: BacktestRequest): string {
  const holdSuffix = req.max_hold_bars ? ` (Max Hold: ${req.max_hold_bars} bars)` : '';
  if (req.exit_mode === 'rule_false') {
    return `Auto Exit when Rules become False${holdSuffix}`;
  }
  if (req.exit_mode === 'risk_or_time') {
    return `Hold until SL / TP / Max Bars${holdSuffix}`;
  }
  return `${formatRulesHuman(req.exit_rules, req.exit_logic)}${holdSuffix}`;
}

function validateWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Webhook URL harus menggunakan skema http:// atau https:// dengan host valid.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook URL harus menggunakan skema http:// atau https:// dengan host valid.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Webhook URL tidak boleh memuat kredensial user:pass di dalam URL.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === '169.254.169.254' ||
    host.startsWith('169.254.') ||
    host === '0.0.0.0' ||
    host === '[::]' ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Alamat IP webhook tidak diizinkan (link-local/metadata diblokir).');
  }
  return parsed.toString();
}

async function readBoundedBytes(resp: Response, maxBytes: number): Promise<Uint8Array> {
  if (!resp.body) return new Uint8Array(0);
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const slice =
        total + value.byteLength > maxBytes
          ? value.subarray(0, maxBytes - total)
          : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= maxBytes) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function extractNarrative(rawBytes: Uint8Array, contentType: string): string | null {
  const text = new TextDecoder('utf-8').decode(rawBytes).trim();
  if (!text) return null;

  const looksJson =
    contentType.toLowerCase().includes('application/json') ||
    text.startsWith('{') ||
    text.startsWith('[');

  if (looksJson) {
    try {
      let parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0) parsed = parsed[0];
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        for (const key of NARRATIVE_JSON_KEYS) {
          const val = obj[key];
          if (typeof val === 'string' && val.trim()) {
            return val.trim().slice(0, MAX_NARRATIVE_CHARS);
          }
        }
        if (obj.data && typeof obj.data === 'object') {
          const nested = obj.data as Record<string, unknown>;
          for (const key of NARRATIVE_JSON_KEYS) {
            const val = nested[key];
            if (typeof val === 'string' && val.trim()) {
              return val.trim().slice(0, MAX_NARRATIVE_CHARS);
            }
          }
        }
      }
    } catch {
      if (contentType.toLowerCase().includes('application/json')) return null;
    }
  }

  return text.slice(0, MAX_NARRATIVE_CHARS);
}

export async function evaluateStrategyViaWebhook(
  payload: AiEvaluateRequest,
  defaultWebhookUrl?: string
): Promise<AiEvaluateResponse> {
  const rawUrl = (payload.webhook_url ?? '').trim() || (defaultWebhookUrl ?? '').trim();
  if (!rawUrl) {
    return {
      status: 'unconfigured',
      narrative: null,
      detail: 'Webhook URL n8n belum dikonfigurasi (isi di form atau env N8N_WEBHOOK_URL).',
    };
  }

  let targetUrl: string;
  try {
    targetUrl = validateWebhookUrl(rawUrl);
  } catch (err) {
    return {
      status: 'error',
      narrative: null,
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  const req = payload.request;
  const metrics = payload.metrics;
  const alphaPct = metrics.total_return_pct - metrics.buy_and_hold_return_pct;

  const outboundJson = {
    strategy_name: payload.strategy_name || `${req.symbol} ${req.timeframe} Strategy`,
    symbol: req.symbol,
    timeframe: req.timeframe,
    period: { start_date: req.start_date, end_date: req.end_date },
    risk_management: {
      initial_capital: req.initial_capital,
      position_size_pct: req.position_size_pct,
      fee_pct: req.fee_pct,
      slippage_pct: req.slippage_pct,
      stop_loss_pct: req.stop_loss_pct,
      take_profit_pct: req.take_profit_pct,
    },
    entry_logic: req.entry_logic,
    entry_rules_text: formatRulesHuman(req.entry_rules, req.entry_logic),
    exit_mode: req.exit_mode,
    exit_logic: req.exit_logic,
    exit_rules_text: formatExitModeHuman(req),
    metrics: {
      ...metrics,
      alpha_vs_buy_hold_pct: Number(alphaPct.toFixed(4)),
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);

  try {
    const resp = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(outboundJson),
      redirect: 'manual',
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        status: 'error',
        narrative: null,
        detail: `Webhook n8n mengembalikan status HTTP ${resp.status}.`,
      };
    }
    const rawBody = await readBoundedBytes(resp, MAX_WEBHOOK_RESPONSE_BYTES);
    const contentType = resp.headers.get('content-type') ?? '';
    const narrative = extractNarrative(rawBody, contentType);
    if (!narrative) {
      return {
        status: 'error',
        narrative: null,
        detail: 'Webhook n8n merespons tanpa teks narasi evaluasi.',
      };
    }
    return {
      status: 'ok',
      narrative: narrative.replace(/\0/g, ''),
      detail: null,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      status: 'error',
      narrative: null,
      detail: isAbort
        ? 'Koneksi ke webhook n8n melebihi batas waktu (timeout 15 detik).'
        : `Gagal menghubungi webhook n8n: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
