import base64

import pytest

from kova_core import browser, chats


def test_browser_rejects_private_and_loopback_urls() -> None:
    for url in (
        "http://127.0.0.1:8765/health",
        "http://localhost:8765/",
        "http://10.0.0.1/",
        "file:///C:/Windows/win.ini",
    ):
        with pytest.raises(browser.BrowserError):
            browser._validate_url(url)


def test_browser_context_text_contains_page_facts() -> None:
    text = browser.context_text(
        {
            "url": "https://example.com/product",
            "title": "Product",
            "text": "Size: 70 cm\nColor: beige",
            "links": ["https://example.com/catalog"],
        }
    )
    assert "example.com/product" in text
    assert "Size: 70 cm" in text
    assert "https://example.com/catalog" in text


def test_saved_attachments_keep_only_http_source_urls(tmp_path) -> None:
    payload = base64.b64encode(b"page text").decode("ascii")
    rows = chats.save_attachments(
        tmp_path,
        "chat_1",
        [
            {
                "name": "Web: Example.md",
                "mime": "text/markdown",
                "data": payload,
                "source_url": "https://example.com/product",
            },
            {
                "name": "Web: bad.md",
                "mime": "text/markdown",
                "data": payload,
                "source_url": "file:///C:/Windows/win.ini",
            },
        ],
    )
    assert rows[0]["source_url"] == "https://example.com/product"
    assert rows[1]["source_url"] == ""


def test_research_prompt_strips_command_and_urls() -> None:
    prompt = chats._research_prompt(
        "/research https://example.com https://example.org сравнить цены"
    )
    assert prompt == "сравнить цены"
    assert chats._research_prompt("/research https://example.com").startswith(
        "Исследуй приложенные страницы"
    )


def test_browser_attachments_builds_research_dossier(tmp_path, monkeypatch) -> None:
    from pathlib import Path

    from kova_core import browser

    monkeypatch.setattr(browser, "browser_path", lambda: Path("chrome.exe"))
    monkeypatch.setattr(
        browser,
        "research",
        lambda **_: {
            "query": "steam deck competitors",
            "engine": "duckduckgo",
            "search_url": "https://html.duckduckgo.com/html/?q=steam+deck",
            "results": [
                {"title": "Alternatives", "url": "https://example.com/alternatives"}
            ],
            "pages": [
                {
                    "url": "https://example.com/alternatives",
                    "title": "Alternatives",
                    "text": "Steam Deck alternatives",
                    "links": ["https://example.com/b"],
                    "screenshot": b"png",
                }
            ],
            "error": "",
        },
    )
    rows = chats._browser_attachments("/research steam deck competitors")
    names = [row["name"] for row in rows]
    assert "Web research: steam deck competitors" in names
    assert "Web: Alternatives" in names
    assert any(row["mime"] == "image/png" for row in rows)
    page = next(row for row in rows if row["name"] == "Web: Alternatives")
    assert page["source_url"] == "https://example.com/alternatives"


def test_research_context_lists_pages_and_errors() -> None:
    text = browser.research_context(
        {
            "query": "coffee",
            "engine": "duckduckgo",
            "search_url": "https://duckduckgo.com/?q=coffee",
            "results": [{"title": "A", "url": "https://a.example"}],
            "pages": [
                {"url": "https://a.example", "title": "A", "text": "", "error": ""},
                {"url": "https://b.example", "title": "B", "error": "timeout"},
            ],
            "error": "",
        }
    )
    assert "coffee" in text
    assert "https://a.example" in text
    assert "timeout" in text


def test_host_allowlist_matches_subdomains(monkeypatch) -> None:
    monkeypatch.setenv("KOVA_BROWSER_ALLOW_HOSTS", "example.com")
    assert browser.host_allowed("www.example.com")
    assert browser.host_allowed("example.com")
    assert not browser.host_allowed("other.com")


def test_research_rejects_private_urls() -> None:
    data = browser.research(urls=["http://127.0.0.1:8765/"], max_pages=1)
    assert "приватные" in data["error"]


def test_research_forwards_quoted_click_targets(monkeypatch) -> None:
    from pathlib import Path

    from kova_core import browser

    captured: dict[str, object] = {}

    def fake_research(**kwargs):
        captured.update(kwargs)
        return {
            "query": "",
            "engine": "",
            "search_url": "",
            "results": [],
            "pages": [],
            "error": "",
        }

    monkeypatch.setattr(browser, "browser_path", lambda: Path("chrome.exe"))
    monkeypatch.setattr(browser, "research", fake_research)
    chats._browser_attachments(
        "/research https://example.com нажми на кнопку «Pricing»"
    )
    assert captured["urls"] == ["https://example.com"]
    assert captured["click_texts"] == ["Pricing"]
