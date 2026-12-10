"""Liquipedia Honor of Kings Statistics HTML parser and URL normalizer."""

from __future__ import annotations

import posixpath
import re
from datetime import datetime, timezone
from urllib.parse import unquote, urlparse

from bs4 import BeautifulSoup, Tag

from backend.config import AIC_2026_STAGES
from backend.models import HeroStats, RelatedStat, TournamentStats

LIQUIPEDIA_HOST = "liquipedia.net"
HONOR_OF_KINGS_PREFIX = "/honorofkings/"
VALID_PAGE_RE = re.compile(r"^[A-Za-z0-9_./()'%-]+$")
VALID_ICON_PATH_RE = re.compile(
    r"^/commons/images/[A-Za-z0-9_./%-]+\.(png|jpg|jpeg|webp)$",
    re.IGNORECASE,
)
SRCSET_ENTRY_RE = re.compile(r"(\S+)\s+(\d+(?:\.\d+)?)x")
GAMES_PLAYED_RE = re.compile(r"(\d+)\s+games?\s+played", re.IGNORECASE)
WL_RE = re.compile(r"(\d+)\s*W\s*-\s*(\d+)\s*L", re.IGNORECASE)


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")
    return slug or "hero"


def _parse_int(text: str) -> int:
    cleaned = text.replace(",", "").strip()
    if not cleaned or cleaned == "-":
        return 0
    match = re.search(r"-?\d+", cleaned)
    return int(match.group(0)) if match else 0


def _parse_optional_pct(text: str) -> float | None:
    cleaned = text.replace("%", "").replace(",", "").strip()
    if not cleaned or cleaned == "-":
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_pct(text: str, default: float = 0.0) -> float:
    val = _parse_optional_pct(text)
    return default if val is None else val


def is_safe_icon_path(raw_path: str) -> bool:
    """Validate icon path strictly against SSRF and path traversal."""
    if not raw_path or len(raw_path) > 512:
        return False
    decoded = unquote(raw_path)
    for candidate in (raw_path, decoded):
        if any(bad in candidate for bad in ("..", "\\", "//", "\x00", "?", "#", "@")):
            return False
    if not VALID_ICON_PATH_RE.match(raw_path):
        return False
    if not VALID_ICON_PATH_RE.match(decoded):
        return False
    normalized = posixpath.normpath(decoded)
    return normalized.startswith("/commons/images/")


def _extract_icon_path(cell: Tag) -> str | None:
    img = cell.find("img")
    if img is None:
        return None
    chosen: str | None = None
    srcset = img.get("srcset")
    if isinstance(srcset, str) and srcset.strip():
        matches = SRCSET_ENTRY_RE.findall(srcset)
        if matches:
            best_url, _ = max(matches, key=lambda pair: float(pair[1]))
            chosen = best_url
    if not chosen:
        src = img.get("src")
        if isinstance(src, str) and src.strip():
            chosen = src.strip()
    if not chosen:
        return None

    if chosen.startswith("https://liquipedia.net/"):
        chosen = chosen[len("https://liquipedia.net") :]
    elif chosen.startswith("//liquipedia.net/"):
        chosen = chosen[len("//liquipedia.net") :]

    return chosen if is_safe_icon_path(chosen) else None


def normalize_liquipedia_page(input_str: str) -> tuple[str, str | None]:
    """Validate and normalize a stage key, page path, or Liquipedia URL.

    Returns (wiki_page, stage_key_or_none). Raises ValueError on invalid or unsafe input.
    """
    raw = (input_str or "").strip()
    if not raw or len(raw) > 512:
        raise ValueError("Liquipedia page or URL cannot be empty")

    if raw in AIC_2026_STAGES:
        return AIC_2026_STAGES[raw]["page"], raw

    if "://" in raw or raw.startswith("//"):
        parsed = urlparse(raw)
        if parsed.scheme != "https":
            raise ValueError("Only https://liquipedia.net URLs are allowed")
        if parsed.netloc.lower() != LIQUIPEDIA_HOST:
            raise ValueError("Only liquipedia.net/honorofkings URLs are allowed")
        if parsed.username or parsed.password or parsed.port is not None:
            raise ValueError("URL must not contain credentials or explicit ports")
        if parsed.query or parsed.fragment:
            raise ValueError("URL query parameters and fragments are not supported")
        path = unquote(parsed.path)
        if not path.startswith(HONOR_OF_KINGS_PREFIX):
            raise ValueError("URL must point under /honorofkings/")
        page = path[len(HONOR_OF_KINGS_PREFIX) :].strip("/")
    else:
        page = unquote(raw).strip("/")

    for candidate in (raw, page):
        if any(bad in candidate for bad in ("..", "\\", "\x00", "?", "#", "@")):
            raise ValueError("Invalid characters in Liquipedia page path")
    if "://" in page or ":" in page:
        raise ValueError("Invalid protocol or colon in Liquipedia page path")

    if "//" in page or not page or not VALID_PAGE_RE.match(page):
        raise ValueError("Malformed Liquipedia page path")

    norm = posixpath.normpath(page)
    if norm.startswith(("/", "..")):
        raise ValueError("Invalid normalized page path")

    if not norm.endswith("/Statistics"):
        norm = f"{norm}/Statistics"

    stage_key = None
    for key, info in AIC_2026_STAGES.items():
        if info["page"] == norm:
            stage_key = key
            break

    return norm, stage_key


def _parse_related_tables(
    details_cell: Tag | None,
) -> tuple[list[RelatedStat], list[RelatedStat], list[RelatedStat]]:
    if details_cell is None:
        return [], [], []

    played_by_teams: list[RelatedStat] = []
    played_with: list[RelatedStat] = []
    played_against: list[RelatedStat] = []

    for subtable in details_cell.find_all("table"):
        direct_trs = _direct_rows(subtable)
        if not direct_trs:
            continue
        heading_text = direct_trs[0].get_text(" ", strip=True).lower()
        target: list[RelatedStat] | None = None
        if "played by teams" in heading_text:
            target = played_by_teams
        elif "played with" in heading_text:
            target = played_with
        elif "played against" in heading_text:
            target = played_against
        if target is None:
            continue

        for tr in direct_trs[2:]:
            cells = tr.find_all("td", recursive=False)
            if len(cells) < 6:
                continue
            name = _extract_entity_name(cells[1])
            if not name:
                continue
            target.append(
                RelatedStat(
                    name=name,
                    games=_parse_int(cells[2].get_text(" ", strip=True)),
                    wins=_parse_int(cells[3].get_text(" ", strip=True)),
                    losses=_parse_int(cells[4].get_text(" ", strip=True)),
                    win_rate=_parse_pct(cells[5].get_text(" ", strip=True)),
                )
            )
            if len(target) >= 8:
                break

    return played_by_teams, played_with, played_against


def _extract_entity_name(cell: Tag) -> str:
    span = cell.find(attrs={"data-highlighting-class": True})
    if span and span.get("data-highlighting-class"):
        return str(span["data-highlighting-class"]).strip()
    for link in cell.find_all("a"):
        txt = link.get_text(" ", strip=True)
        if txt:
            return txt
        title = link.get("title")
        if isinstance(title, str) and title.strip():
            return title.strip()
    return cell.get_text(" ", strip=True).replace("\xa0", " ").strip()


def _extract_hero_identity(cell: Tag) -> tuple[str, str]:
    links = cell.find_all("a")
    name = ""
    href = ""
    for link in links:
        txt = link.get_text(" ", strip=True)
        if txt:
            name = txt
            href = str(link.get("href", ""))
            break
    if not name:
        for link in links:
            title = link.get("title")
            if isinstance(title, str) and title.strip():
                name = title.strip()
                href = str(link.get("href", ""))
                break
    if not name:
        name = cell.get_text(" ", strip=True).replace("\xa0", " ").strip()

    wiki_url = (
        f"https://{LIQUIPEDIA_HOST}{href}"
        if href.startswith("/")
        else f"https://{LIQUIPEDIA_HOST}{HONOR_OF_KINGS_PREFIX}{name.replace(' ', '_')}"
    )
    return name, wiki_url


def _direct_rows(table: Tag) -> list[Tag]:
    tbody = table.find("tbody", recursive=False)
    container = tbody if tbody is not None else table
    return container.find_all("tr", recursive=False)


def _parse_footer_totals(main_table: Tag | None) -> tuple[int, int, int, int, int]:
    if main_table is None:
        return 0, 0, 0, 0, 0

    direct_rows = _direct_rows(main_table)
    for tr in reversed(direct_rows):
        if "character-stats-row" in (tr.get("class") or []):
            continue
        row_text = tr.get_text(" ", strip=True)
        games_match = GAMES_PLAYED_RE.search(row_text)
        if not games_match:
            continue
        total_games = int(games_match.group(1))
        wl_matches = WL_RE.findall(row_text)
        blue_wins, blue_losses = (
            (int(wl_matches[0][0]), int(wl_matches[0][1]))
            if len(wl_matches) >= 1
            else (0, 0)
        )
        red_wins, red_losses = (
            (int(wl_matches[1][0]), int(wl_matches[1][1]))
            if len(wl_matches) >= 2
            else (0, 0)
        )
        return total_games, blue_wins, blue_losses, red_wins, red_losses

    return 0, 0, 0, 0, 0


def parse_statistics_html(
    html: str,
    page: str,
    title: str,
    revid: int | None = None,
    stage_key: str | None = None,
    fetched_at: str | None = None,
    source: str = "live",
) -> TournamentStats:
    """Parse Liquipedia Honor of Kings Statistics HTML into TournamentStats."""
    soup = BeautifulSoup(html, "lxml")
    hero_rows = soup.select("tr.character-stats-row")

    main_table: Tag | None = None
    if hero_rows:
        main_table = hero_rows[0].find_parent("table")
    else:
        for tbl in soup.find_all("table"):
            if GAMES_PLAYED_RE.search(tbl.get_text(" ", strip=True)):
                main_table = tbl
                break

    total_games, blue_wins, blue_losses, red_wins, red_losses = (
        _parse_footer_totals(main_table)
    )

    heroes: list[HeroStats] = []
    seen_slugs: dict[str, int] = {}

    for row in hero_rows:
        tds = row.find_all("td", recursive=False)
        if len(tds) < 19:
            continue

        name, wiki_url = _extract_hero_identity(tds[1])
        if not name:
            continue

        base_slug = _slugify(name)
        count = seen_slugs.get(base_slug, 0) + 1
        seen_slugs[base_slug] = count
        slug = base_slug if count == 1 else f"{base_slug}_{count}"

        details_cell = tds[19] if len(tds) >= 20 else None
        played_by_teams, played_with, played_against = _parse_related_tables(
            details_cell
        )

        heroes.append(
            HeroStats(
                rank=_parse_int(tds[0].get_text(" ", strip=True)),
                name=name,
                slug=slug,
                wiki_url=wiki_url,
                icon_path=_extract_icon_path(tds[1]),
                picks=_parse_int(tds[2].get_text(" ", strip=True)),
                wins=_parse_int(tds[3].get_text(" ", strip=True)),
                losses=_parse_int(tds[4].get_text(" ", strip=True)),
                win_rate=_parse_optional_pct(tds[5].get_text(" ", strip=True)),
                pick_rate=_parse_pct(tds[6].get_text(" ", strip=True)),
                blue_picks=_parse_int(tds[7].get_text(" ", strip=True)),
                blue_wins=_parse_int(tds[8].get_text(" ", strip=True)),
                blue_losses=_parse_int(tds[9].get_text(" ", strip=True)),
                blue_win_rate=_parse_optional_pct(
                    tds[10].get_text(" ", strip=True)
                ),
                red_picks=_parse_int(tds[11].get_text(" ", strip=True)),
                red_wins=_parse_int(tds[12].get_text(" ", strip=True)),
                red_losses=_parse_int(tds[13].get_text(" ", strip=True)),
                red_win_rate=_parse_optional_pct(
                    tds[14].get_text(" ", strip=True)
                ),
                bans=_parse_int(tds[15].get_text(" ", strip=True)),
                ban_rate=_parse_pct(tds[16].get_text(" ", strip=True)),
                presence=_parse_int(tds[17].get_text(" ", strip=True)),
                presence_rate=_parse_pct(tds[18].get_text(" ", strip=True)),
                played_by_teams=played_by_teams,
                played_with=played_with,
                played_against=played_against,
            )
        )

    if total_games == 0 and heroes:
        max_presence = max((h.presence for h in heroes), default=0)
        if max_presence > 0:
            # Estimate only if footer missing while presence_rate > 0
            for h in heroes:
                if h.presence > 0 and h.presence_rate > 0:
                    total_games = max(
                        1, round(h.presence * 100.0 / h.presence_rate)
                    )
                    break

    return TournamentStats(
        page=page,
        title=title or page,
        stage_key=stage_key,
        revid=revid,
        total_games=total_games,
        blue_wins=blue_wins,
        blue_losses=blue_losses,
        red_wins=red_wins,
        red_losses=red_losses,
        heroes=heroes,
        fetched_at=fetched_at
        or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        source=source,
        stale_warning=None,
    )
