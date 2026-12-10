import React, { useEffect } from "react";
import { buildIconUrl } from "../api";
import { HeroStats, RelatedStat, ScoredHeroEntry, TierKey } from "../types";

interface HeroDetailModalProps {
  hero: HeroStats | null;
  scored: ScoredHeroEntry | null;
  effectiveTier: TierKey | null;
  onClose: () => void;
}

const RelatedSubTable: React.FC<{ title: string; rows: RelatedStat[] }> = ({
  title,
  rows,
}) => (
  <div className="modal-subtable-card">
    <h4>{title}</h4>
    {rows.length === 0 ? (
      <div className="modal-empty">No records</div>
    ) : (
      <table className="modal-subtable">
        <thead>
          <tr>
            <th>Name</th>
            <th>Games</th>
            <th>W-L</th>
            <th>WR%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>{r.name}</td>
              <td>{r.games}</td>
              <td>
                {r.wins}-{r.losses}
              </td>
              <td>{r.win_rate.toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </div>
);

export const HeroDetailModal: React.FC<HeroDetailModalProps> = ({
  hero,
  scored,
  effectiveTier,
  onClose,
}) => {
  useEffect(() => {
    if (!hero) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hero, onClose]);

  if (!hero) return null;

  const iconUrl = buildIconUrl(hero.icon_path);
  const tier = effectiveTier ?? scored?.tier ?? "Unranked";

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${hero.name} details`}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-hero-id">
            {iconUrl ? (
              <img src={iconUrl} alt={hero.name} className="modal-avatar" />
            ) : (
              <div className="modal-avatar hero-avatar-fallback">
                {hero.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="modal-title-row">
                <h3>{hero.name}</h3>
                <span className={`tier-pill tier-pill-${tier.replace("+", "plus").toLowerCase()}`}>
                  Tier {tier}
                </span>
              </div>
              <a
                href={hero.wiki_url}
                target="_blank"
                rel="noreferrer"
                className="wiki-link"
              >
                View on Liquipedia ↗
              </a>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="modal-kpi-grid">
          <div className="modal-kpi">
            <span>Meta Score</span>
            <strong>{scored ? scored.score.toFixed(2) : "-"}</strong>
          </div>
          <div className="modal-kpi">
            <span>Bayesian WR</span>
            <strong>{scored ? `${scored.bayesian_win_rate.toFixed(1)}%` : "-"}</strong>
          </div>
          <div className="modal-kpi">
            <span>Picks (W-L)</span>
            <strong>
              {hero.picks} ({hero.wins}W-{hero.losses}L)
            </strong>
          </div>
          <div className="modal-kpi">
            <span>Bans</span>
            <strong>
              {hero.bans} ({hero.ban_rate.toFixed(1)}%)
            </strong>
          </div>
          <div className="modal-kpi">
            <span>Blue Side</span>
            <strong>
              {hero.blue_picks} picks ·{" "}
              {hero.blue_win_rate === null
                ? "—"
                : `${hero.blue_win_rate.toFixed(1)}%`}
            </strong>
          </div>
          <div className="modal-kpi">
            <span>Red Side</span>
            <strong>
              {hero.red_picks} picks ·{" "}
              {hero.red_win_rate === null
                ? "—"
                : `${hero.red_win_rate.toFixed(1)}%`}
            </strong>
          </div>
        </div>

        <div className="modal-subtables-grid">
          <RelatedSubTable title="Played By Teams" rows={hero.played_by_teams} />
          <RelatedSubTable title="Played With (Synergy)" rows={hero.played_with} />
          <RelatedSubTable title="Played Against (Matchups)" rows={hero.played_against} />
        </div>
      </div>
    </div>
  );
};
