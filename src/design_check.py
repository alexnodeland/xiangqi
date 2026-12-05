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
palace left off) and the open pages must follow it without a reload, the game as it was. And Build's two tests download
in the design: each file opened and its slots, colors, parts and tops checked (the piece test in a slot for each of
its four filaments, the hinge test in the board's three), the card saying so, and "The original" the release's link.

And the board's script (scripts(), `--only scripts`: Mixed, Simplified Mandarin, Traditional Mandarin, Traditional
Cantonese): in each, every 2D board's words from the script's sheet (Play, Learn), Play's 3D board, the landing page's
live set and Build's case loops on the script's parts, the Design page's radio, poster and stage, every Build still with
the board's face in sight drawn again in it (and none of the pieces alone), and the board and the hinge test downloaded
in it, the script's meshes swapped in and nothing else; then a saved design keeping its script, a change of script
marked unsaved and reverted, another tab changing it mid-game, an inscription left off in a script, and an old link
reading as Mixed.

Then My designs (js/mydesigns.js): two of the reader's designs, their tops and colors apart; one chosen on the Design
page and the other in Play's look chip, while Play (mid-game), Build and the Design page are open, and each must follow;
a name changed in the look chip reaches the Design page; a cog opens the Design page at its design; a theme chosen
there and a link opened there leave the reader's designs as they were, and the link's is kept on Save to My designs.

    just design-check                       # Chromium, 1440 x 900
    just design-check --engine webkit --size 390x844

It serves docs/ itself and needs Playwright's browsers (and a GPU for the 3D: Chromium runs with Metal). Not part of
`just check`: CI has no browser.
"""

import argparse
import functools
import http.server
import io
import json
import re
import sys
import threading
import zipfile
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
# My designs: two of the reader's, their tops and colors apart (Seal on Cinnabar with a pale blue red top; Modern on the
# dark design with the palace left off), and a link's, none of them (Bronze tops, a custom red top)
MINE_A = "d=1&board=10200.11101.13405&red=13404.c8d8f0.11101&black=13404.11101.13405&tops=seal"
A_TOP = "rgb(200, 216, 240)"
MINE_B = "d=1&board=10802.10101.10201&red=10801.5a1e2a.10201&black=10801.10101.10201&off=palace&tops=modern"
LINKED = "d=1&board=11101.11100.10101&red=13500.7a2a2a.10200&black=13500.11101.11100&tops=bronze&view=board"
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
# Play's full layout (play.html?full, and the app from the Home Screen): the root's mark, the bar and colophon gone, the
# browser's bar color (theme-color) and the page's ground
FULL = r"""() => ({ full: document.documentElement.hasAttribute('data-full'),
  app: document.documentElement.hasAttribute('data-app'),
  bar: getComputedStyle(document.querySelector('.site-nav')).display,
  foot: getComputedStyle(document.querySelector('.site-foot')).display,
  theme: document.querySelector('meta[name=theme-color]').content,
  ground: getComputedStyle(document.body).backgroundColor })"""
# Build's stand-ins (js/standins.js): each still with a top in sight, drawn again live in the reader's set
STANDS = r"""() => [...document.querySelectorAll('[data-stand]')].map(e => ({ shot: e.dataset.stand,
  gallery: !!e.closest('#gallery'),
  blob: (e.tagName === 'VIDEO' ? e.poster : e.getAttribute('src') || '').startsWith('blob:'),
  tops: e.dataset.tops || null, swapped: +(e.dataset.swapped || 0), standing: 'standing' in e.dataset,
  own: 'ownTops' in e.dataset, topless: 'topless' in e.dataset, face: 'face' in e.dataset, sets: 'sets' in e.dataset,
  script: e.dataset.script || null, scripted: +(e.dataset.scripted || 0) }))"""
# a picture's pixels, summed (a stand-in drawn again in another set must be another picture)
PIXELS = r"""async (shot) => { const e = document.querySelector(`[data-stand="${shot}"]`);
  const i = new Image(); i.src = e.tagName === 'VIDEO' ? e.poster : e.src; await i.decode();
  const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let s = 0; for (let k = 0; k < d.length; k += 7) s = (s * 31 + d[k]) % 1e9;
  return s; }"""
# the rules card under print media: its pieces from the set's sheet and drawn, in the design's colors, printed exactly,
# and each side inside its card
CARD = r"""() => { const uses = [...document.querySelectorAll('.card use.glyph')], c = document.querySelector('.card');
  const disc = document.querySelector('.card .xq-pc .disc.red'), s = getComputedStyle(c);
  const sheet = u => (u.getAttribute('href').match(/tops(-[a-z]+)?\.svg/) || [''])[0];
  return { n: uses.length, sheets: [...new Set(uses.map(sheet))],
    blank: uses.filter(u => { try { return u.getBBox().width === 0; } catch (e) { return true; } }).length,
    hidden: uses.filter(u => getComputedStyle(u).visibility === 'hidden').length,
    disc: disc && getComputedStyle(disc).fill, adjust: s.printColorAdjust || s.webkitPrintColorAdjust,
    over: [...document.querySelectorAll('.card')].map(k => k.scrollHeight - k.clientHeight) }; }"""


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


def stood(pg, where, set_, viewer=True):
    """Every stand-in on a Build page drawn in the set: those in the page as each nears the screen, the viewer's as it
    opens on them. Returns {shot: pixels} of each."""
    shots = "() => [...document.querySelectorAll('main [data-stand]:not([data-topless]):not([data-sets])')]" \
            ".filter(e => !e.closest('#gallery')).map(e => e.dataset.stand)"
    for shot in pg.evaluate(shots):
        el = f"document.querySelector('[data-stand={json.dumps(shot)}]')"
        pg.evaluate(f"() => {el}.scrollIntoView({{block: 'center'}})")
        wait_for(pg, f"() => {el}.dataset.tops && !('standing' in {el}.dataset)", timeout=40000)
    if viewer:
        for shot in pg.evaluate("() => [...document.querySelectorAll("
                                "'#gallery [data-stand]:not([data-topless]):not([data-sets])')]"
                                ".map(e => e.dataset.stand)"):
            pg.evaluate("() => document.querySelector('.bc-lp').click()")
            pg.evaluate("() => { const v = document.getElementById('viewer');"
                        " const all = [...document.querySelectorAll('#gallery li')];"
                        " const at = () => all[+v.querySelector('.v-at').textContent.split(' / ')[0] - 1].dataset.view;"
                        f" while (at() !== {json.dumps(shot)}) v.querySelector('[data-step=\"1\"]').click(); }}")
            ok = wait_for(pg, "() => !document.getElementById('viewer').classList.contains('pending')", timeout=40000)
            shown = pg.evaluate("() => document.querySelector('#viewer img').src.startsWith('blob:')")
            check(f"{where}: the viewer shows {shot}'s stand-in", ok and shown)
            pg.evaluate("() => document.getElementById('viewer').close()")
    out = {}
    for r in pg.evaluate(STANDS):
        if (r["gallery"] and not viewer) or r["topless"] or r["sets"]:  # (stood in only for the board's script)
            continue
        # (the black general's top is seal in the oldest set already: Seal changes none of its four)
        none = set_ == "seal" and r["shot"] == "pieces-turn-black-general"
        drawn = r["blob"] and r["tops"] == set_ and not r["standing"] and not r["own"]
        check(f"{where}: {r['shot']} stands in, drawn in {set_}", drawn and (r["swapped"] > 0 or none), json.dumps(r))
        if r["blob"]:
            out[r["shot"]] = pg.evaluate(PIXELS, r["shot"])
    return out


# every stand-in back to its still, whole: no set, not gray, a picture that loaded (never a stand-in's freed blob)
STILLS_BACK = r"""() => [...document.querySelectorAll('main [data-stand]:not([data-sets])')]
  .filter(e => !e.closest('#gallery'))
  .every(e => {
  if (e.dataset.tops || 'standing' in e.dataset) return false;
  if (e.tagName === 'VIDEO') return !!e.poster;
  return e.complete && e.naturalWidth > 0; })"""
SHOWN = r"""() => [...document.querySelectorAll('main [data-stand]:not([data-sets])')]
  .filter(e => !e.closest('#gallery'))
  .map(e => [e.dataset.stand,
    (e.tagName === 'VIDEO' ? e.poster : e.getAttribute('src')).replace(/^blob:.*/, 'blob')])"""


def round_trip(browser, w, h, store, path, where):
    """A Build page open on the oldest tops (no design, or a design's colors alone), then another set saved in another
    tab, then the oldest again: the stand-ins come (js/standins.js loads only then), then the stills come back whole,
    recolored again for a design's colors."""
    cx = browser.new_context(viewport={"width": w, "height": h})
    seed = f" localStorage.setItem('xq-studio', {json.dumps(store)});" if store else ""
    cx.add_init_script("try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('xq-lang', 'set');" + seed +
                       " sessionStorage.setItem('seeded', '1'); } } catch (e) {}")
    pg = cx.new_page()
    pg.on("pageerror", lambda e: errors_rt.append(f"{where}: {e}"))
    pg.goto(base_rt[0] + path, wait_until="networkidle")
    for y in range(0, 9000, 600):  # (each still recolored as it nears the screen, for a design's colors)
        pg.evaluate(f"scrollTo(0, {y})")
        pg.wait_for_timeout(150)
    recolored = "() => [...document.querySelectorAll('main [data-stand]')].filter(e => !e.closest('#gallery'))" \
                ".every(e => (e.tagName === 'VIDEO' ? e.poster : e.src).startsWith('blob:'))"
    if store:
        wait_for(pg, recolored, timeout=40000)
    first = pg.evaluate(SHOWN)
    other = cx.new_page()
    other.goto(base_rt[0] + "404.html", wait_until="load")
    modern = (store or f"d=1&{FIRST}&view=board") + "&tops=modern"
    other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(modern)})")
    pg.bring_to_front()
    stood(pg, f"{where}, Modern saved in another tab", "modern", viewer=False)
    other.bring_to_front()
    if store:
        other.evaluate(f"() => localStorage.setItem('xq-studio', {json.dumps(store)})")
    else:
        other.evaluate("() => localStorage.removeItem('xq-studio')")
    pg.bring_to_front()
    ok = wait_for(pg, STILLS_BACK, timeout=30000)
    if store:
        ok = ok and wait_for(pg, recolored, timeout=40000)
    back = pg.evaluate(SHOWN)
    check(f"{where}, then the oldest again: every still back whole{', recolored' if store else ''}",
          ok and (store or back == first), f"{first} -> {back}")
    cx.close()


errors_rt, base_rt = [], [""]

# --- Build's two tests, downloaded in the design ------------------------------------------------------------------
# the piece test's parts by role (docs/js/threemf.js ROLE) and the inscriptions a design can leave off
ROLE = {"body": 1, "top disc": 2, "side text": 2, "underside saying": 2, "top glyph": 3}
INLAY = {"side text": "side", "underside saying": "saying"}
# the hinge test's parts, the board's: [its slot by the board's roles, the feature that leaves it off, where it goes]
HINGE = {"body A": 1, "body B": 1, "field A": 2, "field B": 2, "lineage": 2, "guide": 2, "lines A": 3, "lines B": 3,
         "river A": 3, "river B": 3}
HINGE_OFF = {"lineage": ("lineage", 1), "guide": ("guide", 1), "river A": ("river", 2), "river B": ("river", 2)}


def store_of(text):
    """A store's design as the files take it: {board, red, black: [3 codes or #hex]}, the features off, the set."""
    q = dict(kv.split("=", 1) for kv in text.split("&") if "=" in kv)
    colours = {g: [c if re.fullmatch(r"\d{5}", c) else "#" + c.lower() for c in q[g].split(".")]
               for g in ("board", "red", "black")}
    return colours, set(filter(None, q.get("off", "").split("."))), q.get("tops", "oldest")


def plan(colours):
    """The piece test's slots, worked out here on their own (design.js testSlots()): each filament once, the bodies
    first, then the tops, then the glyphs, red before black. -> (order, {side: [slot of each role]})"""
    order, at = [], {"red": [0, 0, 0], "black": [0, 0, 0]}
    for role in range(3):
        for side in ("red", "black"):
            c = colours[side][role]
            if c not in order:
                order.append(c)
            at[side][role] = order.index(c) + 1
    return order, at


def opened(data):
    """A 3MF's project block, each object's name, own extruder and parts' [name, extruder, id], and its meshes'
    object blocks by file and id."""
    z = zipfile.ZipFile(io.BytesIO(data))
    block = json.loads(z.read("Metadata/project_settings.config"))
    ms = z.read("Metadata/model_settings.config").decode()
    objects = []
    for m in re.finditer(r'<object id="\d+">\s*<metadata key="name" value="([^"]*)"/>\s*'
                         r'<metadata key="extruder" value="(\d+)"/>([\s\S]*?)</object>', ms):
        parts = [(p[2], int(p[3]), p[1]) for p in re.finditer(
            r'<part id="(\d+)"[^>]*>\s*<metadata key="name" value="([^"]*)"/>[\s\S]*?key="extruder" value="(\d+)"',
            m[3])]
        objects.append((m[1], int(m[2]), parts))
    meshes = {}
    for n in z.namelist():
        if n.startswith("3D/Objects/"):
            for o in re.finditer(rb'<object id="(\d+)"[\s\S]*?</object>', z.read(n)):
                meshes[o[1].decode()] = o[0]
    return block, objects, meshes


def test_prints(browser, w, h, base, store, errors, docs):
    """Each test's Download in a design: the file made in the page, opened, and checked against the design worked out
    here; the card's word and swatches; then "The original" gives the release's own link."""
    docs = Path(docs)
    cat = {c["code"]: c for c in json.loads((docs / "data" / "bambu-pla.json").read_text())["colours"]}
    hexof = lambda c: (cat[c]["hex"] if c in cat else c).upper()  # noqa: E731
    colours, off, tops = store_of(store)
    for f in ("xiangqi-coupon.3mf", "xiangqi-hinge-coupon.3mf"):
        if not (docs / "print" / f).exists():
            check(f"Build's test prints: the base file print/{f}", False,
                  "docs/print/ holds no base files: copy out/fallback/*.3mf there, as the Pages workflow does")
            return
    cx = browser.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
    cx.add_init_script("try { localStorage.setItem('xq-lang', 'set'); "
                       f"localStorage.setItem('xq-studio', {json.dumps(store)}) }} catch (e) {{}}")
    pg = cx.new_page()
    pg.on("pageerror", lambda e: errors.append(f"test prints: {e}"))
    pg.goto(base + "print.html", wait_until="networkidle")
    ok = wait_for(pg, "() => document.querySelectorAll('#dl li.test .dl-as.yours').length === 2")
    check("Build's test prints: both cards say they give your design", ok)
    got = {}
    for f in ("xiangqi-coupon.3mf", "xiangqi-hinge-coupon.3mf"):
        li = f'#dl li[data-file="{f}"]'
        word, swatches = pg.evaluate(f"() => {{ const t = document.querySelector('{li} .dl-as');"
                                     " return [t.querySelector('.t').textContent,"
                                     " t.querySelectorAll('.dl-sw i').length]; }")
        try:
            with pg.expect_download(timeout=60000) as d:
                pg.click(f"{li} .sq-dl a.btn")
            got[f] = (Path(d.value.path()).read_bytes(), d.value.suggested_filename, word, swatches)
        except Exception as e:  # (a file that can't be made gives the release's link: no download here)
            check(f"Build's test prints: {f} made in the page", False, str(e)[:120])
            cx.close()
            return
    release = {f: opened((docs / "print" / f).read_bytes()) for f in got}
    # the piece test: a slot for each filament, each part in its side's slot for its role, the tops the set's
    data, name, word, swatches = got["xiangqi-coupon.3mf"]
    block, objects, meshes = opened(data)
    order, at = plan(colours)
    n = len(order)
    check("the piece test: the file Your design names", name == "xiangqi-coupon-studio.3mf" and word == "Your design",
          f"{name}, {word}")
    check(f"the piece test: {n} slots, one a filament, in the design's colors",
          block["filament_colour"] == [hexof(c) for c in order], f"{block['filament_colour']} for {order}")
    check("the piece test's card: a swatch a slot", swatches == n, f"{swatches} of {n}")
    long = [k for k, v in release["xiangqi-coupon.3mf"][0].items() if isinstance(v, list) and len(v) == 3]
    check("the piece test's project block: every list of one a filament as long as its slots",
          all(len(block[k]) == n for k in long) and len(block["flush_volumes_matrix"]) == n * n
          and len(block["flush_volumes_vector"]) == 2 * n and len(block["inherits_group"]) == n + 2,
          str([k for k in long if len(block[k]) != n][:5]))
    bad = []
    for oname, extruder, parts in objects:
        side = oname.split(" ")[0].lower()
        if extruder != at[side][0]:
            bad.append(f"{oname}: object {extruder}")
        for part, slot, _ in parts:
            want = at[side][0] if INLAY.get(part) in off else at[side][ROLE[part] - 1]
            if slot != want:
                bad.append(f"{oname} {part}: {slot} not {want}")
    check("the piece test: every part in its side's slot for its role", len(objects) == 4 and not bad,
          "; ".join(bad[:4]))
    # the tops: the meshes that changed are exactly those of the tops the set changes (Modern changes all four)
    _, was_objects, was_meshes = release["xiangqi-coupon.3mf"]
    changed = {i for i, m in meshes.items() if m != was_meshes.get(i)}
    sets = json.loads((docs / "data" / "studio.json").read_text())["tops"]["sets"]
    want = set()
    for oname, _, parts in was_objects:
        pid = "-".join(oname.split(" ")[:2]).lower()
        if sets.get(tops, sets["oldest"])[pid] != sets["oldest"][pid]:
            want |= {i for part, _, i in parts if part in ("top disc", "top glyph")}
    check(f"the piece test: the {tops} tops swapped in, nothing else moved", want and changed == want,
          f"{len(changed)} meshes changed, {len(want)} wanted")
    # the hinge test: the board's three filaments in the board's slots, its inscriptions as the board's
    data, name, word, swatches = got["xiangqi-hinge-coupon.3mf"]
    block, objects, meshes = opened(data)
    check("the hinge test: the file Your design names",
          name == "xiangqi-hinge-coupon-studio.3mf" and word == "Your design", f"{name}, {word}")
    check("the hinge test: the board's case, face and lines in its three slots",
          block["filament_colour"] == [hexof(c) for c in colours["board"]] and swatches == 3,
          str(block["filament_colour"]))
    bad = [f"{part}: {slot}" for _, _, parts in objects for part, slot, _ in parts
           if slot != (HINGE_OFF[part][1] if part in HINGE_OFF and HINGE_OFF[part][0] in off else HINGE[part])]
    check("the hinge test: every part in the board's slot for it, the inscriptions left off in the color around them",
          len(objects[0][2]) == 10 and not bad, "; ".join(bad))
    check("the hinge test: its geometry the release's", meshes == release["xiangqi-hinge-coupon.3mf"][2])
    # "The original": the release's own file, its link
    pg.click("#dlWhich [data-as=original]")
    ok = wait_for(pg, "() => [...document.querySelectorAll('#dl li.test .dl-as .t')]"
                      ".every(t => t.textContent === 'The original')")
    links = pg.evaluate("() => [...document.querySelectorAll('#dl li.test .sq-dl a.btn')].map(a => a.href)")
    check("Build's test prints, the original chosen: the release's own links", ok and all(
        re.match(r"https://github\.com/alexnodeland/xiangqi/releases/download/v[\d.]+/xiangqi-(hinge-)?coupon\.3mf$", u)
        for u in links), str(links))
    pg.click("#dlWhich [data-as=design]")
    cx.close()



# --- the script of the board's words (Alex, 2026-12-04): Mixed, Simplified Mandarin, Traditional Mandarin, Traditional
# Cantonese. Each 2D board's river, palace and talk from the script's sheet and drawn, the rest from the released face's
FACE2D = r"""(script) => {
  const sheet = script === 'mixed' ? /\/board-face\.svg/ : new RegExp(`/board-face-${script}\\.svg`);
  const words = [...document.querySelectorAll('.face use.river, .face use.palace, .face use.talk')];
  const rest = [...document.querySelectorAll('.face use.numbers, .face use.lines, .face use.field')];
  const drawn = u => { try { return u.getBBox().width > 0; } catch (e) { return false; } };
  const shown = u => getComputedStyle(u).display !== 'none';
  return { n: words.length, wrong: words.filter(u => !sheet.test(u.getAttribute('href'))).length,
    rest: rest.length, restWrong: rest.filter(u => !/\/board-face\.svg/.test(u.getAttribute('href'))).length,
    blank: words.filter(u => shown(u) && !drawn(u)).length,
    hidden: Object.fromEntries(['river', 'palace', 'talk'].map(c =>
      [c, [...document.querySelectorAll(`.face use.${c}`)].filter(u => !shown(u)).length])),
    cls: document.documentElement.className };
}"""
FACE3D = "() => { " + BOARD3D + " return el ? el.view3d.faceScript() : null; }"
SCRIPT_NAME = {"hans": "Simplified Mandarin", "hant": "Traditional Mandarin", "yue": "Traditional Cantonese"}
# a board's file in a script: the parts it swaps for the script's (js/facescript.js PARTS)
SCRIPT_PARTS = {"xiangqi-board.3mf": ["field A", "river A", "palace A", "talk A", "field B", "river B", "palace B",
                                      "talk B"],
                "xiangqi-hinge-coupon.3mf": ["field A", "river A", "field B", "river B"]}


def boards2d(pg, where, script):
    r = pg.evaluate(FACE2D, script)
    check(f"{where}: every board's words in {script}, drawn, the rest the released face's",
          r["n"] and not r["wrong"] and not r["blank"] and r["rest"] and not r["restWrong"], json.dumps(r)[:240])
    return r


def scripts(browser, w, h, base, errors, docs, game):
    """The board's script on every surface that shows the board's words, each script in turn: the 2D boards (Play,
    Learn), the 3D boards (Play 3D, the landing page's live set, Build's case loops), the Design page, Build's stand-ins
    (the stills with the board's face in sight), and Build's downloads (the board and the hinge test opened); then a
    saved design keeping its script, an old link reading as Mixed, another tab changing it mid-game, and an inscription
    left off in a script."""
    docs = Path(docs)
    release = {f: opened((docs / "print" / f).read_bytes()) for f in SCRIPT_PARTS if (docs / "print" / f).exists()}
    for script in ("hans", "hant", "yue"):
        store = f"d=1&{FIRST}&script={script}&view=board"
        cx = browser.new_context(viewport={"width": w, "height": h}, accept_downloads=True)
        cx.add_init_script("try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(store)}); "
                           "localStorage.removeItem('xq-look'); sessionStorage.setItem('seeded', '1'); } }"
                           " catch (e) {}")

        def page_at(path, wait=1500, init=None, script=script, cx=cx):
            pg = cx.new_page()
            pg.on("pageerror", lambda e: errors.append(f"script {script} {path}: {e}"))
            if init:
                pg.add_init_script(init)
            pg.goto(base + path, wait_until="networkidle")
            pg.wait_for_timeout(wait)
            return pg
        # Play, mid-game: 2D, then 3D
        pg = page_at("play.html", 2500, f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        boards2d(pg, f"{script}: Play 2D", script)
        pg.evaluate("() => document.querySelector('button[data-style=\"3d\"]').click()")
        ok = wait_for(pg, "() => { " + BOARD3D + " const f = el && el.view3d.faceScript();"
                          f" return f && f.script === '{script}'"
                          f" && Object.values(f.on).every(s => s === '{script}'); }}",
                      timeout=40000)
        f3 = pg.evaluate(FACE3D)
        check(f"{script}: Play 3D, the board's field and words the script's", ok and f3 and len(f3["on"]) == 8,
              json.dumps(f3)[:200])
        pg.close()
        # Learn's boards
        pg = page_at("learn-pieces.html")
        boards2d(pg, f"{script}: Learn, the starting position", script)
        pg.evaluate("() => document.getElementById('horse').click()")
        pg.wait_for_timeout(1200)
        boards2d(pg, f"{script}: Learn, a piece's board to try", script)
        pg.close()
        for path in ["learn-strategy.html", "learn-reading.html"]:
            pg = page_at(path)
            boards2d(pg, f"{script}: {path}", script)
            pg.close()
        # the landing page's live set and Build's case loops, live in the script
        pg = page_at("index.html", 2500)
        pg.evaluate("() => scrollTo(0, innerHeight * 1.2)")
        ok = wait_for(pg, f"() => {{ const c = document.querySelector('.story-obj canvas[data-script]');"
                          f" return c && c.dataset.script === '{script}'; }}", timeout=45000)
        c = pg.evaluate("() => { const c = document.querySelector('.story-obj canvas[data-script]');"
                        " return c ? [c.dataset.script, +c.dataset.scripted] : null; }")
        check(f"{script}: home's live set, its board's field and words the script's", ok and c and c[1] == 8, str(c))
        pg.close()
        pg = page_at("build-case.html")
        for sel in [".obj[data-shot=flyover]", ".obj[data-shot=assemble]"]:
            pg.evaluate(f"() => document.querySelector({json.dumps(sel)}).scrollIntoView({{block: 'center'}})")
            ok = wait_for(pg, f"() => {{ const c = document.querySelector({json.dumps(sel + ' canvas[data-script]')});"
                              f" return c && c.dataset.script === '{script}'; }}", timeout=40000)
            c = pg.evaluate(f"() => {{ const c = document.querySelector({json.dumps(sel + ' canvas[data-script]')});"
                            " return c ? [c.dataset.script, +c.dataset.scripted] : null; }")
            check(f"{script}: Build's {sel}, live in the script", ok and c and c[1] == 8, str(c))
        # Build's stand-ins: every still with the board's face in sight drawn again in the script, nothing else
        for path in ["build-case.html", "print.html"]:
            if path != "build-case.html":
                pg.close()
                pg = page_at(path)
            for shot in pg.evaluate("() => [...new Set([...document.querySelectorAll('main [data-stand][data-face]')]"
                                    ".filter(e => !e.closest('#gallery')).map(e => e.dataset.stand))]"):
                el = f"document.querySelector('main [data-stand={json.dumps(shot)}]')"
                pg.evaluate(f"() => {el}.scrollIntoView({{block: 'center'}})")
                ok = wait_for(pg, f"() => {el}.dataset.script === '{script}' && !('standing' in {el}.dataset)",
                              timeout=40000)
                r = [x for x in pg.evaluate(STANDS) if x["shot"] == shot and not x["gallery"]]
                check(f"{script}: {path} {shot} stands in, its board's words the script's",
                      ok and r and r[0]["blob"] and r[0]["script"] == script and r[0]["scripted"] == 8,
                      json.dumps(r)[:200])
            # the viewer's: drawn as it opens on them (the board set up, the case shut)
            for shot in pg.evaluate("() => [...document.querySelectorAll('#gallery [data-stand][data-face]')]"
                                    ".map(e => e.dataset.stand)"):
                pg.evaluate("() => document.querySelector('.bc-lp').click()")
                pg.evaluate("() => { const v = document.getElementById('viewer');"
                            " const all = [...document.querySelectorAll('#gallery li')];"
                            " const at = () => all[+v.querySelector('.v-at').textContent.split(' / ')[0] - 1];"
                            " for (let k = 0; k < all.length && (at().querySelector('[data-stand]') || {dataset: {}})"
                            f".dataset.stand !== {json.dumps(shot)}; k++)"
                            " v.querySelector('[data-step=\"1\"]').click(); }")
                el = f"document.querySelector('#gallery [data-stand={json.dumps(shot)}]')"
                ok = wait_for(pg, f"() => {el}.dataset.script === '{script}' && !('standing' in {el}.dataset)"
                                  " && !document.getElementById('viewer').classList.contains('pending')", timeout=40000)
                shown = pg.evaluate("() => document.querySelector('#viewer img').src.startsWith('blob:')")
                check(f"{script}: {path} the viewer's {shot} stands in, in the script", ok and shown)
                pg.evaluate("() => document.getElementById('viewer').close()")
            if path == "build-case.html":  # a loop held shows its still: the stand-in, in the script
                fly = "document.querySelector('.obj[data-shot=flyover]')"
                pg.evaluate(f"() => {fly}.scrollIntoView({{block: 'center'}})")
                ok = wait_for(pg, f"() => {fly}.closest('figure').querySelector('.loopbtn')", timeout=40000)
                pg.evaluate(f"() => {{ const f = {fly}.closest('figure');"
                            " if (!f.classList.contains('held')) f.querySelector('.loopbtn').click(); }")
                pg.wait_for_timeout(800)
                r = pg.evaluate(f"() => {{ const o = {fly}, i = o.querySelector('.poster img');"
                                " return [o.closest('figure').classList.contains('held'),"
                                " getComputedStyle(o.querySelector('.poster')).opacity, i.dataset.script || null,"
                                " i.src.startsWith('blob:')]; }")
                check(f"{script}: Build's flyover held shows its still, drawn in the script",
                      ok and r[0] and r[1] == "1" and r[2] == script and r[3], str(r))
            others = [x for x in pg.evaluate(STANDS) if not x["face"] and x["script"]]
            check(f"{script}: {path} draws no stand-in of the pieces alone for a script", not others,
                  json.dumps(others)[:160])
        pg.close()
        # the Design page: its radio, its stage's board, its poster
        pg = page_at("studio.html", 2500)
        radio = pg.evaluate("() => (document.querySelector('input[name=script]:checked') || {}).value")
        poster = pg.evaluate("() => [...document.querySelectorAll('#poster use.river, #poster use.palace,"
                             " #poster use.talk')].map(u => u.getAttribute('href'))")
        ok = wait_for(pg, f"() => document.getElementById('stage').dataset.script === '{script}'"
                          " && +document.getElementById('stage').dataset.scripted === 8", timeout=40000)
        check(f"{script}: the Design page, its Script radio, poster and stage's board", radio == script and poster
              and all(f"board-face-{script}.svg" in u for u in poster) and ok, f"{radio} {poster[:1]} {ok}")
        pg.close()
        # a Chinese page of each (their root is ../): Play's boards, and the Design page's poster's sheets there
        lang = {"hans": "zh-hans", "hant": "zh-hant", "yue": "yue"}[script]
        pg = page_at(f"{lang}/play.html", 2500,
                     f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        boards2d(pg, f"{script}: {lang}/play.html", script)
        pg.close()
        pg = page_at(f"{lang}/studio.html", 2500)
        got = pg.evaluate("""async () => Promise.all([...document.querySelectorAll(
            '#poster use.river, #poster use.palace, #poster use.talk')].map(async u => {
            const h = u.getAttribute('href');
            const r = await fetch(new URL(h, location.href).href.split('#')[0]); return [h, r.ok]; }))""")
        check(f"{script}: {lang}/studio.html, the poster's words from the script's sheet, which loads there",
              len(got) == 3 and all(ok and f"board-face-{script}.svg" in h and h.startswith("../") for h, ok in got),
              str(got))
        pg.close()
        # Build's downloads: the board and the hinge test, each opened
        if release:
            pg = page_at("print.html")
            for f, names in SCRIPT_PARTS.items():
                li = f'#dl li[data-file="{f}"]'
                try:
                    with pg.expect_download(timeout=90000) as d:
                        pg.click(f"{li} .sq-dl a.btn")
                    data = Path(d.value.path()).read_bytes()
                    # kept for `just studio-proof`, which slices the files the page made (out/downloads/)
                    keep = Path(__file__).resolve().parents[1] / "out" / "downloads"
                    keep.mkdir(parents=True, exist_ok=True)
                    (keep / f.replace(".3mf", f"-{script}-studio.3mf")).write_bytes(data)
                except Exception as e:
                    check(f"{script}: {f} made in the page", False, str(e)[:120])
                    continue
                block, objects, meshes = opened(data)
                _, was_objects, was_meshes = release[f]
                ids = {name: i for _, _, parts in was_objects for name, _, i in parts}
                changed = {i for i, m in meshes.items() if m != was_meshes.get(i)}
                slots = [(n, sl) for _, _, parts in objects for n, sl, _ in parts]
                was_slots = [(n, sl) for _, _, parts in was_objects for n, sl, _ in parts]
                title = re.search(rb'<metadata name="Title">([^<]*)<', zipfile.ZipFile(io.BytesIO(data))
                                  .read("3D/3dmodel.model")).group(1).decode()
                check(f"{script}: {f} downloaded, the script's field and words swapped in, nothing else, every slot "
                      "the release's", changed == {ids[n] for n in names} and slots == was_slots
                      and title.endswith(SCRIPT_NAME[script]), f"{len(changed)} meshes changed; {title}")
            pg.close()
        cx.close()

    # a saved design keeps its script; another chosen, then it again; Play mid-game follows, its game kept
    cinnabar = CINNABAR.split("&view")[0][4:]
    mine = {"v": 2, "on": "1", "list": [{"id": "1", "name": "Hant", "text": f"d=1&{FIRST}&script=hant"},
                                         {"id": "2", "name": "Yue", "text": f"d=1&{cinnabar}&script=yue"}]}
    mx = browser.new_context(viewport={"width": w, "height": h})
    mx.add_init_script("try { if (!localStorage.getItem('xq-seeded')) { localStorage.setItem('xq-lang', 'set'); "
                       f"localStorage.setItem('xq-studio', {json.dumps(mine['list'][0]['text'] + '&view=board')}); "
                       f"localStorage.setItem('xq-designs', {json.dumps(json.dumps(mine))}); "
                       "localStorage.removeItem('xq-look'); localStorage.setItem('xq-seeded', '1'); } } catch (e) {}")
    play = mx.new_page()
    play.on("pageerror", lambda e: errors.append(f"scripts my designs play: {e}"))
    play.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
    play.goto(base + "play.html", wait_until="networkidle")
    play.wait_for_timeout(2000)
    moves = play.evaluate(GAME)
    boards2d(play, "My designs: Play in the one you're on (Traditional Mandarin)", "hant")
    studio = mx.new_page()
    studio.on("pageerror", lambda e: errors.append(f"scripts my designs studio: {e}"))
    studio.goto(base + "studio.html", wait_until="networkidle")
    studio.wait_for_timeout(2500)
    studio.evaluate("() => document.getElementById('mdBtn').click()")
    studio.wait_for_timeout(300)
    studio.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"2\"]').click()")
    ok = wait_for(play, "() => document.documentElement.classList.contains('xq-script-yue')")
    play.wait_for_timeout(1200)
    boards2d(play, "My designs: Play follows another of yours chosen on the Design page (Traditional Cantonese)", "yue")
    radio = studio.evaluate("() => document.querySelector('input[name=script]:checked').value")
    check("My designs: the Design page shows its script", ok and radio == "yue", radio)
    studio.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"1\"]').click()")
    ok = wait_for(play, "() => document.documentElement.classList.contains('xq-script-hant')")
    play.wait_for_timeout(1200)
    r = boards2d(play, "My designs: back to the first, its script kept (Traditional Mandarin)", "hant")
    kept = studio.evaluate("() => JSON.parse(localStorage.getItem('xq-designs'))")
    check("My designs: each kept with its script",
          ok and [e["text"] for e in kept["list"]] == [x["text"] for x in mine["list"]], json.dumps(kept)[:200])
    check("My designs: Play keeps its game", play.evaluate(GAME) == moves)
    # a change of script is a change: the one you're on marked unsaved, until Save or Revert
    studio.evaluate("() => document.querySelector('input[name=script][value=hans]').click()")
    ok = wait_for(studio, "() => JSON.parse(localStorage.getItem('xq-designs')).list[0].text.includes('script=hant')"
                          " && localStorage.getItem('xq-studio').includes('script=hans')")
    marked = wait_for(studio, "() => !document.getElementById('mdDot').hidden", timeout=5000)
    ok = ok and wait_for(play, "() => document.documentElement.classList.contains('xq-script-hans')")
    play.wait_for_timeout(1200)
    boards2d(play, "unsaved changes: a script changed on the Design page shows at once in Play", "hans")
    check("unsaved changes: a script changed leaves the design as saved, and marks it", ok and marked)
    studio.evaluate("() => document.getElementById('mdBtn').click()")
    studio.evaluate("() => document.getElementById('mdRevert').click()")
    ok = wait_for(studio, "() => document.getElementById('mdDot').hidden"
                          " && document.querySelector('input[name=script]:checked').value === 'hant'")
    ok = ok and wait_for(play, "() => document.documentElement.classList.contains('xq-script-hant')")
    play.wait_for_timeout(1200)
    boards2d(play, "unsaved changes: Revert, its script back as saved, in Play too", "hant")
    check("unsaved changes: Revert brings the saved script back, unmarked", ok)
    # another tab sets another script in the store: the open Play, 3D too, follows, its game kept
    play.evaluate("() => document.querySelector('button[data-style=\"3d\"]').click()")
    wait_for(play, "() => { " + BOARD3D + " return el && el.view3d.faceScript().script === 'hans'; }", timeout=30000)
    other = mx.new_page()
    other.goto(base + "404.html", wait_until="load")
    yue_off = json.dumps(f"d=1&{FIRST}&script=yue&off=talk&view=board")
    other.evaluate(f"() => localStorage.setItem('xq-studio', {yue_off})")
    other.close()
    ok = wait_for(play, "() => { " + BOARD3D + " const f = el && el.view3d.faceScript(); return f && f.script === 'yue'"
                        " && Object.values(f.on).every(s => s === 'yue'); }", timeout=30000)
    check("another tab: Play 3D follows its script, mid-game", ok and play.evaluate(GAME) == moves)
    play.evaluate("() => document.querySelector('button[data-style=\"2d\"]').click()")
    play.wait_for_timeout(1000)
    r = boards2d(play, "another tab: Play 2D in its script", "yue")
    check("leave one off, in a script: the talk off every board, the river and palace in Traditional Cantonese",
          r["hidden"]["talk"] == r["n"] // 3 and not r["hidden"]["river"] and "xq-no-talk" in r["cls"],
          json.dumps(r["hidden"]))
    mx.close()

    # an old link (no script=) reads as Mixed, and is kept as Mixed
    ox = browser.new_context(viewport={"width": w, "height": h})
    ox.add_init_script("try { localStorage.setItem('xq-lang', 'set') } catch (e) {}")
    pg = ox.new_page()
    pg.on("pageerror", lambda e: errors.append(f"old link: {e}"))
    pg.goto(base + f"studio.html#d=1&{cinnabar}&off=river&view=board", wait_until="networkidle")
    pg.wait_for_timeout(2500)
    radio = pg.evaluate("() => document.querySelector('input[name=script]:checked').value")
    stored = pg.evaluate("() => localStorage.getItem('xq-studio')")
    check("an old link reads as Mixed: its Script radio, and no script= kept", radio == "mixed" and stored
          and "script=" not in stored, f"{radio} {stored}")
    p2 = ox.new_page()
    p2.goto(base + "play.html", wait_until="networkidle")
    p2.wait_for_timeout(1500)
    r = p2.evaluate(FACE2D, "mixed")
    check("an old link: Play's boards in Mixed, the released face's words (the river left off as the link says)",
          r["n"] and not r["wrong"] and r["hidden"]["river"] == r["n"] // 3 and "xq-script" not in r["cls"],
          json.dumps(r)[:200])
    ox.close()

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
    ap.add_argument("--only", default=None, help="scripts: only the board's script")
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
        if a.only == "scripts":
            scripts(browser, w, h, base, errors, a.docs, game)
            check("no page error", not errors, "; ".join(errors[:3]))
            browser.close()
            bad = [r for r in results if not r[1]]
            print(f"\n{len(results) - len(bad)} of {len(results)} checks hold" + (f"; {len(bad)} fail" if bad else ""))
            sys.exit(1 if bad else 0)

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
        # Build's stand-ins: each Blender still with a top in sight drawn live in the set (js/standins.js), and drawn
        # again, another picture, when another tab changes only the set
        sx = browser.new_context(viewport={"width": w, "height": h})
        sx.add_init_script("try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(DESIGN)}); "
                           "sessionStorage.setItem('seeded', '1'); } } catch (e) {}")
        for path in ["print.html", "build-case.html"]:
            pg = sx.new_page()
            pg.on("pageerror", lambda e, path=path: errors.append(f"stand-ins {path}: {e}"))
            pg.goto(base + path, wait_until="networkidle")
            before = stood(pg, f"{path} (Modern)", "modern")
            other = sx.new_page()
            other.goto(base + "404.html", wait_until="load")
            seal = json.dumps(DESIGN.replace("tops=modern", "tops=seal"))
            other.evaluate(f"() => localStorage.setItem('xq-studio', {seal})")
            other.close()
            pg.bring_to_front()
            wait_for(pg, "() => [...document.querySelectorAll('main [data-stand]')]"
                         ".some(e => e.dataset.tops === 'seal')", timeout=40000)
            after = stood(pg, f"{path} (Seal, from another tab)", "seal", viewer=False)
            same = [s for s in after if s in before and after[s] == before[s] and s != "pieces-turn-black-general"]
            check(f"{path}: the stand-ins drawn again in Seal are other pictures", after and not same, str(same))
            pg.close()
        sx.close()
        # a Build page open on the oldest tops while another tab picks another set, and back
        base_rt[0] = base
        for store in (None, CINNABAR):
            for path in ["print.html", "build-case.html"]:
                who = "a design" if store else "no design"
                round_trip(browser, w, h, store, path, f"{path} ({who} on the oldest tops)")
        errors.extend(errors_rt)
        # the rules card in print: the design's pieces in its colors and set, printed exactly, each side in its card
        pg = page_at("rules-card.html", 2500)
        pg.emulate_media(media="print")
        pg.wait_for_timeout(500)
        r = pg.evaluate(CARD)
        check("the rules card in print: every piece's top from the Modern sheet, drawn and shown",
              r["n"] >= 7 and r["sheets"] == ["tops-modern.svg"] and not r["blank"] and not r["hidden"],
              json.dumps(r)[:300])
        check("the rules card in print: a red top in the design's color", r["disc"] == RED_TOP, str(r["disc"]))
        check("the rules card in print: its colors printed exactly", r["adjust"] == "exact", str(r["adjust"]))
        check("the rules card in print: each side inside its card", all(o <= 1 for o in r["over"]), str(r["over"]))
        if a.engine == "chromium":
            pdf = pg.pdf(prefer_css_page_size=True)
            pages = re.findall(rb"/Type\s*/Page[^s]", pdf)
            check("the rules card's PDF: two pages", len(pages) == 2, str(len(pages)))
        pg.close()
        # Build's two tests, downloaded in the design (another set of tops, a custom color, the river left off)
        test_prints(browser, w, h, base, DESIGN, errors, a.docs)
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
        # Play at ?full, mid-game: the same design on the same surfaces, with the bar and the colophon gone and the
        # browser's bar color the design's ground; it stays open, to follow another tab below
        full = ctx.new_page()
        full.on("pageerror", lambda e: errors.append(f"play ?full: {e}"))
        full.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        full.goto(base + "play.html?full", wait_until="networkidle")
        full.wait_for_timeout(2500)
        glyphs(full, "Play ?full (the board, the captured pieces, the sides)", "modern")
        f0 = full.evaluate(FULL)
        check("Play ?full: the full layout, the bar and the colophon gone",
              f0["full"] and f0["bar"] == "none" and f0["foot"] == "none", str(f0))
        check("Play ?full: theme-color is the design's ground", f0["theme"] == f0["ground"], str(f0))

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
        followed = wait_for(full, "() => document.documentElement.dataset.tops === 'seal'")
        full.wait_for_timeout(800)
        r = full.evaluate(PROBE, "seal")
        f1 = full.evaluate(FULL)
        check("Play ?full follows another tab: Seal on every glyph, the palace left off",
              followed and r["n"] and not r["nWrong"] and not r["blank"] and "xq-no-palace" in r["cls"],
              f"{r['nWrong']} of {r['n']} from another sheet, {r['blank']} blank")
        check("Play ?full follows another tab: theme-color the new design's ground",
              f1["theme"] == f1["ground"] and f1["ground"] != f0["ground"] and f1["full"], f"{f0} -> {f1}")
        check("Play ?full keeps its game", full.evaluate(GAME) == moves0)
        full.close()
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
        # the app from the Home Screen (navigator.standalone, as iOS says it), opened on a design of tops alone
        app = tx.new_page()
        app.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', "
                            "{ get() { return true }, configurable: true })")
        app.on("pageerror", lambda e: errors.append(f"tops only, the app: {e}"))
        app.goto(base + "play.html", wait_until="networkidle")
        app.wait_for_timeout(1500)
        glyphs(app, "tops only: Play as the app (full)", "modern", design=False)
        f = app.evaluate(FULL)
        check("tops only: Play as the app is full, the bar gone", f["full"] and f["app"] and f["bar"] == "none",
              str(f))
        app.close()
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
        pg = tx.new_page()
        pg.goto(base + "print.html", wait_until="networkidle")
        stood(pg, "tops only: Build's print cards", "modern")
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
        # nor on Build's pages, with no design or a design on the oldest tops: no stand-in, no form of another set's
        # tops, no full model (the case page's own objects, the fold first, stand live from the light ones for everyone)
        for store in (None, CINNABAR):
            for path in ["print.html", "build-case.html"]:
                bx = browser.new_context(viewport={"width": w, "height": h})
                seed = f" localStorage.setItem('xq-studio', {json.dumps(store)});" if store else ""
                bx.add_init_script("try { localStorage.setItem('xq-lang', 'set');" + seed + " } catch (e) {}")
                pg = bx.new_page()
                pg.goto(base + path, wait_until="networkidle")
                pg.wait_for_timeout(1500)
                more = r"/standins\.js|\/models\/tops\/|\/models\/(?!lite\/)[a-z-]+\.glb/"
                got = pg.evaluate("() => performance.getEntriesByType('resource').map(e => e.name)"
                                  f".filter(n => {more}.test(n))")
                who = "the oldest tops" if store else "no design"
                check(f"{who}: {path} loads no stand-in", not got, str(got[:3]))
                bx.close()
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
        # --- My designs: two of the reader's, their tops and colors apart; one chosen on the Design page, then the
        # other in Play's look chip; the open tabs follow (Play mid-game, Build, the Design page), and the designs keep
        # what they were (a theme chosen in the studio, a link opened, leave them be) ----------------------------------
        mx = browser.new_context(viewport={"width": w, "height": h})
        mine = {"v": 1, "on": "1", "list": [{"id": "1", "name": "Seal cinnabar", "text": MINE_A},
                                             {"id": "2", "name": "Modern ink", "text": MINE_B}]}
        # (seeded once for the whole context, never per tab: a tab opened later must find what the others wrote)
        mx.add_init_script("try { if (!localStorage.getItem('xq-seeded')) { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(MINE_A + '&view=board')}); "
                           f"localStorage.setItem('xq-designs', {json.dumps(json.dumps(mine))}); "
                           "localStorage.removeItem('xq-look'); localStorage.setItem('xq-seeded', '1'); } }"
                           " catch (e) {}")
        listed = ("() => JSON.parse(localStorage.getItem('xq-designs') || 'null')")
        pg = mx.new_page()
        pg.on("pageerror", lambda e: errors.append(f"my designs play: {e}"))
        pg.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        pg.goto(base + "play.html", wait_until="networkidle")
        pg.wait_for_timeout(2000)
        my_play, my_moves = pg, pg.evaluate(GAME)
        r = glyphs(my_play, "My designs: Play shows the one you're on (Seal cinnabar)", "seal", design=False)
        check("My designs: Play's red top in Seal cinnabar's color", r["disc"] == A_TOP, r["disc"])
        build = mx.new_page()
        build.on("pageerror", lambda e: errors.append(f"my designs build: {e}"))
        build.goto(base + "print.html", wait_until="networkidle")
        build.wait_for_timeout(1500)
        studio = mx.new_page()
        studio.on("pageerror", lambda e: errors.append(f"my designs studio: {e}"))
        studio.goto(base + "studio.html", wait_until="networkidle")
        studio.wait_for_timeout(2500)
        names = studio.evaluate("() => [...document.querySelectorAll('#mdList .md-pick')].map(b => b.textContent)")
        check("My designs: the Design page lists both by name", names == ["Seal cinnabar", "Modern ink"], str(names))
        # the other chosen on the Design page: the whole site follows it, Play mid-game, Build's design, the studio
        studio.evaluate("() => document.getElementById('mdBtn').click()")
        studio.wait_for_timeout(300)
        studio.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"2\"]').click()")
        ok = wait_for(my_play, "() => document.documentElement.dataset.tops === 'modern'")
        my_play.wait_for_timeout(800)
        r = my_play.evaluate(PROBE, "modern")
        check("My designs: Play follows a design chosen in another tab (Modern on every glyph)",
              ok and r["n"] and not r["nWrong"] and not r["blank"],
              f"{r['nWrong']} of {r['n']} wrong, {r['blank']} blank")
        check("My designs: Play's red top in Modern ink's color", r["disc"] == RED_TOP, r["disc"])
        check("My designs: Play's boards leave Modern ink's palace off", all(d == "none" for d in r["palace"]),
              str(r["palace"]))
        check("My designs: Play keeps its game", my_play.evaluate(GAME) == my_moves)
        ok = wait_for(build, "() => document.documentElement.classList.contains('xq-no-palace')")
        said = build.evaluate("async () => { const S = await import('./js/saved.js'); return S.read().text; }")
        check("My designs: Build follows it (its look, and the design its downloads remake)",
              ok and said and said.split("&view=")[0] == MINE_B, str(said))
        own = studio.evaluate("() => [...document.querySelectorAll('.studioband use.glyph[data-set]')]"
                              ".map(u => u.dataset.set)")
        check("My designs: the Design page's own pieces in Modern", own and all(s == "modern" for s in own),
              str(set(own)))
        kept = studio.evaluate(listed)
        check("My designs: both kept as they were, the other the one you're on",
              kept and kept["on"] == "2" and [e["text"] for e in kept["list"]] == [MINE_A, MINE_B],
              json.dumps(kept)[:200])
        # back to the first from Play's look chip: every tab follows, the Design page's list too
        my_play.evaluate("() => document.querySelector('.look-chip > summary').click()")
        ok = wait_for(my_play, "() => document.querySelector('.look-ways .cw-pick[data-way=\"my:1\"]')")
        my_play.evaluate("() => document.querySelector('.look-ways .cw-pick[data-way=\"my:1\"]').click()")
        ok = ok and wait_for(studio, "() => document.querySelector("
                                     "'#mdList .md-pick[data-id=\"1\"][aria-checked=true]')")
        ok = ok and wait_for(studio, "() => [...document.querySelectorAll('.studioband use.glyph[data-set]')]"
                                     ".every(u => u.dataset.set === 'seal')")
        r = my_play.evaluate(PROBE, "seal")
        check("My designs: chosen in the look chip, the site follows (Play, the Design page and its list)",
              ok and r["n"] and not r["nWrong"] and r["disc"] == A_TOP, f"{r['nWrong']} wrong, disc {r['disc']}")
        # renamed in place in the look chip: the checked one's name, and the Design page's list hears it
        my_play.evaluate("() => document.querySelector('.look-ways .cw-pick[aria-checked=true]').click()")
        ok = wait_for(my_play, "() => document.querySelector('.look-ways .cw-in')")
        if ok:
            my_play.fill(".look-ways .cw-in", "Seal red")
            my_play.press(".look-ways .cw-in", "Enter")
        ok = ok and wait_for(studio, "() => document.getElementById('mdName').textContent === 'Seal red'")
        check("My designs: renamed in the look chip, the Design page's name follows", ok,
              studio.evaluate("() => document.getElementById('mdName').textContent"))
        # the cog: the Design page at that design, the one you're on
        cog = my_play.evaluate("() => document.querySelector('.look-ways .cw-row:has([data-way=\"my:2\"]) .cw-cog')"
                               ".getAttribute('href')")
        at = mx.new_page()
        at.on("pageerror", lambda e: errors.append(f"my designs cog: {e}"))
        at.goto(base + cog, wait_until="networkidle")
        ok = wait_for(at, "() => document.getElementById('mdName').textContent === 'Modern ink'")
        kept = at.evaluate(listed)
        check("My designs: a cog opens the Design page at that design, the one you're on",
              ok and kept["on"] == "2" and "my=" not in at.evaluate("location.hash"), cog)
        # a theme chosen on the Design page, and a link opened there: the reader's designs keep what they were
        at.evaluate("() => document.querySelector('.theme[data-theme=\"cinnabar\"]').click()")
        at.wait_for_timeout(800)
        kept = at.evaluate(listed)
        check("My designs: a theme chosen in the studio leaves the one you were on as it was",
              kept["on"] is None and [e["text"] for e in kept["list"]] == [MINE_A, MINE_B], json.dumps(kept)[:200])
        link = mx.new_page()
        link.on("pageerror", lambda e: errors.append(f"my designs link: {e}"))
        link.goto(base + "studio.html#" + LINKED, wait_until="networkidle")
        ok = wait_for(link, "() => !document.getElementById('keepLink').hidden")
        kept = link.evaluate(listed)
        check("My designs: a link shows its design, offers to keep it, and keeps the reader's as they were",
              ok and kept["on"] is None and [e["text"] for e in kept["list"]] == [MINE_A, MINE_B],
              json.dumps(kept)[:200])
        link.evaluate("() => document.getElementById('saveLink').click()")
        link.wait_for_timeout(500)
        kept = link.evaluate(listed)
        check("My designs: Save to My designs keeps it, as the one you're on",
              len(kept["list"]) == 3 and kept["on"] == kept["list"][2]["id"]
              and kept["list"][2]["text"] == LINKED.split("&view=")[0],
              json.dumps(kept)[:200])
        # a cog clicked on the Design page itself (the same page, its address changed): that design, the one you're on,
        # no my= left in the address
        studio.bring_to_front()
        studio.evaluate("() => document.querySelector('.look-chip > summary').click()")
        cog1 = "document.querySelector('.look-ways .cw-row:has([data-way=\"my:1\"]) .cw-cog')"
        ok = wait_for(studio, f"() => {cog1}")
        studio.evaluate(f"() => {cog1}.click()")
        ok = ok and wait_for(studio, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '1'"
                                     " && document.getElementById('mdName').textContent === 'Seal red'")
        studio.wait_for_timeout(500)
        seen = studio.evaluate("() => [JSON.parse(localStorage.getItem('xq-designs')).on,"
                               " document.getElementById('mdName').textContent, location.hash.slice(-24)]")
        check("My designs: a cog on the Design page itself shows that design, the one you're on",
              ok and "my=" not in seen[2], str(seen))
        # deleted on the Design page, asked there first: the one you're on goes to its neighbor, Play follows it, the
        # others keep what they were; the last one deleted leaves the site's design as it was, kept by no one
        link.bring_to_front()
        link.evaluate("() => { if (document.getElementById('mdPop').hidden)"
                      " document.getElementById('mdBtn').click(); }")
        link.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"3\"]').click()")
        ok = wait_for(link, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '3'")
        link.evaluate("() => document.getElementById('mdDelete').click()")
        asked = link.evaluate("() => !document.getElementById('mdSure').hidden"
                              " && document.getElementById('mdSureQ').textContent")
        link.evaluate("() => document.getElementById('mdYes').click()")
        ok = ok and wait_for(link, "() => JSON.parse(localStorage.getItem('xq-designs')).list.length === 2")
        ok = ok and wait_for(my_play, "() => document.documentElement.dataset.tops === 'modern'")
        kept = link.evaluate(listed)
        check("My designs: deleted after a question in the page, Play follows its neighbor, the others as they were",
              ok and asked and kept["on"] == "2" and [e["text"] for e in kept["list"]] == [MINE_A, MINE_B],
              f"{asked} {json.dumps(kept)[:160]}")
        mx.close()
        # a reader with nothing saved changes one color on the Design page: Custom, a design nobody kept, never one of
        # theirs (the list kept once, empty, as the studio starts); the look chip checks Custom, and keeping it names it
        fx = browser.new_context(viewport={"width": w, "height": h})
        fx.add_init_script("try { localStorage.setItem('xq-lang', 'set') } catch (e) {}")
        pg = fx.new_page()
        pg.on("pageerror", lambda e: errors.append(f"my designs fresh: {e}"))
        pg.goto(base + "studio.html", wait_until="networkidle")
        pg.wait_for_function("() => document.querySelector('.studio.ready')")
        pg.evaluate("() => document.querySelector('#swatches .sw:not([aria-checked=true])').click()")
        pg.wait_for_timeout(800)
        kept = pg.evaluate(listed)
        said = pg.evaluate("() => document.getElementById('mdName').textContent")
        pg.evaluate("() => document.querySelector('.look-chip > summary').click()")
        ok = wait_for(pg, "() => document.querySelector('.look-ways .cw-pick[data-way=\"custom\"][aria-checked=true]')")
        check("My designs: a first color changed on an empty store is Custom, kept by no one",
              ok and {k: kept[k] for k in ("on", "list")} == {"on": None, "list": []} and said == "Custom",
              f"{said} {json.dumps(kept)}")
        # Custom's cog, on the Design page itself: Custom still, never taken for a link
        pg.evaluate("() => document.querySelector('.look-ways .cw-row:has([data-way=\"custom\"]) .cw-cog').click()")
        pg.wait_for_timeout(1200)
        check("My designs: Custom's cog on the Design page keeps it Custom, no link line, no my= left",
              pg.evaluate("() => document.getElementById('keepLink').hidden && !location.hash.includes('my=')")
              and {k: pg.evaluate(listed)[k] for k in ("on", "list")} == {"on": None, "list": []},
              pg.evaluate("location.hash")[-40:])
        # Custom named in the look chip is kept: one design by that name, the one you're on, Custom gone from the list
        pg.evaluate("() => document.querySelector('.look-chip > summary').click()")
        custom = "document.querySelector('.look-ways .cw-pick[data-way=\"custom\"][aria-checked=true]')"
        ok = wait_for(pg, f"() => {custom}")
        pg.evaluate(f"() => {custom}.click()")
        ok = ok and wait_for(pg, "() => document.querySelector('.look-ways .cw-in')")
        if ok:
            pg.fill(".look-ways .cw-in", "Mine at last")
            pg.press(".look-ways .cw-in", "Enter")
        ok = ok and wait_for(pg, "() => document.querySelector('.look-ways .cw-pick[data-way=\"my:1\"]"
                                 "[aria-checked=true]') && !document.querySelector('.look-ways [data-way=\"custom\"]')")
        kept = pg.evaluate(listed)
        check("My designs: Custom named in the look chip is kept by that name, the one you're on",
              ok and kept["on"] == "1" and [e["name"] for e in kept["list"]] == ["Mine at last"],
              json.dumps(kept)[:160])
        fx.close()
        # --- Unsaved changes first (Alex, 2026-12-04): a change to one of yours shows at once, everywhere, and leaves
        # it as saved until Save; marked on Design and in the look chip; a reload and another tab keep it; Revert shows
        # it as saved; leaving it for another asks first, in the page (Save, Discard, Cancel), on Design and the look
        ux = browser.new_context(viewport={"width": w, "height": h})
        two = {"v": 2, "on": "1", "list": [{"id": "1", "name": "Seal cinnabar", "text": MINE_A},
                                            {"id": "2", "name": "Modern ink", "text": MINE_B}]}
        ux.add_init_script("try { if (!localStorage.getItem('xq-seeded')) { localStorage.setItem('xq-lang', 'set'); "
                           f"localStorage.setItem('xq-studio', {json.dumps(MINE_A + '&view=board')}); "
                           f"localStorage.setItem('xq-designs', {json.dumps(json.dumps(two))}); "
                           "localStorage.setItem('xq-seeded', '1'); } } catch (e) {}")
        state = ("() => { const d = JSON.parse(localStorage.getItem('xq-designs')), k = t => t.split('&')"
                 ".filter(p => !p.startsWith('view=')).join('&'); return { on: d.on, texts: d.list.map(e => e.text),"
                 " shown: k(localStorage.getItem('xq-studio')) }; }")
        field = "() => getComputedStyle(document.documentElement).getPropertyValue('--xq-field').trim()"
        dot = "() => !document.getElementById('mdDot').hidden"
        edit = "() => document.querySelector('#swatches .sw:not([aria-checked=true])').click()"
        st = ux.new_page()
        st.on("pageerror", lambda e: errors.append(f"unsaved studio: {e}"))
        st.goto(base + "studio.html", wait_until="networkidle")
        st.wait_for_function("() => document.querySelector('.studio.ready')")
        pl = ux.new_page()
        pl.on("pageerror", lambda e: errors.append(f"unsaved play: {e}"))
        pl.add_init_script(f"try {{ sessionStorage.setItem('xq-play-game', {game}) }} catch (e) {{}}")
        pl.goto(base + "play.html", wait_until="networkidle")
        pl.wait_for_timeout(1500)
        moves1, field0 = pl.evaluate(GAME), pl.evaluate(field)
        st.bring_to_front()
        st.evaluate(edit)
        ok = wait_for(st, dot)
        s1 = st.evaluate(state)
        ok = ok and wait_for(pl, f"() => ({field})() !== {json.dumps(field0)}")
        check("Unsaved: a change to one of yours shows everywhere at once (Play too), marked on Design, kept as saved",
              ok and s1["on"] == "1" and s1["texts"] == [MINE_A, MINE_B] and s1["shown"] != MINE_A,
              json.dumps(s1)[:200])
        pl.evaluate("() => document.querySelector('.look-chip > summary').click()")
        ok = wait_for(pl, "() => document.querySelector("
                          "'.look-ways .cw-pick[data-way=\"my:1\"][aria-checked=true] .cw-dot')")
        check("Unsaved: marked in the look chip in another tab", ok)
        st.reload(wait_until="networkidle")
        st.wait_for_function("() => document.querySelector('.studio.ready')")
        check("Unsaved: a reload keeps the changes, still marked and unsaved",
              wait_for(st, dot) and st.evaluate(state) == s1, json.dumps(st.evaluate(state))[:160])
        # Save: kept in it, the mark gone (here and in the look)
        st.evaluate("() => document.getElementById('mdBtn').click()")
        st.evaluate("() => document.getElementById('mdSave').click()")
        ok = wait_for(st, "() => document.getElementById('mdDot').hidden")
        s2 = st.evaluate(state)
        ok = ok and wait_for(pl, "() => !document.querySelector('.look-ways .cw-dot')")
        check("Unsaved: Save keeps the changes in it, the mark gone on Design and in the look chip",
              ok and s2["texts"][0] == s1["shown"] and s2["texts"][1] == MINE_B, json.dumps(s2)[:200])
        # Revert: changed again, then shown as saved, everywhere
        st.evaluate(edit)
        ok = wait_for(st, dot)
        if ok:
            st.evaluate("() => document.getElementById('mdRevert').click()")
            ok = wait_for(st, "() => document.getElementById('mdDot').hidden")
        s3 = st.evaluate(state)
        check("Unsaved: Revert shows it as saved again, the mark gone",
              ok and s3["shown"] == s2["texts"][0] and s3["texts"] == s2["texts"], json.dumps(s3)[:200])
        # leaving with changes asks first, on Design: Cancel stays; Discard goes on, the one left as saved
        st.evaluate(edit)
        ok = wait_for(st, dot)
        st.evaluate("() => { if (document.getElementById('mdPop').hidden) document.getElementById('mdBtn').click(); }")
        st.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"2\"]').click()")
        asked = wait_for(st, "() => !document.getElementById('keepAsk').hidden")
        st.evaluate("() => document.getElementById('askCancel').click()")
        st.wait_for_timeout(400)
        s4 = st.evaluate(state)
        check("Unsaved: another chosen on Design asks first; Cancel stays, the changes kept",
              ok and asked and s4["on"] == "1" and s4["shown"] != s4["texts"][0] and st.evaluate(dot),
              json.dumps(s4)[:200])
        st.evaluate("() => { if (document.getElementById('mdPop').hidden) document.getElementById('mdBtn').click(); }")
        st.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"2\"]').click()")
        asked = wait_for(st, "() => !document.getElementById('keepAsk').hidden")
        st.evaluate("() => document.getElementById('askDiscard').click()")
        ok = wait_for(st, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '2'")
        ok = ok and wait_for(pl, "() => document.documentElement.dataset.tops === 'modern'")
        s5 = st.evaluate(state)
        check("Unsaved: Discard goes on to the other (Play follows), the one left as saved",
              ok and asked and s5["texts"] == s2["texts"] and s5["shown"] == MINE_B, json.dumps(s5)[:200])
        # and in the look chip, compactly: Save, then on
        st.evaluate("() => { if (document.getElementById('mdPop').hidden) document.getElementById('mdBtn').click(); }")
        st.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"1\"]').click()")
        ok = wait_for(st, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '1'")
        st.evaluate(edit)
        ok = ok and wait_for(st, dot)
        s6 = st.evaluate(state)
        pl.bring_to_front()
        ok = ok and wait_for(pl, "() => document.querySelector('.look-ways .cw-pick[aria-checked=true] .cw-dot')")
        pl.evaluate("() => document.querySelector('.look-ways .cw-pick[data-way=\"my:2\"]').click()")
        asked = wait_for(pl, "() => document.querySelector('.cw-ask')")
        pl.evaluate("() => document.querySelector('.cw-ask button[data-how=\"save\"]').click()")
        ok = ok and asked and wait_for(pl, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '2'")
        s7 = pl.evaluate(state)
        check("Unsaved: another chosen in the look chip asks compactly; Save keeps the changes, then goes on",
              ok and s7["texts"][0] == s6["shown"] and s7["shown"] == MINE_B, json.dumps(s7)[:200])
        check("Unsaved: Play keeps its game through all of it", pl.evaluate(GAME) == moves1)
        # Save a copy with changes: the copy has them and is the one you're on; the original as saved; no mark
        st.bring_to_front()
        panel = "() => { if (document.getElementById('mdPop').hidden) document.getElementById('mdBtn').click(); }"
        st.evaluate(panel)
        st.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"1\"]').click()")
        ok = wait_for(st, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '1'")
        before = st.evaluate(state)
        st.evaluate(edit)
        ok = ok and wait_for(st, dot)
        changed_to = st.evaluate(state)["shown"]
        st.evaluate(panel)
        st.evaluate("() => document.getElementById('mdCopy').click()")
        ok = ok and wait_for(st, "() => JSON.parse(localStorage.getItem('xq-designs')).list.length === 3")
        st.evaluate("() => document.getElementById('mdCancel').click()")
        s8 = st.evaluate(state)
        check("Unsaved: Save a copy keeps the changed one as a new design, the one you're on; the original as saved",
              ok and s8["on"] == "3" and s8["texts"][0] == before["texts"][0] and s8["texts"][1] == changed_to
              and st.evaluate("() => document.getElementById('mdDot').hidden"), json.dumps(s8)[:220])
        # the cog of the one you're on keeps its changes on show; another's asks first (Discard: as saved, then Design)
        st.evaluate(panel)
        st.evaluate("() => document.querySelector('#mdList .md-pick[data-id=\"1\"]').click()")
        ok = wait_for(st, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '1'")
        st.evaluate(edit)
        ok = ok and wait_for(st, dot)
        s9 = st.evaluate(state)
        pl.bring_to_front()
        pl.evaluate("() => { if (!document.querySelector('.look-chip').open)"
                    " document.querySelector('.look-chip > summary').click(); }")
        ok = ok and wait_for(pl, "() => document.querySelector("
                                 "'.look-ways .cw-pick[data-way=\"my:1\"] .cw-dot')")
        cog1 = pl.evaluate("() => document.querySelector('.look-ways .cw-row:has([data-way=\"my:1\"]) .cw-cog')"
                           ".getAttribute('href')")
        at = ux.new_page()
        at.on("pageerror", lambda e: errors.append(f"unsaved cog: {e}"))
        at.goto(base + cog1, wait_until="networkidle")
        at.wait_for_function("() => document.querySelector('.studio.ready')")
        at.wait_for_timeout(600)
        s10 = at.evaluate(state)
        check("Unsaved: the cog of the one you're on opens Design on it as shown, its changes kept and marked",
              ok and s10["on"] == "1" and s10["shown"] == s9["shown"] and at.evaluate(dot)
              and at.evaluate("() => localStorage.getItem('xq-own')") is None, json.dumps(s10)[:200])
        at.close()
        pl.bring_to_front()
        pl.evaluate("() => document.querySelector("
                    "'.look-ways .cw-row:has([data-way=\"my:2\"]) .cw-cog').click()")
        asked = wait_for(pl, "() => document.querySelector('.cw-ask')")
        with pl.expect_navigation(wait_until="networkidle"):
            pl.evaluate("() => document.querySelector('.cw-ask button[data-how=\"discard\"]').click()")
        pl.wait_for_function("() => document.querySelector('.studio.ready')")
        ok = wait_for(pl, "() => JSON.parse(localStorage.getItem('xq-designs')).on === '2'")
        s11 = pl.evaluate(state)
        check("Unsaved: another's cog asks first; Discard leaves the one you were on as saved, then Design there",
              asked and ok and s11["texts"][0] == s9["texts"][0] and s11["shown"] == MINE_B
              and pl.evaluate("() => localStorage.getItem('xq-own')") is None, json.dumps(s11)[:200])
        # + New design (Alex, 2026-12-04: "Just make a new design you can just use a plus"): with changes, asked first;
        # then exactly one more of yours, the set as released, shown on Play in another tab; its name to type at once
        p2 = ux.new_page()
        p2.on("pageerror", lambda e: errors.append(f"new design play: {e}"))
        p2.goto(base + "play.html", wait_until="networkidle")
        p2.wait_for_timeout(1200)
        st.bring_to_front()
        n0 = st.evaluate(state)
        st.evaluate(edit)
        ok = wait_for(st, dot)
        st.evaluate(panel)
        st.evaluate("() => document.getElementById('mdNew').click()")
        asked = wait_for(st, "() => !document.getElementById('keepAsk').hidden")
        st.evaluate("() => document.getElementById('askDiscard').click()")
        ok = ok and asked and wait_for(st, f"() => JSON.parse(localStorage.getItem('xq-designs')).list.length === "
                                           f"{len(n0['texts']) + 1}"
                                           f" && localStorage.getItem('xq-studio').startsWith('d=1&{FIRST}')")
        s12 = st.evaluate(state)
        named = st.evaluate("() => [document.activeElement.id, document.getElementById('mdInput').value,"
                            " document.getElementById('mdName').textContent]")
        check("New design: with changes it asks first; then exactly one more of yours, the set as released, the one "
              "you're on, its name to type", ok and s12["texts"][:-1] == n0["texts"]
              and s12["texts"][-1] == f"d=1&{FIRST}" and s12["shown"] == f"d=1&{FIRST}"
              and named[0] == "mdInput" and named[1] == named[2],
              f"{json.dumps(s12)[:160]} {named}")
        ok = wait_for(p2, "() => !document.documentElement.classList.contains('xq-saved')"
                          " && !document.documentElement.dataset.tops")
        check("New design: Play in another tab shows it (the set as released: no design's look, the oldest tops)", ok)
        st.keyboard.type("Fresh start")
        st.keyboard.press("Enter")
        ok = wait_for(st, "() => JSON.parse(localStorage.getItem('xq-designs')).list.slice(-1)[0].name"
                          " === 'Fresh start'")
        check("New design: typed at once, its name kept", ok)
        ux.close()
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
        # --- the board's script (Alex, 2026-12-04) --------------------------------------------------------------------
        scripts(browser, w, h, base, errors, a.docs, game)
        check("no page error", not errors, "; ".join(errors[:3]))
        browser.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} of {len(results)} checks hold" + (f"; {len(bad)} fail" if bad else ""))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
