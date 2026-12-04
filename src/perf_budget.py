# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0"]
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
  on a phone's CPU (Chromium at 4x; its cursor moved by a layout a frame, about 12 ms a second, now about 3).

    just perf-budget                     # 390 x 844 at DPR 3, Chromium; --engine webkit for Safari's engine

It serves docs/ itself and needs Playwright's browsers. Not part of `just check`: CI has no browser; tests/perf.test.mjs
holds the code that keeps each.
"""

import argparse
import functools
import gzip
import http.server
import re
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

DOCS = Path(__file__).resolve().parent.parent / "docs"
CSS_KB = 80
VISITS = 10
HEAD_LAYOUT_MS = 6
PAGES = ["index.html", "play.html", "guide.html", "learn-pieces.html", "learn-reading.html", "learn-strategy.html",
         "learn-talk.html", "studio.html", "print.html", "build-pauses.html", "build-case.html", "sources.html",
         "zh-hans/index.html", "zh-hant/index.html", "yue/index.html", "zh-hans/learn-talk.html"]
GZ = {".html", ".css", ".js", ".json", ".svg", ".glb"}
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


def serve(docs):
    server = Server(("127.0.0.1", 0), functools.partial(Pages, directory=docs))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", default="chromium")
    ap.add_argument("--docs", default=str(DOCS), help="another copy of the site (an older one, to see it fail)")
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
