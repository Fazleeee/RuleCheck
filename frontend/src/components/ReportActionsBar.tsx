import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  FileDown,
  Info,
  Loader2,
  Settings2,
  X,
} from 'lucide-react';
import {
  BacktestMetrics,
  BacktestRequestPayload,
  EquityPoint,
  TradeRecord,
} from '../types/backtest';
import { downloadBacktestPdf, postAiEvaluate } from '../utils/format';

const WEBHOOK_STORAGE_KEY = 'rulecheck_n8n_webhook_url_v1';

interface ReportActionsBarProps {
  executedPayload: BacktestRequestPayload;
  strategyName: string | null;
  metrics: BacktestMetrics;
  equityCurve: EquityPoint[];
  trades: TradeRecord[];
  aiNarrative: string | null;
  onAiNarrativeChange: (narrative: string | null) => void;
}

export function ReportActionsBar({
  executedPayload,
  strategyName,
  metrics,
  equityCurve,
  trades,
  aiNarrative,
  onAiNarrativeChange,
}: ReportActionsBarProps) {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [showWebhookConfig, setShowWebhookConfig] = useState(false);

  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const [isEvaluatingAi, setIsEvaluatingAi] = useState(false);
  const [aiStatusNotice, setAiStatusNotice] = useState<{
    type: 'unconfigured' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(WEBHOOK_STORAGE_KEY);
      if (saved) setWebhookUrl(saved);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const validateWebhookInput = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return 'URL Webhook wajib diawali skema http:// atau https://.';
      }
      return null;
    } catch {
      return 'Format URL Webhook tidak valid (contoh: http://localhost:5678/webhook/...).';
    }
  };

  const handleWebhookUrlChange = (val: string) => {
    setWebhookUrl(val);
    setWebhookError(validateWebhookInput(val));
    try {
      if (val.trim()) {
        window.localStorage.setItem(WEBHOOK_STORAGE_KEY, val.trim());
      } else {
        window.localStorage.removeItem(WEBHOOK_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    setPdfFeedback(null);
    try {
      const filename = await downloadBacktestPdf({
        request: executedPayload,
        metrics,
        equity_curve: equityCurve,
        trades,
        strategy_name: strategyName,
        ai_narrative: aiNarrative,
      });
      setPdfFeedback({ type: 'ok', text: `Diunduh: ${filename}` });
      window.setTimeout(() => setPdfFeedback(null), 4000);
    } catch (err) {
      setPdfFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat laporan PDF.',
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleRunAiReview = async () => {
    const errMsg = validateWebhookInput(webhookUrl);
    if (errMsg) {
      setWebhookError(errMsg);
      setShowWebhookConfig(true);
      return;
    }

    setIsEvaluatingAi(true);
    setAiStatusNotice(null);
    try {
      const res = await postAiEvaluate({
        request: executedPayload,
        metrics,
        strategy_name: strategyName,
        webhook_url: webhookUrl.trim() || null,
      });

      if (res.status === 'ok' && res.narrative) {
        onAiNarrativeChange(res.narrative);
      } else if (res.status === 'unconfigured') {
        setShowWebhookConfig(true);
        setAiStatusNotice({
          type: 'unconfigured',
          text:
            res.detail ??
            'Masukkan URL Webhook n8n terlebih dahulu untuk menjalankan evaluasi AI.',
        });
      } else {
        setAiStatusNotice({
          type: 'error',
          text: res.detail ?? 'Evaluasi AI gagal diproses oleh webhook n8n.',
        });
      }
    } finally {
      setIsEvaluatingAi(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-subtle bg-surface p-3 sm:p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-fg-primary">
            Laporan Riset &amp; Evaluasi AI —{' '}
            <span className="font-mono tabular-nums text-accent">
              {executedPayload.symbol} · {executedPayload.timeframe} (
              {executedPayload.start_date} s/d {executedPayload.end_date})
            </span>
          </div>
          <p className="text-[11px] text-fg-muted mt-0.5">
            Ekspor PDF instan tanpa re-fetch data pasar, atau kirim ringkasan metrik ke
            workflow n8n opsional.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {pdfFeedback && (
            <span
              role="status"
              data-testid="pdf-download-status"
              className={`w-full sm:w-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono border ${
                pdfFeedback.type === 'ok'
                  ? 'bg-profit-bg border-profit-border text-profit'
                  : 'bg-loss-bg border-loss-border text-loss'
              }`}
            >
              {pdfFeedback.type === 'ok' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{pdfFeedback.text}</span>
            </span>
          )}

          {/* Webhook URL Popover Toggle */}
          <button
            type="button"
            onClick={() => setShowWebhookConfig((prev) => !prev)}
            aria-expanded={showWebhookConfig}
            aria-label="Konfigurasi URL Webhook n8n"
            className={`flex-1 sm:flex-none justify-center h-9 px-3 sm:px-3.5 rounded-md border text-xs font-medium flex items-center gap-1.5 transition-colors ${
              showWebhookConfig || webhookUrl.trim()
                ? 'bg-accent-subtle border-accent text-accent'
                : 'bg-canvas border-subtle text-fg-secondary hover:border-strong hover:text-fg-primary'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
            <span>Webhook n8n</span>
          </button>

          {/* AI Strategy Review Button */}
          <button
            type="button"
            onClick={handleRunAiReview}
            disabled={isEvaluatingAi}
            data-testid="ai-review-button"
            className="flex-1 sm:flex-none justify-center h-9 px-3 sm:px-4 rounded-md btn-fintech-secondary disabled:opacity-60 text-xs font-semibold flex items-center gap-1.5"
          >
            {isEvaluatingAi ? (
              <>
                <Loader2
                  className="w-3.5 h-3.5 animate-spin text-accent shrink-0"
                  aria-hidden="true"
                />
                <span>Menganalisis...</span>
              </>
            ) : (
              <>
                <Bot className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
                <span>AI Review</span>
                <span className="hidden sm:inline">(n8n)</span>
              </>
            )}
          </button>

          {/* Download PDF Button */}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isDownloadingPdf}
            data-testid="download-pdf-button"
            className="w-full sm:w-auto justify-center h-10 sm:h-9 px-4 rounded-md btn-fintech-primary disabled:opacity-60 text-xs font-bold flex items-center gap-1.5"
          >
            {isDownloadingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>Membuat PDF...</span>
              </>
            ) : (
              <>
                <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Download Laporan PDF</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible n8n Webhook URL Config */}
      {showWebhookConfig && (
        <div
          data-testid="webhook-config-panel"
          className="rounded-lg border border-subtle bg-surface p-3.5 space-y-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label
              htmlFor="n8n-webhook-url-input"
              className="text-xs font-medium text-fg-secondary shrink-0"
            >
              n8n Webhook URL (Opsional):
            </label>
            <input
              id="n8n-webhook-url-input"
              type="url"
              autoComplete="off"
              spellCheck={false}
              value={webhookUrl}
              aria-invalid={Boolean(webhookError)}
              aria-describedby={webhookError ? 'n8n-webhook-url-error' : undefined}
              onChange={(e) => handleWebhookUrlChange(e.target.value)}
              placeholder="http://localhost:5678/webhook/rulecheck-ai (kosongkan untuk env N8N_WEBHOOK_URL)"
              className={`flex-1 h-9 px-3 rounded-md bg-canvas border text-xs font-mono text-fg-primary focus:outline-none ${
                webhookError ? 'border-loss' : 'border-subtle focus:border-accent'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowWebhookConfig(false)}
              className="h-9 px-3 rounded-md bg-canvas border border-subtle hover:border-strong text-xs text-fg-secondary hover:text-fg-primary"
            >
              Selesai
            </button>
          </div>
          {webhookError && (
            <p id="n8n-webhook-url-error" role="alert" className="text-[11px] text-loss">
              {webhookError}
            </p>
          )}
        </div>
      )}

      {/* Graceful Notice when Unconfigured or Error */}
      {aiStatusNotice && (
        <div
          role="status"
          data-testid="ai-status-notice"
          className={`rounded-lg border p-3 flex items-start justify-between gap-2 text-xs ${
            aiStatusNotice.type === 'unconfigured'
              ? 'bg-warning-bg border-warning-border text-warning'
              : 'bg-loss-bg border-loss-border text-loss'
          }`}
        >
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{aiStatusNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setAiStatusNotice(null)}
            aria-label="Tutup pesan status AI"
            className="text-fg-secondary hover:text-fg-primary"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* AI Narrative Output Card */}
      {aiNarrative && (
        <section
          aria-label="Hasil Evaluasi Strategi AI"
          data-testid="ai-narrative-card"
          className="rounded-xl border border-accent-border bg-surface p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Bot className="w-4 h-4 text-accent" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-fg-primary">
                Evaluasi Strategi AI (n8n Webhook)
              </h3>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-info-bg border border-info-border text-info">
                Otomatis masuk ke Laporan PDF
              </span>
            </div>
            <button
              type="button"
              onClick={() => onAiNarrativeChange(null)}
              aria-label="Hapus narasi AI"
              className="text-xs text-fg-secondary hover:text-fg-primary flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Tutup
            </button>
          </div>
          <div className="text-xs text-fg-primary leading-relaxed whitespace-pre-line font-sans bg-canvas border border-subtle rounded-md p-3">
            {aiNarrative}
          </div>
        </section>
      )}
    </div>
  );
}
