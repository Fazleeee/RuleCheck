# RuleCheck — No-Code Crypto Strategy Backtester

**RuleCheck** adalah aplikasi web *Spot Long-Only Crypto Strategy Backtester* bergaya *Stockbit Screener* dengan **3-Panel Studio Workspace** (*Google AI Studio* & *Google Flow*) yang memungkinkan pengguna merancang aturan rasio indikator teknikal kripto tanpa menulis kode, menyimulasikan portofolio historis bebas *look-ahead bias*, membandingkan performa terhadap *Buy & Hold*, menyimpan draf strategi secara otomatis (*Guest Mode* `localStorage` atau sinkronisasi cloud **Supabase**), mengekspor laporan riset `.pdf`, serta menghubungkan evaluasi narasi AI melalui **n8n Webhook**.

---

## Arsitektur Proyek

```text
RuleCheck/
├── supabase/
│   └── schema.sql               # Tabel public.strategies + 4 policy Row Level Security (RLS)
├── backend/                     # Python 3.11+ & FastAPI REST API
│   ├── app/
│   │   ├── api/routes.py        # GET /api/symbols, POST /api/backtest, /api/ai-evaluate, /api/export-pdf
│   │   ├── services/
│   │   │   ├── data_fetcher.py  # Binance Vision + fallback cepat Bybit V5 + Parquet delta cache paralel
│   │   │   ├── indicators.py    # 58 metrik dasar vektorisasi NumPy/Pandas lintas 10 kategori
│   │   │   ├── rule_evaluator.py# Evaluasi kondisi (>, <, <=, ==, >=, crosses) & warmup dinamis
│   │   │   ├── backtester.py    # Simulator Spot Long-Only (Open[t+1], auto-exit / risk_or_time, SL/TP intrabar)
│   │   │   ├── pdf_exporter.py  # Generator laporan PDF A4 thread-safe (OO Matplotlib + fpdf2)
│   │   │   └── ai_webhook.py    # Konektor aman ke webhook n8n opsional
│   │   ├── main.py              # Entrypoint FastAPI + CORS + GZip + GET /api/health
│   │   └── schemas.py           # Kontrak validasi ketat Pydantic v2
│   ├── cache/                   # Cache OHLCV lokal ({SYMBOL}_{TIMEFRAME}.parquet)
│   ├── tests/                   # Unit & integration tests (test_phase1, test_phase2, test_phase5, test_phase9)
│   └── requirements.txt
└── frontend/                    # React 18 + TypeScript + Vite + Tailwind CSS + Lightweight Charts v5 + Supabase JS
    ├── .env.example             # Template VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY
    └── src/
        ├── components/          # LandingHero, StudioWorkspace, StudioRunSettingsPanel, AuthModal,
        │                        # RuleBuilder, IndicatorModal (3 kolom), ReportActionsBar, MetricsSummary,
        │                        # BacktestCharts, TradeHistoryTable
        ├── data/                # Katalog 10 kategori (58 metrik dasar / 215+ varian siap pilih)
        ├── lib/supabase.ts      # Inisialisasi aman Supabase client dengan fallback otomatis Guest Mode
        ├── types/               # Definisi tipe kontrak request/response & WorkspaceStrategyItem
        └── utils/               # Validator payload, auto-save storage helper, & API client
```

---

## Cara Menjalankan di Windows (PowerShell)

### 1. Menjalankan Backend (FastAPI — Port `8000`)

```powershell
cd d:\Informatika\RuleCheck
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

# Jalankan server API di http://127.0.0.1:8000
backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

### 2. Menjalankan Frontend (Vite — Port `5173`)

Buka terminal PowerShell baru:

```powershell
cd d:\Informatika\RuleCheck\frontend
npm install
npm run dev
```

Buka `http://127.0.0.1:5173` di browser. Tanpa konfigurasi `.env`, aplikasi langsung berjalan penuh dalam **Guest Mode** (strategi tersimpan otomatis di `localStorage`).

---

## Setup Opsional Supabase Cloud (Auth Email/Password & Cloud Auto-Save)

Ikuti **3 langkah singkat** berikut apabila ingin mengaktifkan fitur **Sign Up / Sign In / Sign Out** dan sinkronisasi strategi ke Supabase Cloud:

1. **Aktifkan Provider Email/Password di Supabase:**
   - Buat proyek di [Supabase Dashboard](https://supabase.com/dashboard), buka menu **Authentication → Providers → Email**, lalu pastikan **Enable Email provider** aktif (matikan *Confirm email* jika ingin pengguna langsung masuk sesi tanpa verifikasi inbox saat pengembangan).
2. **Jalankan Skema SQL & Row Level Security (RLS):**
   - Buka **SQL Editor** di Supabase Dashboard, salin seluruh isi file [`supabase/schema.sql`](supabase/schema.sql), lalu klik **Run** untuk membuat tabel `public.strategies` beserta 4 policy RLS (`auth.uid() = user_id`).
3. **Isi Environment Variable Frontend:**
   - Salin `frontend/.env.example` menjadi `frontend/.env`, lalu isi `Project URL` dan `anon public` key dari menu **Project Settings → API**:
     ```env
     VITE_SUPABASE_URL=https://xxxx.supabase.co
     VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
     ```
   - Restart `npm run dev` agar Vite memuat variabel `.env` terbaru.

---

## Konfigurasi Opsional Webhook n8n → Gemini / LLM

Fitur **AI Strategy Review (n8n)** bersifat **100% opsional** — seluruh fitur backtest, grafik interaktif, dan unduhan PDF tetap berjalan penuh meskipun n8n tidak dijalankan.

1. Buat workflow n8n dengan **Webhook Trigger (`POST /webhook/rulecheck-ai`)** → **AI Agent / Basic LLM Chain** → **Respond to Webhook** yang mengembalikan JSON `{ "narrative": "..." }`.
2. Klik tombol **`Webhook n8n`** pada bilah aksi laporan di tab `Report` untuk menyimpan URL webhook Anda, atau set environment variable `$env:N8N_WEBHOOK_URL` di backend.

---

## Pengujian & Verifikasi Build

```powershell
# Jalankan seluruh unit & integration test backend (134 passed)
backend\.venv\Scripts\pytest.exe -q backend\tests

# Verifikasi type-checking TypeScript & bundel produksi frontend
cd frontend
npm run build
```
