import React, { useState } from "react";
import {
  DISPLAY_TIERS,
  DraftSide,
  HeroStats,
  ScoredHeroEntry,
  TierKey,
} from "../types";
import { HeroCard } from "./HeroCard";

interface TierBoardProps {
  title?: string;
  side: DraftSide;
  lowSampleThreshold: number;
  tiers: Record<TierKey, string[]>;
  heroBySlug: Map<string, HeroStats>;
  scoreBySlug: Map<string, ScoredHeroEntry>;
  overrides: Record<string, TierKey>;
  searchQuery: string;
  compact?: boolean;
  onMoveHero?: (slug: string, targetTier: TierKey) => void;
  onSelectHero: (hero: HeroStats) => void;
}

const TIER_META: Record<TierKey, { subtitle: string; className: string }> = {
  "S+": { subtitle: "Permaban / Must-Pick", className: "tier-s-plus" },
  S: { subtitle: "Top Priority Meta", className: "tier-s" },
  A: { subtitle: "Strong Contenders", className: "tier-a" },
  B: { subtitle: "Solid / Situational", className: "tier-b" },
  C: { subtitle: "Niche / Counter-Pick", className: "tier-c" },
  D: { subtitle: "Low Priority / Rare", className: "tier-d" },
  Unranked: { subtitle: "Hidden", className: "tier-unranked" },
};

export const TierBoard: React.FC<TierBoardProps> = ({
  title = "Meta Tier List",
  side,
  lowSampleThreshold,
  tiers,
  heroBySlug,
  scoreBySlug,
  overrides,
  searchQuery,
  compact = false,
  onMoveHero,
  onSelectHero,
}) => {
  const [dragOverTier, setDragOverTier] = useState<TierKey | null>(null);
  const query = searchQuery.trim().toLowerCase();

  const handleDragStart = (e: React.DragEvent, slug: string) => {
    e.dataTransfer.setData("text/plain", slug);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDrop = (e: React.DragEvent, targetTier: TierKey) => {
    e.preventDefault();
    setDragOverTier(null);
    if (!onMoveHero) return;
    const slug = e.dataTransfer.getData("text/plain");
    if (slug && heroBySlug.has(slug)) {
      onMoveHero(slug, targetTier);
    }
  };

  return (
    <section className="tier-board" aria-label={title}>
      <div className="section-header-row">
        <h2>{title}</h2>
        <span className="hint-text">
          All contested heroes ranked · Badge <code>↓</code> = down-tiered for
          low sample (&lt; {lowSampleThreshold})
          {onMoveHero ? " · Drag & drop to customize" : ""}
        </span>
      </div>

      <div className="tier-rows">
        {DISPLAY_TIERS.map((tierKey) => {
          const slugs = (tiers[tierKey] || []).filter((slug) => {
            if (!query) return true;
            const h = heroBySlug.get(slug);
            return h ? h.name.toLowerCase().includes(query) : false;
          });
          const meta = TIER_META[tierKey];
          const isOver = dragOverTier === tierKey;

          return (
            <div
              key={tierKey}
              className={`tier-row ${meta.className} ${isOver ? "drag-over" : ""}`}
              onDragOver={
                onMoveHero
                  ? (e) => {
                      e.preventDefault();
                      if (dragOverTier !== tierKey) setDragOverTier(tierKey);
                    }
                  : undefined
              }
              onDragLeave={
                onMoveHero
                  ? () => {
                      if (dragOverTier === tierKey) setDragOverTier(null);
                    }
                  : undefined
              }
              onDrop={onMoveHero ? (e) => handleDrop(e, tierKey) : undefined}
            >
              <div className="tier-label-box">
                <span className="tier-letter">{tierKey}</span>
                <span className="tier-desc">{meta.subtitle}</span>
                <span className="tier-count">{slugs.length}</span>
              </div>

              <div className="tier-cards-grid">
                {slugs.length === 0 ? (
                  <div className="tier-empty-slot">No heroes in {tierKey}</div>
                ) : (
                  slugs.map((slug) => {
                    const hero = heroBySlug.get(slug);
                    const scored = scoreBySlug.get(slug);
                    if (!hero || !scored) return null;
                    return (
                      <HeroCard
                        key={slug}
                        hero={hero}
                        scored={scored}
                        side={side}
                        lowSampleThreshold={lowSampleThreshold}
                        isManual={Boolean(overrides[slug])}
                        compact={compact}
                        onSelect={onSelectHero}
                        onDragStart={onMoveHero ? handleDragStart : undefined}
                      />
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
