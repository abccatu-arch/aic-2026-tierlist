import React, { useMemo, useState } from "react";
import { buildIconUrl } from "../api";
import { HeroStats, ScoredHeroEntry, TierKey } from "../types";

interface StatsTableProps {
  heroes: HeroStats[];
  scoreBySlug: Map<string, ScoredHeroEntry>;
  blueScoreBySlug: Map<string, ScoredHeroEntry>;
  redScoreBySlug: Map<string, ScoredHeroEntry>;
  effectiveTierBySlug: Map<string, TierKey>;
  searchQuery: string;
  onSelectHero: (hero: HeroStats) => void;
}

type SortKey =
  | "name"
  | "tier"
  | "score"
  | "blue_score"
  | "red_score"
  | "picks"
  | "wins"
  | "win_rate"
  | "pick_rate"
  | "blue_win_rate"
  | "red_win_rate"
  | "bans"
  | "ban_rate"
  | "presence"
  | "presence_rate";

const TIER_RANK: Record<TierKey, number> = {
  "S+": 6,
  S: 5,
  A: 4,
  B: 3,
  C: 2,
  D: 1,
  Unranked: 0,
};

export const StatsTable: React.FC<StatsTableProps> = ({
  heroes,
  scoreBySlug,
  blueScoreBySlug,
  redScoreBySlug,
  effectiveTierBySlug,
  searchQuery,
  onSelectHero,
}) => {
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [sortAsc, setSortAsc] = useState(false);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === "name");
    }
  };

  const rows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = query
      ? heroes.filter((h) => h.name.toLowerCase().includes(query))
      : heroes;

    return [...filtered].sort((a, b) => {
      const sa = scoreBySlug.get(a.slug);
      const sb = scoreBySlug.get(b.slug);
      const ba = blueScoreBySlug.get(a.slug);
      const bb = blueScoreBySlug.get(b.slug);
      const ra = redScoreBySlug.get(a.slug);
      const rb = redScoreBySlug.get(b.slug);
      const ta = effectiveTierBySlug.get(a.slug) ?? sa?.tier ?? "D";
      const tb = effectiveTierBySlug.get(b.slug) ?? sb?.tier ?? "D";

      let cmp = 0;
      switch (sortKey) {
        case "name":
          cmp = a.name.localeCompare(b.name);
          break;
        case "tier":
          cmp = TIER_RANK[ta] - TIER_RANK[tb];
          break;
        case "score":
          cmp = (sa?.score ?? 0) - (sb?.score ?? 0);
          break;
        case "blue_score":
          cmp = (ba?.score ?? 0) - (bb?.score ?? 0);
          break;
        case "red_score":
          cmp = (ra?.score ?? 0) - (rb?.score ?? 0);
          break;
        case "win_rate":
          cmp = (a.win_rate ?? -1) - (b.win_rate ?? -1);
          break;
        case "blue_win_rate":
          cmp = (a.blue_win_rate ?? -1) - (b.blue_win_rate ?? -1);
          break;
        case "red_win_rate":
          cmp = (a.red_win_rate ?? -1) - (b.red_win_rate ?? -1);
          break;
        default:
          cmp = (a[sortKey] as number) - (b[sortKey] as number);
      }
      if (cmp === 0) {
        cmp = (sa?.score ?? 0) - (sb?.score ?? 0);
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [
    heroes,
    scoreBySlug,
    blueScoreBySlug,
    redScoreBySlug,
    effectiveTierBySlug,
    searchQuery,
    sortKey,
    sortAsc,
  ]);

  const renderTh = (key: SortKey, label: string) => (
    <th
      onClick={() => toggleSort(key)}
      className={`sortable-th ${sortKey === key ? "sorted" : ""}`}
    >
      {label} {sortKey === key ? (sortAsc ? "▲" : "▼") : ""}
    </th>
  );

  return (
    <section className="stats-table-section" aria-label="Detailed Statistics">
      <div className="section-header-row">
        <h2>Hero Ban/Pick Statistics ({rows.length})</h2>
        <span className="hint-text">
          Click column headers to sort · Click row for side & matchup details
        </span>
      </div>

      <div className="table-scroll">
        <table className="stats-table">
          <thead>
            <tr>
              <th>#</th>
              {renderTh("name", "Hero")}
              {renderTh("tier", "Tier")}
              {renderTh("score", "Score")}
              {renderTh("blue_score", "Blue Tier")}
              {renderTh("red_score", "Red Tier")}
              {renderTh("picks", "Picks")}
              {renderTh("wins", "W - L")}
              {renderTh("win_rate", "WR%")}
              {renderTh("blue_win_rate", "Blue WR")}
              {renderTh("red_win_rate", "Red WR")}
              {renderTh("bans", "Bans")}
              {renderTh("ban_rate", "Ban%")}
              {renderTh("presence", "P&B")}
              {renderTh("presence_rate", "P&B%")}
            </tr>
          </thead>
          <tbody>
            {rows.map((h, idx) => {
              const sc = scoreBySlug.get(h.slug);
              const bSc = blueScoreBySlug.get(h.slug);
              const rSc = redScoreBySlug.get(h.slug);
              const tier = effectiveTierBySlug.get(h.slug) ?? sc?.tier ?? "D";
              const iconUrl = buildIconUrl(h.icon_path);
              return (
                <tr
                  key={h.slug}
                  className="stats-row"
                  onClick={() => onSelectHero(h)}
                >
                  <td>{idx + 1}</td>
                  <td className="hero-cell">
                    {iconUrl ? (
                      <img
                        src={iconUrl}
                        alt={h.name}
                        className="table-icon"
                        loading="lazy"
                      />
                    ) : (
                      <span className="table-icon-placeholder">
                        {h.name.slice(0, 1)}
                      </span>
                    )}
                    <span>{h.name}</span>
                  </td>
                  <td>
                    <span
                      className={`tier-pill tier-pill-${tier
                        .replace("+", "plus")
                        .toLowerCase()}`}
                    >
                      {tier}
                    </span>
                    {sc?.down_tiered && (
                      <span
                        className="table-downtier-tag"
                        title={`Down-tiered from ${sc.base_tier} (sample ${sc.effective_sample})`}
                      >
                        ↓{sc.base_tier}
                      </span>
                    )}
                  </td>
                  <td className="num-strong">{sc ? sc.score.toFixed(1) : "-"}</td>
                  <td>
                    {bSc ? (
                      <span className="side-tier-cell">
                        <span
                          className={`tier-pill tier-pill-${bSc.tier
                            .replace("+", "plus")
                            .toLowerCase()}`}
                        >
                          {bSc.tier}
                        </span>
                        <span className="muted-score">{bSc.score.toFixed(0)}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    {rSc ? (
                      <span className="side-tier-cell">
                        <span
                          className={`tier-pill tier-pill-${rSc.tier
                            .replace("+", "plus")
                            .toLowerCase()}`}
                        >
                          {rSc.tier}
                        </span>
                        <span className="muted-score">{rSc.score.toFixed(0)}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>{h.picks}</td>
                  <td>
                    {h.wins}W - {h.losses}L
                  </td>
                  <td
                    className={
                      h.win_rate !== null && h.win_rate >= 55
                        ? "wr-good"
                        : h.win_rate !== null && h.win_rate < 45
                        ? "wr-low"
                        : ""
                    }
                  >
                    {h.win_rate === null ? "—" : `${h.win_rate.toFixed(1)}%`}
                  </td>
                  <td>
                    {h.blue_win_rate === null
                      ? "—"
                      : `${h.blue_win_rate.toFixed(1)}% (${h.blue_picks})`}
                  </td>
                  <td>
                    {h.red_win_rate === null
                      ? "—"
                      : `${h.red_win_rate.toFixed(1)}% (${h.red_picks})`}
                  </td>
                  <td>{h.bans}</td>
                  <td>{h.ban_rate.toFixed(1)}%</td>
                  <td>{h.presence}</td>
                  <td className="num-strong">{h.presence_rate.toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
