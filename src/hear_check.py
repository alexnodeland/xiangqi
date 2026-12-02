# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright==1.64.0"]
# ///
"""Hear it on a phone, in WebKit with touch (390 x 844): tap each Hear button 20 times on a character card (帥) and on
two dictionary cards (先, a button; 將軍, a word in a sentence), and between taps do what iOS does: take the focus from
the word that opened the card to nothing (the cause of Alex's "I hear the first beginning of the voice, and then it
quickly closes the popover", 2026-12-02), fire voiceschanged late, and send the audio's own events. The card must stay
open, every speak() and play() must come inside the tap's own task (iOS sounds only there), nothing may be cancelled
but by a new tap, and once all has ended nothing stays lit. Speech and audio are stood in (headless browsers have no
voices); they log each call and whether it came inside the tap.

    just hear-check        # needs Playwright's WebKit (uv run --with playwright); not part of just check
"""

import json
import os
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOCK = r"""
(() => {
  const log = []; window.__log = log; window.__inTap = false;
  addEventListener("click", () => { window.__inTap = true; setTimeout(() => { window.__inTap = false; }, 0); }, true);
  const voices = [{ name: "Tingting", lang: "zh-CN", localService: true },
                  { name: "Sinji", lang: "zh-HK", localService: true }];
  const L = {};
  const ss = { speaking: false, pending: false, getVoices: () => voices,
    speak: u => { log.push({ t: "speak", text: u.text, inTap: window.__inTap }); ss.speaking = true; window.__utter = u;
      setTimeout(() => u.onstart && u.onstart({}), 10); },
    cancel: () => { log.push({ t: "cancel", inTap: window.__inTap }); ss.speaking = false; },
    addEventListener(t, f) { (L[t] = L[t] || []).push(f); } };
  window.__fireVoices = () => (L.voiceschanged || []).forEach(f => f());
  window.__endSpeech = () => { ss.speaking = false; const u = window.__utter; if (u && u.onend) u.onend({}); };
  Object.defineProperty(window, "speechSynthesis", { value: ss, configurable: true });
  Object.defineProperty(window, "SpeechSynthesisUtterance",
    { value: function (t) { this.text = t; }, configurable: true, writable: true });
  const P = HTMLMediaElement.prototype;
  P.play = function () {
    const s = this.querySelector("source");
    log.push({ t: "play", src: s && s.src, inTap: window.__inTap });
    window.__media = this; return Promise.resolve(); };
  P.pause = function () { log.push({ t: "pause", inTap: window.__inTap }); };
})();
"""
OPEN = ("() => { const c = [document.getElementById('termcard'), document.getElementById('xq-cc')]"
        ".find(x => x && !x.hidden); return c ? c.id : null; }")
CARDS = (("dictionary card 先", ".inmin li:nth-child(1) .ic", "termcard"),
         ("dictionary card 將軍 (a word in a sentence)", ".goal .term[data-term=check]", "termcard"),
         ("character card 帥", ".inmin li:nth-child(4) .ic", "xq-cc"))
AWKWARD = """([i, sel]) => {
  if (i % 3 === 0) window.__fireVoices();
  if (i % 4 === 1 && window.__media)
    ['playing', 'pause', 'ended', 'error'].forEach(e => window.__media.dispatchEvent(new Event(e)));
  const o = document.querySelector(sel); if (i % 2 === 0) { o.focus({ preventScroll: true }); o.blur(); } }"""


def check(port):
    fails, report = [], {}
    with sync_playwright() as p:
        browser = p.webkit.launch()
        for name, opener, cid in CARDS:
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
            ctx.add_init_script(MOCK)
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e, errors=errors: errors.append(str(e)))
            page.goto("http://localhost:%d/guide.html" % port, wait_until="load")
            page.wait_for_timeout(1500)
            page.tap(opener)
            page.wait_for_timeout(1500)
            page.eval_on_selector(opener, "e => e.focus({ preventScroll: true })")  # as iOS focuses it on a tap
            closed = None
            for i in range(20):
                for k in ("cmn", "yue"):
                    btn = page.query_selector("#%s .hear-b[data-hear=%s]" % (cid, k))
                    if not btn or not btn.is_visible():
                        closed = closed or "before %s tap %d" % (k, i)
                        continue
                    btn.tap()
                    page.evaluate(AWKWARD, [i, opener])
                    page.wait_for_timeout(150)
                    if i % 5 == 4:
                        page.evaluate("window.__endSpeech()")
            page.evaluate("() => { window.__endSpeech(); "
                          "if (window.__media) window.__media.dispatchEvent(new Event('ended')); }")
            page.wait_for_timeout(100)
            log = page.evaluate("window.__log")
            r = {"open": page.evaluate(OPEN) == cid and not closed,
                 "speaks": sum(x["t"] == "speak" for x in log), "plays": sum(x["t"] == "play" for x in log),
                 "outside the tap": [x for x in log if x["t"] in ("speak", "play") and not x["inTap"]],
                 "cancelled without a tap": [x for x in log if x["t"] in ("cancel", "pause") and not x["inTap"]],
                 "lit at the end": page.evaluate("document.querySelectorAll('.hear-b.on').length"), "errors": errors}
            ok = (r["open"] and r["speaks"] == 20 and r["plays"] == 20 and not r["outside the tap"]
                  and not r["cancelled without a tap"] and r["lit at the end"] == 0 and not errors)
            report[name] = r
            if not ok:
                fails.append(name)
            ctx.close()
        browser.close()
    return fails, report


def main():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
                              cwd=os.path.join(ROOT, "docs"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(1)
        fails, report = check(port)
    finally:
        server.terminate()
    print(json.dumps(report, ensure_ascii=False, indent=1))
    if fails:
        sys.exit("hear-check: failed on " + ", ".join(fails))
    print("hear-check: every card stayed open; 40 taps each, all inside their taps, none cut off")


if __name__ == "__main__":
    main()
