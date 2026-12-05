"""Play offline (Alex, 2026-12-04: "And yeah, offline play would be nice"): each language's service worker keeps the
files its Play loads (src/offline.py writes the list into docs/<language>/sw.js from src/sw.js). Here, a reading of each
Play of its own (not src/offline.py's): every file the page links, every module its scripts import or start, every file
they fetch, every face of its fonts and every icon must be on its worker's list; nothing on the list may be missing from
docs/ or differ from its hash; and the worker's build must follow the files. tests/offline.test.mjs runs the worker,
`just offline-check` the whole in a browser."""

import hashlib
import json
import re
import sys
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
LANGS = ["", "zh-hant", "zh-hans", "yue"]
SITE = "https://x.test/"
sys.path.insert(0, str(ROOT / "src"))


def site_of(d):
    src = (DOCS / d / "sw.js").read_text(encoding="utf-8")
    return json.loads(re.search(r"^const SITE = (\{.*?\});$", src, re.S | re.M).group(1))


def listed(d):
    """The worker's files, each by its address on the site (its path from the root and query)."""
    here = SITE + (d + "/" if d else "")
    return {urljoin(here, u)[len(SITE):]: (rev, stamped) for u, rev, stamped in site_of(d)["files"]}


def bare(p):
    return p.split("?")[0].split("#")[0]


def page_refs(html, url):
    """What a page fetches as it loads, read from its markup: links, scripts, <use> sheets, the fonts its inline script
    preloads and its inline <style> declares."""
    found = [re.search(r'href="([^"]+)"', tag).group(1) for tag in re.findall(r"<link [^>]*>", html)
             if 'href="' in tag and 'rel="alternate"' not in tag]
    found += re.findall(r'<script[^>]* src="([^"]+)"', html)
    found += re.findall(r'<use [^>]*href="([^"#]+)', html)
    found += re.findall(r'"((?:\.\./)?fonts/first/[^"]+\.woff2\?v=[0-9a-f]+)"', html)
    found += re.findall(r'url\(((?:\.\./)?fonts/[^)]+)\)', html)
    return {urljoin(url, f)[len(SITE):] for f in found if urljoin(url, f).startswith(SITE)}


def module_closure(start):
    """Every module the scripts import (statically or by import()) or start as a worker, read from their text."""
    out, todo = set(), list(start)
    while todo:
        p = todo.pop()
        if p in out or not p.endswith(".js") and ".js?" not in p or bare(p) == "js/renders.js":
            continue  # (renders.js: terms.js imports it only on a page that marks a picture, below)
        out.add(p)
        text = (DOCS / bare(p)).read_text(encoding="utf-8")
        for m in re.findall(r'(?:from |import\(|new URL\()"(\./[\w.-]+\.js\?v=[0-9a-f]+)"', text):
            todo.append(urljoin(SITE + p, m)[len(SITE):])
    return out


def test_every_file_each_play_loads_is_on_its_workers_list():
    for d in LANGS:
        url = SITE + (d + "/" if d else "") + "play.html"
        html = (DOCS / d / "play.html").read_text(encoding="utf-8")
        mine = listed(d)
        want = page_refs(html, url)
        want |= module_closure({p for p in want if bare(p).endswith(".js")})
        sheet = next(p for p in want if re.match(r"fonts/[\w-]+\.css", p))
        want |= {urljoin(SITE + sheet, f)[len(SITE):]
                 for f in re.findall(r"url\(([^)]+)\)", (DOCS / bare(sheet)).read_text(encoding="utf-8"))}
        manifest = json.loads((DOCS / d / "play.webmanifest").read_text(encoding="utf-8"))
        want |= {urljoin(url, i["src"])[len(SITE):] for i in manifest["icons"]}
        # the engine (play-worker.js loads XQWLight by importScripts), the data its scripts fetch, the Hear clips
        vendor = sorted(p.name for p in (DOCS / "vendor").glob("xqwlight-*"))
        assert len(vendor) == 1
        want |= {"vendor/%s/%s" % (vendor[0], f) for f in ("position.js", "search.js", "book.js")}
        want |= {"data/" + f for f in ("set.json", "move-guide.json", "studio.json", "bambu-pla.json", "audio.json",
                                       "say.json")}
        clips = json.loads((DOCS / "data" / "audio.json").read_text(encoding="utf-8"))["yue"].values()
        want |= {c[k] for c in clips if c.get("use") for k in ("ogg", "mp3")}
        # every set's sheet of 2D tops (js/piece.js SHEETS: the reader's design picks one), the board's face, the forms
        piece = (DOCS / "js" / "piece.js").read_text(encoding="utf-8")
        want |= set(re.findall(r"\$\{ROOT\}(data/tops[\w-]*\.svg\?v=[0-9a-f]+)", piece))
        # the board's face in each script the reader may choose (js/try-moves.js SCRIPT_SHEETS), and the default
        tries = (DOCS / "js" / "try-moves.js").read_text(encoding="utf-8")
        want |= set(re.findall(r"\$\{ROOT\}(data/board-face[\w-]*\.svg\?v=[0-9a-f]+)", tries))
        assert len([p for p in want if p.startswith("data/board-face")]) >= 4
        charcard = (DOCS / "js" / "charcard.js").read_text(encoding="utf-8")
        want |= set(re.findall(r'"(data/forms\.svg\?v=[0-9a-f]+)"', charcard))
        want |= {d and d + "/play.html" or "play.html", (d + "/" if d else "") + "offline.html",
                 (d + "/" if d else "") + "play.webmanifest"}
        missing = sorted(p for p in want if p not in mine and not p.startswith("models/"))
        assert not missing, "%s: Play loads these, its worker doesn't keep them: %s" % (d or "en", missing)
        assert any(p.startswith("js/play3d.js?v=") for p in mine), "the 3D board's own code (its models once seen)"


def test_nothing_listed_is_missing_or_another_file_and_a_stamp_is_its_hash():
    for d in LANGS:
        for p, (rev, stamped) in listed(d).items():
            f = DOCS / bare(p)
            assert f.is_file(), "%s: %s isn't in docs/ (a 404 would fail the install)" % (d or "en", p)
            assert hashlib.sha256(f.read_bytes()).hexdigest()[:10] == rev, p
            v = re.search(r"[?&]v=([0-9a-f]+)", p)
            assert stamped == (1 if v or p.startswith("vendor/") else 0), p
            if v:
                assert v.group(1) == rev, "%s: its stamp is its hash" % p
        # nothing Play never loads: no other page, no other page's scripts, no media, no Blender stills, no 3MF
        for p in listed(d):
            assert not re.match(r"(media|renders|print|models|img/(story|obj|lineage|anatomy|tops)/)", p), p
            assert not re.search(r"\.(mp4|webm|3mf|glb|jpg)$", bare(p)), p
            assert bare(p).split("/")[-1] not in ("renders.js", "loops.js", "story.js", "build.js", "studio.js",
                                                  "index.html", "guide.html", "studio.html", "print.html"), p


def test_the_3d_board_is_kept_once_seen_its_models_the_ones_play_loads():
    play3d = (DOCS / "js" / "play3d.js").read_text(encoding="utf-8")
    kinds = json.loads(re.search(r"const KINDS = (\[[^\]]*\]);", play3d).group(1))
    model = dict(re.findall(r"(\w+): \"(\w+)\"", re.search(r"const MODEL = \{([^}]*)\}", play3d).group(1)))
    names = ["board"] + ["%s-%s" % (s, model.get(k, k)) for s in ("red", "black") for k in kinds]
    cdn = json.loads(re.search(r'<script type="importmap">(.*?)</script>', (DOCS / "play.html").read_text(
        encoding="utf-8")).group(1))["imports"]
    draco = re.search(r'const DRACO = "([^"]+)"', play3d).group(1)
    for d in LANGS:
        site = site_of(d)
        here = SITE + (d + "/" if d else "")
        runtime = {urljoin(here, u)[len(SITE):]: rev for u, rev in site["runtime"]}
        assert [p for p in runtime if p.endswith(".glb")] == ["models/%s.glb" % n for n in names]
        forms = {f.name for f in (DOCS / "models" / "tops").glob("*.json")}
        assert {bare(p)[len("models/tops/"):] for p in runtime if p.startswith("models/tops/")} == forms
        # the board's face in a chosen script (js/script3d.js), at the address studio.json stamps it with
        studio = json.loads((DOCS / "data" / "studio.json").read_text(encoding="utf-8"))
        boards = {"models/script/%s.json?v=%s" % (f, v) for f, v in studio["scripts"]["files"].items()
                  if f.endswith("-board")}
        assert boards and boards == {p for p in runtime if p.startswith("models/script/")}
        for p, rev in runtime.items():
            assert hashlib.sha256((DOCS / bare(p)).read_bytes()).hexdigest()[:10] == rev, p
        # three.js's pinned release, as the import map and the decoder name it
        assert site["cdn"] == ["https://cdn.jsdelivr.net/npm/three@0.170.0/"]
        assert all(u.startswith(site["cdn"][0]) for u in [*cdn.values(), draco])
    # sizes, as the report gives them: too heavy to fetch for every reader of Play
    glb = sum((DOCS / "models" / ("%s.glb" % n)).stat().st_size for n in names)
    assert 5e6 < glb < 8e6, glb


def test_each_worker_is_beside_its_play_its_scope_the_apps():
    for d in LANGS:
        assert (DOCS / d / "sw.js").is_file() and (DOCS / d / "play.html").is_file()
        manifest = json.loads((DOCS / d / "play.webmanifest").read_text(encoding="utf-8"))
        assert manifest["scope"] == "./", "the app's scope is the worker's directory, the language's"
    offline = (DOCS / "js" / "offline.js").read_text(encoding="utf-8")
    assert 'SW.register("sw.js")' in offline, "registered beside the page, so its scope is the page's directory"


def test_the_build_follows_its_files_and_the_check_holds_it():
    """A change to any file Play keeps (a stamped one, an unstamped one) is a new build, a new worker; the build is
    written by src/i18n.py, so `just i18n-check` fails a worker that isn't the files' (tests/test_site.py runs it)."""
    import offline
    outputs = {}
    template = (ROOT / "src" / "sw.js").read_text(encoding="utf-8")
    base = offline.worker(offline.build_site(str(DOCS), outputs, "", ["zh-hans", "zh-hant", "yue"]), template)
    assert base == (DOCS / "sw.js").read_text(encoding="utf-8"), "docs/sw.js is this build's: run `just i18n`"
    build = re.search(r'"build": "([0-9a-f]{10})"', base).group(1)
    for f in ("data/set.json", "css/play.css", "vendor/xqwlight-6221733/book.js", "fonts/kai-en-400.woff2"):
        changed = {str(DOCS / f): (DOCS / f).read_bytes() + b"\n"}
        other = offline.worker(offline.build_site(str(DOCS), changed, "", ["zh-hans", "zh-hant", "yue"]), template)
        assert re.search(r'"build": "([0-9a-f]{10})"', other).group(1) != build, f
    # and src/sw.js itself
    assert re.search(r'"build": "([0-9a-f]{10})"', offline.worker(offline.build_site(
        str(DOCS), {}, "", ["zh-hans", "zh-hant", "yue"]), template + "\n")).group(1) != build


def test_the_offline_page_in_each_language():
    words = {"": ("This page needs a connection.", "Back to Play", "en"),
             "zh-hant": ("這一頁要上網才能打開。", "回到下棋", "zh-Hant"),
             "zh-hans": ("这一页要上网才能打开。", "回到下棋", "zh-Hans"),
             "yue": ("呢一頁要上網先開到。", "返去捉棋", "yue-Hant")}
    import i18n
    for d, (h1, back, tag) in words.items():
        html = (DOCS / d / "offline.html").read_text(encoding="utf-8")
        assert re.search(r'<html[^>]* lang="%s"' % tag, html)
        assert "<h1>%s</h1>" % h1 in html and ">%s</a>" % back in html and 'href="play.html"' in html, d
        # served at any address in its worker's scope: its base is its own directory, so its links and files resolve
        assert re.search(r'<base href="/%s"/?>' % (d + "/" if d else ""), html), d
        assert re.search(r'<meta (content="noindex" name="robots"|name="robots" content="noindex")/?>', html), d
        assert 'id="offline-again"' in html and "js/offline.js?v=" in html, d
    budget = (ROOT / "src" / "perf_budget.py").read_text(encoding="utf-8")
    assert set(i18n.UNMEASURED) == {"offline.html"} and 'UNMEASURED = {"offline.html"}' in budget


def test_play_marks_no_render_so_the_renders_loader_never_loads_there():
    """src/offline.py NEVER leaves js/renders.js out: terms.js imports it only on a page that marks one."""
    terms = (DOCS / "js" / "terms.js").read_text(encoding="utf-8")
    assert 'if (!document.querySelector("[data-render]")) return;' in terms
    for d in LANGS:
        assert "data-render" not in (DOCS / d / "play.html").read_text(encoding="utf-8")
