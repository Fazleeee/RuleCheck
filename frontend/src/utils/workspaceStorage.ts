import { supabase } from '../lib/supabase';
import {
  LogicMode,
  MarketRiskDraft,
  RuleRowDraft,
  WorkspaceStrategyItem,
} from '../types/backtest';
import { makeRuleId } from './payload';

export const WORKSPACE_STORAGE_KEY = 'rulecheck_workspace_v2';
export const WORKSPACE_SESSION_KEY = 'rulecheck_active_session_v2';

export const DEFAULT_MARKET_CONFIG: MarketRiskDraft = {
  symbol: 'BTCUSDT',
  timeframe: '1h',
  startDate: '2024-01-01',
  endDate: '2024-06-30',
  initialCapital: '10000',
  positionSizePct: '100',
  feePct: '0.1',
  slippagePct: '0.05',
  stopLossEnabled: false,
  stopLossPct: '4',
  takeProfitEnabled: false,
  takeProfitPct: '12',
  exitMode: 'rule_false',
  maxHoldBars: '',
};

export function generateStrategyUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Safe RFC4122 v4 fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createBlankWorkspaceStrategy(): WorkspaceStrategyItem {
  return {
    id: generateStrategyUuid(),
    name: 'Untitled Strategy',
    description: '',
    rulesLogic: 'AND',
    rules: [],
    market: { ...DEFAULT_MARKET_CONFIG },
    updatedAt: new Date().toISOString(),
  };
}

function normalizeRules(rawRules: unknown): RuleRowDraft[] {
  if (!Array.isArray(rawRules)) return [];
  return rawRules
    .filter((r): r is Partial<RuleRowDraft> => Boolean(r && typeof r === 'object'))
    .map((r) => ({
      id: typeof r.id === 'string' && r.id ? r.id : makeRuleId(),
      left: r.left ? { ...r.left, params: { ...(r.left.params ?? {}) } } : null,
      operator: r.operator ?? '>',
      rightMode: r.rightMode === 'indicator' ? 'indicator' : 'value',
      rightValue: typeof r.rightValue === 'string' ? r.rightValue : '0',
      rightMultiplier: typeof r.rightMultiplier === 'string' ? r.rightMultiplier : '1',
      rightIndicator: r.rightIndicator
        ? { ...r.rightIndicator, params: { ...(r.rightIndicator.params ?? {}) } }
        : null,
    }));
}

function normalizeMarket(rawMarket: unknown): MarketRiskDraft {
  if (!rawMarket || typeof rawMarket !== 'object') {
    return { ...DEFAULT_MARKET_CONFIG };
  }
  return {
    ...DEFAULT_MARKET_CONFIG,
    ...(rawMarket as Partial<MarketRiskDraft>),
  };
}

function normalizeStrategyItem(raw: unknown): WorkspaceStrategyItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id ? obj.id : generateStrategyUuid();
  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name
      : 'Untitled Strategy';
  const description = typeof obj.description === 'string' ? obj.description : '';
  const rulesLogic: LogicMode = obj.rulesLogic === 'OR' ? 'OR' : 'AND';
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt
      ? obj.updatedAt
      : new Date().toISOString();

  return {
    id,
    name,
    description,
    rulesLogic,
    rules: normalizeRules(obj.rules),
    market: normalizeMarket(obj.market),
    updatedAt,
  };
}

export function readGuestStrategies(): WorkspaceStrategyItem[] {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeStrategyItem)
      .filter((item): item is WorkspaceStrategyItem => item !== null);
  } catch {
    return [];
  }
}

export function writeGuestStrategies(items: WorkspaceStrategyItem[]): void {
  try {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore localStorage quota errors
  }
}

export interface PersistedSessionView {
  view: 'landing' | 'studio';
  activeStrategyId: string | null;
}

export function readSessionView(): PersistedSessionView {
  try {
    const raw = window.sessionStorage.getItem(WORKSPACE_SESSION_KEY);
    if (!raw) return { view: 'landing', activeStrategyId: null };
    const parsed = JSON.parse(raw) as Partial<PersistedSessionView>;
    return {
      view: parsed.view === 'studio' ? 'studio' : 'landing',
      activeStrategyId:
        typeof parsed.activeStrategyId === 'string' ? parsed.activeStrategyId : null,
    };
  } catch {
    return { view: 'landing', activeStrategyId: null };
  }
}

export function writeSessionView(state: PersistedSessionView): void {
  try {
    window.sessionStorage.setItem(WORKSPACE_SESSION_KEY, JSON.stringify(state));
  } catch {
    // Ignore sessionStorage errors
  }
}

interface SupabaseStrategyRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  rules_logic: string;
  rules: unknown;
  market_config: unknown;
  updated_at: string;
}

export async function fetchCloudStrategies(
  userId: string
): Promise<WorkspaceStrategyItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('strategies')
    .select('id, user_id, name, description, rules_logic, rules, market_config, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error || !Array.isArray(data)) {
    throw new Error(error?.message ?? 'Gagal memuat strategi dari Supabase.');
  }

  return (data as SupabaseStrategyRow[]).map((row) => ({
    id: row.id,
    name: row.name?.trim() ? row.name : 'Untitled Strategy',
    description: row.description ?? '',
    rulesLogic: row.rules_logic === 'OR' ? 'OR' : 'AND',
    rules: normalizeRules(row.rules),
    market: normalizeMarket(row.market_config),
    updatedAt: row.updated_at || new Date().toISOString(),
  }));
}

export async function upsertCloudStrategy(
  userId: string,
  item: WorkspaceStrategyItem
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('strategies').upsert(
    {
      id: item.id,
      user_id: userId,
      name: item.name.trim() || 'Untitled Strategy',
      description: item.description,
      rules_logic: item.rulesLogic,
      rules: item.rules,
      market_config: item.market,
      updated_at: item.updatedAt,
    },
    { onConflict: 'id' }
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function deleteCloudStrategy(
  userId: string,
  strategyId: string
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('strategies')
    .delete()
    .eq('id', strategyId)
    .eq('user_id', userId);
  if (error) {
    throw new Error(error.message);
  }
}
