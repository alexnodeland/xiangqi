"""The cards' recordings (data/audio.json, src/audio.py): each a CC0 Lingua Libre file from Wikimedia Commons, bundled
small in two formats, credited on the Sources page, in the reading the site shows, and kept off the cards until it has
been heard."""

import importlib.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
MANIFEST = json.loads((ROOT / "data" / "audio.json").read_text(encoding="utf-8"))
DATA = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))


def audio():
    spec = importlib.util.spec_from_file_location("audio", ROOT / "src" / "audio.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def shown():
    """Every Cantonese word the cards show with its Jyutping: the pieces' characters, the glossary's words, the table
    talk's Cantonese, the marks."""
    out = {}
    for p in DATA["pieces"]:
        for side in ("red", "black"):
            out.setdefault(p[side]["trad"], set()).add(p[side]["jyutping"])
    for g in DATA["glossary"]:
        if "trad" in g:
            out.setdefault(g["trad"], set()).add(" ".join(g["jyutping"]))
    for t in DATA["talk"]:
        out.setdefault(t["cantonese"][0], set()).add(t["cantonese"][1])
    for m in DATA["site_marks"]:
        if m["jyutping"]:
            out.setdefault(m["text"], set()).add(" ".join(m["jyutping"]))
    return out


def test_each_recording_is_cc0_from_commons_and_reads_as_the_site_does():
    words = shown()
    seen = set()
    for e in MANIFEST["yue"]:
        assert e["word"] not in seen, e["word"]
        seen.add(e["word"])
        assert e["license"] == "CC0" and e["speaker"] == "Luilui6666" and e["project"] == "Lingua Libre", e
        assert e["url"].startswith("https://upload.wikimedia.org/wikipedia/commons/"), e["url"]
        page = "https://commons.wikimedia.org/wiki/File:LL-Q9186_(yue)-Luilui6666-"
        assert e["commons"].startswith(page), e["commons"]
        assert re.fullmatch(r"[0-9a-f]{40}", e["sha1"]) and 10_000 < e["bytes"] < 400_000, e
        assert e["risk"] in ("low", "check") and e["verified"] in (True, False, None), e
        # the reading the clip is expected to carry is one the site shows for the word
        assert e["jyutping"] in words.get(e["word"], set()), (e["word"], e["jyutping"], words.get(e["word"]))


def test_the_files_are_bundled_small_and_the_site_copy_is_the_manifests():
    a = audio()
    site = json.loads((DOCS / "data" / "audio.json").read_text(encoding="utf-8"))
    assert site == a.site(MANIFEST), "docs/data/audio.json is stale: run just audio"
    for word, c in site["yue"].items():
        for f in (c["ogg"], c["mp3"]):
            path = DOCS / f
            assert path.exists(), f
            assert 1_000 < path.stat().st_size < 40_000, (f, path.stat().st_size)  # a word, not a broadcast
        # a clip plays only once it has been checked by ear, and says who heard it
        e = next(x for x in MANIFEST["yue"] if x["word"] == word)
        assert c["use"] == (e["verified"] is True), word
        assert e["verified"] is not True or e.get("heard"), word
    assert sorted(p.name for p in (DOCS / "audio" / "yue").iterdir()) == sorted(
        Path(c[k]).name for c in site["yue"].values() for k in ("ogg", "mp3")), "only the manifest's files"


def test_each_recording_is_credited_on_the_sources_page():
    for d in ("", "zh-hant/", "zh-hans/", "yue/"):
        html = (DOCS / d / "sources.html").read_text(encoding="utf-8")
        assert 'id="src-recordings"' in html, d
        for e in MANIFEST["yue"]:
            name = "-".join("%x" % ord(c) for c in e["word"])
            assert 'id="src-recordings-%s"' % name in html, (d, e["word"])
            assert e["commons"].replace("&", "&amp;") in html, (d, e["word"])
