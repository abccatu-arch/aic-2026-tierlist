import React from "react";
import { HeroStats, TournamentMeta } from "../types";

interface SummaryStripProps {
  meta: TournamentMeta;
  heroes: HeroStats[];
}

export const SummaryStrip: React.FC<SummaryStripProps> = ({ meta, heroes }) => {
  const totalSideGames = meta.blue_wins + meta.red_wins;
  const blueWr =
    totalSideGames > 0 ? ((meta.blue_wins / totalSideGames) * 100).toFixed(1) : "50.0";
  const redWr =
    totalSideGames > 0 ? ((meta.red_wins / totalSideGames) * 100).toFixed(1) : "50.0";

  const topPresence = [...heroes].sort(
    (a, b) => b.presence_rate - a.presence_rate || b.presence - a.presence
  )[0];
  const topBanned = [...heroes].sort(
    (a, b) => b.ban_rate - a.ban_rate || b.bans - a.bans
  )[0];

  return (
    <section className="summary-strip" aria-label="Tournament Summary">
      <div className="kpi-card">
        <div className="kpi-label">Total Games</div>
        <div className="kpi-value">{meta.total_games}</div>
        <div className="kpi-sub">
          {meta.revid ? `Liquipedia rev #${meta.revid}` : meta.page}
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Heroes Contested</div>
        <div className="kpi-value">{meta.hero_count}</div>
        <div className="kpi-sub">Picked or banned at least once</div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Blue vs Red Side WR</div>
        <div className="side-bar-labels">
          <span className="blue-text">
            Blue {meta.blue_wins}W ({blueWr}%)
          </span>
          <span className="red-text">
            Red {meta.red_wins}W ({redWr}%)
          </span>
        </div>
        <div className="side-bar-track">
          <div className="side-bar-blue" style={{ width: `${blueWr}%` }} />
          <div className="side-bar-red" style={{ width: `${redWr}%` }} />
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-label">Most Contested & Banned</div>
        <div className="kpi-highlight">
          {topPresence ? (
            <>
              <strong>{topPresence.name}</strong>{" "}
              <span className="gold-text">
                {topPresence.presence_rate.toFixed(1)}% P&B
              </span>
            </>
          ) : (
            "—"
          )}
        </div>
        <div className="kpi-sub">
          {topBanned
            ? `Most banned: ${topBanned.name} (${topBanned.bans} bans · ${topBanned.ban_rate.toFixed(1)}%)`
            : "No ban data"}
        </div>
      </div>
    </section>
  );
};
