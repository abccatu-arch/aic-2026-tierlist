"""Unit tests for the Liquipedia HTML parser and URL normalizer."""

from pathlib import Path
import pytest

from backend.parser import (
    is_safe_icon_path,
    normalize_liquipedia_page,
    parse_statistics_html,
)

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "sample_stats.html"


def test_parse_statistics_html_extracts_heroes_nested_tables_and_footer() -> None:
    html = FIXTURE_PATH.read_text(encoding="utf-8")
    stats = parse_statistics_html(
        html=html,
        page="Arena_of_Valor_International_Championship/2026/Statistics",
        title="AIC 2026 Statistics",
        revid=396128,
        stage_key="main_event",
    )

    assert stats.total_games == 42
    assert stats.blue_wins == 19
    assert stats.blue_losses == 23
    assert stats.red_wins == 23
    assert stats.red_losses == 19
    assert len(stats.heroes) == 3

    evita = stats.heroes[0]
    assert evita.name == "Evita"
    assert evita.slug == "evita"
    assert evita.picks == 24
    assert evita.wins == 11
    assert evita.losses == 13
    assert evita.win_rate == 45.83
    assert evita.pick_rate == 57.14
    assert evita.blue_picks == 13
    assert evita.red_picks == 11
    assert evita.bans == 4
    assert evita.presence == 28
    assert evita.presence_rate == 66.67
    # Selects highest density (2x) from srcset
    assert (
        evita.icon_path
        == "/commons/images/thumb/c/c4/Evita_Hero_Icon.jpg/50px-Evita_Hero_Icon.jpg"
    )
    assert len(evita.played_by_teams) == 1
    assert evita.played_by_teams[0].name == "ANK Gaming"
    assert len(evita.played_with) == 1
    assert evita.played_with[0].name == "Fennik"
    assert len(evita.played_against) == 1
    assert evita.played_against[0].name == "Baldum"

    loong = stats.heroes[1]
    assert loong.name == "Loong"
    assert loong.picks == 0
    assert loong.win_rate is None
    assert loong.blue_win_rate is None
    assert loong.bans == 30
    assert loong.presence == 30

    xeniel = stats.heroes[2]
    assert xeniel.name == "Xeniel"
    assert xeniel.picks == 1
    assert xeniel.win_rate == 100.0
    assert len(xeniel.played_against) == 1


def test_parse_empty_tournament_zero_games() -> None:
    empty_html = """
    <table class="wikitable">
      <tbody>
        <tr><th>Hero</th></tr>
        <tr><td>0 games played</td></tr>
      </tbody>
    </table>
    """
    stats = parse_statistics_html(
        html=empty_html,
        page="Arena_of_Valor_International_Championship/2026/Playoffs/Statistics",
        title="Playoffs Statistics",
    )
    assert stats.total_games == 0
    assert stats.heroes == []


def test_normalize_liquipedia_page_valid_cases() -> None:
    page, key = normalize_liquipedia_page("main_event")
    assert page == "Arena_of_Valor_International_Championship/2026/Statistics"
    assert key == "main_event"

    page2, key2 = normalize_liquipedia_page(
        "https://liquipedia.net/honorofkings/Arena_of_Valor_International_Championship/2026"
    )
    assert page2 == "Arena_of_Valor_International_Championship/2026/Statistics"
    assert key2 == "main_event"

    page3, key3 = normalize_liquipedia_page(
        "https://liquipedia.net/honorofkings/Arena_of_Valor_International_Championship/2026/Swiss_Stage/Statistics"
    )
    assert (
        page3
        == "Arena_of_Valor_International_Championship/2026/Swiss_Stage/Statistics"
    )
    assert key3 == "swiss_stage"


@pytest.mark.parametrize(
    "bad_input",
    [
        "",
        "http://liquipedia.net/honorofkings/AIC",
        "https://liquipedia.net.evil.com/honorofkings/AIC",
        "https://example.com/honorofkings/AIC",
        "https://liquipedia.net/dota2/TI",
        "https://liquipedia.net/honorofkings/AIC?foo=bar",
        "https://user:pass@liquipedia.net/honorofkings/AIC",
        "../../etc/passwd",
        "%2e%2e/%2e%2e/secret",
        "Arena\\2026",
    ],
)
def test_normalize_liquipedia_page_rejects_unsafe_inputs(bad_input: str) -> None:
    with pytest.raises(ValueError):
        normalize_liquipedia_page(bad_input)


@pytest.mark.parametrize(
    "bad_icon",
    [
        "",
        "/commons/images/../../etc/passwd.png",
        "/commons/images/%2e%2e/%2e%2e/secret.png",
        "/commons/images/hero.svg",
        "https://evil.com/commons/images/hero.png",
        "//evil.com/commons/images/hero.png",
        "/commons/images/hero.png?x=1",
        "/commons/images/hero.png#frag",
    ],
)
def test_is_safe_icon_path_rejects_unsafe(bad_icon: str) -> None:
    assert is_safe_icon_path(bad_icon) is False
