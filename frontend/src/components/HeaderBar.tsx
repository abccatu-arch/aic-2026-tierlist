import React, { useState } from "react";
import { StageInfo, TournamentMeta } from "../types";

interface HeaderBarProps {
  stages: StageInfo[];
  activeStage: string | null;
  customUrl: string;
  meta: TournamentMeta | null;
  loading: boolean;
  exportingPng: boolean;
  onSelectStage: (stageKey: string) => void;
  onLoadCustomUrl: (url: string) => void;
  onRefresh: () => void;
  onExportPng: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  stages,
  activeStage,
  customUrl,
  meta,
  loading,
  exportingPng,
  onSelectStage,
  onLoadCustomUrl,
  onRefresh,
  onExportPng,
  onExportCsv,
  onExportJson,
}) => {
  const [urlInput, setUrlInput] = useState(customUrl);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (trimmed) {
      onLoadCustomUrl(trimmed);
    }
  };

  const sourceBadgeClass =
    meta?.source === "live"
      ? "badge badge-live"
      : meta?.source === "stale_cache"
      ? "badge badge-stale"
      : "badge badge-cache";

  return (
    <header className="header-bar">
      <div className="header-top">
        <div className="brand-block">
          <div className="brand-eyebrow">
            LIQUIPEDIA HONOR OF KINGS · BAN/PICK ANALYTICS
          </div>
          <h1 className="brand-title">
            AIC 2026 Meta Tier List
            {meta?.title && (
              <span className="brand-subtitle"> — {meta.title}</span>
            )}
          </h1>
        </div>

        <div className="header-actions">
          {meta && (
            <span
              className={sourceBadgeClass}
              title={`Fetched at ${meta.fetched_at}`}
            >
              {meta.source.toUpperCase()} ·{" "}
              {new Date(meta.fetched_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? "Syncing..." : "↻ Refresh"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onExportPng}
            disabled={loading || exportingPng || !meta || meta.hero_count === 0}
          >
            {exportingPng ? "Rendering..." : "⬇ Export PNG"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onExportCsv}
            disabled={loading || !meta || meta.hero_count === 0}
          >
            CSV
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onExportJson}
            disabled={loading || !meta || meta.hero_count === 0}
          >
            JSON
          </button>
        </div>
      </div>

      <div className="header-controls">
        <nav className="stage-tabs" aria-label="Tournament Stages">
          {stages.map((st) => {
            const isActive = activeStage === st.key;
            return (
              <button
                key={st.key}
                type="button"
                className={`stage-tab ${isActive ? "active" : ""}`}
                onClick={() => onSelectStage(st.key)}
                disabled={loading}
              >
                {st.label}
              </button>
            );
          })}
        </nav>

        <form className="custom-url-form" onSubmit={handleSubmit}>
          <input
            type="url"
            className="url-input"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://liquipedia.net/honorofkings/..."
            aria-label="Custom Liquipedia Statistics URL"
          />
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={loading || !urlInput.trim()}
          >
            Load URL
          </button>
        </form>
      </div>
    </header>
  );
};
