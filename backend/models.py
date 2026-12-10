"""Domain models and serialization helpers for AIC 2026 hero statistics."""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass, field
from typing import Any

RANKED_TIERS: tuple[str, ...] = ("S+", "S", "A", "B", "C", "D")
TIER_ORDER: tuple[str, ...] = ("S+", "S", "A", "B", "C", "D", "Unranked")
VALID_SIDES: tuple[str, ...] = ("all", "blue", "red")
DEFAULT_FIXED_CUTOFFS: dict[str, float] = {
    "S+": 65.0,
    "S": 52.0,
    "A": 40.0,
    "B": 30.0,
    "C": 20.0,
}


def _validate_finite_number(value: Any, name: str, minimum: float = 0.0) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a finite number")
    num = float(value)
    if not math.isfinite(num) or num < minimum:
        raise ValueError(f"{name} must be finite and >= {minimum}")
    return num


def _validate_int(
    value: Any, name: str, minimum: int = 0, maximum: int | None = None
) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{name} must be an integer")
    if value < minimum:
        raise ValueError(f"{name} must be >= {minimum}")
    if maximum is not None and value > maximum:
        raise ValueError(f"{name} must be <= {maximum}")
    return value


@dataclass
class RelatedStat:
    """Sub-table entry for Played By Teams, Played With, or Played Against."""

    name: str
    games: int
    wins: int
    losses: int
    win_rate: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "RelatedStat":
        return cls(
            name=str(data["name"]),
            games=int(data["games"]),
            wins=int(data["wins"]),
            losses=int(data["losses"]),
            win_rate=float(data["win_rate"]),
        )


@dataclass
class HeroStats:
    """Normalized Ban/Pick/Win/Lose statistics for a single hero."""

    rank: int
    name: str
    slug: str
    wiki_url: str
    icon_path: str | None
    picks: int
    wins: int
    losses: int
    win_rate: float | None
    pick_rate: float
    blue_picks: int
    blue_wins: int
    blue_losses: int
    blue_win_rate: float | None
    red_picks: int
    red_wins: int
    red_losses: int
    red_win_rate: float | None
    bans: int
    ban_rate: float
    presence: int
    presence_rate: float
    played_by_teams: list[RelatedStat] = field(default_factory=list)
    played_with: list[RelatedStat] = field(default_factory=list)
    played_against: list[RelatedStat] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "rank": self.rank,
            "name": self.name,
            "slug": self.slug,
            "wiki_url": self.wiki_url,
            "icon_path": self.icon_path,
            "picks": self.picks,
            "wins": self.wins,
            "losses": self.losses,
            "win_rate": self.win_rate,
            "pick_rate": self.pick_rate,
            "blue_picks": self.blue_picks,
            "blue_wins": self.blue_wins,
            "blue_losses": self.blue_losses,
            "blue_win_rate": self.blue_win_rate,
            "red_picks": self.red_picks,
            "red_wins": self.red_wins,
            "red_losses": self.red_losses,
            "red_win_rate": self.red_win_rate,
            "bans": self.bans,
            "ban_rate": self.ban_rate,
            "presence": self.presence,
            "presence_rate": self.presence_rate,
            "played_by_teams": [item.to_dict() for item in self.played_by_teams],
            "played_with": [item.to_dict() for item in self.played_with],
            "played_against": [item.to_dict() for item in self.played_against],
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "HeroStats":
        name = str(data.get("name", "")).strip()
        if not name:
            raise ValueError("HeroStats.name is required")
        slug = str(data.get("slug") or name.lower().replace(" ", "_"))
        return cls(
            rank=int(data.get("rank", 0)),
            name=name,
            slug=slug,
            wiki_url=str(data.get("wiki_url", "")),
            icon_path=data.get("icon_path"),
            picks=max(0, int(data.get("picks", 0))),
            wins=max(0, int(data.get("wins", 0))),
            losses=max(0, int(data.get("losses", 0))),
            win_rate=(
                None if data.get("win_rate") is None else float(data["win_rate"])
            ),
            pick_rate=float(data.get("pick_rate", 0.0)),
            blue_picks=max(0, int(data.get("blue_picks", 0))),
            blue_wins=max(0, int(data.get("blue_wins", 0))),
            blue_losses=max(0, int(data.get("blue_losses", 0))),
            blue_win_rate=(
                None
                if data.get("blue_win_rate") is None
                else float(data["blue_win_rate"])
            ),
            red_picks=max(0, int(data.get("red_picks", 0))),
            red_wins=max(0, int(data.get("red_wins", 0))),
            red_losses=max(0, int(data.get("red_losses", 0))),
            red_win_rate=(
                None
                if data.get("red_win_rate") is None
                else float(data["red_win_rate"])
            ),
            bans=max(0, int(data.get("bans", 0))),
            ban_rate=float(data.get("ban_rate", 0.0)),
            presence=max(0, int(data.get("presence", 0))),
            presence_rate=float(data.get("presence_rate", 0.0)),
            played_by_teams=[
                RelatedStat.from_dict(x) for x in data.get("played_by_teams", [])
            ],
            played_with=[
                RelatedStat.from_dict(x) for x in data.get("played_with", [])
            ],
            played_against=[
                RelatedStat.from_dict(x) for x in data.get("played_against", [])
            ],
        )


@dataclass
class TournamentStats:
    """Tournament statistics payload extracted from a Liquipedia Statistics page."""

    page: str
    title: str
    stage_key: str | None
    revid: int | None
    total_games: int
    blue_wins: int
    blue_losses: int
    red_wins: int
    red_losses: int
    heroes: list[HeroStats]
    fetched_at: str
    source: str
    stale_warning: str | None = None

    def to_meta_dict(self) -> dict[str, Any]:
        return {
            "page": self.page,
            "title": self.title,
            "stage_key": self.stage_key,
            "revid": self.revid,
            "total_games": self.total_games,
            "blue_wins": self.blue_wins,
            "blue_losses": self.blue_losses,
            "red_wins": self.red_wins,
            "red_losses": self.red_losses,
            "fetched_at": self.fetched_at,
            "source": self.source,
            "stale_warning": self.stale_warning,
            "hero_count": len(self.heroes),
        }

    def to_cache_dict(self) -> dict[str, Any]:
        return {
            "page": self.page,
            "title": self.title,
            "stage_key": self.stage_key,
            "revid": self.revid,
            "total_games": self.total_games,
            "blue_wins": self.blue_wins,
            "blue_losses": self.blue_losses,
            "red_wins": self.red_wins,
            "red_losses": self.red_losses,
            "heroes": [hero.to_dict() for hero in self.heroes],
            "fetched_at": self.fetched_at,
            "source": self.source,
            "stale_warning": self.stale_warning,
        }

    @classmethod
    def from_cache_dict(cls, data: dict[str, Any]) -> "TournamentStats":
        return cls(
            page=str(data["page"]),
            title=str(data["title"]),
            stage_key=data.get("stage_key"),
            revid=data.get("revid"),
            total_games=int(data["total_games"]),
            blue_wins=int(data["blue_wins"]),
            blue_losses=int(data["blue_losses"]),
            red_wins=int(data["red_wins"]),
            red_losses=int(data["red_losses"]),
            heroes=[HeroStats.from_dict(item) for item in data["heroes"]],
            fetched_at=str(data["fetched_at"]),
            source=str(data.get("source", "cache")),
            stale_warning=data.get("stale_warning"),
        )


@dataclass
class ScoringWeights:
    """Configurable weights, side selection, and low-sample down-tier parameters."""

    presence_weight: float = 0.45
    winrate_weight: float = 0.35
    ban_weight: float = 0.20
    bayesian_prior_m: float = 6.0
    min_presence: int = 0
    low_sample_threshold: int = 3
    down_tier_steps: int = 1
    side: str = "all"
    mode: str = "adaptive"
    cutoffs: dict[str, float] | None = None

    def __post_init__(self) -> None:
        self.presence_weight = _validate_finite_number(
            self.presence_weight, "presence_weight", 0.0
        )
        self.winrate_weight = _validate_finite_number(
            self.winrate_weight, "winrate_weight", 0.0
        )
        self.ban_weight = _validate_finite_number(
            self.ban_weight, "ban_weight", 0.0
        )
        if self.presence_weight + self.winrate_weight + self.ban_weight <= 0.0:
            raise ValueError(
                "Sum of presence_weight, winrate_weight, and ban_weight must be > 0"
            )
        self.bayesian_prior_m = _validate_finite_number(
            self.bayesian_prior_m, "bayesian_prior_m", 0.0
        )
        self.min_presence = _validate_int(self.min_presence, "min_presence", 0)
        self.low_sample_threshold = _validate_int(
            self.low_sample_threshold, "low_sample_threshold", 1
        )
        self.down_tier_steps = _validate_int(
            self.down_tier_steps, "down_tier_steps", 0, 5
        )
        if self.side not in VALID_SIDES:
            raise ValueError("side must be 'all', 'blue', or 'red'")
        if self.mode not in ("adaptive", "fixed"):
            raise ValueError("mode must be 'adaptive' or 'fixed'")
        if self.cutoffs is not None:
            if not isinstance(self.cutoffs, dict):
                raise ValueError("cutoffs must be a dict mapping tier -> threshold")
            validated: dict[str, float] = {}
            for tier_key in ("S+", "S", "A", "B", "C"):
                raw_val = self.cutoffs.get(
                    tier_key, DEFAULT_FIXED_CUTOFFS[tier_key]
                )
                validated[tier_key] = _validate_finite_number(
                    raw_val, f"cutoffs[{tier_key}]", 0.0
                )
            self.cutoffs = validated

    def to_dict(self) -> dict[str, Any]:
        return {
            "presence_weight": self.presence_weight,
            "winrate_weight": self.winrate_weight,
            "ban_weight": self.ban_weight,
            "bayesian_prior_m": self.bayesian_prior_m,
            "min_presence": self.min_presence,
            "low_sample_threshold": self.low_sample_threshold,
            "down_tier_steps": self.down_tier_steps,
            "side": self.side,
            "mode": self.mode,
            "cutoffs": dict(self.cutoffs or DEFAULT_FIXED_CUTOFFS),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> "ScoringWeights":
        if data is None:
            return cls()
        if not isinstance(data, dict):
            raise ValueError("weights must be an object")
        return cls(
            presence_weight=data.get("presence_weight", 0.45),
            winrate_weight=data.get("winrate_weight", 0.35),
            ban_weight=data.get("ban_weight", 0.20),
            bayesian_prior_m=data.get("bayesian_prior_m", 6.0),
            min_presence=data.get("min_presence", 0),
            low_sample_threshold=data.get("low_sample_threshold", 3),
            down_tier_steps=data.get("down_tier_steps", 1),
            side=data.get("side", "all"),
            mode=data.get("mode", "adaptive"),
            cutoffs=data.get("cutoffs"),
        )


@dataclass
class TieredHero:
    """Compact scored summary for a hero referencing HeroStats by slug."""

    slug: str
    bayesian_win_rate: float
    score: float
    tier: str
    base_tier: str
    down_tiered: bool
    effective_sample: int
    side_pick_share: float | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
