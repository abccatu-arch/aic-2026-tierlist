import React from "react";
import { DraftSide, ScoringWeights } from "../types";
import { SCORING_PRESETS } from "../utils/tierScoring";

interface ScoringControlsProps {
  weights: ScoringWeights;
  compareSides: boolean;
  searchQuery: string;
  overrideCount: number;
  onChangeWeights: (next: ScoringWeights) => void;
  onToggleCompare: () => void;
  onSearchChange: (q: string) => void;
  onResetOverrides: () => void;
}

export const ScoringControls: React.FC<ScoringControlsProps> = ({
  weights,
  compareSides,
  searchQuery,
  overrideCount,
  onChangeWeights,
  onToggleCompare,
  onSearchChange,
  onResetOverrides,
}) => {
  const applyPreset = (presetKey: string) => {
    const preset = SCORING_PRESETS[presetKey];
    if (!preset) return;
    onChangeWeights({
      ...weights,
      ...preset.weights,
    });
  };

  const setSide = (side: DraftSide) => {
    if (compareSides) {
      onToggleCompare();
    }
    onChangeWeights({ ...weights, side });
  };

  const wSum = Math.max(
    1e-9,
    weights.presence_weight + weights.winrate_weight + weights.ban_weight
  );
  const prPct = Math.round((weights.presence_weight / wSum) * 100);
  const wrPct = Math.round((weights.winrate_weight / wSum) * 100);
  const brPct = Math.max(0, 100 - prPct - wrPct);

  const updateSliderWeight = (
    field: "presence_weight" | "winrate_weight" | "ban_weight",
    value: number
  ) => {
    const next = { ...weights, [field]: value };
    if (next.presence_weight + next.winrate_weight + next.ban_weight <= 0) {
      next[field] = 0.05;
    }
    onChangeWeights(next);
  };

  return (
    <section className="controls-panel" aria-label="Tier Formula Controls">
      <div className="side-bar-row">
        <div className="side-selector" role="group" aria-label="Draft Side Mode">
          <button
            type="button"
            className={`side-btn ${!compareSides && weights.side === "all" ? "active-all" : ""}`}
            onClick={() => setSide("all")}
          >
            ⚔️ All Sides (Tổng thể)
          </button>
          <button
            type="button"
            className={`side-btn ${!compareSides && weights.side === "blue" ? "active-blue" : ""}`}
            onClick={() => setSide("blue")}
          >
            🔵 Blue Side (First Pick)
          </button>
          <button
            type="button"
            className={`side-btn ${!compareSides && weights.side === "red" ? "active-red" : ""}`}
            onClick={() => setSide("red")}
          >
            🔴 Red Side (Counter Pick)
          </button>
        </div>

        <button
          type="button"
          className={`btn ${compareSides ? "btn-primary" : "btn-secondary"}`}
          onClick={onToggleCompare}
        >
          ⚖️ {compareSides ? "Viewing Blue vs Red Comparison" : "Compare Blue vs Red"}
        </button>
      </div>

      {(weights.side !== "all" || compareSides) && (
        <div className="side-methodology-note">
          Lưu ý: Liquipedia tách số liệu <strong>Pick / W / L</strong> riêng cho Blue
          Side (First Pick) và Red Side (Counter Pick), không tách Ban theo bên; điểm mỗi
          bên được tính từ Side Picks, Side Bayesian WR và áp lực Ban tổng.
        </div>
      )}

      <div className="controls-row">
        <div className="preset-group">
          <span className="control-heading">Formula Preset:</span>
          {Object.entries(SCORING_PRESETS).map(([key, preset]) => (
            <button
              key={key}
              type="button"
              className="btn btn-chip"
              title={preset.description}
              onClick={() => applyPreset(key)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mode-and-search">
          <div className="mode-toggle" role="group" aria-label="Tiering Mode">
            <button
              type="button"
              className={`mode-btn ${weights.mode === "adaptive" ? "active" : ""}`}
              onClick={() => onChangeWeights({ ...weights, mode: "adaptive" })}
            >
              Adaptive Z-Score
            </button>
            <button
              type="button"
              className={`mode-btn ${weights.mode === "fixed" ? "active" : ""}`}
              onClick={() => onChangeWeights({ ...weights, mode: "fixed" })}
            >
              Fixed Cutoffs
            </button>
          </div>

          <input
            type="search"
            className="search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter hero name..."
            aria-label="Filter hero name"
          />

          {overrideCount > 0 && (
            <button
              type="button"
              className="btn btn-warn"
              onClick={onResetOverrides}
            >
              Reset {overrideCount} Manual Move{overrideCount > 1 ? "s" : ""}
            </button>
          )}
        </div>
      </div>

      <div className="sliders-grid sliders-grid-6">
        <label className="slider-item">
          <span>
            Presence Weight: <strong>{prPct}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(weights.presence_weight * 100)}
            onChange={(e) =>
              updateSliderWeight("presence_weight", Number(e.target.value) / 100)
            }
          />
        </label>

        <label className="slider-item">
          <span>
            Bayesian WR Weight: <strong>{wrPct}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(weights.winrate_weight * 100)}
            onChange={(e) =>
              updateSliderWeight("winrate_weight", Number(e.target.value) / 100)
            }
          />
        </label>

        <label className="slider-item">
          <span>
            Ban Pressure Weight: <strong>{brPct}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(weights.ban_weight * 100)}
            onChange={(e) =>
              updateSliderWeight("ban_weight", Number(e.target.value) / 100)
            }
          />
        </label>

        <label className="slider-item">
          <span>
            Prior Strength (m): <strong>{weights.bayesian_prior_m}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={weights.bayesian_prior_m}
            onChange={(e) =>
              onChangeWeights({
                ...weights,
                bayesian_prior_m: Number(e.target.value),
              })
            }
          />
        </label>

        <label className="slider-item" title="Heroes below this sample stay ranked but get down-tiered">
          <span>
            Low-Sample (&lt;): <strong>{weights.low_sample_threshold}</strong>
          </span>
          <input
            type="range"
            min={1}
            max={12}
            step={1}
            value={weights.low_sample_threshold}
            onChange={(e) =>
              onChangeWeights({
                ...weights,
                low_sample_threshold: Number(e.target.value),
              })
            }
          />
        </label>

        <label className="slider-item" title="How many tiers to drop low-sample heroes">
          <span>
            Down-Tier Penalty: <strong>-{weights.down_tier_steps}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={3}
            step={1}
            value={weights.down_tier_steps}
            onChange={(e) =>
              onChangeWeights({
                ...weights,
                down_tier_steps: Number(e.target.value),
              })
            }
          />
        </label>
      </div>
    </section>
  );
};
