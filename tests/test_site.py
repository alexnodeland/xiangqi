"""The website: every local file it references exists, and the download buttons name real release assets."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
ASSETS = (ROOT / "src" / "release_assets.txt").read_text(encoding="utf-8").split()


def pages():
    return sorted(DOCS.glob("*.html"))


def test_site_exists():
    assert (DOCS / "index.html").exists() and (DOCS / "guide.html").exists()


def test_local_references_exist():
    missing = []
    for page in pages():
        html = page.read_text(encoding="utf-8")
        for ref in re.findall(r'(?:src|href)="([^"#:]+)"', html):
            if ref.startswith(("http", "//", "mailto")) or ref.endswith("/") or "${" in ref:
                continue
            if not (page.parent / ref.split("?")[0]).exists():
                missing.append("%s -> %s" % (page.name, ref))
        for ref in re.findall(r'"((?:models|img|data)/[^"$]+)"', html):
            if not (page.parent / ref).exists():
                missing.append("%s -> %s" % (page.name, ref))
    assert not missing, missing


VERSION = re.search(r'^version = "([^"]+)"', (ROOT / "pyproject.toml").read_text(encoding="utf-8"), re.M).group(1)


def test_downloads_are_release_assets():
    html = (DOCS / "index.html").read_text(encoding="utf-8")
    linked = set(re.findall(r"releases/download/v[\w.]+/([\w.-]+)", html))
    if "releases/download/" in html:  # the buttons are built in JS from a list of file names
        linked |= set(re.findall(r'"(xiangqi-[\w.-]+\.(?:3mf|zip))"', html))
    assert linked, "no download buttons"
    assert linked <= set(ASSETS), "linked but not released: %s" % sorted(linked - set(ASSETS))


def test_release_links_carry_the_version():
    """A pre-release never answers /releases/latest, so every link names the tag: v + pyproject.toml's version."""
    for path in (DOCS / "index.html", DOCS / "guide.html", ROOT / "README.md"):
        text = path.read_text(encoding="utf-8")
        assert "releases/latest" not in text, "%s links /releases/latest" % path.name
        tags = set(re.findall(r"releases/(?:download|tag)/(v[\w.]+)", text))
        assert tags <= {"v" + VERSION}, "%s links %s, not v%s" % (path.name, sorted(tags), VERSION)


def test_readme_references_exist():
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    refs = set(re.findall(r"\]\(([^)#]+)\)", text)) | set(re.findall(r'src="([^"]+)"', text))
    missing = sorted(r for r in refs if not r.startswith("http") and not (ROOT / r).exists())
    assert not missing, missing


def test_site_data_matches_source():
    """docs/data/set.json is a copy for the website (src/site_assets.py); it must not drift from data/set.json."""
    assert (DOCS / "data" / "set.json").read_bytes() == (ROOT / "data" / "set.json").read_bytes()
