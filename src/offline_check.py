# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0", "pillow"]
# ///
"""Play offline, in a browser (Alex, 2026-12-04: "And yeah, offline play would be nice"). Each language's Play is loaded
once online, as the app from the Home Screen opens it (play.html?full), with a design saved in two of them; a game is
played against the engine, a hint asked, the menu and the look opened, and in two languages the 3D board seen. Every
file that session asked for must be one its worker keeps (its list, or the 3D board's once seen). Then the line is cut:
the browser's own switch (context.set_offline) and the server's (it answers nothing, and counts what reaches it). Play
is loaded again from the worker alone: the game kept goes on, a hint and a move against the engine, the menu, the 3D
board where it was seen, a Hear clip's range, every font in; a link to a page the worker hasn't kept shows the offline
page in that language, and Back to Play is Play again; no request fails but the browser's own look for a new worker; the
offline page is never wider than the window, from 320 to 1440. A
first visit with 3D already chosen hands what it loaded before the worker was there to it, so offline is 3D too. Then a
deploy, built by src/i18n.py from a copy with a stamped file changed (play.css) and an unstamped one (move-guide.json):
- before a game: coming back to the page loads the new build, and its worker takes over (the old cache gone, the
  stand-ins' and renders' caches kept); offline, the new build plays;
- the next launch inside the 10 minutes the HTTP cache keeps the old page (max-age=600): the new build all the same
  (Chromium: the old page shown still in the HTTP cache first);
- a plain launch while the new worker still installs (a file of its list held back 3 s): the new build, and its worker
  takes over once installed, without a reload;
- mid-game: coming back doesn't reload (the game goes on, the old build's worker stays); a new tab at the same address
  (the next launch) is the new build, whose worker waits while the old game's page is open; once that page is closed,
  the new build's worker takes over at the next look, without a reload, and the old cache is gone; offline, the new
  build plays.

    just offline-check                  # Chromium
    just offline-check --engine webkit
    just offline-check --frames DIR     # and checkpoint frames (Play offline, the offline page, light and dark)

It serves docs/ itself as GitHub Pages does (gzip, max-age=600; no-store for each language's launch, as after those
10 minutes, so nothing offline comes from the browser's HTTP cache), and needs Playwright's browsers and, for the 3D
board, jsDelivr. Not part of `just check`: CI has no browser. tests/offline.test.mjs and tests/test_offline.py hold
the worker and its list in `just check`.
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from perf_budget import Pages, Server  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
LANGS = ["", "zh-hant", "zh-hans", "yue"]
TAGS = {"": "en", "zh-hant": "zh-Hant", "zh-hans": "zh-Hans", "yue": "yue-Hant"}
WORDS = {"": "This page needs a connection.", "zh-hant": "這一頁要上網才能打開。", "zh-hans": "这一页要上网才能打开。",
         "yue": "呢一頁要上網先開到。"}
INK = "d=1&board=11101.11100.10101&red=13500.11100.10200&black=13500.11101.11100&tops=modern"  # Ink and jade, Modern
DESIGNS = {"zh-hant": INK + "&script=hans", "yue": INK + "&script=yue"}  # (the board's script: its own face's sheet)
SEE_3D = {"", "yue"}
TURN = """() => {
  const f = document.querySelector('#field'), h = document.querySelector('#hint');
  return document.querySelector('#game').classList.contains('on') && f.getAttribute('aria-busy') !== 'true'
    && !h.disabled;
}"""
MOVES = "() => { try { return JSON.parse(sessionStorage.getItem('xq-play-game')).moves.length }" \
        " catch (e) { return 0 } }"
GAME = "() => sessionStorage.getItem('xq-play-game')"
# coming back to the page: hidden, then shown (an app from the Home Screen brought back, a tab shown again)
BACK = """() => { const set = v => {
  Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
  document.dispatchEvent(new Event('visibilitychange')); }; set('hidden'); set('visible'); }"""
CACHES = "async p => (await caches.keys()).filter(k => k.startsWith(p)).sort()"
ALL_CACHES = "async () => (await caches.keys()).sort()"
KEPT = """async ([prefix, n]) => { const k = (await caches.keys()).find(k => k.startsWith(prefix));
  return !!k && (await (await caches.open(k)).keys()).length >= n }"""
SEEN_3D = "async k => (await (await caches.open(k)).keys()).filter(r => /\\.glb$|cdn\\.jsdelivr/.test(r.url)).length"
# every 3D file the page loaded (its models, three.js, the decoder), kept
SEEN_ALL = """async k => { if (!(await caches.has(k))) return false;
  const kept = new Set((await (await caches.open(k)).keys()).map(r => r.url));
  const want = performance.getEntriesByType('resource').map(e => e.name).filter(u => /\\.glb$|cdn\\.jsdelivr/.test(u));
  return want.length >= 18 && want.every(u => kept.has(u)) }"""
HAS_3D = "() => [...document.querySelectorAll('*')].some(e => e.view3d)" \
         " || !document.getElementById('style-note').hidden"
NOTE = "() => { const n = document.getElementById('style-note'); return n.hidden ? '' : n.textContent }"
TO = "() => document.querySelector('button[data-style=\"%s\"]').click()"
LINKS = "css => !!document.querySelector(`link[href=\"${css}\"]`)"
PLAY = """() => ({ lang: document.documentElement.lang, full: document.documentElement.hasAttribute('data-full'),
  glyphs: document.querySelectorAll('#field use.glyph').length,
  failed: [...document.fonts].filter(f => f.status === 'error').map(f => f.family + ' ' + f.weight),
  loaded: [...document.fonts].filter(f => f.status === 'loaded').length,
  tops: document.documentElement.dataset.tops || '', iso: self.crossOriginIsolated })"""
OFFLINE = """() => ({ h1: (document.querySelector('h1') || {}).textContent, path: location.pathname,
  lang: document.documentElement.lang, bg: getComputedStyle(document.querySelector('.phead')).backgroundColor,
  fonts: [...document.fonts].filter(f => f.status === 'error').length,
  wide: document.documentElement.scrollWidth > innerWidth + 1 })"""
RANGE = """async url => { const r = await fetch(url, { headers: { Range: 'bytes=0-99' } });
  return [r.status, (await r.arrayBuffer()).byteLength] }"""
WAITING = """async () => { const r = await navigator.serviceWorker.getRegistration();
  return !!(r && r.waiting && r.waiting.state === 'installed') }"""
TOOK = """async old => !(await caches.keys()).includes(old)
  && !(await navigator.serviceWorker.getRegistration()).waiting"""
DECOYS = """async () => { for (const n of ['xq-standins-1', 'xq-renders-2'])
  await (await caches.open(n)).put('/decoy-' + n, new Response(n)); }"""
# what the server says of the HTTP cache: GitHub Pages' max-age=600 for a deploy; for each language's launch offline,
# no-store, as a launch after those 10 minutes is: the browser's own cache then holds nothing fresh, so everything Play
# loads offline must come from its worker. (With max-age=600, WebKit took a Chinese page's engine, js/play-worker.js,
# outside that language's worker's scope, from its HTTP cache, and the check passed while the live site, past the
# 10 minutes, had no engine offline: 2026-12-05.)
PAGES_CACHE, EXPIRED = "max-age=600", "no-store"
STATE = {"root": str(DOCS), "down": False, "hits": [], "slow": "", "cache": PAGES_CACHE}


class Site(Pages):
    """GitHub Pages, as perf_budget's (gzip), with its max-age (or none: STATE["cache"]); or, with the line cut,
    nothing (a request reaching it is counted, and its connection closed unanswered)."""

    def __init__(self, *a, **k):
        super().__init__(*a, directory=STATE["root"], **k)

    def translate_path(self, path):
        self.directory = STATE["root"]  # (a connection kept alive across the deploy asks the new site)
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", STATE["cache"])
        super().end_headers()

    def do_GET(self):
        if STATE["down"]:
            STATE["hits"].append(self.path)
            self.close_connection = True
            return
        if STATE["slow"] and self.path.startswith(STATE["slow"]):
            time.sleep(3)  # (a file the new worker's install waits on: it is still installing when the page starts)
        super().do_GET()


def site_of(root, d):
    src = (Path(root) / d / "sw.js").read_text(encoding="utf-8")
    return json.loads(re.search(r"^const SITE = (\{.*?\});$", src, re.S | re.M).group(1))


def kept_urls(base, root, d):
    """Every address the worker of language d keeps, or will once seen (the 3D board's), and its CDN prefixes."""
    s = site_of(root, d)
    here = base + (d + "/" if d else "")
    return {urljoin(here, u) for u, _, _ in s["files"]} | {urljoin(here, u) for u, _ in s["runtime"]}, s["cdn"], s


def deploy(tmp):
    """A copy of the repository with a stamped file and an unstamped one changed, built again by src/i18n.py."""
    dst = Path(tmp) / "b"
    shutil.copytree(ROOT, dst, ignore=shutil.ignore_patterns(".git", "out", ".venv", "node_modules", "media", "print"))
    with open(dst / "docs" / "css" / "play.css", "a", encoding="utf-8") as f:
        f.write("\n/* deploy B (src/offline_check.py) */\n")
    guide = dst / "data" / "move-guide.json"
    guide.write_text(guide.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    subprocess.run(["uv", "run", "--script", "src/i18n.py"], cwd=dst, check=True, capture_output=True)
    return dst / "docs"


def until(pg, js, arg=None, timeout=30000):
    """An async predicate polled until it holds (wait_for_function would take its promise for a yes)."""
    end = time.time() + timeout / 1000
    while time.time() < end:
        if pg.evaluate(js, arg):
            return True
        pg.wait_for_timeout(200)
    raise TimeoutError(js[:60])


def quiet(log):
    """The errors that matter: not the browser's own failed look for a new worker while offline."""
    return [x for x in log if "sw.js" not in x and "ServiceWorker" not in x and "internal error" not in x]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default="chromium", choices=("chromium", "webkit"))
    ap.add_argument("--langs", default=",".join(d or "en" for d in LANGS),
                    help="en,zh-hant,…, or none (the deploy alone)")
    ap.add_argument("--frames", default="", help="a directory for checkpoint frames")
    ap.add_argument("--no-deploy", action="store_true")
    args = ap.parse_args()
    langs = ["" if x == "en" else x for x in args.langs.split(",") if x != "none"]
    fails = []
    frames = Path(args.frames) if args.frames else None
    if frames:
        frames.mkdir(parents=True, exist_ok=True)

    def check(what, ok, said=""):
        print(("  ok   " if ok else "  FAIL ") + what + ("" if ok or not said else ": " + said), flush=True)
        if not ok:
            fails.append(what)

    server = Server(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}/"
    tmp = tempfile.mkdtemp(prefix="xq-offline-")
    try:
        built = None if args.no_deploy else deploy(tmp)
        with sync_playwright() as pw:
            launch = getattr(pw, args.engine).launch
            browser = launch(args=["--use-angle=metal", "--enable-gpu"]) if args.engine == "chromium" else launch()

            def context(design="", scheme="light", w=390, h=844):
                ctx = browser.new_context(viewport={"width": w, "height": h}, color_scheme=scheme,
                                          **({"device_scale_factor": 2} if frames else {}))
                ctx.add_init_script("try{localStorage.setItem('xq-lang','set');%s}catch(e){}" % (
                    "localStorage.setItem('xq-studio',%s)" % json.dumps(design) if design else ""))
                return ctx

            def watch(pg, log):
                pg.on("pageerror", lambda e: log.append(f"pageerror: {e}"))
                pg.on("console", lambda m: log.append(f"console {m.type}: {m.text}") if m.type == "error" else None)

            def ready(pg, d, timeout=30000):
                """The worker controls the page and keeps all its files."""
                pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller", timeout=timeout)
                n = len(site_of(STATE["root"], d)["files"])
                until(pg, KEPT, [f"xq-offline-{d or 'en'}-", n], timeout)

            def move(pg):
                """A move by the hint (the engine's), then the engine's answer."""
                pg.wait_for_function(TURN, timeout=30000)
                n = pg.evaluate(MOVES)
                pg.click("#hint")
                pg.wait_for_selector('#hud-ctx [data-k="play"]', timeout=30000)
                pg.click('#hud-ctx [data-k="play"]')
                pg.wait_for_function(f"() => ({MOVES})() >= {n + 2}", timeout=30000)
                pg.wait_for_function(TURN, timeout=30000)
                return pg.evaluate(MOVES) - n

            def tap_move(pg):
                """The cannon to the center (炮二平五, h2e2) tapped on the board, then the engine's answer."""
                pg.wait_for_function(TURN, timeout=30000)
                for x, y in ((7, 7), (4, 7)):
                    pg.evaluate(f"document.querySelector(\"#field .play-hits button[data-x='{x}'][data-y='{y}']\")"
                                ".click()")
                    pg.wait_for_timeout(250)
                pg.wait_for_function(f"() => ({MOVES})() >= 2", timeout=30000)
                return json.loads(pg.evaluate(GAME))["moves"][:2]

            def to3d(pg):
                pg.evaluate(TO % "3d")
                ok = pg.wait_for_function(HAS_3D, timeout=60000)
                note = pg.evaluate(NOTE)
                pg.wait_for_timeout(1200)
                pg.evaluate(TO % "2d")
                pg.wait_for_timeout(900)
                return bool(ok) and not note, note

            # --- each language: online once, then offline -----------------------------------------------------------
            for d in langs:
                name = d or "en"
                print(f"{name}:", flush=True)
                STATE.update(root=str(DOCS), down=False, hits=[], cache=EXPIRED)
                ctx = context(DESIGNS.get(d, ""))
                pg, log, asked = ctx.new_page(), [], []
                watch(pg, log)
                pg.on("request", lambda r, asked=asked: asked.append(r.url))
                failed = []
                pg.on("requestfailed", lambda r, failed=failed: failed.append(f"{r.url} {r.failure}"))
                here = base + (d + "/" if d else "")
                pg.goto(here + "play.html?full", wait_until="load")
                ready(pg, d)
                check("the worker controls Play and keeps its files", True)
                pg.click("#start")
                first = tap_move(pg)
                check("online: a move tapped and the engine's answer", first[0] == "h2e2", str(first))
                move(pg)
                pg.click("#menu-btn")
                pg.wait_for_timeout(300)
                pg.keyboard.press("Escape")
                pg.evaluate("() => document.querySelector('.look-chip > summary').click()")
                pg.wait_for_timeout(600)
                pg.evaluate("() => document.querySelector('.look-chip').open = false")
                if d in SEE_3D:
                    ok, note = to3d(pg)
                    check("online: the 3D board, seen", ok, note)
                pg.wait_for_timeout(1500)  # (the worker keeps what it saw)
                kept, cdn, site = kept_urls(base, DOCS, d)
                own = re.compile(re.escape(here) + r"(play\.html\?full|sw\.js)$")
                odd = sorted({u.split("#")[0] for u in asked if u.split("#")[0] not in kept
                              and not any(u.startswith(c) for c in cdn) and not own.match(u)
                              and not u.startswith(("data:", "blob:"))})
                check("every file Play asked for is one its worker keeps", not odd, str(odd[:8]))
                if d in SEE_3D:
                    n3 = pg.evaluate(SEEN_3D, f"xq-offline-{name}-{site['build']}")
                    check("the 3D board's files kept once seen (models, three.js, the decoder)", n3 >= 18, str(n3))

                # the line cut
                STATE.update(down=True, hits=[])
                ctx.set_offline(True)
                log.clear()
                failed.clear()
                pg.reload(wait_until="load")
                pg.wait_for_timeout(1500)
                info = pg.evaluate(PLAY)
                check("offline: Play from the worker, in its language, the full layout",
                      info["lang"] == TAGS[d] and info["full"], str(info))
                check("offline: the board and its pieces drawn", info["glyphs"] >= 24, str(info["glyphs"]))
                check("offline: every font in (none failed)", not info["failed"] and info["loaded"] >= 2, str(info))
                check("offline: the design kept (its tops)", info["tops"] == ("modern" if d in DESIGNS else ""),
                      info["tops"])
                check("not cross-origin isolated, as before", info["iso"] is False)
                n = move(pg)
                check("offline: the game kept goes on, a hint and a move against the engine", n >= 2, str(n))
                pg.click("#menu-btn")
                check("offline: the menu opens", pg.is_visible("#menu"))
                pg.keyboard.press("Escape")
                if d in SEE_3D:
                    ok, note = to3d(pg)
                    check("offline: the 3D board, from the worker", ok, note)
                clip = re.search(r'"(audio/yue/[^"]+\.mp3)"', (DOCS / "data" / "audio.json").read_text()).group(1)
                part = pg.evaluate(RANGE, base + clip)
                check("offline: a Hear clip's range, cut from the copy", part == [206, 100], str(part))
                if frames:
                    pg.screenshot(path=str(frames / f"offline-cp-01-play-{name}-offline.png"))
                # a page the worker hasn't kept: the offline page, in this language, and back to Play
                pg.click("#menu-btn")
                with pg.expect_navigation(wait_until="load"):
                    pg.click("#how-read")
                pg.wait_for_timeout(800)
                o = pg.evaluate(OFFLINE)
                check("offline: a page not kept shows the offline page, in this language, at its own address",
                      o["h1"] == WORDS[d] and o["path"].endswith("learn-reading.html") and o["lang"] == TAGS[d]
                      and o["bg"] not in ("rgba(0, 0, 0, 0)", "") and not o["fonts"] and not o["wide"], str(o))
                if frames:
                    pg.screenshot(path=str(frames / f"offline-cp-02-note-{name}-390-light.png"))
                with pg.expect_navigation(wait_until="load"):
                    pg.click(".btns a.btn.solid")
                pg.wait_for_timeout(800)
                check("offline: Back to Play is Play",
                      pg.evaluate("document.querySelectorAll('#field use.glyph').length") >= 24)
                stray = [h for h in STATE["hits"] if not h.endswith("sw.js")]
                check("offline: nothing reached the server but the browser's own look for a new worker", not stray,
                      str(stray[:6]))
                check("offline: no errors", not quiet(log), str(quiet(log)[:4]))
                # (Chromium reports a model the worker serves to the 3D board as aborted, online and offline alike,
                # while it arrives whole and the board draws: the 3D check above, and a look at it, 2026-12-05; under
                # max-age=600 the page's memory cache answered it again and nothing was reported. A model the worker
                # lacks fails otherwise offline: net::ERR_INTERNET_DISCONNECTED)
                lost = [u for u in failed if not u.split(" ")[0].endswith("sw.js")
                        and not re.match(r"\S+\.glb net::ERR_ABORTED$", u)]
                check("offline: no request failed (but the browser's own look for a new worker)", not lost,
                      str(lost[:6]))
                ctx.set_offline(False)
                STATE["down"] = False
                ctx.close()

            # the offline page at every width, in every language: nothing sideways
            ctx = context()
            pg = ctx.new_page()
            wide = []
            for d in langs or LANGS:
                for w in (320, 390, 768, 1024, 1440):
                    pg.set_viewport_size({"width": w, "height": 800})
                    pg.goto(base + (d + "/" if d else "") + "offline.html", wait_until="load")
                    if pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
                        wide.append(f"{d or 'en'} {w}")
            check("the offline page: nothing sideways at 320, 390, 768, 1024 and 1440, in each language", not wide,
                  str(wide))
            ctx.close()

            # the offline page's checkpoint frames: light and dark, at a phone's width and a desktop's
            if frames:
                for d in ("", "zh-hant"):
                    for scheme in ("light", "dark"):
                        for w, h in ((390, 844), (1440, 900)):
                            ctx = context("", scheme, w, h)
                            pg = ctx.new_page()
                            pg.goto(base + (d + "/" if d else "") + "offline.html", wait_until="load")
                            pg.wait_for_timeout(700)
                            pg.screenshot(path=str(frames / f"offline-cp-03-note-{d or 'en'}-{w}-{scheme}.png"))
                            ctx.close()

            # --- a first visit with 3D already chosen (before there was a worker): what loaded before it was there is
            # handed to it (js/offline.js seen()), so the next launch offline is 3D too
            print("a first visit with 3D chosen:", flush=True)
            STATE.update(root=str(DOCS), down=False, hits=[], cache=EXPIRED)
            ctx = context()
            ctx.add_init_script("try{localStorage.setItem('xq-play-style','3d')}catch(e){}")
            pg, log = ctx.new_page(), []
            watch(pg, log)
            pg.goto(base + "play.html?full", wait_until="load")
            pg.wait_for_function(HAS_3D, timeout=60000)
            ready(pg, "")
            name = "xq-offline-en-" + site_of(DOCS, "")["build"]
            until(pg, SEEN_ALL, name, 30000)
            STATE.update(down=True, hits=[])
            ctx.set_offline(True)
            pg.reload(wait_until="load")
            pg.wait_for_function(HAS_3D, timeout=60000)
            note = pg.evaluate(NOTE)
            check("offline, the next launch: 3D, from the files the first visit handed over", not note, note)
            check("a first visit with 3D: no errors", not quiet(log), str(quiet(log)[:4]))
            ctx.close()

            # --- a deploy -------------------------------------------------------------------------------------------
            if built:
                a_site, b_site = site_of(DOCS, ""), site_of(built, "")
                a_css = next(u for u, _, _ in a_site["files"] if u.startswith("css/play.css"))
                b_css = next(u for u, _, _ in b_site["files"] if u.startswith("css/play.css"))
                guide = [dict((u, r) for u, r, _ in s["files"])["data/move-guide.json"] for s in (a_site, b_site)]
                check("the deploy is a new build, its play.css and move-guide.json new",
                      a_site["build"] != b_site["build"] and a_css != b_css and guide[0] != guide[1])
                A, B = f"xq-offline-en-{a_site['build']}", f"xq-offline-en-{b_site['build']}"

                print("a deploy, before a game:", flush=True)
                STATE.update(root=str(DOCS), down=False, cache=PAGES_CACHE)
                ctx = context()
                pg, log = ctx.new_page(), []
                watch(pg, log)
                pg.goto(base + "play.html", wait_until="load")
                ready(pg, "")
                pg.evaluate(DECOYS)
                pg.evaluate("window.__xq = 'A'")
                STATE["root"] = str(built)
                with pg.expect_navigation(wait_until="load", timeout=60000):
                    pg.evaluate(BACK)
                check("coming back to the page loads the new build",
                      pg.evaluate("window.__xq") is None and pg.evaluate(LINKS, b_css))
                until(pg, TOOK, A)
                keys = pg.evaluate(ALL_CACHES)
                check("the new build's worker took over: its cache alone, the stand-ins' and renders' kept",
                      keys == sorted([B, "xq-standins-1", "xq-renders-2"]), f"{keys}, the old {A}, the new {B}")
                STATE.update(down=True, hits=[])
                ctx.set_offline(True)
                pg.reload(wait_until="load")
                pg.wait_for_timeout(1000)
                check("offline: the new build", pg.evaluate(LINKS, b_css))
                pg.click("#start")
                check("offline: the new build plays against the engine", move(pg) >= 2)
                check("the deploy, before a game: no errors", not quiet(log), str(quiet(log)[:4]))
                ctx.close()

                print("a deploy, the next launch inside the HTTP cache's 10 minutes:", flush=True)
                STATE.update(root=str(DOCS), down=False, hits=[])
                ctx = context()
                pg, log = ctx.new_page(), []
                watch(pg, log)
                pg.goto(base + "play.html", wait_until="load")
                ready(pg, "")
                pg.goto(base + "play.html", wait_until="load")  # (through the worker: the page in the HTTP cache)
                pg.wait_for_timeout(500)
                STATE["root"] = str(built)
                # before anything looks for the new worker (whose install fetches the page past the cache, and so puts
                # the new one there): the HTTP cache still holds the old page (max-age=600) ...
                stale = pg.evaluate(f"async () => (await (await fetch('play.html')).text()).includes('{a_css}')")
                nxt = ctx.new_page()
                watch(nxt, log)
                nxt.goto(base + "play.html", wait_until="load")
                # ... and a launch now is the deploy's all the same: the worker asks for Play's page past it
                fresh = nxt.evaluate(LINKS, b_css)
                if args.engine == "chromium":
                    check("the next launch is the new build, though the HTTP cache still holds the old page",
                          stale and fresh, f"the HTTP cache's page the old one: {stale}; the launch the new: {fresh}")
                else:  # (WebKit kept no copy of this server's pages to begin with: a launch can show only the second)
                    check("the next launch is the new build", fresh, f"the HTTP cache's page the old one: {stale}")
                check("the deploy, the next launch: no errors", not quiet(log), str(quiet(log)[:4]))
                ctx.close()

                print("a deploy, a launch while the new worker still installs:", flush=True)
                STATE.update(root=str(DOCS), down=False, hits=[], slow="")
                ctx = context()
                pg, log = ctx.new_page(), []
                watch(pg, log)
                pg.goto(base + "play.html", wait_until="load")
                ready(pg, "")
                pg.close()  # (the app closed)
                STATE.update(root=str(built), slow="/data/move-guide.json")
                nxt = ctx.new_page()  # (and opened again after the deploy: no coming back, a plain launch)
                watch(nxt, log)
                nxt.goto(base + "play.html", wait_until="load")
                nxt.evaluate("window.__xq = 'B'")
                try:
                    until(nxt, TOOK, A, 30000)
                    took = True
                except TimeoutError:
                    took = False
                check("a plain launch after a deploy: the page the new build, its worker takes over once installed, "
                      "no reload, the old cache gone", took and nxt.evaluate("window.__xq") == "B"
                      and nxt.evaluate(LINKS, b_css) and nxt.evaluate(CACHES, "xq-offline-") == [B],
                      str(nxt.evaluate(CACHES, "xq-offline-")))
                STATE["slow"] = ""
                check("the deploy, a plain launch: no errors", not quiet(log), str(quiet(log)[:4]))
                ctx.close()

                print("a deploy, mid-game:", flush=True)
                STATE.update(root=str(DOCS), down=False, hits=[])
                ctx = context()
                pg, log = ctx.new_page(), []
                watch(pg, log)
                pg.goto(base + "play.html", wait_until="load")
                ready(pg, "")
                pg.goto(base + "play.html", wait_until="load")  # (a launch through the worker, the page cached)
                pg.click("#start")
                move(pg)
                game = pg.evaluate(GAME)
                pg.evaluate("window.__xq = 'A'")
                STATE["root"] = str(built)
                pg.evaluate(BACK)
                until(pg, WAITING, None, 60000)
                pg.wait_for_timeout(3000)
                same = pg.evaluate("window.__xq") == "A" and pg.evaluate(GAME) == game
                keys = pg.evaluate(CACHES, "xq-offline-")
                check("mid-game, coming back doesn't reload: the game goes on in its build, the new worker waits",
                      same and keys == sorted([A, B]) and pg.evaluate(LINKS, a_css), str(keys))
                # the next launch, a new tab at the same address
                nxt = ctx.new_page()
                watch(nxt, log)
                nxt.goto(base + "play.html", wait_until="load")
                nxt.evaluate("window.__xq = 'B'")
                check("the next launch is the new build", nxt.evaluate(LINKS, b_css))
                nxt.wait_for_timeout(5000)
                check("while the old game's page is open, the new worker waits (the old build's files kept for it)",
                      nxt.evaluate(WAITING) and nxt.evaluate(CACHES, "xq-offline-") == sorted([A, B]))
                check("the open game still plays", move(pg) >= 2)
                pg.close()
                nxt.evaluate(BACK)
                until(nxt, TOOK, A)
                check("the old page closed, the new worker takes over at the next look, no reload; the old cache gone",
                      nxt.evaluate("window.__xq") == "B" and nxt.evaluate(CACHES, "xq-offline-") == [B])
                STATE.update(down=True, hits=[])
                ctx.set_offline(True)
                nxt.reload(wait_until="load")
                nxt.wait_for_timeout(1000)
                if not nxt.evaluate("document.getElementById('game').classList.contains('on')"):
                    nxt.click("#start")
                check("offline: the new build, and it plays", nxt.evaluate(LINKS, b_css) and move(nxt) >= 2)
                check("the deploy, mid-game: no errors", not quiet(log), str(quiet(log)[:4]))
                ctx.close()
            browser.close()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
        server.shutdown()
    print("ok" if not fails else f"{len(fails)} failed")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
