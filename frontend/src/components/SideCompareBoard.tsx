import React, { useMemo } from "react";
import {
  HeroStats,
  ScoredHeroEntry,
  TierListResult,
} from "../types";
import { TierBoard } from "./TierBoard";

interface SideCompareBoardProps {
  blueResult: TierListResult;
  redResult: TierListResult;
  heroBySlug: Map<string, HeroStats>;
  lowSampleThreshold: number;
  searchQuery: string;
  onSelectHero: (hero: HeroStats) => void;
}

export const SideCompareBoard: React.FC<SideCompareBoardProps> = ({
  blueResult,
  redResult,
  heroBySlug,
  lowSampleThreshold,
  searchQuery,
  onSelectHero,
}) => {
  const blueMap = useMemo(() => {
    const m = new Map<string, ScoredHeroEntry>();
    for (const s of blueResult.scored_heroes) m.set(s.slug, s);
    return m;
  }, [blueResult]);

  const redMap = useMemo(() => {
    const m = new Map<string, ScoredHeroEntry>();
    for (const s of redResult.scored_heroes) m.set(s.slug, s);
    return m;
  }, [redResult]);

  const { blueFavs, redFavs } = useMemo(() => {
    const diffs: {
      hero: HeroStats;
      blue: ScoredHeroEntry;
      red: ScoredHeroEntry;
      delta: number;
    }[] = [];

    for (const [slug, hero] of heroBySlug.entries()) {
      if (hero.picks < 3) continue;
      const b = blueMap.get(slug);
      const r = redMap.get(slug);
      if (!b || !r) continue;
      diffs.push({
        hero,
        blue: b,
        red: r,
        delta: b.score - r.score,
      });
    }

    const blueTop = [...diffs]
      .filter((d) => d.delta > 1)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 6);

    const redTop = [...diffs]
      .filter((d) => d.delta < -1)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 6);

    return { blueFavs: blueTop, redFavs: redTop };
  }, [heroBySlug, blueMap, redMap]);

  return (
    <section className="side-compare-section" aria-label="Blue vs Red Side Comparison">
      <div className="compare-specialists-grid">
        <div className="specialist-card specialist-blue">
          <h3>🔵 Blue Side Specialists (First Pick Priority)</h3>
          {blueFavs.length === 0 ? (
            <div className="hint-text">Not enough multi-pick data yet</div>
          ) : (
            <div className="specialist-list">
              {blueFavs.map(({ hero, blue, red, delta }) => (
                <button
                  key={hero.slug}
                  type="button"
                  className="specialist-item"
                  onClick={() => onSelectHero(hero)}
                >
                  <span className="specialist-name">{hero.name}</span>
                  <span className="specialist-meta">
                    Blue {blue.tier} ({hero.blue_picks}P) vs Red {red.tier} ({hero.red_picks}P)
                  </span>
                  <span className="delta-pill delta-blue">+{delta.toFixed(1)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="specialist-card specialist-red">
          <h3>🔴 Red Side Specialists (Counter / Last Pick)</h3>
          {redFavs.length === 0 ? (
            <div className="hint-text">Not enough multi-pick data yet</div>
          ) : (
            <div className="specialist-list">
              {redFavs.map(({ hero, blue, red, delta }) => (
                <button
                  key={hero.slug}
                  type="button"
                  className="specialist-item"
                  onClick={() => onSelectHero(hero)}
                >
                  <span className="specialist-name">{hero.name}</span>
                  <span className="specialist-meta">
                    Red {red.tier} ({hero.red_picks}P) vs Blue {blue.tier} ({hero.blue_picks}P)
                  </span>
                  <span className="delta-pill delta-red">
                    +{Math.abs(delta).toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="compare-boards-grid">
        <div className="compare-col">
          <TierBoard
            title="🔵 Blue Side Tier List"
            side="blue"
            lowSampleThreshold={lowSampleThreshold}
            tiers={blueResult.tiers}
            heroBySlug={heroBySlug}
            scoreBySlug={blueMap}
            overrides={{}}
            searchQuery={searchQuery}
            compact
            onSelectHero={onSelectHero}
          />
        </div>
        <div className="compare-col">
          <TierBoard
            title="🔴 Red Side Tier List"
            side="red"
            lowSampleThreshold={lowSampleThreshold}
            tiers={redResult.tiers}
            heroBySlug={heroBySlug}
            scoreBySlug={redMap}
            overrides={{}}
            searchQuery={searchQuery}
            compact
            onSelectHero={onSelectHero}
          />
        </div>
      </div>
    </section>
  );
};
