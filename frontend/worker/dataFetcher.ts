import { OhlcvColumns, TimeframeLiteral, ValidationError } from './schemas';

const BINANCE_KLINES_URL = 'https://data-api.binance.vision/api/v3/klines';
const BYBIT_KLINES_URL = 'https://api.bybit.com/v5/market/kline';
const OKX_CANDLES_URL = 'https://www.okx.com/api/v5/market/history-candles';

const MAX_CANDLES_PER_REQUEST = 1000;
const OKX_LIMIT = 300;
const MAX_CONCURRENCY = 5;
const FETCH_TIMEOUT_MS = 8000;

const TIMEFRAME_MS: Record<TimeframeLiteral, number> = {
  '15m': 900_000,
  '1h': 3_600_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
};

const BYBIT_INTERVAL_MAP: Record<TimeframeLiteral, string> = {
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1d': 'D',
};

const OKX_BAR_MAP: Record<TimeframeLiteral, string> = {
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1Dutc',
};

type RawCandleRow = [number, number, number, number, number, number];

function parseUtcDateMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

async function fetchJsonWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'RuleCheck-Cloudflare-Worker/1.0',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  async function runner(): Promise<void> {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]);
    }
  }

  const count = Math.min(concurrency, items.length);
  const workers: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    workers.push(runner());
  }
  await Promise.all(workers);
  return results;
}

function buildChunkRanges(
  startMs: number,
  endExclusiveMs: number,
  tfMs: number,
  chunkBars: number
): Array<[number, number]> {
  const stepMs = chunkBars * tfMs;
  const ranges: Array<[number, number]> = [];
  let cursor = startMs;
  while (cursor < endExclusiveMs) {
    const chunkEnd = Math.min(cursor + stepMs - tfMs, endExclusiveMs - tfMs);
    ranges.push([cursor, chunkEnd]);
    cursor = chunkEnd + tfMs;
  }
  return ranges;
}

async function fetchFromBinance(
  symbol: string,
  timeframe: TimeframeLiteral,
  fetchStartMs: number,
  endExclusiveMs: number,
  tfMs: number
): Promise<RawCandleRow[]> {
  const ranges = buildChunkRanges(fetchStartMs, endExclusiveMs, tfMs, MAX_CANDLES_PER_REQUEST);
  const chunks = await runPool(ranges, MAX_CONCURRENCY, async ([cStart, cEnd]) => {
    const url = `${BINANCE_KLINES_URL}?symbol=${encodeURIComponent(
      symbol
    )}&interval=${timeframe}&startTime=${cStart}&endTime=${cEnd}&limit=${MAX_CANDLES_PER_REQUEST}`;
    const data = await fetchJsonWithTimeout(url);
    if (!Array.isArray(data)) {
      throw new Error('Unexpected Binance klines payload');
    }
    const rows: RawCandleRow[] = [];
    for (const k of data) {
      if (!Array.isArray(k) || k.length < 6) continue;
      rows.push([
        Number(k[0]),
        Number(k[1]),
        Number(k[2]),
        Number(k[3]),
        Number(k[4]),
        Number(k[5]),
      ]);
    }
    return rows;
  });
  return chunks.flat();
}

async function fetchFromBybit(
  symbol: string,
  timeframe: TimeframeLiteral,
  fetchStartMs: number,
  endExclusiveMs: number,
  tfMs: number
): Promise<RawCandleRow[]> {
  const interval = BYBIT_INTERVAL_MAP[timeframe];
  const ranges = buildChunkRanges(fetchStartMs, endExclusiveMs, tfMs, MAX_CANDLES_PER_REQUEST);
  const chunks = await runPool(ranges, MAX_CONCURRENCY, async ([cStart, cEnd]) => {
    const url = `${BYBIT_KLINES_URL}?category=spot&symbol=${encodeURIComponent(
      symbol
    )}&interval=${interval}&start=${cStart}&end=${cEnd}&limit=${MAX_CANDLES_PER_REQUEST}`;
    const body = (await fetchJsonWithTimeout(url)) as {
      retCode?: number;
      retMsg?: string;
      result?: { list?: unknown[] };
    };
    if (body.retCode !== 0) {
      throw new ValidationError(
        `Pair '${symbol}' tidak ditemukan atau ditolak Bybit: ${body.retMsg ?? 'unknown'}`
      );
    }
    const list = body.result?.list ?? [];
    const rows: RawCandleRow[] = [];
    for (const k of list) {
      if (!Array.isArray(k) || k.length < 6) continue;
      rows.push([
        Number(k[0]),
        Number(k[1]),
        Number(k[2]),
        Number(k[3]),
        Number(k[4]),
        Number(k[5]),
      ]);
    }
    return rows;
  });
  return chunks.flat();
}

function toOkxInstId(symbol: string): string {
  for (const quote of ['USDT', 'USDC', 'BTC', 'ETH']) {
    if (symbol.endsWith(quote) && symbol.length > quote.length) {
      return `${symbol.slice(0, -quote.length)}-${quote}`;
    }
  }
  return symbol;
}

async function fetchFromOkx(
  symbol: string,
  timeframe: TimeframeLiteral,
  fetchStartMs: number,
  endExclusiveMs: number,
  tfMs: number
): Promise<RawCandleRow[]> {
  const instId = toOkxInstId(symbol);
  const bar = OKX_BAR_MAP[timeframe];
  const ranges = buildChunkRanges(fetchStartMs, endExclusiveMs, tfMs, OKX_LIMIT);
  const chunks = await runPool(ranges, MAX_CONCURRENCY, async ([cStart, cEnd]) => {
    // OKX `after` returns candles strictly older than `after`, `before` returns newer than `before`
    const afterTs = cEnd + tfMs;
    const beforeTs = cStart - 1;
    const url = `${OKX_CANDLES_URL}?instId=${encodeURIComponent(
      instId
    )}&bar=${bar}&after=${afterTs}&before=${beforeTs}&limit=${OKX_LIMIT}`;
    const body = (await fetchJsonWithTimeout(url)) as {
      code?: string;
      msg?: string;
      data?: unknown[];
    };
    if (body.code !== '0') {
      throw new Error(`OKX error (${body.code}): ${body.msg ?? 'unknown'}`);
    }
    const list = body.data ?? [];
    const rows: RawCandleRow[] = [];
    for (const k of list) {
      if (!Array.isArray(k) || k.length < 6) continue;
      rows.push([
        Number(k[0]),
        Number(k[1]),
        Number(k[2]),
        Number(k[3]),
        Number(k[4]),
        Number(k[5]),
      ]);
    }
    return rows;
  });
  return chunks.flat();
}

function getEdgeCache(): Cache | null {
  try {
    if (typeof caches !== 'undefined' && 'default' in caches && caches.default instanceof Cache) {
      return caches.default;
    }
  } catch {
    // Ignore in environments without Workers Cache API
  }
  return null;
}

export async function fetchOhlcvColumns(
  symbol: string,
  timeframe: TimeframeLiteral,
  startDate: string,
  endDate: string,
  warmupCandles: number,
  waitUntil?: (promise: Promise<unknown>) => void
): Promise<OhlcvColumns> {
  const tfMs = TIMEFRAME_MS[timeframe];
  const startMs = parseUtcDateMs(startDate);
  const endExclusiveMs = parseUtcDateMs(endDate) + 86_400_000;
  const fetchStartMs = startMs - Math.max(0, warmupCandles) * tfMs;

  const cacheKeyUrl = `https://cache.rulecheck.internal/ohlcv/v1/${symbol}/${timeframe}/${fetchStartMs}/${endExclusiveMs}`;
  const edgeCache = getEdgeCache();

  let rawRows: RawCandleRow[] | null = null;
  if (edgeCache) {
    try {
      const cached = await edgeCache.match(cacheKeyUrl);
      if (cached) {
        rawRows = (await cached.json()) as RawCandleRow[];
      }
    } catch {
      rawRows = null;
    }
  }

  if (!rawRows) {
    const errors: string[] = [];

    try {
      rawRows = await fetchFromBinance(symbol, timeframe, fetchStartMs, endExclusiveMs, tfMs);
    } catch (err) {
      errors.push(`Binance: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (!rawRows || rawRows.length === 0) {
      try {
        rawRows = await fetchFromBybit(symbol, timeframe, fetchStartMs, endExclusiveMs, tfMs);
      } catch (err) {
        if (err instanceof ValidationError) throw err;
        errors.push(`Bybit: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (!rawRows || rawRows.length === 0) {
      try {
        rawRows = await fetchFromOkx(symbol, timeframe, fetchStartMs, endExclusiveMs, tfMs);
      } catch (err) {
        errors.push(`OKX: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (!rawRows || rawRows.length === 0) {
      if (errors.length > 0) {
        throw new Error(
          `Gagal mengambil data pasar historis untuk '${symbol}' (${errors.join(' | ')})`
        );
      }
      throw new ValidationError(
        `Tidak ada data candle untuk pair '${symbol}' pada periode ${startDate} s/d ${endDate}.`
      );
    }

    if (edgeCache && rawRows.length > 0) {
      const putPromise = edgeCache
        .put(
          cacheKeyUrl,
          new Response(JSON.stringify(rawRows), {
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'public, max-age=3600',
            },
          })
        )
        .catch(() => undefined);
      if (waitUntil) waitUntil(putPromise);
    }
  }

  // Deduplicate by timestamp and sort ascending
  const byTs = new Map<number, RawCandleRow>();
  for (const r of rawRows) {
    const ts = r[0];
    if (ts >= fetchStartMs && ts < endExclusiveMs && Number.isFinite(r[4])) {
      byTs.set(ts, r);
    }
  }

  const sorted = Array.from(byTs.values()).sort((a, b) => a[0] - b[0]);
  let activeCount = 0;
  for (const r of sorted) {
    if (r[0] >= startMs && r[0] < endExclusiveMs) activeCount++;
  }
  if (activeCount === 0) {
    throw new ValidationError(
      `Tidak ada candle aktif untuk '${symbol}' (${timeframe}) pada rentang ${startDate} s/d ${endDate}.`
    );
  }

  const n = sorted.length;
  const timestampMs = new Float64Array(n);
  const open = new Float64Array(n);
  const high = new Float64Array(n);
  const low = new Float64Array(n);
  const close = new Float64Array(n);
  const volume = new Float64Array(n);
  const isWarmup = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const r = sorted[i];
    timestampMs[i] = r[0];
    open[i] = r[1];
    high[i] = r[2];
    low[i] = r[3];
    close[i] = r[4];
    volume[i] = r[5];
    isWarmup[i] = r[0] < startMs ? 1 : 0;
  }

  return { timestampMs, open, high, low, close, volume, isWarmup };
}
