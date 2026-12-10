"""Flask API server and static SPA host for AIC 2026 Tier List."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from flask import Flask, Response, jsonify, request, send_from_directory

from backend.config import AIC_2026_STAGES, TOURNAMENT_NAME, TOURNAMENT_URL, AppConfig
from backend.liquipedia_client import LiquipediaClient, LiquipediaFetchError
from backend.models import HeroStats, ScoringWeights
from backend.parser import normalize_liquipedia_page
from backend.scoring import assign_tiers


def _error_response(status: int, code: str, message: str) -> tuple[Response, int]:
    return jsonify({"error": {"code": code, "message": message}}), status


def create_app(
    config: AppConfig | None = None,
    client: LiquipediaClient | None = None,
) -> Flask:
    cfg = config or AppConfig.from_env()
    lq_client = client or LiquipediaClient(config=cfg)

    app = Flask(__name__, static_folder=None)
    app.config["APP_CONFIG"] = cfg

    @app.get("/api/health")
    def health() -> tuple[Response, int]:
        return jsonify({"status": "ok", "version": "1.0.0"}), 200

    @app.get("/api/stages")
    def stages() -> tuple[Response, int]:
        return (
            jsonify(
                {
                    "tournament": TOURNAMENT_NAME,
                    "source_url": TOURNAMENT_URL,
                    "stages": list(AIC_2026_STAGES.values()),
                }
            ),
            200,
        )

    @app.get("/api/stats")
    def get_stats() -> tuple[Response, int]:
        stage_param = request.args.get("stage", "").strip()
        url_param = request.args.get("url", "").strip()
        refresh_param = request.args.get("refresh", "false").strip().lower() in (
            "1",
            "true",
            "yes",
        )

        if stage_param and url_param:
            return _error_response(
                400,
                "INVALID_PAGE",
                "Provide either 'stage' or 'url', not both.",
            )

        target_input = url_param or stage_param or "main_event"
        try:
            page, stage_key = normalize_liquipedia_page(target_input)
        except ValueError as exc:
            return _error_response(400, "INVALID_PAGE", str(exc))

        try:
            stats = lq_client.fetch_tournament_stats(
                page=page, stage_key=stage_key, force_refresh=refresh_param
            )
        except LiquipediaFetchError as exc:
            return _error_response(exc.status_code, exc.code, exc.message)

        default_tierlist = assign_tiers(
            stats.heroes, stats.total_games, ScoringWeights()
        )
        side_tierlists = {
            "blue": assign_tiers(
                stats.heroes, stats.total_games, ScoringWeights(side="blue")
            ),
            "red": assign_tiers(
                stats.heroes, stats.total_games, ScoringWeights(side="red")
            ),
        }
        return (
            jsonify(
                {
                    "meta": stats.to_meta_dict(),
                    "heroes": [hero.to_dict() for hero in stats.heroes],
                    "default_tierlist": default_tierlist,
                    "side_tierlists": side_tierlists,
                }
            ),
            200,
        )

    @app.post("/api/tierlist/compute")
    def compute_tierlist() -> tuple[Response, int]:
        body: Any = request.get_json(silent=True)
        if not isinstance(body, dict):
            return _error_response(
                400, "INVALID_PAYLOAD", "Request body must be a JSON object."
            )

        total_games = body.get("total_games", 0)
        if (
            isinstance(total_games, bool)
            or not isinstance(total_games, int)
            or total_games < 0
        ):
            return _error_response(
                400, "INVALID_PAYLOAD", "total_games must be an integer >= 0."
            )

        raw_heroes = body.get("heroes")
        if not isinstance(raw_heroes, list):
            return _error_response(
                400, "INVALID_PAYLOAD", "heroes must be a JSON array."
            )

        try:
            heroes = [HeroStats.from_dict(item) for item in raw_heroes]
            weights = ScoringWeights.from_dict(body.get("weights"))
        except (ValueError, TypeError, KeyError) as exc:
            return _error_response(400, "INVALID_PAYLOAD", str(exc))

        result = assign_tiers(heroes, total_games, weights)
        return jsonify(result), 200

    @app.get("/api/icon")
    def get_icon() -> Response | tuple[Response, int]:
        icon_path = request.args.get("path", "")
        try:
            data, mime_type = lq_client.fetch_hero_icon(icon_path)
        except LiquipediaFetchError as exc:
            return _error_response(exc.status_code, exc.code, exc.message)

        return Response(
            data,
            status=200,
            mimetype=mime_type,
            headers={
                "Cache-Control": "public, max-age=604800",
                "X-Content-Type-Options": "nosniff",
            },
        )

    @app.route("/api/<path:unknown_api>", methods=["GET", "POST", "PUT", "DELETE"])
    def api_not_found(unknown_api: str) -> tuple[Response, int]:
        return _error_response(
            404, "NOT_FOUND", f"API endpoint '/api/{unknown_api}' not found."
        )

    @app.get("/")
    @app.get("/<path:asset_path>")
    def serve_spa(asset_path: str = "") -> Response | tuple[Response, int]:
        if asset_path == "api" or asset_path.startswith("api/"):
            return _error_response(404, "NOT_FOUND", "API endpoint not found.")

        dist_dir = Path(cfg.frontend_dist_dir).resolve()
        if not dist_dir.is_dir():
            return (
                jsonify(
                    {
                        "message": "Frontend build not found yet. Build frontend/dist or use /api/* endpoints."
                    }
                ),
                200,
            )

        if asset_path:
            candidate = (dist_dir / asset_path).resolve()
            if (
                str(candidate).startswith(str(dist_dir))
                and candidate.is_file()
            ):
                rel = candidate.relative_to(dist_dir).as_posix()
                return send_from_directory(dist_dir, rel)

        index_file = dist_dir / "index.html"
        if index_file.is_file():
            return send_from_directory(dist_dir, "index.html")
        return _error_response(404, "FRONTEND_NOT_BUILT", "index.html not found.")

    return app


if __name__ == "__main__":
    app_cfg = AppConfig.from_env()
    flask_app = create_app(app_cfg)
    flask_app.run(host="127.0.0.1", port=app_cfg.port, debug=False)
