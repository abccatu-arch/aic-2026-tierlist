export type TierKey = "S+" | "S" | "A" | "B" | "C" | "D" | "Unranked";
export type DraftSide = "all" | "blue" | "red";

export const RANKED_TIERS: TierKey[] = ["S+", "S", "A", "B", "C", "D"];
export const TIER_ORDER: TierKey[] = ["S+", "S", "A", "B", "C", "D", "Unranked"];
export const DISPLAY_TIERS: TierKey[] = ["S+", "S", "A", "B", "C", "D"];

export interface RelatedStat {
  name: string;
  games: number;
  wins: number;
  losses: number;
  win_rate: number;
}

export interface HeroStats {
  rank: number;
  name: string;
  slug: string;
  wiki_url: string;
  icon_path: string | null;
  picks: number;
  wins: number;
  losses: number;
  win_rate: number | null;
  pick_rate: number;
  blue_picks: number;
  blue_wins: number;
  blue_losses: number;
  blue_win_rate: number | null;
  red_picks: number;
  red_wins: number;
  red_losses: number;
  red_win_rate: number | null;
  bans: number;
  ban_rate: number;
  presence: number;
  presence_rate: number;
  played_by_teams: RelatedStat[];
  played_with: RelatedStat[];
  played_against: RelatedStat[];
}

export interface ScoringWeights {
  presence_weight: number;
  winrate_weight: number;
  ban_weight: number;
  bayesian_prior_m: number;
  min_presence: number;
  low_sample_threshold: number;
  down_tier_steps: number;
  side: DraftSide;
  mode: "adaptive" | "fixed";
  cutoffs?: Record<string, number>;
}

export interface ScoredHeroEntry {
  slug: string;
  bayesian_win_rate: number;
  score: number;
  tier: TierKey;
  base_tier: TierKey;
  down_tiered: boolean;
  effective_sample: number;
  side_pick_share: number | null;
}

export interface TierListResult {
  weights: ScoringWeights;
  scored_heroes: ScoredHeroEntry[];
  tiers: Record<TierKey, string[]>;
}

export interface StageInfo {
  key: string;
  label: string;
  page: string;
}

export interface StagesResponse {
  tournament: string;
  source_url: string;
  stages: StageInfo[];
}

export interface TournamentMeta {
  page: string;
  title: string;
  stage_key: string | null;
  revid: number | null;
  total_games: number;
  blue_wins: number;
  blue_losses: number;
  red_wins: number;
  red_losses: number;
  fetched_at: string;
  source: "live" | "cache" | "stale_cache" | string;
  stale_warning: string | null;
  hero_count: number;
}

export interface StatsResponse {
  meta: TournamentMeta;
  heroes: HeroStats[];
  default_tierlist: TierListResult;
  side_tierlists?: {
    blue: TierListResult;
    red: TierListResult;
  };
}

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}
