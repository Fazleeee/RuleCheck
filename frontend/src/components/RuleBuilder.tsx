import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Hash,
  MinusCircle,
  Plus,
  Scale,
} from 'lucide-react';
import {
  formatIndicatorLabel,
  formatOperatorSymbol,
  OPERATOR_OPTIONS,
} from '../data/indicatorCatalog';
import {
  IndicatorSpec,
  LogicMode,
  Operator,
  RightOperandMode,
  RuleRowDraft,
} from '../types/backtest';
import { makeRuleId } from '../utils/payload';
import { IndicatorModal } from './IndicatorModal';

interface RuleBuilderProps {
  logic: LogicMode;
  onLogicChange: (logic: LogicMode) => void;
  rules: RuleRowDraft[];
  onRulesChange: (rules: RuleRowDraft[]) => void;
  errorMessage?: string;
}

interface ModalTarget {
  rowId: string;
  side: 'left' | 'right';
  currentSpec: IndicatorSpec | null;
}

export function RuleBuilder({
  logic,
  onLogicChange,
  rules,
  onRulesChange,
  errorMessage,
}: RuleBuilderProps) {
  const [modalTarget, setModalTarget] = useState<ModalTarget | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [openOperatorRowId, setOpenOperatorRowId] = useState<string | null>(null);

  const addMenuRef = useRef<HTMLDivElement>(null);
  const operatorPopoverRef = useRef<HTMLDivElement>(null);

  // Close floating popovers on outside click or Escape
  useEffect(() => {
    if (!addMenuOpen && !openOperatorRowId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (addMenuOpen && addMenuRef.current && !addMenuRef.current.contains(target)) {
        setAddMenuOpen(false);
      }
      if (
        openOperatorRowId &&
        operatorPopoverRef.current &&
        !operatorPopoverRef.current.contains(target)
      ) {
        setOpenOperatorRowId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddMenuOpen(false);
        setOpenOperatorRowId(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [addMenuOpen, openOperatorRowId]);

  const handleAddBasicRatio = () => {
    const newRow: RuleRowDraft = {
      id: makeRuleId(),
      left: null,
      operator: '>',
      rightMode: 'value',
      rightValue: '0',
      rightMultiplier: '1',
      rightIndicator: null,
    };
    onRulesChange([...rules, newRow]);
    setAddMenuOpen(false);
  };

  const handleAddRatioVsRatio = () => {
    const newRow: RuleRowDraft = {
      id: makeRuleId(),
      left: null,
      operator: '>=',
      rightMode: 'indicator',
      rightValue: '0',
      rightMultiplier: '1',
      rightIndicator: null,
    };
    onRulesChange([...rules, newRow]);
    setAddMenuOpen(false);
  };

  const updateRow = (id: string, patch: Partial<RuleRowDraft>) => {
    onRulesChange(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    onRulesChange(rules.filter((r) => r.id !== id));
    if (openOperatorRowId === id) setOpenOperatorRowId(null);
  };

  const handleSelectMetric = (spec: IndicatorSpec) => {
    if (!modalTarget) return;
    onRulesChange(
      rules.map((row) => {
        if (row.id !== modalTarget.rowId) return row;
        return modalTarget.side === 'left'
          ? { ...row, left: spec }
          : { ...row, rightIndicator: spec };
      })
    );
  };

  const mathOps = OPERATOR_OPTIONS.filter((o) => o.group === 'math');
  const crossOps = OPERATOR_OPTIONS.filter((o) => o.group === 'cross');

  return (
    <section
      aria-label="Rules"
      data-testid="rules-section"
      className="rounded-xl border border-subtle bg-surface/95 p-3.5 sm:p-5 space-y-4"
    >
      {/* Single "Rules" Header + Segmented AND/OR Toggle (when >= 2 rows) */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-bold tracking-tight text-fg-primary">
            Rules
          </h3>
          {rules.length > 0 && (
            <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-canvas border border-subtle text-purple-200">
              {rules.length}
            </span>
          )}
        </div>

        {rules.length >= 2 && (
          <div
            role="group"
            aria-label="Logika penggabungan Rules"
            className="inline-flex p-0.5 rounded-lg bg-canvas border border-subtle"
          >
            {(['AND', 'OR'] as LogicMode[]).map((mode) => {
              const active = logic === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`rules-logic-${mode}`}
                  aria-pressed={active}
                  onClick={() => onLogicChange(mode)}
                  className={`px-3 py-1 rounded-md text-xs font-mono font-semibold transition-colors ${
                    active
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-fg-muted hover:text-fg-primary'
                  }`}
                >
                  {mode}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Stockbit Screener Style Rule Rows */}
      {rules.length > 0 && (
        <div className="space-y-2.5">
          {rules.map((row, idx) => {
            const isOperatorOpen = openOperatorRowId === row.id;
            const leftEmpty = row.left === null;
            const rightEmpty =
              row.rightMode === 'indicator' && row.rightIndicator === null;

            return (
              <div key={row.id} className="space-y-2">
                {idx > 0 && (
                  <div className="flex items-center gap-2 pl-1">
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-elevated border border-subtle text-purple-300">
                      {logic}
                    </span>
                    <div className="h-px flex-1 bg-subtle" />
                  </div>
                )}

                <div
                  data-testid={`rule-row-${idx}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-nowrap sm:items-center p-2.5 sm:p-2 rounded-lg bg-canvas border border-subtle"
                >
                  {/* 1. Left Ratio Slot (Mobile Row 1 Left | Desktop Order 1) */}
                  <button
                    type="button"
                    data-testid={`rule-left-slot-${idx}`}
                    onClick={() =>
                      setModalTarget({
                        rowId: row.id,
                        side: 'left',
                        currentSpec: row.left,
                      })
                    }
                    className={`h-10 sm:h-9 px-3 rounded-md border text-left flex items-center justify-between gap-2 min-w-0 sm:order-1 sm:flex-1 transition-colors ${
                      leftEmpty
                        ? 'bg-[#101018] border-dashed border-strong hover:border-accent text-fg-muted'
                        : 'bg-surface border-subtle hover:border-accent text-fg-primary'
                    }`}
                  >
                    <span
                      className={`text-xs truncate ${
                        leftEmpty
                          ? 'font-medium text-fg-muted'
                          : 'font-mono tabular-nums font-semibold text-white'
                      }`}
                    >
                      {leftEmpty ? 'Ratio' : formatIndicatorLabel(row.left)}
                    </span>
                    <ChevronDown
                      className="w-3.5 h-3.5 text-fg-muted shrink-0"
                      aria-hidden="true"
                    />
                  </button>

                  {/* 2. Remove Row Button (⊖) (Mobile Row 1 Right | Desktop Order 3) */}
                  <button
                    type="button"
                    data-testid={`rule-remove-btn-${idx}`}
                    onClick={() => removeRow(row.id)}
                    aria-label="Hapus baris rule"
                    title="Hapus baris rule"
                    className="h-10 w-9 sm:h-9 sm:w-8 rounded-md flex items-center justify-center text-fg-muted hover:text-loss hover:bg-loss-bg shrink-0 transition-colors sm:order-3 sm:ml-auto"
                  >
                    <MinusCircle className="w-4 h-4" aria-hidden="true" />
                  </button>

                  {/* 3. Operator + Right Operand (Mobile Row 2 Full Width | Desktop Order 2) */}
                  <div
                    className={`col-span-2 flex items-center gap-2 min-w-0 sm:order-2 ${
                      row.rightMode === 'value' ? 'sm:flex-none' : 'sm:flex-[1.55]'
                    }`}
                  >
                    {/* Operator Trigger + Floating Popover (Anchored left on Row 2 in mobile) */}
                    <div
                      ref={isOperatorOpen ? operatorPopoverRef : undefined}
                      className="relative shrink-0"
                    >
                      <button
                        type="button"
                        data-testid={`rule-operator-btn-${idx}`}
                        aria-haspopup="listbox"
                        aria-expanded={isOperatorOpen}
                        aria-label="Pilih operator perbandingan"
                        onClick={() =>
                          setOpenOperatorRowId((prev) =>
                            prev === row.id ? null : row.id
                          )
                        }
                        className={`h-10 sm:h-9 px-3 rounded-md bg-surface border text-xs font-mono font-bold flex items-center justify-between gap-2 min-w-[68px] transition-colors ${
                          isOperatorOpen
                            ? 'border-accent text-white'
                            : 'border-subtle hover:border-strong text-purple-200'
                        }`}
                      >
                        <span>{formatOperatorSymbol(row.operator)}</span>
                        <ChevronDown
                          className="w-3.5 h-3.5 text-fg-muted shrink-0"
                          aria-hidden="true"
                        />
                      </button>

                      {isOperatorOpen && (
                        <div
                          role="listbox"
                          aria-label="Daftar operator perbandingan"
                          data-testid={`operator-popover-${idx}`}
                          className="absolute left-0 top-11 sm:top-10 z-40 w-44 max-w-[calc(100vw-2rem)] rounded-xl border border-subtle bg-[#151520] shadow-xl py-1.5 overflow-hidden"
                        >
                          {mathOps.map((opt) => {
                            const active = row.operator === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="option"
                                aria-selected={active}
                                data-testid={`operator-option-${opt.value}`}
                                onClick={() => {
                                  updateRow(row.id, { operator: opt.value as Operator });
                                  setOpenOperatorRowId(null);
                                }}
                                className={`w-full px-3.5 py-2 flex items-center justify-between text-left transition-colors ${
                                  active
                                    ? 'bg-[#222233] text-white'
                                    : 'text-fg-secondary hover:bg-[#1c1c2b] hover:text-white'
                                }`}
                              >
                                <span className="text-sm font-mono font-bold">
                                  {opt.symbol}
                                </span>
                                {active && (
                                  <span
                                    data-testid="operator-active-check"
                                    className="w-4 h-4 rounded-full bg-[#10b981] flex items-center justify-center shrink-0"
                                  >
                                    <Check
                                      className="w-2.5 h-2.5 text-white stroke-[3]"
                                      aria-hidden="true"
                                    />
                                  </span>
                                )}
                              </button>
                            );
                          })}

                          <div className="my-1 h-px bg-subtle" />

                          {crossOps.map((opt) => {
                            const active = row.operator === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="option"
                                aria-selected={active}
                                data-testid={`operator-option-${opt.value}`}
                                onClick={() => {
                                  updateRow(row.id, { operator: opt.value as Operator });
                                  setOpenOperatorRowId(null);
                                }}
                                className={`w-full px-3.5 py-2 flex items-center justify-between text-left transition-colors ${
                                  active
                                    ? 'bg-[#222233] text-white'
                                    : 'text-fg-secondary hover:bg-[#1c1c2b] hover:text-white'
                                }`}
                              >
                                <span className="text-xs font-mono font-semibold">
                                  {opt.symbol}
                                </span>
                                {active && (
                                  <span
                                    data-testid="operator-active-check"
                                    className="w-4 h-4 rounded-full bg-[#10b981] flex items-center justify-center shrink-0"
                                  >
                                    <Check
                                      className="w-2.5 h-2.5 text-white stroke-[3]"
                                      aria-hidden="true"
                                    />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Right Operand: Basic Ratio ([ 0 ]) OR Ratio vs Ratio ([ 1 ] × [ Ratio ]) */}
                    {row.rightMode === 'value' ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        data-testid={`rule-right-value-${idx}`}
                        aria-label="Nilai angka pembanding"
                        value={row.rightValue}
                        onChange={(e) =>
                          updateRow(row.id, { rightValue: e.target.value })
                        }
                        placeholder="0"
                        className="h-10 sm:h-9 flex-1 min-w-0 sm:flex-none sm:w-36 px-3 rounded-md bg-surface border border-subtle text-xs font-mono tabular-nums text-white focus:outline-none focus:border-accent transition-colors"
                      />
                    ) : (
                      <>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          max="1000"
                          step="0.1"
                          data-testid={`rule-right-mult-${idx}`}
                          aria-label="Pengali rasio kanan"
                          title="Pengali metrik kanan (mis. 1 atau 1.5)"
                          value={row.rightMultiplier}
                          onChange={(e) =>
                            updateRow(row.id, { rightMultiplier: e.target.value })
                          }
                          className="h-10 sm:h-9 w-14 sm:w-16 px-2 rounded-md bg-surface border border-subtle text-xs font-mono tabular-nums text-center text-purple-200 focus:outline-none focus:border-accent shrink-0"
                        />

                        <span className="text-xs font-mono font-bold text-fg-muted shrink-0">
                          ×
                        </span>

                        <button
                          type="button"
                          data-testid={`rule-right-slot-${idx}`}
                          onClick={() =>
                            setModalTarget({
                              rowId: row.id,
                              side: 'right',
                              currentSpec: row.rightIndicator,
                            })
                          }
                          className={`h-10 sm:h-9 px-3 rounded-md border text-left flex items-center justify-between gap-2 flex-1 min-w-0 transition-colors ${
                            rightEmpty
                              ? 'bg-[#101018] border-dashed border-strong hover:border-accent text-fg-muted'
                              : 'bg-surface border-subtle hover:border-accent text-fg-primary'
                          }`}
                        >
                          <span
                            className={`text-xs truncate ${
                              rightEmpty
                                ? 'font-medium text-fg-muted'
                                : 'font-mono tabular-nums font-semibold text-white'
                            }`}
                          >
                            {rightEmpty
                              ? 'Ratio'
                              : formatIndicatorLabel(row.rightIndicator)}
                          </span>
                          <ChevronDown
                            className="w-3.5 h-3.5 text-fg-muted shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* + Add Rules Button with Stockbit 2-Type Popover Menu */}
      <div ref={addMenuRef} className="relative inline-block">
        <button
          type="button"
          data-testid="add-rules-btn"
          aria-haspopup="menu"
          aria-expanded={addMenuOpen}
          onClick={() => setAddMenuOpen((prev) => !prev)}
          className="h-10 sm:h-9 px-4 rounded-lg border border-primary-border bg-accent-subtle hover:bg-primary/25 text-purple-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add Rules</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              addMenuOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {addMenuOpen && (
          <div
            role="menu"
            aria-label="Pilih tipe baris aturan"
            data-testid="add-rules-menu"
            className="absolute left-0 top-12 sm:top-11 z-40 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-subtle bg-[#151520] shadow-xl p-1.5 space-y-1"
          >
            <button
              type="button"
              role="menuitem"
              data-testid="add-basic-ratio-btn"
              onClick={handleAddBasicRatio}
              className="w-full p-2.5 rounded-lg hover:bg-[#222233] text-left flex items-start gap-2.5 transition-colors group"
            >
              <span className="w-7 h-7 rounded-md bg-canvas border border-subtle flex items-center justify-center text-accent shrink-0 mt-0.5">
                <Hash className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <div>
                <div className="text-xs font-semibold text-white">
                  Basic Ratio
                </div>
                <div className="text-[11px] font-mono text-fg-muted mt-0.5">
                  Ratio &gt; Value
                </div>
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              data-testid="add-ratio-vs-ratio-btn"
              onClick={handleAddRatioVsRatio}
              className="w-full p-2.5 rounded-lg hover:bg-[#222233] text-left flex items-start gap-2.5 transition-colors group"
            >
              <span className="w-7 h-7 rounded-md bg-canvas border border-subtle flex items-center justify-center text-accent shrink-0 mt-0.5">
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <div>
                <div className="text-xs font-semibold text-white">
                  Ratio vs Ratio
                </div>
                <div className="text-[11px] font-mono text-fg-muted mt-0.5">
                  Ratio &ge; 1 &times; Ratio
                </div>
              </div>
            </button>
          </div>
        )}
      </div>

      {errorMessage && (
        <p role="alert" className="text-xs text-loss">
          {errorMessage}
        </p>
      )}

      {modalTarget && (
        <IndicatorModal
          isOpen={true}
          initialSpec={modalTarget.currentSpec}
          onSelect={handleSelectMetric}
          onClose={() => setModalTarget(null)}
        />
      )}
    </section>
  );
}

export type { RightOperandMode };
