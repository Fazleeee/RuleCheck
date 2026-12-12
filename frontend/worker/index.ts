import { evaluateStrategyViaWebhook } from './aiWebhook';
import { computeRequiredWarmup, runBacktest } from './backtester';
import { fetchOhlcvColumns } from './dataFetcher';
import { generateBacktestPdf } from './pdfExporter';
import {
  parseAiEvaluateRequest,
  parseBacktestRequest,
  parsePdfExportRequest,
  ValidationError,
} from './schemas';

const POPULAR_SPOT_SYMBOLS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'AVAXUSDT',
  'LINKUSDT',
  'DOTUSDT',
];

const SUPPORTED_TIMEFRAMES = ['15m', '1h', '4h', '1d'] as const;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}

async function readJsonBody(request: Request, maxBytes = 2 * 1024 * 1024): Promise<unknown> {
  const contentLen = Number(request.headers.get('content-length') ?? '0');
  if (contentLen > maxBytes) {
    throw new ValidationError('Ukuran request melebihi batas maksimum 2 MB.');
  }
  try {
    return await request.json();
  } catch {
    throw new ValidationError('Format JSON request tidak valid.');
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const startMs = Date.now();
    try {
      if (pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ status: 'ok' });
      }

      if (pathname === '/api/symbols' && request.method === 'GET') {
        return jsonResponse({
          symbols: POPULAR_SPOT_SYMBOLS,
          timeframes: SUPPORTED_TIMEFRAMES,
        });
      }

      if (pathname === '/api/backtest' && request.method === 'POST') {
        const rawBody = await readJsonBody(request);
        const req = parseBacktestRequest(rawBody);
        const warmup = computeRequiredWarmup(req);
        const cols = await fetchOhlcvColumns(
          req.symbol,
          req.timeframe,
          req.start_date,
          req.end_date,
          warmup,
          (p) => ctx.waitUntil(p)
        );
        const result = runBacktest(cols, req);
        console.log(
          JSON.stringify({
            event: 'backtest_completed',
            symbol: req.symbol,
            timeframe: req.timeframe,
            bars: result.candles.length,
            trades: result.metrics.total_trades,
            duration_ms: Date.now() - startMs,
          })
        );
        return jsonResponse(result);
      }

      if (pathname === '/api/ai-evaluate' && request.method === 'POST') {
        const rawBody = await readJsonBody(request);
        const payload = parseAiEvaluateRequest(rawBody);
        const envRecord: Record<string, unknown> = { ...env };
        const webhookSecret =
          typeof envRecord.N8N_WEBHOOK_URL === 'string'
            ? envRecord.N8N_WEBHOOK_URL
            : undefined;
        const result = await evaluateStrategyViaWebhook(payload, webhookSecret);
        return jsonResponse(result);
      }

      if (pathname === '/api/export-pdf' && request.method === 'POST') {
        const rawBody = await readJsonBody(request, 5 * 1024 * 1024);
        const payload = parsePdfExportRequest(rawBody);
        const pdfBytes = generateBacktestPdf(payload);
        const req = payload.request;
        const rawFilename = `RuleCheck_${req.symbol}_${req.timeframe}_${req.start_date}_${req.end_date}.pdf`;
        const safeFilename = rawFilename.replace(/[^A-Za-z0-9._-]/g, '_');

        return new Response(pdfBytes, {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="${safeFilename}"`,
            ...CORS_HEADERS,
          },
        });
      }

      return jsonResponse({ detail: 'Endpoint API tidak ditemukan.' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (err instanceof ValidationError) {
        return jsonResponse({ detail: message }, 400);
      }
      console.error(
        JSON.stringify({
          event: 'api_error',
          path: pathname,
          method: request.method,
          error: message,
        })
      );
      const status = pathname === '/api/backtest' ? 502 : 500;
      return jsonResponse({ detail: message }, status);
    }
  },
} satisfies ExportedHandler<Env>;
