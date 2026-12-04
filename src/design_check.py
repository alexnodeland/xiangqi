# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0"]
# ///
"""The reader's design on every surface, in a browser (Alex, 2026-12-04: "make it an invariant that the Design page
config is adopted everywhere it should be throughout the site"). tests/design-surfaces.json registers every surface and
how each setting reaches it, and tests/design-everywhere.test.mjs holds the code to it in `just check`; this looks at
what the pages draw.

It saves a design that changes every setting (Modern tops, dark colors with a custom one, the river left off), loads
every page, and on each surface checks the drawing carries it: every piece's glyph from the Modern sheet, a disc in
the design's color, the river gone from the boards, the 3D scenes' tops on Modern's forms (Play's board, the landing
page's live set, Build's objects), the stills in the set drawn for it, Learn's top line naming it. Then, with Play
open mid-game (2D, then 3D) and the landing page's live set built, another tab saves another design (Seal tops, the
palace left off) and the open pages must follow it without a reload, the game as it was.

    just design-check                       # Chromium, 1440 x 900
    just design-check --engine webkit --size 390x844

It serves docs/ itself and needs Playwright's browsers (and a GPU for the 3D: Chromium runs with Metal). Not part of
`just check`: CI has no browser.
"""

import argparse
import functools
import http.server
import json
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from play_gaps import MATE  # noqa: E402  (a game red wins, found by random playouts)

DOCS = Path(__file__).resolve().parents[1] / "docs"
FIRST = "board=11800.10802.10201&red=10801.10201.10101&black=10801.10101.10201"
# Modern tops; a dark face, a custom dark red top (#5a1e2a), dark glyphs on black's; the river left off
DESIGN = "d=1&board=10802.10101.10201&red=10801.5a1e2a.10201&black=10801.10101.10201&off=river&tops=modern&view=board"
RED_TOP = "rgb(90, 30, 42)"
# then, in another tab: Seal tops, the Ink theme's colors, the palace left off
NEXT = "d=1&board=11101.11100.10101&red=13500.11100.10200&black=13500.11101.11100&off=palace&tops=seal&view=board"
TOPS_ONLY = f"d=1&{FIRST}&tops=modern&view=board"  # Alex's own case: Modern chosen, nothing else changed
NEXT_TOPS = f"d=1&{FIRST}&tops=seal&view=board"
# a tab's visibility the check can turn (a background tab in a headless browser reports itself visible)
HIDE = """window.__vis = 'visible';
Object.defineProperty(Document.prototype, 'visibilityState', { get() { return window.__vis; }, configurable: true });
Object.defineProperty(Document.prototype, 'hidden',
  { get() { return window.__vis !== 'visible'; }, configurable: true });"""
SHEETS_NOW = ("() => [...new Set([...document.querySelectorAll('use.glyph:not([data-set])')]"
              ".map(u => (u.getAttribute('href').match(/tops(-[a-z]+)?\\.svg/) || [''])[0]))]")
# every frame of a page while the design changes: how many shown glyphs are blank, and how many sheets they're from
FRAMES = r"""() => {
  window.__frames = [];
  const t0 = performance.now();
  const look = () => {
    const shown = [...document.querySelectorAll("use.glyph:not([data-set])")]
      .filter(u => u.getClientRects().length && getComputedStyle(u).visibility !== "hidden");
    const blank = shown.filter(u => { try { return u.getBBox().width === 0; } catch (e) { return true; } }).length;
    const sheets = new Set(shown.map(u => (u.getAttribute("href").match(/tops(-[a-z]+)?\.svg/) || [""])[0])).size;
    window.__frames.push({ t: Math.round(performance.now() - t0), blank, sheets });
    if (performance.now() - t0 < 4000) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}"""
MID = ["h2e2", "h9g7", "e2e6", "g6g5", "e6e3", "b9c7", "h0g2", "a9a8"]  # a game with a capture (src/play_gaps.py)

# every glyph on the page that names no set of its own, from the set's sheet, and drawn; the root's mark and look
PROBE = r"""(set) => {
  const sheet = set === "oldest" ? /\/tops\.svg/ : new RegExp(`/tops-${set}\\.svg`);
  const uses = [...document.querySelectorAll("use.glyph:not([data-set])")];
  const wrong = uses.filter(u => !sheet.test(u.getAttribute("href")))
    .map(u => u.getAttribute("href").replace(/^.*\//, ""));
  const shown = uses.filter(u => u.getClientRects().length && getComputedStyle(u).visibility !== "hidden");
  const blank = shown.filter(u => { try { return u.getBBox().width === 0; } catch (e) { return true; } }).length;
  const disc = document.querySelector(".xq-pc .disc.red, svg .disc.red");
  const river = [...document.querySelectorAll("use.river")].map(u => getComputedStyle(u).display);
  const palace = [...document.querySelectorAll("use.palace")].map(u => getComputedStyle(u).display);
  return { n: uses.length, wrong: wrong.slice(0, 4), nWrong: wrong.length, blank,
    tops: document.documentElement.dataset.tops || "oldest", cls: document.documentElement.className,
    disc: disc ? getComputedStyle(disc).fill : null, river, palace,
    stills: [...document.querySelectorAll("img[data-sets][src]")].map(i => i.getAttribute("src"))
      .filter(s => !s.startsWith("blob:")) };
}"""
LIVE = r"""(sel) => [...document.querySelectorAll(sel)]
  .map(c => ({ tops: c.dataset.tops, swapped: +c.dataset.swapped }))"""
BOARD3D = 'const el = [...document.querySelectorAll("*")].find(e => e.view3d);'
VIEW3D = "() => { " + BOARD3D + " return el ? el.view3d.topSet() : null; }"
GAME = "() => sessionStorage.getItem('xq-play-game')"


# each recolored still's parts against the design's filaments: the mean color of the pixels a slot wholly owns (its
# mask, docs/renders/<shot>/slots-*.webp), in OKLCH, within a lighting's reach of the filament's own (the design's
# material, design.js): its lightness no more than LIFT above the filament's (a highlight) nor SHADE below it (a face
# turned from the light, a piece's rim), and for a colored filament its hue within HUE degrees and at least CHROMA of
# its chroma (Alex, 2026-12-04: Cinnabar's case "a washed pink" in Build's stills, beside the live loop's red)
CINNABAR = "d=1&board=10200.11101.13405&red=13404.10200.11101&black=13404.11101.13405&view=board"
# and Ink and jade, whose faces are pale (Ivory White): an exposure that lit Cinnabar's case must not blow them out
INK = "d=1&board=11101.11100.10101&red=13500.11100.10200&black=13500.11101.11100&view=board"
# (a dark filament gets LIFT_DARK: a glossy black takes the room's light, about 4 % of it, and reads gray in a
# highlight: render/objects.py's closed case in black PLA at 0.40 against 0.23, as its original shows it)
LIFT, LIFT_DARK, SHADE, HUE, CHROMA = 0.15, 0.2, 0.25, 20, 0.6
SAMPLE = r"""async () => {
  const root = document.documentElement.dataset.root || "", D = await import("./" + root + "js/design.js");
  await D.load();
  const { studio, catalogue } = D.state;
  const m = D.materials(D.parse(localStorage.getItem("xq-studio"), studio, catalogue), catalogue);
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const oklch = rgb => { const [r, g, b] = rgb.map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.7936177850 * mm - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.4285922050 * mm + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * mm - 0.8086757660 * s;
    return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180 / Math.PI + 360) % 360]; };
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const img = src => new Promise((ok, no) => {
    const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const px = i => { const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const x = c.getContext("2d"); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const out = [];
  for (const el of document.querySelectorAll("img[data-render]")) {
    const shot = el.dataset.render;
    if (!el.getAttribute("src")) continue;  // (a still never shown: the story gives one its source as its stage nears)
    if (!el.src.startsWith("blob:")) { out.push({ shot, parts: null }); continue; }
    const a = px(await img(el.src)), parts = [];
    for (const g of ["board", "red", "black"]) {
      const mi = await img(`${root}renders/${shot}/slots-${g}.webp`), mk = px(mi), W = mi.naturalWidth;
      if (mk.length !== a.length) continue;
      // a pixel the slot owns wholly, and its four neighbors too (a thin stroke's edge pixels, antialiased with what's
      // round it, would pull a dark line's mean toward the face it is drawn on)
      const own = (i, k) => i >= 0 && i < mk.length && mk[i + k] > 245;
      for (let k = 0; k < 3; k++) {
        let n = 0; const s = [0, 0, 0];
        for (let i = 0; i < mk.length; i += 4) {
          if (own(i, k) && own(i - 4, k) && own(i + 4, k) && own(i - 4 * W, k) && own(i + 4 * W, k)) {
            n++; s[0] += a[i]; s[1] += a[i + 1]; s[2] += a[i + 2];
          }
        }
        if (n > 400) parts.push({ part: g + (k + 1), got: oklch(s.map(v => v / n)), want: oklch(hex(m[g][k].hex)) });
      }
    }
    out.push({ shot, parts });
  }
  return out;
}"""


def filaments(page, where):
    """Every recolored still on the page against the design's filaments, part by part."""
    for r in page.evaluate(SAMPLE):
        if r["parts"] is None:
            # (s5, the story mid-sweep, wears the studio's third theme for every reader: no design recolors it)
            if r["shot"] != "story-s5":
                check(f"{where}: {r['shot']} recolored in the design", False, "not recolored")
            continue
        bad = []
        for p in r["parts"]:
            (gl, gc, gh), (wl, wc, wh) = p["got"], p["want"]
            dh = abs((gh - wh + 180) % 360 - 180)
            lift = LIFT if wl >= 0.3 else LIFT_DARK
            if gl - wl > lift or wl - gl > SHADE or (wc >= 0.06 and (dh > HUE or gc < CHROMA * wc)):
                bad.append(f"{p['part']} L {gl:.2f}/{wl:.2f} C {gc:.3f}/{wc:.3f} h {gh:.0f}/{wh:.0f}")
        check(f"{where}: {r['shot']}'s parts in the design's filaments", not bad, "; ".join(bad))


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve(docs=DOCS):
    server = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(docs)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


results = []


def check(surface, ok, said=""):
    results.append((surface, bool(ok), said))
    print(("ok    " if ok else "FAIL  ") + surface + (f"  ({said})" if said and not ok else ""))


def glyphs(page, surface, set_, design=True):
    r = page.evaluate(PROBE, set_)
    check(f"{surface}: every piece's glyph from the {set_} sheet", r["n"] and not r["nWrong"] and not r["blank"],
          f"{r['n']} glyphs, {r['nWrong']} from another sheet {r['wrong']}, {r['blank']} blank")
    check(f"{surface}: the root marks the {set_} set", r["tops"] == set_, r["tops"])
    if design:
        if r["disc"]:
            check(f"{surface}: a red top in the design's color", r["disc"] == RED_TOP, r["disc"])
        if r["river"]:
            check(f"{surface}: the river left off the boards", all(d == "none" for d in r["river"]), str(r["river"]))
    return r


def wait_for(page, fn, arg=None, timeout=20000):
    try:
        page.wait_for_function(fn, arg=arg, timeout=timeout)
        return True
    except Exception:
        return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default="chromium")
    ap.add_argument("--size", default="1440x900")
    ap.add_argument("--docs", default=str(DOCS), help="another build of the site to check (an older one fails)")
    a = ap.parse_args()
    w, h = map(int, a.size.split("x"))
    base = serve(a.docs)
    with sync_playwright() as p:
        args = ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] if a.engine == "chromium" else []
        browser = getattr(p, a.engine).launch(args=args)
        ctx = browser.new_context(viewport={"width": w, "height": h})
        ctx.add_init_script("try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('xq-lang', 'set'); "
                            f"localStorage.setItem('xq-studio', {json.dumps(DESIGN)}); "
                            "localStorage.removeItem('xq-look'); sessionStorage.setItem('seeded', '1'); } }"
                            " catch (e) {}")
        errors = []
        game = json.dumps(json.dumps({"you": "red", "level": "learning", "moves": MID}))

        def page_at(path, wait=1500):
            pg = ctx.new_page()
            pg.on("pageerror", lambda e: errors.append(f"{path}: {e}"))
            pg.goto(base + path, wait_until="networkidle")
            pg.wait_for_timeout(wait)
            return pg

        # --- every page's pieces, the look chip among them ----------------------------------------------------------
        for path in ["404.html", "sources.html", "guide.html", "learn-talk.html", "rules-card.html", "print.html",
                     "build-pauses.html"]:
            pg = page_at(path)
            glyphs(pg, path, "modern")
            pg.close()
        # Learn: the tray, the starting position, a piece's card and its top line, its board to try
        pg = page_at("learn-pieces.html")
        glyphs(pg, "learn-pieces.html (tray, starting position)", "modern")
        pg.evaluate("() => document.getElementById('horse').click()")
        pg.wait_for_timeout(1200)
        r = glyphs(pg, "learn-pieces.html (the horse's card and board)", "modern")
        line = pg.evaluate("() => (document.querySelector('.sd-top') || {}).textContent || ''")
        check("Learn: the card's top line names the Modern form", "regular-script 傌" in line, line)
        pg.close()
        for path in ["learn-strategy.html", "learn-reading.html"]:
            pg = page_at(path)
            glyphs(pg, path, "modern")
            pg.close()
        # Design: the studio's own pieces are the design being made
        pg = page_at("studio.html", 2500)
        own = pg.evaluate("() => [...document.querySelectorAll('use.glyph[data-set]')].map(u => u.dataset.set)")
        check("Design: its pieces carry the design's set", own and all(s == "modern" for s in own), str(set(own)))
        pg.close()
        # the landing page: its stills in the set, its live set's tops on Modern's forms
        pg = page_at("index.html", 2500)
        glyphs(pg, "index.html (the look chip)", "modern")
        pg.evaluate("() => scrollTo(0, innerHeight * 1.2)")
        live = wait_for(pg, "() => document.querySelector('.story-obj canvas[data-tops]')")
        got = pg.evaluate(LIVE, ".story-obj canvas[data-tops]") if live else []
        check("home: the live set's tops on Modern's forms",
              got and got[0]["tops"] == "modern" and got[0]["swapped"] >= 64, str(got))
        r = pg.evaluate(PROBE, "modern")
        check("home: the stills shown are drawn in Modern", all("/modern/" in s for s in r["stills"]),
              str(r["stills"][:3]))
        home = pg
        # Build: the case's loops and the explode, live in the set
        for path, sel in [("build-case.html", ".obj[data-shot=flyover]"),
                          ("build-pauses.html", ".obj[data-shot=explode]")]:
            pg = page_at(path)
            pg.evaluate(f"() => document.querySelector({json.dumps(sel)}).scrollIntoView({{block: 'center'}})")
            ok = wait_for(pg, f"() => document.querySelector({json.dumps(sel + ' canvas[data-tops]')})")
            got = pg.evaluate(LIVE, sel + " canvas[data-tops]") if ok else []
            check(f"{path}: {sel}'s tops on Modern's forms",
                  got and got[0]["tops"] == "modern" and got[0]["swapped"] > 0, str(got))
            r = pg.evaluate(PROBE, "modern")
            if r["stills"]:
                check(f"{path}: the stills shown are drawn in Modern", all("/modern/" in s for s in r["stills"]),
                      str(r["stills"][:3]))
            pg.close()
        # Play mid-game: the board, the captured pieces, the sides; then 3D
        play = ctx.new_page()
        play.on("pageerror", lambda e: errors.append(f"play: {e}"))
        play.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        play.goto(base + "play.html", wait_until="networkidle")
        play.wait_for_timeout(2500)
        glyphs(play, "Play 2D (the board, the captured pieces, the sides)", "modern")
        took = play.evaluate("() => document.querySelectorAll('.tk use.glyph').length")
        check("Play 2D: the captured pieces drawn", took > 0, str(took))
        moves0 = play.evaluate(GAME)
        # the ending: a game won, its card over the board
        end = ctx.new_page()
        mate = json.dumps(json.dumps({"you": "red", "level": "learning", "moves": MATE}))
        end.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {mate}) }} catch (e) {{}}")
        end.goto(base + "play.html", wait_until="networkidle")
        shown = wait_for(end, "() => !document.getElementById('ending').hidden")
        check("Play: the ending is up", shown)
        glyphs(end, "Play: the ending", "modern")
        end.close()

        # --- another tab changes the design: the open pages follow --------------------------------------------------
        other = ctx.new_page()
        other.goto(base + "404.html", wait_until="load")
        other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(NEXT)})")
        followed = wait_for(play, "() => document.documentElement.dataset.tops === 'seal'")
        play.wait_for_timeout(800)
        r = play.evaluate(PROBE, "seal")
        check("Play 2D follows another tab: Seal on every glyph",
              followed and r["n"] and not r["nWrong"] and not r["blank"],
              f"{r['nWrong']} of {r['n']} from another sheet, {r['blank']} blank")
        check("Play 2D follows another tab: the palace left off",
              all(d == "none" for d in r["palace"]) and "xq-no-palace" in r["cls"], str(r["palace"]))
        check("Play keeps its game", play.evaluate(GAME) == moves0)
        # 3D, in Seal; then the other tab goes back to Modern
        play.evaluate("() => document.querySelector('button[data-style=\"3d\"]').click()")
        ok = wait_for(play, "() => { " + BOARD3D + " return !!el; }", timeout=30000)
        play.wait_for_timeout(1500)
        t = play.evaluate(VIEW3D) if ok else None
        check("Play 3D: every top on Seal's forms (but black's general, Seal in the oldest set too)",
              t and t["set"] == "seal" and sum(1 for f in t["on"] if f and f.startswith("seal-")) == len(t["on"]) - 1,
              json.dumps(t)[:200])
        other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(DESIGN)})")
        ok = wait_for(play, "() => { " + BOARD3D + " return el && el.view3d.topSet().set === 'modern'; }")
        t = play.evaluate(VIEW3D)
        check("Play 3D follows another tab: every top on Modern's forms",
              ok and all(f and f.startswith("modern-") for f in t["on"]), json.dumps(t)[:200])
        check("Play keeps its game (3D)", play.evaluate(GAME) == moves0)
        # the landing page's live set, built again in the set
        other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(NEXT)})")
        home.bring_to_front()  # (a tab in the background builds once it is shown again)
        ok = wait_for(home, "() => { const c = document.querySelector('.story-obj canvas[data-tops]');"
                            " return c && c.dataset.tops === 'seal'; }")
        check("home: the live set follows another tab (Seal)", ok,
              str(home.evaluate(LIVE, ".story-obj canvas[data-tops]")))
        # --- the stills in the design's filaments: Build's case and prints, the story's, in Cinnabar and in Ink ----
        designs = (("Cinnabar", CINNABAR), ("Ink", INK))
        for scheme, (named, design) in [(sc, d) for sc in ("light", "dark") for d in designs]:
            # (with reduced motion: the stills are the surface, no live set or object standing over them)
            cx = browser.new_context(viewport={"width": w, "height": h}, color_scheme=scheme, reduced_motion="reduce")
            cx.add_init_script(f"try {{ localStorage.setItem('xq-studio', {json.dumps(design)}) }} catch (e) {{}}")
            for path in ["build-case.html", "print.html", "index.html"]:
                pg = cx.new_page()
                pg.on("pageerror", lambda e, path=path: errors.append(f"{path}: {e}"))
                pg.goto(base + path, wait_until="networkidle")
                for y in range(0, 14000, 600):  # (each still is recolored as it nears the screen)
                    pg.evaluate(f"scrollTo(0, {y})")
                    pg.wait_for_timeout(200)
                wait_for(pg, "() => [...document.querySelectorAll('img[data-render][src]')]"
                             ".every(i => i.src.startsWith('blob:') || i.dataset.render === 'story-s5')", timeout=30000)
                filaments(pg, f"{path} ({scheme}, {named})")
                pg.close()
            cx.close()
        # --- Alex's own case: only the tops changed, on the first theme's colors (no design.js, no recolored still) ---
        tx = browser.new_context(viewport={"width": w, "height": h})
        tx.add_init_script("try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(TOPS_ONLY)}); "
                           "localStorage.removeItem('xq-look'); sessionStorage.setItem('seeded', '1'); } }"
                           " catch (e) {}")
        pg = tx.new_page()
        pg.on("pageerror", lambda e: errors.append(f"tops only: {e}"))
        pg.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        pg.goto(base + "play.html", wait_until="networkidle")
        pg.wait_for_timeout(2000)
        glyphs(pg, "tops only: Play 2D", "modern", design=False)
        # (the first page read the design and cached its look, the site's own; from the next on, nothing more loads)
        pg.reload(wait_until="networkidle")
        check("tops only: Play 2D loads no design.js once its look is cached (the colors are the site's own)",
              not pg.evaluate("() => performance.getEntriesByType('resource').some(e => /design\\.js/.test(e.name))"))
        pg.evaluate("() => document.querySelector('button[data-style=\"3d\"]').click()")
        ok = wait_for(pg, "() => { " + BOARD3D + " return el && el.view3d.topSet().set === 'modern'; }",
                      timeout=30000)
        check("tops only: Play 3D on Modern's forms", ok)
        pg.close()
        pg = tx.new_page()
        pg.goto(base + "index.html", wait_until="networkidle")
        pg.evaluate("() => scrollTo(0, innerHeight * 1.2)")
        ok = wait_for(pg, "() => { const c = document.querySelector('.story-obj canvas[data-tops]');"
                          " return c && c.dataset.tops === 'modern'; }", timeout=45000)
        check("tops only: home's live set on Modern's forms", ok)
        r = pg.evaluate(PROBE, "modern")
        check("tops only: home's stills drawn in Modern", r["stills"] and all("/modern/" in x for x in r["stills"]),
              str(r["stills"][:3]))
        pg.close()
        tx.close()
        # an empty store, then another tab saves a design of tops alone: the open pages follow (bar.js, piece.js), and
        # no frame between shows a glyph blank or two sheets at once
        ex = browser.new_context(viewport={"width": w, "height": h})
        ex.add_init_script("try { localStorage.setItem('xq-lang', 'set') } catch (e) {}")
        pages = {}
        for path in ["play.html", "404.html", "learn-pieces.html"]:
            pg = ex.new_page()
            pg.on("pageerror", lambda e, path=path: errors.append(f"empty store {path}: {e}"))
            pg.goto(base + path, wait_until="networkidle")
            pg.wait_for_timeout(1200)
            pages[path] = pg
        extra = r"/tops-[a-z]+\.svg|models\/tops\/|design\.js|story\/(bronze|seal|modern)\//"
        none = pages["play.html"].evaluate("() => performance.getEntriesByType('resource').map(e => e.name)"
                                           f".filter(n => {extra}.test(n))")
        check("no design: nothing extra loads (no other sheet, form, design.js or still)", not none, str(none[:3]))
        watch = pages["play.html"]
        watch.evaluate(FRAMES)
        other = ex.new_page()
        other.goto(base + "sources.html", wait_until="load")
        other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(TOPS_ONLY)})")
        for path, pg in pages.items():
            pg.bring_to_front()
            ok = wait_for(pg, "() => document.documentElement.dataset.tops === 'modern'")
            r = pg.evaluate(PROBE, "modern")
            check(f"empty store, then tops only in another tab: {path} follows",
                  ok and r["n"] and not r["nWrong"] and not r["blank"],
                  f"{r['nWrong']} of {r['n']} from another sheet, {r['blank']} blank")
        seen = watch.evaluate("() => window.__frames")
        odd = [f for f in seen or [] if f["blank"] or f["sheets"] > 1]
        check("no frame between shows a glyph blank or two sheets at once", seen and not odd, json.dumps(odd[:3]))
        ex.close()
        # Play in a tab behind another (its visibility hidden, as a background tab's is) while the design changes:
        # its glyphs and its 3D scene take the set hidden (a hidden tab draws no frame: piece.js reads the sheet by the
        # clock), no frame is drawn hidden, and the canvas is drawn again in it the moment the tab shows
        hx = browser.new_context(viewport={"width": w, "height": h})
        hx.add_init_script("try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(TOPS_ONLY)}); "
                           "localStorage.setItem('xq-play-style', '3d'); "
                           f"sessionStorage.setItem('xq-play-game', {game}); "
                           "sessionStorage.setItem('seeded', '1'); } } catch (e) {}")
        pg = hx.new_page()
        pg.add_init_script(HIDE)
        pg.on("pageerror", lambda e: errors.append(f"hidden: {e}"))
        pg.goto(base + "play.html", wait_until="networkidle")
        ok = wait_for(pg, "() => { " + BOARD3D + " return el && el.view3d.topSet().set === 'modern'; }", timeout=40000)
        pg.wait_for_timeout(1000)
        box = pg.evaluate("() => { const r = document.querySelector('canvas').getBoundingClientRect();"
                          " return { x: r.x, y: r.y, width: r.width, height: r.height }; }")
        before = pg.screenshot(clip=box)
        pg.evaluate("() => { window.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); }")
        other = hx.new_page()
        other.goto(base + "404.html", wait_until="load")
        other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(NEXT_TOPS)})")
        pg.wait_for_timeout(5000)
        t, sheets = pg.evaluate(VIEW3D), pg.evaluate(SHEETS_NOW)
        still = pg.screenshot(clip=box) == before
        pg.evaluate("() => { window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); }")
        pg.wait_for_timeout(1500)
        back = pg.screenshot(clip=box) != before
        check("Play in a hidden tab takes the new set (its glyphs, its 3D tops), drawn again on return",
              ok and t and t["set"] == "seal" and sheets == ["tops-seal.svg"] and still and back,
              f"{t and t['set']} {sheets} still {still} back {back}")
        hx.close()
        # the Chinese pages: their root is ../, their markup BeautifulSoup's
        cx = browser.new_context(viewport={"width": w, "height": h})
        cx.add_init_script("try { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(DESIGN)}) }} catch (e) {{}}")
        for path in ["zh-hans/play.html", "yue/learn-pieces.html", "zh-hant/index.html"]:
            pg = cx.new_page()
            pg.on("pageerror", lambda e, path=path: errors.append(f"{path}: {e}"))
            pg.goto(base + path, wait_until="networkidle")
            pg.wait_for_timeout(1500)
            glyphs(pg, path, "modern")
            pg.close()
        cx.close()
        check("no page error", not errors, "; ".join(errors[:3]))
        browser.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} of {len(results)} checks hold" + (f"; {len(bad)} fail" if bad else ""))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
