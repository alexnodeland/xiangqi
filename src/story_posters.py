"""The landing page's stills of the story (docs/img/story/s<n>.webp and s<n>-shadow.webp): each state the stage
names (docs/index.html, .story-obj .poster[data-at]) drawn by the live renderer itself (js/loops.js stand(), the
story shot, in the studio's first theme), so a still and the live set it gives way to are the same picture. Each is
drawn twice, its shadow on the catcher and without it, and src/objects_web.py makes the object's alpha WebP and the
shadow's mask, which site.css fills with the page's shade.

    uv run --script src/story_posters.py [--size 1200]   (Chromium draws with the GPU: the lock first)
"""
# /// script
# dependencies = ["playwright==1.64.0"]
# ///

import base64
import functools
import http.server
import os
import re
import subprocess
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = os.getcwd()
DOCS = os.path.join(ROOT, "docs")
OUT = os.path.join(ROOT, "render", "story")
SIZE = int(sys.argv[sys.argv.index("--size") + 1]) if "--size" in sys.argv else 1200
html = open(os.path.join(DOCS, "index.html"), encoding="utf-8").read()
STATES = re.findall(r'<div class="poster (s\d+)[^"]*" data-at="([\d.]+)">', html)
assert STATES, "no stills named on the stage"

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=DOCS)
handler.log_message = lambda *a: None
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()

DRAW = """async ({ states, size }) => {
  const { stand } = await import("./js/loops.js");
  const D = await import("./js/design.js");
  await D.load();
  const { studio, catalogue } = D.state;
  const theme = th => ({ colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...th[g]]])),
    off: new Set() });
  const cells = await fetch("renders/fold/cells.json").then(r => r.json());
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const l = await stand(canvas, { shot: "story", mats: D.materials(theme(studio.themes[0]), catalogue),
    off: new Set(), studio, cells, sweep: studio.themes.slice(1).map(th => D.materials(theme(th), catalogue)),
    shade: [0, 0, 0, 1], pixelRatio: 2, keep: true });
  l.size(size, size);
  const out = [];
  for (const t of states) {
    const f = 1 + Math.round(t * 100);
    l.shade([0, 0, 0, 1]); l.frame(f); const full = canvas.toDataURL("image/png");
    l.shade([0, 0, 0, 0]); l.frame(f); const obj = canvas.toDataURL("image/png");
    out.push([full, obj]);
  }
  return out;
}"""

os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    page = b.new_context(viewport={"width": 800, "height": 800}).new_page()
    page.route(re.compile(r"/js/story\.js"), lambda r: r.abort())  # the page's own live set isn't wanted here
    page.goto("http://127.0.0.1:%d/index.html" % server.server_address[1], wait_until="load")
    shots = page.evaluate(DRAW, {"states": [float(t) for _, t in STATES], "size": SIZE})
    b.close()
for (name, t), (full, obj) in zip(STATES, shots):
    for suffix, data in (("", full), ("-object", obj)):
        with open(os.path.join(OUT, name + suffix + ".png"), "wb") as f:
            f.write(base64.b64decode(data.split(",", 1)[1]))
    print("drew", name, "at", t)
server.shutdown()
subprocess.run(["uv", "run", "--script", "src/objects_web.py", OUT, "--to", os.path.join(DOCS, "img", "story"),
                "--width", str(SIZE), "--floor", "0", "--gain", "1", "--quality", "78", "--edge", "0.05"], check=True)
