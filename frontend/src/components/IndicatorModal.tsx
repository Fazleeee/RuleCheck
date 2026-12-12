import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronRight, Search, Sliders, X } from 'lucide-react';
import {
  createDefaultIndicatorSpec,
  formatIndicatorLabel,
  INDICATOR_CATEGORIES,
  INDICATOR_CATALOG,
  INDICATOR_META_BY_ID,
  IndicatorCategory,
  IndicatorMeta,
  QuickVariant,
  sanitizeIndicatorSpec,
} from '../data/indicatorCatalog';
import { IndicatorName, IndicatorSpec } from '../types/backtest';

interface IndicatorModalProps {
  isOpen: boolean;
  initialSpec: IndicatorSpec | null;
  onSelect: (spec: IndicatorSpec) => void;
  onClose: () => void;
}

function specsEqual(a: IndicatorSpec | null, b: IndicatorSpec): boolean {
  if (!a) return false;
  if (a.indicator !== b.indicator || a.output !== b.output) return false;
  const keysA = Object.keys(a.params);
  const keysB = Object.keys(b.params);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Number(a.params[k]) === Number(b.params[k]));
}

export function IndicatorModal({
  isOpen,
  initialSpec,
  onSelect,
  onClose,
}: IndicatorModalProps) {
  const searchRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<IndicatorCategory | null>(
    null
  );
  const [selectedIndicator, setSelectedIndicator] = useState<IndicatorName | null>(
    null
  );

  // Collapsible custom parameter state at bottom of Column 3
  const [customOpen, setCustomOpen] = useState(false);
  const [customOutput, setCustomOutput] = useState<string>('value');
  const [customParams, setCustomParams] = useState<Record<string, string>>({});
  const [paramError, setParamError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setCustomOpen(false);
    setParamError(null);

    if (initialSpec && INDICATOR_META_BY_ID[initialSpec.indicator]) {
      const meta = INDICATOR_META_BY_ID[initialSpec.indicator];
      setSelectedCategory(meta.category);
      if (meta.isDirect) {
        setSelectedIndicator(null);
      } else {
        setSelectedIndicator(initialSpec.indicator);
        setCustomOutput(initialSpec.output);
        const draft: Record<string, string> = {};
        for (const p of meta.params) {
          draft[p.key] = String(initialSpec.params[p.key] ?? p.defaultValue);
        }
        setCustomParams(draft);
      }
    } else {
      // Stockbit empty Ratio slot behavior: Column 2 & Column 3 start completely empty!
      setSelectedCategory(null);
      setSelectedIndicator(null);
    }

    let timer: number | undefined;
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isOpen, initialSpec]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const handleClickCategory = (cat: IndicatorCategory) => {
    setSelectedCategory(cat);
    setSelectedIndicator(null);
    setCustomOpen(false);
    setParamError(null);
  };

  const handleClickMetricInCol2 = (meta: IndicatorMeta) => {
    if (meta.isDirect) {
      // Direct item (no '>' arrow): immediately select & close modal!
      onSelect({ indicator: meta.id, output: meta.outputs[0].value, params: {} });
      onClose();
      return;
    }

    // Group / multi-period item (has '>' arrow): open variants in Column 3!
    const freshSpec = createDefaultIndicatorSpec(meta.id);
    setSelectedIndicator(meta.id);
    setCustomOutput(freshSpec.output);
    const draft: Record<string, string> = {};
    for (const p of meta.params) {
      draft[p.key] = String(freshSpec.params[p.key]);
    }
    setCustomParams(draft);
    setCustomOpen(false);
    setParamError(null);
  };

  const handlePickVariant = (spec: IndicatorSpec) => {
    onSelect(sanitizeIndicatorSpec(spec));
    onClose();
  };

  const selectedMeta = selectedIndicator
    ? INDICATOR_META_BY_ID[selectedIndicator]
    : null;

  const categoryIndicators = useMemo(
    () =>
      selectedCategory
        ? INDICATOR_CATALOG.filter((m) => m.category === selectedCategory)
        : [],
    [selectedCategory]
  );

  const searchResults = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/[\s(),]+/)
      .filter(Boolean);
    if (tokens.length === 0) return [];
    const matches: {
      meta: IndicatorMeta;
      variant: QuickVariant;
    }[] = [];
    for (const meta of INDICATOR_CATALOG) {
      for (const v of meta.quickVariants) {
        const haystack = [
          meta.name,
          meta.shortName,
          meta.id,
          meta.description,
          meta.category,
          v.label,
          v.subtitle,
        ]
          .join(' ')
          .toLowerCase();
        if (tokens.every((tok) => haystack.includes(tok))) {
          matches.push({ meta, variant: v });
        }
      }
    }
    return matches;
  }, [searchQuery]);

  const handleApplyCustom = () => {
    if (!selectedMeta) return;
    const numericParams: Record<string, number> = {};
    for (const p of selectedMeta.params) {
      const raw = (customParams[p.key] ?? '').trim();
      const val = Number(raw);
      if (raw === '' || !Number.isFinite(val)) {
        setParamError(`Parameter "${p.label}" wajib berupa angka valid.`);
        return;
      }
      if (!p.isFloat && !Number.isInteger(val)) {
        setParamError(`Parameter "${p.label}" wajib bilangan bulat.`);
        return;
      }
      if (val < p.min || val > p.max) {
        setParamError(`"${p.label}" harus di antara ${p.min} dan ${p.max}.`);
        return;
      }
      numericParams[p.key] = val;
    }

    setParamError(null);
    onSelect(
      sanitizeIndicatorSpec({
        indicator: selectedMeta.id,
        output: customOutput,
        params: numericParams,
      })
    );
    onClose();
  };

  if (!isOpen) return null;

  const isSearching = searchQuery.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay backdrop-blur-xs p-2.5 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select Crypto Metric"
        data-testid="select-crypto-metric-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl rounded-xl border border-subtle bg-[#111118] shadow-xl overflow-hidden flex flex-col h-[88dvh] md:h-auto max-h-[88dvh]"
      >
        {/* Top Header + Full-Width Search Input */}
        <div className="px-3.5 sm:px-4 pt-3.5 pb-3 border-b border-subtle bg-[#15151f] space-y-2.5 sm:space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold tracking-tight text-white">
              Select Crypto Metric
            </h2>
            <button
              type="button"
              data-testid="indicator-modal-close"
              onClick={onClose}
              aria-label="Tutup modal Select Crypto Metric"
              className="w-8 h-8 rounded-md flex items-center justify-center text-fg-muted hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              data-testid="metric-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search metric, ratio, band, or candlestick pattern (e.g. +2 SD, EMA 200, OBV)..."
              aria-label="Search crypto metric"
              className="w-full h-10 sm:h-9 pl-9 pr-14 rounded-lg bg-[#09090e] border border-subtle text-xs sm:text-sm text-white placeholder:text-fg-muted focus:outline-none focus:border-accent"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-fg-muted hover:text-white px-1.5 py-0.5 rounded bg-elevated"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Body: Instant Search List OR Mobile 3-Step Drill-Down / Desktop 3 Stockbit Columns */}
        {isSearching ? (
          <div
            data-testid="metric-search-results"
            className="flex-1 min-h-0 md:flex-none md:h-[440px] overflow-y-auto overscroll-contain p-3 space-y-1"
          >
            {searchResults.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2">
                <p className="text-xs text-fg-secondary">
                  Tidak ada metrik yang cocok dengan &ldquo;{searchQuery}&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3 py-1.5 rounded-md bg-elevated border border-subtle text-xs text-fg-secondary hover:text-white"
                >
                  Reset Search
                </button>
              </div>
            ) : (
              searchResults.map((item, idx) => {
                const active = specsEqual(initialSpec, item.variant.spec);
                return (
                  <button
                    key={`${item.meta.id}-${item.variant.label}-${idx}`}
                    type="button"
                    onClick={() => handlePickVariant(item.variant.spec)}
                    className={`w-full px-3 py-2.5 sm:py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                      active
                        ? 'bg-[#232334] text-white'
                        : 'hover:bg-[#1b1b28] text-fg-secondary hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-white truncate">
                          {item.variant.label}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1b1b28] border border-subtle text-fg-muted shrink-0">
                          {item.meta.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-fg-muted truncate mt-0.5">
                        {item.variant.subtitle}
                      </p>
                    </div>
                    {active && (
                      <span className="w-4 h-4 rounded-full bg-[#10b981] flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 text-white stroke-[3]" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col md:flex-none md:grid md:grid-cols-12 md:h-[440px] md:divide-x divide-subtle overflow-hidden">
            {/* Column 1 (Mobile Step 1 when selectedCategory === null): 10 Categories */}
            <div
              aria-label="Kolom Kategori Metrik"
              data-testid="metric-col-1"
              className={`${
                selectedCategory === null ? 'flex-1 min-h-0 block' : 'hidden'
              } md:block md:col-span-4 md:h-full overflow-y-auto overscroll-contain p-2 space-y-0.5 bg-[#0e0e15]`}
            >
              {INDICATOR_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={`metric-cat-${cat}`}
                    onClick={() => handleClickCategory(cat)}
                    className={`w-full px-3 py-3 md:py-2.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#252536] text-white font-semibold'
                        : 'text-fg-secondary hover:bg-[#191926] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{cat}</span>
                    <ChevronRight
                      className={`w-4 h-4 md:w-3.5 md:h-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-fg-muted'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            {/* Column 2 (Mobile Step 2 when selectedCategory !== null && selectedIndicator === null) */}
            <div
              aria-label="Kolom Daftar Metrik"
              data-testid="metric-col-2"
              className={`${
                selectedCategory !== null && selectedIndicator === null
                  ? 'flex flex-col flex-1 min-h-0'
                  : 'hidden'
              } md:flex md:flex-col md:col-span-4 md:h-full overflow-hidden bg-[#111118]`}
            >
              {selectedCategory !== null && (
                <div className="md:hidden shrink-0 px-3 py-2.5 border-b border-subtle bg-[#151520] flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="metric-mobile-back-to-cat"
                    onClick={() => {
                      setSelectedCategory(null);
                      setSelectedIndicator(null);
                    }}
                    className="h-8 px-2.5 rounded-md bg-[#1f1f2e] border border-subtle text-xs font-semibold text-purple-200 hover:text-white inline-flex items-center gap-1.5 shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kategori</span>
                  </button>
                  <span className="text-xs font-semibold text-white truncate">
                    {selectedCategory}
                  </span>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-0.5">
                {selectedCategory !== null &&
                  categoryIndicators.map((meta) => {
                    const isDirectSelected =
                      Boolean(meta.isDirect) &&
                      initialSpec?.indicator === meta.id;
                    const isGroupOpen =
                      !meta.isDirect && selectedIndicator === meta.id;
                    const highlighted = isDirectSelected || isGroupOpen;

                    return (
                      <button
                        key={meta.id}
                        type="button"
                        data-testid={`metric-item-${meta.id}`}
                        onClick={() => handleClickMetricInCol2(meta)}
                        className={`w-full px-3 py-3 md:py-2.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                          highlighted
                            ? 'bg-[#252536] text-white'
                            : 'text-fg-secondary hover:bg-[#191926] hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">
                            {meta.name}
                          </div>
                          <div className="text-[10px] text-fg-muted truncate">
                            {meta.description}
                          </div>
                        </div>

                        {meta.isDirect ? (
                          isDirectSelected ? (
                            <span className="w-4 h-4 rounded-full bg-[#10b981] flex items-center justify-center shrink-0">
                              <Check
                                className="w-2.5 h-2.5 text-white stroke-[3]"
                                aria-hidden="true"
                              />
                            </span>
                          ) : null
                        ) : (
                          <ChevronRight
                            className={`w-4 h-4 md:w-3.5 md:h-3.5 shrink-0 ${
                              highlighted ? 'text-white' : 'text-fg-muted'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Column 3 (Mobile Step 3 when selectedIndicator !== null): Variants & Custom Params */}
            <div
              aria-label="Kolom Varian Metrik"
              data-testid="metric-col-3"
              className={`${
                selectedIndicator !== null
                  ? 'flex flex-col flex-1 min-h-0'
                  : 'hidden'
              } md:flex md:flex-col md:col-span-4 md:h-full overflow-hidden bg-[#14141d]`}
            >
              {selectedMeta && !selectedMeta.isDirect ? (
                <>
                  <div className="md:hidden shrink-0 px-3 py-2.5 border-b border-subtle bg-[#151520] flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="metric-mobile-back-to-metrics"
                      onClick={() => {
                        setSelectedIndicator(null);
                        setCustomOpen(false);
                        setParamError(null);
                      }}
                      className="h-8 px-2.5 rounded-md bg-[#1f1f2e] border border-subtle text-xs font-semibold text-purple-200 hover:text-white inline-flex items-center gap-1.5 shrink-0 max-w-[170px]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{selectedCategory}</span>
                    </button>
                    <span className="text-xs font-semibold text-white truncate">
                      {selectedMeta.shortName || selectedMeta.name}
                    </span>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 flex flex-col justify-between">
                    <div className="space-y-0.5">
                      {selectedMeta.quickVariants.map((variant) => {
                        const isCurrent = specsEqual(initialSpec, variant.spec);
                        return (
                          <button
                            key={variant.label}
                            type="button"
                            onClick={() => handlePickVariant(variant.spec)}
                            className={`w-full px-3 py-2.5 md:py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                              isCurrent
                                ? 'bg-[#252536] text-white'
                                : 'text-fg-secondary hover:bg-[#1d1d2b] hover:text-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-mono tabular-nums font-semibold truncate">
                                {variant.label}
                              </div>
                              <div className="text-[10px] text-fg-muted truncate">
                                {variant.subtitle}
                              </div>
                            </div>

                            {isCurrent && (
                              <span className="w-4 h-4 rounded-full bg-[#10b981] flex items-center justify-center shrink-0">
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

                    {/* Compact Collapsible Custom Parameter Section at Bottom of Col 3 */}
                    {selectedMeta.params.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-subtle">
                        <button
                          type="button"
                          aria-expanded={customOpen}
                          onClick={() => setCustomOpen((prev) => !prev)}
                          className="w-full px-2.5 py-2 md:py-1.5 rounded-md flex items-center justify-between text-[11px] font-medium text-fg-muted hover:text-white hover:bg-[#1d1d2b] transition-colors"
                        >
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            <Sliders className="w-3 h-3 text-accent shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              Custom Parameter ({formatIndicatorLabel({
                                indicator: selectedMeta.id,
                                output: customOutput,
                                params: Object.fromEntries(
                                  selectedMeta.params.map((p) => [
                                    p.key,
                                    Number(customParams[p.key] ?? p.defaultValue),
                                  ])
                                ),
                              })})
                            </span>
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                              customOpen ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>

                        {customOpen && (
                          <div className="p-2.5 mt-1 rounded-lg bg-[#0c0c12] border border-subtle space-y-2.5">
                            {selectedMeta.outputs.length > 1 && (
                              <div>
                                <span className="block text-[10px] text-fg-muted mb-1">
                                  Output Line
                                </span>
                                <div className="flex flex-wrap gap-1">
                                  {selectedMeta.outputs.map((out) => {
                                    const active = customOutput === out.value;
                                    return (
                                      <button
                                        key={out.value}
                                        type="button"
                                        onClick={() => setCustomOutput(out.value)}
                                        className={`px-2.5 py-1 rounded text-[10px] font-medium border ${
                                          active
                                            ? 'bg-accent-subtle border-accent text-purple-200'
                                            : 'bg-surface border-subtle text-fg-muted hover:text-white'
                                        }`}
                                      >
                                        {out.shortLabel}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                              {selectedMeta.params.map((param) => (
                                <div key={param.key}>
                                  <label
                                    htmlFor={`custom-param-${selectedMeta.id}-${param.key}`}
                                    className="block text-[10px] text-fg-muted mb-0.5 truncate"
                                  >
                                    {param.label}
                                  </label>
                                  <input
                                    id={`custom-param-${selectedMeta.id}-${param.key}`}
                                    type="number"
                                    inputMode="decimal"
                                    min={param.min}
                                    max={param.max}
                                    step={param.step}
                                    value={
                                      customParams[param.key] ??
                                      String(param.defaultValue)
                                    }
                                    onChange={(e) =>
                                      setCustomParams((prev) => ({
                                        ...prev,
                                        [param.key]: e.target.value,
                                      }))
                                    }
                                    className="w-full h-9 md:h-8 px-2 rounded bg-surface border border-subtle text-xs font-mono tabular-nums text-white focus:outline-none focus:border-accent"
                                  />
                                </div>
                              ))}
                            </div>

                            {paramError && (
                              <p role="alert" className="text-[11px] text-loss">
                                {paramError}
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={handleApplyCustom}
                              className="w-full h-9 md:h-8 rounded-md btn-fintech-primary text-xs font-semibold text-white"
                            >
                              Apply Custom
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
