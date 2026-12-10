"""Unit tests for the Bayesian tier-list scoring engine, down-tiering, and Blue/Red side modes."""

import pytest

from backend.models import HeroStats, ScoringWeights
from backend.scoring import (
    assign_tiers,
    compute_bayesian_win_rate,
    compute_hero_score,
    step_down_tier,
)


def _make_hero(
    name: str,
    picks: int = 0,
    wins: int = 0,
    bans: int = 0,
    presence: int | None = None,
    presence_rate: float = 0.0,
    ban_rate: float = 0.0,
    blue_picks: int = 0,
    blue_wins: int = 0,
    red_picks: int = 0,
    red_wins: int = 0,
) -> HeroStats:
    pres = picks + bans if presence is None else presence
    return HeroStats(
        rank=1,
        name=name,
        slug=name.lower().replace(" ", "_"),
        wiki_url=f"https://liquipedia.net/honorofkings/{name}",
        icon_path=None,
        picks=picks,
        wins=wins,
        losses=max(0, picks - wins),
        win_rate=(round(wins * 100.0 / picks, 2) if picks > 0 else None),
        pick_rate=0.0,
        blue_picks=blue_picks,
        blue_wins=blue_wins,
        blue_losses=max(0, blue_picks - blue_wins),
        blue_win_rate=(
            round(blue_wins * 100.0 / blue_picks, 2) if blue_picks > 0 else None
        ),
        red_picks=red_picks,
        red_wins=red_wins,
        red_losses=max(0, red_picks - red_wins),
        red_win_rate=(
            round(red_wins * 100.0 / red_picks, 2) if red_picks > 0 else None
        ),
        bans=bans,
        ban_rate=ban_rate,
        presence=pres,
        presence_rate=presence_rate,
    )


def test_bayesian_win_rate_zero_picks_and_small_sample_shrinkage() -> None:
    assert compute_bayesian_win_rate(0, 0, prior_m=6.0) == 0.5
    assert compute_bayesian_win_rate(0, 0, prior_m=0.0) == 0.5
    one_game_wr = compute_bayesian_win_rate(1, 1, prior_m=6.0)
    assert pytest.approx(one_game_wr, rel=1e-6) == 4.0 / 7.0
    assert one_game_wr < 0.60


def test_all_heroes_ranked_and_low_sample_down_tiered() -> None:
    weights = ScoringWeights(low_sample_threshold=3, down_tier_steps=1, mode="fixed")
    meta_anchor = _make_hero("MetaAnchor", picks=24, wins=15, bans=14)
    low_sample_good = _make_hero("LowSample", picks=2, wins=2, bans=0)
    one_game = _make_hero("OneGame", picks=1, wins=0, bans=0)

    res = assign_tiers(
        [one_game, low_sample_good, meta_anchor], total_games=42, weights=weights
    )
    by_slug = {item["slug"]: item for item in res["scored_heroes"]}

    # Every hero appears in S+..D; Unranked stays empty with default min_presence=0
    assert res["tiers"]["Unranked"] == []
    assert by_slug["metaanchor"]["down_tiered"] is False
    assert by_slug["lowsample"]["down_tiered"] is True
    assert by_slug["lowsample"]["base_tier"] == "B"
    assert by_slug["lowsample"]["tier"] == "C"
    assert by_slug["onegame"]["effective_sample"] == 1
    assert step_down_tier("D", 2) == "D"
    assert step_down_tier("S+", 1) == "S"


def test_blue_and_red_side_scoring_differentiation() -> None:
    blue_star = _make_hero(
        "BlueStar",
        picks=14,
        wins=10,
        bans=6,
        blue_picks=12,
        blue_wins=9,
        red_picks=2,
        red_wins=1,
    )
    red_counter = _make_hero(
        "RedCounter",
        picks=14,
        wins=10,
        bans=6,
        blue_picks=2,
        blue_wins=1,
        red_picks=12,
        red_wins=9,
    )
    unpicked_red = _make_hero(
        "BlueOnly",
        picks=2,
        wins=2,
        bans=0,
        blue_picks=2,
        blue_wins=2,
        red_picks=0,
        red_wins=0,
    )

    blue_res = assign_tiers(
        [blue_star, red_counter, unpicked_red],
        total_games=42,
        weights=ScoringWeights(side="blue", mode="fixed", low_sample_threshold=3),
    )
    red_res = assign_tiers(
        [blue_star, red_counter, unpicked_red],
        total_games=42,
        weights=ScoringWeights(side="red", mode="fixed", low_sample_threshold=3),
    )

    blue_map = {x["slug"]: x for x in blue_res["scored_heroes"]}
    red_map = {x["slug"]: x for x in red_res["scored_heroes"]}

    assert blue_map["bluestar"]["score"] > blue_map["redcounter"]["score"]
    assert red_map["redcounter"]["score"] > red_map["bluestar"]["score"]
    assert blue_map["bluestar"]["side_pick_share"] == 85.71
    assert red_map["blueonly"]["effective_sample"] == 0
    assert red_map["blueonly"]["bayesian_win_rate"] == 50.0


def test_zero_total_games_uses_rate_fallbacks_for_both_presence_and_ban() -> None:
    weights = ScoringWeights(
        presence_weight=0.5, winrate_weight=0.0, ban_weight=0.5, mode="fixed"
    )
    hero = _make_hero(
        "RateHero", picks=0, wins=0, bans=5, presence=5, presence_rate=50.0, ban_rate=20.0
    )
    b_wr, score, eff, share = compute_hero_score(hero, total_games=0, weights=weights)
    assert b_wr == 50.0
    assert score == 35.0
    assert eff == 5
    assert share is None


def test_adaptive_fallback_to_fixed_when_fewer_than_two_or_zero_std() -> None:
    weights = ScoringWeights(mode="adaptive")
    single = _make_hero("Solo", picks=30, wins=20, bans=10)
    res_single = assign_tiers([single], total_games=42, weights=weights)
    assert res_single["scored_heroes"][0]["tier"] == "S+"

    h1 = _make_hero("Alpha", picks=10, wins=5, bans=10)
    h2 = _make_hero("Beta", picks=10, wins=5, bans=10)
    res_tie = assign_tiers([h2, h1], total_games=42, weights=weights)
    assert [x["slug"] for x in res_tie["scored_heroes"]] == ["alpha", "beta"]
    assert res_tie["scored_heroes"][0]["tier"] == "A"


@pytest.mark.parametrize(
    "bad_kwargs",
    [
        {"presence_weight": -0.1},
        {"presence_weight": 0.0, "winrate_weight": 0.0, "ban_weight": 0.0},
        {"bayesian_prior_m": float("nan")},
        {"bayesian_prior_m": float("inf")},
        {"min_presence": -1},
        {"low_sample_threshold": 0},
        {"down_tier_steps": -1},
        {"down_tier_steps": 6},
        {"side": "purple"},
        {"mode": "invalid"},
    ],
)
def test_scoring_weights_validation_rejects_invalid(bad_kwargs: dict) -> None:
    with pytest.raises(ValueError):
        ScoringWeights(**bad_kwargs)
