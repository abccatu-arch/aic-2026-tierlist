"""Meta tier-list scoring engine with side-specific evaluation and low-sample down-tiering."""

from __future__ import annotations

import math
from typing import Any

from backend.models import (
    DEFAULT_FIXED_CUTOFFS,
    RANKED_TIERS,
    TIER_ORDER,
    HeroStats,
    ScoringWeights,
    TieredHero,
)


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def round_half_up_2(value: float) -> float:
    """Deterministic rounding for non-negative scores/rates matching TypeScript."""
    if value <= 0.0:
        return 0.0
    return math.floor(value * 100.0 + 0.5 + 1e-12) / 100.0


def compute_bayesian_win_rate(
    wins: int, picks: int, prior_m: float = 6.0
) -> float:
    """Return shrunk win rate in [0.0, 1.0]. Falls back to 0.50 when denominator is 0."""
    denom = picks + prior_m
    if denom <= 0.0:
        return 0.5
    return clamp((wins + 0.5 * prior_m) / denom, 0.0, 1.0)


def step_down_tier(base_tier: str, steps: int) -> str:
    """Shift a ranked tier downward by `steps`, clamped at 'D'."""
    if base_tier not in RANKED_TIERS or steps <= 0:
        return base_tier
    idx = RANKED_TIERS.index(base_tier)
    return RANKED_TIERS[min(len(RANKED_TIERS) - 1, idx + steps)]


def _side_metrics(hero: HeroStats, side: str) -> tuple[int, int]:
    if side == "blue":
        return hero.blue_picks, hero.blue_wins
    if side == "red":
        return hero.red_picks, hero.red_wins
    return hero.picks, hero.wins


def compute_hero_score(
    hero: HeroStats, total_games: int, weights: ScoringWeights
) -> tuple[float, float, int, float | None]:
    """Return (bayesian_wr_pct [0..100], score [0..100], effective_sample, side_pick_share)."""
    if weights.side == "all":
        picks, wins = hero.picks, hero.wins
        effective_sample = hero.presence
        side_pick_share: float | None = None
        if total_games > 0:
            pr = clamp(hero.presence / float(total_games), 0.0, 1.0)
            br = clamp(hero.bans / float(total_games), 0.0, 1.0)
        else:
            pr = clamp(hero.presence_rate / 100.0, 0.0, 1.0)
            br = clamp(hero.ban_rate / 100.0, 0.0, 1.0)
    else:
        picks, wins = _side_metrics(hero, weights.side)
        half_bans = math.floor(hero.bans * 0.5 + 0.5)
        effective_sample = picks + half_bans
        side_pick_share = (
            round_half_up_2((picks * 100.0) / hero.picks)
            if hero.picks > 0
            else None
        )
        if total_games > 0:
            pr = clamp((picks + 0.5 * hero.bans) / float(total_games), 0.0, 1.0)
            br = clamp(hero.bans / float(total_games), 0.0, 1.0)
        else:
            br = clamp(hero.ban_rate / 100.0, 0.0, 1.0)
            share = (picks / float(hero.picks)) if hero.picks > 0 else 0.0
            pr = clamp((hero.pick_rate / 100.0) * share + 0.5 * br, 0.0, 1.0)

    wr_bayes = compute_bayesian_win_rate(wins, picks, weights.bayesian_prior_m)
    bayesian_wr_pct = round_half_up_2(wr_bayes * 100.0)
    wr_score = clamp((wr_bayes - 0.30) / 0.40, 0.0, 1.0)

    w_sum = (
        weights.presence_weight
        + weights.winrate_weight
        + weights.ban_weight
    )
    raw_score = 100.0 * (
        (weights.presence_weight / w_sum) * pr
        + (weights.winrate_weight / w_sum) * wr_score
        + (weights.ban_weight / w_sum) * br
    )
    return bayesian_wr_pct, round_half_up_2(raw_score), effective_sample, side_pick_share


def _tier_from_fixed(score: float, cutoffs: dict[str, float]) -> str:
    if score >= cutoffs["S+"]:
        return "S+"
    if score >= cutoffs["S"]:
        return "S"
    if score >= cutoffs["A"]:
        return "A"
    if score >= cutoffs["B"]:
        return "B"
    if score >= cutoffs["C"]:
        return "C"
    return "D"


def _tier_from_zscore(z: float) -> str:
    if z >= 1.30:
        return "S+"
    if z >= 0.60:
        return "S"
    if z >= 0.0:
        return "A"
    if z >= -0.55:
        return "B"
    if z >= -1.10:
        return "C"
    return "D"


def assign_tiers(
    heroes: list[HeroStats], total_games: int, weights: ScoringWeights
) -> dict[str, Any]:
    """Score every hero, apply low-sample down-tiering, and group slugs into tiers."""
    computed: list[tuple[HeroStats, float, float, int, float | None]] = []
    for hero in heroes:
        b_wr, score, eff_sample, side_share = compute_hero_score(
            hero, total_games, weights
        )
        computed.append((hero, b_wr, score, eff_sample, side_share))

    eligible_scores = [
        score
        for hero, _, score, _, _ in computed
        if hero.presence >= weights.min_presence
    ]
    anchor_scores = [
        score
        for hero, _, score, eff_sample, _ in computed
        if hero.presence >= weights.min_presence
        and eff_sample >= weights.low_sample_threshold
    ]
    stats_pool = anchor_scores if len(anchor_scores) >= 2 else eligible_scores

    use_adaptive = False
    mean = 0.0
    std = 0.0
    if weights.mode == "adaptive" and len(stats_pool) >= 2:
        mean = sum(stats_pool) / len(stats_pool)
        variance = sum((s - mean) ** 2 for s in stats_pool) / len(stats_pool)
        std = math.sqrt(variance)
        if std >= 1e-6:
            use_adaptive = True

    cutoffs = weights.cutoffs or DEFAULT_FIXED_CUTOFFS

    sortable: list[tuple[tuple[Any, ...], TieredHero]] = []
    for hero, b_wr, score, eff_sample, side_share in computed:
        if hero.presence < weights.min_presence:
            base_tier = "Unranked"
            tier = "Unranked"
        else:
            if use_adaptive:
                z = (score - mean) / std
                base_tier = _tier_from_zscore(z)
            else:
                base_tier = _tier_from_fixed(score, cutoffs)

            if (
                weights.down_tier_steps > 0
                and eff_sample < weights.low_sample_threshold
            ):
                side_picks, _ = _side_metrics(hero, weights.side)
                steps = (
                    max(weights.down_tier_steps, 2)
                    if (
                        weights.side in ("blue", "red")
                        and side_picks == 0
                        and hero.bans == 0
                    )
                    else weights.down_tier_steps
                )
                tier = step_down_tier(base_tier, steps)
            else:
                tier = base_tier

        entry = TieredHero(
            slug=hero.slug,
            bayesian_win_rate=b_wr,
            score=score,
            tier=tier,
            base_tier=base_tier,
            down_tiered=(tier != base_tier),
            effective_sample=eff_sample,
            side_pick_share=side_share,
        )
        _, side_wins = _side_metrics(hero, weights.side)
        sort_key = (
            -score,
            -eff_sample,
            -side_wins,
            -hero.bans,
            hero.name.lower(),
        )
        sortable.append((sort_key, entry))

    sortable.sort(key=lambda pair: pair[0])

    tiers: dict[str, list[str]] = {tier_key: [] for tier_key in TIER_ORDER}
    scored_heroes: list[dict[str, Any]] = []
    for _, entry in sortable:
        scored_heroes.append(entry.to_dict())
        tiers[entry.tier].append(entry.slug)

    return {
        "weights": weights.to_dict(),
        "scored_heroes": scored_heroes,
        "tiers": tiers,
    }
