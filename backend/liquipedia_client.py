"""Liquipedia MediaWiki API client with atomic disk cache, cooldown guard, and SSRF-safe icon proxy."""

from __future__ import annotations

import hashlib
import json
import os
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

import requests

from backend.config import AppConfig
from backend.models import TournamentStats
from backend.parser import is_safe_icon_path, parse_statistics_html

LIQUIPEDIA_API_URL = "https://liquipedia.net/honorofkings/api.php"
LIQUIPEDIA_BASE_URL = "https://liquipedia.net"
ALLOWED_ICON_MIME_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
}
EXT_TO_MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}


class LiquipediaFetchError(Exception):
    """Structured upstream/validation error mapped cleanly to HTTP responses."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _atomic_write_bytes(target_path: Path, data: bytes) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_name(
        f"{target_path.name}.{uuid.uuid4().hex}.tmp"
    )
    try:
        tmp_path.write_bytes(data)
        os.replace(tmp_path, target_path)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


class LiquipediaClient:
    """Thread-safe Liquipedia API client respecting rate limits and caching."""

    def __init__(
        self,
        config: AppConfig | None = None,
        session: requests.Session | None = None,
        clock=None,
    ) -> None:
        self.config = config or AppConfig.from_env()
        self.session = session or requests.Session()
        self._clock = clock or time.monotonic
        self._state_lock = threading.Lock()
        self._page_locks: dict[str, threading.Lock] = {}
        self._last_upstream_parse_at: float | None = None

    def _get_page_lock(self, page: str) -> threading.Lock:
        with self._state_lock:
            lock = self._page_locks.get(page)
            if lock is None:
                lock = threading.Lock()
                self._page_locks[page] = lock
            return lock

    def _cache_path(self, page: str) -> Path:
        digest = hashlib.sha256(page.encode("utf-8")).hexdigest()
        return self.config.cache_dir / f"{digest}.json"

    def _read_cache(self, page: str) -> tuple[TournamentStats | None, bool]:
        """Return (cached_stats, is_fresh). Corrupt cache is treated as miss."""
        path = self._cache_path(page)
        if not path.is_file():
            return None, False
        try:
            raw_text = path.read_text(encoding="utf-8")
            payload = json.loads(raw_text)
            stats = TournamentStats.from_cache_dict(payload)
            fetched_dt = datetime.fromisoformat(stats.fetched_at)
            if fetched_dt.tzinfo is None:
                fetched_dt = fetched_dt.replace(tzinfo=timezone.utc)
            age_seconds = (
                datetime.now(timezone.utc) - fetched_dt
            ).total_seconds()
            is_fresh = age_seconds <= self.config.cache_ttl_seconds
            return stats, is_fresh
        except (OSError, json.JSONDecodeError, KeyError, ValueError, TypeError):
            return None, False

    def _write_cache(self, page: str, stats: TournamentStats) -> None:
        data = json.dumps(
            stats.to_cache_dict(), ensure_ascii=False, indent=2
        ).encode("utf-8")
        _atomic_write_bytes(self._cache_path(page), data)

    def _check_and_reserve_upstream_slot(self) -> int:
        """Return 0 if allowed (and reserve slot), else remaining cooldown seconds."""
        with self._state_lock:
            now = float(self._clock())
            cooldown = float(self.config.refresh_cooldown_seconds)
            if (
                self._last_upstream_parse_at is not None
                and cooldown > 0.0
                and (now - self._last_upstream_parse_at) < cooldown
            ):
                remaining = int(
                    max(1.0, cooldown - (now - self._last_upstream_parse_at) + 0.999)
                )
                return remaining
            self._last_upstream_parse_at = now
            return 0

    def fetch_tournament_stats(
        self,
        page: str,
        stage_key: str | None = None,
        force_refresh: bool = False,
    ) -> TournamentStats:
        cached, is_fresh = self._read_cache(page)
        if cached is not None and is_fresh and not force_refresh:
            cached.source = "cache"
            cached.stale_warning = None
            if stage_key and not cached.stage_key:
                cached.stage_key = stage_key
            return cached

        page_lock = self._get_page_lock(page)
        with page_lock:
            cached, is_fresh = self._read_cache(page)
            if cached is not None and is_fresh and not force_refresh:
                cached.source = "cache"
                cached.stale_warning = None
                if stage_key and not cached.stage_key:
                    cached.stage_key = stage_key
                return cached

            wait_seconds = self._check_and_reserve_upstream_slot()
            if wait_seconds > 0:
                if cached is not None:
                    cached.source = "stale_cache" if not is_fresh else "cache"
                    cached.stale_warning = (
                        f"Liquipedia rate-limit cooldown active: wait {wait_seconds}s "
                        "before requesting fresh data."
                    )
                    return cached
                raise LiquipediaFetchError(
                    429,
                    "COOLDOWN_ACTIVE",
                    f"Liquipedia cooldown active: please wait {wait_seconds}s before loading a new page.",
                )

            try:
                resp = self.session.get(
                    LIQUIPEDIA_API_URL,
                    params={
                        "action": "parse",
                        "page": page,
                        "format": "json",
                        "prop": "text|revid|displaytitle",
                    },
                    headers={
                        "User-Agent": self.config.user_agent,
                        "Accept-Encoding": "gzip",
                    },
                    timeout=self.config.request_timeout_seconds,
                    allow_redirects=False,
                )
            except requests.RequestException as exc:
                if cached is not None:
                    cached.source = "stale_cache"
                    cached.stale_warning = (
                        f"Network error contacting Liquipedia ({exc}); showing cached data."
                    )
                    return cached
                raise LiquipediaFetchError(
                    502,
                    "UPSTREAM_UNREACHABLE",
                    f"Could not reach Liquipedia API: {exc}",
                ) from exc

            if resp.status_code == 404:
                raise LiquipediaFetchError(
                    404, "PAGE_NOT_FOUND", f"Liquipedia page '{page}' was not found."
                )

            if resp.status_code == 429 or resp.status_code >= 500 or 300 <= resp.status_code < 400:
                if cached is not None:
                    cached.source = "stale_cache"
                    cached.stale_warning = (
                        f"Liquipedia returned HTTP {resp.status_code}; showing cached data."
                    )
                    return cached
                status = 429 if resp.status_code == 429 else 502
                raise LiquipediaFetchError(
                    status,
                    "UPSTREAM_ERROR",
                    f"Liquipedia API returned unexpected HTTP {resp.status_code}.",
                )

            if resp.status_code != 200:
                raise LiquipediaFetchError(
                    502,
                    "UPSTREAM_ERROR",
                    f"Liquipedia API returned HTTP {resp.status_code}.",
                )

            try:
                data = resp.json()
            except ValueError as exc:
                if cached is not None:
                    cached.source = "stale_cache"
                    cached.stale_warning = "Invalid JSON from Liquipedia; showing cached data."
                    return cached
                raise LiquipediaFetchError(
                    502, "UPSTREAM_INVALID_JSON", "Invalid JSON received from Liquipedia."
                ) from exc

            if "error" in data:
                err_obj = data["error"]
                err_code = str(err_obj.get("code", ""))
                err_info = str(err_obj.get("info", "Liquipedia API error"))
                if err_code in ("missingtitle", "nosuchpageid"):
                    raise LiquipediaFetchError(404, "PAGE_NOT_FOUND", err_info)
                if cached is not None:
                    cached.source = "stale_cache"
                    cached.stale_warning = f"Liquipedia API error ({err_info}); showing cached data."
                    return cached
                raise LiquipediaFetchError(502, "UPSTREAM_ERROR", err_info)

            parse_obj = data.get("parse") or {}
            html = (parse_obj.get("text") or {}).get("*")
            if not isinstance(html, str):
                raise LiquipediaFetchError(
                    502, "UPSTREAM_INVALID_PAYLOAD", "Missing parsed HTML in Liquipedia response."
                )

            display_title = str(parse_obj.get("displaytitle") or page)
            revid_raw = parse_obj.get("revid")
            revid = int(revid_raw) if isinstance(revid_raw, int) else None

            stats = parse_statistics_html(
                html=html,
                page=page,
                title=display_title,
                revid=revid,
                stage_key=stage_key,
                source="live",
            )
            self._write_cache(page, stats)
            return stats

    def fetch_hero_icon(self, icon_path: str) -> tuple[bytes, str]:
        """Fetch and disk-cache a hero icon strictly from Liquipedia /commons/images/."""
        if not is_safe_icon_path(icon_path):
            raise LiquipediaFetchError(
                400, "INVALID_ICON_PATH", "Invalid or unsafe icon path."
            )

        ext = Path(icon_path.split("?", 1)[0]).suffix.lower()
        digest = hashlib.sha256(icon_path.encode("utf-8")).hexdigest()
        cached_file = self.config.icons_dir / f"{digest}{ext}"
        if cached_file.is_file():
            mime = EXT_TO_MIME.get(ext, "image/png")
            return cached_file.read_bytes(), mime

        url = f"{LIQUIPEDIA_BASE_URL}{icon_path}"
        try:
            resp = self.session.get(
                url,
                headers={"User-Agent": self.config.user_agent},
                timeout=self.config.request_timeout_seconds,
                allow_redirects=False,
                stream=True,
            )
        except requests.RequestException as exc:
            raise LiquipediaFetchError(
                502, "ICON_FETCH_FAILED", f"Failed to fetch icon: {exc}"
            ) from exc

        try:
            if resp.status_code == 404:
                raise LiquipediaFetchError(404, "ICON_NOT_FOUND", "Hero icon not found.")
            if resp.status_code != 200:
                raise LiquipediaFetchError(
                    502,
                    "ICON_FETCH_FAILED",
                    f"Icon upstream returned HTTP {resp.status_code}.",
                )

            raw_ct = resp.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
            if raw_ct not in ALLOWED_ICON_MIME_TYPES:
                raise LiquipediaFetchError(
                    502,
                    "UNSUPPORTED_ICON_TYPE",
                    f"Blocked non-raster Content-Type: {raw_ct or 'unknown'}",
                )

            chunks: list[bytes] = []
            total = 0
            max_bytes = self.config.max_icon_bytes
            for chunk in resp.iter_content(chunk_size=16384):
                if not chunk:
                    continue
                total += len(chunk)
                if total > max_bytes:
                    raise LiquipediaFetchError(
                        502,
                        "ICON_TOO_LARGE",
                        "Hero icon exceeded maximum allowed size (2MB).",
                    )
                chunks.append(chunk)
            payload = b"".join(chunks)
        finally:
            resp.close()

        canonical_ext = ALLOWED_ICON_MIME_TYPES[raw_ct]
        save_path = self.config.icons_dir / f"{digest}{canonical_ext}"
        _atomic_write_bytes(save_path, payload)
        return payload, raw_ct
