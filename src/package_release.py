"""Collect the release assets listed in src/release_assets.txt into out/release/ (python3 -I src/package_release.py).

Refuses if a build is missing or any build report has a failed check, so a release always matches green builds.
"""

import json
import os
import sys
import zipfile

ROOT = os.getcwd()
OUT = os.path.join(ROOT, "out", "release")
os.makedirs(OUT, exist_ok=True)
for rel in ("out/glyphs/report.json", "out/pieces/report.json", "out/board/report.json"):
    report = json.load(open(os.path.join(ROOT, rel), encoding="utf-8"))
    failed = [c["check"] for c in report["checks"] if not c["ok"]]
    if failed:
        sys.exit("%s has failed checks: %s" % (rel, failed[:5]))
copies = {
    "xiangqi-coupon.3mf": "out/pieces/xiangqi-coupon.3mf",
    "xiangqi-pieces-red.3mf": "out/pieces/xiangqi-pieces-red.3mf",
    "xiangqi-pieces-black.3mf": "out/pieces/xiangqi-pieces-black.3mf",
    "xiangqi-hinge-coupon.3mf": "out/board/xiangqi-hinge-coupon.3mf",
    "xiangqi-board.3mf": "out/board/xiangqi-board.3mf",
}
for name, src in copies.items():
    with open(os.path.join(ROOT, src), "rb") as fi, open(os.path.join(OUT, name), "wb") as fo:
        fo.write(fi.read())


def zipdir(name, files):
    with zipfile.ZipFile(os.path.join(OUT, name), "w", zipfile.ZIP_DEFLATED) as z:
        for path, arc in files:
            z.write(path, arc)


fb = os.path.join(ROOT, "out", "fallback")
zipdir("xiangqi-3mf-with-project-settings.zip", [(os.path.join(fb, f), f) for f in sorted(os.listdir(fb))])
var = os.path.join(ROOT, "out", "pieces", "variants")
brd = os.path.join(ROOT, "out", "board")
zipdir("xiangqi-stl.zip",
       [(os.path.join(var, f), "pieces/" + f) for f in sorted(os.listdir(var)) if f.endswith(".stl")]
       + [(os.path.join(brd, f), "board/" + f) for f in sorted(os.listdir(brd))
          if f.endswith(".stl") and f.startswith("board-")])
zipdir("xiangqi-step.zip",
       [(os.path.join(var, f), "pieces/" + f) for f in sorted(os.listdir(var)) if f.endswith(".step")]
       + [(os.path.join(brd, "board.step"), "board/board.step")])
want = open(os.path.join(ROOT, "src", "release_assets.txt"), encoding="utf-8").read().split()
have = sorted(os.listdir(OUT))
missing = sorted(set(want) - set(have))
if missing:
    sys.exit("missing assets: %s" % missing)
for f in want:
    print("%-42s %8.1f MB" % (f, os.path.getsize(os.path.join(OUT, f)) / 1e6))
