# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0", "pillow"]
# ///
"""The site's performance budgets, measured in a browser (2026-12-03, Alex: "The website is a bit slow on the homepage
on mobile now… do a performance optimization across the whole site"). Each budget is one the performance work met, with
room; a change that breaks one brings back what it fixed:

- before its first paint, no page asks another origin for a stylesheet or a font (the fonts were three stylesheets from
  Google, five with jsDelivr's on the Simplified pages; a module script, which waits for no paint, may come from
  jsDelivr), and the stylesheets it waits on come to at most CSS_KB (gzip, as GitHub
  Pages serves them);
- (Build's standing objects shared one WebGL context from 2026-12-03 until it was reverted on 2026-12-04: they
  flickered on Alex's iPhone. Their contexts are counted and printed, not budgeted, until a shared one is seen whole on
  iOS: the simulator, `xcrun simctl`, then his phone);
- the head's 象 cycle, on screen with nothing else moving, spends at most HEAD_LAYOUT_MS ms a second laying the page out
  on a phone's CPU (Chromium at 4x; its cursor moved by a layout a frame, about 12 ms a second, now about 3);
- Play's service worker (sw.js, 2026-12-04) is registered after the page's load, never before its first paint, and a
  page it controls (Play, and the English pages under its scope) paints as soon as the same page without it: a second
  load of each, with the worker and without, VISITS_SW times, the medians at most SW_SLACK_MS apart (printed: the
  first paints with and without);
- a Chinese page's first screen is drawn by the faces it preloads (its own first-screen faces, src/i18n.py FIRST, and
  the Latin it draws from): with every other font refused, its window at a phone's size and a desktop's is pixel for
  pixel what it is with all of them (its Chinese stood in a fallback font for 0.6-1.3 s on Fast 4G at 4x, till its
  language's whole faces came).

    just perf-budget                     # 390 x 844 at DPR 3, Chromium; --engine webkit for Safari's engine
    just perf-budget --first             # only the first screens (--design 'd=1&board=…': with a design saved)

It serves docs/ itself and needs Playwright's browsers. Not part of `just check`: CI has no browser; tests/perf.test.mjs
holds the code that keeps each.
"""

import argparse
import functools
import gzip
import http.server
import json
import re
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

DOCS = Path(__file__).resolve().parent.parent / "docs"
CSS_KB = 80
VISITS_SW = 7
SW_SLACK_MS = 60
VISITS = 10
HEAD_LAYOUT_MS = 6
PAGES = ["index.html", "play.html", "play.html?full", "guide.html", "learn-pieces.html", "learn-reading.html",
         "learn-strategy.html", "learn-talk.html", "studio.html", "print.html", "build-pauses.html", "build-case.html",
         "sources.html",
         "zh-hans/index.html", "zh-hant/index.html", "yue/index.html", "zh-hans/learn-talk.html"]
GZ = {".html", ".css", ".js", ".json", ".svg", ".glb"}
# the first screens: each Chinese page at a phone's size and a desktop's, with every font it doesn't preload refused
FIRST_LANGS = ["zh-hant", "zh-hans", "yue"]
FIRST_VIEWS = [(390, 844, True), (1440, 900, False)]
FONT = re.compile(r".*\.woff2(\?.*)?$")
# pages with no first-screen faces of their own (src/i18n.py UNMEASURED, with why: the offline page, which only Play's
# worker serves, from its cache)
UNMEASURED = {"offline.html"}
HOOK = r"""(() => { const W = window.__gl = [], P = HTMLCanvasElement.prototype, g = P.getContext;
  P.getContext = function (k, o) {
    const c = g.call(this, k, o), by = (new Error().stack || '').includes('story.js') ? 'story' : 'other';
    if (c && /webgl/.test(k) && !W.some(x => x.c === c)) W.push({ c, by });
    return c;
  }; })()"""


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
    daemon_threads = True

    def handle_error(self, request, client_address):  # a page closed mid-download
        pass


class Pages(http.server.SimpleHTTPRequestHandler):
    """As GitHub Pages answers: gzip for its text types and the models."""
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = Path(self.translate_path(self.path))
        if path.is_dir():
            path = path / "index.html"
        if path.suffix in GZ and path.is_file() and "gzip" in self.headers.get("Accept-Encoding", ""):
            body = gzip.compress(path.read_bytes(), 6)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(str(path)))
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


def first_shots(browser, args, base, page, w, h, mobile):
    """A Chinese page's window, as it ends, with every font and with only those it preloads."""
    html = (Path(args.docs) / page).read_text(encoding="utf-8")
    first = re.search(r"\)\((\[\"\.\./fonts/first/[^]]*\])", html)  # its own, preloaded by a script on a cold load
    preloaded = {h.replace("../", "/", 1) for h in re.findall(r'<link rel="preload" href="([^"]+\.woff2[^"]*)"', html)
                 + (json.loads(first.group(1)) if first else [])}
    keep = lambda r: r.continue_() if any(r.request.url.endswith(h) for h in preloaded) else r.abort()
    shots = []
    for refuse in (False, True):
        ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2,
                                  is_mobile=mobile and args.engine == "chromium", has_touch=mobile,
                                  reduced_motion="reduce", service_workers="block")  # (a first visit's)
        ctx.add_init_script("try{localStorage.setItem('xq-lang','set');%s}catch(e){}" % (
            "localStorage.setItem('xq-studio',%s)" % json.dumps(args.design) if args.design else ""))
        pg = ctx.new_page()
        if refuse:
            pg.route(FONT, keep)
        pg.goto(base + page, wait_until="networkidle")
        pg.evaluate("document.fonts.ready")
        pg.add_style_tag(content="canvas{visibility:hidden!important}")
        pg.wait_for_timeout(700)
        shots.append(pg.screenshot(animations="disabled", caret="hide"))
        ctx.close()
    return shots


def differs(a, b):
    """How many pixels of two screenshots differ by more than antialiasing's noise."""
    import io

    from PIL import Image, ImageChops
    d = ImageChops.difference(Image.open(io.BytesIO(a)).convert("RGB"), Image.open(io.BytesIO(b)).convert("RGB"))
    return sum(d.convert("L").point(lambda v: 255 if v > 24 else 0).histogram()[255:])


def serve(docs):
    server = Server(("127.0.0.1", 0), functools.partial(Pages, directory=docs))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default="chromium")
    ap.add_argument("--docs", default=str(DOCS), help="another copy of the site (an older one, to see it fail)")
    ap.add_argument("--first", action="store_true", help="only the first screens")
    ap.add_argument("--design", default="", help="the first screens with this design saved (xq-studio), as a reader "
                    "who made one in Design sees them")
    args = ap.parse_args()
    base, fails = serve(args.docs), []

    def fail(msg):
        fails.append(msg)
        print("  FAIL", msg, flush=True)

    with sync_playwright() as p:
        launch = getattr(p, args.engine).launch
        browser = launch(args=["--use-angle=metal", "--enable-gpu"]) if args.engine == "chromium" else launch()

        def page(motion="no-preference"):
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True,
                                      has_touch=True, reduced_motion=motion)
            ctx.add_init_script(HOOK)
            ctx.add_init_script("try{localStorage.setItem('xq-lang','set')}catch(e){}")
            return ctx, ctx.new_page()

        # --- a Chinese page's first screen in the faces it preloads: the same window with every other font refused
        for lang in FIRST_LANGS:
            for name in [p.name for p in sorted(Path(args.docs).glob(lang + "/*.html")) if p.name not in UNMEASURED]:
                for w, h, mobile in FIRST_VIEWS:
                    for _ in range(2):  # (once more if they differ: a frame caught mid-change isn't a fallback face)
                        shots = first_shots(browser, args, base, f"{lang}/{name}", w, h, mobile)
                        if differs(*shots) == 0:
                            break
                    if differs(*shots):
                        fail(f"{lang}/{name} at {w}x{h}: its first screen isn't all in the faces it preloads "
                             f"({differs(*shots)} pixels differ with the others refused)")
            print(f"{lang + '/':24} the first screens in the faces they preload, at "
                  f"{' and '.join('%dx%d' % v[:2] for v in FIRST_VIEWS)}: checked", flush=True)
        if args.first:
            browser.close()
            print("ok" if not fails else f"{len(fails)} over budget")
            sys.exit(1 if fails else 0)

        # --- before the first paint: nothing from elsewhere, and not much of its own
        for name in PAGES:
            ctx, pg = page()
            got = []
            pg.on("requestfinished", lambda r, got=got: got.append(r))
            pg.goto(base + name, wait_until="load")
            pg.wait_for_function("performance.getEntriesByName('first-contentful-paint').length", timeout=30000)
            fcp = pg.evaluate("performance.getEntriesByName('first-contentful-paint')[0].startTime"
                              " + performance.timeOrigin")
            early = [r for r in got if r.timing["startTime"] <= fcp]
            other = sorted({r.url.split("/")[2] for r in early if not r.url.startswith(base)
                            and r.resource_type in ("stylesheet", "font")})
            css = sum(r.sizes()["responseBodySize"] for r in early if r.resource_type == "stylesheet") / 1024
            print(f"{name:24} before the first paint: {css:5.1f} kB of stylesheets, from elsewhere: "
                  f"{other or 'nothing'}",
                  flush=True)
            if other:
                fail(f"{name}: before its first paint it asks {other}")
            if css > CSS_KB:
                fail(f"{name}: {css:.0f} kB of stylesheets before its first paint (budget {CSS_KB})")
            ctx.close()

        # --- Play's worker: registered after the load; a page it controls paints as soon as without it (--docs an older
        # copy with no worker: the first paints alone, as they were)
        has_sw = (Path(args.docs) / "sw.js").exists()
        reg = ("(() => { const sw = navigator.serviceWorker; if (!sw) return; const r = sw.register.bind(sw);"
               " sw.register = (...a) => { window.__xqReg = performance.now(); return r(...a); }; })()")
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        ctx.add_init_script(reg)
        ctx.add_init_script("try{localStorage.setItem('xq-lang','set')}catch(e){}")
        pg = ctx.new_page()
        pg.goto(base + "play.html", wait_until="load")
        if has_sw:
            pg.wait_for_function("window.__xqReg !== undefined", timeout=15000)
        at, load, fcp = pg.evaluate("[window.__xqReg ?? -1, performance.getEntriesByType('navigation')[0].loadEventEnd,"
                                    " performance.getEntriesByName('first-contentful-paint')[0].startTime]")
        if has_sw:
            print(f"{'play.html':24} its worker registered {at - load:.0f} ms after the load "
                  f"(the first paint at {fcp:.0f} ms)", flush=True)
        if has_sw and (at < load or at < fcp):
            fail(f"play.html: its worker registered at {at:.0f} ms, before the load ({load:.0f} ms) or the first paint")
        ctx.close()
        first = "performance.getEntriesByName('first-contentful-paint')[0].startTime"
        for name in ("play.html", "index.html"):
            times = {}
            for worker in ("block", "allow"):
                ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True,
                                          has_touch=True, service_workers=worker)
                ctx.add_init_script("try{localStorage.setItem('xq-lang','set')}catch(e){}")
                pg = ctx.new_page()
                pg.goto(base + "play.html", wait_until="load")  # (Play registers the worker, whose scope is every page)
                if worker == "allow" and has_sw:
                    pg.wait_for_function("navigator.serviceWorker.controller", timeout=30000)
                    pg.wait_for_timeout(1500)
                got = []
                for _ in range(VISITS_SW):
                    pg.goto(base + name, wait_until="load")
                    pg.wait_for_function("performance.getEntriesByName('first-contentful-paint').length",
                                         timeout=30000)
                    got.append(pg.evaluate(first))
                    if worker == "allow" and has_sw and not pg.evaluate("!!navigator.serviceWorker.controller"):
                        fail(f"{name}: not controlled by the worker")
                times[worker] = sorted(got)[len(got) // 2]
                ctx.close()
            print(f"{name:24} a second load's first paint: {times['block']:.0f} ms without the worker, "
                  f"{times['allow']:.0f} ms with it (medians of {VISITS_SW})", flush=True)
            if times["allow"] > times["block"] + SW_SLACK_MS:
                fail(f"{name}: with the worker its first paint is {times['allow'] - times['block']:.0f} ms later")

        # --- Build's objects: one context however often they come back
        for name, shots in (("build-pauses.html", ["explode"]), ("build-case.html", ["fold", "flyover", "assemble"])):
            ctx, pg = page()
            pg.goto(base + name, wait_until="load")
            for _ in range(VISITS):
                for s in shots:
                    pg.evaluate(f"document.querySelector('.obj[data-shot={s}]').scrollIntoView({{block: 'center'}})")
                    pg.wait_for_timeout(1500)
                if len(shots) == 1:
                    pg.evaluate("scrollTo(0, document.documentElement.scrollHeight)")
                    pg.wait_for_timeout(1200)
            made = pg.evaluate("__gl.filter(x => x.by === 'story').length")
            print(f"{name:24} {VISITS} visits of {', '.join(shots)}: {made} WebGL contexts made by its objects",
                  flush=True)
            # (counted, not budgeted: see the docstring; one a visit is the code that showed no flicker on an iPhone)
            ctx.close()

        # --- the head's cycle: layouts a second while it runs, nothing else moving (its live set not built)
        if args.engine == "chromium":
            ctx, pg = page()
            pg.route(re.compile(r".*/js/loops\.js.*"), lambda r: r.abort())
            pg.goto(base + "index.html", wait_until="load")
            pg.wait_for_timeout(2500)
            cdp = ctx.new_cdp_session(pg)
            cdp.send("Performance.enable")
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
            m = lambda: {x["name"]: x["value"] for x in cdp.send("Performance.getMetrics")["metrics"]}
            a, t0 = m(), time.time()
            pg.wait_for_timeout(6000)
            b, dt = m(), time.time() - t0
            ms = (b["LayoutDuration"] - a["LayoutDuration"]) * 1000 / dt
            print(f"{'index.html':24} the head's cycle: {ms:.1f} ms a second of layout at 4x", flush=True)
            if ms > HEAD_LAYOUT_MS:
                fail(f"index.html: the head's cycle spends {ms:.1f} ms a second laying the page out "
                     f"(budget {HEAD_LAYOUT_MS})")
            ctx.close()
        browser.close()
    print("ok" if not fails else f"{len(fails)} over budget")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
