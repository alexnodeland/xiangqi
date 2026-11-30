"""Images and data for the website (docs/): renders, piece tops, lineage tiles, the shared data file.
python3 -I src/site_assets.py   (after `just render` and `just art`)"""

import os
import shutil
import subprocess

ROOT = os.getcwd()
DOCS = os.path.join(ROOT, "docs")
IMG = os.path.join(DOCS, "img")
os.makedirs(os.path.join(IMG, "tops"), exist_ok=True)
os.makedirs(os.path.join(IMG, "lineage"), exist_ok=True)
os.makedirs(os.path.join(DOCS, "data"), exist_ok=True)


def magick(src, dst, *args):
    subprocess.run(["magick", src, *args, "-strip", dst], check=True)


# docs/data/set.json is written by src/i18n.py (it adds the Simplified twins of the translated fields)
for f in sorted(os.listdir(os.path.join(ROOT, "render"))):
    if f.endswith(".png"):
        magick(os.path.join(ROOT, "render", f), os.path.join(IMG, f[:-4] + ".jpg"), "-resize", "1600x1600>",
               "-quality", "84")
G = os.path.join(ROOT, "out", "glyphs")
for f in sorted(os.listdir(G)):
    if not f.endswith(".png") or f.startswith(("icon-", ".")):
        continue
    sub = "lineage" if f.startswith("lineage-") else "tops"
    magick(os.path.join(G, f), os.path.join(IMG, sub, f.replace("lineage-", "")), "-resize", "360x360")
shutil.copyfile(os.path.join(ROOT, "out", "board", "guide-preview.png"), os.path.join(IMG, "guide.png"))
shutil.copyfile(os.path.join(ROOT, "out", "board", "face-preview.png"), os.path.join(IMG, "face.png"))
total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DOCS) for f in fs)
print("docs/ is %.1f MB" % (total / 1e6))
