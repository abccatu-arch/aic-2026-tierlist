"""Integration tests for Flask API endpoints, caching, rate-limit, and SSRF protection."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from backend.app import create_app
from backend.config import AppConfig
from backend.liquipedia_client import LiquipediaClient

FIXTURE_HTML = (
    Path(__file__).resolve().parent / "fixtures" / "sample_stats.html"
).read_text(encoding="utf-8")


class FakeResponse:
    def __init__(
        self,
        status_code: int = 200,
        json_data: dict[str, Any] | None = None,
        content: bytes = b"",
        headers: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self._json = json_data
        self._content = content
        self.headers = headers or {}

    def json(self) -> dict[str, Any]:
        if self._json is None:
            raise ValueError("No JSON body")
        return self._json

    def iter_content(self, chunk_size: int = 16384):
        for i in range(0, len(self._content), chunk_size):
            yield self._content[i : i + chunk_size]

    def close(self) -> None:
        pass


class FakeSession:
    def __init__(self, handler) -> None:
        self.handler = handler
        self.calls: list[dict[str, Any]] = []

    def get(self, url: str, **kwargs):
        self.calls.append({"url": url, **kwargs})
        return self.handler(url, kwargs)


class FakeClock:
    def __init__(self, initial: float = 1000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now


def _build_test_app(tmp_path: Path, handler, cooldown: int = 35):
    cfg = AppConfig(
        cache_dir=tmp_path / "cache",
        icons_dir=tmp_path / "icons",
        frontend_dist_dir=tmp_path / "dist",
        cache_ttl_seconds=900,
        refresh_cooldown_seconds=cooldown,
        max_icon_bytes=1024,
    )
    session = FakeSession(handler)
    clock = FakeClock()
    client = LiquipediaClient(config=cfg, session=session, clock=clock)
    app = create_app(config=cfg, client=client)
    return app, session, clock, cfg


def test_health_stages_and_unknown_api_404(tmp_path: Path) -> None:
    app, _, _, _ = _build_test_app(tmp_path, lambda u, k: FakeResponse(200, {}))
    tc = app.test_client()

    r_health = tc.get("/api/health")
    assert r_health.status_code == 200
    assert r_health.get_json()["status"] == "ok"

    r_stages = tc.get("/api/stages")
    assert r_stages.status_code == 200
    stages = r_stages.get_json()["stages"]
    assert len(stages) == 4
    assert stages[0]["key"] == "main_event"

    # Unknown /api/* must return JSON 404 even with SPA catch-all
    r_404 = tc.get("/api/does_not_exist")
    assert r_404.status_code == 404
    assert r_404.get_json()["error"]["code"] == "NOT_FOUND"


def test_stats_fetches_caches_and_handles_cooldown_and_missingtitle(
    tmp_path: Path,
) -> None:
    def handler(url: str, kwargs: dict[str, Any]):
        assert kwargs.get("allow_redirects") is False
        page = kwargs["params"]["page"]
        if "Playoffs" in page:
            return FakeResponse(
                200,
                {"error": {"code": "missingtitle", "info": "The page does not exist."}},
            )
        return FakeResponse(
            200,
            {
                "parse": {
                    "displaytitle": "AIC 2026 Main Event Statistics",
                    "revid": 396128,
                    "text": {"*": FIXTURE_HTML},
                }
            },
        )

    app, session, clock, cfg = _build_test_app(tmp_path, handler, cooldown=35)
    tc = app.test_client()

    # 1. First load hits upstream
    res1 = tc.get("/api/stats?stage=main_event")
    assert res1.status_code == 200
    body1 = res1.get_json()
    assert body1["meta"]["source"] == "live"
    assert body1["meta"]["total_games"] == 42
    assert len(body1["heroes"]) == 3
    assert "scored_heroes" in body1["default_tierlist"]
    assert "tiers" in body1["default_tierlist"]
    assert body1["default_tierlist"]["tiers"]["Unranked"] == []
    assert "blue" in body1["side_tierlists"]
    assert "red" in body1["side_tierlists"]
    assert len(session.calls) == 1

    # 2. Second load uses fresh disk cache
    res2 = tc.get("/api/stats?stage=main_event")
    assert res2.status_code == 200
    assert res2.get_json()["meta"]["source"] == "cache"
    assert len(session.calls) == 1

    # 3. Force refresh during cooldown returns cache + warning instead of hitting API
    res3 = tc.get("/api/stats?stage=main_event&refresh=true")
    assert res3.status_code == 200
    assert res3.get_json()["meta"]["stale_warning"] is not None
    assert len(session.calls) == 1

    # 4. Different stage with cold cache during global cooldown returns 429
    res4 = tc.get("/api/stats?stage=playoffs")
    assert res4.status_code == 429
    assert res4.get_json()["error"]["code"] == "COOLDOWN_ACTIVE"

    # 5. After cooldown expires, MediaWiki HTTP 200 missingtitle maps to 404 PAGE_NOT_FOUND
    clock.now += 40.0
    res5 = tc.get("/api/stats?stage=playoffs")
    assert res5.status_code == 404
    assert res5.get_json()["error"]["code"] == "PAGE_NOT_FOUND"

    # 6. Conflicting query params or unsafe URL returns 400
    assert tc.get("/api/stats?stage=main_event&url=https://liquipedia.net/honorofkings/X").status_code == 400
    assert tc.get("/api/stats?url=https://evil.com/honorofkings/X").status_code == 400

    # 7. Corrupt cache file falls back cleanly as cache miss instead of 500
    cache_files = list(cfg.cache_dir.glob("*.json"))
    assert len(cache_files) == 1
    cache_files[0].write_text("{corrupt json", encoding="utf-8")
    clock.now += 40.0
    res6 = tc.get("/api/stats?stage=main_event")
    assert res6.status_code == 200
    assert res6.get_json()["meta"]["source"] == "live"


def test_compute_tierlist_endpoint_and_validation(tmp_path: Path) -> None:
    app, _, _, _ = _build_test_app(tmp_path, lambda u, k: FakeResponse(200, {}))
    tc = app.test_client()

    payload = {
        "total_games": 42,
        "heroes": [
            {"name": "Evita", "picks": 24, "wins": 11, "bans": 4, "presence": 28},
            {"name": "Loong", "picks": 0, "wins": 0, "bans": 30, "presence": 30},
        ],
        "weights": {
            "presence_weight": 0.5,
            "winrate_weight": 0.3,
            "ban_weight": 0.2,
            "bayesian_prior_m": 6.0,
            "min_presence": 0,
            "low_sample_threshold": 3,
            "down_tier_steps": 1,
            "side": "blue",
            "mode": "fixed",
        },
    }
    res = tc.post("/api/tierlist/compute", json=payload)
    assert res.status_code == 200
    data = res.get_json()
    assert len(data["scored_heroes"]) == 2
    assert data["weights"]["side"] == "blue"

    bad_side = tc.post(
        "/api/tierlist/compute",
        json={
            "total_games": 42,
            "heroes": [],
            "weights": {"side": "invalid_side"},
        },
    )
    assert bad_side.status_code == 400
    assert bad_side.get_json()["error"]["code"] == "INVALID_PAYLOAD"

    bad = tc.post(
        "/api/tierlist/compute",
        json={
            "total_games": 42,
            "heroes": [],
            "weights": {"presence_weight": -1, "winrate_weight": 0, "ban_weight": 0},
        },
    )
    assert bad.status_code == 400
    assert bad.get_json()["error"]["code"] == "INVALID_PAYLOAD"


def test_icon_proxy_security_and_caching(tmp_path: Path) -> None:
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"0" * 32

    def handler(url: str, kwargs: dict[str, Any]):
        assert kwargs.get("allow_redirects") is False
        if "svg_spoof" in url:
            return FakeResponse(
                200, content=b"<svg></svg>", headers={"Content-Type": "image/svg+xml"}
            )
        if "huge" in url:
            return FakeResponse(
                200, content=b"x" * 2048, headers={"Content-Type": "image/png"}
            )
        return FakeResponse(
            200, content=png_bytes, headers={"Content-Type": "image/png"}
        )

    app, session, _, _ = _build_test_app(tmp_path, handler)
    tc = app.test_client()

    # Valid icon fetch + cache hit on 2nd request
    ok1 = tc.get("/api/icon?path=/commons/images/thumb/c/c4/Evita.png/50px-Evita.png")
    assert ok1.status_code == 200
    assert ok1.data == png_bytes
    assert ok1.headers.get("X-Content-Type-Options") == "nosniff"
    assert len(session.calls) == 1

    ok2 = tc.get("/api/icon?path=/commons/images/thumb/c/c4/Evita.png/50px-Evita.png")
    assert ok2.status_code == 200
    assert len(session.calls) == 1

    # SSRF / traversal / SVG XSS / oversized image blocked
    assert tc.get("/api/icon?path=/commons/images/%2e%2e/secret.png").status_code == 400
    assert tc.get("/api/icon?path=https://evil.com/a.png").status_code == 400
    assert tc.get("/api/icon?path=/commons/images/hero.svg").status_code == 400
    assert tc.get("/api/icon?path=/commons/images/svg_spoof.png").status_code == 502
    assert tc.get("/api/icon?path=/commons/images/huge.png").status_code == 502
