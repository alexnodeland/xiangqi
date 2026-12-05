# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0"]
# ///
"""Play's stage on a phone, measured in a browser: an app's screen (Alex, 2026-12-02: "still a lot of unused blank space
over here"; "it should still be full screen because it is an application… center the board in that area"). The
buttons lie on the screen's foot, the board in the middle of the room between the title and whose move, no other band
opens between the rows, nothing overflows sideways, and the page says no error.

At each size, language and state it lays out docs/play.html as a reader sees it and measures the ink of each row of
the stage, top to bottom: the title (or whose move, on a short phone), the board, what each side has taken, whose
move, the context row's one thing, the buttons. The buttons must end within a few px of the screen's foot; on a tall
phone the room above the board and below it must be within a few px of each other (on a shorter one the room below
is the piles' at least); no other gap may exceed --limit (an empty context row is the widest, its box and two gaps).

    just play-gaps                      # 320x568 375x667 390x844 430x932, EN 繁 简 粵, in 2D: before a game, the first
                                        # move's cue, a hint, nothing to say, check, an attacker looked at, a result
    just play-gaps --styles 2d,3d --sizes 390x844,430x932
    just play-gaps --full               # the same at play.html?full (the full layout: no bar, the screen's own)

It serves docs/ itself and needs Playwright's Chromium (or --engine webkit). Not part of `just check`: CI has no
browser; tests/play-stage.test.mjs holds the rules that make it so.
"""

import argparse
import functools
import http.server
import json
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

DOCS = Path(__file__).resolve().parents[1] / "docs"
MID = ["h2e2", "h9g7", "e2e6", "g6g5", "e6e3", "b9c7", "h0g2", "a9a8"]  # a game with a capture, at the reader's turn
# games found by random playouts with docs/js/moves.js: red to move in check; a black horse across the river attacking
# two of red's pieces (at x 2, y 6); red checkmates black
CHECK = """b2b9 b7d7 h2h9 h7h3 h9f9 d7g7 b0c2 h3h5 f9d9 g7g3 b9b3 g3c3
d9a9 c9a7 a9g9 h5h7 c2a1 i9g9 b3b0 g9f9 a1c2 c3c0""".split()
ATTACK, ATTACKER = CHECK[:12], (2, 6)
MATE = """h2h4 c6c5 b2b9 h7h0 i0h0 a9b9 h4h3 c5c4 c3c4 e6e5 b0a2 b7b0 e0e1 b9b8 a2b0 b8b0 a0b0 g9e7 h3h2 c9a7 c0e2 e7c9
b0b7 i6i5 b7a7 c9a7 g0i2 d9e8 i2g4 e8d9 c4c5 a7c5 e2c0 g6g5 c0e2 g5g4 e2g4 i9i7 h2i2 i5i4 i3i4 e9e8 h0h9 i7i4
h9f9 i4g4 f9d9 g4g3 i2i9 g3e3 e1f1 e3a3 d9g9 a6a5 f0e1 a3e3 g9g8 e8e7 g8c8 e3e1 f1e1 e5e4 c8c9 e7e8 c9c5 e8d8
c5a5 d8d7 i9e9 e4d4 e1e2 d7d8 a5b5 d4c4 e2e1 c4c3 e9e3 d8d7 e3e2 c3c2 e2e7 d7d8 e7i7 c2c1 i7i2 d8d7 i2i4 c1c0
b5d5""".split()
GAMES = {"hint": MID, "quiet": MID, "check": CHECK, "attack": ATTACK, "result": MATE}
QUIET = {"told": True, "enemy": True, "card": True, "read": True}  # the first-time cues already given

MEASURE = r"""() => {
  const vis = el => !!el && !el.hidden && el.getClientRects().length > 0
    && getComputedStyle(el).visibility !== "hidden";
  const box = els => {
    let t = 1e9, b = -1e9;
    for (const e of els) {
      if (!vis(e)) continue;
      const q = e.getBoundingClientRect();
      if (q.height) { t = Math.min(t, q.top); b = Math.max(b, q.bottom); }
    }
    return t < 1e9 ? { top: t, bottom: b } : null;
  };
  const $ = s => document.querySelector(s), on = $("#game").classList.contains("on"), rows = [];
  const add = (name, b) => { if (b) rows.push({ name, ...b }); };
  add("top", box([$(".play-title"), $(".gbar")]));
  add("board", box([$("#field")]));
  add("taken", box([...document.querySelectorAll(".taken .tk")]));
  add("turn", box([...$("#hud-turn").children]));
  add("lede", box([$("#lede")]));
  const ctx = $("#hud-ctx");
  add("ctx", box([...ctx.querySelectorAll("p, button, .ctx-badge, .ctx-top")]));
  add("act", box(on ? [$(".controls")] : [$("#pre-act")]));
  for (const r of rows) { r.top = Math.round(r.top); r.bottom = Math.round(r.bottom); }
  // the context row's ink, each part within its box (its box clips: overflow hidden, a fixed height)
  const cr = ctx.getBoundingClientRect();
  const parts = ctx.querySelectorAll("p, .btn, .ctx-badge, .ctx-top, .ctx-verdict, .ctx-text");
  const clip = [...parts].filter(vis).filter(e => {
    const q = e.getBoundingClientRect();
    return q.height && (q.top < cr.top - 1 || q.bottom > cr.bottom + 1
      || q.left < cr.left - 1 || q.right > cr.right + 1
      || (e.matches(".btn") && e.scrollWidth > e.clientWidth + 1));  // (or its words past a button's edge)
  }).map(e => (e.className.baseVal ?? e.className).toString().split(" ")[0] || e.tagName);
  rows.sort((a, b) => a.top - b.top);
  // rows sharing a line are one (on a short phone whose move is in the top row)
  const out = [];
  for (const r of rows) {
    const p = out[out.length - 1];
    if (p && r.top < p.bottom - 4) { p.name += "+" + r.name; p.bottom = Math.max(p.bottom, r.bottom); }
    else out.push({ ...r });
  }
  const se = document.scrollingElement, last = out[out.length - 1].bottom;
  // the room above the board and below it (to the next row that isn't the piles, which lie in that room)
  const bi = out.findIndex(r => r.name.split("+").includes("board"));
  const next = out.slice(bi + 1).find(r => r.name !== "taken");
  const room = [Math.round(out[bi].top - out[bi - 1].bottom), next ? Math.round(next.top - out[bi].bottom) : null];
  return {
    gaps: out.slice(1).map((r, i) => [out[i].name + "|" + r.name, Math.round(r.top - out[i].bottom)]),
    below: Math.round(innerHeight - last), over: Math.round(last - innerHeight),
    sideways: se.scrollWidth > se.clientWidth + 1, clip, state: ctx.dataset.state || "", room,
  };
}"""
TURN = """() => {
  const f = document.querySelector('#field'), h = document.querySelector('#hint');
  return document.querySelector('#game').classList.contains('on') && f.getAttribute('aria-busy') !== 'true'
    && !h.disabled;
}"""


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # (the default 5 resets a browser's parallel fetches)
    daemon_threads = True


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    """docs/ on a free local port, in a thread; its address."""
    server = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(DOCS)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


def setup_script(state, style):
    """What the tab holds before the page's first script: a language chosen, the board's style, the game."""
    game = {"you": "red", "level": "learning", "moves": GAMES[state]} if state in GAMES else None
    lines = ["localStorage.setItem('xq-lang', 'set')", f"localStorage.setItem('xq-play-style', {json.dumps(style)})"]
    if state == "quiet":
        lines.append("localStorage.setItem('xq-play-advisor', 'off')")
    if state in ("quiet", "check", "attack", "result"):  # (the first move's cue would take the row)
        lines.append(f"localStorage.setItem('xq-play-cues', {json.dumps(json.dumps(QUIET))})")
    if game:
        lines.append(f"sessionStorage.setItem('xq-play-game', {json.dumps(json.dumps(game))})")
    return "try { " + "; ".join(lines) + " } catch (e) {}"


def drive(page, state):
    """Bring the page to a state: pre (before a game), cue (the first move played, the computer's answer, the cue up),
    hint (mid-game, a hint up), quiet (mid-game, the advisor off and nothing in the context row), check (red to move in
    check), attack (a black piece looked at that attacks two of red's) or result (a game won, its card closed)."""
    if state == "cue":
        page.click("#start")
        page.wait_for_function(TURN, timeout=30000)
        page.click("#hint")
        page.wait_for_selector('#hud-ctx [data-k="play"]', timeout=30000)
        page.click('#hud-ctx [data-k="play"]')
        page.wait_for_timeout(500)
        page.wait_for_function(TURN, timeout=30000)
    elif state == "result":
        page.wait_for_selector("#ending:not([hidden]) .end-x", timeout=30000)
        page.click("#ending .end-x")
    elif state in ("hint", "quiet", "check", "attack"):
        page.wait_for_function(TURN, timeout=30000)
        if state == "hint":
            page.click("#hint")
            page.wait_for_selector('#hud-ctx [data-k="play"]', timeout=30000)
            page.wait_for_timeout(2000)  # its purpose, confirmed by the engine
        if state == "attack":
            x, y = ATTACKER  # (by the button grid, as the keyboard does: in 3D taps go to the model)
            page.evaluate(f"document.querySelector(\"#field .play-hits button[data-x='{x}'][data-y='{y}']\").click()")
    page.wait_for_timeout(700)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--sizes", default="320x568,375x667,390x844,430x932")
    ap.add_argument("--langs", default="en,zh-hant,zh-hans,yue")
    ap.add_argument("--states", default="pre,cue,hint,quiet,check,attack,result")
    ap.add_argument("--styles", default="2d")
    ap.add_argument("--limit", type=int, default=84, help="the widest gap allowed between two rows, in CSS px")
    ap.add_argument("--engine", default="chromium", choices=("chromium", "webkit"))
    ap.add_argument("--full", action="store_true", help="Play's full layout (play.html?full)")
    a = ap.parse_args()
    base, bad = serve(), []
    with sync_playwright() as pw:
        browser = getattr(pw, a.engine).launch()
        for size in a.sizes.split(","):
            w, h = map(int, size.split("x"))
            for lang in a.langs.split(","):
                for state in a.states.split(","):
                    for style in a.styles.split(","):
                        ctx = browser.new_context(viewport={"width": w, "height": h}, has_touch=True,
                                                  is_mobile=a.engine == "chromium", reduced_motion="reduce")
                        ctx.add_init_script(setup_script(state, style))
                        page, errors = ctx.new_page(), []
                        page.on("pageerror", lambda e, errors=errors: errors.append(str(e)[:120]))
                        url = base + ("" if lang == "en" else lang + "/") + "play.html" + ("?full" if a.full else "")
                        page.goto(url, wait_until="networkidle")
                        page.wait_for_timeout(600)
                        drive(page, state)
                        if style == "3d":
                            page.wait_for_timeout(2500)
                        m = page.evaluate(MEASURE)
                        ctx.close()
                        # (the room above and below the board is the board's own, split evenly; not a band)
                        def boards(k):
                            up, down = (part.split("+") for part in k.split("|"))
                            return "board" in up or "board" in down or "taken" in up
                        wide = [f"{k}={g}" for k, g in m["gaps"] if g > a.limit and not boards(k)]
                        above, below = m["room"]
                        if h > 740 and state != "pre" and below is not None and abs(above - below) > 4:
                            wide.append(f"the board off the middle: {above} above, {below} below")
                        if m["below"] > 14:
                            wide.append(f"the buttons {m['below']} px above the screen's foot")
                        faults = wide + [f"error: {e}" for e in errors]
                        if m["over"] > 0:
                            faults.append(f"past the screen's foot by {m['over']}")
                        if m["sideways"]:
                            faults.append("overflows sideways")
                        if m["clip"]:
                            faults.append("the context row cuts off " + ", ".join(m["clip"]))
                        gaps = " ".join(f"{k}={g}" for k, g in m["gaps"])
                        line = (f"{size:8} {lang:8} {state:6} {style} [{m['state']}]  {gaps}"
                                f"  board room={m['room']}  foot={m['below']}")
                        print(("BAD " if faults else "ok  ") + line + ("  << " + "; ".join(faults) if faults else ""),
                              flush=True)
                        if faults:
                            bad.append(line)
        browser.close()
    if bad:
        print(f"{len(bad)} layout(s) off: a band over {a.limit} px, the board off the middle, the buttons off the foot,"
              " off the screen, overflowing or erring")
    else:
        print(f"the buttons on the screen's foot, the board in the middle of its room, no other gap over {a.limit} px;"
              " one screen, nothing sideways, no errors")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
