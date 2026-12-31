# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0", "beautifulsoup4==4.12.3", "opencc-python-reimplemented==0.1.7", "segno==1.6.6"]
# ///
"""What each Chinese page shows before a scroll, measured in a browser, for its own first-screen faces (2026-12-04,
Alex: the Chinese pages should paint in their own fonts from the first frame, as the English ones do: "Yes, as a
follow-up").

    uv run --script src/first_screen.py    # in `just first-screen`, which then cuts the fonts and writes the
                                           # pages; after `just i18n` names a head character its faces lack

A Chinese page's fonts are its language's subsets, about 300 kB a weight, too large to preload without holding up its
first paint: until they came, its first screen showed its Chinese in a fallback font (0.6-1.3 s in Chromium on Fast 4G
at 4x CPU). So each page also has small faces of its own with just what its first screen shows (src/fonts.py cuts
them; src/i18n.py preloads them and declares them after the language's sheet, the same families with those
characters as their unicode-range, so they draw the first screen and the whole faces the rest, glyph for glyph the
same).

For each Chinese page, at three phone sizes and three desktop ones, every character the window shows (and every one of
the page's head, i18n.FIRST_HEAD: the bar, the page head with its mark, title, lede and buttons, Play's title, the
chapters' strip, shown or not), with the font it is set in (the family stack, weight and style); also as a slow line
shows the page (Save-Data: Design's model waits for a button), while the models are still coming (their loading
lines) and with a design saved (Ink and jade: the notes a saved design brings; a design's own color names vary).
Writes data/first-screen.json: per language and page, {"<weight> <style> | <font-family>": characters}. Chromium
(the layout and the fonts the stylesheets ask for are the same in WebKit; `just perf-budget` checks both).
It serves docs/ itself, as `just i18n` would write it, and needs Playwright's Chromium.
"""

import asyncio
import functools
import json
import os
import sys
import threading
import unicodedata

from playwright.async_api import async_playwright

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import i18n  # noqa: E402
from perf_budget import Pages, Server  # noqa: E402

OUT = os.path.join(i18n.ROOT, "data", "first-screen.json")
# phones (small, common, large) and desktops (a small laptop, a common one, a large screen)
VIEWS = [(320, 568, True), (390, 844, True), (430, 932, True), (1024, 768, False), (1440, 900, False),
         (1920, 1080, False)]
# the slow line's state, the models' loading lines, and a reader's saved design (its notes, Play's "in your colors"),
# at the phone and the desktop most read on
STATES = {(390, 844), (1440, 900)}
DESIGN = "d=1&board=11101.11100.10101&red=13500.11100.10200&black=13500.11101.11100"  # Ink and jade
MODELS = r".*\.(glb|obj|gltf|bin)(\?.*)?$"
WIDE = 6  # pages measured at once
ROUNDS = 2  # every page measured twice over, the union kept: a script's timing under load can hide a line once
SLOW = ("Object.defineProperty(navigator, 'connection', "
        "{value: {saveData: true, effectiveType: '4g'}, configurable: true});")
COLLECT = r"""([head, skip]) => {
  const W = innerWidth, H = innerHeight, out = {};
  const font = el => { const s = getComputedStyle(el); return `${s.fontWeight} ${s.fontStyle} | ${s.fontFamily}`; };
  const add = (el, text) => { const k = font(el); out[k] = (out[k] || "") + text; };
  const skipped = el => !!el.closest(skip);
  // the head, shown or not (a state the reader brings about later, an alternate line)
  for (const r of document.querySelectorAll(head)) {
    const tw = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) { const el = n.parentElement; if (el && !skipped(el)) add(el, n.nodeValue); }
  }
  // what the window shows: each character drawn inside it
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), r = document.createRange();
  for (let n; (n = tw.nextNode());) {
    const t = n.nodeValue, el = n.parentElement;
    if (!el || !t.trim() || skipped(el)) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true })) continue;
    r.selectNodeContents(n);
    const all = r.getBoundingClientRect();
    if (!all.width || all.bottom <= 0 || all.top >= H || all.right <= 0 || all.left >= W) continue;
    let shown = "";
    for (let i = 0; i < t.length; i++) {
      r.setStart(n, i); r.setEnd(n, i + 1);
      for (const b of r.getClientRects()) {
        if (b.width && b.height && b.bottom > 0 && b.top < H && b.right > 0 && b.left < W) { shown += t[i]; break; }
      }
    }
    if (shown) add(el, shown);
  }
  return out;
}"""


async def measure(browser, base, page, w, h, mobile, state):
    # (a first visit: no worker, and none that Play's page registers once loaded, whose fetches the routes wouldn't see)
    ctx = await browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=mobile,
                                    has_touch=mobile, service_workers="block")
    await ctx.add_init_script("try{localStorage.setItem('xq-lang','set')}catch(e){}")
    if state == "slow":
        await ctx.add_init_script(SLOW)
    if state == "design":
        await ctx.add_init_script("try{localStorage.setItem('xq-studio',%s)}catch(e){}" % json.dumps(DESIGN))
    pg = await ctx.new_page()
    held = []
    if state == "loading":  # the models never come: the page stays as it is while they load
        await pg.route(__import__("re").compile(MODELS), lambda r: held.append(r))
    # what a script writes once its data or model is in (Build's ruler, Play's setup) too: the network idle, but for
    # the models held back
    await pg.goto(base + page, wait_until="load" if state == "loading" else "networkidle", timeout=90000)
    await pg.evaluate("document.fonts.ready")
    got = {}
    for wait in (900, 1600):  # and again a little later: what a script writes once settled (a saved design's note)
        await pg.wait_for_timeout(wait)
        for k, v in (await pg.evaluate(COLLECT, [i18n.FIRST_HEAD, i18n.FIRST_SKIP])).items():
            got[k] = got.get(k, "") + v
    for r in held:
        await r.abort()
    await ctx.close()
    return got


def serve(outputs):
    """docs/ as `just i18n` would write it (its outputs over the files on disk: the check may be failing, so it hasn't
    written them), as GitHub Pages answers."""
    class Built(Pages):
        def do_GET(self):
            path = os.path.realpath(self.translate_path(self.path))
            if os.path.isdir(path):
                path = os.path.join(path, "index.html")
            if path not in outputs:
                return super().do_GET()
            body = outputs[path].encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    server = Server(("127.0.0.1", 0), functools.partial(Built, directory=i18n.DOCS))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


async def main():
    outputs, _, _ = i18n.build()
    base = serve({os.path.realpath(k): v for k, v in outputs.items()})
    jobs = [(d, tag, page, view, state) for _ in range(ROUNDS) for d, tag in i18n.LANGS.items() for page in i18n.PAGES
            if page not in i18n.UNMEASURED
            for view in VIEWS for state in (["", "slow", "loading", "design"] if view[:2] in STATES else [""])]
    found = {}
    gate = asyncio.Semaphore(WIDE)
    async with async_playwright() as p:
        browser = await p.chromium.launch()

        async def one(job):
            d, tag, page, (w, h, mobile), state = job
            async with gate:
                got = await measure(browser, base, f"{d}/{page}", w, h, mobile, state)
            mine = found.setdefault(tag, {}).setdefault(page, {})
            for k, text in got.items():
                mine.setdefault(k, set()).update(c for c in text if unicodedata.category(c) != "Cc")
        done = 0
        for job in asyncio.as_completed([one(j) for j in jobs]):
            await job
            done += 1
            if done % 50 == 0 or done == len(jobs):
                print("%d of %d measured" % (done, len(jobs)), flush=True)
        await browser.close()
    out = {"_about": "src/first_screen.py (`just first-screen`): what each Chinese page shows before a scroll, at "
                     "%s, and its head (i18n.FIRST_HEAD) shown or not, by the font it is set in; src/fonts.py cuts "
                     "each page's first-screen faces from it" % ", ".join("%dx%d" % v[:2] for v in VIEWS),
           "pages": {tag: {page: {k: "".join(sorted(v)) for k, v in sorted(entries.items()) if v}
                           for page, entries in sorted(pages.items())}
                     for tag, pages in sorted(found.items())}}
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=False) + "\n")
    for tag, pages in out["pages"].items():
        print(tag, {p: len(set("".join(e.values()))) for p, e in pages.items()})
    print("wrote", os.path.relpath(OUT, i18n.ROOT), "(then `just fonts`)")


if __name__ == "__main__":
    asyncio.run(main())
