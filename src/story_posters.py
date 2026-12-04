"""The live renderer's own stills (js/loops.js stand(), in the studio's first theme), so a still and the live set it
gives way to are the same picture:

- the landing page's story (docs/img/story/s<n>.webp and s<n>-shadow.webp): each state the stage names (docs/index.html,
  .story-obj .poster[data-at]);
- the loops standing on the Build page (docs/img/obj/<loop>.webp and <loop>-shadow.webp: fold, flyover, assemble, each
  .obj[data-shot] there), each at the frame js/story.js starts it from (LOOPS, its KEYS), from its clear camera.

Each is drawn twice, its shadow on the catcher and without it, and src/objects_web.py makes the object's alpha WebP and
the shadow's mask, which the page fills with its shade. Then each is drawn again as passes (src/live_passes.js) and
src/passes_pack.py packs them into docs/renders/<name>/ (story-s<n>, obj-<loop>), so js/renders.js shows the still in
the reader's design, as it does Blender's.

With --tops <set> (bronze, seal, modern: the studio's other sets of characters on the tops, js/tops3d.js), the same
stills in that set, for a reader whose design carries it (Alex, 2026-12-04: "the design tops aren't adopted" on the
landing page): each object as docs/img/story/<set>/s<n>.webp and docs/img/obj/<set>/<loop>.webp (its shadow is the
oldest's: the tops are flush, so it is the same), and for js/renders.js the two masks a set changes,
docs/renders/<name>/<set>/slots-red.webp and slots-black.webp (which slot owns each pixel: the glyph's and the disc's
shapes; every light pass is the oldest's, the tops lying flush in the same plane, which the run checks on the first
state it draws: --check). States with no top in sight (TOPLESS) aren't drawn again.

    uv run --script src/story_posters.py [--size 1200] [--only s0,fold] [--no-passes] [--tops seal [--check]]
        (Chromium draws with the GPU: the lock first)
"""
# /// script
# dependencies = ["playwright==1.64.0", "numpy", "pillow"]
# ///

import base64
import functools
import http.server
import io
import json
import os
import re
import shutil
import subprocess
import sys
import threading

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = os.getcwd()
DOCS = os.path.join(ROOT, "docs")
OUT = os.path.join(ROOT, "render", "story")
LOOPS_OUT = os.path.join(ROOT, "render", "story", "loops")
PASSES = os.path.join(ROOT, "render", "story", "passes")
SIZE = int(sys.argv[sys.argv.index("--size") + 1]) if "--size" in sys.argv else 1200
ONLY = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else None
TOPS = sys.argv[sys.argv.index("--tops") + 1] if "--tops" in sys.argv else "oldest"
assert TOPS in ("oldest", "bronze", "seal", "modern"), TOPS
# the states and loops where no piece shows its top: the case shut (s0), and the case folding with the pieces upside
# down in their wells (fold); a set's stills skip them
TOPLESS = {"s0", "fold"}
if TOPS != "oldest":
    OUT, LOOPS_OUT, PASSES = (os.path.join(d, "tops-" + TOPS) for d in (OUT, LOOPS_OUT, PASSES))
html = open(os.path.join(DOCS, "index.html"), encoding="utf-8").read()
STATES = re.findall(r'<div class="poster (s\d+)[^"]*" data-at="([\d.]+)">', html)
assert STATES, "no stills named on the stage"
# each loop standing on the Build page, at the frame its still is (js/story.js KEYS, held equal by a test), 16:9
LOOPS = {"fold": 50, "flyover": 1, "assemble": 85}
LOOP_SIZE = (SIZE, SIZE * 9 // 16)
# a state no reader's design changes: mid-sweep, the set wears the studio's third theme for everyone (loops.js story
# SWEEP), so its still is already right and needs no passes
NO_PASSES = {"s5"}
STRONG = json.load(open(os.path.join(ROOT, "render", "designs.json")))["strong_hash"]
LIVE_PASSES = open(os.path.join(ROOT, "src", "live_passes.js"), encoding="utf-8").read()
LIVE_PASSES = LIVE_PASSES[LIVE_PASSES.index("async ({") :]  # the function, after its comment

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=DOCS)
handler.log_message = lambda *a: None
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=server.serve_forever, daemon=True).start()

DRAW = """async ({ shot, frames, W, H, tops }) => {
  const { stand } = await import("./js/loops.js");
  const D = await import("./js/design.js");
  await D.load();
  const { studio, catalogue } = D.state;
  const theme = th => ({ colours: Object.fromEntries(["board", "red", "black"].map(g => [g, [...th[g]]])),
    off: new Set() });
  const cells = await fetch("renders/fold/cells.json").then(r => r.json());
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const l = await stand(canvas, { shot, mats: D.materials(theme(studio.themes[0]), catalogue),
    off: new Set(), studio, cells, sweep: studio.themes.slice(1).map(th => D.materials(theme(th), catalogue)),
    shade: [0, 0, 0, 1], pixelRatio: 2, keep: true, tops });
  l.size(W, H);
  const out = [];
  for (const f of frames) {
    l.shade([0, 0, 0, 1]); l.frame(f); const full = canvas.toDataURL("image/png");
    l.shade([0, 0, 0, 0]); l.frame(f); const obj = canvas.toDataURL("image/png");
    out.push([full, obj]);
  }
  l.dispose();
  canvas.remove();
  return out;
}"""


def save(url, path):
    with open(path, "wb") as f:
        f.write(base64.b64decode(url.split(",", 1)[1]))


def neutral_lut(d, n=33, lo=-12.0, hi=6.0):
    """three.js's NeutralToneMapping (exposure 1) and its sRGB output, as the 3D LUT render/passes.py writes for
    Blender's view transform: n^3 linear colors on a log2 shaper, n*n wide by n tall (r fastest, then g; b by row,
    bottom up)."""
    x = np.array([0.0] + [2.0 ** (lo + (hi - lo) * i / (n - 1)) for i in range(1, n)])
    b, g, r = np.meshgrid(x, x, x, indexing="ij")
    c = np.stack([r, g, b], -1)
    m = c.min(-1, keepdims=True)
    c = c - np.where(m < 0.08, m - 6.25 * m * m, 0.04)
    peak = c.max(-1, keepdims=True)
    start, desat = 0.8 - 0.04, 0.15
    dd = 1 - start
    new = 1 - dd * dd / (peak + dd - start)
    k = 1 - 1 / (desat * (peak - new) + 1)
    comp = c * (new / np.maximum(peak, 1e-9)) * (1 - k) + new * k
    c = np.clip(np.where(peak < start, c, comp), 0, 1)
    c = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    img = np.round(np.clip(c, 0, 1) * 255).astype(np.uint8).reshape(n, n * n, 3)[::-1]
    Image.fromarray(img).save(os.path.join(d, "lut.png"))
    meta = {"n": n, "lo": lo, "hi": hi, "view": "three.js NeutralToneMapping, sRGB"}
    json.dump(meta, open(os.path.join(d, "lut.json"), "w"))


os.makedirs(OUT, exist_ok=True)
os.makedirs(LOOPS_OUT, exist_ok=True)
states = list(dict.fromkeys((name, float(t)) for name, t in STATES if not ONLY or name in ONLY))  # s4 is on both stages
loops = {k: f for k, f in LOOPS.items() if not ONLY or k in ONLY}
if TOPS != "oldest":
    states = [(n, t) for n, t in states if n not in TOPLESS]
    loops = {k: f for k, f in loops.items() if k not in TOPLESS}
packs = []
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
    page = b.new_context(viewport={"width": 800, "height": 800}).new_page()
    page.route(re.compile(r"/js/story\.js"), lambda r: r.abort())  # the page's own live set isn't wanted here
    page.goto("http://127.0.0.1:%d/index.html" % server.server_address[1], wait_until="load")
    if states:
        shots = page.evaluate(DRAW, {"shot": "story", "frames": [1 + round(t * 100) for _, t in states], "W": SIZE,
                                     "H": SIZE, "tops": TOPS})
        for (name, t), (full, obj) in zip(states, shots):
            save(full, os.path.join(OUT, name + ".png"))
            save(obj, os.path.join(OUT, name + "-object.png"))
            print("drew", name, "at", t)
    for loop, f in loops.items():
        ((full, obj),) = page.evaluate(DRAW, {"shot": loop, "frames": [f], "W": LOOP_SIZE[0], "H": LOOP_SIZE[1],
                                              "tops": TOPS})
        save(full, os.path.join(LOOPS_OUT, loop + ".png"))
        save(obj, os.path.join(LOOPS_OUT, loop + "-object.png"))
        print("drew", loop, "at frame", f)
    if "--no-passes" not in sys.argv and TOPS != "oldest":
        # a set's two masks a shot (the slots its tops change); the light passes are the oldest's (--check: the first
        # state's, drawn in both sets, must agree to within a step of the 8-bit encoding where no top changes shape)
        todo = [("story-" + n, "story", 1 + round(t * 100), SIZE, SIZE) for n, t in states if n not in NO_PASSES]
        todo += [("obj-" + k, k, f, *LOOP_SIZE) for k, f in loops.items()]
        def image(res, k):
            return Image.open(io.BytesIO(base64.b64decode(res["files"][k].split(",", 1)[1]))).convert("RGB")

        for i, (name, shot, frame, w, h) in enumerate(todo):
            ask = {"shot": shot, "frame": frame, "W": w, "H": h, "strong": None, "tops": TOPS}
            res = page.evaluate(LIVE_PASSES, ask)
            d = os.path.join(DOCS, "renders", name, TOPS)
            os.makedirs(d, exist_ok=True)
            for g in ("red", "black"):
                image(res, "L-slots-%s.png" % g).save(os.path.join(d, "slots-%s.webp" % g), "WEBP", lossless=True,
                                                       quality=100, method=6, exact=True)
            if i == 0 and "--check" in sys.argv:
                old = page.evaluate(LIVE_PASSES, {**ask, "tops": "oldest"})
                for k in ("L-diff.png", "L-gloss-0.50.png", "L-bg.png", "L-alpha.png", "L-slots-red.png"):
                    mine, theirs = (np.asarray(image(r, k), np.int16) for r in (res, old))
                    e = np.abs(mine - theirs)
                    print("check %s %s: max %d, mean %.4f, over 2: %d" % (name, k, e.max(), e.mean(), (e > 2).sum()))
            print("masks", name, TOPS)
    elif "--no-passes" not in sys.argv:
        todo = [("story-" + n, "story", 1 + round(t * 100), SIZE, SIZE) for n, t in states if n not in NO_PASSES]
        todo += [("obj-" + k, k, f, *LOOP_SIZE) for k, f in loops.items()]
        for name, shot, frame, w, h in todo:
            d = os.path.join(PASSES, name)
            os.makedirs(d, exist_ok=True)
            res = page.evaluate(LIVE_PASSES, {"shot": shot, "frame": frame, "W": w, "H": h, "strong": STRONG})
            for fn, url in res["files"].items():
                save(url, os.path.join(d, fn.replace(shot + "-orig", name + "-orig", 1)))
            # the first theme is the drawing's own materials, as the script's are a Blender still's
            shutil.copy(os.path.join(d, name + "-orig.png"), os.path.join(d, name + "-orig-default.png"))
            json.dump({"slots": res["slots"], "flat": None, "key": frame, "alpha": True},
                      open(os.path.join(d, "slots.json"), "w"), indent=1)
            neutral_lut(d)
            packs.append((name, d))
            print("passes", name, "; not the studio's:", ", ".join(sorted(set(res["unowned"]))) or "none")
    b.close()
server.shutdown()
web = ["uv", "run", "--script", "src/objects_web.py"]
SUB = [TOPS] if TOPS != "oldest" else []
# the live renderer's shadows need no floor or gain (Blender's do: render/objects.py)
if states:
    subprocess.run(web + [OUT, "--to", os.path.join(DOCS, "img", "story", *SUB), "--width", str(SIZE),
                          "--floor", "0", "--gain", "1", "--quality", "78", "--edge", "0.05"], check=True)
if loops:
    subprocess.run(web + [LOOPS_OUT, "--to", os.path.join(DOCS, "img", "obj", *SUB), "--width", str(SIZE),
                          "--floor", "0", "--gain", "1", "--quality", "80"], check=True)
# a set's stills keep the oldest's shadows (the tops are flush: the same shadow)
for d in [os.path.join(DOCS, "img", x, *SUB) for x in ("story", "obj")] if SUB else []:
    for f in os.listdir(d) if os.path.isdir(d) else []:
        if f.endswith("-shadow.webp"):
            os.remove(os.path.join(d, f))
for name, d in packs:
    subprocess.run(["uv", "run", "--script", "src/passes_pack.py", name, d], check=True, stdout=subprocess.DEVNULL)
    s = json.load(open(os.path.join(d, "scores.json")))
    print("%-16s %4d kB; against the live drawing: first theme dE %s, strong dE %s" % (
        name, round(s["bytes"]["total"] / 1024), s["default vs Cycles, shipped"]["dE_mean"],
        s["strong vs Cycles, shipped"]["dE_mean"]))
