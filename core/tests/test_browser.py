import pytest

from kova_core import browser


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
