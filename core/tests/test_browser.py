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
