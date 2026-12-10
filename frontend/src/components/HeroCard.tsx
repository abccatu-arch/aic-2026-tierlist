import React from "react";
import { buildIconUrl } from "../api";
import { DraftSide, HeroStats, ScoredHeroEntry } from "../types";

interface HeroCardProps {
  hero: HeroStats;
  scored: ScoredHeroEntry;
  side: DraftSide;
  lowSampleThreshold: number;
  isManual: boolean;
  compact?: boolean;
  onSelect: (hero: HeroStats) => void;
  onDragStart?: (e: React.DragEvent, slug: string) => void;
}

export const HeroCard: React.FC<HeroCardProps> = ({
  hero,
  scored,
  side,
  lowSampleThreshold,
  isManual,
  compact = false,
  onSelect,
  onDragStart,
}) => {
  const iconUrl = buildIconUrl(hero.icon_path);
  const isHotBan = hero.ban_rate >= 50;
  const isSideFav =
    side !== "all" &&
    scored.side_pick_share !== null &&
    scored.side_pick_share >= 65;

  const sideWr =
    side === "blue"
      ? hero.blue_win_rate
      : side === "red"
      ? hero.red_win_rate
      : hero.win_rate;

  const metaLeft =
    side === "blue"
      ? sideWr !== null
        ? `${sideWr.toFixed(0)}% B`
        : "0B"
      : side === "red"
      ? sideWr !== null
        ? `${sideWr.toFixed(0)}% R`
        : "0R"
      : sideWr !== null
      ? `${sideWr.toFixed(0)}% WR`
      : "Banned";

  const metaRight =
    side === "blue"
      ? `${hero.blue_picks}P`
      : side === "red"
      ? `${hero.red_picks}P`
      : `${hero.presence_rate.toFixed(0)}%`;

  const downTierTooltip = scored.down_tiered
    ? ` | Down-tiered: ${scored.base_tier} → ${scored.tier} (sample ${scored.effective_sample} < ${lowSampleThreshold})`
    : "";

  return (
    <button
      type="button"
      className={`hero-card ${compact ? "hero-card-compact" : ""} ${
        isManual ? "manual-override" : ""
      } ${scored.down_tiered ? "down-tiered-card" : ""}`}
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart ? (e) => onDragStart(e, hero.slug) : undefined}
      onClick={() => onSelect(hero)}
      title={`${hero.name} — Score ${scored.score.toFixed(1)} | Pick ${hero.picks} (${hero.wins}W-${hero.losses}L) | Blue ${hero.blue_picks}P / Red ${hero.red_picks}P | Ban ${hero.bans}${downTierTooltip}`}
    >
      <div className="hero-avatar-wrap">
        {iconUrl ? (
          <img
            src={iconUrl}
            alt={hero.name}
            className="hero-avatar"
            loading="lazy"
          />
        ) : (
          <div className="hero-avatar hero-avatar-fallback">
            {hero.name.slice(0, 2).toUpperCase()}
          </div>
        )}
        <span className="hero-score-pill">{scored.score.toFixed(0)}</span>
        {isHotBan && (
          <span className="hero-hot-badge" title="Ban rate >= 50%">
            🔥
          </span>
        )}
        {scored.down_tiered && (
          <span
            className="hero-downtier-badge"
            title={`Down-tiered from ${scored.base_tier} → ${scored.tier} (low sample: ${scored.effective_sample} < ${lowSampleThreshold})`}
          >
            ↓
          </span>
        )}
        {isSideFav && (
          <span
            className={`hero-sidefav-badge ${
              side === "blue" ? "fav-blue" : "fav-red"
            }`}
            title={`${scored.side_pick_share?.toFixed(0)}% of picks are on ${side.toUpperCase()} side`}
          >
            {side === "blue" ? "B" : "R"}
          </span>
        )}
      </div>

      <div className="hero-card-name">{hero.name}</div>
      <div className="hero-card-meta">
        <span>{metaLeft}</span>
        <span>·</span>
        <span>{metaRight}</span>
      </div>
    </button>
  );
};
