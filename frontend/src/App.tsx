import { useEffect, useRef, useState } from 'react';
import { AuthModal, AuthModalTab } from './components/AuthModal';
import { LandingHero } from './components/LandingHero';
import { StudioStageTab, StudioWorkspace } from './components/StudioWorkspace';
import { supabase } from './lib/supabase';
import {
  BacktestRequestPayload,
  BacktestResponse,
  LogicMode,
  MarketRiskDraft,
  RuleRowDraft,
  WorkspaceStrategyItem,
} from './types/backtest';
import { postBacktestRequest } from './utils/format';
import { buildValidatedBacktestPayload } from './utils/payload';
import {
  createBlankWorkspaceStrategy,
  deleteCloudStrategy,
  fetchCloudStrategies,
  readGuestStrategies,
  readSessionView,
  upsertCloudStrategy,
  writeGuestStrategies,
  writeSessionView,
} from './utils/workspaceStorage';

type AppView = 'landing' | 'studio';

function isPristineUntitled(item: WorkspaceStrategyItem): boolean {
  return (
    item.name === 'Untitled Strategy' &&
    item.description === '' &&
    item.rules.length === 0
  );
}

export function App() {
  const initialSession = readSessionView();
  const initialGuestList = readGuestStrategies();

  const [view, setView] = useState<AppView>(() => initialSession.view);
  const [stageTab, setStageTab] = useState<StudioStageTab>('rules');

  // Auth Session State (Hybrid: Guest Mode when null, Supabase Cloud when signed in)
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<AuthModalTab>('signin');

  // Single-source-of-truth Workspace Strategies State
  const [strategies, setStrategies] = useState<WorkspaceStrategyItem[]>(() => {
    if (initialGuestList.length > 0) return initialGuestList;
    if (initialSession.view === 'studio') {
      const seed = createBlankWorkspaceStrategy();
      writeGuestStrategies([seed]);
      return [seed];
    }
    return [];
  });

  const [activeStrategyId, setActiveStrategyId] = useState<string>(() => {
    if (
      initialSession.activeStrategyId &&
      initialGuestList.some((s) => s.id === initialSession.activeStrategyId)
    ) {
      return initialSession.activeStrategyId;
    }
    return initialGuestList[0]?.id ?? strategies[0]?.id ?? '';
  });

  // Track which strategy was edited so debounced 400ms cloud upsert targets only dirty item
  const [dirtyCloudItem, setDirtyCloudItem] = useState<WorkspaceStrategyItem | null>(
    null
  );

  // Execution & Report State
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [backtestResult, setBacktestResult] = useState<BacktestResponse | null>(null);
  const [executedPayload, setExecutedPayload] = useState<BacktestRequestPayload | null>(
    null
  );
  const [executedStrategyName, setExecutedStrategyName] =
    useState<string>('Untitled Strategy');
  const [executedDescription, setExecutedDescription] = useState<string>('');
  const [aiNarrative, setAiNarrative] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Persist current view & activeStrategyId in sessionStorage so page refresh inside Studio stays in Studio
  useEffect(() => {
    writeSessionView({
      view,
      activeStrategyId: activeStrategyId || null,
    });
  }, [view, activeStrategyId]);

  // Guest Mode Auto-Save to localStorage whenever strategies list changes
  useEffect(() => {
    if (!userId) {
      writeGuestStrategies(strategies);
    }
  }, [strategies, userId]);

  // Signed-In Mode Debounced (~400ms) Auto-Save Upsert to Supabase Cloud
  useEffect(() => {
    if (!userId || !dirtyCloudItem) return;
    const snapshot = dirtyCloudItem;
    const timer = window.setTimeout(() => {
      upsertCloudStrategy(userId, snapshot).catch(() => {
        // Keep local UI responsive even if network is momentarily offline
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [userId, dirtyCloudItem]);

  // Subscribe to Supabase Auth Session (no-op when .env is unconfigured)
  useEffect(() => {
    if (!supabase) return;

    let cancelled = false;

    const loadUserWorkspace = async (uid: string, email: string | null) => {
      setUserId(uid);
      setUserEmail(email);
      try {
        const cloudItems = await fetchCloudStrategies(uid);
        if (cancelled) return;
        if (cloudItems.length > 0) {
          setStrategies(cloudItems);
          setActiveStrategyId(cloudItems[0].id);
        } else {
          const seed = createBlankWorkspaceStrategy();
          setStrategies([seed]);
          setActiveStrategyId(seed.id);
          await upsertCloudStrategy(uid, seed);
        }
      } catch {
        // Fallback gracefully if schema hasn't been created yet
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const session = data.session;
      if (session?.user) {
        void loadUserWorkspace(session.user.id, session.user.email ?? null);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === 'SIGNED_IN' && session?.user) {
        void loadUserWorkspace(session.user.id, session.user.email ?? null);
      } else if (event === 'SIGNED_OUT') {
        setUserId(null);
        setUserEmail(null);
        setDirtyCloudItem(null);
        const guestItems = readGuestStrategies();
        if (guestItems.length > 0) {
          setStrategies(guestItems);
          setActiveStrategyId(guestItems[0].id);
        } else {
          const seed = createBlankWorkspaceStrategy();
          setStrategies([seed]);
          setActiveStrategyId(seed.id);
        }
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const activeStrategy: WorkspaceStrategyItem =
    strategies.find((s) => s.id === activeStrategyId) ??
    strategies[0] ??
    createBlankWorkspaceStrategy();

  const updateActiveStrategy = (
    updater: (current: WorkspaceStrategyItem) => WorkspaceStrategyItem
  ) => {
    setStrategies((prev) => {
      const targetId = activeStrategy.id;
      const exists = prev.some((item) => item.id === targetId);
      const baseList = exists ? prev : [activeStrategy, ...prev];
      let updatedItem: WorkspaceStrategyItem | null = null;

      const nextList = baseList.map((item) => {
        if (item.id !== targetId) return item;
        updatedItem = {
          ...updater(item),
          updatedAt: new Date().toISOString(),
        };
        return updatedItem;
      });

      if (userId && updatedItem) {
        setDirtyCloudItem(updatedItem);
      }
      return nextList;
    });
  };

  const createAndActivateNewStrategy = (reuseSinglePristine: boolean) => {
    abortRef.current?.abort();
    setIsLoading(false);
    setErrorBanner(null);
    setStageTab('rules');

    if (
      reuseSinglePristine &&
      strategies.length === 1 &&
      isPristineUntitled(strategies[0])
    ) {
      setActiveStrategyId(strategies[0].id);
      setView('studio');
      return;
    }

    const fresh = createBlankWorkspaceStrategy();
    setStrategies((prev) => [fresh, ...prev]);
    setActiveStrategyId(fresh.id);
    if (userId) {
      void upsertCloudStrategy(userId, fresh).catch(() => {});
    }
    setView('studio');
  };

  const handleStartCreateNewFromHero = () => {
    createAndActivateNewStrategy(true);
  };

  const handleCreateNewInsideStudio = () => {
    createAndActivateNewStrategy(false);
  };

  const handleOpenStudioFromNav = () => {
    setErrorBanner(null);
    if (strategies.length === 0) {
      createAndActivateNewStrategy(false);
      return;
    }
    if (!strategies.some((s) => s.id === activeStrategyId)) {
      setActiveStrategyId(strategies[0].id);
    }
    setView('studio');
  };

  const handleSelectStrategyById = (id: string) => {
    abortRef.current?.abort();
    setIsLoading(false);
    setErrorBanner(null);
    setActiveStrategyId(id);
    setStageTab('rules');
  };

  const handleDeleteStrategyById = (id: string) => {
    if (userId) {
      void deleteCloudStrategy(userId, id).catch(() => {});
    }

    setStrategies((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      if (remaining.length > 0) {
        if (activeStrategyId === id) {
          setActiveStrategyId(remaining[0].id);
          setStageTab('rules');
        }
        return remaining;
      }

      // Always keep at least 1 clean Untitled Strategy ready in Studio
      const fallback = createBlankWorkspaceStrategy();
      setActiveStrategyId(fallback.id);
      setStageTab('rules');
      if (userId) {
        void upsertCloudStrategy(userId, fallback).catch(() => {});
      }
      return [fallback];
    });
  };

  const handleOpenAuthModal = (tab: AuthModalTab) => {
    setAuthInitialTab(tab);
    setAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  const handleRunBacktest = async () => {
    let payload: BacktestRequestPayload;
    try {
      payload = buildValidatedBacktestPayload(
        activeStrategy.market,
        activeStrategy.rulesLogic,
        activeStrategy.rules
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Konfigurasi tidak valid.');
      return;
    }

    setErrorBanner(null);
    const snapshotTitle = activeStrategy.name.trim() || 'Untitled Strategy';
    const snapshotDesc = activeStrategy.description.trim();

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);

    try {
      const response = await postBacktestRequest(payload, controller.signal);
      setBacktestResult(response);
      setExecutedPayload(payload);
      setExecutedStrategyName(snapshotTitle);
      setExecutedDescription(snapshotDesc);
      setAiNarrative(null);
      setStageTab('report');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof Error && err.name === 'AbortError') return;
      setErrorBanner(
        err instanceof Error ? err.message : 'Gagal menghubungi server backtest.'
      );
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
    }
  };

  return (
    <>
      {view === 'landing' && (
        <LandingHero
          onCreateNew={handleStartCreateNewFromHero}
          onOpenStudio={handleOpenStudioFromNav}
          hasExistingStrategies={strategies.length > 0}
          userEmail={userEmail}
          onOpenAuthModal={handleOpenAuthModal}
          onSignOut={handleSignOut}
        />
      )}

      {view === 'studio' && (
        <StudioWorkspace
          stageTab={stageTab}
          onStageTabChange={setStageTab}
          strategies={strategies}
          activeStrategyId={activeStrategy.id}
          onSelectStrategyById={handleSelectStrategyById}
          onCreateNewStrategy={handleCreateNewInsideStudio}
          onDeleteStrategyById={handleDeleteStrategyById}
          strategyName={activeStrategy.name}
          onStrategyNameChange={(name) =>
            updateActiveStrategy((cur) => ({ ...cur, name }))
          }
          strategyDescription={activeStrategy.description}
          onStrategyDescriptionChange={(description) =>
            updateActiveStrategy((cur) => ({ ...cur, description }))
          }
          market={activeStrategy.market}
          onMarketChange={(market: MarketRiskDraft) =>
            updateActiveStrategy((cur) => ({ ...cur, market }))
          }
          rulesLogic={activeStrategy.rulesLogic}
          onRulesLogicChange={(rulesLogic: LogicMode) =>
            updateActiveStrategy((cur) => ({ ...cur, rulesLogic }))
          }
          rules={activeStrategy.rules}
          onRulesChange={(rules: RuleRowDraft[]) =>
            updateActiveStrategy((cur) => ({ ...cur, rules }))
          }
          onRunBacktest={handleRunBacktest}
          onCancelRun={() => {
            abortRef.current?.abort();
            setIsLoading(false);
          }}
          onBackToLanding={() => {
            abortRef.current?.abort();
            setIsLoading(false);
            setErrorBanner(null);
            setView('landing');
          }}
          isLoading={isLoading}
          errorBanner={errorBanner}
          onDismissError={() => setErrorBanner(null)}
          backtestResult={backtestResult}
          executedPayload={executedPayload}
          executedStrategyName={executedStrategyName}
          executedDescription={executedDescription}
          aiNarrative={aiNarrative}
          onAiNarrativeChange={setAiNarrative}
          userEmail={userEmail}
          onOpenAuthModal={handleOpenAuthModal}
          onSignOut={handleSignOut}
        />
      )}

      <AuthModal
        isOpen={authModalOpen}
        initialTab={authInitialTab}
        onClose={() => setAuthModalOpen(false)}
      />
    </>
  );
}

export default App;
