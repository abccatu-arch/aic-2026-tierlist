"""Application configuration and AIC 2026 stage definitions."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

TOURNAMENT_NAME = "Arena of Valor International Championship 2026"
TOURNAMENT_URL = (
    "https://liquipedia.net/honorofkings/"
    "Arena_of_Valor_International_Championship/2026"
)

AIC_2026_STAGES: dict[str, dict[str, str]] = {
    "main_event": {
        "key": "main_event",
        "label": "Main Event",
        "page": "Arena_of_Valor_International_Championship/2026/Statistics",
    },
    "swiss_stage": {
        "key": "swiss_stage",
        "label": "Swiss Stage",
        "page": "Arena_of_Valor_International_Championship/2026/Swiss_Stage/Statistics",
    },
    "playoffs": {
        "key": "playoffs",
        "label": "Playoffs",
        "page": "Arena_of_Valor_International_Championship/2026/Playoffs/Statistics",
    },
    "wildcard": {
        "key": "wildcard",
        "label": "Wildcard",
        "page": "Arena_of_Valor_International_Championship/2026/Wildcard/Statistics",
    },
}


def _load_dotenv(env_path: Path) -> None:
    """Load simple KEY=VALUE pairs from .env without overriding existing env vars."""
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        return


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw.strip())
    except ValueError:
        return default


@dataclass
class AppConfig:
    """Runtime settings for the Liquipedia client and Flask server."""

    port: int = 5000
    user_agent: str = (
        "AICTierListTool/1.0 (local analytics dashboard; contact@localhost)"
    )
    cache_ttl_seconds: int = 900
    refresh_cooldown_seconds: int = 35
    request_timeout_seconds: int = 20
    max_icon_bytes: int = 2 * 1024 * 1024
    cache_dir: Path = field(default_factory=lambda: BASE_DIR / "data" / "cache")
    icons_dir: Path = field(default_factory=lambda: BASE_DIR / "data" / "icons")
    frontend_dist_dir: Path = field(
        default_factory=lambda: BASE_DIR / "frontend" / "dist"
    )

    @classmethod
    def from_env(cls, base_dir: Path | None = None) -> "AppConfig":
        root = base_dir or BASE_DIR
        _load_dotenv(root / ".env")
        return cls(
            port=_env_int("PORT", 5000),
            user_agent=os.environ.get(
                "LIQUIPEDIA_USER_AGENT",
                "AICTierListTool/1.0 (local analytics dashboard; contact@localhost)",
            ).strip()
            or "AICTierListTool/1.0 (local analytics dashboard; contact@localhost)",
            cache_ttl_seconds=max(0, _env_int("CACHE_TTL_SECONDS", 900)),
            refresh_cooldown_seconds=max(
                0, _env_int("REFRESH_COOLDOWN_SECONDS", 35)
            ),
            cache_dir=root / "data" / "cache",
            icons_dir=root / "data" / "icons",
            frontend_dist_dir=root / "frontend" / "dist",
        )
