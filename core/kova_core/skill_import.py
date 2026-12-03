"""Import a text skill from any public http(s) URL.

The importer never executes downloaded code. It fetches markdown/text or reads a
rendered page, detects a license when possible, and saves the skill only after an
explicit confirmation.
"""
from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

import requests

from . import browser, skills

MAX_IMPORT_CHARS = 100_000
LICENSES = [
    ("MIT", ("mit license", "permission is hereby granted, free of charge")),
    ("Apache-2.0", ("apache license", "version 2.0, january 2004")),
    ("GPL-3.0", ("gnu general public license", "version 3")),
    ("GPL-2.0", ("gnu general public license", "version 2")),
    ("BSD-3-Clause", ("redistribution and use in source and binary forms", "neither the name")),
    ("BSD-2-Clause", ("redistribution and use in source and binary forms",)),
    ("MPL-2.0", ("mozilla public license", "2.0")),
    ("CC0-1.0", ("cc0 1.0", "public domain")),
    ("CC-BY-4.0", ("creative commons attribution 4.0",)),
    ("Unlicense", ("this is free and unencumbered software",)),
]


def _fetch(url: str) -> tuple[str, str]:
    target = browser._validate_url(url)
    path = urlparse(target).path.lower()
    if path.endswith((".md", ".markdown", ".txt")) or "/raw/" in target:
        try:
            response = requests.get(
                target,
                timeout=25,
                headers={"User-Agent": browser.USER_AGENT},
            )
            if response.ok and response.text.strip():
                text = response.text[:MAX_IMPORT_CHARS]
                title = _title_from_text(text) or _path_name(target)
                return title, text
        except requests.RequestException:
            pass
    page = browser.open_page(target, timeout=40, screenshot=False)
    title = str(page.get("title") or "").strip()
    if title.startswith(("http://", "https://")):
        title = ""
    text = str(page.get("text") or "").strip()[:MAX_IMPORT_CHARS]
    if not text:
        raise ValueError("На странице не найден текст скилла")
    return title or _title_from_text(text) or _path_name(target), text


def _path_name(url: str) -> str:
    parts = [item for item in urlparse(url).path.split("/") if item]
    if not parts:
        return "imported-skill"
    name = parts[-1]
    if name.lower() in {"readme.md", "readme", "skill.md", "index.md", "index.html"} and len(parts) > 1:
        name = parts[-2]
        if name.lower() in {"master", "main"} and len(parts) > 2:
            name = parts[-3]
    return name.rsplit(".", 1)[0][:80] or "imported-skill"


def _title_from_text(text: str) -> str:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    for value in lines:
        if value.startswith("#"):
            return value.lstrip("#").strip()[:80]
    for value in lines:
        if value.startswith(("![", "[", "<", "http", "```")):
            continue
        return value[:80]
    return ""


def _detect_license(text: str) -> str:
    lowered = text.lower()
    if "mit license" in lowered or "permission is hereby granted, free of charge" in lowered:
        return "MIT"
    if "apache license" in lowered and "2.0" in lowered:
        return "Apache-2.0"
    if "gnu general public license" in lowered:
        if "version 3" in lowered:
            return "GPL-3.0"
        if "version 2" in lowered:
            return "GPL-2.0"
    if "redistribution and use in source and binary forms" in lowered:
        return "BSD-3-Clause" if "neither the name" in lowered else "BSD-2-Clause"
    if "mozilla public license" in lowered and "2.0" in lowered:
        return "MPL-2.0"
    if "cc0 1.0" in lowered or "public domain" in lowered:
        return "CC0-1.0"
    if "creative commons attribution 4.0" in lowered:
        return "CC-BY-4.0"
    if "this is free and unencumbered software" in lowered:
        return "Unlicense"
    return ""


def _clean_name(value: str) -> str:
    text = re.sub(r"[\r\n\t]+", " ", value).strip()
    text = re.sub(r"[^\w .\-()/]+", "", text, flags=re.UNICODE)
    return text[:80].strip() or "imported-skill"


def preview(url: str) -> dict[str, Any]:
    title, content = _fetch(url)
    name = _clean_name(title)
    license_name = _detect_license(content)
    description = ""
    for line in content.splitlines():
        value = line.strip()
        if not value or value.startswith("#"):
            continue
        description = value[:300]
        break
    warnings: list[str] = []
    if not license_name:
        warnings.append("Лицензия не найдена в тексте. Проверь её перед импортом.")
    if len(content) >= MAX_IMPORT_CHARS:
        warnings.append("Текст обрезан до 100 000 символов.")
    return {
        "url": url,
        "name": name,
        "description": description,
        "license": license_name,
        "warnings": warnings,
        "content_preview": content[:4000],
        "chars": len(content),
    }


def import_skill(url: str, name: str = "", confirm: bool = False) -> dict[str, Any]:
    if not confirm:
        raise ValueError("Импорт требует подтверждения")
    title, content = _fetch(url)
    chosen = _clean_name(name or title)
    license_name = _detect_license(content) or "unknown"
    description = f"Imported from {url}. License: {license_name}."
    return skills.create_skill(
        {
            "name": chosen,
            "description": description[:500],
            "category": "general",
            "content": content,
            "locked": False,
        }
    )
