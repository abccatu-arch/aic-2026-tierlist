import {
  DraftSide,
  HeroStats,
  RANKED_TIERS,
  ScoredHeroEntry,
  ScoringWeights,
  TIER_ORDER,
  TierKey,
  TierListResult,
} from "../types";

export const DEFAULT_FIXED_CUTOFFS: Record<string, number> = {
  "S+": 65,
  S: 52,
  A: 40,
  B: 30,
  C: 20,
};

export const SCORING_PRESETS: Record<
  string,
  { label: string; description: string; weights: Partial<ScoringWeights> }
> = {
  balanced: {
    label: "Balanced Pro Meta",
    description: "45% Presence · 35% Bayesian WR · 20% Ban Pressure",
    weights: {
      presence_weight: 0.45,
      winrate_weight: 0.35,
      ban_weight: 0.2,
    },
  },
  winrate: {
    label: "Win Rate Focused",
    description: "30% Presence · 55% Bayesian WR · 15% Ban Pressure",
    weights: {
      presence_weight: 0.3,
      winrate_weight: 0.55,
      ban_weight: 0.15,
    },
  },
  banpick: {
    label: "Ban/Pick Priority",
    description: "55% Presence · 15% Bayesian WR · 30% Ban Pressure",
    weights: {
      presence_weight: 0.55,
      winrate_weight: 0.15,
      ban_weight: 0.3,
    },
  },
};

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function roundHalfUp2(value: number): number {
  if (value <= 0) return 0;
  return Math.floor(value * 100 + 0.5 + 1e-12) / 100;
}

export function computeBayesianWinRate(
  wins: number,
  picks: number,
  priorM: number = 6
): number {
  const denom = picks + priorM;
  if (denom <= 0) return 0.5;
  return clamp((wins + 0.5 * priorM) / denom, 0, 1);
}

export function stepDownTier(baseTier: TierKey, steps: number): TierKey {
  const idx = RANKED_TIERS.indexOf(baseTier);
  if (idx === -1 || steps <= 0) return baseTier;
  return RANKED_TIERS[Math.min(RANKED_TIERS.length - 1, idx + steps)];
}

function sideMetrics(hero: HeroStats, side: DraftSide): { picks: number; wins: number } {
  if (side === "blue") return { picks: hero.blue_picks, wins: hero.blue_wins };
  if (side === "red") return { picks: hero.red_picks, wins: hero.red_wins };
  return { picks: hero.picks, wins: hero.wins };
}

export function computeHeroScore(
  hero: HeroStats,
  totalGames: number,
  weights: ScoringWeights
): {
  bayesianWinRate: number;
  score: number;
  effectiveSample: number;
  sidePickShare: number | null;
} {
  let picks: number;
  let wins: number;
  let effectiveSample: number;
  let sidePickShare: number | null;
  let pr: number;
  let br: number;

  if (weights.side === "all") {
    picks = hero.picks;
    wins = hero.wins;
    effectiveSample = hero.presence;
    sidePickShare = null;
    if (totalGames > 0) {
      pr = clamp(hero.presence / totalGames, 0, 1);
      br = clamp(hero.bans / totalGames, 0, 1);
    } else {
      pr = clamp(hero.presence_rate / 100, 0, 1);
      br = clamp(hero.ban_rate / 100, 0, 1);
    }
  } else {
    const m = sideMetrics(hero, weights.side);
    picks = m.picks;
    wins = m.wins;
    const halfBans = Math.floor(hero.bans * 0.5 + 0.5);
    effectiveSample = picks + halfBans;
    sidePickShare =
      hero.picks > 0 ? roundHalfUp2((picks * 100) / hero.picks) : null;
    if (totalGames > 0) {
      pr = clamp((picks + 0.5 * hero.bans) / totalGames, 0, 1);
      br = clamp(hero.bans / totalGames, 0, 1);
    } else {
      br = clamp(hero.ban_rate / 100, 0, 1);
      const share = hero.picks > 0 ? picks / hero.picks : 0;
      pr = clamp((hero.pick_rate / 100) * share + 0.5 * br, 0, 1);
    }
  }

  const wrBayes = computeBayesianWinRate(wins, picks, weights.bayesian_prior_m);
  const bayesianWinRate = roundHalfUp2(wrBayes * 100);
  const wrScore = clamp((wrBayes - 0.3) / 0.4, 0, 1);

  const wSum = Math.max(
    1e-9,
    weights.presence_weight + weights.winrate_weight + weights.ban_weight
  );

  const rawScore =
    100 *
    ((weights.presence_weight / wSum) * pr +
      (weights.winrate_weight / wSum) * wrScore +
      (weights.ban_weight / wSum) * br);

  return {
    bayesianWinRate,
    score: roundHalfUp2(rawScore),
    effectiveSample,
    sidePickShare,
  };
}

function tierFromFixed(score: number, cutoffs: Record<string, number>): TierKey {
  if (score >= (cutoffs["S+"] ?? 65)) return "S+";
  if (score >= (cutoffs.S ?? 52)) return "S";
  if (score >= (cutoffs.A ?? 40)) return "A";
  if (score >= (cutoffs.B ?? 30)) return "B";
  if (score >= (cutoffs.C ?? 20)) return "C";
  return "D";
}

function tierFromZScore(z: number): TierKey {
  if (z >= 1.3) return "S+";
  if (z >= 0.6) return "S";
  if (z >= 0.0) return "A";
  if (z >= -0.55) return "B";
  if (z >= -1.1) return "C";
  return "D";
}

export function assignTiers(
  heroes: HeroStats[],
  totalGames: number,
  weights: ScoringWeights
): TierListResult {
  const computed = heroes.map((hero) => {
    const res = computeHeroScore(hero, totalGames, weights);
    return { hero, ...res };
  });

  const eligibleScores = computed
    .filter((item) => item.hero.presence >= weights.min_presence)
    .map((item) => item.score);

  const anchorScores = computed
    .filter(
      (item) =>
        item.hero.presence >= weights.min_presence &&
        item.effectiveSample >= weights.low_sample_threshold
    )
    .map((item) => item.score);

  const statsPool = anchorScores.length >= 2 ? anchorScores : eligibleScores;

  let useAdaptive = false;
  let mean = 0;
  let std = 0;
  if (weights.mode === "adaptive" && statsPool.length >= 2) {
    mean = statsPool.reduce((acc, s) => acc + s, 0) / statsPool.length;
    const variance =
      statsPool.reduce((acc, s) => acc + (s - mean) ** 2, 0) / statsPool.length;
    std = Math.sqrt(variance);
    if (std >= 1e-6) {
      useAdaptive = true;
    }
  }

  const cutoffs = weights.cutoffs || DEFAULT_FIXED_CUTOFFS;

  const entriesWithHero = computed.map(
    ({ hero, bayesianWinRate, score, effectiveSample, sidePickShare }) => {
      let baseTier: TierKey;
      let tier: TierKey;

      if (hero.presence < weights.min_presence) {
        baseTier = "Unranked";
        tier = "Unranked";
      } else {
        if (useAdaptive) {
          const z = (score - mean) / std;
          baseTier = tierFromZScore(z);
        } else {
          baseTier = tierFromFixed(score, cutoffs);
        }

        if (
          weights.down_tier_steps > 0 &&
          effectiveSample < weights.low_sample_threshold
        ) {
          const { picks } = sideMetrics(hero, weights.side);
          const steps =
            weights.side !== "all" && picks === 0 && hero.bans === 0
              ? Math.max(weights.down_tier_steps, 2)
              : weights.down_tier_steps;
          tier = stepDownTier(baseTier, steps);
        } else {
          tier = baseTier;
        }
      }

      const entry: ScoredHeroEntry = {
        slug: hero.slug,
        bayesian_win_rate: bayesianWinRate,
        score,
        tier,
        base_tier: baseTier,
        down_tiered: tier !== baseTier,
        effective_sample: effectiveSample,
        side_pick_share: sidePickShare,
      };
      return { hero, entry };
    }
  );

  entriesWithHero.sort((a, b) => {
    if (b.entry.score !== a.entry.score) return b.entry.score - a.entry.score;
    if (b.entry.effective_sample !== a.entry.effective_sample)
      return b.entry.effective_sample - a.entry.effective_sample;
    const winsA = sideMetrics(a.hero, weights.side).wins;
    const winsB = sideMetrics(b.hero, weights.side).wins;
    if (winsB !== winsA) return winsB - winsA;
    if (b.hero.bans !== a.hero.bans) return b.hero.bans - a.hero.bans;
    const nameA = a.hero.name.toLowerCase();
    const nameB = b.hero.name.toLowerCase();
    if (nameA < nameB) return -1;
    if (nameA > nameB) return 1;
    return 0;
  });

  const tiers: Record<TierKey, string[]> = {
    "S+": [],
    S: [],
    A: [],
    B: [],
    C: [],
    D: [],
    Unranked: [],
  };

  const scored_heroes: ScoredHeroEntry[] = [];
  for (const item of entriesWithHero) {
    scored_heroes.push(item.entry);
    if (TIER_ORDER.includes(item.entry.tier)) {
      tiers[item.entry.tier].push(item.entry.slug);
    }
  }

  return {
    weights: {
      ...weights,
      cutoffs: { ...DEFAULT_FIXED_CUTOFFS, ...(weights.cutoffs || {}) },
    },
    scored_heroes,
    tiers,
  };
}
