import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Code2,
  FileText,
  Home,
  Loader2,
  LogOut,
  PanelLeft,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Terminal,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  formatIndicatorLabel,
  formatOperatorSymbol,
} from '../data/indicatorCatalog';
import {
  BacktestRequestPayload,
  BacktestResponse,
  LogicMode,
  MarketRiskDraft,
  RuleRowDraft,
  WorkspaceStrategyItem,
} from '../types/backtest';
import { AuthModalTab } from './AuthModal';
import { BacktestCharts, FocusedTradeSelection } from './BacktestCharts';
import { MetricsSummary } from './MetricsSummary';
import { ReportActionsBar } from './ReportActionsBar';
import { RuleBuilder } from './RuleBuilder';
import {
  computeRunSettingsErrors,
  StudioRunSettingsPanel,
} from './StudioRunSettingsPanel';
import { TradeHistoryTable } from './TradeHistoryTable';

export type StudioStageTab = 'rules' | 'report';

function formatRuleDraftClause(row: RuleRowDraft): string {
  const leftText = formatIndicatorLabel(row.left);
  const opText = formatOperatorSymbol(row.operator);
  if (row.rightMode === 'value') {
    return `${leftText} ${opText} ${row.rightValue || '0'}`;
  }
  const mult = Number(row.rightMultiplier);
  const multPrefix =
    Number.isFinite(mult) && mult !== 1 ? `${row.rightMultiplier} × ` : '';
  return `${leftText} ${opText} ${multPrefix}${formatIndicatorLabel(
    row.rightIndicator
  )}`;
}

function buildLiveFormulaSummary(
  market: MarketRiskDraft,
  rulesLogic: LogicMode,
  rules: RuleRowDraft[]
): string {
  const pair = market.symbol.trim().toUpperCase() || 'BTCUSDT';
  if (rules.length === 0) {
    return `PAIR ${pair} (${market.timeframe}) · Klik + Add Rules untuk menyusun Basic Ratio atau Ratio vs Ratio.`;
  }

  const expr = rules.map(formatRuleDraftClause).join(` ${rulesLogic} `);
  const exitText =
    market.exitMode === 'rule_false' ? 'EXIT WHEN Rules False' : 'HOLD s/d SL/TP';
  const parts = [`BUY ${pair} (${market.timeframe}) WHEN ${expr}`, exitText];

  if (market.maxHoldBars.trim()) {
    parts.push(`Max ${market.maxHoldBars}b`);
  }
  if (market.stopLossEnabled && market.stopLossPct.trim()) {
    parts.push(`SL ${market.stopLossPct}%`);
  }
  if (market.takeProfitEnabled && market.takeProfitPct.trim()) {
    parts.push(`TP ${market.takeProfitPct}%`);
  }
  return parts.join(' · ');
}

interface StudioWorkspaceProps {
  stageTab: StudioStageTab;
  onStageTabChange: (tab: StudioStageTab) => void;
  strategies: WorkspaceStrategyItem[];
  activeStrategyId: string;
  onSelectStrategyById: (id: string) => void;
  onCreateNewStrategy: () => void;
  onDeleteStrategyById: (id: string) => void;
  strategyName: string;
  onStrategyNameChange: (val: string) => void;
  strategyDescription: string;
  onStrategyDescriptionChange: (val: string) => void;
  market: MarketRiskDraft;
  onMarketChange: (next: MarketRiskDraft) => void;
  rulesLogic: LogicMode;
  onRulesLogicChange: (logic: LogicMode) => void;
  rules: RuleRowDraft[];
  onRulesChange: (rules: RuleRowDraft[]) => void;
  onRunBacktest: () => void;
  onCancelRun: () => void;
  onBackToLanding: () => void;
  isLoading: boolean;
  errorBanner: string | null;
  onDismissError: () => void;
  backtestResult: BacktestResponse | null;
  executedPayload: BacktestRequestPayload | null;
  executedStrategyName: string;
  executedDescription: string;
  aiNarrative: string | null;
  onAiNarrativeChange: (val: string | null) => void;
  userEmail: string | null;
  onOpenAuthModal: (tab: AuthModalTab) => void;
  onSignOut: () => void;
}

export function StudioWorkspace({
  stageTab,
  onStageTabChange,
  strategies,
  activeStrategyId,
  onSelectStrategyById,
  onCreateNewStrategy,
  onDeleteStrategyById,
  strategyName,
  onStrategyNameChange,
  strategyDescription,
  onStrategyDescriptionChange,
  market,
  onMarketChange,
  rulesLogic,
  onRulesLogicChange,
  rules,
  onRulesChange,
  onRunBacktest,
  onCancelRun,
  onBackToLanding,
  isLoading,
  errorBanner,
  onDismissError,
  backtestResult,
  executedPayload,
  executedStrategyName,
  executedDescription,
  aiNarrative,
  onAiNarrativeChange,
  userEmail,
  onOpenAuthModal,
  onSignOut,
}: StudioWorkspaceProps) {
  const [leftOpen, setLeftOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );

  // Inline editable title state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(strategyName);
  const titleInputRef = useRef<HTMLInputElement>(null);

  // Note (Description) popover state
  const [noteOpen, setNoteOpen] = useState(false);
  const notePopoverRef = useRef<HTMLDivElement>(null);

  // Validation trigger on Run
  const [runAttempted, setRunAttempted] = useState(false);

  // Report stage state
  const [focusedTrade, setFocusedTrade] = useState<FocusedTradeSelection | null>(null);
  const [showPayloadJson, setShowPayloadJson] = useState(false);
  const chartsAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTitleDraft(strategyName);
  }, [strategyName, activeStrategyId]);

  useEffect(() => {
    setRunAttempted(false);
  }, [activeStrategyId]);

  useEffect(() => {
    if (isEditingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [isEditingTitle]);

  useEffect(() => {
    setFocusedTrade(null);
  }, [backtestResult]);

  useEffect(() => {
    if (!noteOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        notePopoverRef.current &&
        !notePopoverRef.current.contains(e.target as Node)
      ) {
        setNoteOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNoteOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [noteOpen]);

  const commitTitleEdit = () => {
    const cleaned = titleDraft.trim() || 'Untitled Strategy';
    onStrategyNameChange(cleaned);
    setTitleDraft(cleaned);
    setIsEditingTitle(false);
  };

  const hasCompleteRatios =
    rules.length > 0 &&
    rules.every(
      (r) => r.left !== null && (r.rightMode === 'value' || r.rightIndicator !== null)
    );

  const handleTriggerRun = () => {
    setRunAttempted(true);
    if (rules.length === 0 || isLoading) return;
    const settingsErrors = computeRunSettingsErrors(market);
    if (Object.keys(settingsErrors).length > 0) {
      setRightOpen(true);
    }
    onRunBacktest();
  };

  // Global Ctrl+Enter / Cmd+Enter listener inside Studio
  const runHandlerRef = useRef(handleTriggerRun);
  runHandlerRef.current = handleTriggerRun;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runHandlerRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const liveFormula = useMemo(
    () => buildLiveFormulaSummary(market, rulesLogic, rules),
    [market, rulesLogic, rules]
  );

  const hasUnrunMarketChanges = useMemo(() => {
    if (!executedPayload) return false;
    const draftMaxHold =
      market.maxHoldBars.trim() === '' ? null : Number(market.maxHoldBars);
    return (
      executedPayload.symbol !== market.symbol.trim().toUpperCase() ||
      executedPayload.timeframe !== market.timeframe ||
      executedPayload.start_date !== market.startDate ||
      executedPayload.end_date !== market.endDate ||
      executedPayload.exit_mode !== market.exitMode ||
      executedPayload.max_hold_bars !== draftMaxHold
    );
  }, [executedPayload, market]);

  const canRun = rules.length > 0 && !isLoading;

  let inlineRulesError: string | undefined;
  if (runAttempted) {
    if (rules.length === 0) {
      inlineRulesError =
        'Tambahkan minimal 1 baris aturan di Rules sebelum menjalankan backtest.';
    } else if (!hasCompleteRatios) {
      inlineRulesError =
        'Lengkapi semua slot "Ratio" yang masih kosong dengan memilih metrik terlebih dahulu.';
    }
  }

  const handleSelectTradeFromTable = (selection: FocusedTradeSelection) => {
    setFocusedTrade(selection);
    chartsAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  return (
    <div
      data-testid="studio-workspace-view"
      className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[#0b0b0e] text-fg-primary"
    >
      {/* A. Top Studio Header Bar */}
      <header className="shrink-0 border-b border-subtle bg-[#111116] px-3 sm:px-4 py-2 md:py-0 md:h-[52px] grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-2 z-30">
        {/* 1. Left: Home + Sidebar Toggle + Inline Editable Title + Note Popover */}
        <div className="order-1 flex items-center gap-1 sm:gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="studio-home-btn"
            onClick={onBackToLanding}
            aria-label="Kembali ke Halaman Utama"
            title="Halaman Utama RuleCheck"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-md flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-elevated transition-colors shrink-0"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="studio-toggle-left-btn"
            aria-expanded={leftOpen}
            aria-label="Lipat atau buka Sidebar Strategi"
            title="Toggle Sidebar Strategi"
            onClick={() =>
              setLeftOpen((prev) => {
                const next = !prev;
                if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setRightOpen(false);
                }
                return next;
              })
            }
            className={`w-9 h-9 sm:w-8 sm:h-8 rounded-md flex items-center justify-center transition-colors shrink-0 ${
              leftOpen
                ? 'bg-accent-subtle text-purple-200'
                : 'text-fg-muted hover:text-fg-primary hover:bg-elevated'
            }`}
          >
            <PanelLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="h-4 w-px bg-subtle mx-1 hidden sm:block shrink-0" />

          {/* Inline Editable Strategy Title */}
          <div className="relative flex items-center gap-1 min-w-0 flex-1">
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                data-testid="studio-title-input"
                type="text"
                maxLength={80}
                aria-label="Edit nama strategi"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={commitTitleEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitTitleEdit();
                  } else if (e.key === 'Escape') {
                    setTitleDraft(strategyName);
                    setIsEditingTitle(false);
                  }
                }}
                className="min-h-[36px] sm:min-h-0 sm:h-7 px-2 rounded bg-[#0b0b0e] border border-accent text-xs sm:text-sm font-semibold text-fg-primary focus:outline-none w-full max-w-[160px] xs:max-w-[190px] sm:max-w-[220px]"
              />
            ) : (
              <button
                type="button"
                data-testid="studio-title-btn"
                onClick={() => setIsEditingTitle(true)}
                title="Klik untuk mengganti nama strategi"
                className="group min-h-[36px] sm:min-h-0 sm:h-7 px-1.5 sm:px-2 rounded hover:bg-elevated flex items-center gap-1 min-w-0 max-w-[160px] xs:max-w-[190px] sm:max-w-[220px] transition-colors"
              >
                <span className="text-xs sm:text-sm font-semibold text-fg-primary truncate">
                  {strategyName || 'Untitled Strategy'}
                </span>
                <Pencil
                  className="w-3 h-3 text-fg-muted opacity-0 group-hover:opacity-100 shrink-0 transition-opacity hidden sm:block"
                  aria-hidden="true"
                />
              </button>
            )}

            {/* Compact Note Popover Trigger */}
            <div ref={notePopoverRef} className="relative shrink-0">
              <button
                type="button"
                data-testid="studio-note-btn"
                aria-expanded={noteOpen}
                aria-label="Catatan deskripsi strategi"
                title="Catatan / Deskripsi Strategi"
                onClick={() => setNoteOpen((prev) => !prev)}
                className={`min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 sm:h-7 px-2 rounded-md border text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                  noteOpen || strategyDescription.trim()
                    ? 'bg-accent-subtle border-accent-border text-purple-200'
                    : 'bg-[#0b0b0e] border-subtle text-fg-muted hover:text-fg-primary hover:border-strong'
                }`}
              >
                <FileText className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden="true" />
                <span className="hidden lg:inline">
                  {strategyDescription.trim() ? 'Note' : '+ Note'}
                </span>
              </button>

              {noteOpen && (
                <div
                  role="dialog"
                  aria-label="Deskripsi Strategi"
                  data-testid="studio-note-popover"
                  className="fixed inset-x-3 top-14 sm:absolute sm:inset-auto sm:left-0 sm:top-9 z-50 sm:w-80 rounded-xl border border-subtle bg-elevated shadow-xl p-3.5 sm:p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="studio-note-textarea"
                      className="text-xs font-semibold text-fg-primary"
                    >
                      Catatan &amp; Hipotesis Strategi
                    </label>
                    <button
                      type="button"
                      onClick={() => setNoteOpen(false)}
                      aria-label="Tutup catatan"
                      className="w-7 h-7 rounded-md flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-white/10"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <textarea
                    id="studio-note-textarea"
                    rows={3}
                    maxLength={300}
                    value={strategyDescription}
                    onChange={(e) => onStrategyDescriptionChange(e.target.value)}
                    placeholder="Tulis catatan riset atau parameter strategi (opsional, ikut tercetak di PDF)..."
                    className="w-full p-2.5 rounded-lg bg-[#0b0b0e] border border-subtle text-xs text-fg-primary placeholder:text-fg-muted resize-none focus:outline-none focus:border-accent"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setNoteOpen(false)}
                      className="h-8 px-3.5 rounded-md bg-primary text-white text-xs font-semibold"
                    >
                      Selesai
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2. Center: Stage Switcher Segmented Pill (Rules | Report) */}
        <div
          role="tablist"
          aria-label="Pilih tampilan Rules atau Report"
          className="order-3 col-span-2 md:order-2 md:col-span-1 grid grid-cols-2 md:inline-flex items-center p-0.5 rounded-full bg-[#0b0b0e] border border-subtle justify-self-stretch md:justify-self-center"
        >
          <button
            type="button"
            role="tab"
            data-testid="studio-tab-rules"
            aria-selected={stageTab === 'rules'}
            onClick={() => onStageTabChange('rules')}
            className={`h-9 md:h-7 px-3.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              stageTab === 'rules'
                ? 'bg-elevated border border-subtle text-fg-primary shadow-sm'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <span>Rules</span>
            {rules.length > 0 && (
              <span className="text-[10px] font-mono tabular-nums px-1.5 rounded-full bg-accent-subtle text-purple-200">
                {rules.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            data-testid="studio-tab-report"
            aria-selected={stageTab === 'report'}
            onClick={() => onStageTabChange('report')}
            className={`h-9 md:h-7 px-3.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
              stageTab === 'report'
                ? 'bg-elevated border border-subtle text-fg-primary shadow-sm'
                : 'text-fg-muted hover:text-fg-primary'
            }`}
          >
            <span>Report</span>
            {backtestResult && (
              <span
                data-testid="report-trades-badge"
                className="text-[10px] font-mono tabular-nums px-1.5 rounded-full bg-primary text-white"
              >
                {backtestResult.metrics.total_trades}
              </span>
            )}
          </button>
        </div>

        {/* 3. Right: Run (Ctrl + ↵) + Run Settings Toggle + Account Controls */}
        <div className="order-2 md:order-3 flex items-center justify-end gap-1.5 shrink-0">
          {isLoading ? (
            <button
              type="button"
              data-testid="studio-run-btn"
              onClick={onCancelRun}
              title="Batalkan eksekusi yang sedang berjalan"
              className="min-h-[36px] sm:min-h-0 sm:h-8 px-2.5 sm:px-3 rounded-full bg-elevated border border-accent text-xs font-semibold text-purple-200 flex items-center gap-1.5"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span className="hidden xs:inline">Running</span>
              <X className="w-3 h-3 text-fg-muted hover:text-white" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="studio-run-btn"
              disabled={!canRun}
              onClick={handleTriggerRun}
              className={`${
                stageTab === 'report' ? 'flex' : 'hidden sm:flex'
              } min-h-[36px] sm:min-h-0 sm:h-8 px-3 sm:px-3.5 rounded-full text-xs font-semibold items-center gap-1.5 transition-all ${
                canRun
                  ? 'btn-fintech-primary text-white'
                  : 'bg-elevated border border-subtle text-fg-muted opacity-60'
              }`}
            >
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Run</span>
              <kbd className="hidden xl:inline-block px-1.5 py-0.5 rounded-full bg-black/30 border border-white/15 font-mono text-[10px] text-purple-100 leading-none">
                Ctrl + ↵
              </kbd>
            </button>
          )}

          <button
            type="button"
            data-testid="studio-toggle-right-btn"
            aria-expanded={rightOpen}
            aria-label="Lipat atau buka Run Settings"
            title="Toggle Run Settings"
            onClick={() =>
              setRightOpen((prev) => {
                const next = !prev;
                if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setLeftOpen(false);
                }
                return next;
              })
            }
            className={`min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 sm:h-8 px-2 sm:px-2.5 rounded-md flex items-center justify-center gap-1.5 text-xs font-medium transition-colors ${
              rightOpen
                ? 'bg-accent-subtle text-purple-200 border border-accent-border'
                : 'text-fg-muted hover:text-fg-primary hover:bg-elevated border border-transparent'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">Run Settings</span>
          </button>

          <div className="h-4 w-px bg-subtle mx-0.5 hidden sm:block" />

          {/* Top-Right Account Controls (Guest Sign In/Sign Up OR Email + Sign Out) */}
          {userEmail ? (
            <div className="flex items-center gap-1.5">
              <span
                data-testid="studio-user-email"
                className="hidden lg:inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-[#0b0b0e] border border-subtle text-[11px] font-medium text-purple-200 max-w-[150px] truncate"
              >
                <UserCheck className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{userEmail}</span>
              </span>
              <button
                type="button"
                data-testid="studio-signout-btn"
                onClick={onSignOut}
                title="Sign Out"
                className="min-h-[36px] sm:min-h-0 sm:h-8 px-2.5 rounded-full bg-[#0b0b0e] hover:bg-elevated border border-subtle text-xs font-medium text-fg-secondary hover:text-white flex items-center gap-1 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="studio-signin-btn"
                onClick={() => onOpenAuthModal('signin')}
                className="min-h-[36px] sm:min-h-0 sm:h-8 px-2.5 sm:px-3 rounded-full bg-[#0b0b0e] hover:bg-elevated border border-subtle text-xs font-medium text-fg-secondary hover:text-white transition-colors"
              >
                Sign In
              </button>
              <button
                type="button"
                data-testid="studio-signup-btn"
                onClick={() => onOpenAuthModal('signup')}
                className="hidden sm:inline-flex items-center h-8 px-3 rounded-full bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold transition-colors"
              >
                Sign Up
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main 3-Panel Body */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {(leftOpen || rightOpen) && (
          <div
            aria-hidden="true"
            onClick={() => {
              setLeftOpen(false);
              setRightOpen(false);
            }}
            className="lg:hidden absolute inset-0 z-20 bg-overlay backdrop-blur-xs"
          />
        )}

        {/* B. Left Panel — Clean Auto-Saved Strategy List Only */}
        {leftOpen && (
          <aside
            aria-label="Daftar Strategi Workspace"
            data-testid="studio-left-sidebar"
            className="absolute lg:static inset-y-0 left-0 z-30 lg:z-10 w-[min(280px,85vw)] lg:w-64 shrink-0 bg-[#111116] border-r border-subtle flex flex-col overflow-hidden"
          >
            <div className="p-3 border-b border-subtle shrink-0 flex items-center gap-2">
              <button
                type="button"
                data-testid="studio-new-strategy-btn"
                onClick={() => {
                  onCreateNewStrategy();
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setLeftOpen(false);
                  }
                }}
                className="flex-1 h-9 px-3 rounded-lg bg-elevated hover:bg-muted border border-subtle hover:border-accent text-xs font-semibold text-fg-primary flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                New Strategy
              </button>

              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                aria-label="Tutup Sidebar Strategi"
                className="lg:hidden w-8 h-8 rounded-md flex items-center justify-center text-fg-muted hover:text-fg-primary hover:bg-elevated shrink-0 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div
              data-testid="sidebar-strategy-list"
              className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-1.5"
            >
              {strategies.map((item) => {
                const active = item.id === activeStrategyId;
                return (
                  <div
                    key={item.id}
                    data-testid="sidebar-strategy-item"
                    className={`group flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'bg-[#1a1a26] border-accent text-white'
                        : 'bg-[#14141b] border-subtle hover:border-strong text-fg-secondary hover:text-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectStrategyById(item.id);
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          setLeftOpen(false);
                        }
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-xs font-semibold truncate">
                        {item.name || 'Untitled Strategy'}
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid={`delete-strategy-${item.id}`}
                      onClick={() => onDeleteStrategyById(item.id)}
                      aria-label={`Hapus strategi ${item.name || 'Untitled Strategy'}`}
                      title="Hapus strategi"
                      className="p-1 rounded text-fg-muted hover:text-loss hover:bg-loss-bg shrink-0 opacity-75 group-hover:opacity-100 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {/* C. Center Panel — Solid Matte #0b0b0e Stage (Rules Only | Live Report) */}
        <main
          data-testid="studio-center-main"
          className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#0b0b0e] studio-canvas-backdrop"
        >
          {errorBanner && (
            <div
              role="alert"
              className="mx-4 sm:mx-6 mt-3 rounded-lg border border-loss-border bg-loss-bg px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs text-fg-primary shrink-0"
            >
              <div className="flex items-start gap-2">
                <AlertCircle
                  className="w-4 h-4 text-loss shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div>
                  <span className="font-semibold text-loss">Periksa Strategi: </span>
                  <span className="text-fg-secondary">{errorBanner}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Tutup pesan error"
                className="text-fg-muted hover:text-fg-primary"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {stageTab === 'rules' ? (
            <>
              {/* Clean Solid Matte Rules Stage: Only Rules Block + Add Rules */}
              <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6">
                <div className="max-w-3xl mx-auto">
                  <RuleBuilder
                    logic={rulesLogic}
                    onLogicChange={onRulesLogicChange}
                    rules={rules}
                    onRulesChange={onRulesChange}
                    errorMessage={inlineRulesError}
                  />
                </div>
              </div>

              {/* Bottom Live Formula Dock */}
              <div
                data-testid="studio-formula-dock"
                className="shrink-0 border-t border-subtle bg-[#111116] px-3.5 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                  <div className="min-w-0 flex items-start sm:items-center gap-2.5">
                    <Terminal
                      className="w-4 h-4 text-accent shrink-0 mt-0.5 sm:mt-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-fg-muted">
                        Live Strategy Formula
                      </div>
                      <p className="text-xs font-mono tabular-nums text-purple-200 line-clamp-2 sm:truncate break-words sm:break-normal">
                        {liveFormula}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="dock-run-backtest-btn"
                    disabled={!canRun}
                    onClick={handleTriggerRun}
                    className={`w-full sm:w-auto h-10 sm:h-9 px-4 rounded-full text-xs font-semibold flex items-center justify-center gap-2 shrink-0 transition-all ${
                      canRun
                        ? 'btn-fintech-primary text-white'
                        : 'bg-elevated border border-subtle text-fg-muted opacity-60'
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Memproses Simulasi...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>Run Backtest</span>
                        <span className="hidden sm:inline font-mono text-[10px] opacity-80">
                          (Ctrl + ↵)
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div
              data-testid="studio-report-stage"
              className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-6 py-4 sm:py-5"
            >
              {!backtestResult || !executedPayload ? (
                <div className="max-w-lg mx-auto my-16 rounded-xl border border-dashed border-subtle bg-[#14141b] p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-fg-primary">
                    Belum Ada Hasil Simulasi
                  </p>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    Susun minimal 1 baris di tab Rules lalu klik tombol Run (Ctrl + ↵)
                    untuk menampilkan grafik Candlestick, Equity Curve, serta metrik
                    strategi di sini.
                  </p>
                  <button
                    type="button"
                    onClick={() => onStageTabChange('rules')}
                    className="px-4 py-2 rounded-full btn-fintech-primary text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Kembali ke Rules
                  </button>
                </div>
              ) : (
                <div className="max-w-shell mx-auto space-y-4">
                  <div className="rounded-xl border border-subtle bg-[#14141b] p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <button
                        type="button"
                        data-testid="results-edit-rules-btn"
                        onClick={() => onStageTabChange('rules')}
                        className="h-8 px-3 rounded-full bg-[#0b0b0e] border border-subtle hover:border-accent text-xs font-semibold text-fg-secondary hover:text-fg-primary flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                        Edit Rules
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-fg-primary">
                            {executedStrategyName}
                          </span>
                          <span
                            data-testid="executed-summary-badge"
                            className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-accent-subtle border border-accent-border text-purple-200"
                          >
                            {executedPayload.symbol} · {executedPayload.timeframe} ·{' '}
                            {executedPayload.start_date} s/d {executedPayload.end_date}
                          </span>
                          {hasUnrunMarketChanges && !isLoading && (
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-warning-bg border border-warning-border text-warning">
                              Run Settings berubah — klik Run (Ctrl + ↵) untuk update
                            </span>
                          )}
                          {isLoading && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-accent-subtle text-purple-200">
                              <Loader2
                                className="w-3 h-3 animate-spin"
                                aria-hidden="true"
                              />
                              Memperbarui laporan...
                            </span>
                          )}
                        </div>
                        {executedDescription && (
                          <p className="text-[11px] text-fg-muted truncate mt-0.5">
                            {executedDescription}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowPayloadJson((prev) => !prev)}
                      aria-expanded={showPayloadJson}
                      className="h-8 px-3 rounded-full bg-[#0b0b0e] border border-subtle hover:border-strong text-xs text-fg-secondary hover:text-fg-primary flex items-center gap-1.5 transition-colors"
                    >
                      <Code2 className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                      <span>{showPayloadJson ? 'Tutup JSON' : 'JSON'}</span>
                    </button>
                  </div>

                  {showPayloadJson && (
                    <pre className="p-3 rounded-lg bg-[#14141b] border border-subtle text-[11px] font-mono tabular-nums text-fg-secondary overflow-x-auto max-h-56">
                      {JSON.stringify(executedPayload, null, 2)}
                    </pre>
                  )}

                  <ReportActionsBar
                    executedPayload={executedPayload}
                    strategyName={executedStrategyName}
                    metrics={backtestResult.metrics}
                    equityCurve={backtestResult.equity_curve}
                    trades={backtestResult.trades}
                    aiNarrative={aiNarrative}
                    onAiNarrativeChange={onAiNarrativeChange}
                  />

                  <MetricsSummary
                    metrics={backtestResult.metrics}
                    symbol={executedPayload.symbol}
                    timeframe={executedPayload.timeframe}
                  />

                  <div ref={chartsAnchorRef}>
                    <BacktestCharts
                      symbol={executedPayload.symbol}
                      timeframe={executedPayload.timeframe}
                      candles={backtestResult.candles}
                      equityCurve={backtestResult.equity_curve}
                      trades={backtestResult.trades}
                      focusedTrade={focusedTrade}
                      onClearFocus={() => setFocusedTrade(null)}
                    />
                  </div>

                  <TradeHistoryTable
                    trades={backtestResult.trades}
                    focusedTradeNumber={focusedTrade?.tradeNumber ?? null}
                    onSelectTrade={handleSelectTradeFromTable}
                  />
                </div>
              )}
            </div>
          )}
        </main>

        {/* D. Right Panel — Collapsible Run Settings Inspector */}
        {rightOpen && (
          <div className="absolute lg:static inset-y-0 right-0 z-30 lg:z-10 w-[min(320px,90vw)] lg:w-[304px] shrink-0">
            <StudioRunSettingsPanel
              market={market}
              onMarketChange={onMarketChange}
              showAllErrors={runAttempted}
              onCloseMobile={() => setRightOpen(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
