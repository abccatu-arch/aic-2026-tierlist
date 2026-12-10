import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiRequestError, fetchStages, fetchStats } from "./api";
import { HeaderBar } from "./components/HeaderBar";
import { HeroDetailModal } from "./components/HeroDetailModal";
import { ScoringControls } from "./components/ScoringControls";
import { SideCompareBoard } from "./components/SideCompareBoard";
import { StatsTable } from "./components/StatsTable";
import { SummaryStrip } from "./components/SummaryStrip";
import { TierBoard } from "./components/TierBoard";
import {
  DraftSide,
  HeroStats,
  ScoredHeroEntry,
  ScoringWeights,
  StageInfo,
  StatsResponse,
  TIER_ORDER,
  TierKey,
} from "./types";
import { exportCsv, exportJson, exportTierListPng } from "./utils/exportPng";
import { assignTiers } from "./utils/tierScoring";

const FALLBACK_STAGES: StageInfo[] = [
  {
    key: "main_event",
    label: "Main Event",
    page: "Arena_of_Valor_International_Championship/2026/Statistics",
  },
  {
    key: "swiss_stage",
    label: "Swiss Stage",
    page: "Arena_of_Valor_International_Championship/2026/Swiss_Stage/Statistics",
  },
  {
    key: "playoffs",
    label: "Playoffs",
    page: "Arena_of_Valor_International_Championship/2026/Playoffs/Statistics",
  },
  {
    key: "wildcard",
    label: "Wildcard",
    page: "Arena_of_Valor_International_Championship/2026/Wildcard/Statistics",
  },
];

const DEFAULT_WEIGHTS: ScoringWeights = {
  presence_weight: 0.45,
  winrate_weight: 0.35,
  ban_weight: 0.2,
  bayesian_prior_m: 6,
  min_presence: 0,
  low_sample_threshold: 3,
  down_tier_steps: 1,
  side: "all",
  mode: "adaptive",
};

function overridesKey(page: string, side: DraftSide): string {
  return `aic_tierlist_overrides_v2:${page}:${side}`;
}

function loadOverridesForPage(page: string, side: DraftSide): Record<string, TierKey> {
  try {
    const raw = localStorage.getItem(overridesKey(page, side));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, TierKey>;
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
  return {};
}

export function App() {
  const [stages, setStages] = useState<StageInfo[]>(FALLBACK_STAGES);
  const [activeStage, setActiveStage] = useState<string | null>("main_event");
  const [customUrl, setCustomUrl] = useState<string>("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorInfo, setErrorInfo] = useState<{ code: string; message: string } | null>(null);
  const [statsData, setStatsData] = useState<StatsResponse | null>(null);
  const [weights, setWeights] = useState<ScoringWeights>(DEFAULT_WEIGHTS);
  const [compareSides, setCompareSides] = useState<boolean>(false);
  const [overrides, setOverrides] = useState<Record<string, TierKey>>({});
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedHero, setSelectedHero] = useState<HeroStats | null>(null);
  const [exportingPng, setExportingPng] = useState<boolean>(false);

  const loadData = useCallback(
    async (opts: { stage?: string; url?: string; refresh?: boolean }) => {
      setStatus("loading");
      setErrorInfo(null);
      try {
        const res = await fetchStats(opts);
        setStatsData(res);
        setStatus("success");
      } catch (err) {
        if (err instanceof ApiRequestError) {
          setErrorInfo({ code: err.code, message: err.message });
        } else {
          setErrorInfo({
            code: "NETWORK_ERROR",
            message: err instanceof Error ? err.message : "Unexpected error loading statistics",
          });
        }
        setStatus("error");
      }
    },
    []
  );

  useEffect(() => {
    fetchStages()
      .then((res) => {
        if (res.stages?.length) setStages(res.stages);
      })
      .catch(() => {
        // Fallback stages already loaded
      });
    loadData({ stage: "main_event" });
  }, [loadData]);

  useEffect(() => {
    if (statsData) {
      setOverrides(loadOverridesForPage(statsData.meta.page, weights.side));
    }
  }, [statsData, weights.side]);

  const handleSelectStage = (stageKey: string) => {
    setActiveStage(stageKey);
    setCustomUrl("");
    loadData({ stage: stageKey });
  };

  const handleLoadCustomUrl = (url: string) => {
    setActiveStage(null);
    setCustomUrl(url);
    loadData({ url });
  };

  const handleRefresh = () => {
    if (customUrl) {
      loadData({ url: customUrl, refresh: true });
    } else {
      loadData({ stage: activeStage || "main_event", refresh: true });
    }
  };

  const computedTierList = useMemo(() => {
    if (!statsData) return null;
    return assignTiers(statsData.heroes, statsData.meta.total_games, weights);
  }, [statsData, weights]);

  const blueTierList = useMemo(() => {
    if (!statsData) return null;
    return assignTiers(statsData.heroes, statsData.meta.total_games, {
      ...weights,
      side: "blue",
    });
  }, [statsData, weights]);

  const redTierList = useMemo(() => {
    if (!statsData) return null;
    return assignTiers(statsData.heroes, statsData.meta.total_games, {
      ...weights,
      side: "red",
    });
  }, [statsData, weights]);

  const heroBySlug = useMemo(() => {
    const map = new Map<string, HeroStats>();
    if (statsData) {
      for (const h of statsData.heroes) {
        map.set(h.slug, h);
      }
    }
    return map;
  }, [statsData]);

  const scoreBySlug = useMemo(() => {
    const map = new Map<string, ScoredHeroEntry>();
    if (computedTierList) {
      for (const entry of computedTierList.scored_heroes) {
        map.set(entry.slug, entry);
      }
    }
    return map;
  }, [computedTierList]);

  const blueScoreBySlug = useMemo(() => {
    const map = new Map<string, ScoredHeroEntry>();
    if (blueTierList) {
      for (const entry of blueTierList.scored_heroes) {
        map.set(entry.slug, entry);
      }
    }
    return map;
  }, [blueTierList]);

  const redScoreBySlug = useMemo(() => {
    const map = new Map<string, ScoredHeroEntry>();
    if (redTierList) {
      for (const entry of redTierList.scored_heroes) {
        map.set(entry.slug, entry);
      }
    }
    return map;
  }, [redTierList]);

  const { effectiveTiers, effectiveTierBySlug } = useMemo(() => {
    const buckets: Record<TierKey, string[]> = {
      "S+": [],
      S: [],
      A: [],
      B: [],
      C: [],
      D: [],
      Unranked: [],
    };
    const tierMap = new Map<string, TierKey>();

    if (computedTierList) {
      for (const entry of computedTierList.scored_heroes) {
        const overridden = overrides[entry.slug];
        const finalTier =
          overridden && TIER_ORDER.includes(overridden)
            ? overridden
            : entry.tier;
        buckets[finalTier].push(entry.slug);
        tierMap.set(entry.slug, finalTier);
      }
    }
    return { effectiveTiers: buckets, effectiveTierBySlug: tierMap };
  }, [computedTierList, overrides]);

  const handleMoveHero = (slug: string, targetTier: TierKey) => {
    if (!statsData) return;
    const baseTier = scoreBySlug.get(slug)?.tier;
    const next = { ...overrides };
    if (baseTier === targetTier) {
      delete next[slug];
    } else {
      next[slug] = targetTier;
    }
    setOverrides(next);
    try {
      localStorage.setItem(
        overridesKey(statsData.meta.page, weights.side),
        JSON.stringify(next)
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleResetOverrides = () => {
    setOverrides({});
    if (statsData) {
      try {
        localStorage.removeItem(overridesKey(statsData.meta.page, weights.side));
      } catch {
        // Ignore
      }
    }
  };

  const handleExportPng = async () => {
    if (!statsData) return;
    setExportingPng(true);
    try {
      await exportTierListPng({
        meta: statsData.meta,
        tiers: effectiveTiers,
        heroBySlug,
        scoreBySlug,
        weights,
      });
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportCsv = () => {
    if (!statsData) return;
    exportCsv({
      meta: statsData.meta,
      heroes: statsData.heroes,
      scoreBySlug,
      effectiveTierBySlug,
      blueScoreBySlug,
      redScoreBySlug,
      side: weights.side,
    });
  };

  const handleExportJson = () => {
    if (!statsData || !computedTierList) return;
    exportJson(
      {
        meta: statsData.meta,
        weights,
        tiers: effectiveTiers,
        scored_heroes: computedTierList.scored_heroes,
        side_tierlists: {
          blue: blueTierList,
          red: redTierList,
        },
        heroes: statsData.heroes,
      },
      statsData.meta.stage_key,
      weights.side
    );
  };

  const boardTitle =
    weights.side === "blue"
      ? "🔵 Blue Side Meta Tier List (First Pick)"
      : weights.side === "red"
      ? "🔴 Red Side Meta Tier List (Counter Pick)"
      : "⚔️ Overall Meta Tier List (All Sides)";

  return (
    <div className="app-shell">
      <HeaderBar
        stages={stages}
        activeStage={activeStage}
        customUrl={customUrl}
        meta={statsData?.meta ?? null}
        loading={status === "loading"}
        exportingPng={exportingPng}
        onSelectStage={handleSelectStage}
        onLoadCustomUrl={handleLoadCustomUrl}
        onRefresh={handleRefresh}
        onExportPng={handleExportPng}
        onExportCsv={handleExportCsv}
        onExportJson={handleExportJson}
      />

      {statsData?.meta.stale_warning && (
        <div className="banner banner-warning" role="status">
          ⚠ {statsData.meta.stale_warning}
        </div>
      )}

      {status === "error" && errorInfo && (
        <div className="banner banner-error" role="alert">
          <div>
            <strong>[{errorInfo.code}]</strong> {errorInfo.message}
          </div>
          <div className="banner-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                loadData(
                  customUrl
                    ? { url: customUrl }
                    : { stage: activeStage || "main_event" }
                )
              }
            >
              Retry
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleSelectStage("main_event")}
            >
              Back to AIC 2026 Main Event
            </button>
          </div>
        </div>
      )}

      {status === "loading" && !statsData && (
        <div className="skeleton-container" aria-busy="true">
          <div className="skeleton-strip">
            <div className="skeleton-box" />
            <div className="skeleton-box" />
            <div className="skeleton-box" />
            <div className="skeleton-box" />
          </div>
          <div className="skeleton-board">
            <div className="skeleton-row" />
            <div className="skeleton-row" />
            <div className="skeleton-row" />
          </div>
        </div>
      )}

      {statsData && statsData.heroes.length === 0 && status !== "loading" && (
        <div className="empty-state">
          <h3>No hero Ban/Pick data yet for this stage</h3>
          <p>
            Liquipedia currently reports <strong>0 games played</strong> for{" "}
            <code>{statsData.meta.page}</code>. This stage may not have started
            yet.
          </p>
          <div className="banner-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleSelectStage("main_event")}
            >
              View Main Event Statistics
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleRefresh}
            >
              Check Again
            </button>
          </div>
        </div>
      )}

      {statsData &&
        statsData.heroes.length > 0 &&
        computedTierList &&
        blueTierList &&
        redTierList && (
          <main className="main-content">
            <SummaryStrip meta={statsData.meta} heroes={statsData.heroes} />

            <ScoringControls
              weights={weights}
              compareSides={compareSides}
              searchQuery={searchQuery}
              overrideCount={Object.keys(overrides).length}
              onChangeWeights={setWeights}
              onToggleCompare={() => setCompareSides((prev) => !prev)}
              onSearchChange={setSearchQuery}
              onResetOverrides={handleResetOverrides}
            />

            {compareSides ? (
              <SideCompareBoard
                blueResult={blueTierList}
                redResult={redTierList}
                heroBySlug={heroBySlug}
                lowSampleThreshold={weights.low_sample_threshold}
                searchQuery={searchQuery}
                onSelectHero={setSelectedHero}
              />
            ) : (
              <TierBoard
                title={boardTitle}
                side={weights.side}
                lowSampleThreshold={weights.low_sample_threshold}
                tiers={effectiveTiers}
                heroBySlug={heroBySlug}
                scoreBySlug={scoreBySlug}
                overrides={overrides}
                searchQuery={searchQuery}
                onMoveHero={handleMoveHero}
                onSelectHero={setSelectedHero}
              />
            )}

            <StatsTable
              heroes={statsData.heroes}
              scoreBySlug={scoreBySlug}
              blueScoreBySlug={blueScoreBySlug}
              redScoreBySlug={redScoreBySlug}
              effectiveTierBySlug={effectiveTierBySlug}
              searchQuery={searchQuery}
              onSelectHero={setSelectedHero}
            />
          </main>
        )}

      <HeroDetailModal
        hero={selectedHero}
        scored={selectedHero ? scoreBySlug.get(selectedHero.slug) ?? null : null}
        effectiveTier={
          selectedHero ? effectiveTierBySlug.get(selectedHero.slug) ?? null : null
        }
        onClose={() => setSelectedHero(null)}
      />

      <footer className="app-footer">
        Data sourced via Liquipedia MediaWiki API (CC BY-SA 3.0) · Bayesian Prior
        smooths small-sample Win Rates toward 50%
      </footer>
    </div>
  );
}

export default App;
